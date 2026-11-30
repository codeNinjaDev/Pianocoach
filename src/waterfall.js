// ============================================================================
// Piano Waterfall Visualizer (Synthesia Falling Notes + Live Rising Stream)
// ============================================================================

import { pcName, midiName } from './theory.js';

const WF_WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

export const KEYBOARD_RANGES = {
  compact: { key: 'compact', label: '2.5 Oct', startMidi: 48, endMidi: 76, shiftable: true },
  61: { key: '61', label: '61-Key', startMidi: 36, endMidi: 96, shiftable: false },
  88: { key: '88', label: '88-Key', startMidi: 21, endMidi: 108, shiftable: false },
};

/**
 * Build whiteOffsets & blackDefs for any keyboard range (2.5-Oct, 61-Key, or full 88-Key A0–C8).
 */
export function buildKeyboardLayout(rangeKey = 'compact', octaveShift = 0) {
  const cfg = KEYBOARD_RANGES[rangeKey] || KEYBOARD_RANGES.compact;
  const shift = cfg.shiftable ? (octaveShift || 0) : 0;
  const baseMidi = cfg.startMidi + shift;
  const endMidi = cfg.endMidi + shift;
  const whiteOffsets = [];
  const blackDefs = [];
  let lastWhiteIdx = -1;

  for (let m = baseMidi; m <= endMidi; m++) {
    const off = m - baseMidi;
    if (WF_WHITE_PCS.has(m % 12)) {
      whiteOffsets.push(off);
      lastWhiteIdx = whiteOffsets.length - 1;
    } else {
      blackDefs.push({ off, afterWhite: Math.max(0, lastWhiteIdx) });
    }
  }
  return {
    key: cfg.key,
    label: cfg.label,
    shiftable: cfg.shiftable,
    baseMidi,
    endMidi,
    whiteOffsets,
    blackDefs,
    totalKeys: whiteOffsets.length + blackDefs.length,
  };
}

const WF_DEFAULT_LAYOUT = buildKeyboardLayout('compact', 0);
const WF_DEFAULT_WHITES = WF_DEFAULT_LAYOUT.whiteOffsets;
const WF_DEFAULT_BLACKS = WF_DEFAULT_LAYOUT.blackDefs;

/**
 * Pure key-lane geometry matching buildPiano() pixel-for-pixel across 2.5-Oct, 61-Key, and 88-Key.
 */
export function getKeyLaneGeometry(
  midi,
  baseMidi,
  width,
  whiteOffsets = WF_DEFAULT_WHITES,
  blackDefs = WF_DEFAULT_BLACKS
) {
  const off = midi - baseMidi;
  const maxOff = whiteOffsets[whiteOffsets.length - 1];
  if (off < 0) return { inRange: false, side: 'left', midi };
  if (off > maxOff) return { inRange: false, side: 'right', midi };

  const whiteW = width / whiteOffsets.length;
  const padW = whiteW >= 22 ? 1.5 : 0.6;
  const padB = whiteW >= 22 ? 1.0 : 0.4;
  const wIdx = whiteOffsets.indexOf(off);
  if (wIdx !== -1) {
    return {
      inRange: true,
      isBlack: false,
      x: wIdx * whiteW + padW,
      w: Math.max(2, whiteW - padW * 2),
      centerX: (wIdx + 0.5) * whiteW,
      midi,
    };
  }
  const bDef = blackDefs.find(b => b.off === off);
  if (bDef) {
    const bkW = whiteW * 0.64;
    const rawX = (bDef.afterWhite + 1) * whiteW - bkW / 2;
    return {
      inRange: true,
      isBlack: true,
      x: rawX + padB,
      w: Math.max(2, bkW - padB * 2),
      centerX: rawX + bkW / 2,
      midi,
    };
  }
  return { inRange: false, side: off < 0 ? 'left' : 'right', midi };
}

/**
 * Pair flat MIDI recorder events (noteOn / noteOff) into note duration blocks
 * suitable for falling-note playback.
 */
