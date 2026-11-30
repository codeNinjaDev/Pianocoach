// ============================================================================
// KeySense Musical Piano Arranger & Positive Human-Teacher Take Analyzer
// ============================================================================

import {
  pcName,
  midiName,
  useFlats,
  detectChord,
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
  // Keep bass rich and clear in Yamaha's sweet spot (E2 [40] to G3 [55])
  const candidates = [36 + pc, 48 + pc].filter(n => n >= 36 && n <= 55);
  if (!candidates.length) return 36 + (pc % 12);
  if (prevBass === null) {
    return candidates.find(n => n >= 40 && n <= 52) || candidates[0];
  }
  return candidates.reduce((best, n) =>
    Math.abs(n - prevBass) < Math.abs(best - prevBass) ? n : best
  , candidates[0]);
}

function placeRhChord(rawNotes) {
  // Keep RH voicing singing cleanly above the bass (G3 [55] to G5 [79])
  const sorted = [...(rawNotes || [60, 64, 67])].sort((a, b) => a - b);
  return sorted.map(n => {
    let m = n;
    while (m < 55) m += 12;
    while (m > 79) m -= 12;
    return m;
  }).sort((a, b) => a - b);
}

/**
 * Arrange a song lesson into an expressive two-hand piano performance with
 * voice-led RH chords, walking/arpeggiated LH bass, dynamic shaping, clean
 * CC 64 re-pedaling, and phrase-ending ritardando.
 */
