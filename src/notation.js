// ============================================================================
// KeySense Zero-Dependency Grand Staff Sheet Music Engraving Engine
// Pure SVG generator + live Wait/Flow/Song cursor sync (offline, zero-DOM build)
// ============================================================================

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
  if (d >= 0.35) return { kind: 'eighth', hollow: false, stem: true, dots: 0, flags: 1 };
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
  const barsPerSystem = Math.max(1, Math.min(4, Math.round(notationNum(opts.barsPerSystem, 4))));
  const systemWidth = Math.max(460, Math.round(notationNum(opts.systemWidth, 760)));
  const hand = opts.hand === 'lh' || opts.hand === 'rh' ? opts.hand : 'both';
  const cueMode = opts.cueMode === 'ghost' || opts.cueMode === 'memory' ? opts.cueMode : 'full';
  const keySig = parseKeySignature(score?.key);
  const chordMarkers = Array.isArray(score?.chordMarkers) ? score.chordMarkers : [];

  const hasChords = chordMarkers.length > 0;
  const geom = {
    lineGap: 8,
    trebleTop: hasChords ? 52 : 30,
    staffHeight: 32,
    staffGap: 44,
    get bassTop() { return this.trebleTop + this.staffHeight + this.staffGap; },
    get bassBottom() { return this.bassTop + this.staffHeight; },
    get systemHeight() { return this.bassBottom + (hasChords ? 44 : 32); },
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

  return {
    title: score?.title || '',
    keySig,
    beatsPerMeasure,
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

  const htmlParts = [];

  for (const sys of systems) {
    const w = geom.systemWidth;
    const h = geom.systemHeight;
    const x0 = geom.leftPad + 6;
    const xEnd = w - geom.rightPad;

    let svg = `<div class="sheet-system-wrap" data-sheet-system="${sys.sysIdx}" data-start-bar="${sys.startBar}" data-end-bar="${sys.endBar}">`;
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
      svg += `<text x="${tx}" y="${geom.trebleTop + 13}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">${beatsPerMeasure}</text>`;
      svg += `<text x="${tx}" y="${geom.trebleTop + 28}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">4</text>`;
      svg += `<text x="${tx}" y="${geom.bassTop + 13}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">${beatsPerMeasure}</text>`;
      svg += `<text x="${tx}" y="${geom.bassTop + 28}" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="currentColor" opacity="0.85">4</text>`;
    }

    // Render Each Bar: Bar Number, Barline, Chord Symbols, Beams & Notes
    for (let bIdx = 0; bIdx < sys.bars.length; bIdx++) {
      const bar = sys.bars[bIdx];
      const barRight = bar.x + bar.width;
      const isFinalBar = bar.barNum === layout.endBar;

      // Bar number above top-left of measure
      svg += `<text x="${(bar.x + 4).toFixed(1)}" y="${(geom.trebleTop - 10).toFixed(1)}" font-size="9.5" font-weight="700" font-family="ui-monospace,monospace" fill="var(--muted-foreground)" opacity="0.85">${bar.barNum}</text>`;

      // Chord Symbols & short lyric cues (Song Builder)
      const maxLyricChars = bar.chordMarkers.length >= 2 ? 12 : 22;
      for (const cm of bar.chordMarkers) {
        if (cm.symbol) {
          svg += `<text x="${cm.x.toFixed(1)}" y="${(geom.trebleTop - 32).toFixed(1)}" font-size="11.5" font-weight="800" font-family="ui-monospace,monospace" fill="var(--primary)">${notationEscapeXml(cm.symbol)}</text>`;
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

        svg += `</g>`;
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
