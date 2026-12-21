// ============================================================================
// KeySense Musical Piano Arranger & Positive Human-Teacher Take Analyzer
// ============================================================================

import {
  pcName,
  midiName,
  useFlats,
  detectChord,
  parseChordSymbol,
  getChordIntervals,
  estimateKey,
  buildVoicing,
  bestVoiceLeading,
} from './theory.js';

// ----------------------------------------------------------------------------
// 1. EXPRESSIVE TWO-HAND PIANO ARRANGER (Plays Songs Musically On Its Own)
// ----------------------------------------------------------------------------

export function chooseArrangementStyle(song) {
  if (!song) return 'ballad';
  const title = (song.title || '').toLowerCase();
  const bpm = song.bpm || 90;
  const bars = song.bars || [];
  const hasJazz7 = bars.filter(b => /maj7|m7|7|dim|ø/.test(b.q || '')).length >= Math.max(3, bars.length * 0.45);

  if (/autumn leaves|fly me|blue bossa|jazz|all of me|georgia/.test(title) || hasJazz7) return 'jazz';
  if (/hallelujah|clocks|someone like you|mad world|fix you|fur elise|moonlight/.test(title)) return 'arpeggio';
  if (bpm >= 106 || /billie jean|stand by me|don't stop|sweet child|africa|take on me/.test(title)) return 'pop';
  return 'ballad';
}

function chooseBassMidi(pc, prevBass = null) {
  // Keep upper LH bass rich and clear in Yamaha's sweet spot (E2 [40] to G3 [55])
  const candidates = [36 + pc, 48 + pc].filter(n => n >= 38 && n <= 53);
  if (!candidates.length) return 38 + (pc % 12);
  if (prevBass === null) {
    return candidates.find(n => n >= 40 && n <= 50) || candidates[0];
  }
  return candidates.reduce((best, n) =>
    Math.abs(n - prevBass) < Math.abs(best - prevBass) ? n : best
  , candidates[0]);
}

function placeRhChord(rawNotes) {
  // Keep RH voicing singing cleanly above the bass (A3 [57] to E5 [76])
  const sorted = [...(rawNotes || [60, 64, 67])].sort((a, b) => a - b);
  return sorted.map(n => {
    let m = n;
    while (m < 57) m += 12;
    while (m > 76) m -= 12;
    return m;
  }).sort((a, b) => a - b);
}

// Stepwise passing bass note connecting current bass to next chord's bass
function computePassingBass(currBass, nextBass) {
  if (currBass === null || nextBass === null) return null;
  const diff = nextBass - currBass;
  if (diff === 2 || diff === -2) return currBass + Math.sign(diff);
  if (diff === 3 || diff === 4) return currBass + 2;
  if (diff === -3 || diff === -4) return currBass - 2;
  return null;
}

/**
 * Hand-crafted Signature Two-Hand Piano Performance for "Let It Be" (C Major, 72 BPM)
 * Includes Paul McCartney gospel voicings, singing top melody, passing bass,
 * and the iconic F -> C/E -> Dm7 -> C descending turnaround, locked bar-for-bar
 * to the 16-slot song sheet.
 */
function arrangeLetItBeSignature(bars, startBar, baseBpm) {
  const beatMs = 60000 / baseBpm;
  const events = [];
  const noteBlocks = [];
  const barTimings = [];

  const pushNote = (midi, startMs, durMs, vel) => {
    const t0 = Math.max(0, Math.round(startMs));
    const t1 = t0 + Math.max(70, Math.round(durMs));
    const v = Math.max(28, Math.min(115, Math.round(vel)));
    events.push({ t: t0, type: 'noteOn', midi, vel: v });
    events.push({ t: t1, type: 'noteOff', midi, vel: 0 });
    noteBlocks.push({ midi, startMs: t0, endMs: t1, vel: v });
  };
  const pushChord = (notes, startMs, durMs, baseVel, topBoost = 8, spreadMs = 3) => {
    const sorted = [...notes].sort((a, b) => a - b);
    sorted.forEach((m, i) => {
      const isTop = i === sorted.length - 1;
      const v = baseVel + (isTop ? topBoost : (i === 0 ? -3 : 0));
      pushNote(m, startMs + i * spreadMs, durMs, v);
    });
  };
  const pushPedal = (tMs, val) => {
    events.push({ t: Math.max(0, Math.round(tMs)), type: 'cc', controller: 64, value: val });
  };

  // 16 slots matching Let It Be's Verse (0..7) + Chorus (8..15)
  const SLOTS = [
    // 0: C — "When I find myself in"
    {
      beats: 2, lh: [36, 48], rh: [60, 64, 67], rh2: [60, 64],
      mel: [[0, 67, 0.46, 80], [0.5, 67, 0.46, 78], [1.0, 67, 0.46, 82], [1.5, 69, 0.46, 84]],
    },
    // 1: G — "times of trouble"
    {
      beats: 2, lh: [31, 43], rh: [59, 62, 67], rh2: [59, 62],
      mel: [[0, 64, 0.46, 80], [0.5, 67, 0.46, 78], [1.0, 67, 0.46, 82], [1.5, 72, 0.34, 84], [1.75, 74, 0.28, 84]],
    },
    // 2: Am — "Mother Mary" (with G2 passing bass!)
    {
      beats: 2, lh: [33, 45], lhPass: [1.5, 43, 0.46, 62], rh: [60, 64, 69], rh2: [60, 64, 69],
      mel: [[0, 76, 0.46, 86], [0.5, 76, 0.46, 84], [1.0, 76, 0.46, 86], [1.5, 74, 0.46, 82]],
    },
    // 3: F — "comes to me" (with warm F6/Fmaj7 gospel inner motion)
    {
      beats: 2, lh: [29, 41], rh: [60, 65, 69], rh2: [60, 62, 69],
      mel: [[0, 74, 0.46, 84], [0.5, 72, 0.46, 80], [1.0, 72, 0.92, 82]],
    },
    // 4: C — "Speaking words of"
    {
      beats: 2, lh: [36, 48], rh: [64, 67, 72], rh2: [64, 67],
      mel: [[0, 76, 0.46, 86], [0.5, 76, 0.46, 84], [1.0, 77, 0.46, 88], [1.5, 76, 0.46, 84]],
    },
    // 5: G — "wisdom, let it"
    {
      beats: 2, lh: [31, 43], rh: [62, 67, 71], rh2: [62, 67],
      mel: [[0, 76, 0.46, 84], [0.5, 74, 0.46, 82], [1.0, 74, 0.46, 80], [1.5, 72, 0.46, 78]],
    },
    // 6: F — Iconic Let It Be descending turnaround: F -> C/E -> Dm7
    {
      beats: 2, turnaround: true,
    },
    // 7: C — Warm resolution + F/C gospel sway -> C
    {
      beats: 2, resolveSway: true,
    },
    // 8: Am (Chorus) — "Let it be,"
    {
      beats: 2, chorus: true, lh: [33, 45], rh: [60, 64, 69], rh2: [60, 64, 69],
      mel: [[0, 76, 0.46, 90], [0.5, 76, 0.46, 86], [1.0, 74, 0.46, 86], [1.5, 72, 0.46, 84]],
    },
    // 9: G (Chorus) — "let it be,"
    {
      beats: 2, chorus: true, lh: [31, 43], rh: [62, 67, 71], rh2: [62, 67, 71],
      mel: [[0, 76, 0.46, 88], [0.5, 79, 0.46, 92], [1.0, 81, 0.46, 94], [1.5, 79, 0.46, 88]],
    },
    // 10: F (Chorus) — "let it be,"
    {
      beats: 2, chorus: true, lh: [29, 41], rh: [60, 65, 69], rh2: [60, 65, 69],
      mel: [[0, 79, 0.46, 90], [0.5, 76, 0.46, 86], [1.0, 74, 0.46, 84], [1.5, 72, 0.46, 82]],
    },
    // 11: C (Chorus) — "let it be"
    {
      beats: 2, chorus: true, lh: [36, 48], rh: [64, 67, 72], rh2: [60, 64, 67],
      mel: [[0, 76, 0.46, 88], [0.5, 74, 0.46, 84], [1.0, 72, 0.92, 86]],
    },
    // 12: C — "Whisper words of"
    {
      beats: 2, chorus: true, lh: [36, 48], rh: [64, 67, 72], rh2: [64, 67],
      mel: [[0, 76, 0.46, 88], [0.5, 76, 0.46, 86], [1.0, 77, 0.46, 90], [1.5, 76, 0.46, 86]],
    },
    // 13: G — "wisdom, let it"
    {
      beats: 2, chorus: true, lh: [31, 43], rh: [62, 67, 71], rh2: [62, 67],
      mel: [[0, 76, 0.46, 86], [0.5, 74, 0.46, 84], [1.0, 74, 0.46, 82], [1.5, 72, 0.46, 80]],
    },
    // 14: F — Final iconic turnaround F -> C/E -> Dm7 (ritardando)
    {
      beats: 2, turnaround: true, rit: 1.09,
    },
    // 15: C — Final warm gospel roll & hold
    {
      beats: 3.5, finalCadence: true, rit: 1.16,
    },
  ];

  let cursorMs = 0;
  bars.forEach((_, localIdx) => {
    const absIdx = startBar + localIdx;
    const spec = SLOTS[absIdx % SLOTS.length];
    const isFinal = localIdx === bars.length - 1;
    const bMs = beatMs * (spec.rit || (isFinal ? 1.14 : 1.0));
    const slotBeats = isFinal && spec.finalCadence ? spec.beats : (spec.beats || 2);
    const barStart = cursorMs;
    const barDur = bMs * slotBeats;

    barTimings.push({ barIdx: absIdx, startMs: Math.round(barStart), endMs: Math.round(barStart + barDur) });
    events.push({ t: Math.round(barStart), type: 'bar', barIdx: absIdx });

    if (localIdx > 0) pushPedal(barStart - 22, 0);

    if (spec.turnaround) {
      // Iconic Let It Be descending gospel riff: F -> C/E -> Dm7 (no pedal blur!)
      pushPedal(barStart + 25, 0);
      // F (beat 0.0)
      pushNote(41, barStart, bMs * 0.72, 74);
      pushChord([65, 69, 72], barStart + 2, bMs * 0.72, 76, 10, 2);
      // C/E (beat 0.75 — classic 16th-note gospel push!)
      const t2 = barStart + bMs * 0.75;
      pushNote(40, t2, bMs * 0.48, 70);
      pushChord([64, 67, 72], t2 + 2, bMs * 0.48, 74, 8, 2);
      // Dm7 (beat 1.25)
      const t3 = barStart + bMs * 1.25;
      pushNote(38, t3, bMs * 0.70, 74);
      pushChord([62, 65, 69, 72], t3 + 2, bMs * 0.70, 76, 8, 2);
    } else if (spec.resolveSway) {
      // Warm C resolution -> gentle F/C church sway -> C
      pushPedal(barStart + 30, 127);
      pushNote(36, barStart, barDur * 0.92, 60);
      pushNote(48, barStart + 3, barDur * 0.92, 70);
      pushChord([60, 64, 67, 72], barStart + 4, bMs * 0.92, 74, 8, 4);
      // Beat 1.0: soft F/C plagal sway
      pushPedal(barStart + bMs * 0.96, 0);
      pushPedal(barStart + bMs * 1.04, 127);
      pushChord([60, 65, 69], barStart + bMs, bMs * 0.48, 60, 6, 3);
      // Beat 1.5: settle back to C
      pushChord([60, 64, 67], barStart + bMs * 1.5, bMs * 0.46, 64, 6, 3);
    } else if (spec.finalCadence || isFinal) {
      // Lush resolving C chord roll & hold
      pushPedal(barStart + 30, 127);
      pushNote(36, barStart, barDur * 0.90, 64);
      pushNote(48, barStart + 8, barDur * 0.90, 72);
      pushChord([60, 64, 67, 72, 76], barStart + 18, barDur * 0.88, 76, 10, 22);
      pushPedal(barStart + barDur * 0.94, 0);
    } else {
      pushPedal(barStart + 30, 127);
      const lift = spec.chorus ? 5 : 0;
      // LH warm octave root
      pushNote(spec.lh[0], barStart, barDur * 0.88, 54 + lift);
      pushNote(spec.lh[1], barStart + 3, barDur * 0.84, 66 + lift);
      if (spec.lhPass) {
        const [pBeat, pMidi, pDur, pVel] = spec.lhPass;
        pushNote(pMidi, barStart + pBeat * bMs, pDur * bMs, pVel + lift);
      }
      // RH beat 1 & beat 2 tight gospel comping underneath singing melody
      pushChord(spec.rh, barStart + 2, bMs * 0.90, 62 + lift, 6, 3);
      if (spec.rh2) {
        pushChord(spec.rh2, barStart + bMs + 3, bMs * 0.86, 56 + lift, 5, 3);
      }
      // Singing vocal melody on top!
      if (spec.mel) {
        for (const [mBeat, mMidi, mDur, mVel] of spec.mel) {
          pushNote(mMidi, barStart + mBeat * bMs, mDur * bMs, mVel + lift);
        }
      }
    }

    cursorMs += barDur;
  });

  const order = { bar: 0, cc: 1, noteOff: 2, noteOn: 3 };
  events.sort((a, b) => a.t - b.t || (order[a.type] ?? 4) - (order[b.type] ?? 4));
  noteBlocks.sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);

  return {
    events,
    noteBlocks,
    barTimings,
    durationMs: Math.round(cursorMs),
    style: 'signature',
    signature: true,
    bpm: baseBpm,
  };
}

/**
 * Arrange a song lesson into an expressive two-hand piano performance with
 * true harmonic rhythm (1-, 2-, 3-, 4-beat chords), tight piano attacks,
 * octave + stepwise passing LH bass, phrase dynamics, clean CC 64 re-pedaling,
 * and Signature Two-Hand Performances for flagship classics.
 */
