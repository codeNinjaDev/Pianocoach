// ============================================================================
// KeySense Audio Synth (Web Audio + iOS AudioSession + WAV Fallback),
// Web MIDI Controller, MIDI Recorder/Exporter & Optional BYO AI Tutor
// ============================================================================

import { midiName } from './theory.js';

// Real Yamaha C5 Concert Grand Piano multi-samples (Salamander Grand Piano, CC BY 3.0)
// Lightweight 12-sample set (every tritone C2–C7, core octaves first) for fast loading & low Android RAM
const SALAMANDER_BASE = 'https://tonejs.github.io/audio/salamander/';
const SALAMANDER_MAP = [
  [60, 'C4.mp3'], [66, 'Fs4.mp3'], [54, 'Fs3.mp3'], [48, 'C3.mp3'],
  [72, 'C5.mp3'], [78, 'Fs5.mp3'], [42, 'Fs2.mp3'], [36, 'C2.mp3'],
  [84, 'C6.mp3'], [90, 'Fs6.mp3'], [24, 'C1.mp3'], [96, 'C7.mp3'],
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbSend = null;
    this.enabled = true;
    this.timbre = 'rhodes'; // 'grand' | 'harpsichord' | 'rhodes' | 'piano' | 'pad'
    this.unlocked = false;
    this.wavCache = new Map();
    this.onStateChange = null;
    this.metronomeTimer = null;
    this.metronomeBeat = 0;
    this.voices = new Map();       // midi -> { ctx, oscs, env, releaseSec, stopTimer }
    this.heldKeys = new Set();     // physically held keys
    this.sustainedKeys = new Set();// keys kept ringing by sustain pedal
    this.sustainDown = false;
    this.sustainValue = 0;         // continuous 0.0..1.0 for analog / half-damper pedals
    this.hammerBuf = null;
    this.grandSamples = new Map(); // midi -> AudioBuffer (real Yamaha C5 recordings)
    this.grandStatus = 'idle';     // 'idle' | 'loading' | 'ready' | 'fallback'
    this._grandLoadStarted = false;
    this.midiOut = null;           // Web MIDI MIDIOutput port (plays back through user's Yamaha!)
    this.useMidiOut = false;
    this.midiOutActiveNotes = new Set();
    this._midiOutNoteGen = new Map();
    this._midiOutTimers = [];
    this.sequenceLeadInMs = 0;
    this.onScheduleSequence = null;
    this.onCancelSequences = null;
    this._seqTimers = [];
    this._scheduledNodes = new Set();
    this._theoryAudioGen = 0;
  }

  configureAudioSession() {
    try {
      if ('audioSession' in navigator && navigator.audioSession) {
        // Never overwrite an active 'play-and-record' session back to 'playback',
        // because iOS Safari rejects getUserMedia with InvalidStateError in 'playback' mode!
        if (navigator.audioSession.type !== 'play-and-record') {
          navigator.audioSession.type = 'playback';
        }
      }
    } catch (_) {}
  }

  createConcertReverb(ctx) {
    // Lightweight warm 1.1s stereo room impulse response (mobile-CPU friendly)
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 1.1);
    const impulse = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = i < rate * 0.012 ? (i / (rate * 0.012)) * 0.5 : Math.pow(1 - t, 3.0);
        const white = Math.random() * 2 - 1;
        lp = lp * 0.75 + white * 0.25;
        data[i] = lp * env;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.20;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2600;
    conv.connect(damp);
    damp.connect(wet);
    return { input: conv, output: wet };
  }

  ensureContext() {
    if (!this.enabled) return null;
    this.configureAudioSession();
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          this.ctx = new AC({ latencyHint: 'interactive' });
        } catch (_) {
          this.ctx = new AC();
        }
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 20;
        comp.ratio.value = 4.5;
        comp.attack.value = 0.004;
        comp.release.value = 0.18;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.96;
        comp.connect(gain);
        gain.connect(this.ctx.destination);
        this.master = comp;

        try {
          const rev = this.createConcertReverb(this.ctx);
          rev.output.connect(this.master);
          this.reverbSend = rev.input;
        } catch (_) {
          this.reverbSend = null;
        }

        this.ctx.onstatechange = () => {
          if (this.onStateChange) this.onStateChange(this.getStatus());
        };
      }
    }
    if (this.ctx && !this.unlocked) {
      try {
        const buf = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch (_) {}
    }
    if (this.ctx && this.timbre === 'grand' && !this._grandLoadStarted) {
      this.loadGrandSamples(this.ctx);
    }
    return this.ctx;
  }

  // Progressively fetches & decodes real Yamaha C5 Salamander Grand Piano samples over HTTPS
  async loadGrandSamples(existingCtx = null) {
    if (this._grandLoadStarted) return;
    if (typeof fetch !== 'function') {
      this.grandStatus = 'fallback';
      return;
    }
    if (typeof location !== 'undefined' && location.protocol !== 'https:') {
      this.grandStatus = 'fallback';
      return;
    }
    // Mark started BEFORE touching ensureContext() to guarantee zero recursion
    this._grandLoadStarted = true;
    const ctx = existingCtx || this.ensureContext();
    if (!ctx) {
      this._grandLoadStarted = false;
      return;
    }

    this.grandStatus = 'loading';
    if (this.onStateChange) this.onStateChange(this.getStatus());

    let loadedCount = 0;
    // Sequential decoding avoids Android Chrome RAM spikes while keeping middle octaves ready in <1s
    for (const [midi, file] of SALAMANDER_MAP) {
      if (!this.ctx || this.ctx.state === 'closed') break;
      try {
        const res = await fetch(SALAMANDER_BASE + file, { mode: 'cors' });
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        const audioBuf = await ctx.decodeAudioData(arr);
        this.grandSamples.set(midi, audioBuf);
        loadedCount++;
        if (loadedCount === 4 && this.grandStatus !== 'ready') {
          this.grandStatus = 'ready';
          if (this.onStateChange) this.onStateChange(this.getStatus());
        }
      } catch (_) {}
    }

    this.grandStatus = loadedCount > 0 ? 'ready' : 'fallback';
    if (this.onStateChange) this.onStateChange(this.getStatus());
  }

  findNearestGrandSample(midi) {
    if (!this.grandSamples.size) return null;
    let bestMidi = -1;
    let bestDist = Infinity;
    for (const sampleMidi of this.grandSamples.keys()) {
      const d = Math.abs(sampleMidi - midi);
      if (d < bestDist) {
        bestDist = d;
        bestMidi = sampleMidi;
      }
    }
    return bestMidi >= 0 ? { sampleMidi: bestMidi, buffer: this.grandSamples.get(bestMidi) } : null;
  }

  getStatus() {
    if (!this.enabled) return 'off';
    if (this.ctx && this.ctx.state === 'running') return 'on';
    return 'ready';
  }

  unlockFromGesture() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.onStateChange) this.onStateChange(this.getStatus());
      }).catch(() => {});
    }
  }

  buildNoteWavUri(midi) {
    if (this.wavCache.has(midi)) return this.wavCache.get(midi);
    const sampleRate = 22050;
    const dur = 0.85;
    const n = Math.floor(sampleRate * dur);
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const buffer = new ArrayBuffer(44 + n * 2);
    const view = new DataView(buffer);
    const str = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

    str(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true);
    view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, n * 2, true);

    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 3.3);
      const w = 2 * Math.PI * freq * t;
      const s = (Math.sin(w) * 0.65 + Math.sin(2 * w) * 0.24 * Math.exp(-t * 3.5) + Math.sin(3 * w) * 0.11 * Math.exp(-t * 6)) * env * 0.75;
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true);
    }

    const bytes = new Uint8Array(buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    const uri = 'data:audio/wav;base64,' + btoa(bin);
    this.wavCache.set(midi, uri);
    return uri;
  }

  playWavFallback(midi, delay = 0) {
    const fire = () => {
      try {
        const a = new Audio(this.buildNoteWavUri(midi));
        a.volume = 0.85;
        const p = a.play();
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    };
    if (delay > 0) setTimeout(fire, delay * 1000);
    else fire();
  }

  getHammerBuffer(ctx) {
    if (this.hammerBuf && this.hammerBuf.sampleRate === ctx.sampleRate) return this.hammerBuf;
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.02));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 2.5);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    this.hammerBuf = buf;
    return buf;
  }

  connectWithStereoAndReverb(ctx, node, midi, reverbAmount = 0.35) {
    const dest = this.master || ctx.destination;
    // Natural player-perspective stereo spread (bass slightly left, treble slightly right)
    const panVal = Math.max(-0.38, Math.min(0.38, ((midi - 60) / 36) * 0.35));
    let outNode = node;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = panVal;
      node.connect(panner);
      outNode = panner;
    }
    outNode.connect(dest);
    if (this.reverbSend && reverbAmount > 0) {
      const revGain = ctx.createGain();
      revGain.gain.value = reverbAmount;
      outNode.connect(revGain);
      revGain.connect(this.reverbSend);
    }
  }

  // Real Yamaha C5 Salamander Grand Piano voice with velocity-tracked warmth & concert reverb
  buildGrandSampleVoice(ctx, midi, velocity, now, dur, isHeld) {
    const hit = this.findNearestGrandSample(midi);
    if (!hit) return null;

    const vel = Math.max(0.12, Math.min(1, velocity));
    const src = ctx.createBufferSource();
    src.buffer = hit.buffer;
    src.playbackRate.setValueAtTime(Math.pow(2, (midi - hit.sampleMidi) / 12), now);

    // Velocity-sensitive tone shaping: soft touches sound warm & intimate, loud strikes bloom open
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(1400 + Math.pow(vel, 1.3) * 11500, now);

    // Rich low-end soundboard warmth matching a full-size Yamaha grand
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowshelf';
    warmth.frequency.setValueAtTime(220, now);
    warmth.gain.setValueAtTime(2.8, now);

    const env = ctx.createGain();
    const targetGain = 0.88 * Math.pow(vel, 0.95);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(targetGain, now + 0.004);
    if (!isHeld) {
      const noteDur = Math.max(0.5, dur * 1.4);
      env.gain.setValueAtTime(targetGain, now + Math.max(0.05, noteDur * 0.65));
      env.gain.exponentialRampToValueAtTime(0.0008, now + noteDur);
    }

    src.connect(tone);
    tone.connect(warmth);
    warmth.connect(env);
    this.connectWithStereoAndReverb(ctx, env, midi, 0.34);

    src.start(now);
    const maxHoldSec = Math.min(10.5, (hit.buffer.duration / src.playbackRate.value) + 0.2);
    return { env, oscs: [src], releaseSec: 0.26, maxHoldSec };
  }

  // Warm, full-bodied offline fallback grand voice (used only before Yamaha C5 samples finish loading)
  buildGrandPianoVoice(ctx, midi, velocity, now, dur, isHeld) {
    const sampled = this.buildGrandSampleVoice(ctx, midi, velocity, now, dur, isHeld);
    if (sampled) return sampled;

    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const vel = Math.max(0.15, Math.min(1, velocity));
    const pitchScale = Math.max(0.5, Math.min(2.2, Math.pow(2, (60 - midi) / 26)));

    const env = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(0.55, now);

    // Rich warm bass shelf so fallback never sounds thin or tinny
    const body = ctx.createBiquadFilter();
    body.type = 'lowshelf';
    body.frequency.setValueAtTime(260, now);
    body.gain.setValueAtTime(5.5, now);

    const openHz = Math.min(3800, freq * (2.6 + vel * 4.2));
    const warmHz = Math.max(340, freq * 1.35);
    lp.frequency.setValueAtTime(openHz, now);
    lp.frequency.exponentialRampToValueAtTime(warmHz, now + (isHeld ? 2.6 * pitchScale : Math.min(dur, 1.4 * pitchScale)));

    // Warm sine body + detuned triangle strings (no harsh buzzy sawtooth edge)
    const oscBody = ctx.createOscillator();
    oscBody.type = 'sine';
    oscBody.frequency.setValueAtTime(freq, now);
    const gBody = ctx.createGain();
    gBody.gain.setValueAtTime(0.58, now);

    const oscStrA = ctx.createOscillator();
    oscStrA.type = 'triangle';
    oscStrA.frequency.setValueAtTime(freq, now);
    oscStrA.detune.setValueAtTime(-1.5, now);
    const gStrA = ctx.createGain();
    gStrA.gain.setValueAtTime(0.28, now);

    const oscStrB = ctx.createOscillator();
    oscStrB.type = 'triangle';
    oscStrB.frequency.setValueAtTime(freq, now);
    oscStrB.detune.setValueAtTime(1.5, now);
    const gStrB = ctx.createGain();
    gStrB.gain.setValueAtTime(0.28, now);

    const oscH2 = ctx.createOscillator();
    oscH2.type = 'sine';
    oscH2.frequency.setValueAtTime(freq * 2.0015, now);
    const gH2 = ctx.createGain();
    gH2.gain.setValueAtTime(0.16 * vel, now);
    gH2.gain.exponentialRampToValueAtTime(0.001, now + Math.max(0.25, 1.0 * pitchScale));

    // Soft warm wooden felt strike
    const hammerSrc = ctx.createBufferSource();
    hammerSrc.buffer = this.getHammerBuffer(ctx);
    const hammerBp = ctx.createBiquadFilter();
    hammerBp.type = 'bandpass';
    hammerBp.frequency.setValueAtTime(1100 + vel * 900, now);
    hammerBp.Q.setValueAtTime(1.1, now);
    const gHammer = ctx.createGain();
    gHammer.gain.setValueAtTime(0.06 * vel, now);
    hammerSrc.connect(hammerBp);
    hammerBp.connect(gHammer);
    gHammer.connect(env);

    const peakGain = 0.52 * vel;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.006);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.58, now + 0.18);
    if (isHeld) {
      const midDecay = 4.2 * pitchScale;
      const fullDecay = 8.2 * pitchScale;
      env.gain.exponentialRampToValueAtTime(Math.max(0.001, peakGain * 0.07), now + midDecay);
      env.gain.exponentialRampToValueAtTime(0.0006, now + fullDecay);
    } else {
      const noteDur = Math.max(0.45, dur * Math.min(1.5, pitchScale));
      env.gain.exponentialRampToValueAtTime(0.0008, now + noteDur);
    }

    oscBody.connect(gBody); gBody.connect(lp);
    oscStrA.connect(gStrA); gStrA.connect(lp);
    oscStrB.connect(gStrB); gStrB.connect(lp);
    oscH2.connect(gH2);     gH2.connect(lp);
    lp.connect(body);
    body.connect(env);
    this.connectWithStereoAndReverb(ctx, env, midi, 0.42);

    const oscs = [oscBody, oscStrA, oscStrB, oscH2, hammerSrc];
    oscs.forEach(o => o.start(now));

    const maxHoldSec = 8.4 * pitchScale;
    return { env, oscs, releaseSec: 0.25, maxHoldSec };
  }

  _trackScheduledVoice(ctx, env, oscs, stopAt) {
    const entry = { ctx, env, oscs: Array.isArray(oscs) ? oscs : [], stopAt };
    this._scheduledNodes.add(entry);
    const primary = entry.oscs[0];
    if (primary) {
      const prevEnded = primary.onended;
      primary.onended = () => {
        this._scheduledNodes.delete(entry);
        if (typeof prevEnded === 'function') {
          try { prevEnded(); } catch (_) {}
        }
      };
    }
    return entry;
  }

  stopScheduledVoices(fadeSec = 0.025) {
    if (!this._scheduledNodes || this._scheduledNodes.size === 0) return;
    const fade = Math.max(0.005, Number.isFinite(fadeSec) ? fadeSec : 0.025);
    for (const entry of [...this._scheduledNodes]) {
      try {
        const ctx = entry.ctx;
        const now = ctx && typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
        if (entry.env && entry.env.gain) {
          try {
            if (typeof entry.env.gain.cancelAndHoldAtTime === 'function') {
              entry.env.gain.cancelAndHoldAtTime(now);
            } else {
              if (typeof entry.env.gain.cancelScheduledValues === 'function') {
                entry.env.gain.cancelScheduledValues(now);
              }
              if (typeof entry.env.gain.setValueAtTime === 'function') {
                const cur = Math.max(0.0002, Number.isFinite(entry.env.gain.value) ? entry.env.gain.value : 0.0002);
                entry.env.gain.setValueAtTime(cur, now);
              }
            }
            if (typeof entry.env.gain.setTargetAtTime === 'function') {
              entry.env.gain.setTargetAtTime(0.0001, now, fade / 3);
            } else if (typeof entry.env.gain.linearRampToValueAtTime === 'function') {
              entry.env.gain.linearRampToValueAtTime(0.0001, now + fade);
            }
          } catch (_) {}
        }
        const stopAt = now + fade + 0.02;
        for (const o of entry.oscs || []) {
          try {
            if (o && typeof o.stop === 'function') o.stop(stopAt);
          } catch (_) {}
        }
      } catch (_) {}
    }
    this._scheduledNodes.clear();
  }

  scheduleNote(ctx, midi, velocity, delay, dur, timbreOverride = null) {
    const now = ctx.currentTime + Math.max(0, Number(delay) || 0);
    const activeTimbre = timbreOverride || this.timbre;
    if (activeTimbre === 'grand') {
      const v = this.buildGrandPianoVoice(ctx, midi, velocity, now, dur, false);
      const stopAt = now + Math.max(0.4, dur * 1.45) + 0.12;
      v.oscs.forEach(o => o.stop(stopAt));
      this._trackScheduledVoice(ctx, v.env, v.oscs, stopAt);
      return;
    }

    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();

    if (activeTimbre === 'harpsichord') {
      // Crisp plucked harpsichord (Handel's signature instrument!)
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);
      filter.frequency.setValueAtTime(Math.min(6200, freq * 11), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(850, freq * 2.2), now + Math.min(dur, 0.75));
      g2.gain.setValueAtTime(0.20, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.30 * velocity, now + 0.004);
      env.gain.exponentialRampToValueAtTime(0.001, now + Math.min(dur, 0.95));
    } else if (activeTimbre === 'piano') {
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);
      filter.frequency.setValueAtTime(Math.min(4200, freq * 7), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(460, freq * 1.4), now + dur);
      g2.gain.setValueAtTime(0.18, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.32 * velocity, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.001, now + dur);
    } else if (activeTimbre === 'pad') {
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 1.003, now);
      filter.frequency.setValueAtTime(1800, now);
      g2.gain.setValueAtTime(0.35, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.30 * velocity, now + 0.09);
      env.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.45);
    } else {
      // Warm Rhodes
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);
      filter.frequency.setValueAtTime(Math.min(3400, freq * 6), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 1.8), now + dur);
      g2.gain.setValueAtTime(0.24, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.38 * velocity, now + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, now + dur);
    }

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(env);
    env.connect(this.master || ctx.destination);

    const stopAt = now + dur + (activeTimbre === 'pad' ? 0.5 : 0.08);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    this._trackScheduledVoice(ctx, env, [osc1, osc2], stopAt);
  }

  setMidiOutput(port, enabled = null) {
    if (this.midiOut && this.midiOut !== port) {
      this.panicMidiOut();
    }
    this.midiOut = port || null;
    if (!this.midiOut) {
      this.useMidiOut = false;
    } else if (typeof enabled === 'boolean') {
      this.useMidiOut = enabled;
    }
  }

  sendMidiNoteOn(midi, velocity = 0.82, timestamp = undefined) {
    if (!this.midiOut || !this.useMidiOut) return false;
    const note = midi & 0x7f;
    const vel7 = Math.max(1, Math.min(127, Math.round(velocity <= 1 ? velocity * 127 : velocity)));
    const nextGen = (this._midiOutNoteGen.get(note) || 0) + 1;
    this._midiOutNoteGen.set(note, nextGen);
    const hasTs = Number.isFinite(timestamp);
    try {
      if (this.midiOutActiveNotes.has(note)) {
        if (hasTs) this.midiOut.send([0x80, note, 0], Math.max(0, timestamp - 1));
        else this.midiOut.send([0x80, note, 0]);
      }
      if (hasTs) this.midiOut.send([0x90, note, vel7], timestamp);
      else this.midiOut.send([0x90, note, vel7]);
      this.midiOutActiveNotes.add(note);
      return nextGen;
    } catch (_) {
      return false;
    }
  }

  sendMidiNoteOff(midi, expectedGen = null, timestamp = undefined) {
    if (!this.midiOut) return false;
    const note = midi & 0x7f;
    if (expectedGen !== null && this._midiOutNoteGen.get(note) !== expectedGen) {
      return false;
    }
    this.midiOutActiveNotes.delete(note);
    try {
      if (Number.isFinite(timestamp)) this.midiOut.send([0x80, note, 0], timestamp);
      else this.midiOut.send([0x80, note, 0]);
      return true;
    } catch (_) {
      return false;
    }
  }

  sendMidiSustainCC(ccValue, timestamp = undefined) {
    if (!this.midiOut || !this.useMidiOut) return false;
    const msg = [0xb0, 64, Math.max(0, Math.min(127, Math.round(ccValue)))];
    try {
      if (Number.isFinite(timestamp)) this.midiOut.send(msg, timestamp);
      else this.midiOut.send(msg);
      return true;
    } catch (_) {
      return false;
    }
  }

  panicMidiOut() {
    this._midiOutTimers.forEach(t => clearTimeout(t));
    this._midiOutTimers = [];
    this._midiOutNoteGen.clear();
    if (!this.midiOut) {
      this.midiOutActiveNotes.clear();
      return;
    }
    try {
      for (const note of this.midiOutActiveNotes) {
        this.midiOut.send([0x80, note & 0x7f, 0]);
      }
      this.midiOutActiveNotes.clear();
      // Sustain pedal off (CC 64 = 0) + All Notes Off (CC 123 = 0)
      this.midiOut.send([0xb0, 64, 0]);
      this.midiOut.send([0xb0, 123, 0]);
    } catch (_) {}
  }

  playNote(midi, velocity = 0.82, delay = 0, dur = 1.2) {
    if (!this.enabled) return;
    if (this.midiOut && this.useMidiOut) {
      const startMs = Math.max(0, Math.round(delay * 1000));
      const holdMs = Math.max(120, Math.round(dur * 1000));
      const trigger = () => {
        const gen = this.sendMidiNoteOn(midi, velocity);
        if (gen) {
          this._midiOutTimers.push(setTimeout(() => this.sendMidiNoteOff(midi, gen), holdMs));
        }
      };
      if (startMs === 0) trigger();
      else this._midiOutTimers.push(setTimeout(trigger, startMs));
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      this.playWavFallback(midi, delay);
      return;
    }
    if (ctx.state === 'running') {
      this.scheduleNote(ctx, midi, velocity, delay, dur);
      return;
    }
    const res = ctx.resume();
    if (res && typeof res.then === 'function') {
      res.then(() => {
        if (this.onStateChange) this.onStateChange(this.getStatus());
        if (ctx.state === 'running') this.scheduleNote(ctx, midi, velocity, delay, dur);
        else this.playWavFallback(midi, delay);
      }).catch(() => this.playWavFallback(midi, delay));
    } else {
      this.playWavFallback(midi, delay);
    }
  }

  startHeldVoice(ctx, midi, velocity) {
    // Smoothly crossfade any existing ringing instance of this exact note (no harsh chop)
    if (this.voices.has(midi)) this.dampVoice(midi, 0.045);

    const now = ctx.currentTime;
    if (this.timbre === 'grand') {
      const v = this.buildGrandPianoVoice(ctx, midi, velocity, now, 2.0, true);
      const stopTimer = setTimeout(() => {
        if (this.voices.get(midi)?.stopTimer === stopTimer) {
          this.dampVoice(midi, 0.12);
        }
      }, v.maxHoldSec * 1000);
      this.voices.set(midi, { ctx, oscs: v.oscs, env: v.env, releaseSec: v.releaseSec, stopTimer });
      return;
    }

    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();

    let releaseSec = 0.18;
    let maxHoldSec = 6.5;

    if (this.timbre === 'harpsichord') {
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);
      filter.frequency.setValueAtTime(Math.min(6200, freq * 11), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(850, freq * 2.2), now + 2.2);
      g2.gain.setValueAtTime(0.20, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.30 * velocity, now + 0.004);
      // Natural long plucked decay while held/sustained
      env.gain.exponentialRampToValueAtTime(0.018 * velocity, now + 3.2);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 5.0);
      releaseSec = 0.09;
      maxHoldSec = 5.2;
    } else if (this.timbre === 'piano') {
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);
      filter.frequency.setValueAtTime(Math.min(4200, freq * 7), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(460, freq * 1.5), now + 3.8);
      g2.gain.setValueAtTime(0.18, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.34 * velocity, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.025 * velocity, now + 4.5);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 7.5);
      releaseSec = 0.18;
      maxHoldSec = 7.8;
    } else if (this.timbre === 'pad') {
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 1.003, now);
      filter.frequency.setValueAtTime(1800, now);
      g2.gain.setValueAtTime(0.35, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.28 * velocity, now + 0.09);
      // Pad sustains steadily while key or pedal is held
      env.gain.setTargetAtTime(0.22 * velocity, now + 0.12, 0.5);
      releaseSec = 0.45;
      maxHoldSec = 14.0;
    } else {
      // Warm Rhodes — rich long sustain when pedal is held
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);
      filter.frequency.setValueAtTime(Math.min(3400, freq * 6), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 1.8), now + 4.0);
      g2.gain.setValueAtTime(0.24, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.38 * velocity, now + 0.01);
      env.gain.exponentialRampToValueAtTime(0.03 * velocity, now + 4.8);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 8.0);
      releaseSec = 0.22;
      maxHoldSec = 8.2;
    }

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(env);
    env.connect(this.master || ctx.destination);

    osc1.start(now);
    osc2.start(now);

    const stopTimer = setTimeout(() => {
      if (this.voices.get(midi)?.stopTimer === stopTimer) {
        this.dampVoice(midi, 0.1);
      }
    }, maxHoldSec * 1000);

    this.voices.set(midi, { ctx, oscs: [osc1, osc2], env, releaseSec, stopTimer });
  }

  dampVoice(midi, customRelease = null) {
    const v = this.voices.get(midi);
    if (!v) return;
    this.voices.delete(midi);
    clearTimeout(v.stopTimer);
    try {
      const now = v.ctx.currentTime;
      const rel = Math.max(0.035, customRelease !== null ? customRelease : v.releaseSec);
      if (typeof v.env.gain.cancelAndHoldAtTime === 'function') {
        v.env.gain.cancelAndHoldAtTime(now);
      } else {
        v.env.gain.cancelScheduledValues(now);
        const cur = Math.max(0.0002, v.env.gain.value);
        v.env.gain.setValueAtTime(cur, now);
      }
      // Smooth exponential damper tail with zero click or volume snap
      v.env.gain.setTargetAtTime(0.0001, now, rel / 4.5);
      const oscList = v.oscs || [v.osc1, v.osc2].filter(Boolean);
      oscList.forEach(o => o.stop(now + rel + 0.08));
    } catch (_) {}
  }

  // Gentle partial damping when an analog sustain pedal is held in the half-pedal zone
  halfDampVoice(midi, pedalDepth) {
    const v = this.voices.get(midi);
    if (!v) return;
    try {
      const now = v.ctx.currentTime;
      if (typeof v.env.gain.cancelAndHoldAtTime === 'function') {
        v.env.gain.cancelAndHoldAtTime(now);
      }
      // Deeper pedal = longer singing decay (0.45s at light touch -> 2.8s near full)
      const tau = 0.25 + pedalDepth * 1.4;
      v.env.gain.setTargetAtTime(0.0005, now, tau);
    } catch (_) {}
  }

  noteOn(midi, velocity = 0.82) {
    this.heldKeys.add(midi);
    this.sustainedKeys.delete(midi);
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) {
      this.playWavFallback(midi, 0);
      return;
    }
    if (ctx.state === 'running') {
      this.startHeldVoice(ctx, midi, velocity);
      return;
    }
    const res = ctx.resume();
    if (res && typeof res.then === 'function') {
      res.then(() => {
        if (this.onStateChange) this.onStateChange(this.getStatus());
        if (ctx.state === 'running') this.startHeldVoice(ctx, midi, velocity);
        else this.playWavFallback(midi, 0);
      }).catch(() => this.playWavFallback(midi, 0));
    } else {
      this.playWavFallback(midi, 0);
    }
  }

  noteOff(midi) {
    this.heldKeys.delete(midi);
    if (this.sustainDown) {
      this.sustainedKeys.add(midi);
      // If pedal is in analog half-damper range (0.22..0.74), gently brush the strings
      if (this.sustainValue < 0.74) {
        this.halfDampVoice(midi, this.sustainValue);
      }
      return;
    }
    this.dampVoice(midi);
  }

  // Continuous analog / half-damper sustain pedal handler (accepts MIDI CC 64 value 0..127)
  setSustainCC(ccValue) {
    const val = Math.max(0, Math.min(1, (ccValue || 0) / 127));
    this.sustainValue = val;
    // Hysteresis prevents jagged on/off chatter around a single midpoint threshold
    const wasDown = this.sustainDown;
    const isDown = wasDown ? val >= 0.20 : val >= 0.30;
    this.sustainDown = isDown;

    if (!isDown) {
      for (const midi of this.sustainedKeys) {
        if (!this.heldKeys.has(midi)) {
          this.dampVoice(midi);
        }
      }
      this.sustainedKeys.clear();
    } else if (val < 0.74 && this.sustainedKeys.size) {
      // Smoothly engage partial felt damping when easing an analog pedal halfway up
      for (const midi of this.sustainedKeys) {
        if (!this.heldKeys.has(midi)) {
          this.halfDampVoice(midi, val);
        }
      }
    }
    return isDown;
  }

  setSustain(isDown) {
    this.sustainValue = isDown ? 1.0 : 0.0;
    this.sustainDown = !!isDown;
    if (!this.sustainDown) {
      for (const midi of this.sustainedKeys) {
        if (!this.heldKeys.has(midi)) {
          this.dampVoice(midi);
        }
      }
      this.sustainedKeys.clear();
    }
  }

  allNotesOff() {
    this.heldKeys.clear();
    this.sustainedKeys.clear();
    this.sustainDown = false;
    this.sustainValue = 0;
    for (const midi of [...this.voices.keys()]) {
      this.dampVoice(midi, 0.06);
    }
    this.stopScheduledVoices(0.025);
    this.panicMidiOut();
  }

  playChord(notes, strum = 0.028, dur = 1.35, velocity = 0.82, emitHook = true) {
    const sorted = [...notes].sort((a, b) => a - b);
    sorted.forEach((n, i) => this.playNote(n, velocity, i * strum, dur));
    if (emitHook && this.onPlayChord) {
      this.onPlayChord(sorted, dur, velocity);
    }
  }

  cancelSequences() {
    this._theoryAudioGen = (this._theoryAudioGen || 0) + 1;
    if (this._seqTimers) {
      this._seqTimers.forEach(t => clearTimeout(t));
    }
    this._seqTimers = [];
    this.stopScheduledVoices(0.025);
    this.panicMidiOut();
    if (this.onCancelSequences) this.onCancelSequences();
  }

  playSequence(chordArrays, stepMs = 850, onStep = null) {
    this.cancelSequences();
    const leadIn = Math.max(0, this.sequenceLeadInMs || 0);
    if (this.onScheduleSequence) {
      this.onScheduleSequence({ kind: 'sequence', chordArrays, stepMs, leadIn });
    }
    chordArrays.forEach((notes, idx) => {
      const tid = setTimeout(() => {
        this.playChord(notes, 0.025, Math.max(0.8, stepMs / 1000), 0.82, false);
        if (onStep) onStep(notes, idx);
      }, leadIn + idx * stepMs);
      this._seqTimers.push(tid);
    });
  }

  playTimedEvents(events, onEvent = null, onDone = null) {
    this.cancelSequences();
    const leadIn = Math.max(0, this.sequenceLeadInMs || 0);
    if (this.onScheduleSequence) {
      this.onScheduleSequence({ kind: 'timed', events, leadIn });
    }
    let maxMs = 0;
    events.forEach((ev, idx) => {
      const ms = Math.max(0, Math.round(ev.timeMs || 0));
      maxMs = Math.max(maxMs, ms + Math.round((ev.dur || 0.5) * 1000));
      const tid = setTimeout(() => {
        const vel = ev.velocity !== undefined ? ev.velocity : 0.85;
        const dur = ev.dur || 0.7;
        (ev.notes || []).forEach((n, i) => this.playNote(n, vel, i * (ev.strum || 0), dur));
        if (onEvent) onEvent(ev, idx);
      }, leadIn + ms);
      this._seqTimers.push(tid);
    });
    if (onDone) {
      const doneId = setTimeout(onDone, leadIn + maxMs + 150);
      this._seqTimers.push(doneId);
    }
  }

  playPercussion(ctx, kind = 'beat', when = null, velocity = 0.85) {
    if (!ctx) return;
    try {
      const t = Number.isFinite(when) ? Math.max(ctx.currentTime, when) : ctx.currentTime;
      const vel = Math.max(0.1, Math.min(1, Number.isFinite(velocity) ? velocity : 0.85));
      const dest = this.master || ctx.destination;
      const env = ctx.createGain();
      const oscs = [];
      let stopAt = t + 0.06;

      if (kind === 'kick') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.exponentialRampToValueAtTime(52, t + 0.095);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.36 * vel, t + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
        osc.connect(env);
        env.connect(dest);
        stopAt = t + 0.125;
        osc.start(t);
        osc.stop(stopAt);
        oscs.push(osc);
      } else if (kind === 'accent') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1220, t);
        osc.frequency.exponentialRampToValueAtTime(880, t + 0.042);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.28 * vel, t + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0008, t + 0.045);
        osc.connect(env);

        // Short filtered click transient for crisp downbeat articulation
        const clickOsc = ctx.createOscillator();
        clickOsc.type = 'triangle';
        clickOsc.frequency.setValueAtTime(2400, t);
        const clickGain = ctx.createGain();
        clickGain.gain.setValueAtTime(0.10 * vel, t);
        clickGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.014);
        clickOsc.connect(clickGain);
        clickGain.connect(env);

        env.connect(dest);
        stopAt = t + 0.055;
        osc.start(t);
        clickOsc.start(t);
        osc.stop(stopAt);
        clickOsc.stop(t + 0.02);
        oscs.push(osc, clickOsc);
      } else if (kind === 'sub') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1760, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.11 * vel, t + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0008, t + 0.025);
        osc.connect(env);
        env.connect(dest);
        stopAt = t + 0.032;
        osc.start(t);
        osc.stop(stopAt);
        oscs.push(osc);
      } else {
        // 'beat' steady woodblock
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(820, t);
        osc.frequency.exponentialRampToValueAtTime(600, t + 0.038);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.19 * vel, t + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0008, t + 0.040);
        osc.connect(env);
        env.connect(dest);
        stopAt = t + 0.05;
        osc.start(t);
        osc.stop(stopAt);
        oscs.push(osc);
      }

      this._trackScheduledVoice(ctx, env, oscs, stopAt);
    } catch (_) {}
  }

  playTheoryAudio(plan, opts = {}) {
    this.cancelSequences();
    const events = Array.isArray(plan)
      ? plan
      : (plan && Array.isArray(plan.events) ? plan.events : []);
    const onStep = typeof opts.onStep === 'function' ? opts.onStep : null;
    const onDone = typeof opts.onDone === 'function' ? opts.onDone : null;

    if (!this.enabled || events.length === 0) {
      if (onDone) {
        try { onDone(); } catch (_) {}
      }
      return false;
    }

    const gen = this._theoryAudioGen;
    const activeTimbre = opts.timbre || (this.timbre === 'harpsichord' ? 'grand' : this.timbre);
    let ctx = null;
    try {
      ctx = this.ensureContext();
    } catch (_) {
      ctx = null;
    }

    const scheduleVisuals = (leadSec = 0.02) => {
      let maxSec = 0;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i] || {};
        const tSec = Math.max(0, Number(ev.timeSec) || 0);
        const durSec = Math.max(0.08, Number(ev.dur) || 0.65);
        maxSec = Math.max(maxSec, tSec + durSec);
        if (onStep && ev.stepIdx !== undefined && ev.stepIdx !== null) {
          const tid = setTimeout(() => {
            if (this._theoryAudioGen !== gen) return;
            try { onStep(ev.stepIdx, ev); } catch (_) {}
          }, Math.max(0, Math.round((leadSec + tSec) * 1000)));
          this._seqTimers.push(tid);
        }
      }
      if (onDone) {
        const doneTid = setTimeout(() => {
          if (this._theoryAudioGen !== gen) return;
          try { onDone(); } catch (_) {}
        }, Math.max(60, Math.round((leadSec + maxSec + 0.08) * 1000)));
        this._seqTimers.push(doneTid);
      }
    };

    const scheduleAllOnCtx = (audioCtx) => {
      if (this._theoryAudioGen !== gen) return;
      const baseTime = audioCtx.currentTime + 0.02;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i] || {};
        const tSec = Math.max(0, Number(ev.timeSec) || 0);
        const when = baseTime + tSec;
        const vel = ev.vel !== undefined ? ev.vel : (ev.velocity !== undefined ? ev.velocity : 0.84);
        const dur = Math.max(0.08, Number(ev.dur) || 0.75);
        const strum = Math.max(0, Number(ev.strum) || 0);

        if (ev.perc) {
          this.playPercussion(audioCtx, ev.perc, when, vel);
        }
        if (Array.isArray(ev.notes) && ev.notes.length > 0) {
          const ordered = ev.preserveOrder ? [...ev.notes] : [...ev.notes].sort((a, b) => a - b);
          for (let nIdx = 0; nIdx < ordered.length; nIdx++) {
            const midi = ordered[nIdx];
            if (!Number.isFinite(midi)) continue;
            const delayFromNow = Math.max(0, (when - audioCtx.currentTime) + nIdx * strum);
            this.scheduleNote(audioCtx, midi, vel, delayFromNow, dur, activeTimbre);
          }
        }
      }
      scheduleVisuals(0.02);
    };

    if (!ctx) {
      // Safe headless / non-WebAudio fallback: still drive visual callbacks without throwing
      scheduleVisuals(0.01);
      return true;
    }

    if (ctx.state === 'running') {
      scheduleAllOnCtx(ctx);
      return true;
    }

    try {
      const resumePromise = typeof ctx.resume === 'function' ? ctx.resume() : null;
      if (resumePromise && typeof resumePromise.then === 'function') {
        resumePromise.then(() => {
          if (this._theoryAudioGen !== gen) return;
          if (this.onStateChange) this.onStateChange(this.getStatus());
          if (ctx.state === 'running') {
            scheduleAllOnCtx(ctx);
          } else {
            scheduleVisuals(0.01);
          }
        }).catch(() => {
          if (this._theoryAudioGen === gen) scheduleVisuals(0.01);
        });
      } else {
        scheduleVisuals(0.01);
      }
    } catch (_) {
      scheduleVisuals(0.01);
    }
    return true;
  }

  playClick(accent = false) {
    if (!this.enabled) return;
    let ctx = null;
    try {
      ctx = this.ensureContext();
    } catch (_) {
      return;
    }
    if (!ctx) return;
    const fire = () => {
      try {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(accent ? 1200 : 840, now);
        g.gain.setValueAtTime(accent ? 0.22 : 0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.connect(g);
        g.connect(this.master || ctx.destination);
        osc.start(now);
        osc.stop(now + 0.06);
        this._trackScheduledVoice(ctx, g, [osc], now + 0.06);
      } catch (_) {}
    };
    if (ctx.state === 'running') {
      fire();
    } else if (typeof ctx.resume === 'function') {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this.onStateChange) this.onStateChange(this.getStatus());
          fire();
        }).catch(() => {});
      }
    }
  }

  startMetronome(bpm = 90, onBeat = null, mode = 'all', beatsPerBar = 4) {
    this.stopMetronome();
    this.ensureContext();
    this.metronomeBeat = 0;
    const rawBpb = Number(beatsPerBar);
    const bpb = Math.max(2, Math.min(12, Math.round(Number.isFinite(rawBpb) && rawBpb > 0 ? rawBpb : 4)));
    const interval = Math.max(250, Math.round(60000 / Math.max(40, Math.min(200, bpm))));
    const tick = () => {
      const beat = this.metronomeBeat % bpb;
      const shouldClick =
        mode === 'all' ||
        (mode === 'backbeat' && (beat === 1 || (bpb >= 4 && beat === 3))) ||
        (mode === 'bar1' && beat === 0);
      if (shouldClick) this.playClick(beat === 0 || (mode === 'backbeat' && beat === 1));
      if (onBeat) onBeat(beat);
      this.metronomeBeat++;
    };
    tick();
    this.metronomeTimer = setInterval(tick, interval);
    return true;
  }

  toggleMetronome(bpm = 90, onBeat = null, mode = 'all', beatsPerBar = 4) {
    if (this.metronomeTimer) {
      this.stopMetronome();
      return false;
    }
    return this.startMetronome(bpm, onBeat, mode, beatsPerBar);
  }

  stopMetronome() {
    if (this.metronomeTimer) {
      clearInterval(this.metronomeTimer);
      this.metronomeTimer = null;
    }
  }
}

