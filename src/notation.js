// ============================================================================
// KeySense Zero-Dependency Grand Staff Sheet Music Engraving Engine
// Pure SVG generator + live Wait/Flow/Song cursor sync + Theory Connections
// ============================================================================

import { detectChord, getRomanNumeral, getChordJob, useFlats } from './theory.js';

const NOTATION_SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const NOTATION_FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
const NOTATION_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

// Diatonic pitch class spelling tables (0..11) -> [letterIdx, accidental (-1, 0, +1)]
const NOTATION_PC_SHARP = [
  [0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0],
  [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0],
];
const NOTATION_PC_FLAT = [
  [0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0],
  [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0],
];

// Key signature lookup: normalized key label -> { sharps, flats }
const NOTATION_KEY_SIG_MAP = {
  'C MAJOR': { sharps: 0, flats: 0 },
  'A MINOR': { sharps: 0, flats: 0 },
  'G MAJOR': { sharps: 1, flats: 0 },
  'E MINOR': { sharps: 1, flats: 0 },
  'D MAJOR': { sharps: 2, flats: 0 },
  'B MINOR': { sharps: 2, flats: 0 },
  'A MAJOR': { sharps: 3, flats: 0 },
  'F# MINOR': { sharps: 3, flats: 0 },
  'E MAJOR': { sharps: 4, flats: 0 },
  'C# MINOR': { sharps: 4, flats: 0 },
  'B MAJOR': { sharps: 5, flats: 0 },
  'G# MINOR': { sharps: 5, flats: 0 },
  'F# MAJOR': { sharps: 6, flats: 0 },
  'F MAJOR': { sharps: 0, flats: 1 },
  'D MINOR': { sharps: 0, flats: 1 },
  'BB MAJOR': { sharps: 0, flats: 2 },
  'G MINOR': { sharps: 0, flats: 2 },
  'EB MAJOR': { sharps: 0, flats: 3 },
  'C MINOR': { sharps: 0, flats: 3 },
  'AB MAJOR': { sharps: 0, flats: 4 },
  'F MINOR': { sharps: 0, flats: 4 },
  'DB MAJOR': { sharps: 0, flats: 5 },
  'BB MINOR': { sharps: 0, flats: 5 },
  'GB MAJOR': { sharps: 0, flats: 6 },
  'EB MINOR': { sharps: 0, flats: 6 },
  'D# MINOR': { sharps: 6, flats: 0 },
};

// Standard key signature diatonic positions (C4 = 28)
const NOTATION_TREBLE_SHARP_STEPS = [38, 35, 39, 36, 33, 37, 34]; // F5,C5,G5,D5,A4,E5,B4
const NOTATION_BASS_SHARP_STEPS = [24, 21, 25, 22, 19, 23, 20];   // F3,C3,G3,D3,A2,E3,B2
const NOTATION_TREBLE_FLAT_STEPS = [34, 37, 33, 36, 32, 35, 31];  // B4,E5,A4,D5,G4,C5,F4
const NOTATION_BASS_FLAT_STEPS = [20, 23, 19, 22, 18, 21, 17];    // B2,E3,A2,D3,G2,C3,F2