export function pairMidiEventsToNotes(events, totalDurationMs = 0) {
  const open = new Map();
  const notes = [];
  let maxT = totalDurationMs || 0;

  (events || []).forEach(ev => {
    const t = Math.max(0, Math.round(ev.t || 0));
    if (t > maxT) maxT = t;
    if (ev.type === 'noteOn') {
      if (open.has(ev.midi)) {
        const prev = open.get(ev.midi);
        prev.endMs = Math.max(prev.startMs + 60, t);
        notes.push(prev);
      }
      open.set(ev.midi, {
        midi: ev.midi,
        startMs: t,
        endMs: t + 260,
        vel: ev.vel !== undefined ? ev.vel : 96,
      });
    } else if (ev.type === 'noteOff') {
      const active = open.get(ev.midi);
      if (active) {
        active.endMs = Math.max(active.startMs + 80, t);
        notes.push(active);
        open.delete(ev.midi);
      }
    }
  });

  for (const active of open.values()) {
    active.endMs = Math.max(active.startMs + 180, maxT);
    notes.push(active);
  }
  return notes.sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
}

/**
 * Convert playSequence(chordArrays, stepMs) into falling note blocks.
 */
export function buildSequenceNoteBlocks(chordArrays, stepMs = 850) {
  const blocks = [];
  const holdMs = Math.max(220, Math.round(stepMs * 0.88));
  (chordArrays || []).forEach((chord, idx) => {
    const sorted = [...(chord || [])].sort((a, b) => a - b);
    sorted.forEach((midi, ni) => {
      const startMs = Math.round(idx * stepMs + ni * 25);
      blocks.push({ midi, startMs, endMs: startMs + holdMs, vel: 100 });
    });
  });
  return blocks;
}

/**
 * Convert playTimedEvents(events) into falling note blocks.
 */