// ============================================================================
// Optional BYO AI Key Tutor (Gemini Helium / OpenAI — 100% client-side)
// ============================================================================
export const GEMINI_DEFAULT_MODEL = 'gemini-helium';

const DEFAULT_COACH_SYSTEM = 'You are a warm, plain-English piano & music theory coach. Explain chords using musical gravity (Home, Journey, Tension), shared notes, and half-step magnets before naming jargon. Keep answers crisp and actionable.';

const VALID_GEMINI_THINKING_LEVELS = new Set(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH']);

export function resolveGeminiModel(provider) {
  if (!provider || provider === 'gemini' || provider === 'gemini-4-helium') return GEMINI_DEFAULT_MODEL;
  if (provider.startsWith('gemini-')) return provider;
  return GEMINI_DEFAULT_MODEL;
}

export function buildGeminiRequestPayload({
  prompt,
  attachments = [],
  useSearch = false,
  thinkingLevel = 'LOW',
  systemInstruction = DEFAULT_COACH_SYSTEM,
  responseMimeType = null,
}) {
  const level = VALID_GEMINI_THINKING_LEVELS.has(String(thinkingLevel || '').toUpperCase())
    ? String(thinkingLevel).toUpperCase()
    : 'LOW';
  const cleanMime = typeof responseMimeType === 'string' && responseMimeType.trim()
    ? responseMimeType.trim()
    : null;

  const parts = [];
  if (Array.isArray(attachments)) {
    for (const att of attachments) {
      if (att && att.mimeType && att.data) {
        parts.push({
          inline_data: {
            mime_type: att.mimeType,
            data: att.data,
          },
        });
      }
    }
  }
  parts.push({ text: prompt || '' });

  const generationConfig = {
    thinkingConfig: {
      thinkingLevel: level,
    },
  };
  if (cleanMime) {
    generationConfig.responseMimeType = cleanMime;
  }

  const payload = {
    systemInstruction: {
      parts: [{ text: systemInstruction || DEFAULT_COACH_SYSTEM }],
    },
    contents: [{ role: 'user', parts }],
    generationConfig,
  };

  // Gemini API rejects combining Google Search tools with responseMimeType (e.g. application/json)
  if (useSearch && !cleanMime) {
    payload.tools = [{ google_search: {} }];
  }
  return payload;
}

export function extractGeminiResponseText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(p => typeof p?.text === 'string' && !p.thought)
    .map(p => p.text)
    .join('\n')
    .trim();
}

