// ============================================================================
// KeySense Audio Synth (Web Audio + iOS AudioSession + WAV Fallback),
// Web MIDI Controller & Optional BYO AI Tutor
// ============================================================================

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.timbre = 'rhodes'; // 'rhodes' | 'piano' | 'pad'
    this.unlocked = false;
    this.wavCache = new Map();
    this.onStateChange = null;
    this.metronomeTimer = null;
    this.metronomeBeat = 0;
    this.voices = new Map();       // midi -> { osc1, osc2, env, releaseSec, stopTimer }
    this.heldKeys = new Set();     // physically held keys
    this.sustainedKeys = new Set();// keys kept ringing by sustain pedal
    this.sustainDown = false;
  }

  configureAudioSession() {
    try {
      if ('audioSession' in navigator && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {}
  }

  ensureContext() {
    if (!this.enabled) return null;
    this.configureAudioSession();
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.16;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.92;
        comp.connect(gain);
        gain.connect(this.ctx.destination);
        this.master = comp;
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
    return this.ctx;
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

  scheduleNote(ctx, midi, velocity, delay, dur) {
    const now = ctx.currentTime + delay;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);

    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();

    if (this.timbre === 'harpsichord') {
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
    } else if (this.timbre === 'piano') {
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
    } else if (this.timbre === 'pad') {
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

    const stopAt = now + dur + (this.timbre === 'pad' ? 0.5 : 0.08);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  playNote(midi, velocity = 0.82, delay = 0, dur = 1.2) {
    if (!this.enabled) return;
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
    // Cleanly fade any existing ringing instance of this exact note
    if (this.voices.has(midi)) this.dampVoice(midi, 0.015);

    const now = ctx.currentTime;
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

    this.voices.set(midi, { ctx, osc1, osc2, env, releaseSec, stopTimer });
  }

  dampVoice(midi, customRelease = null) {
    const v = this.voices.get(midi);
    if (!v) return;
    this.voices.delete(midi);
    clearTimeout(v.stopTimer);
    try {
      const now = v.ctx.currentTime;
      const rel = customRelease !== null ? customRelease : v.releaseSec;
      v.env.gain.cancelScheduledValues(now);
      const cur = Math.max(0.0002, v.env.gain.value);
      v.env.gain.setValueAtTime(cur, now);
      v.env.gain.exponentialRampToValueAtTime(0.0001, now + rel);
      v.osc1.stop(now + rel + 0.03);
      v.osc2.stop(now + rel + 0.03);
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
      return;
    }
    this.dampVoice(midi);
  }

  setSustain(isDown) {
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
    for (const midi of [...this.voices.keys()]) {
      this.dampVoice(midi, 0.06);
    }
  }

  playChord(notes, strum = 0.028, dur = 1.35, velocity = 0.82) {
    const sorted = [...notes].sort((a, b) => a - b);
    sorted.forEach((n, i) => this.playNote(n, velocity, i * strum, dur));
  }

  cancelSequences() {
    if (this._seqTimers) {
      this._seqTimers.forEach(t => clearTimeout(t));
    }
    this._seqTimers = [];
  }

  playSequence(chordArrays, stepMs = 850, onStep = null) {
    this.cancelSequences();
    chordArrays.forEach((notes, idx) => {
      const tid = setTimeout(() => {
        this.playChord(notes, 0.025, Math.max(0.8, stepMs / 1000));
        if (onStep) onStep(notes, idx);
      }, idx * stepMs);
      this._seqTimers.push(tid);
    });
  }

  playTimedEvents(events, onEvent = null, onDone = null) {
    this.cancelSequences();
    let maxMs = 0;
    events.forEach((ev, idx) => {
      const ms = Math.max(0, Math.round(ev.timeMs || 0));
      maxMs = Math.max(maxMs, ms + Math.round((ev.dur || 0.5) * 1000));
      const tid = setTimeout(() => {
        const vel = ev.velocity !== undefined ? ev.velocity : 0.85;
        const dur = ev.dur || 0.7;
        (ev.notes || []).forEach((n, i) => this.playNote(n, vel, i * (ev.strum || 0), dur));
        if (onEvent) onEvent(ev, idx);
      }, ms);
      this._seqTimers.push(tid);
    });
    if (onDone) {
      const doneId = setTimeout(onDone, maxMs + 150);
      this._seqTimers.push(doneId);
    }
  }

  playClick(accent = false) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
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
  }

  toggleMetronome(bpm = 90, onBeat = null) {
    if (this.metronomeTimer) {
      clearInterval(this.metronomeTimer);
      this.metronomeTimer = null;
      return false;
    }
    this.ensureContext();
    this.metronomeBeat = 0;
    const interval = Math.max(250, Math.round(60000 / Math.max(40, Math.min(200, bpm))));
    const tick = () => {
      const beat = this.metronomeBeat % 4;
      this.playClick(beat === 0);
      if (onBeat) onBeat(beat);
      this.metronomeBeat++;
    };
    tick();
    this.metronomeTimer = setInterval(tick, interval);
    return true;
  }

  stopMetronome() {
    if (this.metronomeTimer) {
      clearInterval(this.metronomeTimer);
      this.metronomeTimer = null;
    }
  }
}

// ============================================================================
// Optional BYO AI Key Tutor (Gemini / OpenAI — 100% client-side, user's key)
// ============================================================================
export async function callOptionalAiTutor({ provider, apiKey, prompt }) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('No API key configured');
  }
  const key = apiKey.trim();

  if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.4,
        messages: [
          {
            role: 'system',
            content: 'You are a warm, plain-English piano & music theory coach. Explain chords using musical gravity (Home, Journey, Tension), shared notes, and half-step magnets before naming jargon. Keep answers crisp and actionable.'
          },
          { role: 'user', content: prompt }
        ]
      })
    });
    if (!res.ok) throw new Error(`OpenAI API error (${res.status})`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } else {
    // Gemini API
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: `You are a warm, plain-English piano & music theory coach. Explain chords using musical gravity (Home, Journey, Tension), shared notes, and half-step magnets before naming jargon. Keep answers crisp and actionable.\n\n${prompt}`
          }]
        }]
      })
    });
    if (!res.ok) throw new Error(`Gemini API error (${res.status})`);
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
}