export function arrangeSongForPiano(song, opts = {}) {
  const allBars = song?.bars || [];
  if (!allBars.length) {
    return { events: [], noteBlocks: [], barTimings: [], durationMs: 0, style: 'ballad', bpm: 90 };
  }

  const startBar = Math.max(0, opts.startBar || 0);
  const count = opts.barCount ? Math.min(opts.barCount, allBars.length - startBar) : (allBars.length - startBar);
  const bars = allBars.slice(startBar, startBar + count);
  const requestedStyle = opts.style && opts.style !== 'auto' ? opts.style : null;
  const style = requestedStyle || chooseArrangementStyle(song);
  const speed = Math.max(0.5, Math.min(1.5, opts.speed || 1.0));
  const baseBpm = Math.max(52, Math.min(160, Math.round((song.bpm || 90) * speed)));

  // Use hand-crafted Signature Piano Performance for flagship classics in Auto / Ballad mode
  const titleLower = (song.title || '').toLowerCase();
  if ((!requestedStyle || requestedStyle === 'ballad') && titleLower.includes('let it be') && allBars.length >= 8 && (song.key?.root ?? 0) === 0) {
    return arrangeLetItBeSignature(bars, startBar, baseBpm);
  }

  const beatMs = 60000 / baseBpm;
  const defaultBeats = song.beatsPerMeasure || (style === 'arpeggio' && /hallelujah/i.test(song.title || '') ? 3 : 4);

  const events = [];
  const noteBlocks = [];
  const barTimings = [];

  const pushNote = (midi, startMs, durMs, vel) => {
    const t0 = Math.max(0, Math.round(startMs));
    const t1 = t0 + Math.max(75, Math.round(durMs));
    const v = Math.max(28, Math.min(116, Math.round(vel)));
    events.push({ t: t0, type: 'noteOn', midi, vel: v });
    events.push({ t: t1, type: 'noteOff', midi, vel: 0 });
    noteBlocks.push({ midi, startMs: t0, endMs: t1, vel: v });
  };

  const pushPedal = (tMs, val) => {
    events.push({ t: Math.max(0, Math.round(tMs)), type: 'cc', controller: 64, value: val });
  };

  // Precompute bass MIDI per bar so we can generate smooth stepwise passing bass notes
  let tempPrev = null;
  const barBasses = bars.map(bar => {
    const bassPc = bar.bass !== undefined && bar.bass !== null ? bar.bass : (bar.root || 0);
    const b = chooseBassMidi(bassPc, tempPrev);
    tempPrev = b;
    return b;
  });

  let cursorMs = 0;
  const phraseArc = [-2, 2, 5, -3];

  bars.forEach((bar, localIdx) => {
    const isLast = localIdx === bars.length - 1;
    const isPenultimate = bars.length >= 3 && localIdx === bars.length - 2;
    const chordBeats = Number.isFinite(Number(bar.beats)) && Number(bar.beats) >= 0.5
      ? Number(bar.beats)
      : defaultBeats;

    // Gentle musical ritardando on the final 2 chords
    const localBeat = isLast ? beatMs * 1.15 : (isPenultimate ? beatMs * 1.06 : beatMs);
    const effectiveBeats = isLast ? Math.max(chordBeats, 3) : chordBeats;
    const barDur = localBeat * effectiveBeats;
    const barStart = cursorMs;

    barTimings.push({ barIdx: startBar + localIdx, startMs: Math.round(barStart), endMs: Math.round(barStart + barDur) });
    events.push({ t: Math.round(barStart), type: 'bar', barIdx: startBar + localIdx });

    const bass = barBasses[localIdx];
    const nextBass = localIdx + 1 < barBasses.length ? barBasses[localIdx + 1] : null;
    const lowOct = bass - 12 >= 28 ? bass - 12 : null;
    const fifth = bass + 7 <= 58 ? bass + 7 : bass - 5;
    const passingBass = computePassingBass(bass, nextBass);
    const rh = placeRhChord(bar.voicing?.notes);
    const topNote = rh[rh.length - 1];

    const isChorus = /chorus|bridge|hook/i.test(bar.section || '');
    const dynBoost = (isChorus ? 6 : 0) + phraseArc[localIdx % 4];

    // Clean Yamaha-friendly re-pedaling (0 / 127); keep rapid 1-beat chords crisp & unblurred
    if (localIdx > 0) pushPedal(barStart - 22, 0);
    if (effectiveBeats <= 1.25) {
      pushPedal(barStart + 20, 0);
    } else {
      pushPedal(barStart + 32, style === 'pop' ? 0 : 127);
    }

    // Crisp, tight piano chord attack (2-4ms human spread, NOT a cheesy guitar strum)
    const playRhVoicing = (t, dur, baseVel, spreadMs = 3) => {
      rh.forEach((m, i) => {
        const isTop = m === topNote;
        const v = baseVel + dynBoost + (isTop ? 10 : (i === 0 ? -3 : 0));
        pushNote(m, t + i * spreadMs, dur, v);
      });
    };

    const playLhOctave = (t, dur, baseVel) => {
      pushNote(bass, t, dur, baseVel + dynBoost);
      if (lowOct !== null) pushNote(lowOct, t + 2, dur * 0.96, baseVel - 10 + dynBoost);
    };

    if (isLast) {
      // Warm resolved ending chord with lush roll & hold
      playLhOctave(barStart, barDur * 0.92, 74);
      playRhVoicing(barStart + 14, barDur * 0.90, 76, 22);
      pushPedal(barStart + barDur * 0.95, 0);
      cursorMs += barDur;
      return;
    }

    // Rapid passing chord (<= 1.25 beats): single crisp musical hit!
    if (effectiveBeats <= 1.25) {
      pushNote(bass, barStart, barDur * 0.88, 72 + dynBoost);
      playRhVoicing(barStart + 2, barDur * 0.86, 74, 2);
      cursorMs += barDur;
      return;
    }

    if (style === 'arpeggio') {
      // Flowing piano-hand broken chord scaled to exact chordBeats (2, 3, or 4 beats)
      const eighth = localBeat / 2;
      const steps = Math.max(2, Math.round(effectiveBeats * 2));
      const pool = [bass, fifth, ...rh];
      const pattern = steps <= 4
        ? [bass, rh[0], rh[1] || rh[0], topNote]
        : [bass, fifth, rh[0], rh[1] || rh[0], topNote, rh[1] || rh[0], rh[0], topNote];
      for (let s = 0; s < steps; s++) {
        const t = barStart + s * eighth;
        const m = pattern[s % pattern.length] || pool[s % pool.length];
        const accent = s === 0 ? 78 : (s % 2 === 0 ? 68 : 58);
        const isTop = m === topNote;
        pushNote(m, t, eighth * (s === 0 ? 3.2 : 1.9), accent + dynBoost + (isTop ? 9 : 0));
      }
      if (lowOct !== null && effectiveBeats >= 3) {
        pushNote(lowOct, barStart, barDur * 0.86, 54 + dynBoost);
      }
    } else if (style === 'pop') {
      // Tight, punchy pop/rock piano comp scaled to 2, 3, or 4 beats
      playLhOctave(barStart, localBeat * Math.min(1.4, effectiveBeats * 0.85), 80);
      playRhVoicing(barStart + 2, localBeat * 0.72, 78, 2);
      if (effectiveBeats >= 2.5) {
        pushNote(bass, barStart + localBeat * 1.5, localBeat * 0.45, 64 + dynBoost);
        playRhVoicing(barStart + localBeat * 1.5, localBeat * 0.65, 70, 2);
      } else if (effectiveBeats >= 1.8) {
        playRhVoicing(barStart + localBeat, localBeat * 0.65, 68, 2);
        if (passingBass) pushNote(passingBass, barStart + localBeat * 1.5, localBeat * 0.45, 64 + dynBoost);
      }
      if (effectiveBeats >= 3.5) {
        pushNote(passingBass || bass, barStart + localBeat * 2.5, localBeat * 0.75, 70 + dynBoost);
        playRhVoicing(barStart + localBeat * 3.0, localBeat * 0.75, 74, 2);
      }
    } else if (style === 'jazz') {
      // Swung jazz piano comping + walking bass scaled to exact chordBeats
      const swing = localBeat * 0.62;
      pushNote(bass, barStart, localBeat * 0.94, 74 + dynBoost);
      playRhVoicing(barStart + 4, localBeat * 0.90, 72, 6);
      if (effectiveBeats >= 2) {
        const walk2 = passingBass || (bass + 2 <= 55 ? bass + 2 : bass - 2);
        pushNote(walk2, barStart + localBeat, localBeat * 0.90, 68 + dynBoost);
        playRhVoicing(barStart + localBeat + swing * 0.5, localBeat * 0.70, 64, 5);
      }
      if (effectiveBeats >= 3) {
        pushNote(fifth, barStart + localBeat * 2, localBeat * 0.92, 70 + dynBoost);
      }
      if (effectiveBeats >= 4) {
        const approach = nextBass !== null ? (nextBass > bass ? nextBass - 1 : nextBass + 1) : bass;
        pushNote(approach, barStart + localBeat * 3, localBeat * 0.90, 68 + dynBoost);
        playRhVoicing(barStart + localBeat * 2 + swing, localBeat * 0.85, 68, 5);
      }
    } else {
      // 'ballad': Authentic Beatles / Billy Joel ballad groove
      if (effectiveBeats <= 2.25) {
        // 2-beat half-bar ballad (e.g. Let It Be, Vienna verse/chorus)
        playLhOctave(barStart, barDur * 0.90, 68);
        playRhVoicing(barStart + 2, localBeat * 0.88, 74, 3);
        // Beat 2: gentle breathing RH pulse
        playRhVoicing(barStart + localBeat + 2, localBeat * 0.84, 62, 3);
        // Smooth stepwise passing bass note walking into the next chord
        if (passingBass) {
          pushNote(passingBass, barStart + localBeat * 1.5, localBeat * 0.46, 58 + dynBoost);
        }
      } else if (effectiveBeats <= 3.25) {
        // 3/4 waltz ballad (e.g. Hallelujah, Perfect): warm 1 - 2 - 3 sway
        playLhOctave(barStart, barDur * 0.90, 70);
        playRhVoicing(barStart + 3, localBeat * 0.92, 74, 4);
        playRhVoicing(barStart + localBeat + 2, localBeat * 0.82, 60, 3);
        playRhVoicing(barStart + localBeat * 2 + 2, localBeat * 0.82, 63, 3);
      } else {
        // 4-beat full-bar ballad (e.g. Hey Jude): held low bass + soft off-beat thumb pulse + tight RH pulses!
        if (lowOct !== null) {
          pushNote(lowOct, barStart, barDur * 0.92, 56 + dynBoost);
        } else {
          pushNote(bass, barStart, localBeat * 1.4, 66 + dynBoost);
        }
        playRhVoicing(barStart + 2, localBeat * 0.84, 76, 3);
        // "and" of 1: gentle McCartney LH thumb pulse
        pushNote(bass, barStart + localBeat * 0.5, localBeat * 0.45, 48 + dynBoost);

        // Beat 2: warm RH pulse + "and" of 2 soft thumb pulse
        playRhVoicing(barStart + localBeat + 2, localBeat * 0.82, 64, 3);
        pushNote(bass, barStart + localBeat * 1.5, localBeat * 0.45, 46 + dynBoost);

        // Beat 3: steady RH re-articulation + "and" of 3 thumb pulse
        playRhVoicing(barStart + localBeat * 2 + 2, localBeat * 0.84, 70, 3);
        pushNote(bass, barStart + localBeat * 2.5, localBeat * 0.45, 48 + dynBoost);

        // Beat 4: delicate RH lift + optional stepwise passing bass into next bar
        playRhVoicing(barStart + localBeat * 3 + 2, localBeat * 0.78, 62, 3);
        if (passingBass) {
          pushNote(passingBass, barStart + localBeat * 3.5, localBeat * 0.45, 56 + dynBoost);
        } else {
          pushNote(bass, barStart + localBeat * 3.5, localBeat * 0.42, 48 + dynBoost);
        }
      }
    }

    cursorMs += barDur;
  });

  // Sort events cleanly by timestamp (bar events and pedal lifts before noteOns at same ms)
  const order = { bar: 0, cc: 1, noteOff: 2, noteOn: 3 };
  events.sort((a, b) => a.t - b.t || (order[a.type] ?? 4) - (order[b.type] ?? 4));
  noteBlocks.sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);

  return {
    events,
    noteBlocks,
    barTimings,
    durationMs: Math.round(cursorMs),
    style,
    signature: false,
    bpm: baseBpm,
  };
}

// ----------------------------------------------------------------------------
// 2. POSITIVE HUMAN-TEACHER MIDI TAKE ANALYZER
// ----------------------------------------------------------------------------

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function handLeapCost(fromNotes, toNotes) {
  if (!fromNotes.length || !toNotes.length) return 0;
  const avgA = fromNotes.reduce((a, b) => a + b, 0) / fromNotes.length;
  const avgB = toNotes.reduce((a, b) => a + b, 0) / toNotes.length;
  return Math.abs(avgB - avgA);
}