export function extractGeminiGroundingSources(data) {
  const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set();
  const sources = [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    const title = ch?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: title || uri, uri });
    }
  }
  return sources.slice(0, 4);
}

export async function fileToInlineAttachment(file) {
  if (!file) throw new Error('No file selected');
  const mimeType = file.type || (file.name?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

  const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(blob);
  });

  // Compress oversized smartphone camera photos (keep crisp notation up to 1800px)
  if (mimeType.startsWith('image/') && typeof document !== 'undefined' && typeof Image !== 'undefined' && file.size > 900 * 1024) {
    try {
      const rawUrl = await readAsDataUrl(file);
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = rawUrl;
      });
      const maxDim = 1800;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressedUrl = canvas.toDataURL('image/jpeg', 0.88);
      const base64 = compressedUrl.split(',')[1] || '';
      return { mimeType: 'image/jpeg', data: base64, name: file.name || 'photo.jpg' };
    } catch (_) {
      // Fall through to raw DataURL if canvas decode isn't available
    }
  }

  const dataUrl = await readAsDataUrl(file);
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return { mimeType, data: base64, name: file.name || 'upload' };
}

export async function callOptionalAiTutor({
  provider = 'gemini',
  apiKey,
  prompt,
  attachments = [],
  useSearch = false,
  thinkingLevel = 'LOW',
  systemInstruction = DEFAULT_COACH_SYSTEM,
  returnMeta = false,
  responseMimeType = null,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('No API key configured');
  }
  const key = apiKey.trim();
  const cleanMime = typeof responseMimeType === 'string' && responseMimeType.trim()
    ? responseMimeType.trim()
    : null;

  if (provider === 'openai') {
    const hasPdf = Array.isArray(attachments) && attachments.some(a => a?.mimeType === 'application/pdf');
    if (hasPdf) {
      throw new Error('PDF sheet scanning requires Google Gemini Helium (switch AI provider in Tools → AI Key).');
    }
    const userContent = Array.isArray(attachments) && attachments.length
      ? [
          { type: 'text', text: prompt },
          ...attachments.map(a => ({
            type: 'image_url',
            image_url: { url: `data:${a.mimeType};base64,${a.data}` },
          })),
        ]
      : prompt;
    const openaiBody = {
      model: 'gpt-4o-mini',
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemInstruction || DEFAULT_COACH_SYSTEM },
        { role: 'user', content: userContent },
      ],
    };
    if (cleanMime && cleanMime.toLowerCase() === 'application/json') {
      openaiBody.response_format = { type: 'json_object' };
    }
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
      },
      body: JSON.stringify(openaiBody),
    });
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json())?.error?.message || ''; } catch (_) {}
      throw new Error(`OpenAI API error (${res.status})${detail ? `: ${detail}` : ''}`);
    }
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content || '';
    return returnMeta ? { text, sources: [], model: 'gpt-4o-mini', grounded: false } : text;
  } else {
    // Google Gemini Helium API (gemini-helium)
    const modelId = resolveGeminiModel(provider);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(key)}`;

    const sendGemini = async (withSearch) => {
      const payload = buildGeminiRequestPayload({
        prompt,
        attachments,
        useSearch: withSearch,
        thinkingLevel,
        systemInstruction,
        responseMimeType: cleanMime,
      });
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    };

    let grounded = Boolean(useSearch && !cleanMime);
    let result = await sendGemini(grounded);

    // If Search Grounding isn't enabled on this key/tier, gracefully retry without tools
    if (!result.ok && grounded && (result.status === 400 || result.status === 403)) {
      grounded = false;
      result = await sendGemini(false);
    }

    if (!result.ok) {
      const detail = result.data?.error?.message || '';
      throw new Error(`Gemini API error (${result.status})${detail ? `: ${detail}` : ''}`);
    }

    const text = extractGeminiResponseText(result.data);
    const sources = extractGeminiGroundingSources(result.data);
    return returnMeta ? { text, sources, model: modelId, grounded: grounded && sources.length > 0 } : text;
  }
}

// ============================================================================
// Real-Time MIDI Recorder, Playback Engine & Standard MIDI File (.mid) Encoder
// ============================================================================
function recMonotonicMs() {
  return (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();
}

export class MidiRecorder {
  constructor() {
    this.recording = false;
    this.startMs = 0;
    this.events = [];      // [{ t, type: 'noteOn'|'noteOff'|'cc', midi?, vel?, controller?, value? }]
    this.activeNotes = new Set();
    this.lastTake = null;  // { events, durationMs, noteCount }
  }

  start(nowMs = recMonotonicMs()) {
    this.recording = true;
    this.startMs = nowMs;
    this.events = [];
    this.activeNotes.clear();
  }

  recordNoteOn(midi, velocity = 0.82, nowMs = recMonotonicMs()) {
    if (!this.recording) return;
    const t = Math.max(0, Math.round(nowMs - this.startMs));
    const vel = Math.max(1, Math.min(127, Math.round(velocity <= 1 ? velocity * 127 : velocity)));
    this.activeNotes.add(midi);
    this.events.push({ t, type: 'noteOn', midi, vel });
  }

  recordNoteOff(midi, nowMs = recMonotonicMs()) {
    if (!this.recording) return;
    const t = Math.max(0, Math.round(nowMs - this.startMs));
    this.activeNotes.delete(midi);
    this.events.push({ t, type: 'noteOff', midi, vel: 0 });
  }

  recordSustain(val, nowMs = recMonotonicMs()) {
    if (!this.recording) return;
    const t = Math.max(0, Math.round(nowMs - this.startMs));
    const value = typeof val === 'number' ? Math.max(0, Math.min(127, Math.round(val))) : (val ? 127 : 0);
    this.events.push({ t, type: 'cc', controller: 64, value });
  }

  stop(nowMs = recMonotonicMs()) {
    if (!this.recording) return this.lastTake;
    this.recording = false;
    const endT = Math.max(0, Math.round(nowMs - this.startMs));
    // Close any notes still held when Stop was pressed
    for (const midi of this.activeNotes) {
      this.events.push({ t: endT, type: 'noteOff', midi, vel: 0 });
    }
    this.activeNotes.clear();

    if (!this.events.length) {
      this.lastTake = null;
      return null;
    }

    // Stable chronological sort in case hardware MIDI timestamps arrived in bursts
    const ordered = this.events
      .map((e, idx) => ({ e, idx }))
      .sort((a, b) => (a.e.t - b.e.t) || (a.idx - b.idx))
      .map(x => x.e);

    // Trim leading silence so playback starts immediately on event 1
    const firstT = ordered[0].t;
    const trimmed = ordered.map(e => ({ ...e, t: Math.max(0, e.t - firstT) }));
    const durationMs = trimmed.length ? trimmed[trimmed.length - 1].t : 0;
    const noteCount = trimmed.filter(e => e.type === 'noteOn').length;
    this.lastTake = { events: trimmed, durationMs, noteCount };
    return this.lastTake;
  }

  clear() {
    this.recording = false;
    this.events = [];
    this.activeNotes.clear();
    this.lastTake = null;
  }
}

/**
 * Resolve raw recorded MIDI events (`noteOn`, `noteOff`, `cc` 64 sustain pedal)
 * into exact sounding notes `{ midi, startMs, durMs, vel, velNorm }` so the
 * Web Audio hardware clock scheduler plays simultaneous LH + RH chords with
 * 0.0ms inter-hand jitter while faithfully honoring sustain pedal holds!
 */
export function resolveRecordedTakeNotes(events, totalDurMs = 4000) {
  const ordered = (Array.isArray(events) ? events : [])
    .map((e, idx) => ({ e, idx }))
    .sort((a, b) => ((a.e.t || 0) - (b.e.t || 0)) || (a.idx - b.idx))
    .map(x => x.e);

  const safeEnd = Math.max(
    300,
    Math.round(Number(totalDurMs) || (ordered.length ? (ordered[ordered.length - 1].t || 0) + 400 : 1000))
  );

  const notes = [];
  const activeHeld = new Map();     // midi -> noteObj currently held by finger
  const sustained = new Map();      // midi -> noteObj released by finger while pedal down
  let pedalDown = false;

  const finishNote = (noteObj, endMs) => {
    noteObj.durMs = Math.max(60, Math.min(8000, Math.round(endMs - noteObj.startMs)));
  };

  for (const ev of ordered) {
    const t = Math.max(0, Number(ev.t) || 0);
    if (ev.type === 'noteOn' && Number.isFinite(ev.midi)) {
      const midi = Math.round(ev.midi);
      // Re-striking a ringing note cleanly ends the prior instance at the exact onset
      if (activeHeld.has(midi)) {
        finishNote(activeHeld.get(midi), t);
        activeHeld.delete(midi);
      }
      if (sustained.has(midi)) {
        finishNote(sustained.get(midi), t);
        sustained.delete(midi);
      }
      const vel = Math.max(1, Math.min(127, Math.round(Number(ev.vel) || 96)));
      const velNorm = Math.max(0.14, Math.min(1.0, 0.08 + 0.92 * Math.pow(vel / 127, 1.35)));
      const noteObj = { midi, startMs: t, durMs: 500, vel, velNorm };
      notes.push(noteObj);
      activeHeld.set(midi, noteObj);
    } else if (ev.type === 'noteOff' && Number.isFinite(ev.midi)) {
      const midi = Math.round(ev.midi);
      const held = activeHeld.get(midi);
      if (held) {
        activeHeld.delete(midi);
        if (pedalDown) {
          sustained.set(midi, held);
        } else {
          finishNote(held, t);
        }
      }
    } else if (ev.type === 'cc' && ev.controller === 64) {
      const val = Number(ev.value) || 0;
      const nextDown = pedalDown ? val >= 26 : val >= 38;
      if (pedalDown && !nextDown) {
        for (const n of sustained.values()) {
          finishNote(n, t);
        }
        sustained.clear();
      }
      pedalDown = nextDown;
    }
  }

  // Close any notes still ringing at end of slice
  for (const n of activeHeld.values()) finishNote(n, safeEnd);
  for (const n of sustained.values()) finishNote(n, safeEnd);

  notes.sort((a, b) => (a.startMs - b.startMs) || (a.midi - b.midi));
  return notes;
}

function writeVlq(val) {
  let v = Math.max(0, Math.round(val));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

// Encodes recorded MIDI events into a standard SMF Format 0 binary .mid file (120 BPM, 480 TPQ)
export function encodeStandardMidiFile(events, bpm = 120) {
  const tpq = 480;
  const usPerBeat = Math.round(60000000 / Math.max(30, Math.min(240, bpm)));
  const msPerTick = 60000 / (Math.max(30, Math.min(240, bpm)) * tpq);

  const track = [];
  // Meta event: Set Tempo (FF 51 03 tt tt tt)
  track.push(0x00, 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff);

  const sorted = [...(events || [])].sort((a, b) => a.t - b.t);
  let lastTick = 0;
  for (const ev of sorted) {
    const tick = Math.max(lastTick, Math.round((ev.t || 0) / msPerTick));
    const delta = tick - lastTick;
    lastTick = tick;

    if (ev.type === 'noteOn') {
      const vel = Math.max(1, Math.min(127, ev.vel || 96));
      track.push(...writeVlq(delta), 0x90, ev.midi & 0x7f, vel);
    } else if (ev.type === 'noteOff') {
      track.push(...writeVlq(delta), 0x80, ev.midi & 0x7f, 0x00);
    } else if (ev.type === 'cc') {
      track.push(...writeVlq(delta), 0xb0, (ev.controller ?? 64) & 0x7f, (ev.value ?? 0) & 0x7f);
    }
  }

  // Meta event: End of Track (FF 2F 00)
  track.push(0x00, 0xff, 0x2f, 0x00);

  const trackLen = track.length;
  const out = new Uint8Array(14 + 8 + trackLen);
  // Header chunk: MThd, len=6, format=0, ntrks=1, division=tpq
  out.set([
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00,
    0x00, 0x01,
    (tpq >> 8) & 0xff, tpq & 0xff,
    // Track chunk: MTrk, len
    0x4d, 0x54, 0x72, 0x6b,
    (trackLen >>> 24) & 0xff, (trackLen >>> 16) & 0xff, (trackLen >>> 8) & 0xff, trackLen & 0xff,
  ], 0);
  out.set(track, 22);
  return out;
}

export function formatMidiTakeForCopy(take, flat = false) {
  if (!take || !take.events || !take.events.length) return '';
  const notes = [];
  const open = new Map();
  for (const ev of take.events) {
    if (ev.type === 'noteOn') {
      open.set(ev.midi, { t: ev.t, midi: ev.midi, vel: ev.vel });
    } else if (ev.type === 'noteOff' && open.has(ev.midi)) {
      const start = open.get(ev.midi);
      open.delete(ev.midi);
      notes.push({
        tSec: Number((start.t / 1000).toFixed(2)),
        durSec: Number((Math.max(40, ev.t - start.t) / 1000).toFixed(2)),
        midi: start.midi,
        note: midiName(start.midi, flat),
        vel: start.vel,
      });
    }
  }
  for (const [, start] of open) {
    notes.push({
      tSec: Number((start.t / 1000).toFixed(2)),
      durSec: 0.5,
      midi: start.midi,
      note: midiName(start.midi, flat),
      vel: start.vel,
    });
  }
  notes.sort((a, b) => a.tSec - b.tSec || a.midi - b.midi);

  const lines = [
    `# KeySense MIDI Recording (${(take.durationMs / 1000).toFixed(1)}s · ${notes.length} notes)`,
    ...notes.map(n => `${n.tSec.toFixed(2)}s\t${n.note} (${n.midi})\tdur:${n.durSec.toFixed(2)}s\tvel:${n.vel}`),
    '',
    'JSON:',
    JSON.stringify({ format: 'keysense-midi-v1', durationMs: take.durationMs, notes, events: take.events }),
  ];
  return lines.join('\n');
}