function notationEscapeXml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function notationNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function parseKeySignature(keyInput) {
  let raw = '';
  if (typeof keyInput === 'string') {
    raw = keyInput;
  } else if (keyInput && typeof keyInput === 'object') {
    raw = keyInput.label || '';
  }
  const cleaned = raw
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  let sig = NOTATION_KEY_SIG_MAP[cleaned] || null;
  if (!sig && cleaned) {
    // Try extracting root + major/minor from strings like "G Major (1 sharp)" or "C"
    const m = cleaned.match(/^([A-G][#B]?)(?:\s*(MAJOR|MINOR|MAJ|MIN|M))?/);
    if (m) {
      const root = m[1];
      const isMinor = m[2] === 'MINOR' || m[2] === 'MIN' || m[2] === 'M';
      const lookup = `${root} ${isMinor ? 'MINOR' : 'MAJOR'}`;
      sig = NOTATION_KEY_SIG_MAP[lookup] || { sharps: 0, flats: 0 };
    }
  }
  if (!sig) sig = { sharps: 0, flats: 0 };

  const accByLetter = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  for (let i = 0; i < sig.sharps; i++) {
    accByLetter[NOTATION_SHARP_ORDER[i]] = 1;
  }
  for (let i = 0; i < sig.flats; i++) {
    accByLetter[NOTATION_FLAT_ORDER[i]] = -1;
  }

  return {
    label: raw || 'C Major',
    sharps: sig.sharps,
    flats: sig.flats,
    preferFlats: sig.flats > 0,
    accByLetter,
  };
}

export function midiToStaffNote(midi, keySigInput = null) {
  const m = Math.max(21, Math.min(108, Math.round(notationNum(midi, 60))));
  const keySig = (keySigInput && keySigInput.accByLetter) ? keySigInput : parseKeySignature(keySigInput);
  const pc = ((m % 12) + 12) % 12;
  const octave = Math.floor(m / 12) - 1;

  // Choose sharp vs flat spelling aligned with the key signature
  // Special musical polish: in C Major / A Minor, Bb is common (pc 10), F#/C#/G# for others
  let pair;
  if (keySig.preferFlats) {
    pair = NOTATION_PC_FLAT[pc];
  } else if (keySig.sharps === 0 && pc === 10) {
    pair = [6, -1]; // Bb
  } else {
    pair = NOTATION_PC_SHARP[pc];
  }

  const [letterIdx, accidental] = pair;
  const letter = NOTATION_LETTERS[letterIdx];
  const diatonicStep = octave * 7 + letterIdx; // C4 = 28, E4 = 30, F5 = 38, G2 = 18, A3 = 26
  const accStr = accidental === 1 ? '♯' : (accidental === -1 ? '♭' : '');

  return {
    midi: m,
    letter,
    letterIdx,
    octave,
    diatonicStep,
    accidental,
    label: `${letter}${accStr}`,
    fullLabel: `${letter}${accStr}${octave}`,
  };
}

export function classifyNoteDuration(durBeats) {
  const d = Math.max(0.125, notationNum(durBeats, 1));
  if (d >= 3.5) return { kind: 'whole', hollow: true, stem: false, dots: 0, flags: 0 };
  if (d >= 2.75) return { kind: 'dotted-half', hollow: true, stem: true, dots: 1, flags: 0 };
  if (d >= 1.75) return { kind: 'half', hollow: true, stem: true, dots: 0, flags: 0 };
  if (d >= 1.35) return { kind: 'dotted-quarter', hollow: false, stem: true, dots: 1, flags: 0 };
  if (d >= 0.75) return { kind: 'quarter', hollow: false, stem: true, dots: 0, flags: 0 };
  if (d >= 0.30) return { kind: 'eighth', hollow: false, stem: true, dots: 0, flags: 1 };
  return { kind: 'sixteenth', hollow: false, stem: true, dots: 0, flags: 2 };
}

/**
 * Convert a Song Builder song + arrangeSongForPiano() output into a Grand Staff
 * score object with quantized RH/LH notes and bar-aligned chord/lyric markers.
 */
export function buildSheetScoreFromSong(song, arrangement = null) {
  const allBars = Array.isArray(song?.bars) ? song.bars : [];
  const beatsPerMeasure = Math.max(2, Math.min(6, Math.round(notationNum(song?.beatsPerMeasure, 4))));
  const keyLabel = typeof song?.key === 'string' ? song.key : (song?.key?.label || 'C Major');
  const bpm = Math.max(40, Math.min(200, Math.round(notationNum(arrangement?.bpm || song?.bpm, 90))));

  // Build chord markers mapped to musical measure + beat positions
  const chordMarkers = [];
  let beatCursor = 0;
  allBars.forEach((bar, songBarIdx) => {
    const chBeats = Math.max(0.5, notationNum(bar.beats, beatsPerMeasure));
    const barNum = Math.floor(beatCursor / beatsPerMeasure) + 1;
    const offsetInBar = Number((beatCursor - (barNum - 1) * beatsPerMeasure).toFixed(3));
    chordMarkers.push({
      songBarIdx,
      bar: barNum,
      beat: Number(beatCursor.toFixed(3)),
      offsetInBar,
      beats: chBeats,
      symbol: bar.symbol || '',
      roman: bar.roman || '',
      role: bar.job?.job || '',
      lyric: bar.lyric || '',
      section: bar.section || '',
    });
    beatCursor += chBeats;
  });

  const totalBeatsFromBars = Math.max(beatsPerMeasure, beatCursor);
  const notes = [];
  const arrBlocks = Array.isArray(arrangement?.noteBlocks) ? arrangement.noteBlocks : [];

  if (arrBlocks.length) {
    const msPerBeat = 60000 / bpm;
    const seenKeys = new Set();
    for (const blk of arrBlocks) {
      const midi = Math.max(21, Math.min(108, Math.round(notationNum(blk.midi, 60))));
      // Quantize start beat to nearest 0.25 beat so 2-6ms human roll spreads align into crisp chords
      const rawBeat = Math.max(0, notationNum(blk.startMs, 0) / msPerBeat);
      const qBeat = Math.round(rawBeat * 4) / 4;
      const rawDur = Math.max(0.25, notationNum(blk.durMs, 400) / msPerBeat);
      // Quantize durations cleanly to musical grid (0.5, 1, 1.5, 2, 3, 4)
      let qDur = 0.5;
      if (rawDur >= 3.4) qDur = 4;
      else if (rawDur >= 2.6) qDur = 3;
      else if (rawDur >= 1.65) qDur = 2;
      else if (rawDur >= 1.25) qDur = 1.5;
      else if (rawDur >= 0.72) qDur = 1;
      else if (rawDur >= 0.34) qDur = 0.5;
      else qDur = 0.25;

      const hand = blk.hand === 'lh' || blk.hand === 'rh'
        ? blk.hand
        : (midi < 60 ? 'lh' : 'rh');
      const barNum = Math.floor(qBeat / beatsPerMeasure) + 1;
      const dedupeKey = `${hand}:${qBeat}:${midi}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      notes.push({
        midi,
        beat: qBeat,
        dur: qDur,
        vel: Math.round(notationNum(blk.vel, 80)),
        hand,
        bar: barNum,
      });
    }
  } else {
    // Fallback directly from song.bars voicings when no arrangement was passed
    chordMarkers.forEach((cm) => {
      const barObj = allBars[cm.songBarIdx];
      const voicingNotes = Array.isArray(barObj?.voicing?.notes) ? barObj.voicing.notes : [];
      const bassNote = barObj?.voicing?.bass;
      if (Number.isFinite(bassNote)) {
        notes.push({
          midi: Math.round(bassNote),
          beat: cm.beat,
          dur: Math.min(beatsPerMeasure, cm.beats),
          vel: 68,
          hand: 'lh',
          bar: cm.bar,
        });
      }
      voicingNotes.forEach((m) => {
        notes.push({
          midi: Math.round(m),
          beat: cm.beat,
          dur: Math.min(beatsPerMeasure, cm.beats),
          vel: 82,
          hand: m < 58 ? 'lh' : 'rh',
          bar: cm.bar,
        });
      });
    });
  }

  notes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
  const maxBarFromNotes = notes.reduce((mx, n) => Math.max(mx, n.bar || 1), 1);
  const totalBars = Math.max(Math.ceil(totalBeatsFromBars / beatsPerMeasure), maxBarFromNotes);

  return {
    id: `song-sheet-${song?.title || 'untitled'}`,
    title: song?.title || 'Song Arrangement',
    key: keyLabel,
    bpm,
    beatsPerMeasure,
    totalBars,
    notes,
    chordMarkers,
  };
}

// Compute staff Y coordinate from diatonic step (C4 = 28)
// Treble bottom line = E4 (30), top line = F5 (38)
// Bass bottom line = G2 (18), top line = A3 (26)
function notationStepToY(diatonicStep, hand, geom) {
  const halfStep = geom.lineGap / 2;
  if (hand === 'lh') {
    return geom.bassTop + (26 - diatonicStep) * halfStep;
  }
  return geom.trebleTop + (38 - diatonicStep) * halfStep;
}

function notationIsLedgerStep(diatonicStep, hand) {
  return hand === 'lh'
    ? (diatonicStep <= 16 || diatonicStep >= 28)
    : (diatonicStep <= 28 || diatonicStep >= 40);
}

/**
 * Compute pure data layout for Grand Staff systems (unit-testable without DOM).
 */
export function buildGrandStaffLayout(score, opts = {}) {
  const beatsPerMeasure = Math.max(2, Math.min(6, Math.round(notationNum(score?.beatsPerMeasure, 4))));
  const totalBars = Math.max(1, Math.round(notationNum(score?.totalBars, 1)));
  const startBar = Math.max(1, Math.min(totalBars, Math.round(notationNum(opts.startBar, 1))));
  const endBar = Math.max(startBar, Math.min(totalBars, Math.round(notationNum(opts.endBar, totalBars))));
  const barsPerSystem = Math.max(1, Math.min(6, Math.round(notationNum(opts.barsPerSystem, 4))));
  const systemWidth = Math.max(460, Math.round(notationNum(opts.systemWidth, 760)));
  const hand = opts.hand === 'lh' || opts.hand === 'rh' ? opts.hand : 'both';
  const cueMode = opts.cueMode === 'ghost' || opts.cueMode === 'memory' ? opts.cueMode : 'full';
  const showTheory = opts.showTheory !== false;
  const keySig = parseKeySignature(score?.key);
  const chordMarkers = Array.isArray(opts.chordMarkers)
    ? opts.chordMarkers
    : (Array.isArray(score?.chordMarkers) ? score.chordMarkers : []);

  const hasTopLabels = chordMarkers.some(cm => cm.symbol || (showTheory && cm.roman));
  const hasLyrics = chordMarkers.some(cm => !!cm.lyric);
  const geom = {
    lineGap: 8,
    trebleTop: hasTopLabels ? 52 : 30,
    staffHeight: 32,
    staffGap: 44,
    get bassTop() { return this.trebleTop + this.staffHeight + this.staffGap; },
    get bassBottom() { return this.bassTop + this.staffHeight; },
    get systemHeight() { return this.bassBottom + (hasLyrics ? 44 : 32); },
    systemWidth,
    leftPad: 14,
    rightPad: 12,
  };

  // Group raw score notes by bar number
  const notesByBar = new Map();
  const rawNotes = Array.isArray(score?.notes) ? score.notes : [];
  for (const n of rawNotes) {
    const barNum = n.bar ? Math.round(n.bar) : (Math.floor(Math.max(0, notationNum(n.beat, 0)) / beatsPerMeasure) + 1);
    if (barNum < startBar || barNum > endBar) continue;
    if (!notesByBar.has(barNum)) notesByBar.set(barNum, []);
    notesByBar.get(barNum).push(n);
  }

  const markersByBar = new Map();
  for (const cm of chordMarkers) {
    if (cm.bar < startBar || cm.bar > endBar) continue;
    if (!markersByBar.has(cm.bar)) markersByBar.set(cm.bar, []);
    markersByBar.get(cm.bar).push(cm);
  }

  const systems = [];
  const keySigCount = keySig.sharps || keySig.flats;

  for (let sysStart = startBar, sysIdx = 0; sysStart <= endBar; sysStart += barsPerSystem, sysIdx++) {
    const sysEnd = Math.min(endBar, sysStart + barsPerSystem - 1);
    const barCount = sysEnd - sysStart + 1;
    const isFirstSystem = sysIdx === 0;
    const clefWidth = 34;
    const keySigWidth = keySigCount > 0 ? (keySigCount * 8 + 6) : 0;
    const timeSigWidth = isFirstSystem ? 22 : 0;
    const headerWidth = geom.leftPad + clefWidth + keySigWidth + timeSigWidth + 6;
    const usableWidth = geom.systemWidth - headerWidth - geom.rightPad;
    const barWidth = usableWidth / barCount;

    const bars = [];
    for (let i = 0; i < barCount; i++) {
      const barNum = sysStart + i;
      const barStartBeat = (barNum - 1) * beatsPerMeasure;
      const barX = headerWidth + i * barWidth;
      const padLeft = 14;
      const padRight = 10;
      const contentWidth = Math.max(40, barWidth - padLeft - padRight);

      const barNotesRaw = (notesByBar.get(barNum) || []).slice().sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
      const beatToX = (offsetInBar) => {
        const clamped = Math.max(0, Math.min(beatsPerMeasure, offsetInBar));
        return barX + padLeft + ((clamped + 0.12) / (beatsPerMeasure + 0.25)) * contentWidth;
      };

      // Track active accidentals per diatonic pitch within the measure (resets at barline)
      const activeAccState = new Map();
      const getExpectedAcc = (letter, octave) => {
        const k = `${letter}${octave}`;
        if (activeAccState.has(k)) return activeAccState.get(k);
        return keySig.accByLetter[letter] || 0;
      };

      const columns = [];
      for (const h of ['rh', 'lh']) {
        const handNotes = barNotesRaw.filter(n => (n.hand === 'lh' ? 'lh' : 'rh') === h);
        // Group into simultaneous chord columns (within 0.06 beats)
        const handCols = [];
        for (const n of handNotes) {
          const offset = Math.max(0, notationNum(n.beat, barStartBeat) - barStartBeat);
          const last = handCols[handCols.length - 1];
          if (last && Math.abs(last.offset - offset) <= 0.06) {
            last.rawNotes.push(n);
          } else {
            handCols.push({
              hand: h,
              beat: Number(notationNum(n.beat, barStartBeat).toFixed(4)),
              offset,
              x: beatToX(offset),
              bar: barNum,
              rawNotes: [n],
            });
          }
        }

        // Enrich each column with staff geometry, accidentals, 2nd-interval offsets, and stem direction
        for (const col of handCols) {
          col.rawNotes.sort((a, b) => a.midi - b.midi);
          const minDur = col.rawNotes.reduce((mn, n) => Math.min(mn, notationNum(n.dur, 1)), 4);
          col.rhythm = classifyNoteDuration(minDur);
          col.dur = minDur;

          const spelled = col.rawNotes.map(rn => {
            const info = midiToStaffNote(rn.midi, keySig);
            const expected = getExpectedAcc(info.letter, info.octave);
            let displayAcc = '';
            if (info.accidental !== expected) {
              displayAcc = info.accidental === 1 ? '♯' : (info.accidental === -1 ? '♭' : '♮');
              activeAccState.set(`${info.letter}${info.octave}`, info.accidental);
            }
            const y = notationStepToY(info.diatonicStep, h, geom);
            const isLedger = notationIsLedgerStep(info.diatonicStep, h);
            return {
              ...info,
              y,
              isLedger,
              displayAcc,
              dur: notationNum(rn.dur, 1),
              vel: notationNum(rn.vel, 80),
              finger: (Number.isInteger(rn.finger) && rn.finger >= 1 && rn.finger <= 5) ? rn.finger : null,
              staccato: !!rn.staccato,
              dx: 0,
            };
          });

          // Stem direction: standard music engraving rule (middle line or above -> stem down)
          const avgStep = spelled.reduce((s, n) => s + n.diatonicStep, 0) / spelled.length;
          const midLineStep = h === 'lh' ? 22 : 34; // D3 for bass, B4 for treble
          col.stemUp = avgStep < midLineStep;

          // Offset adjacent 2nds horizontally so noteheads never overlap
          for (let j = 1; j < spelled.length; j++) {
            if (spelled[j].diatonicStep - spelled[j - 1].diatonicStep <= 1 && spelled[j - 1].dx === 0) {
              spelled[j].dx = col.stemUp ? 8.2 : -8.2;
            }
          }

          col.notes = spelled;
          col.minY = Math.min(...spelled.map(n => n.y));
          col.maxY = Math.max(...spelled.map(n => n.y));
          col.stemX = col.stemUp ? (col.x + 4.2) : (col.x - 4.2);
          col.stemY1 = col.stemUp ? col.maxY : col.minY;
          col.stemY2 = col.stemUp
            ? Math.min(col.minY - 24, (h === 'lh' ? geom.bassTop + 16 : geom.trebleTop + 16))
            : Math.max(col.maxY + 24, (h === 'lh' ? geom.bassTop + 16 : geom.trebleTop + 16));
          col.beamed = false;
        }

        // Pair consecutive eighth notes within the same beat pair for clean beaming
        const beams = [];
        let cIdx = 0;
        while (cIdx < handCols.length - 1) {
          const a = handCols[cIdx];
          const b = handCols[cIdx + 1];
          const gap = b.offset - a.offset;
          const sameBeatPair = Math.floor(a.offset / 1) === Math.floor(b.offset / 1)
            || (beatsPerMeasure === 4 && Math.floor(a.offset / 2) === Math.floor(b.offset / 2));
          if (a.rhythm.kind === 'eighth' && b.rhythm.kind === 'eighth' && gap > 0.2 && gap <= 0.65 && sameBeatPair) {
            // Collect run of up to 4 beamed eighths in the same half-bar
            const run = [a, b];
            let k = cIdx + 2;
            while (k < handCols.length && run.length < 4) {
              const prev = run[run.length - 1];
              const next = handCols[k];
              const nextGap = next.offset - prev.offset;
              const sameHalf = beatsPerMeasure === 4
                ? Math.floor(a.offset / 2) === Math.floor(next.offset / 2)
                : Math.floor(a.offset / 1) === Math.floor(next.offset / 1);
              if (next.rhythm.kind === 'eighth' && nextGap > 0.2 && nextGap <= 0.65 && sameHalf) {
                run.push(next);
                k++;
              } else {
                break;
              }
            }
            const upVotes = run.filter(c => c.stemUp).length;
            const beamUp = upVotes >= run.length / 2;
            const targetY = beamUp
              ? Math.min(...run.map(c => c.minY - 24))
              : Math.max(...run.map(c => c.maxY + 24));
            run.forEach(c => {
              c.stemUp = beamUp;
              c.stemX = beamUp ? (c.x + 4.2) : (c.x - 4.2);
              c.stemY1 = beamUp ? c.maxY : c.minY;
              c.stemY2 = targetY;
              c.beamed = true;
            });
            beams.push({
              hand: h,
              x1: run[0].stemX,
              x2: run[run.length - 1].stemX,
              y: targetY,
              beamUp,
            });
            cIdx += run.length;
          } else {
            cIdx += 1;
          }
        }

        handCols.forEach(c => columns.push(c));
        if (!bars._pendingBeams) bars._pendingBeams = [];
        beams.forEach(bm => bars._pendingBeams.push({ barNum, ...bm }));
      }

      const barBeams = (bars._pendingBeams || []).filter(bm => bm.barNum === barNum);
      const barMarkers = (markersByBar.get(barNum) || []).map(cm => ({
        ...cm,
        x: beatToX(cm.offsetInBar),
      }));

      bars.push({
        barNum,
        startBeat: barStartBeat,
        endBeat: barStartBeat + beatsPerMeasure,
        x: barX,
        width: barWidth,
        padLeft,
        contentWidth,
        columns,
        beams: barBeams,
        chordMarkers: barMarkers,
      });
    }

    systems.push({
      sysIdx,
      startBar: sysStart,
      endBar: sysEnd,
      isFirstSystem,
      headerWidth,
      clefX: geom.leftPad + 14,
      keySigX: geom.leftPad + clefWidth + 4,
      timeSigX: geom.leftPad + clefWidth + keySigWidth + 10,
      bars,
    });
  }

  const tsMatch = typeof score?.timeSig === 'string' ? score.timeSig.trim().match(/^(\d+)\s*\/\s*(\d+)$/) : null;
  const timeTop = tsMatch ? tsMatch[1] : String(beatsPerMeasure);
  const timeBot = tsMatch ? tsMatch[2] : '4';

  return {
    title: score?.title || '',
    keySig,
    beatsPerMeasure,
    timeTop,
    timeBot,
    showRests: !!score?.showRests,
    startBar,
    endBar,
    hand,
    cueMode,
    geom,
    systems,
  };
}

// Crisp vector Treble (G) clef centered on G4 line (y = trebleTop + 24)
function renderTrebleClefSvg(cx, trebleTop) {
  const gLineY = trebleTop + 24;
  return `<g class="sheet-clef" transform="translate(${cx}, ${gLineY}) scale(0.72)">
    <path d="M 1 16 C -7 16 -10 10 -10 5 C -10 -3 -3 -8 3 -14 C 8 -19 10 -26 7 -34 C 5 -39 1 -41 -1 -37 C -4 -31 -2 -18 1 0 L 3 20 C 3 27 -2 30 -6 29 C -9 28 -10 24 -7 22 C -5 21 -3 22 -3 24"
          fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M -3 4 C -9 2 -9 -7 -1 -8 C 6 -9 10 -2 7 5 C 4 11 -3 11 -6 7"
          fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
  </g>`;
}

// Crisp vector Bass (F) clef centered on F3 line (y = bassTop + 8)
function renderBassClefSvg(cx, bassTop) {
  const fLineY = bassTop + 8;
  return `<g class="sheet-clef" transform="translate(${cx - 4}, ${fLineY})">
    <circle cx="0" cy="0" r="2.7" fill="currentColor" />
    <path d="M -1.5 0 C -1.5 -7 7 -9 10 -3 C 13 3 9 13 -1 19"
          fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
    <circle cx="15" cy="-3.5" r="1.5" fill="currentColor" />
    <circle cx="15" cy="4" r="1.5" fill="currentColor" />
  </g>`;
}

// Crisp Grand Staff left brace connecting Treble & Bass staves
function renderGrandBraceSvg(x, topY, bottomY) {
  const midY = (topY + bottomY) / 2;
  return `<path d="M ${x + 5} ${topY} C ${x - 2} ${topY + 8}, ${x + 4} ${midY - 12}, ${x - 3} ${midY} C ${x + 4} ${midY + 12}, ${x - 2} ${bottomY - 8}, ${x + 5} ${bottomY}"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.72" />`;
}

function renderLedgerLinesSvg(x, diatonicStep, hand, geom) {
  let out = '';
  const halfStep = geom.lineGap / 2;
  if (hand === 'rh') {
    if (diatonicStep <= 28) {
      for (let s = 28; s >= diatonicStep; s -= 2) {
        const ly = geom.trebleTop + (38 - s) * halfStep;
        out += `<line x1="${(x - 8).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(x + 8).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="currentColor" stroke-width="1.1" opacity="0.6" />`;
      }
    } else if (diatonicStep >= 40) {
      for (let s = 40; s <= diatonicStep; s += 2) {
        const ly = geom.trebleTop + (38 - s) * halfStep;
        out += `<line x1="${(x - 8).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(x + 8).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="currentColor" stroke-width="1.1" opacity="0.6" />`;
      }
    }
  } else {
    if (diatonicStep >= 28) {
      for (let s = 28; s <= diatonicStep; s += 2) {
        const ly = geom.bassTop + (26 - s) * halfStep;
        out += `<line x1="${(x - 8).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(x + 8).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="currentColor" stroke-width="1.1" opacity="0.6" />`;
      }
    } else if (diatonicStep <= 16) {
      for (let s = 16; s >= diatonicStep; s -= 2) {
        const ly = geom.bassTop + (26 - s) * halfStep;
        out += `<line x1="${(x - 8).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(x + 8).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="currentColor" stroke-width="1.1" opacity="0.6" />`;
      }
    }
  }
  return out;
}

/**
 * Render an interactive multi-system Grand Staff SVG string for a piece or song.
 */
export function renderGrandStaffSvg(score, opts = {}) {
  const layout = buildGrandStaffLayout(score, opts);
  const { geom, keySig, beatsPerMeasure, hand, cueMode, systems } = layout;
  const activeBeat = Number.isFinite(opts.activeBeat) ? opts.activeBeat : null;
  const activeBar = Number.isFinite(opts.activeBar) ? opts.activeBar : null;
  const showTheory = opts.showTheory !== false;

  const htmlParts = [];

  for (const sys of systems) {
    const w = geom.systemWidth;
    const h = geom.systemHeight;
    const x0 = geom.leftPad + 6;
    const xEnd = w - geom.rightPad;

    let svg = `<div class="sheet-system-wrap snap-start" data-sheet-system="${sys.sysIdx}" data-start-bar="${sys.startBar}" data-end-bar="${sys.endBar}">`;
    svg += `<svg viewBox="0 0 ${w} ${h}" class="w-full h-auto block select-none" role="img" aria-label="Sheet music bars ${sys.startBar} to ${sys.endBar}">`;

    // Active bar background tints + interactive bar click targets
    for (const bar of sys.bars) {
      const isCurBar = activeBar === bar.barNum;
      svg += `<rect data-sheet-bar-bg="${bar.barNum}" x="${bar.x.toFixed(1)}" y="${(geom.trebleTop - 16).toFixed(1)}" width="${bar.width.toFixed(1)}" height="${(geom.bassBottom - geom.trebleTop + 32).toFixed(1)}" rx="6" fill="var(--primary)" fill-opacity="${isCurBar ? '0.07' : '0'}" />`;
    }

    // Playhead indicator bar (hidden until activeBeat falls in this system)
    svg += `<rect data-sheet-playhead="1" x="0" y="${(geom.trebleTop - 14).toFixed(1)}" width="14" height="${(geom.bassBottom - geom.trebleTop + 28).toFixed(1)}" rx="5" fill="var(--primary)" fill-opacity="0.18" stroke="var(--primary)" stroke-width="1" stroke-opacity="0.55" style="display:none" />`;

    // Grand Staff Brace & Left Barline
    svg += renderGrandBraceSvg(geom.leftPad, geom.trebleTop, geom.bassBottom);
    svg += `<line x1="${x0}" y1="${geom.trebleTop}" x2="${x0}" y2="${geom.bassBottom}" stroke="currentColor" stroke-width="1.4" opacity="0.65" />`;

    // 5 Treble + 5 Bass Staff Lines
    for (let i = 0; i < 5; i++) {
      const ty = geom.trebleTop + i * geom.lineGap;
      const by = geom.bassTop + i * geom.lineGap;
      svg += `<line x1="${x0}" y1="${ty}" x2="${xEnd}" y2="${ty}" stroke="currentColor" stroke-width="0.9" opacity="0.34" />`;
      svg += `<line x1="${x0}" y1="${by}" x2="${xEnd}" y2="${by}" stroke="currentColor" stroke-width="0.9" opacity="0.34" />`;
    }

    // Vector Treble & Bass Clefs
    svg += renderTrebleClefSvg(sys.clefX, geom.trebleTop);
    svg += renderBassClefSvg(sys.clefX, geom.bassTop);

    // Key Signature (Sharps or Flats)
    if (keySig.sharps > 0) {
      for (let i = 0; i < keySig.sharps; i++) {
        const kx = sys.keySigX + i * 7.5;
        const ty = notationStepToY(NOTATION_TREBLE_SHARP_STEPS[i], 'rh', geom);
        const by = notationStepToY(NOTATION_BASS_SHARP_STEPS[i], 'lh', geom);
        svg += `<text x="${kx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" font-size="11.5" font-weight="700" fill="currentColor" opacity="0.82">♯</text>`;
        svg += `<text x="${kx.toFixed(1)}" y="${(by + 4).toFixed(1)}" font-size="11.5" font-weight="700" fill="currentColor" opacity="0.82">♯</text>`;
      }
    } else if (keySig.flats > 0) {
      for (let i = 0; i < keySig.flats; i++) {
        const kx = sys.keySigX + i * 7.5;
        const ty = notationStepToY(NOTATION_TREBLE_FLAT_STEPS[i], 'rh', geom);
        const by = notationStepToY(NOTATION_BASS_FLAT_STEPS[i], 'lh', geom);
        svg += `<text x="${kx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" font-size="12" font-weight="700" fill="currentColor" opacity="0.82">♭</text>`;
        svg += `<text x="${kx.toFixed(1)}" y="${(by + 4).toFixed(1)}" font-size="12" font-weight="700" fill="currentColor" opacity="0.82">♭</text>`;
      }
    }

    // Time Signature on First System
    if (sys.isFirstSystem) {
      const tx = sys.timeSigX;
      const topNum = layout.timeTop || String(beatsPerMeasure);
      const botNum = layout.timeBot || '4';
      svg += `<text x="${tx}" y="${geom.trebleTop + 13}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">${topNum}</text>`;
      svg += `<text x="${tx}" y="${geom.trebleTop + 28}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">${botNum}</text>`;
      svg += `<text x="${tx}" y="${geom.bassTop + 13}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">${topNum}</text>`;
      svg += `<text x="${tx}" y="${geom.bassTop + 28}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">${botNum}</text>`;
    }

    // Render Each Bar: Bar Number, Barline, Chord/Roman Theory Tags, Beams & Notes
    for (let bIdx = 0; bIdx < sys.bars.length; bIdx++) {
      const bar = sys.bars[bIdx];
      const barRight = bar.x + bar.width;
      const isFinalBar = bar.barNum === layout.endBar;

      // Bar number above top-left of measure
      svg += `<text x="${(bar.x + 4).toFixed(1)}" y="${(geom.trebleTop - 10).toFixed(1)}" font-size="9.5" font-weight="700" font-family="ui-monospace,monospace" fill="var(--muted-foreground)" opacity="0.85">${bar.barNum}</text>`;

      // Chord Symbols, Roman Numeral Theory Tags & short lyric cues
      const maxLyricChars = bar.chordMarkers.length >= 2 ? 12 : 22;
      for (const cm of bar.chordMarkers) {
        const showThisSymbol = cm.symbol && (!cm.theoryOnly || showTheory);
        const showThisRoman = showTheory && cm.roman;
        if (showThisSymbol || showThisRoman) {
          const symPart = showThisSymbol ? notationEscapeXml(cm.symbol) : '';
          const romPart = showThisRoman
            ? `<tspan class="sheet-theory-tag" font-size="9.2" font-weight="700" fill="var(--warning)">${symPart ? ' ' : ''}${notationEscapeXml(cm.roman)}</tspan>`
            : '';
          svg += `<text x="${cm.x.toFixed(1)}" y="${(geom.trebleTop - 32).toFixed(1)}" font-size="11.2" font-weight="800" font-family="ui-monospace,monospace" fill="var(--primary)">${symPart}${romPart}</text>`;
        }
        if (cm.lyric) {
          const shortLyric = cm.lyric.length > maxLyricChars ? `${cm.lyric.slice(0, maxLyricChars - 1)}…` : cm.lyric;
          svg += `<text x="${cm.x.toFixed(1)}" y="${(geom.bassBottom + 34).toFixed(1)}" font-size="8.8" fill="var(--muted-foreground)" opacity="0.85">${notationEscapeXml(shortLyric)}</text>`;
        }
      }

      // Barline on right edge (double final barline on last measure)
      if (isFinalBar) {
        svg += `<line x1="${(barRight - 4).toFixed(1)}" y1="${geom.trebleTop}" x2="${(barRight - 4).toFixed(1)}" y2="${geom.bassBottom}" stroke="currentColor" stroke-width="1" opacity="0.55" />`;
        svg += `<line x1="${barRight.toFixed(1)}" y1="${geom.trebleTop}" x2="${barRight.toFixed(1)}" y2="${geom.bassBottom}" stroke="currentColor" stroke-width="2.6" opacity="0.72" />`;
      } else {
        svg += `<line x1="${barRight.toFixed(1)}" y1="${geom.trebleTop}" x2="${barRight.toFixed(1)}" y2="${geom.bassBottom}" stroke="currentColor" stroke-width="1" opacity="0.45" />`;
      }

      // Eighth-note beams
      for (const bm of bar.beams) {
        const isMutedHand = hand !== 'both' && bm.hand !== hand;
        const beamColor = cueMode === 'memory'
          ? 'currentColor'
          : (bm.hand === 'lh' ? 'var(--accent)' : 'currentColor');
        svg += `<line x1="${bm.x1.toFixed(1)}" y1="${bm.y.toFixed(1)}" x2="${bm.x2.toFixed(1)}" y2="${bm.y.toFixed(1)}" stroke="${beamColor}" stroke-width="3.2" stroke-linecap="butt" opacity="${isMutedHand ? '0.35' : '0.88'}" />`;
      }

      // Note columns (chords or single notes)
      for (const col of bar.columns) {
        const isMutedHand = hand !== 'both' && col.hand !== hand;
        let noteState = 'upcoming';
        if (isMutedHand) {
          noteState = 'muted';
        } else if (activeBeat !== null) {
          if (Math.abs(col.beat - activeBeat) <= 0.08) noteState = 'active';
          else if (col.beat < activeBeat - 0.08) noteState = 'done';
        }

        const baseColor = noteState === 'active'
          ? 'var(--primary)'
          : noteState === 'done'
          ? 'var(--success)'
          : cueMode === 'memory'
          ? 'currentColor'
          : (col.hand === 'lh' ? 'var(--accent)' : 'currentColor');
        const colOpacity = noteState === 'muted' ? '0.36' : '1';
        const midisCsv = col.notes.map(n => n.midi).join(',');

        svg += `<g class="sheet-note-col" data-sheet-note="1" data-beat="${col.beat}" data-bar="${bar.barNum}" data-hand="${col.hand}" data-midis="${midisCsv}" data-x="${col.x.toFixed(1)}" data-note-state="${noteState}" style="color:${baseColor};opacity:${colOpacity}">`;

        // Stem
        if (col.rhythm.stem) {
          svg += `<line x1="${col.stemX.toFixed(1)}" y1="${col.stemY1.toFixed(1)}" x2="${col.stemX.toFixed(1)}" y2="${col.stemY2.toFixed(1)}" stroke="currentColor" stroke-width="1.35" />`;
          // Flag for standalone eighth/sixteenth notes
          if (!col.beamed && col.rhythm.flags > 0) {
            const fy = col.stemY2;
            const dir = col.stemUp ? 1 : -1;
            svg += `<path d="M ${col.stemX.toFixed(1)} ${fy.toFixed(1)} Q ${(col.stemX + 8).toFixed(1)} ${(fy + dir * 5).toFixed(1)} ${(col.stemX + 5).toFixed(1)} ${(fy + dir * 13).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />`;
            if (col.rhythm.flags > 1) {
              svg += `<path d="M ${col.stemX.toFixed(1)} ${(fy + dir * 4.5).toFixed(1)} Q ${(col.stemX + 8).toFixed(1)} ${(fy + dir * 9.5).toFixed(1)} ${(col.stemX + 5).toFixed(1)} ${(fy + dir * 17.5).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />`;
            }
          }
        }

        // Individual noteheads in the column
        for (const n of col.notes) {
          const nx = col.x + n.dx;
          const ny = n.y;

          // Ledger lines
          if (n.isLedger) {
            svg += renderLedgerLinesSvg(nx, n.diatonicStep, col.hand, geom);
          }

          // Accidental symbol (measure-local)
          if (n.displayAcc) {
            svg += `<text x="${(nx - 11.5).toFixed(1)}" y="${(ny + 3.8).toFixed(1)}" font-size="11" font-weight="700" fill="currentColor">${n.displayAcc}</text>`;
          }

          // Notehead oval
          if (col.rhythm.hollow) {
            svg += `<ellipse cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" rx="4.7" ry="3.4" transform="rotate(-18 ${nx.toFixed(1)} ${ny.toFixed(1)})" fill="var(--card)" stroke="currentColor" stroke-width="1.8" />`;
          } else {
            svg += `<ellipse cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" rx="4.6" ry="3.3" transform="rotate(-18 ${nx.toFixed(1)} ${ny.toFixed(1)})" fill="currentColor" />`;
          }

          // Augmentation dot (dotted half / dotted quarter)
          if (col.rhythm.dots > 0) {
            const dotY = (n.diatonicStep % 2 === 0) ? (ny - 2) : ny;
            svg += `<circle cx="${(nx + 8).toFixed(1)}" cy="${dotY.toFixed(1)}" r="1.5" fill="currentColor" />`;
          }

          // Staccato articulation dot (centered above or below notehead, opposite the stem)
          if (n.staccato) {
            const stacY = col.stemUp ? (ny + 7.5) : (ny - 7.5);
            svg += `<circle class="sheet-staccato-dot" cx="${nx.toFixed(1)}" cy="${stacY.toFixed(1)}" r="1.55" fill="currentColor" />`;
          }

          // Adaptive Cue Fading note letter helper:
          // - 'full': show concise letter next to/below notehead
          // - 'ghost': faint letter ONLY on ledger-line or accidental notes
          // - 'memory': pure standard notation (no letters!)
          const showLabel = cueMode === 'full'
            || (cueMode === 'ghost' && (n.isLedger || !!n.displayAcc));
          if (showLabel && !isMutedHand) {
            const lblOpacity = cueMode === 'ghost' ? '0.45' : '0.82';
            const lblX = nx + (col.rhythm.dots > 0 ? 11.5 : 7);
            svg += `<text class="sheet-note-label" x="${lblX.toFixed(1)}" y="${(ny + 2.8).toFixed(1)}" font-size="7.6" font-weight="700" font-family="ui-monospace,monospace" fill="currentColor" opacity="${lblOpacity}">${n.label}</text>`;
          }
        }

        // Crisp fingering number (1-5) for scales, reading drills & curated repertoire
        if (cueMode !== 'memory' && !isMutedHand) {
          const fingerNote = col.hand === 'lh' ? col.notes[0] : col.notes[col.notes.length - 1];
          if (fingerNote && fingerNote.finger) {
            const fy = col.hand === 'lh'
              ? Math.max(col.maxY + 13, (col.rhythm.stem && !col.stemUp ? col.stemY2 + 10 : col.maxY + 13), geom.bassBottom + 12)
              : Math.min(col.minY - 8, (col.rhythm.stem && col.stemUp ? col.stemY2 - 4 : col.minY - 8), geom.trebleTop - 3);
            svg += `<text class="sheet-finger-num" x="${col.x.toFixed(1)}" y="${fy.toFixed(1)}" font-size="8.2" font-weight="700" text-anchor="middle" font-family="ui-monospace,monospace" fill="var(--muted-foreground)" opacity="0.9">${fingerNote.finger}</text>`;
          }
        }

        svg += `</g>`;
      }

      // Beat-level vector rests (quarter & half rests) for Rhythm / Rest reading drills
      if (layout.showRests) {
        const usableW = Math.max(24, bar.width - 28);
        for (const h of ['rh', 'lh']) {
          const isMutedHand = hand !== 'both' && h !== hand;
          const handCols = bar.columns.filter(c => c.hand === h);
          const midY = h === 'lh' ? (geom.bassTop + geom.lineGap * 2) : (geom.trebleTop + geom.lineGap * 2);
          const restColor = cueMode === 'memory'
            ? 'currentColor'
            : (h === 'lh' ? 'var(--accent)' : 'currentColor');
          const restOp = isMutedHand ? '0.28' : '0.78';
          const barStartBeat = (bar.barNum - 1) * layout.beatsPerMeasure;

          const silentBeats = [];
          for (let b = 0; b < layout.beatsPerMeasure; b++) {
            const bStart = barStartBeat + b;
            const bEnd = bStart + 1;
            const covered = handCols.some(c => c.notes.some(n => {
              const nStart = c.beat;
              const nEnd = nStart + Math.max(0.25, n.dur || 1);
              return nStart < bEnd - 0.02 && nEnd > bStart + 0.02;
            }));
            if (!covered) silentBeats.push(b);
          }

          let i = 0;
          while (i < silentBeats.length) {
            const b = silentBeats[i];
            const isHalfRest = (b === 0 || b === 2) && silentBeats[i + 1] === b + 1;
            const rx = bar.x + 14 + (b / Math.max(1, layout.beatsPerMeasure)) * usableW;
            if (isHalfRest) {
              // Half rest: solid rectangle sitting on the middle staff line
              svg += `<rect class="sheet-rest" data-rest-type="half" x="${(rx - 4.5).toFixed(1)}" y="${(midY - 3.6).toFixed(1)}" width="9" height="3.6" fill="${restColor}" opacity="${restOp}" />`;
              i += 2;
            } else {
              // Quarter rest: crisp classical lightning-bolt squiggle centered on middle line
              svg += `<path class="sheet-rest" data-rest-type="quarter" d="M ${(rx - 2.2).toFixed(1)} ${(midY - 9).toFixed(1)} L ${(rx + 2.6).toFixed(1)} ${(midY - 3.5).toFixed(1)} L ${(rx - 2.2).toFixed(1)} ${(midY + 1.5).toFixed(1)} L ${(rx + 2.4).toFixed(1)} ${(midY + 6.5).toFixed(1)} Q ${(rx - 2.6).toFixed(1)} ${(midY + 6.2).toFixed(1)} ${(rx - 0.8).toFixed(1)} ${(midY + 10.5).toFixed(1)}" fill="none" stroke="${restColor}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" opacity="${restOp}" />`;
              i += 1;
            }
          }
        }
      }

      // Clickable bar hit overlay (jump to bar / loop section)
      const firstMarkerIdx = bar.chordMarkers.length ? bar.chordMarkers[0].songBarIdx : -1;
      svg += `<rect class="sheet-bar-hit cursor-pointer" data-sheet-bar-hit="${bar.barNum}" data-song-bar-idx="${firstMarkerIdx}" x="${bar.x.toFixed(1)}" y="${(geom.trebleTop - 16).toFixed(1)}" width="${bar.width.toFixed(1)}" height="${(geom.bassBottom - geom.trebleTop + 32).toFixed(1)}" fill="transparent"><title>Tap to jump to Bar ${bar.barNum}</title></rect>`;
    }

    svg += `</svg></div>`;
    htmlParts.push(svg);
  }

  return htmlParts.join('');
}

/**
 * Fast DOM playhead & note-state updater (zero SVG re-render during Wait/Flow/Song playback).
 */
export function updateGrandStaffCursor(containerEl, opts = {}) {
  if (!containerEl) return;
  const activeBeat = Number.isFinite(opts.activeBeat) ? opts.activeBeat : null;
  const activeBar = Number.isFinite(opts.activeBar) ? opts.activeBar : null;
  const hand = opts.hand === 'lh' || opts.hand === 'rh' ? opts.hand : 'both';
  const cueMode = opts.cueMode === 'ghost' || opts.cueMode === 'memory' ? opts.cueMode : 'full';

  // Highlight active bar background
  containerEl.querySelectorAll('[data-sheet-bar-bg]').forEach(rect => {
    const bNum = Number(rect.getAttribute('data-sheet-bar-bg'));
    rect.setAttribute('fill-opacity', activeBar === bNum ? '0.08' : '0');
  });

  // Track playhead X per system from matching active notes
  const systemPlayheadX = new Map();

  containerEl.querySelectorAll('[data-sheet-note]').forEach(g => {
    const colBeat = Number(g.getAttribute('data-beat'));
    const colHand = g.getAttribute('data-hand') || 'rh';
    const isMutedHand = hand !== 'both' && colHand !== hand;

    let stateStr = 'upcoming';
    if (isMutedHand) {
      stateStr = 'muted';
    } else if (activeBeat !== null) {
      if (Math.abs(colBeat - activeBeat) <= 0.08) {
        stateStr = 'active';
      } else if (colBeat < activeBeat - 0.08) {
        stateStr = 'done';
      }
    }

    g.setAttribute('data-note-state', stateStr);
    const color = stateStr === 'active'
      ? 'var(--primary)'
      : stateStr === 'done'
      ? 'var(--success)'
      : cueMode === 'memory'
      ? 'currentColor'
      : (colHand === 'lh' ? 'var(--accent)' : 'currentColor');
    g.style.color = color;
    g.style.opacity = stateStr === 'muted' ? '0.36' : '1';

    if (stateStr === 'active') {
      const sysWrap = g.closest('[data-sheet-system]');
      if (sysWrap) {
        const sysId = sysWrap.getAttribute('data-sheet-system');
        const colX = Number(g.getAttribute('data-x'));
        if (Number.isFinite(colX) && !systemPlayheadX.has(sysId)) {
          systemPlayheadX.set(sysId, colX);
        }
      }
    }
  });

  let activeSysWrap = null;
  containerEl.querySelectorAll('[data-sheet-system]').forEach(sysWrap => {
    const sysId = sysWrap.getAttribute('data-sheet-system');
    const ph = sysWrap.querySelector('[data-sheet-playhead]');
    const startBar = Number(sysWrap.getAttribute('data-start-bar'));
    const endBar = Number(sysWrap.getAttribute('data-end-bar'));
    const px = systemPlayheadX.get(sysId);
    if (ph) {
      if (Number.isFinite(px)) {
        ph.setAttribute('x', String((px - 7).toFixed(1)));
        ph.style.display = '';
        activeSysWrap = sysWrap;
      } else {
        ph.style.display = 'none';
      }
    }
    if (!activeSysWrap && activeBar !== null && activeBar >= startBar && activeBar <= endBar) {
      activeSysWrap = sysWrap;
    }
  });

  if (activeSysWrap && opts.autoScroll !== false) {
    const sysId = activeSysWrap.getAttribute('data-sheet-system');
    if (containerEl.dataset.lastScrolledSystem !== sysId) {
      containerEl.dataset.lastScrolledSystem = sysId;
      if (typeof activeSysWrap.scrollIntoView === 'function') {
        activeSysWrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }
}

// ============================================================================
// MUSIC THEORY CONNECTIONS: Piece & Song Harmonic Analysis -> 24-Unit Course
// ============================================================================

const CURATED_PIECE_THEORY = {
  reinagle_op1_no1: {
    overview: 'Classic Question-and-Answer form built from just the 3 core chords in C Major — Home (I: C), Journey (IV: F), and Tension (V: G) — plus a broken Alberti bass contrast in Bars 9–12.',
    concepts: [
      { unitId: 'L1U1', label: '5-Finger Home Shape', why: 'RH stays cleanly inside C–D–E–F–G so you read by step and skip.' },
      { unitId: 'L1U2', label: '3 Chord Jobs (I–IV–V)', why: 'Every single bar is C (Home), F (Journey), or G (Tension).' },
      { unitId: 'L1U3', label: 'Half-Step Magnet (B→C)', why: 'Bar 15 lands on B3 pulling half a step up to C4 for the finale.' },
      { unitId: 'L1U4', label: 'Shared Notes', why: 'G is shared between C (I) and G (V), anchoring your LH bass.' },
    ],
    sections: [
      { title: 'Question Phrase (I → IV–V → V)', summary: 'Bars 1–2 establish C Major (Home), Bar 3 climbs through F (IV) to G (V), and Bar 4 pauses on G (Half Cadence) — asking a musical question.' },
      { title: 'Answer Phrase (I → IV–V → I)', summary: 'Starts just like Bars 1–4, then resolves G (V) home to C (I) in Bar 8 — an Authentic Cadence that finishes the thought.' },
      { title: 'Alberti Bass Contrast (V → I → IV–V)', summary: 'Left hand wakes up with broken G–B–G–B (V) motion in Bar 9 to add energy before settling back on an open Half Cadence in Bar 12.' },
      { title: 'Reprise & Leading-Tone Magnet', summary: 'Bar 14 adds a warm F (IV) color, then Bar 15 hits the B3 half-step magnet pulling straight into the peaceful C Major (I) close.' },
    ],
    bars: [
      { symbol: 'C', roman: 'I', role: 'Home', tip: 'C Major (I · Home): RH outlines E–G–F–D over a calm C–G bass fifth.' },
      { symbol: 'C', roman: 'I', role: 'Home', tip: 'C Major (I · Home): RH skips E–C then climbs to G, staying relaxed in 5-finger position.' },
      { symbol: 'F→G', roman: 'IV→V', role: 'Lift & Pull', tip: 'F (IV · Journey) steps up to G (V · Tension) — hear the bass climb F → G.' },
      { symbol: 'G', roman: 'V', role: 'Half Cadence', tip: 'Half Cadence on G (V): pausing on the 5th degree leaves the phrase open like a question.' },
      { symbol: 'C', roman: 'I', role: 'Home', tip: 'Return to C (I · Home): notice how this mirrors Bar 1 to start the "Answer" phrase.' },
      { symbol: 'C', roman: 'I', role: 'Home', tip: 'C Major (I · Home): LH shifts to C–E (1st inversion color) while RH blooms up to G.' },
      { symbol: 'F→G', roman: 'IV→V', role: 'Lift & Pull', tip: 'F (IV) → G (V): building strong dominant pull right before the resolution.' },
      { symbol: 'C', roman: 'I', role: 'Authentic Cadence', tip: 'Authentic Cadence (V → I): full, settled C Major resolution answering Bar 4.' },
      { symbol: 'G', roman: 'V', role: 'Alberti Tension', tip: 'Broken G–B–G–B (V) Alberti bass creates momentum without adding new chords.' },
      { symbol: 'C', roman: 'I', role: 'Broken Home', tip: 'LH outlines a broken C–G–E–G (I) triad under a rising scalar melody.' },
      { symbol: 'F→G', roman: 'IV→V', role: 'Broken Lift', tip: 'Broken F–A (IV) walks cleanly into G–B (V) — same 3-chord jobs, new texture!' },
      { symbol: 'G', roman: 'V', role: 'Half Cadence', tip: 'Open Half Cadence on G (V) — primes your ear for the final reprise in Bar 13.' },
      { symbol: 'C', roman: 'I', role: 'Reprise Home', tip: 'Bright return to C (I · Home) — the main theme comes back like a familiar chorus.' },
      { symbol: 'C→F', roman: 'I→IV', role: 'Warm Lift', tip: 'Quick C (I) to F (IV) subdominant lift adds warmth before the final cadence.' },
      { symbol: 'G', roman: 'V', role: 'Magnet Pull', tip: 'Leading-tone magnet: RH dips to B3 (just a half step below C4!) pulling home.' },
      { symbol: 'C', roman: 'I', role: 'Final Home', tip: 'Final Authentic Cadence (V → I): complete C–G bass + C4 melody at rest.' },
    ],
  },
  bach_minuet_g: {
    overview: 'Baroque 3/4 counterpoint in G Major (1 sharp: F♯). Notice how 1st-inversion bass notes (G/B = I⁶) make the left hand sing a smooth stepwise line instead of jumping.',
    concepts: [
      { unitId: 'L2U5', label: '3/4 Waltz Flow', why: 'Feel the graceful ONE-two-three dance pulse across every bar.' },
      { unitId: 'L2U3', label: 'Slash Bass (G/B)', why: 'Bars 2, 4, 10, 12 put B in the bass (I⁶) so the LH glides G → B → C → B → A → G.' },
      { unitId: 'L1U3', label: 'F♯ Leading-Tone Magnet', why: 'In G Major, F♯ is the half-step magnet pulling into G (Bar 3, 7, 15).' },
      { unitId: 'L4U2', label: 'G Major Fluency', why: '1 sharp (F♯) in the key signature automatically shapes every F into F♯.' },
    ],
    sections: [
      { title: 'G Major Scale & Walking Bass (I → I⁶ → IV → I⁶)', summary: 'Bar 1 leaps down a 5th (D5→G4) then walks up the G Major scale while the LH glides smoothly from G (I) → B (I⁶) → C (IV) → B (I⁶).' },
      { title: 'Stepwise Descent & Half Cadence (ii → I → V)', summary: 'RH cascades down through Am (ii) and G (I) into Bar 7’s F♯ magnet, landing on a D Major (V) Half Cadence with a Baroque descending bass run in Bar 8.' },
      { title: 'Graceful Reprise (I → I⁶ → IV → I⁶)', summary: 'The opening 4-bar theme returns — listen for the exact same G–B–C–B bass contour underneath.' },
      { title: 'Authentic Cadence in G Major (IV → V → I)', summary: 'Bars 15–16 tighten the rhythm into C (IV) → D (V) with F♯4 pulling straight into the home G4 tonic.' },
    ],
    bars: [
      { symbol: 'G', roman: 'I', role: 'Home', tip: 'G Major (I): iconic 5th leap D5→G4 followed by an ascending G Major scale.' },
      { symbol: 'G/B', roman: 'I⁶', role: 'Slash Bass', tip: '1st inversion G/B (I⁶): B in the bass lets the LH walk smoothly into C next bar.' },
      { symbol: 'C', roman: 'IV', role: 'Journey Lift', tip: 'C Major (IV): bright melodic lift climbing to F♯5 (the key signature’s 1 sharp!).' },
      { symbol: 'G/B', roman: 'I⁶', role: 'Return Step', tip: 'G/B (I⁶): peaks on high G5 before stepping gracefully back down.' },
      { symbol: 'Am', roman: 'ii', role: 'Pre-Dominant', tip: 'A Minor (ii): gentle minor color bridging IV down toward the cadence.' },
      { symbol: 'G', roman: 'I', role: 'Passing Home', tip: 'G Major (I): mirrors Bar 5’s rhythm one scale step lower — a Baroque sequence!' },
      { symbol: 'D→G', roman: 'V→I', role: 'Magnet Motion', tip: 'F♯4 leading-tone magnet pulls right up to G4 over D→G bass.' },
      { symbol: 'D', roman: 'V', role: 'Half Cadence', tip: 'Half Cadence on D (V): RH rests on A4 while LH takes over with a descending scale!' },
      { symbol: 'G', roman: 'I', role: 'Reprise Home', tip: 'Main motif returns on G (I) — notice how Bar 8’s bass walked right into this.' },
      { symbol: 'G/B', roman: 'I⁶', role: 'Slash Bass', tip: 'Smooth G/B (I⁶) bass sustains for all 3 beats of the waltz bar.' },
      { symbol: 'C', roman: 'IV', role: 'Journey Lift', tip: 'C Major (IV): scale climb with F♯5 sparkling on the last eighth note.' },
      { symbol: 'G/B', roman: 'I⁶', role: 'Crest', tip: 'G/B (I⁶) high G5 crest — keep the repeated G4 quarters light and buoyant.' },
      { symbol: 'Am', roman: 'ii', role: 'Sequence 1', tip: 'A Minor (ii): first step of the closing descending sequence.' },
      { symbol: 'G', roman: 'I', role: 'Sequence 2', tip: 'G Major (I): second step of the sequence, leading into the cadence.' },
      { symbol: 'C→D', roman: 'IV→V', role: 'Cadence Setup', tip: 'C (IV) → D (V): F♯4 on the final beat creates magnetic pull into Bar 16.' },
      { symbol: 'G', roman: 'I', role: 'Authentic Cadence', tip: 'Authentic Cadence (V → I): full dotted-half G4 over resonant G3→G2 octave.' },
    ],
  },
  burgmuller_la_candeur: {
    overview: 'Romantic C Major phrasing built around legato arches, syncopated pedal, and the classic F → C/E → Dm → G7 descending bass progression in Bars 9–12 (just like Let It Be!).',
    concepts: [
      { unitId: 'L3U4', label: 'Singing Top Melody', why: 'Shape the legato RH arch louder toward its peak and softer at phrase ends.' },
      { unitId: 'L1U6', label: 'Syncopated Pedal', why: 'Lift and re-press CC 64 cleanly on every harmony change so chords never blur.' },
      { unitId: 'L4U3', label: 'F → C/E → Dm → G7', why: 'Bars 9–12 use the exact descending bass turnaround found in gospel & pop ballads.' },
      { unitId: 'L2U4', label: 'Velvet LH Balance', why: 'Keep the pulsing LH triads warm and soft under the singing right hand.' },
    ],
    sections: [
      { title: 'Lyrical Arch & Half Cadence (I → IV–ii → V)', summary: 'C Major (I) rises gently in 8th notes, warms through F (IV) and Dm (ii) in Bar 3, and exhales on a soft G (V) Half Cadence.' },
      { title: 'Soaring Peak & Authentic Cadence (I → V → IV → ii–V → I)', summary: 'Bar 5 climbs a full octave to C5, then glides down through F (IV) → C (I) → Dm (ii) → G (V) → C (I).' },
      { title: 'Descending Bass Turnaround (IV → I⁶ → ii → V7)', summary: 'Listen to the bass walk down F → E → D → G (F → C/E → Dm → G7) — the same magical voice leading used in Let It Be!' },
      { title: 'Tender Reprise & Soft Close (I → IV → V7 → I)', summary: 'Opening melody returns with gentle diminuendo into a warm G7 (V7) → C (I) cadence.' },
    ],
    bars: [
      { symbol: 'C', roman: 'I', role: 'Home Arch', tip: 'C Major (I): scalar 8th-note arch blooming gently from C4 up to A4.' },
      { symbol: 'C→G', roman: 'I→V', role: 'Gentle Lift', tip: 'C (I) touches G (V) color on beat 3 to keep forward lyrical motion.' },
      { symbol: 'F→Dm', roman: 'IV→ii', role: 'Pre-Dominant', tip: 'F (IV) shares two notes (F, A) with Dm (ii) — classic smooth pre-dominant!' },
      { symbol: 'G', roman: 'V', role: 'Half Cadence', tip: 'Tender Half Cadence on G (V): taper your volume as the phrase breathes.' },
      { symbol: 'C→G', roman: 'I→V', role: 'Octave Climb', tip: 'C (I) → G (V): full ascending C Major scale surging up to high C5!' },
      { symbol: 'F→C', roman: 'IV→I', role: 'Plagal Glow', tip: 'F (IV) → C (I): warm "Amen" plagal color at the emotional peak.' },
      { symbol: 'Dm→G', roman: 'ii→V', role: 'Cadence Drive', tip: 'Classic ii → V (Dm → G) setting up the big mid-piece resolution.' },
      { symbol: 'C', roman: 'I', role: 'Authentic Cadence', tip: 'Authentic Cadence (ii–V–I): warm C Major triad sustained with clean pedal.' },
      { symbol: 'F', roman: 'IV', role: 'Turnaround Step 1', tip: 'F Major (IV): starts the famous F → C/E → Dm → G7 descending bass line!' },
      { symbol: 'C/E', roman: 'I⁶', role: 'Turnaround Step 2', tip: 'C/E (I⁶): E in the bass steps smoothly down a half step from F.' },
      { symbol: 'Dm→G', roman: 'ii→V', role: 'Turnaround Step 3', tip: 'Bass continues down to D (Dm · ii), then resolves into G (V).' },
      { symbol: 'G7', roman: 'V7', role: 'Tritone Magnet', tip: 'G7 (V7): F + B tritone magnet pulls irresistibly back to C Major in Bar 13!' },
      { symbol: 'C', roman: 'I', role: 'Tender Reprise', tip: 'Main theme returns softly in C Major (I).' },
      { symbol: 'C→F', roman: 'I→IV', role: 'Warm Swell', tip: 'C (I) opens into F (IV) for one last expressive swell to C5.' },
      { symbol: 'G7', roman: 'V7', role: 'Closing Pull', tip: 'G7 (V7): B + F magnet gently prepares the final home chord.' },
      { symbol: 'C', roman: 'I', role: 'Final Home', tip: 'Peaceful Authentic Cadence (V7 → I): let the final C Major ring softly.' },
    ],
  },
  burgmuller_arabesque: {
    overview: 'Dramatic A Minor 2/4 etude showcasing the Harmonic Minor leading tone (G♯ in E7 → Am) and a bright modulation to the Relative Major (C Major) in Bars 9–12.',
    concepts: [
      { unitId: 'L3U3', label: 'E7 → Am Magnet', why: 'G♯ in E7 (V7) is a half-step magnet pulling sharply into A Minor (i).' },
      { unitId: 'L3U2', label: 'Minor vs Relative Major', why: 'Bars 1–8 are fiery A Minor (i); Bars 9–10 burst into bright C Major (III)!' },
      { unitId: 'L2U4', label: 'Staccato LH Balance', why: 'Crisp, light pizzicato LH chords let the 16th-note RH motifs sparkle.' },
      { unitId: 'L4U1', label: 'Dominant Resolution', why: 'Hear how Dm (iv) → E7 (V7) → Am (i) creates classic minor-key drama.' },
    ],
    sections: [
      { title: 'A Minor Vamp & 16th Motif (i)', summary: 'Two bars of crisp staccato A Minor (i) chords set a pulsing groove before the iconic A–B–C–B–A–E 16th-note motif leaps in.' },
      { title: 'Harmonic Minor Cadence (i → iv → V7 → i)', summary: 'Bar 6 introduces Dm (iv) → E7 (V7) with the spicy G♯ leading tone — hear how sharply G♯ pulls home to A Minor in Bar 7–8!' },
      { title: 'Relative Major Burst (III → VII → i → V7)', summary: 'Bar 9 shifts brightly into C Major (the Relative Major of A Minor, sharing all white keys!) before G7 and E7 swing you dramatically back to A Minor.' },
      { title: 'Fiery Reprise & Staccato Finale (i → iv → V7 → i)', summary: 'Full-speed return of the A Minor motif driving through Dm (iv) → E7 (V7) into a crisp staccato A Minor chord.' },
    ],
    bars: [
      { symbol: 'Am', roman: 'i', role: 'Minor Pulse', tip: 'A Minor (i): crisp staccato LH vamp establishes the fiery 2/4 pulse.' },
      { symbol: 'Am', roman: 'i', role: 'Minor Pulse', tip: 'A Minor (i): keep the bounce light and springy — coiled energy before RH enters!' },
      { symbol: 'Am', roman: 'i', role: 'Arabesque Motif', tip: 'A Minor (i): crisp 16th-note turn (A–B–C–B–A) leaping up a 5th to E5.' },
      { symbol: 'Am', roman: 'i', role: 'Motif Repeat', tip: 'A Minor (i): repeating the motif builds tension before the rising run.' },
      { symbol: 'Am', roman: 'i', role: 'Rising Scale', tip: 'A Minor (i): A–B–C–D–E scale surge launching toward the phrase peak.' },
      { symbol: 'Dm→E7', roman: 'iv→V7', role: 'Harmonic Minor', tip: 'Dm (iv) → E7 (V7): spot the G♯ accidental! That harmonic-minor magnet pulls hard to A.' },
      { symbol: 'Am', roman: 'i', role: 'Resolution', tip: 'A Minor (i): G♯ resolves cleanly up a half step to A4.' },
      { symbol: 'Am', roman: 'i', role: 'Cadence Stop', tip: 'Settled on A Minor (i) — ready for the bright Relative Major contrast!' },
      { symbol: 'C', roman: 'III', role: 'Relative Major', tip: 'C Major (III · Relative Major): same white keys as A Minor, suddenly sunny and bright!' },
      { symbol: 'G', roman: 'VII', role: 'Major Pull', tip: 'G Major (VII in Am, V of C): sparkling descending 16ths answering Bar 9.' },
      { symbol: 'Am', roman: 'i', role: 'Minor Return', tip: 'Back to A Minor (i): hear the instant mood shift from sunny C back to minor.' },
      { symbol: 'E7', roman: 'V7', role: 'Dramatic Half Cadence', tip: 'Bold E7 (V7) with G♯ in both hands — maximum tension before the reprise!' },
      { symbol: 'Am', roman: 'i', role: 'Fiery Reprise', tip: 'A Minor (i): main 16th-note motif bursts back at full energy.' },
      { symbol: 'Dm', roman: 'iv', role: 'Minor Lift', tip: 'D Minor (iv): darker subdominant peak on high F5 cascading downward.' },
      { symbol: 'E7', roman: 'V7', role: 'Final Magnet', tip: 'E7 (V7): G♯–B–E outlines the dominant chord pulling straight into the finale.' },
      { symbol: 'Am', roman: 'i', role: 'Final Home', tip: 'Crisp staccato Authentic Cadence (V7 → i) in A Minor!' },
    ],
  },
  midnight_blues_c: {
    overview: 'Classic 12-Bar Blues in C (I7 – IV7 – I7 – V7 – IV7 – I7): every chord becomes a soulful Dominant 7th while the right hand slides the minor "blue 3rd" (E♭) into the major 3rd (E)!',
    concepts: [
      { unitId: 'L1U2', label: '3 Core Chord Jobs (I–IV–V)', why: 'The entire 12-Bar Blues is just C7 (I7), F7 (IV7), and G7 (V7)!' },
      { unitId: 'L3U1', label: 'Dominant 7th Color', why: 'Adding the flat 7th (B♭ on C7, E♭ on F7) gives blues its unmistakable grit.' },
      { unitId: 'L2U2', label: 'Walking Boogie Bass', why: 'LH walks C–E–G–A–B♭–A–G–E so the groove never stops moving.' },
      { unitId: 'L3U3', label: 'Blue-Note Tension', why: 'Sliding E♭ → E (and A♭ → A on F7) creates expressive blues vocal bends on piano.' },
    ],
    sections: [
      { title: 'Bars 1–4 · Home Groove (I7: C7)', summary: 'Four bars of C7 (I7) with a classic walking boogie LH bass (1–3–5–6–♭7–6–5–3) and E♭→E blue-note riffs on top.' },
      { title: 'Bars 5–8 · Lift to IV7 & Return (F7 → C7)', summary: 'Bars 5–6 lift up to F7 (IV7) with the exact same boogie pattern transposed to F, then Bars 7–8 settle smoothly back to C7 (I7).' },
      { title: 'Bars 9–12 · The Blues Turnaround (V7 → IV7 → I7 → V7)', summary: 'Classic blues climax: G7 (V7) steps down to F7 (IV7), resolves to C7 (I7), and hits G7 (V7) in Bar 12 to loop cleanly back to Bar 1!' },
    ],
    bars: [
      { symbol: 'C7', roman: 'I7', role: 'Blues Home', tip: 'C7 (I7): slide E♭ → E on beat 2 while LH walks C–E–G–A!' },
      { symbol: 'C7', roman: 'I7', role: 'Flat-7 Walk', tip: 'LH hits B♭ (the blues ♭7!) on beat 1 and walks right back down.' },
      { symbol: 'C7', roman: 'I7', role: 'Blue Peak', tip: 'RH climbs to high C5 → B♭4 (♭7) → G4 over steady C–E–G–A bass.' },
      { symbol: 'C7', roman: 'I7', role: 'Prep IV7', tip: 'Settles on C4 while the walking bass pulls you toward F7 next bar.' },
      { symbol: 'F7', roman: 'IV7', role: 'Blues Lift', tip: 'F7 (IV7): same boogie shape moved up to F! Hear the A♭ → A blue slide.' },
      { symbol: 'F7', roman: 'IV7', role: 'IV7 Flat-7', tip: 'LH touches E♭ (the ♭7 of F7) while RH leans on B♭4 → A4.' },
      { symbol: 'C7', roman: 'I7', role: 'Return Home', tip: 'Back to C7 (I7): familiar opening riff returns like an old friend.' },
      { symbol: 'C7', roman: 'I7', role: 'Climb to V7', tip: 'RH climbs G → B♭ → C5 building energy for the G7 climax!' },
      { symbol: 'G7', roman: 'V7', role: 'Blues Climax', tip: 'G7 (V7): maximum blues tension! LH walks G–B–D–F (the dominant 7th).' },
      { symbol: 'F7', roman: 'IV7', role: 'Step Down', tip: 'F7 (IV7): classic blues V7 → IV7 step-down before heading home.' },
      { symbol: 'C7', roman: 'I7', role: 'Home Landing', tip: 'C7 (I7): crisp blue-note riff lands squarely back on C4.' },
      { symbol: 'C7→G7', roman: 'I7→V7', role: 'Turnaround', tip: 'Blues Turnaround: C7 → G7 pulls you right back into Bar 1 for another chorus!' },
    ],
  },
  beethoven_fur_elise: {
    overview: 'Beethoven’s A Minor masterpiece blends Harmonic Minor (G♯ leading tone in E7 → Am), flowing broken-chord LH arpeggios, and a sudden warm burst into the Relative Major (C → G) in Bars 9–10.',
    concepts: [
      { unitId: 'L3U1', label: 'A Harmonic Minor (G♯)', why: 'Listen for the G♯ accidental in E7 pulling sharply back to A Minor.' },
      { unitId: 'L2U3', label: 'Broken-Chord LH Arpeggios', why: 'LH rolls A–E–A and E–E–G♯ like a harp underneath the singing right hand.' },
      { unitId: 'L3U3', label: 'E7 → Am Magnet', why: 'Every phrase hinges on the dominant E7 (V7) resolving cleanly into Am (i).' },
      { unitId: 'L2U5', label: 'Graceful 3-Beat Pulse', why: 'Keep the 3-beat sway smooth and unhurried so both hands pass the arpeggio seamlessly.' },
    ],
    sections: [
      { title: 'Iconic E–D♯–E Motif (i → V7 → i)', summary: 'The chromatic neighbor D♯5 ornaments E5 before dropping into rolling A Minor (i) → E7 (V7) → A Minor (i) arpeggios.' },
      { title: 'Answering Phrase & Relative Major Lift (i → V7 → i → III)', summary: 'Same motif resolves warmly to A Minor in Bar 7, then Bar 8 pivots into sunny C Major (III — the Relative Major!).' },
      { title: 'Relative Major Bridge (III → VII → i → V7)', summary: 'Bars 9–11 cascade down C → G → Am → E7 with singing octave-and-sixth leaps, pausing on E7 to bring the motif back!' },
      { title: 'Tender Reprise & A Minor Close (i → V7 → i)', summary: 'The gentle arpeggio answers one last time and settles peacefully on a full A Minor (i) chord.' },
    ],
    bars: [
      { symbol: 'E7', roman: 'V', role: 'Chromatic Motif', tip: 'D♯5 is a half-step lower neighbor teasing E5 — keep fingers 5 & 4 feather-light!' },
      { symbol: 'Am', roman: 'i', role: 'Minor Home', tip: 'A Minor (i): LH rolls A2–E3–A3 and hands the arpeggio seamlessly up to RH C4–E4–A4.' },
      { symbol: 'E7', roman: 'V7', role: 'Harmonic Magnet', tip: 'E7 (V7): spot G♯ in both hands! That harmonic-minor leading tone pulls toward A.' },
      { symbol: 'Am', roman: 'i', role: 'Resolution', tip: 'A Minor (i): resolves cleanly to C5 before launching the E–D♯–E motif again.' },
      { symbol: 'E7', roman: 'V', role: 'Motif Repeat', tip: 'Second E–D♯–E wave — shape it slightly softer like a gentle echo.' },
      { symbol: 'Am', roman: 'i', role: 'Arpeggio Hand-Off', tip: 'Smooth LH A–E–A passing straight into RH C–E–A–B.' },
      { symbol: 'E7→Am', roman: 'V7→i', role: 'Cadence Close', tip: 'Authentic Cadence (V7 → i): E7 resolves to settled A Minor on beat 2.5.' },
      { symbol: 'C', roman: 'III', role: 'Relative Major', tip: 'Stepwise climb B–C–D–E opens into bright C Major (III — Relative Major of Am!).' },
      { symbol: 'G', roman: 'VII', role: 'Sunny Bridge', tip: 'G Major (VII in Am, V of C): soaring G4 → F5 leap cascades gently down.' },
      { symbol: 'Am', roman: 'i', role: 'Return to Minor', tip: 'A Minor (i): sequence steps one note lower (F4 → E5 → D5 → C5).' },
      { symbol: 'E7', roman: 'V7', role: 'Dominant Pause', tip: 'E7 (V7): lands on B4 over E–E–G♯ bass, building quiet suspense.' },
      { symbol: 'E7', roman: 'V', role: 'Motif Return', tip: 'Playful E–D♯–E returns directly out of the E7 dominant tension!' },
      { symbol: 'Am', roman: 'i', role: 'Reprise Home', tip: 'Tender return to A Minor (i) arpeggio.' },
      { symbol: 'E7', roman: 'V7', role: 'Final Lift', tip: 'Warm E7 (V7) preparing the closing cadence.' },
      { symbol: 'E7→Am', roman: 'V7→i', role: 'Cadence Resolve', tip: 'C5 → B4 → A4 resolves gracefully over E7 → Am.' },
      { symbol: 'Am', roman: 'i', role: 'Final Rest', tip: 'Complete A Minor (i) chord — let it bloom and fade cleanly.' },
    ],
  },
  bach_prelude_c: {
    overview: 'Every single bar of Bach’s Prelude in C Major (BWV 846) is ONE arpeggiated chord moving by ultra-smooth voice leading — the ultimate proof that classical reading and modern chord theory are the exact same language!',
    concepts: [
      { unitId: 'L2U3', label: 'Broken-Chord Pattern', why: 'Once your hands learn the 1-bar arpeggio shape, reading all 16 bars is pure chord shapes!' },
      { unitId: 'L1U4', label: 'Smooth Voice Leading', why: 'Almost every bar changes just 1 or 2 notes while holding shared pedal tones.' },
      { unitId: 'L3U1', label: '7th & Diminished Colors', why: 'Bach flows effortlessly through Dm7/C, G7/B, Cmaj7/B, Am7, D7, and B°7/F.' },
      { unitId: 'L4U1', label: 'ii–V–I & Circle of 5ths', why: 'Bars 9–11 (Am7 → D7 → G) are a textbook ii–V–I modulation to G Major!' },
    ],
    sections: [
      { title: 'Bars 1–4 · Pedal-Tone Opening (I → ii7/I → V7/7 → I)', summary: 'C stays anchored in the bass for Bars 1–2 (C → Dm7/C), dips half a step to B for G7/B, and glides right back to C!' },
      { title: 'Bars 5–8 · Secondary Dominant Glow (vi/C → V7/V → V⁶ → Imaj7)', summary: 'C → Am/C → D7/C introduces F♯ (the V/V magnet pulling toward G Major!) resolving into G/B and shimmering Cmaj7/B.' },
      { title: 'Bars 9–12 · Textbook ii–V–I in G + Diminished Twist', summary: 'Am7 → D7 → G is a pure jazz/classical ii–V–I! Then Bar 12 adds a mysterious C♯°7/G diminished chord.' },
      { title: 'Bars 13–16 · Descending Bass Homeward (Dm/F → B°7/F → C/E → Fmaj7/E)', summary: 'Hear the slow stepwise bass descent G → F → E guiding the harmony gently back toward C Major.' },
    ],
    bars: [
      { symbol: 'C', roman: 'I', role: 'Pure Home', tip: 'C Major (I): C–E–G–C–E arpeggio sets the tranquil, harp-like template.' },
      { symbol: 'Dm7/C', roman: 'ii4/2', role: 'Pedal Tension', tip: 'Dm7 over C bass: holding C underneath Dm7 creates delicious, warm friction!' },
      { symbol: 'G7/B', roman: 'V6/5', role: 'Half-Step Drop', tip: 'Bass drops a half step C → B (G7/B): F + B tritone pulls straight back to C!' },
      { symbol: 'C', roman: 'I', role: 'Home Return', tip: 'Resolves seamlessly back to C Major (I) — notice how tiny each finger move was.' },
      { symbol: 'Am/C', roman: 'vi⁶', role: 'Soaring Lift', tip: 'Am/C: bass stays on C while RH opens up to high A5 — pure shared-note magic!' },
      { symbol: 'D7/C', roman: 'V4/2/V', role: 'Secondary Dom', tip: 'D7/C: F♯ enters! This secondary dominant (V/V) pulls your ear toward G Major.' },
      { symbol: 'G/B', roman: 'V⁶', role: 'G Major Arrival', tip: 'C in the bass steps down to B, resolving D7/C cleanly into bright G/B!' },
      { symbol: 'Cmaj7/B', roman: 'Imaj4/2', role: 'Lush Maj7', tip: 'Cmaj7/B: holding B under C–E–G creates a dreamy major-7th shimmer.' },
      { symbol: 'Am7', roman: 'ii7 (of G)', role: 'ii–V–I Start', tip: 'Am7: starts a textbook ii7 → V7 → I cadence into G Major!' },
      { symbol: 'D7', roman: 'V7/V', role: 'Dominant Pull', tip: 'D7: F♯ + C tritone pulls unmistakably into G Major next bar.' },
      { symbol: 'G', roman: 'V', role: 'Cadence in G', tip: 'G Major: arrives warmly at the dominant key center (middle of the journey).' },
      { symbol: 'C♯°7/G', roman: 'vii°7/ii', role: 'Diminished Color', tip: 'C♯°7 over G bass: eerie, symmetrical diminished 7th pulling smoothly into Dm!' },
      { symbol: 'Dm/F', roman: 'ii⁶', role: 'Minor Warmth', tip: 'Dm/F: bass steps down G → F, resolving the diminished tension warmly.' },
      { symbol: 'B°7/F', roman: 'vii°4/3', role: 'Magnet Tension', tip: 'B°7/F (A♭ + B): bittersweet diminished 7th pulling straight toward C/E!' },
      { symbol: 'C/E', roman: 'I⁶', role: 'Stepwise Home', tip: 'C/E: bass steps down F → E into luminous 1st-inversion C Major.' },
      { symbol: 'Fmaj7/E', roman: 'IVmaj4/2', role: 'Glowing Close', tip: 'Fmaj7/E: holding E under F–A–C creates one of the warmest chords in Bach!' },
    ],
  },
};

function resolveUnitDay(courseUnits, unitId) {
  if (!Array.isArray(courseUnits)) return 1;
  const u = courseUnits.find(x => x.id === unitId);
  return u ? u.day : 1;
}

function parsePieceKeyObj(keyInput) {
  if (keyInput && typeof keyInput === 'object' && Number.isFinite(keyInput.root)) {
    return {
      root: ((Math.round(keyInput.root) % 12) + 12) % 12,
      mode: keyInput.mode === 'min' ? 'min' : 'maj',
      label: keyInput.label || 'C Major',
    };
  }
  const str = String(keyInput || 'C Major').trim();
  const m = str.match(/^([A-G])([#b♯♭]?)\s*(min|minor|m\b)?/i);
  const roots = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  if (!m) return { root: 0, mode: 'maj', label: str || 'C Major' };
  let r = roots[m[1].toUpperCase()] ?? 0;
  if (m[2] === '#' || m[2] === '♯') r = (r + 1) % 12;
  else if (m[2] === 'b' || m[2] === '♭') r = (r + 11) % 12;
  const isMin = !!m[3];
  return { root: r, mode: isMin ? 'min' : 'maj', label: str };
}

/**
 * Analyze any Repertoire piece (curated classical, uploaded .mid, or AI 4-bar drill)
 * into bar-by-bar Chord/Roman markers, section theory summaries, and clickable Course Unit links.
 */
export function analyzePieceTheory(piece, courseUnits = []) {
  const keyObj = parsePieceKeyObj(piece?.key);
  const beatsPerMeasure = Math.max(2, Math.min(6, Math.round(notationNum(piece?.beatsPerMeasure, 4))));
  const totalBars = Math.max(1, Math.round(notationNum(piece?.totalBars, 4)));
  const flat = useFlats(keyObj.root, keyObj.mode);

  const curated = piece?.id ? CURATED_PIECE_THEORY[piece.id] : null;
  if (curated) {
    const chordMarkers = curated.bars.slice(0, totalBars).map((b, idx) => ({
      bar: idx + 1,
      beat: idx * beatsPerMeasure,
      offsetInBar: 0,
      symbol: b.symbol,
      roman: b.roman,
      role: b.role,
      tip: b.tip,
      theoryOnly: true,
    }));
    const concepts = curated.concepts.map(c => ({
      ...c,
      day: resolveUnitDay(courseUnits, c.unitId),
    }));
    return {
      keyLabel: keyObj.label,
      overview: curated.overview,
      bars: curated.bars.slice(0, totalBars),
      sections: curated.sections,
      concepts,
      chordMarkers,
    };
  }

  // Practice Drills (Scales, Sight-Reading, Rhythm): avoid spurious stacked-chord labels on stepwise scale lines
  if (piece?.isPracticeDrill) {
    const cue = piece.audiateCue || piece.goal || 'Follow the 1–5 finger numbers above Treble and below Bass in Wait-Mode first.';
    const bars = Array.from({ length: totalBars }, (_, idx) => ({
      symbol: '',
      roman: '',
      role: 'Technique',
      tip: `Bar ${idx + 1}: ${cue}`,
    }));
    const parentUnit = Array.isArray(courseUnits) ? courseUnits.find(u => u.id === piece.unitId) : null;
    const concepts = parentUnit ? [{
      unitId: parentUnit.id,
      day: parentUnit.day,
      title: parentUnit.title,
      why: cue,
    }] : [];
    return {
      keyLabel: keyObj.label,
      overview: `${piece.title} (${keyObj.label}) — ${cue}`,
      bars,
      sections: [{ startBar: 1, endBar: totalBars, title: piece.title, summary: cue }],
      concepts,
      chordMarkers: [],
    };
  }

  // Dynamic theory analysis for ANY uploaded .mid or AI 4-bar micro-etude!
  const rawNotes = Array.isArray(piece?.notes) ? piece.notes : [];
  const bars = [];
  const chordMarkers = [];
  let has7th = false;
  let hasSlash = false;
  let hasMinorColor = keyObj.mode === 'min';
  let hasDominantV = false;
  let hasBrokenBass = false;

  for (let b = 1; b <= totalBars; b++) {
    const barNotes = rawNotes.filter(n => (n.bar || (Math.floor(n.beat / beatsPerMeasure) + 1)) === b);
    const midis = [...new Set(barNotes.map(n => Math.round(n.midi)))].sort((a, b2) => a - b2);
    const lhNotes = barNotes.filter(n => n.hand === 'lh');
    if (lhNotes.length >= 3) hasBrokenBass = true;

    let symbol = '';
    let roman = '';
    let role = '';
    let tip = `Bar ${b}: listen to how the left and right hands outline ${keyObj.label}.`;

    if (midis.length >= 2) {
      const ch = detectChord(midis, flat);
      if (ch) {
        symbol = ch.symbol;
        roman = getRomanNumeral(ch, keyObj);
        const jobObj = getChordJob(ch, keyObj);
        role = jobObj?.job || '';
        if (/7/.test(ch.q || '')) has7th = true;
        if (ch.slash) hasSlash = true;
        if (roman === 'V' || roman === 'V7') hasDominantV = true;
        if (roman === 'iv' || roman === 'bVI' || roman === 'bVII') hasMinorColor = true;
        tip = `Bar ${b} · ${symbol} (${roman}${role ? ` · ${role}` : ''}): ${jobObj?.tip || `Outlines ${symbol} in ${keyObj.label}.`}`;
      }
    }
    bars.push({ symbol, roman, role, tip });
    if (symbol || roman) {
      chordMarkers.push({
        bar: b,
        beat: (b - 1) * beatsPerMeasure,
        offsetInBar: 0,
        symbol,
        roman,
        role,
        tip,
        theoryOnly: true,
      });
    }
  }

  // Pick top 3-4 Course Theory Units that match what's actually inside this piece
  const conceptList = [];
  const addConcept = (unitId, label, why) => {
    if (conceptList.length >= 4 || conceptList.some(c => c.unitId === unitId)) return;
    conceptList.push({ unitId, day: resolveUnitDay(courseUnits, unitId), label, why });
  };
  if (beatsPerMeasure === 3) addConcept('L2U5', '3/4 Waltz Flow', 'This piece moves in a 3-beat waltz pulse.');
  if (has7th) addConcept('L3U1', 'Warm 7th Chords', 'Contains 4-note 7th chord harmonies for richer color.');
  if (hasSlash) addConcept('L2U3', 'Slash Chords & Walking Bass', 'Uses inverted bass notes for smoother left-hand motion.');
  if (hasMinorColor) addConcept('L3U2', 'Minor Emotional Color', 'Uses minor/borrowed harmonies for expressive tension.');
  if (hasDominantV) addConcept('L1U3', 'Half-Step Magnets (V → I)', 'Dominant tension pulls your ear naturally back to Home.');
  if (hasBrokenBass) addConcept('L2U2', 'LH Bass Patterns', 'Active left-hand accompaniment supports the melody.');
  if (keyObj.root !== 0) addConcept('L4U2', `${keyObj.label} Fluency`, `Practices reading and playing cleanly in ${keyObj.label}.`);
  addConcept('L1U2', '3 Chord Jobs (I–IV–V)', 'Spot Home, Journey, and Tension harmonies as you play.');
  addConcept('L1U4', 'Shared Notes', 'Look for common tones between bars so your hands glide smoothly.');

  // Build concise section summaries (4 bars per section)
  const sections = [];
  for (let start = 1; start <= totalBars; start += 4) {
    const end = Math.min(totalBars, start + 3);
    const sliceChords = bars.slice(start - 1, end).map(x => x.roman ? `${x.symbol} (${x.roman})` : x.symbol).filter(Boolean);
    const prog = sliceChords.length ? sliceChords.join(' → ') : keyObj.label;
    sections.push({
      title: `Bars ${start}–${end} Harmony`,
      summary: `Harmonic map: ${prog}. Follow the Roman numerals above the staff to feel how each bar pulls toward or rests at Home (${keyObj.label}).`,
    });
  }

  return {
    keyLabel: keyObj.label,
    overview: `Key of ${keyObj.label} (${beatsPerMeasure}/4) — watch the Roman numerals above each bar to connect the notes you're playing with their harmonic job.`,
    bars,
    sections,
    concepts: conceptList,
    chordMarkers,
  };
}

/**
 * Analyze any Song Builder song and return concrete clickable Course Theory Unit connections.
 */
export function analyzeSongTheoryLinks(song, courseUnits = []) {
  const bars = Array.isArray(song?.bars) ? song.bars : [];
  if (!bars.length) return [];
  const keyObj = parsePieceKeyObj(song?.key);
  const romans = bars.map(b => b.roman || '');
  const symbols = bars.map(b => b.symbol || '');
  const links = [];
  const addLink = (unitId, label, why) => {
    if (links.length >= 4 || links.some(x => x.unitId === unitId)) return;
    links.push({ unitId, day: resolveUnitDay(courseUnits, unitId), label, why });
  };

  // 1. Hit-Song Loop (I, V, vi, IV all present)
  const romSet = new Set(romans);
  if (romSet.has('I') && romSet.has('V') && romSet.has('vi') && romSet.has('IV')) {
    addLink('L2U1', 'Hit-Song Loop (I–V–vi–IV)', 'Uses the 4-chord pop backbone (Home → Tension → Emotional → Journey).');
  }

  // 2. Gospel / Pop Turnaround (IV -> I/3 slash bass OR classic IV -> I plagal turnaround)
  const slashExample = symbols.find(s => s.includes('/'));
  const hasPlagalTurnaround = bars.some((b, i) => i > 0 && b.roman === 'I' && bars[i - 1].roman === 'IV');
  if (slashExample) {
    const hasSlashTurnaround = bars.some((b, i) => i > 0 && b.symbol.includes('/') && bars[i - 1].roman === 'IV');
    if (hasSlashTurnaround) {
      addLink('L4U3', 'Gospel/Pop Turnaround', `Walks smoothly through ${slashExample} in the bass.`);
    }
    addLink('L2U3', 'Slash Chords & Walking Bass', `Uses ${slashExample} so the left hand glides by step.`);
  } else if (hasPlagalTurnaround) {
    addLink('L4U3', 'Gospel/Pop Turnaround (IV → I)', 'Walks smoothly from IV back to Home (I) — try adding the descending bass line!');
  }

  // 3. Jazz ii-V-I
  const hasIiVI = romans.some((r, i) => /^ii/.test(r) && /^V/.test(romans[i + 1] || '') && /^I($|maj)/.test(romans[i + 2] || ''));
  if (hasIiVI) {
    addLink('L4U1', 'Silky Jazz ii–V–I', 'Features a classic ii → V → I cadence that melts smoothly home.');
  }

  // 4. Borrowed minor (iv, bVII, bVI)
  const borrowedBar = bars.find(b => ['iv', 'bVII', 'bVI', 'bIII'].includes(b.roman));
  if (borrowedBar) {
    addLink('L3U2', 'Borrowed Minor Color', `Borrows ${borrowedBar.symbol} (${borrowedBar.roman}) for bittersweet emotional lift.`);
  }

  // 5. Secondary Dominant (V/vi, V/ii, V/V, V/IV, or non-diatonic dom7)
  const secDomBar = bars.find(b => /^V\//.test(b.roman || ''));
  if (secDomBar) {
    addLink('L3U3', 'Secondary Dominant Spice', `${secDomBar.symbol} (${secDomBar.roman}) acts as a magnetic pull into the next chord.`);
  }

  // 6. Warm 7th chords
  const seventhBar = bars.find(b => /(maj7|m7|dim7|7)$/.test(b.baseSymbol || b.symbol || ''));
  if (seventhBar) {
    addLink('L3U1', 'Warm 7th Chords', `Colors the progression with ${seventhBar.symbol} for lush 4-note warmth.`);
  }

  // 7. Sus / add9 colors
  const susBar = bars.find(b => /(sus|add9|9)/.test(b.baseSymbol || b.symbol || ''));
  if (susBar) {
    addLink('L3U5', 'Sus & Add9 Colors', `Uses ${susBar.symbol} to add shimmer and gentle suspension.`);
  }

  // 8. 3/4 Meter
  if (song?.beatsPerMeasure === 3) {
    addLink('L2U5', '3/4 Waltz Flow', 'Flows in 3/4 time — feel the warm 1-2-3 sway.');
  }

  // 9. Non-C key fluency
  if (keyObj.root !== 0) {
    addLink('L4U2', `${keyObj.label} Fluency`, `Great real-song workout for playing smoothly in ${keyObj.label}.`);
  }

  // Always fill up to 3 solid theory connections with foundational lessons
  addLink('L1U4', 'Shared-Note Voice Leading', 'Hold common notes between chords so your right hand barely jumps.');
  addLink('L1U2', '3 Chord Jobs (I–IV–V)', 'Hear how every bar plays Home, Journey, or Tension.');
  addLink('L1U3', 'Half-Step Magnets', 'Notice the half-step pulls that make chord changes feel inevitable.');

  return links.slice(0, 4);
}

const UNIT_KEY_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const UNIT_KEY_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Convert an interactive Course Unit's chord steps into a live Grand Staff Sheet Music score
 * (1 bar per step, smart single-hand vs two-hand clef split, chord symbols + Roman numerals).
 */
export function buildSheetScoreFromCourseUnit(unit) {
  const steps = Array.isArray(unit?.steps) ? unit.steps : [];
  const root = Number.isFinite(unit?.key?.root) ? ((Math.round(unit.key.root) % 12) + 12) % 12 : 0;
  const mode = unit?.key?.mode === 'min' ? 'min' : 'maj';
  const flat = useFlats(root, mode);
  const keyName = (flat ? UNIT_KEY_NAMES_FLAT : UNIT_KEY_NAMES_SHARP)[root] || 'C';
  const keyLabel = `${keyName} ${mode === 'min' ? 'Minor' : 'Major'}`;
  const keyObj = { root, mode, label: keyLabel };

  const beatsPerMeasure = 4;
  const notes = [];
  const chordMarkers = [];

  steps.forEach((step, idx) => {
    const barNum = idx + 1;
    const barStartBeat = idx * beatsPerMeasure;
    const rawMidis = Array.isArray(step?.suggestedNotes)
      ? step.suggestedNotes.filter(m => Number.isFinite(m)).map(m => Math.round(m)).sort((a, b) => a - b)
      : [];

    if (rawMidis.length > 0) {
      const explicitHand = step?.hand === 'rh' || step?.hand === 'lh' || step?.hand === 'both' ? step.hand : null;

      if (explicitHand === 'rh' || explicitHand === 'lh') {
        for (const midi of rawMidis) {
          notes.push({
            midi,
            beat: barStartBeat,
            dur: beatsPerMeasure,
            vel: explicitHand === 'lh' ? 72 : 86,
            hand: explicitHand,
            bar: barNum,
          });
        }
      } else if (explicitHand === 'both') {
        const lhUnder55 = rawMidis.filter(m => m < 55);
        const rhAt55Plus = rawMidis.filter(m => m >= 55);
        const useSplit55 = lhUnder55.length > 0 && rhAt55Plus.length > 0;
        rawMidis.forEach((midi, mIdx) => {
          let hand;
          if (rawMidis.length === 1) {
            hand = midi < 60 ? 'lh' : 'rh';
          } else if (useSplit55) {
            hand = midi < 55 ? 'lh' : 'rh';
          } else {
            // Keep lowest bass tone on LH and upper voicing on RH so neither staff collapses awkwardly
            hand = mIdx === 0 ? 'lh' : 'rh';
          }
          notes.push({
            midi,
            beat: barStartBeat,
            dur: beatsPerMeasure,
            vel: hand === 'lh' ? 72 : 86,
            hand,
            bar: barNum,
          });
        });
      } else {
        const span = rawMidis[rawMidis.length - 1] - rawMidis[0];
        const avg = rawMidis.reduce((s, m) => s + m, 0) / rawMidis.length;
        const singleHand = rawMidis.length <= 4 && span <= 12;
        const singleHandClef = avg >= 58 ? 'rh' : 'lh';

        for (const midi of rawMidis) {
          const hand = singleHand ? singleHandClef : (midi < 60 ? 'lh' : 'rh');
          notes.push({
            midi,
            beat: barStartBeat,
            dur: beatsPerMeasure,
            vel: hand === 'lh' ? 72 : 86,
            hand,
            bar: barNum,
          });
        }
      }
    }

    const detected = rawMidis.length >= 2 ? detectChord(rawMidis, flat) : null;
    const roman = detected ? (getRomanNumeral(detected, keyObj) || '') : '';
    const symbol = String(step?.sheetLabel || step?.targetChord || detected?.symbol || `Step ${barNum}`).trim();
    chordMarkers.push({
      bar: barNum,
      beat: barStartBeat,
      offsetInBar: 0,
      symbol,
      roman,
      songBarIdx: idx,
    });
  });

  notes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
  return {
    id: `unit_sheet_${unit?.id || 'L1U1'}`,
    title: unit?.title || 'Course Unit',
    key: keyLabel,
    bpm: 88,
    beatsPerMeasure,
    timeSig: '4/4',
    totalBars: Math.max(1, steps.length),
    notes,
    chordMarkers,
  };
}

// ============================================================================
// Compact Offline Single-Staff & Rhythm-Strip SVG Renderers (Music Theory Lab)
// ============================================================================

function notationResolveSingleNote(item, keySig) {
  const raw = typeof item === 'number' ? { midi: item } : (item && typeof item === 'object' ? item : { midi: 60 });
  const base = midiToStaffNote(raw.midi !== undefined ? raw.midi : 60, keySig);
  let letter = base.letter;
  let letterIdx = base.letterIdx;
  let octave = base.octave;
  let accidental = base.accidental;

  if (typeof raw.letterOverride === 'string') {
    const cleanLetter = raw.letterOverride.trim().toUpperCase().slice(0, 1);
    const idx = NOTATION_LETTERS.indexOf(cleanLetter);
    if (idx >= 0) {
      letter = cleanLetter;
      letterIdx = idx;
    }
  }
  if (typeof raw.octaveOverride === 'number' && Number.isFinite(raw.octaveOverride)) {
    octave = Math.max(1, Math.min(7, Math.round(raw.octaveOverride)));
  }
  if (raw.accOverride !== undefined && raw.accOverride !== null) {
    if (raw.accOverride === 'sharp' || raw.accOverride === '#' || raw.accOverride === '♯' || raw.accOverride === 1) {
      accidental = 1;
    } else if (raw.accOverride === 'flat' || raw.accOverride === 'b' || raw.accOverride === '♭' || raw.accOverride === -1) {
      accidental = -1;
    } else if (raw.accOverride === 'natural' || raw.accOverride === 'n' || raw.accOverride === '♮' || raw.accOverride === 0) {
      accidental = 0;
    }
  }

  const diatonicStep = octave * 7 + letterIdx;
  const accStr = accidental === 1 ? '♯' : (accidental === -1 ? '♭' : '');
  const forceAccSymbol = raw.accOverride === 'natural' || raw.accOverride === '♮' || raw.accOverride === 'n'
    ? '♮'
    : (raw.accOverride === 'sharp' || raw.accOverride === '#' || raw.accOverride === '♯'
      ? '♯'
      : (raw.accOverride === 'flat' || raw.accOverride === 'b' || raw.accOverride === '♭' ? '♭' : null));

  return {
    midi: base.midi,
    letter,
    letterIdx,
    octave,
    diatonicStep,
    accidental,
    forceAccSymbol,
    dur: notationNum(raw.dur, 1),
    color: typeof raw.color === 'string' && raw.color ? raw.color : 'currentColor',
    label: typeof raw.label === 'string' ? raw.label : `${letter}${accStr}${octave}`,
    shortLabel: `${letter}${accStr}`,
    beat: raw.beat,
  };
}

/**
 * Render a compact single-staff SVG (treble or bass clef) for note reading,
 * key signatures, intervals, scales, and chords. 100% offline, zero Plane-1 Unicode clefs.
 */
export function renderSingleStaffSvg(opts = {}) {
  const clef = opts.clef === 'bass' ? 'bass' : 'treble';
  const hand = clef === 'bass' ? 'lh' : 'rh';
  const keySig = parseKeySignature(opts.keySig || 'C Major');
  const rawNotes = Array.isArray(opts.notes) ? opts.notes : [];
  const mode = opts.mode || (rawNotes.length === 0 ? 'keysig' : 'melodic');
  const isChord = mode === 'chord' || mode === 'harmonic';
  const showLabels = !!opts.showLabels;

  const width = Math.max(200, Math.round(notationNum(opts.width, rawNotes.length > 5 && !isChord ? 310 : 260)));
  const height = Math.max(96, Math.round(notationNum(opts.height, showLabels ? 124 : 112)));
  const lineGap = 8;
  const halfStep = lineGap / 2;
  const staffTop = Math.round((height - lineGap * 4) / 2) - (showLabels ? 4 : 0);
  const staffBottom = staffTop + lineGap * 4;
  const geom = { lineGap, trebleTop: staffTop, bassTop: staffTop };
  const topStep = clef === 'bass' ? 26 : 38;
  const midStep = clef === 'bass' ? 22 : 34;
  const stepToY = (step) => staffTop + (topStep - step) * halfStep;

  const x0 = 12;
  const xEnd = width - 12;
  const clefX = x0 + 16;
  const keySigX = clefX + 20;
  const accCount = Math.max(keySig.sharps, keySig.flats);
  const contentStart = keySigX + (accCount > 0 ? accCount * 8.5 + 14 : 12);

  const aria = notationEscapeXml(
    opts.ariaLabel || `${clef === 'bass' ? 'Bass' : 'Treble'} staff in ${keySig.label}`
  );

  let svg = `<svg viewBox="0 0 ${width} ${height}" class="w-full max-w-[320px] h-auto block mx-auto select-none" role="img" aria-label="${aria}">`;

  // Left & right barlines
  svg += `<line x1="${x0}" y1="${staffTop}" x2="${x0}" y2="${staffBottom}" stroke="currentColor" stroke-width="1.4" opacity="0.65" />`;
  svg += `<line x1="${(xEnd - 4).toFixed(1)}" y1="${staffTop}" x2="${(xEnd - 4).toFixed(1)}" y2="${staffBottom}" stroke="currentColor" stroke-width="1" opacity="0.55" />`;
  svg += `<line x1="${xEnd}" y1="${staffTop}" x2="${xEnd}" y2="${staffBottom}" stroke="currentColor" stroke-width="2.4" opacity="0.72" />`;

  // 5 crisp staff lines
  for (let i = 0; i < 5; i++) {
    const ly = staffTop + i * lineGap;
    svg += `<line x1="${x0}" y1="${ly}" x2="${xEnd}" y2="${ly}" stroke="currentColor" stroke-width="0.95" opacity="0.38" />`;
  }

  // Vector clef (zero Plane-1 Unicode glyph dependency)
  svg += clef === 'bass' ? renderBassClefSvg(clefX, staffTop) : renderTrebleClefSvg(clefX, staffTop);

  // Key Signature sharps or flats
  if (keySig.sharps > 0) {
    const steps = clef === 'bass' ? NOTATION_BASS_SHARP_STEPS : NOTATION_TREBLE_SHARP_STEPS;
    for (let i = 0; i < keySig.sharps && i < steps.length; i++) {
      const kx = keySigX + i * 8.2;
      const ky = stepToY(steps[i]);
      svg += `<text x="${kx.toFixed(1)}" y="${(ky + 4).toFixed(1)}" font-size="12" font-weight="700" fill="currentColor" opacity="0.88">♯</text>`;
    }
  } else if (keySig.flats > 0) {
    const steps = clef === 'bass' ? NOTATION_BASS_FLAT_STEPS : NOTATION_TREBLE_FLAT_STEPS;
    for (let i = 0; i < keySig.flats && i < steps.length; i++) {
      const kx = keySigX + i * 8.2;
      const ky = stepToY(steps[i]);
      svg += `<text x="${kx.toFixed(1)}" y="${(ky + 4).toFixed(1)}" font-size="12.5" font-weight="700" fill="currentColor" opacity="0.88">♭</text>`;
    }
  }

  if (mode !== 'keysig' && rawNotes.length > 0) {
    const resolved = rawNotes.map(n => notationResolveSingleNote(n, keySig));
    const usableW = Math.max(40, xEnd - 18 - contentStart);
    const activeAccByStep = {};

    const getAccSymbol = (n) => {
      if (n.forceAccSymbol) {
        activeAccByStep[n.diatonicStep] = n.accidental;
        return n.forceAccSymbol;
      }
      const keyAcc = keySig.accByLetter[n.letter] || 0;
      const prevAcc = activeAccByStep[n.diatonicStep] !== undefined ? activeAccByStep[n.diatonicStep] : keyAcc;
      if (n.accidental !== prevAcc) {
        activeAccByStep[n.diatonicStep] = n.accidental;
        if (n.accidental === 1) return '♯';
        if (n.accidental === -1) return '♭';
        return '♮';
      }
      return '';
    };

    if (isChord) {
      const sorted = [...resolved].sort((a, b) => a.diatonicStep - b.diatonicStep);
      const baseX = contentStart + usableW * 0.5;
      const avgStep = sorted.reduce((s, n) => s + n.diatonicStep, 0) / sorted.length;
      const stemUp = avgStep < midStep;
      const durInfo = classifyNoteDuration(sorted[0].dur);

      // Offset adjacent 2nds horizontally so noteheads never overlap
      let prevStep = null;
      let prevOffset = false;
      const positioned = sorted.map((n) => {
        const isSecond = prevStep !== null && (n.diatonicStep - prevStep) === 1 && !prevOffset;
        prevStep = n.diatonicStep;
        prevOffset = isSecond;
        const dx = isSecond ? (stemUp ? 8.8 : -8.8) : 0;
        return { ...n, x: baseX + dx, y: stepToY(n.diatonicStep), accSym: getAccSymbol(n) };
      });

      // Shared chord stem
      if (durInfo.stem) {
        const minY = Math.min(...positioned.map(p => p.y));
        const maxY = Math.max(...positioned.map(p => p.y));
        const stemX = stemUp ? baseX + 4.8 : baseX - 4.8;
        const y1 = stemUp ? maxY - 1 : minY + 1;
        const y2 = stemUp ? minY - 24 : maxY + 24;
        svg += `<line x1="${stemX.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${stemX.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${notationEscapeXml(positioned[0].color)}" stroke-width="1.4" />`;
      }

      // Draw ledger lines, accidentals (staggered if multiple), and noteheads
      let accLane = 0;
      for (const p of positioned) {
        svg += renderLedgerLinesSvg(p.x, p.diatonicStep, hand, geom);
        if (p.accSym) {
          const ax = baseX - 16 - accLane * 8.5;
          accLane = (accLane + 1) % 2;
          svg += `<text x="${ax.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" font-size="12.5" font-weight="700" fill="${notationEscapeXml(p.color)}">${p.accSym}</text>`;
        }
        const fillAttr = durInfo.hollow ? 'var(--card, #ffffff)' : notationEscapeXml(p.color);
        svg += `<ellipse cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" rx="5.2" ry="3.7" transform="rotate(-18 ${p.x.toFixed(1)} ${p.y.toFixed(1)})" fill="${fillAttr}" stroke="${notationEscapeXml(p.color)}" stroke-width="${durInfo.hollow ? '1.7' : '0.9'}" />`;
        if (durInfo.dots > 0) {
          const dotY = (p.diatonicStep % 2 === 0) ? p.y - 2.5 : p.y;
          svg += `<circle cx="${(p.x + 9).toFixed(1)}" cy="${dotY.toFixed(1)}" r="1.7" fill="${notationEscapeXml(p.color)}" />`;
        }
      }
      if (showLabels) {
        const labelStr = positioned.map(p => p.shortLabel).join(' · ');
        svg += `<text x="${baseX.toFixed(1)}" y="${(height - 7).toFixed(1)}" font-size="10" font-weight="700" text-anchor="middle" font-family="ui-monospace,monospace" fill="var(--muted-foreground)">${notationEscapeXml(labelStr)}</text>`;
      }
    } else {
      const count = resolved.length;
      const stepX = count === 1 ? 0 : usableW / (count + 0.4);
      resolved.forEach((n, idx) => {
        const nx = count === 1
          ? contentStart + usableW * 0.48
          : contentStart + stepX * (idx + 0.7);
        const ny = stepToY(n.diatonicStep);
        const durInfo = classifyNoteDuration(n.dur);
        const stemUp = n.diatonicStep < midStep;
        const accSym = getAccSymbol(n);
        const col = notationEscapeXml(n.color);

        svg += renderLedgerLinesSvg(nx, n.diatonicStep, hand, geom);
        if (accSym) {
          svg += `<text x="${(nx - 14.5).toFixed(1)}" y="${(ny + 4).toFixed(1)}" font-size="12.5" font-weight="700" fill="${col}">${accSym}</text>`;
        }
        if (durInfo.stem) {
          const stemX = stemUp ? nx + 4.8 : nx - 4.8;
          const stemY2 = stemUp ? ny - 24 : ny + 24;
          svg += `<line x1="${stemX.toFixed(1)}" y1="${ny.toFixed(1)}" x2="${stemX.toFixed(1)}" y2="${stemY2.toFixed(1)}" stroke="${col}" stroke-width="1.35" />`;
          for (let f = 0; f < durInfo.flags; f++) {
            const fy = stemUp ? stemY2 + f * 5 : stemY2 - f * 5;
            const d = stemUp
              ? `M ${stemX.toFixed(1)} ${fy.toFixed(1)} C ${(stemX + 7).toFixed(1)} ${(fy + 3).toFixed(1)}, ${(stemX + 7).toFixed(1)} ${(fy + 9).toFixed(1)}, ${(stemX + 2.5).toFixed(1)} ${(fy + 13).toFixed(1)}`
              : `M ${stemX.toFixed(1)} ${fy.toFixed(1)} C ${(stemX + 7).toFixed(1)} ${(fy - 3).toFixed(1)}, ${(stemX + 7).toFixed(1)} ${(fy - 9).toFixed(1)}, ${(stemX + 2.5).toFixed(1)} ${(fy - 13).toFixed(1)}`;
            svg += `<path d="${d}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round" />`;
          }
        }
        const fillAttr = durInfo.hollow ? 'var(--card, #ffffff)' : col;
        svg += `<ellipse cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" rx="5.2" ry="3.7" transform="rotate(-18 ${nx.toFixed(1)} ${ny.toFixed(1)})" fill="${fillAttr}" stroke="${col}" stroke-width="${durInfo.hollow ? '1.7' : '0.9'}" />`;
        if (durInfo.dots > 0) {
          const dotY = (n.diatonicStep % 2 === 0) ? ny - 2.5 : ny;
          svg += `<circle cx="${(nx + 9).toFixed(1)}" cy="${dotY.toFixed(1)}" r="1.7" fill="${col}" />`;
        }
        if (showLabels) {
          svg += `<text x="${nx.toFixed(1)}" y="${(height - 7).toFixed(1)}" font-size="9.5" font-weight="700" text-anchor="middle" font-family="ui-monospace,monospace" fill="var(--muted-foreground)">${notationEscapeXml(n.label)}</text>`;
        }
      });
    }
  } else if (mode === 'keysig') {
    const countText = keySig.sharps > 0
      ? `${keySig.sharps} ${keySig.sharps === 1 ? 'Sharp' : 'Sharps'}`
      : (keySig.flats > 0 ? `${keySig.flats} ${keySig.flats === 1 ? 'Flat' : 'Flats'}` : 'No Sharps or Flats');
    if (showLabels) {
      svg += `<text x="${(width - 18).toFixed(1)}" y="${(staffBottom + 20).toFixed(1)}" font-size="10" font-weight="700" text-anchor="end" font-family="ui-monospace,monospace" fill="var(--muted-foreground)">${notationEscapeXml(countText)}</text>`;
    }
  }

  svg += '</svg>';
  return svg;
}

function notationRenderRestSvg(x, lineY, durBeats) {
  const d = notationNum(durBeats, 1);
  if (d >= 3.5) {
    // Whole rest hanging under line
    return `<rect x="${(x - 5.5).toFixed(1)}" y="${(lineY - 0.5).toFixed(1)}" width="11" height="4.5" rx="0.8" fill="currentColor" opacity="0.85" />`;
  }
  if (d >= 1.75) {
    // Half rest sitting on line
    return `<rect x="${(x - 5.5).toFixed(1)}" y="${(lineY - 5).toFixed(1)}" width="11" height="4.5" rx="0.8" fill="currentColor" opacity="0.85" />`;
  }
  if (d >= 0.75) {
    // Crisp quarter rest squiggle
    return `<path d="M ${(x - 2).toFixed(1)} ${(lineY - 12).toFixed(1)} L ${(x + 3).toFixed(1)} ${(lineY - 5).toFixed(1)} L ${(x - 2.5).toFixed(1)} ${(lineY + 1).toFixed(1)} C ${(x + 3.5).toFixed(1)} ${(lineY + 4).toFixed(1)}, ${(x + 2.5).toFixed(1)} ${(lineY + 11).toFixed(1)}, ${(x - 3).toFixed(1)} ${(lineY + 10).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" />`;
  }
  // Eighth rest
  return `<g opacity="0.85"><circle cx="${(x - 2.5).toFixed(1)}" cy="${(lineY - 4).toFixed(1)}" r="2" fill="currentColor" /><path d="M ${(x - 1).toFixed(1)} ${(lineY - 3).toFixed(1)} Q ${(x + 3).toFixed(1)} ${(lineY - 4).toFixed(1)} ${(x + 3.5).toFixed(1)} ${(lineY - 6).toFixed(1)} L ${(x - 1).toFixed(1)} ${(lineY + 9).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></g>`;
}

/**
 * Render a compact single-line rhythm strip SVG supporting 4/4, 3/4, 6/8,
 * beat-aligned notes, beamed eighths/sixteenths, dots, rests, ties, accents,
 * and triplet `3` brackets. 100% offline.
 */
export function renderRhythmStripSvg(opts = {}) {
  const timeSig = typeof opts.timeSig === 'string' && opts.timeSig.includes('/') ? opts.timeSig : '4/4';
  const [timeTop, timeBot] = timeSig.split('/');
  const defaultTotal = timeSig === '3/4' ? 3 : (timeSig === '6/8' ? 3 : 4);
  const totalBeats = Math.max(1, notationNum(opts.totalBeats, defaultTotal));
  const rawEvents = Array.isArray(opts.events) ? opts.events : [];
  const width = Math.max(240, Math.round(notationNum(opts.width, 300)));
  const height = Math.max(72, Math.round(notationNum(opts.height, 80)));

  const lineY = Math.round(height * 0.6);
  const x0 = 14;
  const xEnd = width - 14;
  const timeX = x0 + 14;
  const contentStart = timeX + 20;
  const contentEnd = xEnd - 16;
  const usableW = Math.max(80, contentEnd - contentStart);
  const beatToX = (b) => contentStart + (Math.max(0, Math.min(totalBeats, b)) / totalBeats) * usableW;

  const aria = notationEscapeXml(opts.ariaLabel || `Rhythm pattern in ${timeSig}`);
  let svg = `<svg viewBox="0 0 ${width} ${height}" class="w-full max-w-[320px] h-auto block mx-auto select-none" role="img" aria-label="${aria}">`;

  // Single rhythmic staff line & barlines
  svg += `<line x1="${x0}" y1="${lineY}" x2="${xEnd}" y2="${lineY}" stroke="currentColor" stroke-width="1.2" opacity="0.45" />`;
  svg += `<line x1="${x0}" y1="${lineY - 12}" x2="${x0}" y2="${lineY + 12}" stroke="currentColor" stroke-width="1.6" opacity="0.7" />`;
  svg += `<line x1="${(xEnd - 4).toFixed(1)}" y1="${lineY - 12}" x2="${(xEnd - 4).toFixed(1)}" y2="${lineY + 12}" stroke="currentColor" stroke-width="1" opacity="0.55" />`;
  svg += `<line x1="${xEnd}" y1="${lineY - 12}" x2="${xEnd}" y2="${lineY + 12}" stroke="currentColor" stroke-width="2.6" opacity="0.78" />`;

  // Time signature
  svg += `<text x="${timeX}" y="${lineY - 3}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.9">${notationEscapeXml(timeTop)}</text>`;
  svg += `<text x="${timeX}" y="${lineY + 12}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.9">${notationEscapeXml(timeBot)}</text>`;

  // Subtle beat-marker ticks along bottom (2 compound dotted-quarter pulses in 6/8)
  const beatStep = timeSig === '6/8' ? 1.5 : 1;
  for (let b = 0; b < totalBeats - 0.001; b += beatStep) {
    const bx = beatToX(b);
    svg += `<line x1="${bx.toFixed(1)}" y1="${lineY + 14}" x2="${bx.toFixed(1)}" y2="${lineY + 18}" stroke="currentColor" stroke-width="1" opacity="0.22" />`;
  }

  const events = rawEvents.map((ev, idx) => {
    const beat = notationNum(ev?.beat, idx);
    const dur = Math.max(0.125, notationNum(ev?.dur, 1));
    const cls = classifyNoteDuration(dur);
    const x = beatToX(beat);
    return {
      idx,
      beat,
      dur,
      x,
      isRest: !!ev?.isRest,
      accent: !!ev?.accent,
      tieToNext: !!ev?.tieToNext,
      tripletGroup: ev?.tripletGroup !== undefined && ev?.tripletGroup !== null ? ev.tripletGroup : null,
      cls,
      beamed: false,
    };
  });

  // Identify beam groups: consecutive non-rest eighth/sixteenth notes sharing a tripletGroup or same beat (or compound 6/8 half-bar)
  const beamGroups = [];
  const beatGroupSize = timeSig === '6/8' ? 1.5 : 1;
  let i = 0;
  while (i < events.length) {
    const cur = events[i];
    if (!cur.isRest && cur.cls.flags >= 1) {
      const grp = [cur];
      const baseBucket = Math.floor((cur.beat + 0.001) / beatGroupSize);
      let j = i + 1;
      while (j < events.length) {
        const nxt = events[j];
        if (nxt.isRest || nxt.cls.flags < 1) break;
        const sameTriplet = cur.tripletGroup !== null && nxt.tripletGroup === cur.tripletGroup;
        const sameBucket = cur.tripletGroup === null && nxt.tripletGroup === null
          && Math.floor((nxt.beat + 0.001) / beatGroupSize) === baseBucket;
        if (!sameTriplet && !sameBucket) break;
        grp.push(nxt);
        j++;
      }
      if (grp.length >= 2) {
        grp.forEach(n => { n.beamed = true; });
        beamGroups.push(grp);
      }
      i = j;
    } else {
      i++;
    }
  }

  const stemTopY = lineY - 26;

  // Render beams
  for (const grp of beamGroups) {
    const x1 = grp[0].x + 4.8;
    const x2 = grp[grp.length - 1].x + 4.8;
    svg += `<line x1="${x1.toFixed(1)}" y1="${stemTopY.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${stemTopY.toFixed(1)}" stroke="currentColor" stroke-width="3.2" stroke-linecap="butt" />`;
    // Secondary sixteenth beam where consecutive notes have 2 flags
    for (let k = 0; k < grp.length - 1; k++) {
      if (grp[k].cls.flags >= 2 && grp[k + 1].cls.flags >= 2) {
        const sx1 = grp[k].x + 4.8;
        const sx2 = grp[k + 1].x + 4.8;
        svg += `<line x1="${sx1.toFixed(1)}" y1="${(stemTopY + 5.2).toFixed(1)}" x2="${sx2.toFixed(1)}" y2="${(stemTopY + 5.2).toFixed(1)}" stroke="currentColor" stroke-width="2.6" />`;
      }
    }
  }

  // Render triplet `3` brackets
  const tripletMap = new Map();
  for (const ev of events) {
    if (ev.tripletGroup !== null) {
      if (!tripletMap.has(ev.tripletGroup)) tripletMap.set(ev.tripletGroup, []);
      tripletMap.get(ev.tripletGroup).push(ev);
    }
  }
  for (const [, grp] of tripletMap.entries()) {
    if (grp.length < 2) continue;
    const gx1 = grp[0].x;
    const gx2 = grp[grp.length - 1].x + 8;
    const gMid = (gx1 + gx2) / 2;
    const by = stemTopY - 8;
    svg += `<path d="M ${gx1.toFixed(1)} ${(by + 4).toFixed(1)} L ${gx1.toFixed(1)} ${by.toFixed(1)} L ${(gMid - 6).toFixed(1)} ${by.toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.8" />`;
    svg += `<path d="M ${(gMid + 6).toFixed(1)} ${by.toFixed(1)} L ${gx2.toFixed(1)} ${by.toFixed(1)} L ${gx2.toFixed(1)} ${(by + 4).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.8" />`;
    svg += `<text x="${gMid.toFixed(1)}" y="${(by + 3).toFixed(1)}" font-size="9.5" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="var(--primary)">3</text>`;
  }

  // Render notes, rests, ties, accents
  for (let idx = 0; idx < events.length; idx++) {
    const ev = events[idx];
    if (ev.isRest) {
      svg += notationRenderRestSvg(ev.x, lineY, ev.dur);
      continue;
    }

    const col = ev.accent ? 'var(--primary)' : 'currentColor';
    if (ev.cls.stem) {
      const sx = ev.x + 4.8;
      svg += `<line x1="${sx.toFixed(1)}" y1="${lineY.toFixed(1)}" x2="${sx.toFixed(1)}" y2="${stemTopY.toFixed(1)}" stroke="${col}" stroke-width="1.4" />`;
      if (!ev.beamed && ev.cls.flags > 0) {
        for (let f = 0; f < ev.cls.flags; f++) {
          const fy = stemTopY + f * 5;
          svg += `<path d="M ${sx.toFixed(1)} ${fy.toFixed(1)} C ${(sx + 7).toFixed(1)} ${(fy + 3).toFixed(1)}, ${(sx + 7).toFixed(1)} ${(fy + 9).toFixed(1)}, ${(sx + 2.5).toFixed(1)} ${(fy + 13).toFixed(1)}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round" />`;
        }
      }
    }

    const fillAttr = ev.cls.hollow ? 'var(--card, #ffffff)' : col;
    svg += `<ellipse cx="${ev.x.toFixed(1)}" cy="${lineY.toFixed(1)}" rx="5.1" ry="3.6" transform="rotate(-18 ${ev.x.toFixed(1)} ${lineY.toFixed(1)})" fill="${fillAttr}" stroke="${col}" stroke-width="${ev.cls.hollow ? '1.7' : '0.9'}" />`;

    if (ev.cls.dots > 0) {
      svg += `<circle cx="${(ev.x + 8.8).toFixed(1)}" cy="${(lineY - 2.5).toFixed(1)}" r="1.7" fill="${col}" />`;
    }

    if (ev.accent) {
      svg += `<path d="M ${(ev.x - 4).toFixed(1)} ${(lineY + 8).toFixed(1)} L ${(ev.x + 4).toFixed(1)} ${(lineY + 11).toFixed(1)} L ${(ev.x - 4).toFixed(1)} ${(lineY + 14).toFixed(1)}" fill="none" stroke="var(--primary)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    if (ev.tieToNext && idx + 1 < events.length && !events[idx + 1].isRest) {
      const nx = events[idx + 1].x;
      const midX = (ev.x + nx) / 2;
      svg += `<path d="M ${(ev.x + 3).toFixed(1)} ${(lineY + 5.5).toFixed(1)} Q ${midX.toFixed(1)} ${(lineY + 14.5).toFixed(1)} ${(nx - 3).toFixed(1)} ${(lineY + 5.5).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />`;
    }
  }

  svg += '</svg>';
  return svg;
}