function formatMmSs(ms) {
  const sec = Math.max(0, Math.round((ms || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

/**
 * Split a chord/beat cluster into Left Hand (bass) vs Right Hand (upper chord/melody)
 * adaptively by pitch gap so mid-register ballads (e.g. F3–A3–C4 over F1–F2) never
 * misclassify RH chords as LH notes.
 */
function splitHandsCluster(notes) {
  const sorted = [...notes].sort((a, b) => a.midi - b.midi);
  if (sorted.length === 1) {
    return sorted[0].midi <= 48
      ? { low: sorted, high: [] }
      : { low: [], high: sorted };
  }
  // Find widest pitch gap >= 7 semitones where lower side sits in bass register (<= 50)
  let bestGap = 0;
  let splitIdx = -1;
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i].midi - sorted[i - 1].midi;
    if (gap >= 7 && sorted[i - 1].midi <= 50 && gap > bestGap) {
      bestGap = gap;
      splitIdx = i;
    }
  }
  if (splitIdx !== -1) {
    return { low: sorted.slice(0, splitIdx), high: sorted.slice(splitIdx) };
  }
  // Fallback split at C3 (48) if any bass notes <= 48 exist, else keep all in upper hand
  const low = sorted.filter(n => n.midi <= 48);
  const high = sorted.filter(n => n.midi > 48);
  return { low, high };
}

function hasHalfStepClash(prevMidis, currMidis) {
  for (const a of prevMidis) {
    for (const b of currMidis) {
      const diff = Math.abs(a - b);
      if (diff === 1 || diff === 11) return true;
    }
  }
  return false;
}

/**
 * Analyze a recorded MIDI take using real piano-teacher pedagogy:
 * - Adaptive LH/RH pitch-gap split (handles mid-register ballads like Hey Jude cleanly)
 * - Separates alternating LH bass pulses from main beat/chord pulse
 * - Detects real hesitations, cause-linked hand jumps, and half-step pedal blurs (honoring syncopated legato re-pedaling)
 * - Returns 1 specific Win + 1 primary Focus + timestamped Waterfall Replay markers
 */
export function analyzeMidiTake(take, opts = {}) {
  const kidMode = !!opts.kidMode;
  const prevAnalysis = opts.prevAnalysis || null;
  const expectedSong = opts.expectedSong || null;
  const targetBpm = opts.targetBpm || expectedSong?.bpm || null;
  const events = take?.events || [];
  const noteOns = events.filter(e => e.type === 'noteOn').sort((a, b) => a.t - b.t);

  if (noteOns.length < 2) {
    return {
      ready: false,
      noteCount: noteOns.length,
      win: kidMode
        ? 'Great start! Record a few chords or a short melody so I can listen.'
        : 'Record at least a few notes or chords so Coach can review your groove and voicings.',
      primaryFocus: null,
      secondaryTips: [],
      sections: [],
      waterfallMarkers: [],
      scores: { groove: 100, smooth: 100, balance: 100, pedal: 100 },
      bpm: targetBpm || 90,
      deltaVsPrev: null,
      songTitle: expectedSong?.title || null,
      chordTimeline: [],
      chordTimelineText: '',
      telemetry: {
        keyEstimate: { root: 0, mode: 'maj', label: 'C Major' },
        uniqueChordsCount: 0,
        usesBothHands: false,
        usesSustainPedal: events.some(e => e.type === 'cc' && e.controller === 64 && e.value >= 55),
        transitionDelays: [],
      },
    };
  }

  // 1. Group simultaneous note-ons into musical clusters within 85ms
  const clusters = [];
  for (const ev of noteOns) {
    const last = clusters[clusters.length - 1];
    if (last && ev.t - last.startMs <= 85 && !last.notes.some(n => n.midi === ev.midi)) {
      last.notes.push(ev);
      last.endOnsetMs = ev.t;
    } else {
      clusters.push({
        index: clusters.length,
        startMs: ev.t,
        endOnsetMs: ev.t,
        notes: [ev],
      });
    }
  }

  // Detect chords & split LH bass vs RH chords adaptively
  clusters.forEach(c => {
    const midis = c.notes.map(n => n.midi).sort((a, b) => a - b);
    const { low, high } = splitHandsCluster(c.notes);
    c.midis = midis;
    c.spreadMs = c.endOnsetMs - c.startMs;
    c.avgVel = c.notes.reduce((s, n) => s + (n.vel || 88), 0) / c.notes.length;
    c.lowNotes = low;
    c.highNotes = high;
    c.isBassPulseOnly = low.length > 0 && high.length === 0;
    c.rhMidis = high.length >= 2 ? high.map(n => n.midi).sort((a, b) => a - b) : (high.length ? high.map(n => n.midi) : midis);
    // Prefer full chord detection (includes bass slash notes), fallback to RH triad
    let ch = midis.length >= 2 ? detectChord(midis, false) : null;
    if (!ch || ch.isSingle || ch.unknown) {
      ch = c.rhMidis.length >= 2 ? detectChord(c.rhMidis, false) : null;
    }
    c.chord = ch && !ch.isSingle && !ch.unknown ? ch : null;
    c.label = c.chord ? c.chord.symbol : midiName(midis[midis.length - 1]);
  });

  // 2. Estimate natural beat pulse on primary RH/chord beats (ignore alternating off-beat single bass pulses)
  const beatClusters = clusters.filter(c => !c.isBassPulseOnly);
  const pulseStream = beatClusters.length >= 3 ? beatClusters : clusters;
  const iois = [];
  for (let i = 1; i < pulseStream.length; i++) {
    const gap = pulseStream[i].startMs - pulseStream[i - 1].startMs;
    if (gap >= 220 && gap <= 2400) iois.push(gap);
  }
  const medIoi = iois.length ? median(iois) : 700;
  let estBpm = targetBpm || Math.round(60000 / medIoi);
  while (estBpm < 56) estBpm *= 2;
  while (estBpm > 156) estBpm = Math.round(estBpm / 2);
  const gridUnitMs = targetBpm ? (60000 / targetBpm) : medIoi;

  const rhythmIssues = [];
  const devPcts = [];
  for (let i = 1; i < pulseStream.length; i++) {
    const prev = pulseStream[i - 1];
    const curr = pulseStream[i];
    const gap = curr.startMs - prev.startMs;
    const isFinalCluster = i === pulseStream.length - 1 && pulseStream.length >= 4;
    const expectedMult = Math.max(1, Math.round(gap / gridUnitMs));
    const expectedMs = expectedMult * gridUnitMs;
    const deltaMs = Math.round(gap - expectedMs);
    const ratio = Math.abs(deltaMs) / Math.max(220, expectedMs);

    // Exempt gentle phrase-ending slow-down (musical ritardando!)
    const isMusicalRit = isFinalCluster && deltaMs > 0 && ratio < 0.35;
    // Detect real mid-song stumble / hesitation (e.g. 1.4s+ freeze between chord hits)
    const isBigHesitation = !isFinalCluster && gap > gridUnitMs * 1.48 && gap < gridUnitMs * 2.4 && Math.abs(deltaMs) >= 140;

    if (!isMusicalRit) {
      devPcts.push(Math.min(1, ratio));
      if (isBigHesitation || (Math.abs(deltaMs) >= 75 && ratio >= 0.13)) {
        rhythmIssues.push({
          clusterIdx: curr.index,
          prevClusterIdx: prev.index,
          tMs: curr.startMs,
          deltaMs: isBigHesitation ? Math.round(gap - gridUnitMs) : deltaMs,
          rushed: !isBigHesitation && deltaMs < 0,
          isHesitation: isBigHesitation,
          label: curr.label,
          severity: isBigHesitation ? 2 : 1,
        });
      }
    }
    curr.timingDeltaMs = isMusicalRit ? 0 : (isBigHesitation ? Math.round(gap - gridUnitMs) : deltaMs);
  }
  rhythmIssues.sort((a, b) => b.severity - a.severity || Math.abs(b.deltaMs) - Math.abs(a.deltaMs));

  const avgDev = devPcts.length ? devPcts.reduce((a, b) => a + b, 0) / devPcts.length : 0;
  const grooveScore = Math.max(48, Math.min(99, Math.round(100 - avgDev * 165)));

  // 3. Collapse repeated same-chord pulses into harmonic spans for accurate voice-leading & pedal checks
  const rawChordClusters = clusters.filter(c => c.chord && c.rhMidis.length >= 3);
  const chordSpans = [];
  for (const c of rawChordClusters) {
    const prevSpan = chordSpans[chordSpans.length - 1];
    const sameHarmony = prevSpan
      && prevSpan.chord.baseSymbol === c.chord.baseSymbol
      && (prevSpan.lowNotes[0]?.midi ?? -1) % 12 === (c.lowNotes[0]?.midi ?? -1) % 12
      && (c.startMs - prevSpan.lastMs) < Math.max(2600, gridUnitMs * 3.5);
    if (sameHarmony) {
      prevSpan.lastMs = c.startMs;
      prevSpan.hits.push(c);
    } else {
      chordSpans.push({
        index: chordSpans.length,
        clusterIdx: c.index,
        startMs: c.startMs,
        lastMs: c.startMs,
        chord: c.chord,
        rhMidis: c.rhMidis,
        lowNotes: c.lowNotes,
        timingDeltaMs: c.timingDeltaMs || 0,
        hits: [c],
      });
    }
  }

  // Voice-leading & smoother inversion check across actual chord changes
  const voicingIssues = [];
  let chordChanges = 0;
  let smoothChanges = 0;

  for (let i = 1; i < chordSpans.length; i++) {
    const prev = chordSpans[i - 1];
    const curr = chordSpans[i];
    if (prev.chord.baseSymbol === curr.chord.baseSymbol) continue;
    chordChanges++;

    const leap = handLeapCost(prev.rhMidis, curr.rhMidis);
    const minM = Math.max(48, Math.min(...prev.rhMidis) - 5);
    const maxM = Math.min(84, Math.max(...prev.rhMidis) + 5);
    const vl = bestVoiceLeading(curr.chord.root, curr.chord.q, prev.rhMidis, useFlats(curr.chord.root, 'maj'), minM, maxM);
    const altLeap = handLeapCost(prev.rhMidis, vl.notes);
    const saved = Math.round(leap - altLeap);

    if (leap >= 4.5 && saved >= 2) {
      const preferFlat = useFlats(curr.chord.root, 'maj') || (/7|m|dim|sus/.test(curr.chord.q || '') && [0, 2, 5, 7, 10, 3, 8, 1].includes(curr.chord.root));
      const keepNames = vl.common.map(m => midiName(m, preferFlat)).join(', ');
      const altNames = vl.notes.map(m => midiName(m, preferFlat)).join('–');
      const linkedHesitation = (curr.timingDeltaMs || 0) >= 65;
      voicingIssues.push({
        clusterIdx: curr.clusterIdx,
        prevClusterIdx: prev.clusterIdx,
        tMs: curr.startMs,
        fromSym: prev.chord.symbol,
        toSym: curr.chord.symbol,
        leapSemitones: Math.round(leap),
        savedSemitones: saved,
        yoursNotes: [prev.rhMidis, curr.rhMidis],
        smoothNotes: [prev.rhMidis, vl.notes],
        ghostNotes: vl.notes,
        keepNames,
        altNames,
        linkedHesitation,
      });
    } else {
      smoothChanges++;
    }
  }
  const smoothScore = chordChanges > 0
    ? Math.max(52, Math.min(99, Math.round(62 + (smoothChanges / chordChanges) * 37)))
    : 94;

  // 4. Sustain Pedal (CC 64) Clarity — honors syncopated legato re-pedaling & catches half-step blurs (e.g. Fmaj7 -> F7)
  const cc64 = events.filter(e => e.type === 'cc' && e.controller === 64).sort((a, b) => a.t - b.t);
  const pedalIssues = [];
  if (cc64.length > 0 && chordSpans.length >= 2) {
    const pedalAt = (t) => {
      let val = 0;
      for (const e of cc64) {
        if (e.t <= t) val = e.value;
        else break;
      }
      return val;
    };
    const dippedBetween = (t0, t1) => cc64.some(e => e.t >= t0 && e.t <= t1 && e.value < 35);

    for (let i = 1; i < chordSpans.length; i++) {
      const prev = chordSpans[i - 1];
      const curr = chordSpans[i];
      const rootChanged = prev.chord.root !== curr.chord.root;
      const halfStepClash = prev.chord.baseSymbol !== curr.chord.baseSymbol && hasHalfStepClash(prev.rhMidis, curr.rhMidis);
      if (!rootChanged && !halfStepClash) continue;

      const beforeDown = pedalAt(curr.startMs - 50) >= 55;
      const afterDown = pedalAt(curr.startMs + 240) >= 55;
      // Real pianists use syncopated legato pedaling: lifting 0..180ms right after the new chord lands!
      const cleanLift = dippedBetween(curr.startMs - 140, curr.startMs + 240);
      if (beforeDown && afterDown && !cleanLift) {
        pedalIssues.push({
          clusterIdx: curr.clusterIdx,
          prevClusterIdx: prev.clusterIdx,
          tMs: curr.startMs,
          fromSym: prev.chord.symbol,
          toSym: curr.chord.symbol,
          halfStepClash,
        });
      }
    }
  }
  const pedalScore = pedalIssues.length === 0 ? 96 : Math.max(60, 95 - pedalIssues.length * 10);

  // 5. Touch & Hand Balance (using adaptive LH bass vs RH chord velocities!)
  const lowVels = clusters.flatMap(c => c.lowNotes).map(n => n.vel || 65);
  const highVels = clusters.flatMap(c => c.highNotes).map(n => n.vel || 80);
  let balanceScore = 94;
  let balanceTip = null;
  if (lowVels.length >= 2 && highVels.length >= 2) {
    const avgLow = lowVels.reduce((a, b) => a + b, 0) / lowVels.length;
    const avgHigh = highVels.reduce((a, b) => a + b, 0) / highVels.length;
    if (avgLow > avgHigh + 10) {
      balanceScore = 76;
      balanceTip = kidMode
        ? 'Your low notes were super strong! Try letting the high melody notes sing a tiny bit louder while the low notes whisper.'
        : 'Rich bass resonance — try letting the top melody sing like a bell over a softer, velvet bass floor.';
    } else {
      balanceScore = 96;
    }
  }

  // 6. Pick 1 Specific, Earned Win (Always First!)
  const uniqueTrail = [];
  for (const sp of chordSpans) {
    if (uniqueTrail[uniqueTrail.length - 1] !== sp.chord.symbol) uniqueTrail.push(sp.chord.symbol);
    if (uniqueTrail.length >= 6) break;
  }
  const chordTrail = uniqueTrail.join(' → ');

  let win = '';
  if (grooveScore >= 84 && smoothScore >= 88 && chordTrail) {
    win = kidMode
      ? `Awesome steady beat (~${estBpm} BPM) and super smooth gliding on ${chordTrail}!`
      : `Locked-in groove (~${estBpm} BPM, ${grooveScore}% steady) with seamless harmonic glide across ${chordTrail} — every chord bloomed cleanly into the next!`;
  } else if (grooveScore >= 84 && chordTrail) {
    win = kidMode
      ? `Awesome steady beat (~${estBpm} BPM) on ${chordTrail}! Your fingers marched right in time.`
      : `Grounded, breathing pulse (~${estBpm} BPM, ${grooveScore}% steady) across ${chordTrail} — confident musical forward flow.`;
  } else if (smoothScore >= 88 && chordChanges >= 2) {
    win = kidMode
      ? `Super smooth finger gliding between ${chordTrail} — barely any big jumps!`
      : `Silky connected sound across ${chordTrail} — the inner voices glided smoothly from chord to chord.`;
  } else if (balanceScore >= 94 && highVels.length >= 2 && lowVels.length >= 2) {
    win = kidMode
      ? `Lovely balance! Your high notes sang right over the gentle low bass.`
      : `Warm, singing balance — your upper melody rang clearly above a velvet bass foundation.`;
  } else {
    win = kidMode
      ? `Awesome take (${noteOns.length} notes played)! You kept the music moving all the way through.`
      : `Musical full pass (${noteOns.length} notes at ~${estBpm} BPM) — you kept the phrase alive from start to finish.`;
  }

  // 7. Build Candidate Tips & Pick 1 Highest-Leverage Primary Focus
  const candidates = [];

  if (voicingIssues.length > 0) {
    const v = voicingIssues[0];
    const loopStart = Math.max(0, clusters[v.prevClusterIdx].startMs - 150);
    const loopEnd = Math.min(take.durationMs || (v.tMs + 1400), v.tMs + 1300);
    const timeTag = take.durationMs > 15000 ? ` (${formatMmSs(v.tMs)})` : '';
    const causePrefix = v.linkedHesitation
      ? (kidMode
        ? `Your hand paused a tiny bit before ${v.toSym} because it had to leap! `
        : `The phrase paused slightly entering ${v.toSym} during a ${v.leapSemitones}-semitone jump — a closer harmonic shape keeps the pulse unbroken! `)
      : '';
    const glueText = v.keepNames
      ? (kidMode
        ? `Glue one finger onto ${v.keepNames} like superglue and play ${v.altNames}.`
        : `Let ${v.keepNames} ring cleanly as a bridge into ${v.altNames} (saves ${v.savedSemitones} keys of jump for a warmer blend).`)
      : `Hear the closer color ${v.altNames} blooming right in the same register.`;

    candidates.push({
      priority: v.linkedHesitation ? 100 : 88,
      type: 'voicing',
      title: kidMode ? `Superglue Mission: ${v.fromSym} → ${v.toSym}${timeTag}` : `Smoother Inversion: ${v.fromSym} → ${v.toSym}${timeTag}`,
      detail: `${causePrefix}${glueText}`,
      tMs: v.tMs,
      clusterIdx: v.clusterIdx,
      yoursNotes: v.yoursNotes,
      smoothNotes: v.smoothNotes,
      loopStartMs: loopStart,
      loopEndMs: loopEnd,
    });
  }

  const unlinkedRhythm = rhythmIssues.find(r => !voicingIssues.some(v => v.clusterIdx === r.clusterIdx && v.linkedHesitation));
  if (unlinkedRhythm) {
    const prevIdx = unlinkedRhythm.prevClusterIdx ?? Math.max(0, unlinkedRhythm.clusterIdx - 1);
    const loopStart = Math.max(0, clusters[prevIdx].startMs - 400);
    const loopEnd = Math.min(take.durationMs || (unlinkedRhythm.tMs + 1200), unlinkedRhythm.tMs + 1200);
    const timeTag = take.durationMs > 15000 ? ` at ${formatMmSs(unlinkedRhythm.tMs)}` : '';
    const dirWord = unlinkedRhythm.isHesitation
      ? `paused briefly (+${unlinkedRhythm.deltaMs}ms)`
      : (unlinkedRhythm.rushed ? `arrived a hair early (${unlinkedRhythm.deltaMs}ms)` : `arrived a touch late (+${unlinkedRhythm.deltaMs}ms)`);
    const advice = unlinkedRhythm.rushed
      ? (kidMode ? 'Take one tiny breath before landing on it — try 3 calm passes!' : 'Let the beat breathe calmly before the chord blooms, or try 3 unhurried passes at 75% speed.')
      : (kidMode ? 'Peek ahead to the next shape one beat early — try 3 smooth passes!' : 'Hear the arrival chord in your inner ear half a beat early so the phrase flows unbroken at 75% speed.');
    candidates.push({
      priority: unlinkedRhythm.isHesitation ? 96 : (Math.abs(unlinkedRhythm.deltaMs) >= 95 ? 90 : 80),
      type: 'rhythm',
      title: kidMode ? `Steady Beat Spot: ${unlinkedRhythm.label}${timeTag}` : `Timing Seam: ${unlinkedRhythm.label}${timeTag}`,
      detail: `Transition into ${unlinkedRhythm.label}${timeTag} ${dirWord}. ${advice}`,
      tMs: unlinkedRhythm.tMs,
      clusterIdx: unlinkedRhythm.clusterIdx,
      loopStartMs: loopStart,
      loopEndMs: loopEnd,
    });
  }

  if (pedalIssues.length > 0) {
    const p = pedalIssues[0];
    const prevIdx = p.prevClusterIdx ?? Math.max(0, p.clusterIdx - 1);
    const timeTag = take.durationMs > 15000 ? ` (${formatMmSs(p.tMs)})` : '';
    candidates.push({
      priority: p.halfStepClash ? 86 : 76,
      type: 'pedal',
      title: `Clean Pedal Lift: ${p.fromSym} → ${p.toSym}${timeTag}`,
      detail: kidMode
        ? `Your pedal held ${p.fromSym} and ${p.toSym} together like paint mixing! Try a quick foot bounce right when ${p.toSym} lands.`
        : `Harmonic haze lingered from ${p.fromSym} into ${p.toSym}${timeTag}. Refresh the resonance right as ${p.toSym} blooms so the new chord rings crystal clear.`,
      tMs: p.tMs,
      clusterIdx: p.clusterIdx,
      loopStartMs: Math.max(0, clusters[prevIdx].startMs - 300),
      loopEndMs: Math.min(take.durationMs || (p.tMs + 1200), p.tMs + 1200),
    });
  }

  if (balanceTip) {
    candidates.push({
      priority: 65,
      type: 'balance',
      title: kidMode ? 'Make the High Melody Sing!' : 'Singing Top Melody & Velvet Bass',
      detail: balanceTip,
      tMs: 0,
      clusterIdx: 0,
      loopStartMs: 0,
      loopEndMs: take.durationMs || 2000,
    });
  }

  // Build compressed full timestamped chord timeline (deduplicating back-to-back repeated chords)
  const chordTimeline = [];
  for (const c of chordSpans) {
    if (!c.chord) continue;
    const prevEntry = chordTimeline[chordTimeline.length - 1];
    if (prevEntry && prevEntry.symbol === c.chord.symbol && (c.startMs - prevEntry.tMs) < 3500) {
      continue;
    }
    chordTimeline.push({
      tMs: c.startMs,
      timeLabel: formatMmSs(c.startMs),
      symbol: c.chord.symbol,
      baseSymbol: c.chord.baseSymbol,
      root: c.chord.root,
      q: c.chord.q || '',
      noteCount: (c.rhMidis?.length || 0) + (c.lowNotes?.length || 0),
    });
  }
  const chordTimelineText = chordTimeline
    .slice(0, 48)
    .map(e => `${e.timeLabel} ${e.symbol}`)
    .join(' → ');

  // Chart-aware check when practicing a known song with a chord sheet
  const chordFamilyKey = (root, q = '') => {
    const ql = String(q || '');
    if (/dim|ø|m7b5/.test(ql)) return `${root}:dim`;
    if (/aug|\+/.test(ql)) return `${root}:aug`;
    if (/^m(?!aj)/i.test(ql)) return `${root}:min`;
    return `${root}:maj`;
  };
  if (expectedSong && Array.isArray(expectedSong.bars) && expectedSong.bars.length >= 3 && chordTimeline.length >= 2) {
    const expectedFamilies = new Set(expectedSong.bars.map(b => chordFamilyKey(b.root, b.q)));
    const expectedPaletteNames = [...new Set(expectedSong.bars.map(b => b.baseSymbol || b.symbol))].slice(0, 8);
    const offChart = chordTimeline.filter(entry =>
      entry.noteCount >= 3 && !expectedFamilies.has(chordFamilyKey(entry.root, entry.q))
    );
    if (offChart.length) {
      const firstOff = offChart[0];
      const timeTag = ` (${firstOff.timeLabel})`;
      candidates.push({
        priority: 82,
        type: 'chart',
        title: kidMode
          ? `Song Map Check${timeTag}`
          : `Chart Check (${expectedSong.title}): ${firstOff.symbol}${timeTag}`,
        detail: kidMode
          ? `At ${firstOff.timeLabel} you played ${firstOff.symbol}. ${expectedSong.title} uses ${expectedPaletteNames.join(', ')} — tap a pill to hear it!`
          : `At ${firstOff.timeLabel} you played ${firstOff.symbol}, which isn’t in ${expectedSong.title}’s chart (${expectedPaletteNames.join(' · ')}). Tap any chord pill to check the sound, or ignore if you were adding your own passing color!`,
        tMs: firstOff.tMs,
        clusterIdx: 0,
        loopStartMs: Math.max(0, firstOff.tMs - 1500),
        loopEndMs: Math.min(take.durationMs || (firstOff.tMs + 2200), firstOff.tMs + 2200),
      });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  const primaryFocus = candidates[0] || {
    type: 'celebrate',
    title: kidMode ? 'Ready for a Fun Challenge!' : 'Solid Pass — Ready to Shape the Phrase',
    detail: kidMode
      ? 'Super clean take! Try playing it once softly like a whisper, or climb one octave higher on the ending.'
      : 'Everything sat cleanly in pocket with warm harmonic flow and crisp resonance. Next pass, let the top voice bloom brighter on the chorus or whisper-soft on the ending.',
    tMs: 0,
    clusterIdx: 0,
    loopStartMs: 0,
    loopEndMs: take.durationMs || 2000,
  };
  const secondaryTips = candidates.slice(1, 4);

  // 8. Build Smart Landmark Sections & Waterfall Replay Markers (Prioritizing real flagged spots!)
  const showTimes = (take.durationMs || 0) >= 15000;
  const landmarkMap = new Map();
  const addLandmark = (tMs, endMs, label, kind, badge, caption, ghostNotes = null) => {
    const bucket = Math.round(tMs / 1800);
    const existing = landmarkMap.get(bucket);
    const rank = { voicing: 4, rhythm: 3, pedal: 2, good: 1 };
    if (!existing || (rank[kind] || 0) > (rank[existing.kind] || 0)) {
      landmarkMap.set(bucket, { tMs, endMs, label, kind, badge, caption, ghostNotes });
    }
  };

  voicingIssues.slice(0, 3).forEach(v => {
    addLandmark(v.tMs, v.tMs + 1200, v.toSym, 'voicing', '💡', `${v.fromSym} → ${v.toSym}: Try smoother ${v.altNames}`, v.ghostNotes);
  });
  rhythmIssues.slice(0, 3).forEach(r => {
    const desc = r.isHesitation ? `Hesitation (+${r.deltaMs}ms)` : (r.rushed ? `Early (${r.deltaMs}ms)` : `Late (+${r.deltaMs}ms)`);
    addLandmark(r.tMs, r.tMs + 1200, r.label, 'rhythm', '⏱', `${r.label}: ${desc}`);
  });
  pedalIssues.slice(0, 3).forEach(p => {
    addLandmark(p.tMs, p.tMs + 1200, p.toSym, 'pedal', '🫧', `${p.fromSym} → ${p.toSym}: Quick pedal lift here`);
  });

  // Fill remaining slots (up to 8 total) with evenly spaced clean harmonic anchors
  const anchorSource = chordSpans.length >= 2 ? chordSpans : pulseStream;
  const anchorStep = Math.max(1, Math.ceil(anchorSource.length / 6));
  for (let i = 0; i < anchorSource.length && landmarkMap.size < 8; i += anchorStep) {
    const a = anchorSource[i];
    const lbl = a.chord ? a.chord.symbol : a.label;
    addLandmark(a.startMs, a.startMs + 1200, lbl, 'good', '✓', `${lbl} — Steady & clean`);
  }

  const orderedLandmarks = [...landmarkMap.values()].sort((a, b) => a.tMs - b.tMs).slice(0, 8);
  const sections = orderedLandmarks.map((lm, idx) => {
    const startMs = Math.max(0, lm.tMs - 1400);
    const endMs = Math.min(take.durationMs || (lm.tMs + 2200), lm.tMs + 2200);
    const lbl = showTimes ? `${formatMmSs(lm.tMs)} ${lm.label}` : lm.label;
    return {
      id: idx + 1,
      label: lbl,
      kind: lm.kind,
      badge: lm.badge,
      caption: lm.caption,
      startMs,
      endMs: Math.max(startMs + 700, endMs),
    };
  });

  const waterfallMarkers = orderedLandmarks.map(lm => ({
    tMs: lm.tMs,
    endMs: lm.endMs,
    kind: lm.kind,
    badge: `${lm.badge} ${lm.label}`,
    caption: lm.caption,
    ghostNotes: lm.ghostNotes,
  }));

  // 9. Take-to-Take Progress Delta
  let deltaVsPrev = null;
  if (prevAnalysis && prevAnalysis.ready && prevAnalysis.scores) {
    const gDiff = grooveScore - prevAnalysis.scores.groove;
    const sDiff = smoothScore - prevAnalysis.scores.smooth;
    if (gDiff >= 4) deltaVsPrev = `Groove +${gDiff}% steadier than your last take!`;
    else if (sDiff >= 4) deltaVsPrev = `Hand smoothness +${sDiff}% closer than your last take!`;
    else if (grooveScore >= 85 && smoothScore >= 85) deltaVsPrev = 'Consistently solid across back-to-back takes!';
  }

  // 10. Structured Telemetry for Persistent 5-Pillar Skill Profile & Placement
  const detectedChords = chordSpans.map(s => s.chord).filter(Boolean);
  const keyEstRaw = estimateKey(detectedChords);
  const keyFlat = useFlats(keyEstRaw.root, keyEstRaw.mode);
  const keyEstimate = {
    root: keyEstRaw.root,
    mode: keyEstRaw.mode,
    label: `${pcName(keyEstRaw.root, keyFlat)} ${keyEstRaw.mode === 'min' ? 'Minor' : 'Major'}`,
  };
  const uniqueChordsCount = new Set(detectedChords.map(c => c.baseSymbol || c.symbol)).size;
  const usesBothHands = lowVels.length >= 2 && highVels.length >= 2;
  const usesSustainPedal = cc64.some(e => e.value >= 55);
  const pedalBlurClusterSet = new Set(pedalIssues.map(p => p.clusterIdx));
  const spellForKey = (ch) => {
    const base = `${pcName(ch.root, keyFlat)}${ch.q || ''}`;
    return ch.bass !== ch.root ? `${base}/${pcName(ch.bass, keyFlat)}` : base;
  };
  const transitionDelays = [];
  for (let i = 1; i < chordSpans.length; i++) {
    const prev = chordSpans[i - 1];
    const curr = chordSpans[i];
    if (!prev.chord || !curr.chord || prev.chord.baseSymbol === curr.chord.baseSymbol) continue;
    transitionDelays.push({
      pair: `${spellForKey(prev.chord)}->${spellForKey(curr.chord)}`,
      delayMs: Math.max(0, Math.round(curr.timingDeltaMs || 0)),
      leap: Math.round(handLeapCost(prev.rhMidis, curr.rhMidis) * 10) / 10,
      pedalBlur: pedalBlurClusterSet.has(curr.clusterIdx),
    });
  }

  return {
    ready: true,
    noteCount: noteOns.length,
    bpm: estBpm,
    scores: {
      groove: grooveScore,
      smooth: smoothScore,
      balance: balanceScore,
      pedal: pedalScore,
    },
    win,
    primaryFocus,
    secondaryTips,
    sections,
    waterfallMarkers,
    deltaVsPrev,
    songTitle: expectedSong?.title || null,
    chordTimeline,
    chordTimelineText,
    chordTrail: chordTrail || clusters.slice(0, 5).map(c => c.label).join(' → '),
    telemetry: {
      keyEstimate,
      uniqueChordsCount,
      usesBothHands,
      usesSustainPedal,
      transitionDelays,
    },
  };
}

// ----------------------------------------------------------------------------
// 3. INTERACTIVE MUSIC PILL TOKENIZER (Play & Highlight Notes/Chords/Times)
// ----------------------------------------------------------------------------

const NOTE_LETTER_TO_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function parseNoteNameToMidi(token) {
  if (!token) return null;
  const m = String(token).trim().match(/^([A-G])([#b♯♭]?)([0-8])$/);
  if (!m) return null;
  let pc = NOTE_LETTER_TO_PC[m[1]];
  if (m[2] === '#' || m[2] === '♯') pc += 1;
  else if (m[2] === 'b' || m[2] === '♭') pc -= 1;
  const oct = parseInt(m[3], 10);
  const midi = (oct + 1) * 12 + pc;
  return midi >= 21 && midi <= 108 ? midi : null;
}

export function voicingForChordSymbol(symbol) {
  const parsed = parseChordSymbol(symbol);
  if (!parsed) return null;
  const upper = buildVoicing(parsed.root, parsed.q, 0, 60);
  if (parsed.bass !== null && parsed.bass !== undefined && parsed.bass !== parsed.root) {
    // Place slash bass in C3–B3 (48–59) so it lights visibly on 2.5-Oct, 61-Key & 88-Key views
    const bassMidi = 48 + parsed.bass;
    const liftedUpper = upper.map(n => (n <= bassMidi ? n + 12 : n));
    return [bassMidi, ...liftedUpper].sort((a, b) => a - b);
  }
  return upper;
}

/**
 * Split coach / AI text into plain text segments and interactive music pills:
 *  - voicing: "E3–G3–Bb3–C4" -> exact MIDI notes
 *  - time:    "0:09" -> milliseconds to jump & replay on Waterfall/piano
 *  - note:    "C4" -> exact single MIDI note
 *  - chord:   "C9sus4", "F/C", "C/E", "C7", "Bb", "Am7" -> playable voicing
 */
export function tokenizeMusicText(rawText) {
  const text = String(rawText || '');
  if (!text) return [];

  // Single-pass ordered matcher: Voicing chain > Timestamp > Chord (incl. C7/G7/C6/C9sus4/F/C) > Standalone pitched note (oct 1–5)
  const CHORD_QUAL = '(?:maj9|maj7|maj|min9|min7|min6|min|mMaj7|madd9|add9|m7b5|dim7|dim|aug|9sus4|7sus4|sus4|sus2|m9|m7|m6|m|M7|Δ7|Δ|°7|°|ø7|ø|9|7|6)';
  const TOKEN_RE = new RegExp(
    [
      // 1. Multi-note voicing chain: E3–G3–Bb3–C4, F3-A3-C4, C4·E4·G4
      `(?<voicing>\\b[A-G][#b♯♭]?[0-8](?:\\s*[–—·+,\\-]\\s*[A-G][#b♯♭]?[0-8])+\\b)`,
      // 2. Timestamp: 0:09, 1:42
      `(?<time>\\b\\d{1,2}:\\d{2}\\b)`,
      // 3. Slash chords (F/C, C/E, Dm/A) OR chords with quality/extension (C7, C9sus4, Gm7, Dm, Em, Cm) OR flat/sharp root (Bb, Eb, F#)
      `(?<chord>\\b[A-G][#b]?${CHORD_QUAL}?\\/[A-G][#b]?\\b|\\b[A-G][#b]?${CHORD_QUAL}\\b|\\b[A-G][#b](?=\\s|[.,;:!?)]|$))`,
      // 4. Single pitched note (octaves 1–5, e.g. C4, Bb3, F#4, E3 — never colliding with C7/C6/C9 chords!)
      `(?<note>\\b[A-G][#b♯♭]?[1-5]\\b)`,
      // 5. Plain single-letter chords ONLY when directly next to chord arrow (e.g. "F → C") or followed by "chord(s)"
      `(?<ctxChord>(?<=(?:→|->)\\s*)\\b[A-G]\\b|\\b[A-G]\\b(?=\\s*(?:→|->|\\s+chords?\\b)))`,
    ].join('|'),
    'g'
  );

  const tokens = [];
  let lastIdx = 0;

  for (const m of text.matchAll(TOKEN_RE)) {
    const start = m.index;
    if (start > lastIdx) {
      tokens.push({ type: 'text', text: text.slice(lastIdx, start) });
    }
    const g = m.groups || {};
    const matched = m[0];

    if (g.voicing) {
      const parts = matched.split(/\s*[–—·+,\-]\s*/).filter(Boolean);
      const midis = parts.map(parseNoteNameToMidi).filter(n => n !== null);
      if (midis.length >= 2) {
        tokens.push({ type: 'voicing', text: matched, notes: midis });
      } else {
        tokens.push({ type: 'text', text: matched });
      }
    } else if (g.time) {
      const [mm, ss] = matched.split(':').map(Number);
      if (Number.isFinite(mm) && Number.isFinite(ss) && ss < 60) {
        tokens.push({ type: 'time', text: matched, ms: (mm * 60 + ss) * 1000 });
      } else {
        tokens.push({ type: 'text', text: matched });
      }
    } else if (g.note) {
      const midi = parseNoteNameToMidi(matched);
      if (midi !== null) {
        tokens.push({ type: 'note', text: matched, notes: [midi] });
      } else {
        tokens.push({ type: 'text', text: matched });
      }
    } else if (g.chord || g.ctxChord) {
      // Avoid matching English pronoun "Am" unless preceded/followed by chord context
      const isAmWord = matched === 'Am' && !/(?:→|->|\/)/.test(text.slice(Math.max(0, start - 4), start + matched.length + 4));
      const notes = !isAmWord ? voicingForChordSymbol(matched) : null;
      if (notes && notes.length) {
        tokens.push({ type: 'chord', text: matched, notes });
      } else {
        tokens.push({ type: 'text', text: matched });
      }
    } else {
      tokens.push({ type: 'text', text: matched });
    }
    lastIdx = start + matched.length;
  }

  if (lastIdx < text.length) {
    tokens.push({ type: 'text', text: text.slice(lastIdx) });
  }
  return tokens;
}

// ----------------------------------------------------------------------------
// 4. GEMINI HELIUM 4-BAR PLAYABLE MICRO-ETUDE VALIDATOR (F15)
// ----------------------------------------------------------------------------

function coachFiniteNum(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function coachSanitizeText(val, maxLen, fallback) {
  if (typeof val !== 'string') return fallback;
  const clean = val.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen).trim();
  return clean || fallback;
}

function coachRound4(val) {
  return Math.round(val * 10000) / 10000;
}

function coachScanBalancedJsonObjects(src) {
  const found = [];
  let idx = 0;
  let unmatchedRetries = 0;
  while (idx < src.length) {
    const start = src.indexOf('{', idx);
    if (start < 0) break;
    if (src.indexOf('}', start + 1) < 0) break;
    let depth = 0;
    let inStr = false;
    let escaped = false;
    let end = -1;
    for (let i = start; i < src.length; i++) {
      const ch = src[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i;
            break;
          }
        }
      }
    }
    if (end < 0) {
      unmatchedRetries += 1;
      if (unmatchedRetries > 16) break;
      idx = start + 1;
      continue;
    }
    const slice = src.slice(start, end + 1);
    try {
      const parsed = JSON.parse(slice);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        found.push(parsed);
      }
    } catch (_) {
      // Skip non-JSON brace spans (e.g. {C} -> {G}) and keep scanning
    }
    idx = end + 1;
  }
  return found;
}

function coachExtractJsonObject(rawInput) {
  if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    return rawInput;
  }
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    throw new Error('Invalid AI micro-etude: expected JSON string or object');
  }
  const text = rawInput.trim();
  let firstPlainObj = null;
  let sawNonObjectJson = false;

  const inspectCandidateText = (src) => {
    try {
      const parsed = JSON.parse(src);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (Array.isArray(parsed.notes) && parsed.notes.length > 0) return parsed;
        if (!firstPlainObj) firstPlainObj = parsed;
      } else {
        sawNonObjectJson = true;
      }
    } catch (_) {
      const scanned = coachScanBalancedJsonObjects(src);
      for (const obj of scanned) {
        if (Array.isArray(obj.notes) && obj.notes.length > 0) return obj;
        if (!firstPlainObj) firstPlainObj = obj;
      }
    }
    return null;
  };

  // 1. Direct JSON parse fast path
  try {
    const direct = JSON.parse(text);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      if (Array.isArray(direct.notes) && direct.notes.length > 0) return direct;
      firstPlainObj = direct;
    } else {
      sawNonObjectJson = true;
    }
  } catch (_) {
    // Fall through to fenced blocks and full balanced-brace scanning
  }

  // 2. Inspect ALL fenced code blocks (preferring ```json blocks before other fences)
  const fenceRe = /```([a-zA-Z0-9_-]*)\s*([\s\S]*?)```/g;
  const jsonFences = [];
  const otherFences = [];
  let fm;
  while ((fm = fenceRe.exec(text)) !== null) {
    const lang = (fm[1] || '').trim().toLowerCase();
    const body = (fm[2] || '').trim();
    if (!body) continue;
    if (lang === 'json' || lang === 'jsonc') jsonFences.push(body);
    else otherFences.push(body);
  }
  for (const body of [...jsonFences, ...otherFences]) {
    const match = inspectCandidateText(body);
    if (match) return match;
  }

  // 3. Scan ALL balanced top-level {...} spans across full text
  const scannedAll = coachScanBalancedJsonObjects(text);
  for (const obj of scannedAll) {
    if (Array.isArray(obj.notes) && obj.notes.length > 0) return obj;
    if (!firstPlainObj) firstPlainObj = obj;
  }

  if (firstPlainObj) return firstPlainObj;
  throw new Error(
    sawNonObjectJson
      ? 'Invalid AI micro-etude: top-level JSON must be an object'
      : 'Invalid AI micro-etude JSON: no valid JSON object found'
  );
}