// ============================================================================
// iOS Safari AudioSession-Safe Microphone Acquisition Helper
// ============================================================================
export function restorePlaybackAudioSession() {
  try {
    if (typeof navigator !== 'undefined' && 'audioSession' in navigator && navigator.audioSession) {
      navigator.audioSession.type = 'playback';
    }
  } catch (_) {}
}

export async function requestMicrophoneStream({ rawInstrument = false } = {}) {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    const err = new Error('Microphone access is unavailable in this browser');
    err.name = 'NotSupportedError';
    throw err;
  }

  const setSession = (type) => {
    try {
      if ('audioSession' in navigator && navigator.audioSession) {
        navigator.audioSession.type = type;
      }
    } catch (_) {}
  };

  // Switch iOS Safari AudioSession from 'playback' -> 'play-and-record' BEFORE getUserMedia!
  // On iOS Safari, calling getUserMedia while audioSession.type === 'playback' throws InvalidStateError.
  setSession('play-and-record');

  const preferredConstraints = rawInstrument
    ? { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }
    : { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };

  try {
    return await navigator.mediaDevices.getUserMedia(preferredConstraints);
  } catch (firstErr) {
    if (firstErr?.name === 'NotAllowedError' || firstErr?.name === 'PermissionDeniedError') {
      setSession('playback');
      throw firstErr;
    }
    if (firstErr?.name === 'InvalidStateError') {
      setSession('auto');
      await new Promise(r => setTimeout(r, 40));
      setSession('play-and-record');
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (secondErr) {
      if (secondErr?.name === 'InvalidStateError') {
        // Final iOS fallback: let WebKit auto-select its native recording route, then upgrade to play-and-record
        setSession('auto');
        await new Promise(r => setTimeout(r, 40));
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          setSession('play-and-record');
          return stream;
        } catch (thirdErr) {
          setSession('playback');
          throw thirdErr;
        }
      }
      setSession('playback');
      throw secondErr;
    }
  }
}