export function arrangeSongForPiano(song, opts = {}) {
  const allBars = song?.bars || [];
  if (!allBars.length) {
    return { events: [], noteBlocks: [], barTimings: [], durationMs: 0, style: 'ballad', bpm: 90 };
  }

  const startBar = Math.max(0, opts.startBar || 0);
  const count = opts.barCount ? Math.min(opts.barCount, allBars.length - startBar) : (allBars.length - startBar);
  const bars = allBars.slice(startBar, startBar + count);
  const style = opts.style && opts.style !== 'auto' ? opts.style : chooseArrangementStyle(song);
  const speed = Math.max(0.5, Math.min(1.5, opts.speed || 1.0));
  const baseBpm = Math.max(52, Math.min(160, Math.round((song.bpm || 90) * speed)));
  const beatMs = 60000 / baseBpm;
  const beatsPerBar = style === 'arpeggio' && /hallelujah/i.test(song.title || '') ? 3 : 4;

  const events = [];
  const noteBlocks = [];
  const barTimings = [];

  const pushNote = (midi, startMs, durMs, vel) => {
    const t0 = Math.max(0, Math.round(startMs));
    const t1 = t0 + Math.max(90, Math.round(durMs));
    const v = Math.max(28, Math.min(118, Math.round(vel)));
    events.push({ t: t0, type: 'noteOn', midi, vel: v });
    events.push({ t: t1, type: 'noteOff', midi, vel: 0 });
    noteBlocks.push({ midi, startMs: t0, endMs: t1, vel: v });
  };

  const pushPedal = (tMs, val) => {
    events.push({ t: Math.max(0, Math.round(tMs)), type: 'cc', controller: 64, value: val });
  };

  let cursorMs = 0;
  let prevBass = null;

  bars.forEach((bar, localIdx) => {
    const isLast = localIdx === bars.length - 1;
    const isPenultimate = bars.length >= 3 && localIdx === bars.length - 2;
    // Gentle musical ritardando on the final 2 bars
    const localBeat = isLast ? beatMs * 1.18 : (isPenultimate ? beatMs * 1.07 : beatMs);
    const barDur = localBeat * beatsPerBar;
    const barStart = cursorMs;

    barTimings.push({ barIdx: startBar + localIdx, startMs: Math.round(barStart), endMs: Math.round(barStart + barDur) });
    events.push({ t: Math.round(barStart), type: 'bar', barIdx: startBar + localIdx });

    const bassPc = bar.bass !== undefined && bar.bass !== null ? bar.bass : (bar.root || 0);
    const bass = chooseBassMidi(bassPc, prevBass);
    prevBass = bass;
    const fifth = bass + 7 <= 60 ? bass + 7 : bass - 5;
    const rh = placeRhChord(bar.voicing?.notes);
    const topNote = rh[rh.length - 1];

    // Clean re-pedaling: brief lift right before chord lands, then press smoothly after attack
    if (localIdx > 0) pushPedal(barStart - 30, 0);
    pushPedal(barStart + 45, style === 'pop' ? 76 : 110);

    // Expressive chord-strum helper (top note sings slightly louder!)
    const playRhVoicing = (t, dur, baseVel, strumMs = 14) => {
      rh.forEach((m, i) => {
        const isTop = m === topNote;
        const v = baseVel + (isTop ? 12 : (i === 0 ? -4 : 0));
        pushNote(m, t + i * strumMs, dur, v);
      });
    };

    if (isLast) {
      // Warm resolved ending chord with lush roll & hold
      pushNote(bass, barStart, barDur * 0.92, 82);
      if (bass - 12 >= 28) pushNote(bass - 12, barStart + 8, barDur * 0.9, 68);
      playRhVoicing(barStart + 20, barDur * 0.9, 80, 28);
      pushPedal(barStart + barDur * 0.95, 0);
      cursorMs += barDur;
      return;
    }

    if (style === 'arpeggio') {
      // Flowing broken-chord accompaniment (LH root-5th-octave + RH ripple)
      const eighth = localBeat / 2;
      const steps = beatsPerBar * 2;
      const lhPattern = [bass, fifth, bass + 12 <= 62 ? bass + 12 : fifth, fifth];
      for (let s = 0; s < steps; s++) {
        const t = barStart + s * eighth;
        const accent = s === 0 ? 84 : (s % 2 === 0 ? 72 : 62);
        if (s < 3) {
          pushNote(lhPattern[s % lhPattern.length], t, eighth * 2.2, accent);
        } else if (s === 4 && beatsPerBar === 4) {
          pushNote(bass, t, eighth * 2.2, 70);
        }
        const rhNote = rh[s % rh.length];
        const isTop = rhNote === topNote;
        pushNote(rhNote, t + (s === 0 ? 10 : 0), eighth * 1.9, accent + (isTop ? 11 : 2));
      }
    } else if (style === 'pop') {
      // Punchy pop/rock piano comp: beat 1, "and" of 2, beat 3.5/4 + crisp bass
      pushNote(bass, barStart, localBeat * 1.4, 88);
      playRhVoicing(barStart + 8, localBeat * 0.85, 84, 10);

      pushNote(fifth, barStart + localBeat * 1.5, localBeat * 0.6, 72);
      playRhVoicing(barStart + localBeat * 1.5, localBeat * 0.75, 76, 8);

      pushNote(bass, barStart + localBeat * 2.5, localBeat * 0.9, 78);
      playRhVoicing(barStart + localBeat * 3.0, localBeat * 0.85, 80, 10);
    } else if (style === 'jazz') {
      // Warm swung comping with LH bass + 7th/3rd shell & gentle off-beat push
      const swing = localBeat * 0.64;
      pushNote(bass, barStart, localBeat * 1.75, 80);
      playRhVoicing(barStart + 10, localBeat * 1.15, 78, 18);

      // Gentle swung comp hit on "and" of 2
      playRhVoicing(barStart + localBeat + swing, localBeat * 0.95, 70, 14);
      // Walking approach bass on beat 3
      pushNote(fifth, barStart + localBeat * 2, localBeat * 1.6, 72);
      // Soft top-note shimmer on beat 4
      pushNote(topNote, barStart + localBeat * 3, localBeat * 0.85, 74);
    } else {
      // 'ballad': Classic Billy Joel / Beatles piano ballad pulse
      pushNote(bass, barStart, localBeat * 1.85, 84);
      if (bass + 12 <= 58) pushNote(bass + 12, barStart + 14, localBeat * 1.7, 68);
      playRhVoicing(barStart + 10, localBeat * 0.92, 82, 16);

      // Beat 2: gentle RH chord pulse
      playRhVoicing(barStart + localBeat, localBeat * 0.88, 66, 12);

      // Beat 3: warm LH 5th + RH pulse
      pushNote(fifth, barStart + localBeat * 2, localBeat * 1.7, 74);
      playRhVoicing(barStart + localBeat * 2 + 8, localBeat * 0.92, 74, 14);

      // Beat 4: delicate RH lift leading into next bar
      if (beatsPerBar >= 4) {
        playRhVoicing(barStart + localBeat * 3, localBeat * 0.82, 64, 12);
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

/**
 * Analyze a recorded MIDI take using real piano-teacher pedagogy:
 * - Never floods the student: returns 1 specific Win + 1 primary Focus + secondary details
 * - Links timing hesitations to big hand jumps (cause over symptom)
 * - Exempts gentle phrase-ending ritardando
 * - Produces Waterfall Replay markers & 2-bar Practice Spot jump ranges
 */
export function analyzeMidiTake(take, opts = {}) {
  const kidMode = !!opts.kidMode;
  const prevAnalysis = opts.prevAnalysis || null;
  const targetBpm = opts.targetBpm || null;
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
    };
  }

  // 1. Group simultaneous note-ons into musical clusters (chords / beats) within 80ms
  const clusters = [];
  for (const ev of noteOns) {
    const last = clusters[clusters.length - 1];
    if (last && ev.t - last.startMs <= 80 && !last.notes.some(n => n.midi === ev.midi)) {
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

  // Detect chords & split high/low hands per cluster
  clusters.forEach(c => {
    const midis = c.notes.map(n => n.midi).sort((a, b) => a - b);
    c.midis = midis;
    c.spreadMs = c.endOnsetMs - c.startMs;
    c.avgVel = c.notes.reduce((s, n) => s + (n.vel || 88), 0) / c.notes.length;
    c.lowNotes = c.notes.filter(n => n.midi < 60);
    c.highNotes = c.notes.filter(n => n.midi >= 60);
    c.rhMidis = c.highNotes.length >= 2 ? c.highNotes.map(n => n.midi).sort((a, b) => a - b) : midis;
    c.chord = midis.length >= 2 ? detectChord(midis, false) : null;
    if (c.chord && (c.chord.isSingle || c.chord.unknown)) c.chord = null;
    c.label = c.chord ? c.chord.symbol : midiName(midis[midis.length - 1]);
  });

  // 2. Estimate natural pulse (BPM) & beat-grid deviations (exempting final-note ritardando!)
  const iois = [];
  for (let i = 1; i < clusters.length; i++) {
    const gap = clusters[i].startMs - clusters[i - 1].startMs;
    if (gap >= 160 && gap <= 2400) iois.push(gap);
  }
  const medIoi = iois.length ? median(iois) : 650;
  let estBpm = targetBpm || Math.round(60000 / medIoi);
  while (estBpm < 56) estBpm *= 2;
  while (estBpm > 156) estBpm = Math.round(estBpm / 2);
  const gridUnitMs = targetBpm ? (60000 / targetBpm) : medIoi;

  const rhythmIssues = [];
  const devPcts = [];
  for (let i = 1; i < clusters.length; i++) {
    const gap = clusters[i].startMs - clusters[i - 1].startMs;
    const isFinalCluster = i === clusters.length - 1 && clusters.length >= 4;
    const expectedMult = Math.max(1, Math.round(gap / gridUnitMs));
    const expectedMs = expectedMult * gridUnitMs;
    const deltaMs = Math.round(gap - expectedMs);
    const ratio = Math.abs(deltaMs) / Math.max(200, expectedMs);

    // Exempt gentle phrase-ending slow-down (musical ritardando!)
    const isMusicalRit = isFinalCluster && deltaMs > 0 && ratio < 0.35;
    if (!isMusicalRit) {
      devPcts.push(Math.min(1, ratio));
      if (Math.abs(deltaMs) >= 55 && ratio >= 0.11) {
        rhythmIssues.push({
          clusterIdx: i,
          tMs: clusters[i].startMs,
          deltaMs,
          rushed: deltaMs < 0,
          label: clusters[i].label,
        });
      }
    }
    clusters[i].timingDeltaMs = isMusicalRit ? 0 : deltaMs;
  }

  const avgDev = devPcts.length ? devPcts.reduce((a, b) => a + b, 0) / devPcts.length : 0;
  const grooveScore = Math.max(45, Math.min(99, Math.round(100 - avgDev * 170)));

  // 3. Voice-Leading & Smoother Inversion Analysis
  const voicingIssues = [];
  let chordChanges = 0;
  let smoothChanges = 0;
  const chordClusters = clusters.filter(c => c.chord && c.rhMidis.length >= 3);

  for (let i = 1; i < chordClusters.length; i++) {
    const prev = chordClusters[i - 1];
    const curr = chordClusters[i];
    if (prev.chord.baseSymbol === curr.chord.baseSymbol) continue;
    chordChanges++;

    const leap = handLeapCost(prev.rhMidis, curr.rhMidis);
    const vl = bestVoiceLeading(curr.chord.root, curr.chord.q, prev.rhMidis, useFlats(curr.chord.root, 'maj'));
    const altLeap = handLeapCost(prev.rhMidis, vl.notes);
    const saved = Math.round(leap - altLeap);

    if (leap >= 4.5 && saved >= 2) {
      const keepNames = vl.common.map(m => midiName(m)).join(', ');
      const altNames = vl.notes.map(m => midiName(m)).join('–');
      const linkedHesitation = (curr.timingDeltaMs || 0) >= 50;
      voicingIssues.push({
        clusterIdx: curr.index,
        prevClusterIdx: prev.index,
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
    ? Math.max(50, Math.min(99, Math.round(62 + (smoothChanges / chordChanges) * 37)))
    : 94;

  // 4. Sustain Pedal (CC 64) Harmonic Overlap Analysis
  const cc64 = events.filter(e => e.type === 'cc' && e.controller === 64).sort((a, b) => a.t - b.t);
  const pedalIssues = [];
  if (cc64.length > 0 && chordClusters.length >= 2) {
    const pedalAt = (t) => {
      let val = 0;
      for (const e of cc64) {
        if (e.t <= t) val = e.value;
        else break;
      }
      return val;
    };
    const dippedBetween = (t0, t1) => cc64.some(e => e.t >= t0 && e.t <= t1 && e.value < 35);

    for (let i = 1; i < chordClusters.length; i++) {
      const prev = chordClusters[i - 1];
      const curr = chordClusters[i];
      if (prev.chord.root === curr.chord.root) continue;
      const beforeDown = pedalAt(curr.startMs - 40) >= 55;
      const afterDown = pedalAt(curr.startMs + 220) >= 55;
      const cleanLift = dippedBetween(curr.startMs - 140, curr.startMs + 260);
      if (beforeDown && afterDown && !cleanLift) {
        pedalIssues.push({
          clusterIdx: curr.index,
          tMs: curr.startMs,
          fromSym: prev.chord.symbol,
          toSym: curr.chord.symbol,
        });
      }
    }
  }
  const pedalScore = pedalIssues.length === 0 ? 96 : Math.max(58, 94 - pedalIssues.length * 14);

  // 5. Touch & Hand Balance (High / RH melody vs Low / LH bass)
  const lowVels = noteOns.filter(n => n.midi < 60).map(n => n.vel || 85);
  const highVels = noteOns.filter(n => n.midi >= 60).map(n => n.vel || 85);
  let balanceScore = 92;
  let balanceTip = null;
  if (lowVels.length >= 2 && highVels.length >= 2) {
    const avgLow = lowVels.reduce((a, b) => a + b, 0) / lowVels.length;
    const avgHigh = highVels.reduce((a, b) => a + b, 0) / highVels.length;
    if (avgLow > avgHigh + 12) {
      balanceScore = 76;
      balanceTip = kidMode
        ? 'Your low notes were super strong! Try letting the high melody notes sing a tiny bit louder while the low notes whisper.'
        : 'Your left-hand bass had great energy — try letting the left hand play ~15% softer so the top melody sings cleanly above it.';
    } else {
      balanceScore = 95;
    }
  }

  // 6. Pick 1 Specific, Earned Win (Always First!)
  const chordTrail = chordClusters.slice(0, 5).map(c => c.chord.symbol).join(' → ');
  let win = '';
  if (grooveScore >= 85 && chordTrail) {
    win = kidMode
      ? `Awesome steady beat (~${estBpm} BPM) on ${chordTrail}! Your fingers marched right in time.`
      : `Locked-in pulse (~${estBpm} BPM, ${grooveScore}% steady) on ${chordTrail} — grounded, confident flow.`;
  } else if (smoothScore >= 88 && chordChanges >= 2) {
    win = kidMode
      ? `Super smooth finger gliding between ${chordTrail} — barely any big jumps!`
      : `Really smooth voice leading across ${chordTrail} — your hands stayed relaxed and close to the keys.`;
  } else if (balanceScore >= 92 && highVels.length >= 2 && lowVels.length >= 2) {
    win = kidMode
      ? `Lovely balance! Your high melody notes sang right over the low notes.`
      : `Nice musical touch balance — your top melody voices came through clearly over the bass.`;
  } else if (pedalScore >= 94 && cc64.length >= 2) {
    win = kidMode
      ? `Super clean sustain pedal lifts — every chord sounded crystal clear!`
      : `Clean, thoughtful sustain pedaling — your chord changes stayed crisp without harmonic blur.`;
  } else {
    win = kidMode
      ? `Awesome take (${noteOns.length} notes played)! You kept the music moving all the way through.`
      : `Great full pass (${noteOns.length} notes at ~${estBpm} BPM) — you kept the musical flow going without stopping.`;
  }

  // 7. Build Candidate Tips & Pick 1 Highest-Leverage Primary Focus
  const candidates = [];

  if (voicingIssues.length > 0) {
    const v = voicingIssues[0];
    const loopStart = Math.max(0, clusters[v.prevClusterIdx].startMs - 150);
    const loopEnd = Math.min(take.durationMs || (v.tMs + 1200), v.tMs + 1100);
    const causePrefix = v.linkedHesitation
      ? (kidMode
        ? `Your hand paused a tiny bit before ${v.toSym} because it had to leap! `
        : `You hesitated slightly entering ${v.toSym} because your hand jumped ${v.leapSemitones} keys — fixing the shape fixes the timing too! `)
      : '';
    const glueText = v.keepNames
      ? (kidMode
        ? `Glue one finger onto ${v.keepNames} like superglue and play ${v.altNames}.`
        : `Keep ${v.keepNames} anchored and shift to ${v.altNames} (saves ${v.savedSemitones} keys of motion).`)
      : `Try the closer voicing ${v.altNames} right under your fingers.`;

    candidates.push({
      priority: v.linkedHesitation ? 100 : 88,
      type: 'voicing',
      title: kidMode ? `Superglue Mission: ${v.fromSym} → ${v.toSym}` : `Smoother Inversion: ${v.fromSym} → ${v.toSym}`,
      detail: `${causePrefix}${glueText}`,
      tMs: v.tMs,
      clusterIdx: v.clusterIdx,
      yoursNotes: v.yoursNotes,
      smoothNotes: v.smoothNotes,
      loopStartMs: loopStart,
      loopEndMs: loopEnd,
    });
  }

  // Only surface pure rhythm issue if it wasn't already explained by a linked hand jump
  const unlinkedRhythm = rhythmIssues.find(r => !voicingIssues.some(v => v.clusterIdx === r.clusterIdx && v.linkedHesitation));
  if (unlinkedRhythm) {
    const prevIdx = Math.max(0, unlinkedRhythm.clusterIdx - 1);
    const loopStart = Math.max(0, clusters[prevIdx].startMs - 150);
    const loopEnd = Math.min(take.durationMs || (unlinkedRhythm.tMs + 1000), unlinkedRhythm.tMs + 950);
    const dirWord = unlinkedRhythm.rushed ? 'a hair early' : 'a touch late';
    const advice = unlinkedRhythm.rushed
      ? (kidMode ? 'Take one tiny breath before landing on it — try 3 calm passes!' : 'Take a relaxed breath before landing on it, or try 2 slow passes at 75% speed.')
      : (kidMode ? 'Peek ahead to the next key one beat early — try 3 smooth passes!' : 'Look ahead to the next shape half a beat early, or loop this spot at 75% speed.');
    candidates.push({
      priority: Math.abs(unlinkedRhythm.deltaMs) >= 90 ? 94 : 82,
      type: 'rhythm',
      title: kidMode ? `Steady Beat Spot: ${unlinkedRhythm.label}` : `Timing Pocket: ${unlinkedRhythm.label} (${unlinkedRhythm.deltaMs > 0 ? '+' : ''}${unlinkedRhythm.deltaMs}ms)`,
      detail: `Beat ${unlinkedRhythm.clusterIdx + 1} (${unlinkedRhythm.label}) landed ${dirWord}. ${advice}`,
      tMs: unlinkedRhythm.tMs,
      clusterIdx: unlinkedRhythm.clusterIdx,
      loopStartMs: loopStart,
      loopEndMs: loopEnd,
    });
  }

  if (pedalIssues.length > 0) {
    const p = pedalIssues[0];
    const prevIdx = Math.max(0, p.clusterIdx - 1);
    candidates.push({
      priority: 76,
      type: 'pedal',
      title: `Clean Pedal Lift: ${p.fromSym} → ${p.toSym}`,
      detail: kidMode
        ? `Your pedal held ${p.fromSym} and ${p.toSym} together like paint mixing! Try a quick foot bounce right when ${p.toSym} lands.`
        : `The sustain pedal stayed down from ${p.fromSym} into ${p.toSym}. Try a quick up-down re-pedal right as ${p.toSym} lands so both chords ring crystal clear.`,
      tMs: p.tMs,
      clusterIdx: p.clusterIdx,
      loopStartMs: Math.max(0, clusters[prevIdx].startMs - 150),
      loopEndMs: Math.min(take.durationMs || (p.tMs + 1000), p.tMs + 950),
    });
  }

  if (balanceTip) {
    candidates.push({
      priority: 65,
      type: 'balance',
      title: kidMode ? 'Make the High Melody Sing!' : 'Touch Balance (LH vs. RH)',
      detail: balanceTip,
      tMs: 0,
      clusterIdx: 0,
      loopStartMs: 0,
      loopEndMs: take.durationMs || 2000,
    });
  }

  candidates.sort((a, b) => b.priority - a.priority);
  const primaryFocus = candidates[0] || {
    type: 'celebrate',
    title: kidMode ? 'Ready for a Fun Challenge!' : 'Solid Pass — Ready to Level Up',
    detail: kidMode
      ? 'Super clean take! Try playing it once softly like a whisper, or slightly faster.'
      : 'Everything sat cleanly in pocket with smooth hands. Next pass, experiment with shaping dynamics (crescendo into bar 3, soft landing at the end).',
    tMs: 0,
    clusterIdx: 0,
    loopStartMs: 0,
    loopEndMs: take.durationMs || 2000,
  };
  const secondaryTips = candidates.slice(1, 4);

  // 8. Build Waterfall Replay Markers & Clickable Section Chips (max 8 clean landmarks)
  const sections = [];
  const waterfallMarkers = [];
  const step = Math.max(1, Math.ceil(clusters.length / 8));

  for (let i = 0; i < clusters.length; i += step) {
    const c = clusters[i];
    const nextT = clusters[Math.min(clusters.length - 1, i + step)]?.startMs || (take.durationMs || c.startMs + 800);
    const vHit = voicingIssues.find(v => v.clusterIdx >= i && v.clusterIdx < i + step);
    const rHit = rhythmIssues.find(r => r.clusterIdx >= i && r.clusterIdx < i + step);
    const pHit = pedalIssues.find(p => p.clusterIdx >= i && p.clusterIdx < i + step);

    let kind = 'good';
    let badge = '✓';
    let caption = `${c.label} — Steady & clean`;
    let ghostNotes = null;

    if (vHit) {
      kind = 'voicing';
      badge = '💡';
      caption = `${vHit.fromSym} → ${vHit.toSym}: Try smoother ${vHit.altNames}`;
      ghostNotes = vHit.ghostNotes;
    } else if (rHit) {
      kind = 'rhythm';
      badge = '⏱';
      caption = `${rHit.label}: ${rHit.rushed ? 'Slightly early' : 'Slightly late'} (${rHit.deltaMs > 0 ? '+' : ''}${rHit.deltaMs}ms)`;
    } else if (pHit) {
      kind = 'pedal';
      badge = '🫧';
      caption = `${pHit.fromSym} → ${pHit.toSym}: Quick pedal lift here`;
    }

    const secStart = Math.max(0, (i > 0 ? clusters[i - 1].startMs : c.startMs) - 120);
    const secEnd = Math.min(take.durationMs || (nextT + 400), nextT + 500);
    sections.push({
      id: sections.length + 1,
      label: c.label,
      kind,
      badge,
      caption,
      startMs: secStart,
      endMs: Math.max(secStart + 500, secEnd),
    });

    waterfallMarkers.push({
      tMs: (vHit?.tMs ?? rHit?.tMs ?? pHit?.tMs ?? c.startMs),
      endMs: Math.max((vHit?.tMs ?? rHit?.tMs ?? pHit?.tMs ?? c.startMs) + 650, nextT),
      kind,
      badge: `${badge} ${c.label}`,
      caption,
      ghostNotes,
    });
  }

  // 9. Take-to-Take Progress Delta
  let deltaVsPrev = null;
  if (prevAnalysis && prevAnalysis.ready && prevAnalysis.scores) {
    const gDiff = grooveScore - prevAnalysis.scores.groove;
    const sDiff = smoothScore - prevAnalysis.scores.smooth;
    if (gDiff >= 4) deltaVsPrev = `Groove +${gDiff}% steadier than your last take!`;
    else if (sDiff >= 4) deltaVsPrev = `Hand smoothness +${sDiff}% closer than your last take!`;
    else if (grooveScore >= 85 && smoothScore >= 85) deltaVsPrev = 'Consistently solid across back-to-back takes!';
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
    chordTrail: chordTrail || clusters.slice(0, 5).map(c => c.label).join(' → '),
  };
}