export function buildTimedEventNoteBlocks(events) {
  const blocks = [];
  (events || []).forEach(ev => {
    const baseMs = Math.max(0, Math.round(ev.timeMs || 0));
    const durMs = Math.max(140, Math.round((ev.dur || 0.65) * 1000));
    const strumMs = Math.round((ev.strum || 0) * 1000);
    const vel7 = ev.velocity !== undefined
      ? Math.round(ev.velocity <= 1 ? ev.velocity * 127 : ev.velocity)
      : 104;
    (ev.notes || []).forEach((midi, i) => {
      const startMs = baseMs + i * strumMs;
      blocks.push({ midi, startMs, endMs: startMs + durMs, vel: vel7 });
    });
  });
  return blocks.sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

export class PianoWaterfall {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.whiteOffsets = opts.whiteOffsets || WF_DEFAULT_WHITES;
    this.blackDefs = opts.blackDefs || WF_DEFAULT_BLACKS;
    this.baseMidi = opts.baseMidi || 48;
    this.onModeChange = opts.onModeChange || null;
    this.onActiveMarker = opts.onActiveMarker || null;

    this.visible = false;
    this.pxPerSec = 118;
    this.liveActive = new Map();  // midi -> { midi, startTime, endTime, vel }
    this.risingBars = [];         // released live bars drifting upward
    this.fallingNotes = [];       // [{ midi, startMs, endMs, vel }]
    this.coachMarkers = [];       // [{ tMs, endMs, kind, badge, caption, ghostNotes }]
    this.fallingStartPerf = 0;
    this.fallingMaxEndMs = 0;
    this._lastActiveMarkerIdx = -1;

    this.hintCommon = new Set();
    this.hintMove = new Set();
    this.sustainAmount = 0;       // 0..1 continuous analog sustain level
    this.frozenMs = null;         // Non-null pins falling waterfall at exact ms (Wait-Mode)
    this.waitTargetMidis = new Set();
    this.cueMode = 'full';        // 'full' | 'ghost' | 'memory'

    this._rafId = null;
    this._lastMode = 'live';
    this._width = 600;
    this._height = 170;

    if (typeof ResizeObserver !== 'undefined' && this.canvas) {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.canvas);
    }
  }

  setVisible(isVisible) {
    this.visible = !!isVisible;
    if (this.visible) {
      this.resize();
      this._startLoop();
    } else {
      this._stopLoop();
      this.liveActive.clear();
      this.risingBars = [];
    }
  }

  setBaseMidi(baseMidi) {
    this.baseMidi = baseMidi;
  }

  setKeyboardLayout(layout) {
    if (!layout) return;
    this.baseMidi = layout.baseMidi;
    this.whiteOffsets = layout.whiteOffsets;
    this.blackDefs = layout.blackDefs;
  }

  setHints(commonSet, moveSet) {
    this.hintCommon = new Set(commonSet || []);
    this.hintMove = new Set(moveSet || []);
  }

  setSustain(amount01) {
    this.sustainAmount = Math.max(0, Math.min(1, Number(amount01) || 0));
  }

  setPlaybackCursorMs(ms) {
    if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) {
      this.frozenMs = null;
    } else {
      this.frozenMs = Math.max(0, Number(ms));
    }
  }

  resumeFromCursorMs(ms, now = performance.now()) {
    this.frozenMs = null;
    this.fallingStartPerf = now - Math.max(0, Number(ms) || 0);
  }

  setWaitTargetMidis(midiArr) {
    this.waitTargetMidis = new Set((midiArr || []).map(Number).filter(Number.isFinite));
  }

  setCueMode(mode) {
    this.cueMode = ['full', 'ghost', 'memory'].includes(mode) ? mode : 'full';
  }

  noteOn(midi, vel = 0.85, now = performance.now()) {
    if (!this.visible) return;
    // Close existing live bar on same pitch before re-striking
    if (this.liveActive.has(midi)) {
      const prev = this.liveActive.get(midi);
      prev.endTime = now;
      this.risingBars.push(prev);
    }
    const bar = {
      midi,
      startTime: now,
      endTime: null,
      vel: vel <= 1 ? Math.round(vel * 127) : Math.round(vel),
    };
    this.liveActive.set(midi, bar);
  }

  noteOff(midi, now = performance.now()) {
    const bar = this.liveActive.get(midi);
    if (!bar) return;
    bar.endTime = now;
    if (this.visible) this.risingBars.push(bar);
    this.liveActive.delete(midi);
  }

  pulseNote(midi, durMs = 420, vel = 0.85, now = performance.now()) {
    if (!this.visible) return;
    this.risingBars.push({
      midi,
      startTime: now,
      endTime: now + Math.max(120, durMs),
      vel: vel <= 1 ? Math.round(vel * 127) : Math.round(vel),
    });
  }

  releaseAllLive(now = performance.now()) {
    for (const bar of this.liveActive.values()) {
      bar.endTime = now;
      this.risingBars.push(bar);
    }
    this.liveActive.clear();
  }

  scheduleFallingNotes(noteBlocks, leadInMs = 0, now = performance.now(), coachMarkers = []) {
    this.fallingNotes = (noteBlocks || []).map(b => ({
      midi: b.midi,
      startMs: Math.max(0, b.startMs || 0),
      endMs: Math.max((b.startMs || 0) + 90, b.endMs || ((b.startMs || 0) + 320)),
      vel: b.vel !== undefined ? b.vel : 100,
      hand: b.hand === 'lh' || b.hand === 'rh' ? b.hand : null,
      dimmed: !!b.dimmed,
    }));
    this.coachMarkers = Array.isArray(coachMarkers) ? coachMarkers : [];
    this._lastActiveMarkerIdx = -1;
    this.frozenMs = null;
    this.waitTargetMidis.clear();
    this.fallingStartPerf = now + Math.max(0, leadInMs);
    this.fallingMaxEndMs = this.fallingNotes.reduce((m, n) => Math.max(m, n.endMs), 0);
    this._emitMode(this.fallingNotes.length ? 'falling' : 'live');
  }

  clearFalling() {
    this.fallingNotes = [];
    this.coachMarkers = [];
    this.fallingStartPerf = 0;
    this.fallingMaxEndMs = 0;
    this.frozenMs = null;
    this.waitTargetMidis.clear();
    this._lastActiveMarkerIdx = -1;
    if (this.onActiveMarker) this.onActiveMarker(null);
    this._emitMode('live');
  }

  _emitMode(mode) {
    if (this._lastMode !== mode) {
      this._lastMode = mode;
      if (this.onModeChange) this.onModeChange(mode);
    }
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this._width = w;
    this._height = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _startLoop() {
    if (this._rafId !== null) return;
    const tick = (now) => {
      if (!this.visible) {
        this._rafId = null;
        return;
      }
      this.render(now);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _colorsForMidi(midi, isBlack, isFalling, hand = null) {
    const isLH = hand ? hand === 'lh' : midi < 60; // Prefer explicit hand; fallback C4 split
    if (isLH) {
      return isBlack
        ? { fill: isFalling ? '#0284c7' : '#0369a1', glow: '#38bdf8', border: '#7dd3fc', text: '#f0f9ff' }
        : { fill: isFalling ? '#38bdf8' : '#0ea5e9', glow: '#38bdf8', border: '#bae6fd', text: '#082f49' };
    }
    return isBlack
      ? { fill: isFalling ? '#0d9488' : '#0f766e', glow: '#2dd4bf', border: '#5eead4', text: '#f0fdfa' }
      : { fill: isFalling ? '#2dd4bf' : '#14b8a6', glow: '#2dd4bf', border: '#99f6e4', text: '#042f2e' };
  }

  render(now = performance.now()) {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this._width;
    const h = this._height;
    if (w < 2 || h < 2) return;

    // 1. Concert-stage dark backdrop
    ctx.fillStyle = '#11141a';
    ctx.fillRect(0, 0, w, h);

    const whiteCount = this.whiteOffsets.length;
    const whiteW = w / whiteCount;

    // 2. Subtle vertical key guide lanes & octave dividers
    for (let i = 0; i < whiteCount; i++) {
      const midi = this.baseMidi + this.whiteOffsets[i];
      const x = i * whiteW;
      if (midi % 12 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
        ctx.fillRect(x, 0, 1, h);
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
        ctx.fillRect(x, 0, 1, h);
      }
    }

    // Subtle dark shaded lanes for black keys
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    const bkW = whiteW * 0.64;
    for (const b of this.blackDefs) {
      const bx = (b.afterWhite + 1) * whiteW - bkW / 2;
      ctx.fillRect(bx, 0, bkW, h);
    }

    // 3. Target chord / lesson landing guide columns (Keep = Green, Move = Amber)
    const hintAlphaScale = this.cueMode === 'memory' ? 0 : (this.cueMode === 'ghost' ? 0.32 : 1.0);
    const drawHintBeam = (midi, rgb) => {
      if (hintAlphaScale <= 0) return;
      const g = getKeyLaneGeometry(midi, this.baseMidi, w, this.whiteOffsets, this.blackDefs);
      if (!g.inRange) return;
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `rgba(${rgb}, ${(0.03 * hintAlphaScale).toFixed(3)})`);
      grad.addColorStop(0.75, `rgba(${rgb}, ${(0.14 * hintAlphaScale).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, ${(0.34 * hintAlphaScale).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(g.x, 0, g.w, h);
      // Bright target landing cap right above the key
      ctx.fillStyle = `rgba(${rgb}, ${(0.85 * hintAlphaScale).toFixed(3)})`;
      ctx.fillRect(g.x, h - 4, g.w, 4);
    };
    if (hintAlphaScale > 0) {
      for (const m of this.hintCommon) drawHintBeam(m, '34, 197, 94');
      for (const m of this.hintMove) {
        if (!this.hintCommon.has(m)) drawHintBeam(m, '245, 158, 11');
      }
    }

    // Scale scroll speed gently with canvas height so full-screen shows ~2.1s of lookahead
    const effectivePxPerSec = Math.max(this.pxPerSec, Math.round(h * 0.46));
    const pxPerMs = effectivePxPerSec / 1000;
    const outLeft = new Set();
    const outRight = new Set();

    const drawBar = (midi, yTop, yBottom, isFalling, isStriking, vel, opts = {}) => {
      if (isFalling && this.cueMode === 'memory') return;
      const g = getKeyLaneGeometry(midi, this.baseMidi, w, this.whiteOffsets, this.blackDefs);
      if (!g.inRange) {
        if (g.side === 'left') outLeft.add(midi);
        else outRight.add(midi);
        return;
      }
      const clampedTop = Math.max(-6, yTop);
      const clampedBottom = Math.min(h + 6, yBottom);
      const barH = Math.max(5, clampedBottom - clampedTop);
      const col = this._colorsForMidi(midi, g.isBlack, isFalling, opts.hand || null);

      // Velocity-responsive brightness, modulated by Adaptive Cue Fading & accompaniment dimming
      let alpha = Math.max(0.62, Math.min(1, 0.58 + (vel / 127) * 0.42));
      if (isFalling && this.cueMode === 'ghost') alpha *= 0.32;
      if (isFalling && opts.dimmed) alpha *= 0.28;

      ctx.save();
      ctx.globalAlpha = alpha;
      drawRoundedRect(ctx, g.x, clampedTop, g.w, barH, g.w >= 12 ? 5 : 2.5);
      ctx.fillStyle = col.fill;
      ctx.fill();

      // Subtle glossy edge highlight (extra crisp ring when waiting at hit line)
      ctx.lineWidth = opts.isWaitTarget ? 2.2 : (isStriking ? 1.8 : 1);
      ctx.strokeStyle = (isStriking || opts.isWaitTarget) ? '#ffffff' : col.border;
      ctx.stroke();

      // Note label inside bar if tall enough
      if (barH >= 19 && g.w >= 14 && !opts.dimmed) {
        ctx.fillStyle = col.text;
        ctx.font = `700 ${g.isBlack ? 9 : 10}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const label = midi % 12 === 0 ? midiName(midi) : pcName(midi % 12);
        const labelY = Math.min(h - 4, clampedBottom - 3);
        if (labelY - clampedTop >= 11) {
          ctx.fillText(label, g.centerX, labelY);
        }
      }

      // Hit flash / Wait-Mode target glow right on the key contact line
      if (isStriking || opts.isWaitTarget) {
        ctx.globalAlpha = opts.isWaitTarget ? Math.min(0.95, alpha + 0.35) : 0.85;
        ctx.fillStyle = opts.isWaitTarget ? '#fef08a' : col.glow;
        ctx.fillRect(g.x - 1, h - 5, g.w + 2, 5);
      }
      ctx.restore();
    };

    // 4. Falling Notes & Coach Replay Markers (MIDI Recorder, Song Arranger, Handel, Repertoire)
    if (this.fallingNotes.length > 0) {
      const elapsedMs = this.frozenMs !== null ? this.frozenMs : (now - this.fallingStartPerf);
      if (this.frozenMs === null && elapsedMs > this.fallingMaxEndMs + 500) {
        this.clearFalling();
      } else {
        this._emitMode('falling');

        // 4a. Coach Replay section lines & dashed ghost bars for suggested smoother inversions
        if (this.coachMarkers.length > 0) {
          let activeIdx = -1;
          this.coachMarkers.forEach((mk, idx) => {
            if (elapsedMs >= mk.tMs - 140 && elapsedMs <= mk.endMs + 220) activeIdx = idx;
            const yLine = h - (mk.tMs - elapsedMs) * pxPerMs;
            if (yLine < -20 || yLine > h + 20) return;

            const strokeCol = mk.kind === 'voicing' ? '#fbbf24'
              : (mk.kind === 'rhythm' ? '#f59e0b'
              : (mk.kind === 'pedal' ? '#c084fc' : '#22c55e'));

            ctx.save();
            ctx.setLineDash([5, 5]);
            ctx.strokeStyle = strokeCol;
            ctx.globalAlpha = mk.kind === 'good' ? 0.22 : 0.55;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, yLine);
            ctx.lineTo(w, yLine);
            ctx.stroke();

            // Draw dashed ghost bars showing the smoother inversion right alongside played notes
            if (mk.ghostNotes && mk.ghostNotes.length) {
              const yGhostTop = h - (mk.tMs + 420 - elapsedMs) * pxPerMs;
              const barH = Math.max(10, yLine - yGhostTop);
              ctx.setLineDash([4, 3]);
              ctx.lineWidth = 1.6;
              for (const gm of mk.ghostNotes) {
                const gg = getKeyLaneGeometry(gm, this.baseMidi, w, this.whiteOffsets, this.blackDefs);
                if (!gg.inRange) continue;
                ctx.globalAlpha = 0.22;
                ctx.fillStyle = '#22c55e';
                drawRoundedRect(ctx, gg.x, Math.max(-4, yGhostTop), gg.w, barH, gg.w >= 12 ? 4 : 2);
                ctx.fill();
                ctx.globalAlpha = 0.85;
                ctx.strokeStyle = '#4ade80';
                ctx.stroke();
              }
            }

            // Floating right-aligned callout pill
            if (mk.badge && yLine >= 12 && yLine <= h - 8) {
              ctx.setLineDash([]);
              ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
              const tw = ctx.measureText(mk.badge).width + 12;
              const bx = Math.max(6, w - tw - 8);
              const by = yLine - 18;
              ctx.globalAlpha = 0.9;
              drawRoundedRect(ctx, bx, by, tw, 16, 4);
              ctx.fillStyle = 'rgba(11, 13, 18, 0.88)';
              ctx.fill();
              ctx.strokeStyle = strokeCol;
              ctx.lineWidth = 1;
              ctx.stroke();
              ctx.fillStyle = '#f8fafc';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(mk.badge, bx + tw / 2, by + 8.5);
            }
            ctx.restore();
          });

          if (activeIdx !== this._lastActiveMarkerIdx) {
            this._lastActiveMarkerIdx = activeIdx;
            if (this.onActiveMarker) {
              this.onActiveMarker(activeIdx >= 0 ? this.coachMarkers[activeIdx] : null);
            }
          }
        }

        // Draw white-key bars first, then black-key bars on top so overlap stays crisp
        for (let pass = 0; pass < 2; pass++) {
          for (const n of this.fallingNotes) {
            const g = getKeyLaneGeometry(n.midi, this.baseMidi, w, this.whiteOffsets, this.blackDefs);
            if (g.inRange && (pass === 0 ? g.isBlack : !g.isBlack)) continue;
            const yBottom = h - (n.startMs - elapsedMs) * pxPerMs;
            const yTop = h - (n.endMs - elapsedMs) * pxPerMs;
            if (yBottom < 0 || yTop > h) continue;
            const striking = elapsedMs >= n.startMs && elapsedMs <= n.endMs;
            const isWaitTarget = this.frozenMs !== null && !n.dimmed
              && this.waitTargetMidis.has(n.midi)
              && Math.abs(n.startMs - elapsedMs) <= 120;
            drawBar(n.midi, yTop, yBottom, true, striking, n.vel, {
              hand: n.hand,
              dimmed: n.dimmed,
              isWaitTarget,
            });
          }
        }
      }
    }

    // 5. Live Rising Bars (User playing Yamaha / tapping screen)
    const surviving = [];
    for (const bar of this.risingBars) {
      const yBottom = h - (now - bar.endTime) * pxPerMs;
      if (yBottom < -8) continue;
      surviving.push(bar);
    }
    this.risingBars = surviving;

    const allLive = [...this.risingBars, ...this.liveActive.values()];
    for (let pass = 0; pass < 2; pass++) {
      for (const bar of allLive) {
        const g = getKeyLaneGeometry(bar.midi, this.baseMidi, w, this.whiteOffsets, this.blackDefs);
        if (g.inRange && (pass === 0 ? g.isBlack : !g.isBlack)) continue;
        const yTop = h - (now - bar.startTime) * pxPerMs;
        const yBottom = bar.endTime === null ? h : h - (now - bar.endTime) * pxPerMs;
        if (yBottom < 0 || yTop > h) continue;
        drawBar(bar.midi, yTop, yBottom, false, bar.endTime === null, bar.vel);
      }
    }

    // 6. Analog sustain pedal glow strip along bottom contact line
    if (this.sustainAmount > 0.12) {
      ctx.save();
      ctx.fillStyle = `rgba(34, 197, 94, ${(0.25 + this.sustainAmount * 0.65).toFixed(2)})`;
      ctx.fillRect(0, h - 3, w, 3);
      ctx.restore();
    }

    // 7. Out-of-range left/right badges for full 88-key Yamaha notes
    const drawOverflowBadge = (notesSet, isLeft) => {
      if (!notesSet.size) return;
      const sorted = [...notesSet].sort((a, b) => a - b);
      const txt = isLeft
        ? `◀ ${midiName(sorted[0])}`
        : `${midiName(sorted[sorted.length - 1])} ▶`;
      ctx.save();
      ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
      const padX = 6;
      const tw = ctx.measureText(txt).width + padX * 2;
      const bx = isLeft ? 6 : w - tw - 6;
      const by = h - 24;
      drawRoundedRect(ctx, bx, by, tw, 18, 5);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.strokeStyle = isLeft ? '#38bdf8' : '#2dd4bf';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx + tw / 2, by + 9.5);
      ctx.restore();
    };
    drawOverflowBadge(outLeft, true);
    drawOverflowBadge(outRight, false);
  }
}