function coachParseKeyEstimate(keyLabel) {
  const s = String(keyLabel || '').trim();
  const isMin = /\b(min|minor)\b/i.test(s) || /^[A-G][#b]?m$/.test(s);
  const rootTok = s.replace(/\s*(major|maj|minor|min)\s*$/i, '').replace(/m$/, '').trim();
  const parsed = parseChordSymbol(rootTok);
  if (parsed) {
    const flat = useFlats(parsed.root, isMin ? 'min' : 'maj');
    return {
      root: parsed.root,
      mode: isMin ? 'min' : 'maj',
      label: s || `${pcName(parsed.root, flat)} ${isMin ? 'Minor' : 'Major'}`,
    };
  }
  return { root: 0, mode: 'maj', label: s || 'C Major' };
}

export function parseAndValidateAiEtude(rawText) {
  const obj = coachExtractJsonObject(rawText);
  if (!Array.isArray(obj.notes) || obj.notes.length === 0) {
    throw new Error('Invalid AI micro-etude: missing or empty notes array');
  }

  const title = coachSanitizeText(obj.title, 80, 'Custom 4-Bar Micro-Etude');
  const goal = coachSanitizeText(obj.goal, 160, 'Target your weakest transition with even tone');
  const rawKey = typeof obj.key === 'string'
    ? obj.key
    : (typeof obj.key?.label === 'string' ? obj.key.label : '');
  const key = coachSanitizeText(rawKey, 40, 'C Major');
  const keyEstimate = coachParseKeyEstimate(key);

  const rawBpm = coachFiniteNum(obj.bpm);
  const bpm = rawBpm !== null ? Math.max(48, Math.min(160, Math.round(rawBpm))) : 84;

  const rawBpmMeter = coachFiniteNum(obj.beatsPerMeasure);
  const beatsPerMeasure = rawBpmMeter !== null ? Math.max(2, Math.min(6, Math.round(rawBpmMeter))) : 4;
  const maxTotalBeats = 8 * beatsPerMeasure;

  const validatedNotes = [];
  for (let i = 0; i < obj.notes.length && validatedNotes.length < 256; i++) {
    const entry = obj.notes[i];
    if (!entry || typeof entry !== 'object') continue;
    const midiNum = coachFiniteNum(entry.midi);
    const beatNum = coachFiniteNum(entry.beat);
    if (midiNum === null || beatNum === null) continue;

    const midi = Math.max(21, Math.min(108, Math.round(midiNum)));
    const beat = coachRound4(Math.max(0, Math.min(maxTotalBeats - 0.125, beatNum)));
    const rawDur = coachFiniteNum(entry.dur);
    const dur = coachRound4(rawDur !== null ? Math.max(0.125, Math.min(8, rawDur)) : 1);
    const rawVel = coachFiniteNum(entry.vel);
    const vel = rawVel !== null ? Math.max(24, Math.min(118, Math.round(rawVel))) : 76;
    const rawHand = typeof entry.hand === 'string' ? entry.hand.trim().toLowerCase() : '';
    const hand = rawHand === 'lh' || rawHand === 'rh' ? rawHand : (midi < 60 ? 'lh' : 'rh');

    validatedNotes.push({
      midi,
      beat,
      dur,
      vel,
      hand,
      bar: Math.floor(beat / beatsPerMeasure) + 1,
      _origIdx: i,
    });
  }

  if (validatedNotes.length === 0) {
    throw new Error('Invalid AI micro-etude: no valid notes remain after validation');
  }

  // Stable sort by (beat, midi)
  validatedNotes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi) || (a._origIdx - b._origIdx));

  const maxEndBeat = validatedNotes.reduce((m, n) => Math.max(m, n.beat + n.dur), beatsPerMeasure);
  const totalBars = Math.max(1, Math.min(8, Math.ceil(maxEndBeat / beatsPerMeasure)));

  const notes = validatedNotes.map(({ _origIdx, ...n }) => ({
    ...n,
    bar: Math.min(totalBars, Math.max(1, Math.floor(n.beat / beatsPerMeasure) + 1)),
  }));

  const sections = [];
  for (let start = 1; start <= totalBars; start += 4) {
    const end = Math.min(totalBars, start + 3);
    sections.push({
      id: `bars-${start}-${end}`,
      label: start === end ? `Bar ${start}` : `Bars ${start}–${end}`,
      startBar: start,
      endBar: end,
    });
  }

  // Optional pedal array (clamped & capped at 64)
  const rawPedal = Array.isArray(obj.pedal) ? obj.pedal : (Array.isArray(obj.pedalEvents) ? obj.pedalEvents : []);
  const pedal = [];
  for (let i = 0; i < rawPedal.length && pedal.length < 64; i++) {
    const p = rawPedal[i];
    if (!p || typeof p !== 'object') continue;
    const pBeat = coachFiniteNum(p.beat);
    const pVal = coachFiniteNum(p.value);
    if (pBeat === null || pVal === null) continue;
    pedal.push({
      beat: coachRound4(Math.max(0, Math.min(maxTotalBeats, pBeat))),
      value: Math.max(0, Math.min(127, Math.round(pVal))),
    });
  }
  pedal.sort((a, b) => a.beat - b.beat);

  // Optional chordLabels array (sanitized & capped at 32)
  const rawChords = Array.isArray(obj.chordLabels) ? obj.chordLabels : [];
  const chordLabels = [];
  for (let i = 0; i < rawChords.length && chordLabels.length < 32; i++) {
    const c = rawChords[i];
    if (!c || typeof c !== 'object') continue;
    const cBeat = coachFiniteNum(c.beat);
    const cSym = coachSanitizeText(c.chord, 24, '');
    if (cBeat === null || !cSym) continue;
    chordLabels.push({
      beat: coachRound4(Math.max(0, Math.min(maxTotalBeats, cBeat))),
      chord: cSym,
    });
  }
  chordLabels.sort((a, b) => a.beat - b.beat);

  // Compute timestamped events & Waterfall noteBlocks
  const msPerBeat = 60000 / bpm;
  const noteBlocks = [];
  const events = [];
  for (const n of notes) {
    const startMs = Math.round(n.beat * msPerBeat);
    const durMs = Math.max(90, Math.round(n.dur * msPerBeat));
    const endMs = startMs + durMs;
    noteBlocks.push({
      midi: n.midi,
      startMs,
      endMs,
      durMs,
      vel: n.vel,
      hand: n.hand,
    });
    events.push({ type: 'noteOn', midi: n.midi, vel: n.vel, ms: startMs, t: startMs, hand: n.hand });
    events.push({ type: 'noteOff', midi: n.midi, vel: 0, ms: endMs, t: endMs, hand: n.hand });
  }
  events.sort((a, b) => (a.ms - b.ms) || (a.type === b.type ? 0 : (a.type === 'noteOff' ? -1 : 1)) || (a.midi - b.midi));

  return {
    id: `ai_drill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    isAiDrill: true,
    source: 'ai-drill',
    title,
    composer: 'Gemini Helium Coach',
    goal,
    audiateCue: goal,
    key,
    keyEstimate,
    bpm,
    beatsPerMeasure,
    totalBars,
    sections,
    notes,
    pedal,
    pedalEvents: pedal,
    chordLabels,
    events,
    noteBlocks,
  };
}

// ----------------------------------------------------------------------------
// 5. DETERMINISTIC OFFLINE LEVEL-MATCHED SONG SIMPLIFIER (F16)
// ----------------------------------------------------------------------------

const COACH_SIMPLIFY_CHORD_RE = /^([A-G][#b]?)(maj13|maj11|maj9|maj7|maj|min\(maj7\)|min\(Maj7\)|minmaj7|minMaj7|min13|min11|min9|min7|min6|min|m\(maj7\)|m\(Maj7\)|mmaj7|mMaj7|madd9|add11|add9|m7b5|dim7|dim|aug|13sus4|9sus4|7sus4|sus4|sus2|m13|m11|m9|m7|m6|m|M9|M7|Δ9|Δ7|Δ|°7|°|ø7|ø|13|11|9|7(?:b9|#9|b5|#5|#11|alt)|7|6|5|\+|-7|-)?(?:\/([A-G][#b]?))?$/;

const COACH_SECTION_HEADER_RE = /^\[(Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro|Solo|Interlude|Instrumental|Refrain|Hook|Coda|Turnaround|Part|Section|Main|Loop|A Section|B Section)[^\]]*\]$/i;

function coachSimplifyChordSymbol(rawChord, targetLevel) {
  const m = String(rawChord || '').trim().match(COACH_SIMPLIFY_CHORD_RE);
  if (!m) return null;
  const root = m[1];
  const q = m[2] || '';
  const bass = m[3] || '';
  const slash = bass ? `/${bass}` : '';

  if (targetLevel === 1) {
    // Level 1: Beginner Triads — strip 7ths/9ths/11ths/13ths/sus/add/alt tensions & slash bass
    if (/^(?:dim7|dim|°7|°|m7b5|ø7|ø)$/.test(q)) return `${root}dim`;
    if (/^(?:min|m(?!aj)|-)/.test(q)) return `${root}m`;
    return root;
  }

  if (targetLevel === 2) {
    // Level 2: Smooth Bass & Basic 7ths — keep slash bass, m7, dom7; simplify upper extensions & maj7/sus/aug
    let nextQ = '';
    if (/^(?:dim7|dim|°7|°|m7b5|ø7|ø)$/.test(q)) nextQ = 'dim';
    else if (/^(?:m\(maj7\)|m\(Maj7\)|min\(maj7\)|min\(Maj7\)|mmaj7|mMaj7|minmaj7|minMaj7|m13|m11|m9|m7|min13|min11|min9|min7|-7)$/.test(q)) nextQ = 'm7';
    else if (/^(?:m6|madd9|min6|min|m|-)$/.test(q)) nextQ = 'm';
    else if (/^(?:13sus4|9sus4|7sus4|13|11|9|7(?:b9|#9|b5|#5|#11|alt)|7)$/.test(q)) nextQ = '7';
    else nextQ = '';
    return `${root}${nextQ}${slash}`;
  }

  // Level 3: Warm 7ths & Sus Colors — keep triads, slash, maj7, m7, 7, sus4, sus2, add9, dim, m7b5, 6, aug;
  // simplify denser 9/11/13/altered jazz extensions
  let nextQ = q;
  if (/^(?:maj13|maj11|maj9|M9|M7|Δ9|Δ7|Δ)$/.test(q)) nextQ = 'maj7';
  else if (/^(?:13sus4|9sus4|7sus4)$/.test(q)) nextQ = 'sus4';
  else if (/^(?:m\(maj7\)|m\(Maj7\)|min\(maj7\)|min\(Maj7\)|mmaj7|mMaj7|minmaj7|minMaj7|m13|m11|m9|min13|min11|min9|min7|-7)$/.test(q)) nextQ = 'm7';
  else if (/^(?:madd9|min|-)$/.test(q)) nextQ = 'm';
  else if (q === 'min6') nextQ = 'm6';
  else if (q === 'add11') nextQ = 'add9';
  else if (/^(?:13|11|9|7(?:b9|#9|b5|#5|#11|alt))$/.test(q)) nextQ = '7';
  else if (q === 'ø7' || q === 'ø') nextQ = 'm7b5';
  else if (q === '°7') nextQ = 'dim7';
  else if (q === '°') nextQ = 'dim';
  else if (q === '+') nextQ = 'aug';
  else if (q === 'maj') nextQ = '';
  return `${root}${nextQ}${slash}`;
}

function coachExtractSongChordPro(song) {
  if (typeof song === 'string') return song;
  if (!song || typeof song !== 'object') return '';
  if (typeof song.chordPro === 'string' && song.chordPro.trim()) return song.chordPro;
  if (typeof song.sheet === 'string' && song.sheet.trim()) return song.sheet;

  const lines = [];
  if (song.title) lines.push(`{title: ${song.title}}`);
  if (song.artist) lines.push(`{artist: ${song.artist}}`);
  if (song.bpm) lines.push(`{tempo: ${Math.round(song.bpm)}}`);
  if (song.beatsPerMeasure && song.beatsPerMeasure !== 4) {
    lines.push(`{time: ${song.beatsPerMeasure}/4}`);
  }
  const sections = Array.isArray(song.sections) && song.sections.length
    ? song.sections
    : (Array.isArray(song.bars) && song.bars.length ? [{ name: 'Main', bars: song.bars }] : []);

  for (const sec of sections) {
    const secBars = Array.isArray(sec.bars) ? sec.bars : [];
    if (!secBars.length) continue;
    if (sec.name) lines.push(`[${sec.name}]`);
    const hasLyrics = secBars.some(b => typeof b.lyric === 'string' && b.lyric.trim());
    if (hasLyrics) {
      lines.push(secBars.map(b => {
        const sym = b.symbol || b.baseSymbol || 'C';
        const beatTag = b.beats ? `:${b.beats}` : '';
        return `[${sym}${beatTag}]${b.lyric ? b.lyric : ''}`;
      }).join(' '));
    } else {
      for (let i = 0; i < secBars.length; i += 4) {
        const chunk = secBars.slice(i, i + 4).map(b => b.symbol || b.baseSymbol || 'C');
        lines.push(`| ${chunk.join(' | ')} |`);
      }
    }
  }
  return lines.join('\n');
}

function coachSplitChordBeats(token) {
  const m = String(token || '').match(/^(.+?)(:\d+(?:\.\d+)?)$/);
  if (m) return { chord: m[1], beatsSuffix: m[2] };
  return { chord: String(token || ''), beatsSuffix: '' };
}

export function simplifySongForLevel(song, level = 'original') {
  const originalChordPro = coachExtractSongChordPro(song);
  let targetLevel = 'original';
  if (
    level !== 'original' &&
    level !== null &&
    level !== undefined &&
    typeof level !== 'boolean' &&
    !(typeof level === 'string' && !level.trim())
  ) {
    const num = Number(level);
    if (Number.isFinite(num) && num >= 1 && num < 4) {
      targetLevel = Math.max(1, Math.min(3, Math.round(num)));
    }
  }

  const levelLabels = {
    original: 'Original',
    1: 'Level 1 — Beginner Triads',
    2: 'Level 2 — Smooth Bass & Basic 7ths',
    3: 'Level 3 — Warm 7ths & Sus Colors',
  };

  if (targetLevel === 'original') {
    return {
      level: 'original',
      label: levelLabels.original,
      chordPro: originalChordPro,
      changesCount: 0,
      summary: 'Original chord chart preserved.',
    };
  }

  let changesCount = 0;
  const outLines = originalChordPro.replace(/\r\n/g, '\n').split('\n').map(line => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    // Never touch ChordPro directives {title:...}, {key:...}, {tempo:...}, {time:...}, {c:...}
    if (/^\{[^}]+\}$/.test(trimmed)) return line;
    // Never touch section headers like [Verse], [Chorus 2], [A Section], Verse:
    if (COACH_SECTION_HEADER_RE.test(trimmed)) return line;
    if (/^(Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro|Solo|Interlude|Instrumental|Refrain|Hook|Coda)\s*\d*\s*:$/i.test(trimmed)) {
      return line;
    }

    // 1. Inline ChordPro tokens [Chord] or [Chord:beats] (preserving all lyrics outside [...]!)
    if (/\[[^\]]+\]/.test(line)) {
      return line.replace(/\[([^\]]+)\]/g, (full, inner) => {
        const innerTrim = inner.trim();
        const { chord, beatsSuffix } = coachSplitChordBeats(innerTrim);
        const simplified = coachSimplifyChordSymbol(chord, targetLevel);
        if (!simplified) return full;
        if (simplified !== chord) changesCount += 1;
        return `[${simplified}${beatsSuffix}]`;
      });
    }

    // 2. Bar-line chord notation: | Bbaug D7 | Eb Ebm/Gb | F7 | Bb |
    if (line.includes('|')) {
      const nonPipeTokens = line.replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean);
      const chordCandidates = nonPipeTokens.filter(t => t !== '.' && t !== '-' && t !== '/');
      const validCount = chordCandidates.filter(t => {
        const { chord } = coachSplitChordBeats(t);
        return coachSimplifyChordSymbol(chord, targetLevel) !== null;
      }).length;
      if (chordCandidates.length > 0 && validCount / chordCandidates.length >= 0.65) {
        return line.replace(/([^\s|]+)/g, (tok) => {
          if (tok === '.' || tok === '-' || tok === '/') return tok;
          const { chord, beatsSuffix } = coachSplitChordBeats(tok);
          const simplified = coachSimplifyChordSymbol(chord, targetLevel);
          if (!simplified) return tok;
          if (simplified !== chord) changesCount += 1;
          return `${simplified}${beatsSuffix}`;
        });
      }
      return line;
    }

    // 3. Plain chord-only lines (e.g. "Am7  D7  Gmaj7  Cmaj7"), guarded against English lyric lines
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    if (!tokens.length || tokens.every(t => /^[-=_*]+$/.test(t))) return line;
    const validToks = tokens.filter(t => coachSimplifyChordSymbol(coachSplitChordBeats(t).chord, targetLevel) !== null);
    const ratio = validToks.length / tokens.length;
    const allAmbiguous = validToks.every(t => t === 'A' || t === 'Am');
    const isChordLine = validToks.length >= 1
      && ratio >= 0.65
      && !(allAmbiguous && tokens.length > 1 && validToks.length < tokens.length)
      && !(tokens.length === 1 && (tokens[0] === 'A' || tokens[0] === 'Am'));

    if (isChordLine) {
      return line.replace(/(\S+)/g, (tok) => {
        const { chord, beatsSuffix } = coachSplitChordBeats(tok);
        const simplified = coachSimplifyChordSymbol(chord, targetLevel);
        if (!simplified) return tok;
        if (simplified !== chord) changesCount += 1;
        return `${simplified}${beatsSuffix}`;
      });
    }

    return line;
  });

  const chordPro = outLines.join('\n');
  const summary = changesCount > 0
    ? `${levelLabels[targetLevel]}: simplified ${changesCount} chord${changesCount === 1 ? '' : 's'} while preserving rhythm & lyrics.`
    : `${levelLabels[targetLevel]}: all chords already fit this level.`;

  return {
    level: targetLevel,
    label: levelLabels[targetLevel],
    chordPro,
    changesCount,
    summary,
  };
}

// ----------------------------------------------------------------------------
// 6. PURE TARGET-NOTE & CHORD MATCHING HELPER (Slash-Bass + Shell Voicings)
// ----------------------------------------------------------------------------

/**
 * Pure, zero-DOM matcher for guided lesson steps and interactive "Apply It" targets.
 * Supports:
 * - Exact pitch-class matching when `targetExactNotes` is provided
 * - Chord matching via `parseChordSymbol(targetChordSym)` with +1 extra-pc voicing tolerance
 * - Optional 3-note jazz shell voicings (`opts.allowShell === true` for '7', 'maj7', 'm7')
 * - Slash-bass verification when `opts.requireBassPc` is specified or `targetChordSym` includes '/'
 *
 * @param {Set<number>|number[]} activeNotes
 * @param {string|null} targetChordSym
 * @param {number[]|null} [targetExactNotes=null]
 * @param {{ requireBassPc?: number, allowShell?: boolean }} [opts={}]
 * @returns {{ matched: boolean, reason: string, missingBassPc?: number }}
 */
export function matchTargetNotes(activeNotes, targetChordSym, targetExactNotes = null, opts = {}) {
  const rawArr = activeNotes instanceof Set
    ? Array.from(activeNotes)
    : (Array.isArray(activeNotes) ? activeNotes : []);
  const activeArr = rawArr.filter(n => Number.isFinite(n)).map(n => Math.round(n));
  if (!activeArr.length) return { matched: false, reason: 'empty' };

  const normPc = n => ((n % 12) + 12) % 12;
  const activePcs = new Set(activeArr.map(normPc));
  const lowestPc = normPc(Math.min(...activeArr));
  const safeOpts = opts && typeof opts === 'object' ? opts : {};

  // 1. Exact pitch-class set match (e.g., 2-note discovery anchors or guide tones)
  if (Array.isArray(targetExactNotes) && targetExactNotes.length > 0) {
    const reqPcs = new Set(
      targetExactNotes.filter(n => Number.isFinite(n)).map(n => normPc(Math.round(n)))
    );
    if (!reqPcs.size) return { matched: false, reason: 'no_target' };
    const exactOk = reqPcs.size === activePcs.size && [...reqPcs].every(p => activePcs.has(p));
    if (!exactOk) return { matched: false, reason: 'notes_mismatch' };

    if (Number.isInteger(safeOpts.requireBassPc)) {
      const expectedBassPc = normPc(safeOpts.requireBassPc);
      if (lowestPc !== expectedBassPc) {
        return { matched: false, reason: 'bass_mismatch', missingBassPc: expectedBassPc };
      }
    }
    return { matched: true, reason: 'exact_match' };
  }

  // 2. Chord symbol match (with optional 3-note shell & slash-bass enforcement)
  if (targetChordSym && typeof targetChordSym === 'string') {
    const parsed = parseChordSymbol(targetChordSym);
    if (!parsed) return { matched: false, reason: 'invalid_chord' };

    const expectedBassPc = Number.isInteger(safeOpts.requireBassPc)
      ? normPc(safeOpts.requireBassPc)
      : (targetChordSym.includes('/') ? normPc(parsed.bass) : null);

    const reqPcs = new Set(parsed.pcs.map(normPc));
    const fullExtraCount = [...activePcs].filter(p => !reqPcs.has(p) && p !== expectedBassPc).length;
    const fullMatched = [...reqPcs].every(p => activePcs.has(p)) && fullExtraCount <= 1;

    let shellMatched = false;
    if (!fullMatched && safeOpts.allowShell === true && (parsed.q === '7' || parsed.q === 'maj7' || parsed.q === 'm7')) {
      const shellIv = getChordIntervals(parsed.q, 'shell');
      const shellPcs = new Set(shellIv.map(step => normPc(parsed.root + step)));
      const shellExtraCount = [...activePcs].filter(p => !shellPcs.has(p) && p !== expectedBassPc).length;
      shellMatched = [...shellPcs].every(p => activePcs.has(p)) && shellExtraCount <= 1;
    }

    if (!fullMatched && !shellMatched) {
      return { matched: false, reason: 'chord_mismatch' };
    }

    if (expectedBassPc !== null && lowestPc !== expectedBassPc) {
      return { matched: false, reason: 'bass_mismatch', missingBassPc: expectedBassPc };
    }

    return { matched: true, reason: shellMatched && !fullMatched ? 'shell_match' : 'chord_match' };
  }

  return { matched: false, reason: 'no_target' };
}

// ----------------------------------------------------------------------------
// 7. RECORDED TAKE NOTE-BY-NOTE & MELODY CONTOUR SERIALIZER FOR GEMINI Q&A
// ----------------------------------------------------------------------------

/**
 * Serialize a recorded MIDI take into exact chronological notes/chords, timing,
 * top-voice melody notes, and transposition-invariant semitone contour so Gemini
 * can recognize songs, predict next melody notes, and suggest matching chords.
 */
export function summarizeTakeForAiPrompt(take, rev = null) {
  const events = Array.isArray(take?.events) ? take.events : [];
  const noteOns = events
    .filter(e => e && e.type === 'noteOn' && Number.isFinite(e.midi) && Number.isFinite(e.t))
    .sort((a, b) => (a.t - b.t) || (a.midi - b.midi));
  const noteOffs = events
    .filter(e => e && e.type === 'noteOff' && Number.isFinite(e.midi) && Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t);

  if (!noteOns.length) {
    return {
      stepCount: 0,
      playingStyle: 'empty',
      pitchRange: '',
      noteTimelineText: '',
      melodyNotesText: '',
      melodyIntervalsText: '',
    };
  }

  const keyEst = rev?.telemetry?.keyEstimate || { root: 0, mode: 'maj' };
  const flat = useFlats(keyEst.root ?? 0, keyEst.mode || 'maj');

  // Pair each noteOn with its matching noteOff (or next onset fallback)
  const usedOff = new Set();
  const paired = noteOns.map((on, idx) => {
    let endMs = null;
    for (let j = 0; j < noteOffs.length; j++) {
      if (usedOff.has(j)) continue;
      if (noteOffs[j].midi === on.midi && noteOffs[j].t >= on.t) {
        usedOff.add(j);
        endMs = noteOffs[j].t;
        break;
      }
    }
    if (endMs === null) {
      const nextOn = noteOns[idx + 1];
      endMs = nextOn ? Math.max(on.t + 120, Math.min(on.t + 1200, nextOn.t)) : (on.t + 500);
    }
    const durSec = Math.max(0.08, Math.min(4.0, (endMs - on.t) / 1000));
    return { midi: Math.round(on.midi), tMs: Math.max(0, on.t), durSec };
  });

  // Group simultaneous attacks within 65ms into chronological steps
  const steps = [];
  for (const n of paired) {
    const last = steps[steps.length - 1];
    if (last && (n.tMs - last.tMs) <= 65 && !last.midis.includes(n.midi)) {
      last.midis.push(n.midi);
      last.durSec = Math.max(last.durSec, n.durSec);
    } else {
      steps.push({ tMs: n.tMs, durSec: n.durSec, midis: [n.midi] });
    }
  }
  steps.forEach(s => s.midis.sort((a, b) => a - b));

  const capped = steps.slice(0, 64);
  const singleSteps = capped.filter(s => s.midis.length === 1).length;
  const chordSteps = capped.filter(s => s.midis.length >= 3).length;
  const playingStyle = singleSteps >= capped.length * 0.72
    ? 'single-note melody'
    : (chordSteps >= capped.length * 0.6 ? 'chord progression' : 'melody + chords / two-hand');

  const allMidis = paired.map(n => n.midi);
  const minMidi = Math.min(...allMidis);
  const maxMidi = Math.max(...allMidis);
  const pitchRange = `${midiName(minMidi, flat)}–${midiName(maxMidi, flat)}`;

  const noteTimelineText = capped
    .map(s => {
      const tSec = (s.tMs / 1000).toFixed(2);
      const dur = s.durSec.toFixed(1);
      const label = s.midis.length === 1
        ? midiName(s.midis[0], flat)
        : `[${s.midis.map(m => midiName(m, flat)).join('+')}]`;
      return `${tSec}s: ${label} (${dur}s)`;
    })
    .join(' → ');

  const topMidis = capped.map(s => s.midis[s.midis.length - 1]);
  const melodyNotesText = topMidis.map(m => midiName(m, flat)).join(', ');
  const intervals = [];
  for (let i = 1; i < topMidis.length; i++) {
    const diff = topMidis[i] - topMidis[i - 1];
    intervals.push(diff > 0 ? `+${diff}` : `${diff}`);
  }

  return {
    stepCount: capped.length,
    playingStyle,
    pitchRange,
    noteTimelineText,
    melodyNotesText,
    melodyIntervalsText: intervals.join(', '),
  };
}

/**
 * Build the Gemini prompt for a recorded MIDI take — supports BOTH a specific
 * user question (spoken via 🎤 mic or typed: "What song is this?", "What's the
 * next note?", "What chords fit?") AND the default 1-click Coach review.
 */
export function buildTakeAiQuestionPrompt({ take = null, rev = null, question = '', hasVoiceAudio = false, coachingSong = null, kidMode = false } = {}) {
  const cleanQuestion = String(question || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);

  const summary = summarizeTakeForAiPrompt(take, rev);
  const spotSummary = (rev?.sections || [])
    .filter(s => s.kind !== 'good')
    .map(s => `- ${s.label}: ${s.caption}`)
    .join('\n') || '- No major stumbles detected';

  const songCtx = coachingSong
    ? `${coachingSong.title}${coachingSong.keyLabel ? ` (${coachingSong.keyLabel}, ~${coachingSong.bpm} BPM)` : ''}`
    : 'Not specified';
  const expectedLine = coachingSong?.bars?.length
    ? `\n- Expected Song Progression: ${coachingSong.bars.slice(0, 32).map(b => b.symbol).join(' | ')}`
    : '';
  const timelineLine = rev?.chordTimelineText || rev?.chordTrail || 'n/a (melody / single notes)';
  const keyLabel = rev?.telemetry?.keyEstimate?.label || 'Unknown';
  const bpm = rev?.bpm || 90;
  const noteCount = rev?.noteCount || take?.noteCount || summary.stepCount;

  const takeDataBlock = [
    'Recorded Piano Take Data:',
    `- Playing Style Detected: ${summary.playingStyle} (${noteCount} notes, range ${summary.pitchRange || 'n/a'})`,
    `- Exact Chronological Notes & Timing: ${summary.noteTimelineText || 'n/a'}`,
    `- Top Melody Line: ${summary.melodyNotesText || 'n/a'}`,
    `- Melodic Semitone Contour (transposition-invariant): ${summary.melodyIntervalsText || 'n/a'}`,
    `- Detected Key Estimate: ${keyLabel} (~${bpm} BPM)`,
    `- Detected Chords Timeline: ${timelineLine}`,
    `- Song Context: ${songCtx}${expectedLine}`,
    rev?.scores ? `- Scores: Groove ${rev.scores.groove}%, Smooth Hands ${rev.scores.smooth}%, Balance ${rev.scores.balance}%, Pedal ${rev.scores.pedal}%` : '',
  ].filter(Boolean).join('\n');

  if (cleanQuestion || hasVoiceAudio) {
    const role = kidMode
      ? 'You are a warm, playful piano teacher helping a 7-year-old inspect what they just recorded on the piano. Answer their exact question clearly in 3-4 short sentences.'
      : 'You are an expert pianist, musicologist, and warm piano coach. The user just recorded themselves playing on their digital piano and asked you a specific question about their recording.';
    const guidance = [
      'Answer their exact question directly and concisely (3-5 clear sentences, plain English, no fluff):',
      hasVoiceAudio ? '- Listen closely to the attached voice audio clip containing the user\'s spoken question, briefly echo what they asked in the first sentence, and answer it directly.' : '',
      '- If they ask what song it is or what it sounds like, match the Top Melody Line, Melodic Semitone Contour (even if transposed to another key!), rhythm, and chords to the most likely song(s) and mention the key.',
      '- If they ask for the next note(s) in the melody, give the exact playable next notes with octave numbers (e.g. E5, D#5, C5, A4) so the app turns them into tap-to-hear piano pills.',
      '- If they ask what chords go along with it, suggest concrete playable chord symbols and left-hand voicings (e.g. Am, F, C4–E4–G4, G7) lined up with their melody notes or timestamps (e.g. 0:02).',
      '- Format all note names with octaves (like E5), chord symbols (like Am7), voicings (like C4–E4–G4), and timestamps (like 0:03) cleanly so they become interactive clickable pills.',
      '- Whenever demonstrating how a melody, missing notes, continuation, or chord section sounds (or when asked to play it), include 1 or 2 inline playable section cards on their own line using this exact syntax:',
      '  [DEMO: Section Title | bpm=84 | notes=Bb4:1, A4:0.5, Bb4:1.5, F4:1, Eb4:1 | chords=Bb:2, Eb:2, F7:1]',
      '  Rules for [DEMO: ...]: use note:beats (e.g. Bb4:1, E5:0.5, R:0.5 for rest, or C4+E4+G4:2 for simultaneous notes) and optional chords=Symbol:beats (e.g. Bb:2, Gm7:2, F7:2). Keep each section concise (4-16 notes) and musically accurate so the user can tap Play Section right on screen!',
    ].filter(Boolean).join('\n');

    const qBlock = cleanQuestion
      ? `User's Question: "${cleanQuestion}"${hasVoiceAudio ? ' (also see attached voice audio clip)' : ''}`
      : "User's Question: [Spoken in the attached voice audio clip — listen carefully and answer their spoken question!]";

    return `${role}\n${guidance}\n\n${qBlock}\n\n${takeDataBlock}`;
  }

  const rolePrompt = kidMode
    ? 'You are a warm, playful piano teacher coaching a 7-year-old. Use High/Low instead of Left/Right, celebrate one specific win first, and give one fun 3-try mission in 3 short sentences.'
    : 'You are a warm, encouraging piano teacher using External Focus of Attention (focus on desired sound, resonance, and phrase shape, not finger anatomy). In 3-4 concise sentences: (1) celebrate one specific musical strength from this take, (2) give practical phrasing/rhythm/chord-accuracy advice referencing exact timestamps (e.g. 0:09), chord symbols, and concrete piano voicings (e.g. E3–G3–Bb3–C4), and (3) suggest one tasteful musical upgrade suited to this song.';

  return `${rolePrompt}\n\n${takeDataBlock}\n- Local Coach Win: ${rev?.win || ''}\n- Primary Focus: ${rev?.primaryFocus?.title || 'None'} — ${rev?.primaryFocus?.detail || ''}\n- Flagged Moments:\n${spotSummary}`;
}

/**
 * Build the Gemini Helium multimodal prompt for a REAL ACOUSTIC PIANO audio
 * recording captured via phone/tablet microphone (no MIDI piano required!).
 * Supports single attachment (acoustic piano audio) or dual attachments
 * (Audio Clip 1 = acoustic piano recording, Audio Clip 2 = spoken voice question).
 */
export function buildAcousticTakeAiPrompt({ durationSec = 0, question = '', hasVoiceAudio = false, coachingSong = null, kidMode = false } = {}) {
  const cleanQuestion = String(question || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);

  const safeDur = Number.isFinite(Number(durationSec)) && Number(durationSec) > 0
    ? Number(durationSec).toFixed(1)
    : 'a few';

  const songCtx = coachingSong
    ? `${coachingSong.title}${coachingSong.keyLabel ? ` (${coachingSong.keyLabel}, ~${coachingSong.bpm} BPM)` : ''}`
    : 'Not specified';
  const expectedLine = coachingSong?.bars?.length
    ? `\n- Expected Song Progression: ${coachingSong.bars.slice(0, 32).map(b => b.symbol).join(' | ')}`
    : '';

  const role = kidMode
    ? 'You are a warm, playful piano teacher listening to a 7-year-old play a real acoustic piano via microphone. Answer their question clearly in 3-4 short sentences.'
    : 'You are an expert pianist, musicologist, and warm piano coach listening directly to a real acoustic piano recorded through a device microphone (no MIDI cable).';

  const clipLayout = hasVoiceAudio
    ? [
        'Attached Audio Clips (in exact order):',
        `- Audio Clip 1 (~${safeDur}s): Real acoustic piano performance recorded by the user.`,
        '- Audio Clip 2: The user\'s spoken voice question about Audio Clip 1. Listen closely, briefly echo what they asked in the first sentence, and answer it directly.',
      ].join('\n')
    : `Attached Audio Clip (~${safeDur}s): Real acoustic piano performance recorded live via microphone.`;

  const guidance = [
    'Listen carefully to the actual pitches, melody contour, harmony, key center, timing, and any missed/hesitant notes in the acoustic piano recording, then answer concisely (3-5 clear sentences, plain English, no fluff):',
    '- If they ask what song it is or what key it is in, identify the most likely song(s), exact musical key, and the melody/chord pattern you heard.',
    '- If they ask for the next note(s) or missed notes, give exact playable note names with octave numbers (e.g. Bb4, A4, F4, Eb4) so the app turns them into tap-to-hear pills.',
    '- If they ask what chords go along with it, suggest concrete playable chord symbols and left-hand voicings (e.g. Bb, Eb, F7, C4–E4–G4) lined up with timestamps (e.g. 0:03).',
    '- Format all note names with octaves (like E5), chord symbols (like Am7), voicings (like C4–E4–G4), and timestamps (like 0:03) cleanly so they become interactive clickable pills.',
    '- Whenever demonstrating how a melody, missing notes, continuation, or chord section sounds (or when asked to play it), include 1 or 2 inline playable section cards on their own line using this exact syntax:',
    '  [DEMO: Section Title | bpm=84 | notes=Bb4:1, A4:0.5, Bb4:1.5, F4:1, Eb4:1 | chords=Bb:2, Eb:2, F7:1]',
    '  Rules for [DEMO: ...]: use note:beats (e.g. Bb4:1, E5:0.5, R:0.5 for rest, or C4+E4+G4:2 for simultaneous notes) and optional chords=Symbol:beats (e.g. Bb:2, Gm7:2, F7:2). Keep each section concise (4-16 notes) and musically accurate so the user can tap Play Section right on screen!',
  ].join('\n');

  const qBlock = cleanQuestion
    ? `User's Question: "${cleanQuestion}"${hasVoiceAudio ? ' (also see Audio Clip 2 for spoken details)' : ''}`
    : (hasVoiceAudio
      ? "User's Question: [Spoken in Audio Clip 2 — listen carefully and answer their spoken question about Audio Clip 1!]"
      : "User's Question: Identify the key, chords, and melody I played on my acoustic piano, celebrate one strength, and suggest one concrete next step or playable continuation.");

  return `${role}\n${guidance}\n\n${clipLayout}\n- Song Context: ${songCtx}${expectedLine}\n\n${qBlock}`;
}

const AI_DEMO_PC_MAP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function parseDemoNoteTokenToMidi(rawTok) {
  const s = String(rawTok || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  const m = s.match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  let pc = AI_DEMO_PC_MAP[m[1].toUpperCase()];
  if (m[2] === '#') pc += 1;
  else if (m[2] === 'b') pc -= 1;
  const oct = Number(m[3]);
  const midi = (oct + 1) * 12 + pc;
  if (!Number.isFinite(midi) || midi < 21 || midi > 108) return null;
  return midi;
}

/**
 * Parse inline `[DEMO: Title | bpm=84 | notes=Bb4:1, A4:0.5, ... | chords=Bb:2, Eb:2]`
 * blocks from a Gemini reply into ordered text + playable musical section cards.
 */
export function parseAiPlayableDemos(rawText) {
  const text = String(rawText || '');
  if (!text) return [];
  const segments = [];
  const regex = /\[DEMO:\s*([^\]]+)\]/gi;
  let lastIdx = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    const before = text.slice(lastIdx, match.index).trim();
    if (before) segments.push({ type: 'text', text: before });

    const body = match[1].trim();
    const parts = body.split('|').map(p => p.trim()).filter(Boolean);
    let title = 'Playable Section';
    let bpm = 86;
    let notesSpec = '';
    let chordsSpec = '';

    parts.forEach((part, idx) => {
      const bpmMatch = part.match(/^bpm\s*[:=]\s*(\d+(?:\.\d+)?)$/i);
      const notesMatch = part.match(/^(?:notes|melody)\s*[:=]\s*(.+)$/i);
      const chordsMatch = part.match(/^chords\s*[:=]\s*(.+)$/i);
      if (bpmMatch) {
        bpm = Math.max(45, Math.min(160, Math.round(Number(bpmMatch[1]) || 86)));
      } else if (notesMatch) {
        notesSpec = notesMatch[1].trim();
      } else if (chordsMatch) {
        chordsSpec = chordsMatch[1].trim();
      } else if (idx === 0) {
        title = part.replace(/^["']|["']$/g, '').replace(/[<>]/g, '').slice(0, 72) || 'Playable Section';
      }
    });

    const events = [];
    const noteLabels = [];
    const chordLabels = [];
    let melodyBeat = 0;
    let chordBeat = 0;

    if (notesSpec) {
      const tokens = notesSpec.split(/[,;]+|\s+(?=[A-Ga-gR])/).map(t => t.trim()).filter(Boolean);
      for (const tok of tokens) {
        if (events.length >= 64) break;
        const cleaned = tok.replace(/^\[|\]$/g, '');
        const [pitchPart, durPart] = cleaned.split(':');
        const dur = Math.max(0.25, Math.min(8, Number(durPart) || 1));
        const pTrim = String(pitchPart || '').trim();
        if (/^(r|rest)$/i.test(pTrim)) {
          melodyBeat += dur;
          continue;
        }
        const midis = pTrim
          .split(/[+\-–]/)
          .map(parseDemoNoteTokenToMidi)
          .filter(m => m !== null);
        if (midis.length) {
          events.push({
            beat: Number(melodyBeat.toFixed(4)),
            dur: Number(dur.toFixed(4)),
            midis: [...new Set(midis)].sort((a, b) => a - b),
            hand: 'rh',
            label: pTrim,
          });
          noteLabels.push(pTrim);
          melodyBeat += dur;
        }
      }
    }

    if (chordsSpec) {
      const cTokens = chordsSpec.split(/[,;]+/).map(t => t.trim()).filter(Boolean);
      for (const tok of cTokens) {
        if (chordLabels.length >= 24) break;
        const [symRaw, durPart] = tok.split(':');
        const dur = Math.max(0.5, Math.min(8, Number(durPart) || 2));
        const sym = String(symRaw || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b');
        const parsed = parseChordSymbol(sym);
        if (parsed) {
          const voiced = buildVoicing(parsed.root, parsed.q, 0, 48);
          const bassMidi = parsed.bass !== undefined && parsed.bass !== parsed.root
            ? (36 + ((parsed.bass + 12) % 12))
            : null;
          const midis = bassMidi !== null && !voiced.includes(bassMidi)
            ? [bassMidi, ...voiced].sort((a, b) => a - b)
            : voiced;
          events.push({
            beat: Number(chordBeat.toFixed(4)),
            dur: Number(dur.toFixed(4)),
            midis,
            hand: 'lh',
            label: sym,
          });
          chordLabels.push(sym);
          chordBeat += dur;
        }
      }
    }

    if (events.length > 0) {
      events.sort((a, b) => (a.beat - b.beat) || (a.hand === 'lh' ? -1 : 1));
      const totalBeats = Math.max(melodyBeat, chordBeat, 1);
      segments.push({
        type: 'demo',
        title,
        bpm,
        notesLabel: noteLabels.join(' → '),
        chordsLabel: chordLabels.join(' · '),
        events,
        totalBeats: Number(totalBeats.toFixed(4)),
      });
    } else {
      // Fall back to keeping raw text if the tag had no parseable notes/chords
      segments.push({ type: 'text', text: match[0] });
    }

    lastIdx = regex.lastIndex;
  }

  const after = text.slice(lastIdx).trim();
  if (after) segments.push({ type: 'text', text: after });
  return segments;
}


