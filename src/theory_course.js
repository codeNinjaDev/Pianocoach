// ============================================================================
// KeySense Dedicated Music Theory Course, True Anki SM-2 Spaced Repetition
// & Practice Gym Engine (Pure, Zero-DOM Module for Node ESM & Single-IIFE)
// ============================================================================

import { pcName, midiName, useFlats } from './theory.js';
import { renderSingleStaffSvg, renderRhythmStripSvg } from './notation.js';
import { CIRCLE_OF_FIFTHS } from './jam_studio.js';
import { createEmptyTheoryState, sanitizeTheoryState } from './skill_profile.js';

const TC_MIN_MS = 60 * 1000;
const TC_HOUR_MS = 60 * TC_MIN_MS;
const TC_DAY_MS = 24 * TC_HOUR_MS;
const TC_MAX_INTERVAL_DAYS = 36500;
const TC_FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);

function tcClamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function tcRound2(v) {
  return Math.round(v * 100) / 100;
}

function tcShuffle(arr, rng = Math.random) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function tcPickOne(arr, rng = Math.random) {
  if (!arr.length) return null;
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function tcDateKey(nowMs = Date.now()) {
  const d = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ============================================================================
// Audio Plan Builders (Zero-Jitter SoundEngine.playTheoryAudio format)
// ============================================================================

function tcNoteAudio(midi, dur = 1.05) {
  return [{ timeSec: 0, notes: [midi], dur, vel: 0.86, stepIdx: 0 }];
}

function tcMelodyAudio(midis, stepSec = 0.44, dur = 0.56) {
  return midis.map((m, idx) => ({
    timeSec: tcRound2(idx * stepSec),
    notes: Array.isArray(m) ? m : [m],
    dur: idx === midis.length - 1 ? Math.max(dur, 0.95) : dur,
    vel: 0.85,
    stepIdx: idx,
  }));
}

function tcIntervalAudio(rootMidi, semis, harmonic = false) {
  const top = rootMidi + semis;
  if (harmonic) {
    return [{ timeSec: 0, notes: [rootMidi, top], strum: 0, dur: 1.35, vel: 0.85, stepIdx: 0 }];
  }
  return [
    { timeSec: 0, notes: [rootMidi], dur: 0.62, vel: 0.85, stepIdx: 0 },
    { timeSec: 0.52, notes: [top], dur: 0.68, vel: 0.87, stepIdx: 1 },
    { timeSec: 1.12, notes: [rootMidi, top], strum: 0, dur: 1.1, vel: 0.84, stepIdx: 2 },
  ];
}

function tcIntervalSlowAudio(rootMidi, semis) {
  return [
    { timeSec: 0, notes: [rootMidi], dur: 0.85, vel: 0.85, stepIdx: 0 },
    { timeSec: 0.78, notes: [rootMidi + semis], dur: 1.05, vel: 0.87, stepIdx: 1 },
  ];
}

function tcChordAudio(midis, strum = 0.024, dur = 1.35) {
  return [{ timeSec: 0, notes: [...midis], strum, dur, vel: 0.84, stepIdx: 0 }];
}

function tcChordArpAudio(midis, stepSec = 0.24) {
  const sorted = [...midis].sort((a, b) => a - b);
  const evs = sorted.map((m, idx) => ({
    timeSec: tcRound2(idx * stepSec),
    notes: [m],
    dur: 0.75,
    vel: 0.84,
    stepIdx: idx,
  }));
  evs.push({
    timeSec: tcRound2(sorted.length * stepSec + 0.14),
    notes: sorted,
    strum: 0.02,
    dur: 1.25,
    vel: 0.84,
    stepIdx: sorted.length,
  });
  return evs;
}

function tcProgressionAudio(chordList, stepSec = 0.86) {
  return chordList.map((notes, idx) => ({
    timeSec: tcRound2(idx * stepSec),
    notes: [...notes],
    strum: 0.02,
    dur: idx === chordList.length - 1 ? Math.max(1.2, stepSec * 1.25) : stepSec * 0.94,
    vel: 0.83,
    stepIdx: idx,
  }));
}

function tcRhythmAudio(timeSig, events, bpm = 92, loops = 2) {
  const beatSec = 60 / Math.max(52, Math.min(144, bpm));
  const totalBeats = timeSig === '3/4' ? 3 : (timeSig === '6/8' ? 3 : 4);
  const out = [];
  const reps = Math.max(1, Math.min(2, loops));

  for (let loop = 0; loop < reps; loop++) {
    const barOffsetSec = loop * totalBeats * beatSec;
    if (timeSig === '6/8') {
      // Compound duple feel: 2 big beats at 0 and 1.5, subtle eighth subdivisions
      for (let sub = 0; sub < 6; sub++) {
        const b = sub * 0.5;
        const perc = sub === 0 ? 'kick' : (sub === 3 ? 'beat' : 'sub');
        out.push({
          timeSec: tcRound2(barOffsetSec + b * beatSec),
          perc,
          vel: sub === 0 ? 0.85 : (sub === 3 ? 0.72 : 0.45),
          dur: 0.12,
        });
      }
    } else {
      for (let b = 0; b < totalBeats; b++) {
        out.push({
          timeSec: tcRound2(barOffsetSec + b * beatSec),
          perc: b === 0 ? 'kick' : 'beat',
          vel: b === 0 ? 0.82 : 0.62,
          dur: 0.12,
        });
      }
    }
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || ev.isRest) continue;
      const startIdx = i;
      let totalDur = Number(ev.dur) || 0.5;
      while (events[i]?.tieToNext && events[i + 1] && !events[i + 1].isRest) {
        i++;
        totalDur += Number(events[i].dur) || 0.5;
      }
      const t = barOffsetSec + (Number(ev.beat) || 0) * beatSec;
      const d = Math.max(0.14, totalDur * beatSec * 0.92);
      out.push({
        timeSec: tcRound2(t),
        notes: [ev.accent ? 79 : 74],
        perc: ev.accent ? 'accent' : undefined,
        vel: ev.accent ? 0.92 : 0.82,
        dur: tcRound2(d),
        stepIdx: startIdx,
      });
    }
  }
  out.sort((a, b) => a.timeSec - b.timeSec);
  return out;
}

// ============================================================================
// Core Music Theory Reference Tables (Intervals, Chords, Keys, Progressions, Rhythms)
// ============================================================================

const TC_INTERVALS = [
  { id: 'm2', semis: 1, name: 'Minor 2nd', short: 'm2', hook: 'Jaws theme', feel: '1 half step — tight magnetic crunch' },
  { id: 'M2', semis: 2, name: 'Major 2nd', short: 'M2', hook: 'Happy Birthday', feel: '2 half steps (1 whole step) — smooth scale step' },
  { id: 'm3', semis: 3, name: 'Minor 3rd', short: 'm3', hook: 'Greensleeves / Smoke on the Water', feel: '3 half steps — soulful, tender color' },
  { id: 'M3', semis: 4, name: 'Major 3rd', short: 'M3', hook: 'Oh When the Saints', feel: '4 half steps — bright, warm major smile' },
  { id: 'P4', semis: 5, name: 'Perfect 4th', short: 'P4', hook: 'Here Comes the Bride', feel: '5 half steps — open, expectant lift' },
  { id: 'TT', semis: 6, name: 'Tritone', short: 'TT', hook: 'The Simpsons theme', feel: '6 half steps — dramatic, edgy tension' },
  { id: 'P5', semis: 7, name: 'Perfect 5th', short: 'P5', hook: 'Star Wars theme', feel: '7 half steps — heroic, rock-solid power' },
  { id: 'm6', semis: 8, name: 'Minor 6th', short: 'm6', hook: 'The Entertainer (pickup)', feel: '8 half steps — yearning, dramatic leap' },
  { id: 'M6', semis: 9, name: 'Major 6th', short: 'M6', hook: 'My Bonnie Lies Over the Ocean', feel: '9 half steps — sweet, soaring leap' },
  { id: 'm7', semis: 10, name: 'Minor 7th', short: 'm7', hook: 'Somewhere (West Side Story)', feel: '10 half steps — jazzy, bluesy stretch' },
  { id: 'M7', semis: 11, name: 'Major 7th', short: 'M7', hook: 'Take On Me (chorus)', feel: '11 half steps — dreamy, just 1 half step below octave' },
  { id: 'P8', semis: 12, name: 'Perfect Octave', short: 'P8', hook: 'Somewhere Over the Rainbow', feel: '12 half steps — same note name, one octave higher' },
];

const TC_CHORD_TYPES = [
  { id: 'maj', name: 'Major Triad', formula: '1 – 3 – 5 (4 + 3 half steps)', intervals: [0, 4, 7], feel: 'Bright, stable, and resolved' },
  { id: 'min', name: 'Minor Triad', formula: '1 – ♭3 – 5 (3 + 4 half steps)', intervals: [0, 3, 7], feel: 'Warm, reflective, or bittersweet' },
  { id: 'dim', name: 'Diminished Triad', formula: '1 – ♭3 – ♭5 (3 + 3 half steps)', intervals: [0, 3, 6], feel: 'Tense, suspenseful, wants to resolve' },
  { id: 'aug', name: 'Augmented Triad', formula: '1 – 3 – ♯5 (4 + 4 half steps)', intervals: [0, 4, 8], feel: 'Dreamy, floating, symmetrical lift' },
  { id: 'sus4', name: 'Suspended 4th (sus4)', formula: '1 – 4 – 5 (5 + 2 half steps)', intervals: [0, 5, 7], feel: 'Open and hovering — pulls down to the 3rd' },
  { id: 'maj7', name: 'Major 7th (Maj7)', formula: '1 – 3 – 5 – 7', intervals: [0, 4, 7, 11], feel: 'Lush, nostalgic, cinema-ballad shimmer' },
  { id: 'dom7', name: 'Dominant 7th (7)', formula: '1 – 3 – 5 – ♭7', intervals: [0, 4, 7, 10], feel: 'Bluesy gravity — tritone inside pulls home' },
  { id: 'min7', name: 'Minor 7th (m7)', formula: '1 – ♭3 – 5 – ♭7', intervals: [0, 3, 7, 10], feel: 'Smooth, mellow neo-soul and jazz warmth' },
  { id: 'm7b5', name: 'Half-Diminished (m7♭5)', formula: '1 – ♭3 – ♭5 – ♭7', intervals: [0, 3, 6, 10], feel: 'Bittersweet jazz ii chord in minor keys' },
  { id: 'add9', name: 'Major add9', formula: '1 – 3 – 5 – 9', intervals: [0, 4, 7, 14], feel: 'Sparkling pop-ballad glow without the 7th' },
  { id: 'maj6', name: 'Major 6th (6)', formula: '1 – 3 – 5 – 6', intervals: [0, 4, 7, 9], feel: 'Sunny, vintage jazz warmth' },
];

const TC_KEY_SIGS = [
  { keySig: 'C Major', relativeMinor: 'A Minor', sharps: 0, flats: 0, detail: '0 sharps / 0 flats' },
  { keySig: 'G Major', relativeMinor: 'E Minor', sharps: 1, flats: 0, detail: '1 sharp (F♯)' },
  { keySig: 'D Major', relativeMinor: 'B Minor', sharps: 2, flats: 0, detail: '2 sharps (F♯, C♯)' },
  { keySig: 'A Major', relativeMinor: 'F# Minor', sharps: 3, flats: 0, detail: '3 sharps (F♯, C♯, G♯)' },
  { keySig: 'E Major', relativeMinor: 'C# Minor', sharps: 4, flats: 0, detail: '4 sharps (F♯, C♯, G♯, D♯)' },
  { keySig: 'F Major', relativeMinor: 'D Minor', sharps: 0, flats: 1, detail: '1 flat (B♭)' },
  { keySig: 'Bb Major', relativeMinor: 'G Minor', sharps: 0, flats: 2, detail: '2 flats (B♭, E♭)' },
  { keySig: 'Eb Major', relativeMinor: 'C Minor', sharps: 0, flats: 3, detail: '3 flats (B♭, E♭, A♭)' },
  { keySig: 'Ab Major', relativeMinor: 'F Minor', sharps: 0, flats: 4, detail: '4 flats (B♭, E♭, A♭, D♭)' },
];

const TC_PROGRESSIONS = [
  {
    id: 'pop_1564',
    label: 'I – V – vi – IV',
    example: 'C → G → Am → F',
    desc: 'Classic Pop Anthem (Let It Be, Someone Like You)',
    chords: [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]],
    explanation: 'I–V–vi–IV climbs to tension (V), dips into the relative minor (vi), and glides gently through IV.',
  },
  {
    id: 'axis_6415',
    label: 'vi – IV – I – V',
    example: 'Am → F → C → G',
    desc: 'Emotional / Heroic Pop (Despacito, Hello)',
    chords: [[45, 60, 64, 69], [41, 60, 65, 69], [48, 60, 64, 67], [43, 59, 62, 67]],
    explanation: 'Starting on the minor vi chord gives the same 4 pop chords a moodier, dramatic opening before lifting into I and V.',
  },
  {
    id: 'jazz_251',
    label: 'ii7 – V7 – Imaj7',
    example: 'Dm7 → G7 → Cmaj7',
    desc: 'Silky Jazz Turnaround (Autumn Leaves, Fly Me to the Moon)',
    chords: [[50, 60, 65, 69], [43, 59, 65, 67], [48, 59, 64, 67]],
    explanation: 'In ii7–V7–Imaj7, the 7th of Dm7 (C) glides down a half step to B in G7, then resolves warmly into Cmaj7.',
  },
  {
    id: 'fifties_1645',
    label: 'I – vi – IV – V',
    example: 'C → Am → F → G',
    desc: '50s Doo-Wop Ballad (Stand By Me, Perfect)',
    chords: [[48, 60, 64, 67], [45, 60, 64, 69], [41, 60, 65, 69], [43, 59, 62, 67]],
    explanation: 'I–vi–IV–V is the classic doo-wop circle that moves steadily from Home to minor warmth, Journey (IV), and Tension (V).',
  },
  {
    id: 'plagal_141',
    label: 'I – IV – I (Plagal)',
    example: 'C → F → C',
    desc: 'Warm "Amen" Cadence',
    chords: [[48, 60, 64, 67], [41, 60, 65, 69], [48, 60, 64, 67]],
    explanation: 'A Plagal cadence (IV → I) resolves gently without a leading-tone pull, giving the classic gospel "Amen" glow.',
  },
  {
    id: 'borrowed_iv',
    label: 'I – IV – iv – I',
    example: 'C → F → Fm → C',
    desc: 'Bittersweet Borrowed Minor iv (Creep, Wake Me Up)',
    chords: [[48, 60, 64, 67], [41, 60, 65, 69], [41, 60, 65, 68], [48, 60, 64, 67]],
    explanation: 'Borrowing minor iv (Fm) drops A down a half step to A♭, which melts magnetically down to G in the home C chord.',
  },
  {
    id: 'sec_dom_v_vi',
    label: 'I – V/vi – vi – IV',
    example: 'C → E7 → Am → F',
    desc: 'Secondary Dominant Lift (Yesterday, Dock of the Bay)',
    chords: [[48, 60, 64, 67], [40, 59, 62, 68], [45, 60, 64, 69], [41, 60, 65, 69]],
    explanation: 'E7 (V/vi) introduces an outside G♯ that pulls up a half step directly into A minor for an emotional spotlight.',
  },
  {
    id: 'deceptive_5_6',
    label: 'I – IV – V – vi (Deceptive)',
    example: 'C → F → G → Am',
    desc: 'Surprise Deceptive Cadence',
    chords: [[48, 60, 64, 67], [41, 60, 65, 69], [43, 59, 62, 67], [45, 60, 64, 69]],
    explanation: 'Instead of landing on expected Home (I), a Deceptive cadence (V → vi) detours to minor vi for a bittersweet twist.',
  },
];

const TC_RHYTHM_PATTERNS = [
  {
    id: 'r_44_quarters',
    name: 'Steady 4/4 Walking Quarters',
    short: '4/4: ♩ ♩ ♩ ♩',
    timeSig: '4/4',
    totalBeats: 4,
    bpm: 96,
    events: [
      { beat: 0, dur: 1, accent: true },
      { beat: 1, dur: 1 },
      { beat: 2, dur: 1 },
      { beat: 3, dur: 1 },
    ],
    explanation: 'Four even quarter notes fill one 4/4 measure—one crisp strike on every beat (1–2–3–4).',
  },
  {
    id: 'r_44_eighths_pop',
    name: 'Quarter + Beamed Eighths',
    short: '4/4: ♩ ♫ ♩ ♩',
    timeSig: '4/4',
    totalBeats: 4,
    bpm: 92,
    events: [
      { beat: 0, dur: 1, accent: true },
      { beat: 1, dur: 0.5 },
      { beat: 1.5, dur: 0.5 },
      { beat: 2, dur: 1 },
      { beat: 3, dur: 1 },
    ],
    explanation: 'Beat 2 splits into two quick beamed eighth notes ("1, 2-and, 3, 4").',
  },
  {
    id: 'r_44_dotted_pop',
    name: 'Dotted Quarter + Eighth Syncopation',
    short: '4/4: ♩. ♪ ♩ ♩',
    timeSig: '4/4',
    totalBeats: 4,
    bpm: 90,
    events: [
      { beat: 0, dur: 1.5, accent: true },
      { beat: 1.5, dur: 0.5, accent: true },
      { beat: 2, dur: 1 },
      { beat: 3, dur: 1 },
    ],
    explanation: 'A dotted quarter lasts 1.5 beats, pushing the quick eighth note onto the upbeat "and of 2".',
  },
  {
    id: 'r_44_syncopated_tie',
    name: 'Anticipated Beat 3 (Tied Syncopation)',
    short: '4/4: ♩ ♪ ♪‿♩ ♩',
    timeSig: '4/4',
    totalBeats: 4,
    bpm: 88,
    events: [
      { beat: 0, dur: 1, accent: true },
      { beat: 1, dur: 0.5 },
      { beat: 1.5, dur: 0.5, accent: true, tieToNext: true },
      { beat: 2, dur: 1 },
      { beat: 3, dur: 1 },
    ],
    explanation: 'Tying the "and of 2" across beat 3 creates classic pop syncopation by accenting the offbeat.',
  },
  {
    id: 'r_44_rest_beat2',
    name: 'Beat-2 Quarter Rest Pocket',
    short: '4/4: ♩ [rest] ♩ ♫',
    timeSig: '4/4',
    totalBeats: 4,
    bpm: 92,
    events: [
      { beat: 0, dur: 1, accent: true },
      { beat: 1, dur: 1, isRest: true },
      { beat: 2, dur: 1 },
      { beat: 3, dur: 0.5 },
      { beat: 3.5, dur: 0.5 },
    ],
    explanation: 'Silence on beat 2 (a quarter rest) lets the groove breathe before the beat-4 eighth pickup.',
  },
  {
    id: 'r_44_triplet',
    name: 'Beat-2 Eighth-Note Triplet',
    short: '4/4: ♩ [3] ♩ ♩',
    timeSig: '4/4',
    totalBeats: 4,
    bpm: 86,
    events: [
      { beat: 0, dur: 1, accent: true },
      { beat: 1, dur: 0.34, tripletGroup: 1 },
      { beat: 1.33, dur: 0.34, tripletGroup: 1 },
      { beat: 1.67, dur: 0.34, tripletGroup: 1 },
      { beat: 2, dur: 1 },
      { beat: 3, dur: 1 },
    ],
    explanation: 'A triplet squeezes 3 equal notes into the space of 1 beat ("1, trip-a-let, 3, 4").',
  },
  {
    id: 'r_34_waltz',
    name: '3/4 Waltz Sway',
    short: '3/4: ♩ ♩ ♩',
    timeSig: '3/4',
    totalBeats: 3,
    bpm: 96,
    events: [
      { beat: 0, dur: 1, accent: true },
      { beat: 1, dur: 1 },
      { beat: 2, dur: 1 },
    ],
    explanation: '3/4 meter feels like a gentle swaying ONE-two-three dance with 3 quarter beats per bar.',
  },
  {
    id: 'r_34_half_quarter',
    name: '3/4 Half Note + Quarter',
    short: '3/4: Half (2) + ♩ (1)',
    timeSig: '3/4',
    totalBeats: 3,
    bpm: 92,
    events: [
      { beat: 0, dur: 2, accent: true },
      { beat: 2, dur: 1 },
    ],
    explanation: 'A hollow half note holds across beats 1 and 2, leaving a single quarter note on beat 3.',
  },
  {
    id: 'r_68_compound',
    name: '6/8 Compound Sway (Two Groups of Three)',
    short: '6/8: ♪♪♪ · ♪♪♪',
    timeSig: '6/8',
    totalBeats: 3,
    bpm: 84,
    events: [
      { beat: 0, dur: 0.5, accent: true },
      { beat: 0.5, dur: 0.5 },
      { beat: 1.0, dur: 0.5 },
      { beat: 1.5, dur: 0.5, accent: true },
      { beat: 2.0, dur: 0.5 },
      { beat: 2.5, dur: 0.5 },
    ],
    explanation: '6/8 groups six eighth notes into TWO rocking pulses of three ("ONE-two-three, FOUR-five-six").',
  },
  {
    id: 'r_44_half_notes',
    name: 'Two Sustained Half Notes',
    short: '4/4: Half (2) + Half (2)',
    timeSig: '4/4',
    totalBeats: 4,
    bpm: 96,
    events: [
      { beat: 0, dur: 2, accent: true },
      { beat: 2, dur: 2 },
    ],
    explanation: 'Each hollow half note lasts 2 full beats, so two half notes fill a complete 4/4 measure.',
  },
];

// ============================================================================
// 1. TRUE ANKI SM-2 SPACED REPETITION ENGINE (Injectable nowMs)
// ============================================================================

export function createAnkiCard(cardId, nowMs = Date.now()) {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now();
  return {
    cardId: String(cardId || '').replace(/[<>]/g, '').trim(),
    state: 'new',
    ease: 2.5,
    intervalDays: 0,
    reps: 0,
    lapses: 0,
    dueAt: safeNow,
    lastRating: null,
    lastReviewedAt: 0,
  };
}

export function scheduleAnkiReview(card, rating, nowMs = Date.now()) {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now();
  const base = card && typeof card === 'object' ? card : createAnkiCard('unknown', safeNow);
  const cleanRating = ['again', 'hard', 'good', 'easy'].includes(rating) ? rating : 'good';

  const prevState = ['new', 'learning', 'review', 'relearning'].includes(base.state) ? base.state : 'new';
  const prevEase = tcRound2(tcClamp(Number.isFinite(base.ease) ? base.ease : 2.5, 1.3, 3.0));
  const prevInterval = tcClamp(Number.isFinite(base.intervalDays) ? base.intervalDays : 0, 0, TC_MAX_INTERVAL_DAYS);
  const prevReps = Math.max(0, Math.floor(Number.isFinite(base.reps) ? base.reps : 0));
  const prevLapses = Math.max(0, Math.floor(Number.isFinite(base.lapses) ? base.lapses : 0));
  const wasReview = prevState === 'review';

  // Precompute Good review interval to enforce strict monotonic ordering (again < hard <= good < easy)
  const rawGoodReviewDays = prevReps <= 1
    ? 6
    : Math.max(prevInterval + 1, Math.round(prevInterval * prevEase));
  const goodReviewDays = tcClamp(rawGoodReviewDays, 1, TC_MAX_INTERVAL_DAYS - 1);

  let state = prevState;
  let ease = prevEase;
  let intervalDays = prevInterval;
  let reps = prevReps;
  let lapses = prevLapses;
  let dueAt = safeNow;

  if (cleanRating === 'again') {
    ease = tcRound2(Math.max(1.3, prevEase - 0.2));
    const countsAsLapse = wasReview || prevState === 'relearning' || prevReps > 0;
    lapses = countsAsLapse ? prevLapses + 1 : prevLapses;
    state = countsAsLapse ? 'relearning' : 'learning';
    reps = 0;
    intervalDays = 0;
    dueAt = safeNow + 10 * TC_MIN_MS;
  } else if (cleanRating === 'hard') {
    ease = tcRound2(Math.max(1.3, prevEase - 0.15));
    if (!wasReview) {
      state = prevState === 'relearning' ? 'relearning' : 'learning';
      reps = prevReps;
      intervalDays = 0.5;
      dueAt = safeNow + 12 * TC_HOUR_MS;
    } else {
      state = 'review';
      reps = prevReps + 1;
      let hardDays = Math.max(1, Math.round(prevInterval * 1.2));
      if (goodReviewDays > 1 && hardDays >= goodReviewDays) {
        hardDays = Math.max(1, goodReviewDays - 1);
      }
      hardDays = Math.min(hardDays, goodReviewDays);
      intervalDays = hardDays;
      dueAt = safeNow + hardDays * TC_DAY_MS;
    }
  } else if (cleanRating === 'good') {
    ease = prevEase;
    if (!wasReview) {
      state = 'review';
      reps = 1;
      intervalDays = 1;
      dueAt = safeNow + 1 * TC_DAY_MS;
    } else {
      state = 'review';
      reps = prevReps + 1;
      intervalDays = goodReviewDays;
      dueAt = safeNow + goodReviewDays * TC_DAY_MS;
    }
  } else {
    // 'easy'
    ease = tcRound2(Math.min(3.0, prevEase + 0.15));
    if (!wasReview) {
      state = 'review';
      reps = 1;
      intervalDays = 4;
      dueAt = safeNow + 4 * TC_DAY_MS;
    } else {
      state = 'review';
      reps = prevReps + 1;
      const easyDays = Math.min(TC_MAX_INTERVAL_DAYS, Math.max(goodReviewDays + 1, Math.round(goodReviewDays * 1.3)));
      intervalDays = easyDays;
      dueAt = safeNow + easyDays * TC_DAY_MS;
    }
  }

  return {
    cardId: String(base.cardId || '').replace(/[<>]/g, '').trim(),
    state,
    ease,
    intervalDays,
    reps,
    lapses,
    dueAt,
    lastRating: cleanRating,
    lastReviewedAt: safeNow,
  };
}

export function formatAnkiInterval(deltaMs) {
  const maxMs = TC_MAX_INTERVAL_DAYS * TC_DAY_MS;
  let rawMs;
  if (!Number.isFinite(deltaMs)) {
    rawMs = deltaMs === Infinity ? maxMs : TC_MIN_MS;
  } else {
    rawMs = deltaMs;
  }
  const ms = tcClamp(rawMs, TC_MIN_MS, maxMs);
  const mins = ms / TC_MIN_MS;
  if (mins < 60) {
    return `${Math.max(1, Math.round(mins))}m`;
  }
  const hours = ms / TC_HOUR_MS;
  if (hours < 24) {
    return `${Math.max(1, Math.round(hours))}h`;
  }
  const days = ms / TC_DAY_MS;
  if (days < 30) {
    return `${Math.max(1, Math.round(days))}d`;
  }
  if (days < 365) {
    const months = Math.round((days / 30) * 10) / 10;
    const str = Number.isInteger(months) ? String(months) : months.toFixed(1).replace(/\.0$/, '');
    return `${str}mo`;
  }
  const years = Math.round((days / 365) * 10) / 10;
  const str = Number.isInteger(years) ? String(years) : years.toFixed(1).replace(/\.0$/, '');
  return `${str}y`;
}

export function previewAnkiSchedule(card, nowMs = Date.now()) {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now();
  const ratings = ['again', 'hard', 'good', 'easy'];
  const labels = {};
  const dueAt = {};
  const cards = {};
  for (const r of ratings) {
    const next = scheduleAnkiReview(card, r, safeNow);
    cards[r] = next;
    dueAt[r] = next.dueAt;
    labels[r] = formatAnkiInterval(next.dueAt - safeNow);
  }
  return { labels, dueAt, cards };
}

export function previewAnkiIntervals(card, nowMs = Date.now()) {
  return previewAnkiSchedule(card, nowMs).labels;
}

function tcIsRecoveredMastered(c) {
  if (!c || typeof c !== 'object') return false;
  const intervalDays = Number(c.intervalDays) || 0;
  const ease = Number.isFinite(c.ease) ? c.ease : 2.5;
  return c.state === 'review' && intervalDays >= 14 && ease >= 2.0 && c.lastRating !== 'again';
}

function tcIsWeakAnkiCard(c) {
  if (!c || typeof c !== 'object') return false;
  if (tcIsRecoveredMastered(c)) return false;
  const lapses = Number(c.lapses) || 0;
  const ease = Number.isFinite(c.ease) ? c.ease : 2.5;
  const intervalDays = Number(c.intervalDays) || 0;
  return c.state === 'relearning'
    || ease < 2.2
    || c.lastRating === 'again'
    || (lapses > 0 && intervalDays < 6);
}

export function getAnkiDeckCounts(theoryState, nowMs = Date.now()) {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now();
  const cardsObj = theoryState && typeof theoryState.ankiCards === 'object' && theoryState.ankiCards
    ? theoryState.ankiCards
    : {};
  const entries = Object.values(cardsObj);
  let due = 0;
  let learning = 0;
  let weak = 0;
  let newCount = 0;
  let mastered = 0;

  for (const c of entries) {
    if (!c || typeof c !== 'object') continue;
    const lapses = Number(c.lapses) || 0;
    const intervalDays = Number(c.intervalDays) || 0;
    const ease = Number.isFinite(c.ease) ? c.ease : 2.5;
    if ((Number(c.dueAt) || 0) <= safeNow) due++;
    if (c.state === 'learning' || c.state === 'relearning') learning++;
    const isWeak = tcIsWeakAnkiCard(c);
    if (isWeak) {
      weak++;
    }
    if (c.state === 'new') newCount++;
    if (!isWeak && c.state === 'review' && intervalDays >= 6 && (lapses === 0 || (intervalDays >= 14 && ease >= 2.0))) {
      mastered++;
    }
  }

  return {
    due,
    learning,
    weak,
    newCount,
    mastered,
    enrolled: entries.length,
    total: entries.length,
    totalCatalog: THEORY_ANKI_CARDS.length,
  };
}

export function enrollLessonAnkiCards(theoryState, lessonId, nowMs = Date.now()) {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now();
  const next = sanitizeTheoryState(theoryState);
  const lesson = THEORY_LESSONS.find(l => l.id === lessonId);
  if (!lesson) {
    return { theoryState: next, newlyEnrolled: 0, enrolledIds: [] };
  }
  const enrolledIds = [];
  let newlyEnrolled = 0;
  for (const cardId of lesson.ankiCardIds) {
    if (!Object.prototype.hasOwnProperty.call(next.ankiCards, cardId)) {
      next.ankiCards[cardId] = createAnkiCard(cardId, safeNow);
      newlyEnrolled++;
      enrolledIds.push(cardId);
    }
  }
  return { theoryState: next, newlyEnrolled, enrolledIds };
}

export function recordTheoryLessonCompletion(theoryState, lessonId, scorePct = 100, nowMs = Date.now()) {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now();
  const cleanId = typeof lessonId === 'string'
    ? lessonId.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40)
    : '';
  if (!cleanId || TC_FORBIDDEN_KEYS.has(cleanId)) {
    return {
      theoryState: sanitizeTheoryState(theoryState),
      newlyEnrolled: 0,
      enrolledIds: [],
    };
  }
  const enrolledRes = enrollLessonAnkiCards(theoryState, cleanId, safeNow);
  const next = enrolledRes.theoryState;
  if (!next.completedLessons.includes(cleanId)) {
    next.completedLessons.push(cleanId);
  }
  const pct = tcClamp(Math.round(Number.isFinite(scorePct) ? scorePct : 100), 0, 100);
  const prevScore = Object.prototype.hasOwnProperty.call(next.lessonScores, cleanId)
    ? next.lessonScores[cleanId]
    : null;
  next.lessonScores[cleanId] = {
    bestPct: prevScore && Number.isFinite(prevScore.bestPct) ? Math.max(prevScore.bestPct, pct) : pct,
    attempts: (prevScore && Number.isFinite(prevScore.attempts) ? prevScore.attempts : 0) + 1,
    lastCompletedAt: safeNow,
  };
  next.lastLessonId = cleanId;

  const today = tcDateKey(safeNow);
  if (next.lastStudyDate !== today) {
    const yesterday = tcDateKey(safeNow - TC_DAY_MS);
    next.dailyStreak = next.lastStudyDate === yesterday ? next.dailyStreak + 1 : 1;
    next.lastStudyDate = today;
  }

  return {
    theoryState: next,
    newlyEnrolled: enrolledRes.newlyEnrolled,
    enrolledIds: enrolledRes.enrolledIds,
  };
}

export function createAnkiReviewSession(theoryState, opts = {}) {
  const safeNow = Number.isFinite(opts.nowMs) ? Math.max(0, Math.floor(opts.nowMs)) : Date.now();
  const mode = opts.mode || 'due'; // 'due' | 'weak' | 'lesson' | 'all'
  const limit = Math.max(1, Math.min(50, Math.round(Number.isFinite(opts.limit) ? opts.limit : 12)));
  const clean = sanitizeTheoryState(theoryState);
  const cardsMap = clean.ankiCards;

  let selectedIds = [];
  if (Array.isArray(opts.cardIds) && opts.cardIds.length > 0) {
    selectedIds = [...new Set(
      opts.cardIds.filter(id => typeof id === 'string' && THEORY_ANKI_CARD_MAP.has(id))
    )].slice(0, limit);
  } else {
    const allEnrolled = Object.values(cardsMap).filter(c => THEORY_ANKI_CARD_MAP.has(c.cardId));
    const priorityScore = (c) => {
      if (c.state === 'relearning') return 0;
      if (c.state === 'learning') return 1;
      if (c.state === 'review') return 2;
      return 3; // new
    };

    if (mode === 'weak') {
      const weakCards = allEnrolled.filter(c => tcIsWeakAnkiCard(c));
      weakCards.sort((a, b) => (b.lapses - a.lapses) || (a.ease - b.ease) || (a.dueAt - b.dueAt));
      selectedIds = weakCards.slice(0, limit).map(c => c.cardId);
      if (selectedIds.length === 0 && opts.fallbackToLowestEase) {
        const sorted = [...allEnrolled].sort((a, b) => (a.ease - b.ease) || (a.dueAt - b.dueAt));
        selectedIds = sorted.slice(0, limit).map(c => c.cardId);
      }
    } else if (mode === 'all') {
      const sorted = [...allEnrolled].sort((a, b) => (priorityScore(a) - priorityScore(b)) || (a.dueAt - b.dueAt));
      selectedIds = sorted.slice(0, limit).map(c => c.cardId);
    } else {
      // 'due'
      const dueCards = allEnrolled.filter(c => c.dueAt <= safeNow);
      dueCards.sort((a, b) => (priorityScore(a) - priorityScore(b)) || (a.dueAt - b.dueAt));
      selectedIds = dueCards.slice(0, limit).map(c => c.cardId);
    }

    if (selectedIds.length === 0 && opts.allowStarterFallback) {
      selectedIds = THEORY_ANKI_CARDS.slice(0, Math.min(limit, 6)).map(c => c.cardId);
    }
  }

  const cardsById = {};
  for (const id of selectedIds) {
    cardsById[id] = Object.prototype.hasOwnProperty.call(cardsMap, id) && cardsMap[id]
      ? { ...cardsMap[id] }
      : createAnkiCard(id, safeNow);
  }

  return {
    mode,
    queue: [...selectedIds],
    currentIndex: 0,
    completedIds: [],
    requeuedCount: 0,
    ratings: [],
    cardsById,
    done: selectedIds.length === 0,
  };
}

export function advanceAnkiSession(session, rating, nowMs = Date.now()) {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now();
  if (
    !session
    || typeof session !== 'object'
    || session.done
    || !Array.isArray(session.queue)
    || !Number.isInteger(session.currentIndex)
    || session.currentIndex < 0
    || session.currentIndex >= session.queue.length
  ) {
    const safeSession = session && typeof session === 'object' ? { ...session } : {};
    return {
      session: {
        ...safeSession,
        queue: Array.isArray(safeSession.queue) ? [...safeSession.queue] : [],
        completedIds: Array.isArray(safeSession.completedIds) ? [...safeSession.completedIds] : [],
        cardsById: safeSession.cardsById && typeof safeSession.cardsById === 'object' ? { ...safeSession.cardsById } : {},
        done: true,
      },
      updatedCard: null,
      requeued: false,
    };
  }

  const cleanRating = ['again', 'hard', 'good', 'easy'].includes(rating) ? rating : 'good';
  const cardId = session.queue[session.currentIndex];
  const safeCardsById = session.cardsById && typeof session.cardsById === 'object' ? session.cardsById : {};
  const prevCard = Object.prototype.hasOwnProperty.call(safeCardsById, cardId) && safeCardsById[cardId]
    ? safeCardsById[cardId]
    : createAnkiCard(cardId, safeNow);
  const updatedCard = scheduleAnkiReview(prevCard, cleanRating, safeNow);

  const nextQueue = [...session.queue];
  const nextIndex = session.currentIndex + 1;
  let nextCompleted = Array.isArray(session.completedIds) ? [...session.completedIds] : [];
  let requeuedCount = Number.isFinite(session.requeuedCount) ? session.requeuedCount : 0;
  let requeued = false;

  if (cleanRating === 'again') {
    // Re-insert 2–3 cards ahead so the user sees other items before retrying, never dropping the card
    const insertAt = Math.min(nextQueue.length, nextIndex + 2);
    nextQueue.splice(insertAt, 0, cardId);
    nextCompleted = nextCompleted.filter(id => id !== cardId);
    requeuedCount += 1;
    requeued = true;
  } else if (!nextCompleted.includes(cardId)) {
    nextCompleted.push(cardId);
  }

  const nextCardsById = {
    ...safeCardsById,
    [cardId]: updatedCard,
  };

  const nextRatings = [
    ...(Array.isArray(session.ratings) ? session.ratings : []),
    { cardId, rating: cleanRating, requeued, reviewedAt: safeNow },
  ];

  const done = nextIndex >= nextQueue.length;
  return {
    session: {
      ...session,
      queue: nextQueue,
      currentIndex: nextIndex,
      completedIds: nextCompleted,
      requeuedCount,
      ratings: nextRatings,
      cardsById: nextCardsById,
      done,
    },
    updatedCard,
    requeued,
  };
}

// ============================================================================
// 2. INLINE MINI-KEYBOARD VALIDATOR, VISUAL RENDERER & A/B AUDIO HELPER
// ============================================================================

export function validateMiniKeyboardAnswer(selectedMidis, keyboardSpec) {
  const spec = keyboardSpec && typeof keyboardSpec === 'object' ? keyboardSpec : {};
  const cleaned = [...new Set(
    (Array.isArray(selectedMidis) ? selectedMidis : [])
      .map(n => Math.round(Number(n)))
      .filter(n => Number.isFinite(n) && n >= 21 && n <= 108)
  )].sort((a, b) => a - b);

  const targetMidis = [...new Set(
    (Array.isArray(spec.targetMidis) ? spec.targetMidis : [])
      .map(n => Math.round(Number(n)))
      .filter(n => Number.isFinite(n))
  )].sort((a, b) => a - b);

  const targetPcs = [...new Set(
    (Array.isArray(spec.targetPcs) && spec.targetPcs.length > 0
      ? spec.targetPcs
      : targetMidis.map(m => ((m % 12) + 12) % 12))
      .map(p => ((Math.round(Number(p)) % 12) + 12) % 12)
  )].sort((a, b) => a - b);

  if (cleaned.length === 0) {
    return {
      correct: false,
      reason: 'empty',
      selectedMidis: [],
      matchedMidis: [],
      wrongMidis: [],
      missedMidis: [...targetMidis],
    };
  }

  const matchMode = spec.matchMode === 'exact' ? 'exact' : 'pc';
  const requireBassPc = typeof spec.requireBassPc === 'number' && Number.isFinite(spec.requireBassPc)
    ? ((Math.round(spec.requireBassPc) % 12) + 12) % 12
    : null;

  if (requireBassPc !== null) {
    const lowestPc = ((cleaned[0] % 12) + 12) % 12;
    if (lowestPc !== requireBassPc) {
      const targetPcSet = new Set(targetPcs);
      return {
        correct: false,
        reason: 'bass_mismatch',
        expectedBassPc: requireBassPc,
        actualBassPc: lowestPc,
        selectedMidis: cleaned,
        matchedMidis: cleaned.filter(m => targetPcSet.has(((m % 12) + 12) % 12)),
        wrongMidis: cleaned.filter(m => !targetPcSet.has(((m % 12) + 12) % 12)),
        missedMidis: targetMidis.filter(m => !cleaned.includes(m)),
      };
    }
  }

  if (matchMode === 'exact') {
    const targetSet = new Set(targetMidis);
    const matchedMidis = cleaned.filter(m => targetSet.has(m));
    const wrongMidis = cleaned.filter(m => !targetSet.has(m));
    const missedMidis = targetMidis.filter(m => !cleaned.includes(m));
    const correct = wrongMidis.length === 0 && missedMidis.length === 0 && matchedMidis.length === targetMidis.length;
    return {
      correct,
      reason: correct ? 'exact_match' : 'note_mismatch',
      selectedMidis: cleaned,
      matchedMidis,
      wrongMidis,
      missedMidis,
    };
  }

  // Pitch-class set match (handles enharmonics automatically, e.g. F# == Gb == pc 6)
  const selectedPcs = [...new Set(cleaned.map(m => ((m % 12) + 12) % 12))].sort((a, b) => a - b);
  const targetPcSet = new Set(targetPcs);
  const selectedPcSet = new Set(selectedPcs);
  const matchedMidis = cleaned.filter(m => targetPcSet.has(((m % 12) + 12) % 12));
  const wrongMidis = cleaned.filter(m => !targetPcSet.has(((m % 12) + 12) % 12));
  const missedMidis = targetMidis.filter(m => !selectedPcSet.has(((m % 12) + 12) % 12));
  const correct = selectedPcs.length === targetPcs.length
    && targetPcs.every((pc, idx) => selectedPcs[idx] === pc);

  return {
    correct,
    reason: correct ? 'pc_match' : 'note_mismatch',
    selectedMidis: cleaned,
    matchedMidis,
    wrongMidis,
    missedMidis,
  };
}

export function getTheoryAudioPlanForPick(question, selectedValue) {
  if (!question) return null;
  if (question.type === 'keyboard') {
    if (Array.isArray(selectedValue) && selectedValue.length > 0) {
      const sorted = [...selectedValue].filter(Number.isFinite).sort((a, b) => a - b);
      return sorted.length === 1
        ? tcNoteAudio(sorted[0], 1.0)
        : tcChordAudio(sorted, 0.024, 1.25);
    }
    return null;
  }
  const choices = Array.isArray(question.choices) ? question.choices : [];
  const hit = choices.find(c => c.value === selectedValue);
  if (hit && Array.isArray(hit.audio) && hit.audio.length > 0) {
    return hit.audio;
  }
  return null;
}

export function renderTheoryVisualSvg(visualSpec) {
  if (!visualSpec || typeof visualSpec !== 'object') return '';
  if (visualSpec.kind === 'staff') {
    return renderSingleStaffSvg(visualSpec);
  }
  if (visualSpec.kind === 'rhythm') {
    return renderRhythmStripSvg(visualSpec);
  }
  if (visualSpec.kind === 'progression' && Array.isArray(visualSpec.steps)) {
    const steps = visualSpec.steps;
    const count = Math.max(1, steps.length);
    const w = 310;
    const h = 68;
    const gap = 8;
    const boxW = (w - 16 - gap * (count - 1)) / count;
    let svg = `<svg viewBox="0 0 ${w} ${h}" class="w-full max-w-[320px] h-auto block mx-auto select-none" role="img" aria-label="Chord progression diagram">`;
    steps.forEach((st, idx) => {
      const x = 8 + idx * (boxW + gap);
      const highlight = !!st.highlight;
      svg += `<rect x="${x.toFixed(1)}" y="8" width="${boxW.toFixed(1)}" height="52" rx="10" fill="var(--background, #f8f7f4)" stroke="${highlight ? 'var(--primary)' : 'var(--border)'}" stroke-width="${highlight ? '2' : '1.2'}" />`;
      svg += `<text x="${(x + boxW / 2).toFixed(1)}" y="31" font-size="13" font-weight="800" text-anchor="middle" font-family="ui-monospace,monospace" fill="${highlight ? 'var(--primary)' : 'currentColor'}">${String(st.roman || '').replace(/[<>&]/g, '')}</text>`;
      svg += `<text x="${(x + boxW / 2).toFixed(1)}" y="49" font-size="10" font-weight="600" text-anchor="middle" fill="var(--muted-foreground)">${String(st.chord || '').replace(/[<>&]/g, '')}</text>`;
    });
    svg += '</svg>';
    return svg;
  }
  return '';
}

// ============================================================================
// 3. 7 OPEN-ACCESS MODULES & 21 BITE-SIZED LESSONS (M1L1 .. M7L3)
// ============================================================================

export const THEORY_MODULES = [
  {
    id: 'M1',
    order: 1,
    icon: '🎼',
    title: 'Reading & Rhythm',
    subtitle: 'Treble & Bass landmarks, accidentals, note values, meter & syncopation',
    unlocked: true,
    lessonIds: ['M1L1', 'M1L2', 'M1L3'],
  },
  {
    id: 'M2',
    order: 2,
    icon: '🎧',
    title: 'Intervals & Ear Training',
    subtitle: 'Half/whole steps, 2nds–Octaves by ear with song-hook anchors',
    unlocked: true,
    lessonIds: ['M2L1', 'M2L2', 'M2L3'],
  },
  {
    id: 'M3',
    order: 3,
    icon: '🎡',
    title: 'Scales & Key Signatures',
    subtitle: 'Major/Minor formulas, Circle of Fifths shortcut & relative keys',
    unlocked: true,
    lessonIds: ['M3L1', 'M3L2', 'M3L3'],
  },
  {
    id: 'M4',
    order: 4,
    icon: '🎹',
    title: 'Triads & Inversions',
    subtitle: 'Major, Minor, Dim, Aug, Sus4, 1st/2nd inversions & slash chords',
    unlocked: true,
    lessonIds: ['M4L1', 'M4L2', 'M4L3'],
  },
  {
    id: 'M5',
    order: 5,
    icon: '✨',
    title: '7th Chords & Extensions',
    subtitle: 'Maj7, Dom7, Min7, m7♭5, shell voicings & add9/6 color tones',
    unlocked: true,
    lessonIds: ['M5L1', 'M5L2', 'M5L3'],
  },
  {
    id: 'M6',
    order: 6,
    icon: '🎵',
    title: 'Roman Numerals & Progressions',
    subtitle: 'Diatonic chords, I–V–vi–IV, ii–V–I, cadences & hearing chord jobs',
    unlocked: true,
    lessonIds: ['M6L1', 'M6L2', 'M6L3'],
  },
  {
    id: 'M7',
    order: 7,
    icon: '🌈',
    title: 'Modes & Borrowed Chords',
    subtitle: 'Secondary dominants V/V & V/vi, borrowed iv & ♭VII, Dorian & Mixolydian',
    unlocked: true,
    lessonIds: ['M7L1', 'M7L2', 'M7L3'],
  },
];

function tcStaffNoteQ({ id, cardId, lessonId, clef, keySig = 'C Major', targetMidi, prompt, subprompt, choices, answer, explanation, noteSpec = null }) {
  const noteObj = noteSpec || { midi: targetMidi, dur: 4 };
  return {
    id,
    cardId,
    lessonId,
    category: 'staff',
    type: 'staff_choice',
    badge: '🎼 Staff Reading',
    prompt,
    subprompt: subprompt || '',
    visual: { kind: 'staff', clef, keySig, notes: [noteObj], mode: 'melodic', showLabels: false },
    audio: tcNoteAudio(targetMidi, 1.1),
    slowAudio: null,
    choices,
    answer,
    keyboardSpec: null,
    explanation,
  };
}

function tcKeySigQ({ id, cardId, lessonId, clef = 'treble', keySig, prompt, subprompt, choices, answer, explanation, audioNotes }) {
  return {
    id,
    cardId,
    lessonId,
    category: 'staff',
    type: 'staff_choice',
    badge: '🎼 Key Signature',
    prompt,
    subprompt: subprompt || '',
    visual: { kind: 'staff', clef, keySig, notes: [], mode: 'keysig', showLabels: false, ariaLabel: `${clef === 'bass' ? 'Bass' : 'Treble'} key signature staff` },
    audio: tcChordAudio(audioNotes, 0.03, 1.25),
    slowAudio: null,
    choices,
    answer,
    keyboardSpec: null,
    explanation,
  };
}

function tcIntervalChoiceQ({ id, cardId, lessonId, rootMidi, targetId, optionIds, prompt, subprompt, harmonic = false, showStaff = false }) {
  const target = TC_INTERVALS.find(iv => iv.id === targetId);
  const choices = optionIds.map(oid => {
    const iv = TC_INTERVALS.find(x => x.id === oid);
    return {
      value: iv.id,
      label: iv.name,
      sub: iv.hook,
      audio: tcIntervalAudio(rootMidi, iv.semis, harmonic),
    };
  });
  return {
    id,
    cardId,
    lessonId,
    category: 'ear_intervals',
    type: 'ear_choice',
    badge: '🎧 Interval Ear',
    prompt,
    subprompt: subprompt || 'Tap ▶ Play Sound and match the song-hook feel.',
    visual: showStaff
      ? { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [rootMidi, rootMidi + target.semis], mode: harmonic ? 'chord' : 'melodic', showLabels: false }
      : null,
    audio: tcIntervalAudio(rootMidi, target.semis, harmonic),
    slowAudio: tcIntervalSlowAudio(rootMidi, target.semis),
    choices,
    answer: target.id,
    keyboardSpec: null,
    explanation: `${target.name} spans ${target.semis} half step${target.semis === 1 ? '' : 's'} — anchor it to "${target.hook}".`,
  };
}

function tcChordChoiceQ({ id, cardId, lessonId, rootMidi, targetId, optionIds, prompt, subprompt, showStaff = false, customMidis = null, customExplanation = null }) {
  const target = TC_CHORD_TYPES.find(ct => ct.id === targetId);
  const targetMidis = customMidis || target.intervals.map(iv => rootMidi + iv);
  const choices = optionIds.map(oid => {
    const ct = TC_CHORD_TYPES.find(x => x.id === oid);
    return {
      value: ct.id,
      label: ct.name,
      sub: ct.formula,
      audio: tcChordAudio(ct.intervals.map(iv => rootMidi + iv), 0.025, 1.3),
    };
  });
  return {
    id,
    cardId,
    lessonId,
    category: 'ear_chords',
    type: 'ear_choice',
    badge: '🎧 Chord Ear',
    prompt,
    subprompt: subprompt || 'Listen to the overall color first, then check the arpeggio if helpful.',
    visual: showStaff
      ? { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: targetMidis.map(m => ({ midi: m, dur: 4 })), mode: 'chord', showLabels: false }
      : null,
    audio: tcChordAudio(targetMidis, 0.024, 1.35),
    slowAudio: tcChordArpAudio(targetMidis, 0.22),
    choices,
    answer: target.id,
    keyboardSpec: null,
    explanation: customExplanation || `${target.name} (${target.formula}) sounds ${target.feel.toLowerCase()}.`,
  };
}

function tcRhythmChoiceQ({ id, cardId, lessonId, targetId, optionIds, prompt, subprompt, showVisual = false }) {
  const target = TC_RHYTHM_PATTERNS.find(r => r.id === targetId);
  const choices = optionIds.map(oid => {
    const pat = TC_RHYTHM_PATTERNS.find(x => x.id === oid);
    return {
      value: pat.id,
      label: pat.name,
      sub: pat.short,
      audio: tcRhythmAudio(pat.timeSig, pat.events, pat.bpm, 1),
    };
  });
  return {
    id,
    cardId,
    lessonId,
    category: 'rhythm',
    type: 'rhythm_choice',
    badge: '🥁 Rhythm Ear',
    prompt,
    subprompt: subprompt || 'Listen to the steady pulse underneath and match the rhythm pattern.',
    visual: showVisual
      ? { kind: 'rhythm', timeSig: target.timeSig, events: target.events, totalBeats: target.totalBeats, ariaLabel: 'Rhythm notation strip' }
      : null,
    audio: tcRhythmAudio(target.timeSig, target.events, target.bpm, 2),
    slowAudio: tcRhythmAudio(target.timeSig, target.events, Math.round(target.bpm * 0.78), 1),
    choices,
    answer: target.id,
    keyboardSpec: null,
    explanation: target.explanation,
  };
}

function tcProgressionChoiceQ({ id, cardId, lessonId, targetId, optionIds, prompt, subprompt }) {
  const target = TC_PROGRESSIONS.find(p => p.id === targetId);
  const choices = optionIds.map(oid => {
    const pr = TC_PROGRESSIONS.find(x => x.id === oid);
    return {
      value: pr.id,
      label: pr.label,
      sub: pr.example,
      audio: tcProgressionAudio(pr.chords, 0.74),
    };
  });
  return {
    id,
    cardId,
    lessonId,
    category: 'ear_progressions',
    type: 'ear_choice',
    badge: '🎵 Progression Ear',
    prompt,
    subprompt: subprompt || 'Follow the bass movement and emotional gravity of each chord.',
    visual: null,
    audio: tcProgressionAudio(target.chords, 0.84),
    slowAudio: tcProgressionAudio(target.chords, 1.12),
    choices,
    answer: target.id,
    keyboardSpec: null,
    explanation: target.explanation,
  };
}

function tcKeyboardBuildQ({ id, cardId, lessonId, prompt, subprompt, minMidi = 60, maxMidi = 72, rootMidi = 60, targetMidis, matchMode = 'pc', requireBassPc = null, targetLabel, explanation, audioOverride = null, visual = null }) {
  const sorted = [...targetMidis].sort((a, b) => a - b);
  return {
    id,
    cardId,
    lessonId,
    category: 'keyboard',
    type: 'keyboard',
    badge: '🎹 Build It',
    prompt,
    subprompt: subprompt || 'Tap the keys on the mini-keyboard below, then press Check Answer.',
    visual,
    audio: audioOverride || (sorted.length === 1 ? tcNoteAudio(sorted[0], 1.1) : tcChordAudio(sorted, 0.025, 1.35)),
    slowAudio: sorted.length >= 2 ? tcChordArpAudio(sorted, 0.24) : null,
    choices: [],
    answer: sorted,
    keyboardSpec: {
      minMidi,
      maxMidi,
      rootMidi,
      targetMidis: sorted,
      targetPcs: [...new Set(sorted.map(m => ((m % 12) + 12) % 12))].sort((a, b) => a - b),
      matchMode,
      requireBassPc,
      targetLabel: targetLabel || sorted.map(m => midiName(m, false)).join(' – '),
    },
    explanation,
  };
}

export const THEORY_LESSONS = [
  // ================= MODULE 1: READING & RHYTHM =================
  {
    id: 'M1L1',
    moduleId: 'M1',
    order: 1,
    code: '1.1',
    title: 'Treble & Bass Landmarks',
    summary: 'Spot Middle C, Treble G, and Bass F instantly instead of counting every line.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Three Anchor Landmarks Unlock the Whole Staff',
        title: 'Three Anchor Landmarks Unlock the Whole Staff',
        body: 'Great sight-readers rarely count lines from the bottom. Instead, they lock onto three anchors: Middle C (its own ledger line), Treble G (where the G-clef curls around line 2), and Bass F (between the two dots of the F-clef on line 4).',
        formula: 'Treble G4 (line 2) · Middle C4 (ledger) · Bass F3 (line 4)',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 2, label: 'C4' }, { midi: 67, dur: 2, label: 'G4' }, { midi: 72, dur: 2, label: 'C5' }], mode: 'melodic', showLabels: true },
        audio: tcMelodyAudio([60, 67, 72], 0.55, 0.7),
        compareA: { label: '▶ Hear Treble Anchors (C4–G4–C5)', audio: tcMelodyAudio([60, 67, 72], 0.5, 0.65) },
        compareB: { label: '▶ Hear Bass Anchors (C3–F3–C4)', audio: tcMelodyAudio([48, 53, 60], 0.5, 0.65) },
      },
      {
        heading: 'Bass Clef F-Line & Spaces (A–C–E–G)',
        title: 'Bass Clef F-Line & Spaces (A–C–E–G)',
        body: 'In the Bass clef, the two dots hug the F3 line (fourth line from the bottom). From there, step up one space to G3, or jump down a 4th to C3 in the second space.',
        formula: 'Bass Spaces: A2 · C3 · E3 · G3   |   Bass F3 = Line 4',
        visual: { kind: 'staff', clef: 'bass', keySig: 'C Major', notes: [{ midi: 48, dur: 2, label: 'C3' }, { midi: 53, dur: 2, label: 'F3' }, { midi: 60, dur: 2, label: 'C4' }], mode: 'melodic', showLabels: true },
        audio: tcMelodyAudio([48, 53, 60], 0.55, 0.7),
      },
    ],
    questions: [
      tcStaffNoteQ({
        id: 'M1L1_q1', cardId: 'tc_m1l1_1', lessonId: 'M1L1', clef: 'treble', targetMidi: 67,
        prompt: 'Which landmark note sits on the 2nd line of the Treble staff?',
        subprompt: 'Look at the curl of the Treble clef wrapping around this line.',
        choices: [
          { value: 'G4', label: 'G4', sub: 'Treble staff', audio: tcNoteAudio(67) },
          { value: 'E4', label: 'E4', sub: 'Treble staff', audio: tcNoteAudio(64) },
          { value: 'B4', label: 'B4', sub: 'Treble staff', audio: tcNoteAudio(71) },
          { value: 'C4', label: 'C4', sub: 'Treble staff', audio: tcNoteAudio(60) },
        ],
        answer: 'G4',
        explanation: 'The Treble clef is a stylized G that wraps around the 2nd line, marking G4.',
      }),
      tcStaffNoteQ({
        id: 'M1L1_q2', cardId: 'tc_m1l1_2', lessonId: 'M1L1', clef: 'bass', targetMidi: 53,
        prompt: 'Which Bass clef landmark sits on the 4th line between the two dots?',
        subprompt: 'Use the two dots on the Bass clef as your visual anchor.',
        choices: [
          { value: 'F3', label: 'F3', sub: 'Bass staff', audio: tcNoteAudio(53) },
          { value: 'D3', label: 'D3', sub: 'Bass staff', audio: tcNoteAudio(50) },
          { value: 'A3', label: 'A3', sub: 'Bass staff', audio: tcNoteAudio(57) },
          { value: 'C3', label: 'C3', sub: 'Bass staff', audio: tcNoteAudio(48) },
        ],
        answer: 'F3',
        explanation: 'The Bass clef dots frame line 4 directly, anchoring F3 below Middle C.',
      }),
      tcStaffNoteQ({
        id: 'M1L1_q3', cardId: 'tc_m1l1_3', lessonId: 'M1L1', clef: 'treble', targetMidi: 60,
        prompt: 'Which note sits on its own short ledger line just below the Treble staff?',
        subprompt: 'This note bridges Treble and Bass clefs.',
        choices: [
          { value: 'C4', label: 'C4', sub: 'Treble staff', audio: tcNoteAudio(60) },
          { value: 'D4', label: 'D4', sub: 'Treble staff', audio: tcNoteAudio(62) },
          { value: 'F4', label: 'F4', sub: 'Treble staff', audio: tcNoteAudio(65) },
          { value: 'A4', label: 'A4', sub: 'Treble staff', audio: tcNoteAudio(69) },
        ],
        answer: 'C4',
        explanation: 'Middle C (C4) rests on the first ledger line below the Treble staff and above the Bass staff.',
      }),
      tcKeyboardBuildQ({
        id: 'M1L1_q4', cardId: 'tc_m1l1_4', lessonId: 'M1L1',
        prompt: 'Tap the two Treble landmark notes shown on the staff.',
        subprompt: 'Read both staff positions, then select both keys on the mini-keyboard.',
        minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [60, 67], matchMode: 'exact',
        targetLabel: 'C4 – G4',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 2 }, { midi: 67, dur: 2 }], mode: 'melodic', showLabels: false },
        explanation: 'C4 (Middle C) and G4 (Treble G) form a clean Perfect 5th and anchor the lower half of the Treble staff.',
      }),
    ],
    ankiCardIds: ['tc_m1l1_1', 'tc_m1l1_2', 'tc_m1l1_3', 'tc_m1l1_4'],
    pianoLink: { kind: 'course', unitId: 'L1U1', label: 'Finding Home: Major & Minor Chords', why: 'Find Middle C and Treble G right on your piano!' },
  },

  {
    id: 'M1L2',
    moduleId: 'M1',
    order: 2,
    code: '1.2',
    title: 'Accidentals (♯, ♭, ♮)',
    summary: 'Raise by a half step with ♯, lower with ♭, cancel with ♮, and master enharmonic twins.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Sharps Lift, Flats Lower, Naturals Reset',
        title: 'Sharps Lift, Flats Lower, Naturals Reset',
        body: 'A sharp (♯) raises any note by 1 half step (the very next key to the right). A flat (♭) lowers it by 1 half step (left). A natural (♮) cancels an earlier sharp or flat for the rest of that measure.',
        formula: '♯ = +1 half step   |   ♭ = −1 half step   |   ♮ = back to white key',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 65, dur: 2, label: 'F4' }, { midi: 66, dur: 2, accOverride: '#', letterOverride: 'F', octaveOverride: 4, label: 'F♯4' }, { midi: 65, dur: 2, accOverride: 'natural', letterOverride: 'F', octaveOverride: 4, label: 'F♮4' }], mode: 'melodic', showLabels: true },
        audio: tcMelodyAudio([65, 66, 65], 0.55, 0.7),
        compareA: { label: '▶ Hear F → F♯ (Raise 1/2 step)', audio: tcMelodyAudio([65, 66], 0.52, 0.75) },
        compareB: { label: '▶ Hear B → B♭ (Lower 1/2 step)', audio: tcMelodyAudio([71, 70], 0.52, 0.75) },
      },
      {
        heading: 'Enharmonic Twins Share One Piano Key',
        title: 'Enharmonic Twins Share One Piano Key',
        body: 'Every black key has two names depending on the key signature: F♯ and G♭ press the exact same key and produce the exact same pitch! Even white keys have enharmonic neighbors (like E♯ = F and C♭ = B).',
        formula: 'F♯ = G♭  ·  C♯ = D♭  ·  A♯ = B♭  ·  E♯ = F',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 66, dur: 2, accOverride: '#', letterOverride: 'F', octaveOverride: 4, label: 'F♯4' }, { midi: 66, dur: 2, accOverride: 'b', letterOverride: 'G', octaveOverride: 4, label: 'G♭4' }], mode: 'melodic', showLabels: true },
        audio: tcMelodyAudio([66, 66], 0.55, 0.75),
      },
    ],
    questions: [
      tcStaffNoteQ({
        id: 'M1L2_q1', cardId: 'tc_m1l2_1', lessonId: 'M1L2', clef: 'treble', targetMidi: 66,
        noteSpec: { midi: 66, dur: 4, accOverride: '#', letterOverride: 'F', octaveOverride: 4 },
        prompt: 'Identify this altered note on the Treble staff.',
        subprompt: 'Read the staff position and the accidental symbol in front of the note.',
        choices: [
          { value: 'F#4', label: 'F♯4', sub: 'Treble staff', audio: tcNoteAudio(66) },
          { value: 'F4', label: 'F♮4', sub: 'Treble staff', audio: tcNoteAudio(65) },
          { value: 'G#4', label: 'G♯4', sub: 'Treble staff', audio: tcNoteAudio(68) },
          { value: 'Eb4', label: 'E♭4', sub: 'Treble staff', audio: tcNoteAudio(63) },
        ],
        answer: 'F#4',
        explanation: 'A sharp in front of first-space F4 raises it 1 half step to the black key F♯4.',
      }),
      tcStaffNoteQ({
        id: 'M1L2_q2', cardId: 'tc_m1l2_2', lessonId: 'M1L2', clef: 'treble', targetMidi: 70,
        noteSpec: { midi: 70, dur: 4, accOverride: 'b', letterOverride: 'B', octaveOverride: 4 },
        prompt: 'Identify this altered note on the Treble staff.',
        subprompt: 'Read the line position and check the accidental symbol in front of it.',
        choices: [
          { value: 'Bb4', label: 'B♭4', sub: 'Treble staff', audio: tcNoteAudio(70) },
          { value: 'B4', label: 'B♮4', sub: 'Treble staff', audio: tcNoteAudio(71) },
          { value: 'Ab4', label: 'A♭4', sub: 'Treble staff', audio: tcNoteAudio(68) },
          { value: 'Db5', label: 'D♭5', sub: 'Treble staff', audio: tcNoteAudio(73) },
        ],
        answer: 'Bb4',
        explanation: 'The flat lowers middle-line B4 by 1 half step to B♭4 (the top black key of the group of 3).',
      }),
      {
        id: 'M1L2_q3', cardId: 'tc_m1l2_3', lessonId: 'M1L2', category: 'staff', type: 'staff_choice',
        badge: '🎼 Enharmonics',
        prompt: 'Which note is the exact enharmonic twin (same piano key) as F♯4?',
        subprompt: 'Listen: both spellings sound identical.',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 66, dur: 4, accOverride: '#', letterOverride: 'F', octaveOverride: 4 }], mode: 'melodic', showLabels: false },
        audio: tcNoteAudio(66, 1.1),
        slowAudio: null,
        choices: [
          { value: 'Gb4', label: 'G♭4', sub: '', audio: tcNoteAudio(66) },
          { value: 'Fb4', label: 'F♭4', sub: '', audio: tcNoteAudio(64) },
          { value: 'Ab4', label: 'A♭4', sub: '', audio: tcNoteAudio(68) },
          { value: 'Eb4', label: 'E♭4', sub: '', audio: tcNoteAudio(63) },
        ],
        answer: 'Gb4',
        explanation: 'F♯ and G♭ sit on the exact same black key right between F and G.',
      },
      tcKeyboardBuildQ({
        id: 'M1L2_q4', cardId: 'tc_m1l2_4', lessonId: 'M1L2',
        prompt: 'Tap E♭4 on the inline mini-keyboard.',
        subprompt: 'Find E4 on the mini-keyboard, then apply the flat accidental.',
        minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [63], matchMode: 'exact',
        targetLabel: 'E♭4 (D♯4)',
        explanation: 'E♭4 is the right-hand black key in the group of two, one half step below E4.',
      }),
    ],
    ankiCardIds: ['tc_m1l2_1', 'tc_m1l2_2', 'tc_m1l2_3', 'tc_m1l2_4'],
    pianoLink: { kind: 'course', unitId: 'L2U6', label: 'Playing in G Major (1 Sharp: F♯)', why: 'Put sharps into action with F♯ in G Major & Bach Minuet!' },
  },

  {
    id: 'M1L3',
    moduleId: 'M1',
    order: 3,
    code: '1.3',
    title: 'Note Values, Meter & Syncopation',
    summary: 'Hear and recognize 4/4, 3/4 waltz, 6/8 sway, dotted rhythms, rests & syncopated ties.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Durations & Dots: A Dot Adds Half',
        title: 'Durations & Dots: A Dot Adds Half',
        body: 'In 4/4 time, a Quarter note gets 1 beat, a Half note gets 2, and a Whole note gets 4. Adding a dot lengthens any note by half its own value — so a Dotted Quarter lasts 1.5 beats, creating that infectious pop bounce.',
        formula: '♩ = 1 beat  ·  ♩. = 1.5 beats  ·  Half = 2 beats  ·  ♫ = ½ + ½',
        visual: { kind: 'rhythm', timeSig: '4/4', totalBeats: 4, events: TC_RHYTHM_PATTERNS[2].events },
        audio: tcRhythmAudio('4/4', TC_RHYTHM_PATTERNS[2].events, 90, 2),
        compareA: { label: '▶ Hear Straight 4/4', audio: tcRhythmAudio('4/4', TC_RHYTHM_PATTERNS[0].events, 94, 1) },
        compareB: { label: '▶ Hear Dotted Bounce', audio: tcRhythmAudio('4/4', TC_RHYTHM_PATTERNS[2].events, 90, 1) },
      },
      {
        heading: 'Simple Meter (4/4, 3/4) vs. Compound Sway (6/8)',
        title: 'Simple Meter (4/4, 3/4) vs. Compound Sway (6/8)',
        body: '3/4 feels like a ONE-two-three waltz. 6/8 groups six eighths into TWO rocking pulses of three (ONE-two-three, FOUR-five-six) — the heartbeat of ballads like "Hallelujah" and "Perfect".',
        formula: '3/4 = 3 pulses of 2   |   6/8 = 2 pulses of 3',
        visual: { kind: 'rhythm', timeSig: '6/8', totalBeats: 3, events: TC_RHYTHM_PATTERNS[8].events },
        audio: tcRhythmAudio('6/8', TC_RHYTHM_PATTERNS[8].events, 84, 2),
      },
    ],
    questions: [
      tcRhythmChoiceQ({
        id: 'M1L3_q1', cardId: 'tc_m1l3_1', lessonId: 'M1L3',
        targetId: 'r_44_dotted_pop',
        optionIds: ['r_44_dotted_pop', 'r_44_quarters', 'r_44_eighths_pop', 'r_44_half_notes'],
        prompt: 'Listen to this 4/4 groove. Which rhythm pattern matches what you hear?',
        showVisual: true,
      }),
      tcRhythmChoiceQ({
        id: 'M1L3_q2', cardId: 'tc_m1l3_2', lessonId: 'M1L3',
        targetId: 'r_34_waltz',
        optionIds: ['r_34_waltz', 'r_44_quarters', 'r_68_compound', 'r_44_triplet'],
        prompt: 'Hear the meter pulse. Which time signature & feel is playing?',
        subprompt: 'Count the strong kick downbeat and see how many beats pass before it returns.',
        showVisual: false,
      }),
      tcRhythmChoiceQ({
        id: 'M1L3_q3', cardId: 'tc_m1l3_3', lessonId: 'M1L3',
        targetId: 'r_44_syncopated_tie',
        optionIds: ['r_44_syncopated_tie', 'r_44_eighths_pop', 'r_44_rest_beat2', 'r_44_quarters'],
        prompt: 'Read the rhythm strip and listen. Which 4/4 rhythm pattern matches what you hear?',
        showVisual: true,
      }),
      tcRhythmChoiceQ({
        id: 'M1L3_q4', cardId: 'tc_m1l3_4', lessonId: 'M1L3',
        targetId: 'r_68_compound',
        optionIds: ['r_68_compound', 'r_34_half_quarter', 'r_44_quarters', 'r_44_rest_beat2'],
        prompt: 'Listen to the pulse and grouping. Which meter & rhythm pattern is playing?',
        subprompt: 'Count the strong pulses and feel how each beat subdivides.',
        showVisual: false,
      }),
    ],
    ankiCardIds: ['tc_m1l3_1', 'tc_m1l3_2', 'tc_m1l3_3', 'tc_m1l3_4'],
    pianoLink: { kind: 'course', unitId: 'L2U5', label: '3/4 Waltz Sway: Hallelujah & Perfect', why: 'Feel 3/4 waltz meter live on your piano!' },
  },

  // ================= MODULE 2: INTERVALS & EAR TRAINING =================
  {
    id: 'M2L1',
    moduleId: 'M2',
    order: 1,
    code: '2.1',
    title: 'Half Steps, Whole Steps & Magnets',
    summary: 'Hear the 1-half-step magnetic crunch vs. the smooth 2-half-step whole step.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Half Step (m2) = Musical Gravity',
        title: 'Half Step (m2) = Musical Gravity',
        body: 'A Half Step (Minor 2nd) is the smallest distance on a piano — adjacent keys with zero keys between them (like B→C or E→F). That razor-close distance creates intense pull, like the "Jaws" theme or a leading tone pulling home.',
        formula: 'Half Step (m2) = 1 semitone   |   Whole Step (M2) = 2 semitones',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 71, dur: 2, label: 'B4' }, { midi: 72, dur: 2, label: 'C5' }, { midi: 60, dur: 2, label: 'C4' }, { midi: 62, dur: 2, label: 'D4' }], mode: 'melodic', showLabels: true },
        audio: tcIntervalAudio(60, 1, false),
        compareA: { label: '▶ Hear Half Step (C → D♭)', audio: tcIntervalAudio(60, 1, false) },
        compareB: { label: '▶ Hear Whole Step (C → D)', audio: tcIntervalAudio(60, 2, false) },
      },
    ],
    questions: [
      tcIntervalChoiceQ({
        id: 'M2L1_q1', cardId: 'tc_m2l1_1', lessonId: 'M2L1', rootMidi: 64, targetId: 'm2',
        optionIds: ['m2', 'M2', 'm3', 'P4'],
        prompt: 'Listen carefully to these two notes. Which interval do you hear?',
      }),
      tcIntervalChoiceQ({
        id: 'M2L1_q2', cardId: 'tc_m2l1_2', lessonId: 'M2L1', rootMidi: 62, targetId: 'M2',
        optionIds: ['m2', 'M2', 'M3', 'P5'],
        prompt: 'Listen to the opening two notes. Which interval do you hear?',
        subprompt: 'Listen to the distance between the two notes — is it a half step, whole step, or wider leap?',
      }),
      tcKeyboardBuildQ({
        id: 'M2L1_q3', cardId: 'tc_m2l1_3', lessonId: 'M2L1',
        prompt: 'Build a Half Step (Minor 2nd) UP from E4 on the mini-keyboard.',
        subprompt: 'Select E4 and the note 1 half step above it on the mini-keyboard.',
        minMidi: 60, maxMidi: 72, rootMidi: 64, targetMidis: [64, 65], matchMode: 'exact',
        targetLabel: 'E4 – F4',
        audioOverride: tcIntervalAudio(64, 1, false),
        explanation: 'E to F is a natural white-key half step (1 semitone) with no black key in between.',
      }),
      tcKeyboardBuildQ({
        id: 'M2L1_q4', cardId: 'tc_m2l1_4', lessonId: 'M2L1',
        prompt: 'Build a Whole Step (Major 2nd) UP from E4 on the mini-keyboard.',
        subprompt: 'Select E4 and the note a Whole Step above it on the mini-keyboard.',
        minMidi: 60, maxMidi: 72, rootMidi: 64, targetMidis: [64, 66], matchMode: 'exact',
        targetLabel: 'E4 – F♯4',
        audioOverride: tcIntervalAudio(64, 2, false),
        explanation: 'Since E→F is only 1 half step, a full Whole Step up from E lands on F♯.',
      }),
    ],
    ankiCardIds: ['tc_m2l1_1', 'tc_m2l1_2', 'tc_m2l1_3', 'tc_m2l1_4'],
    pianoLink: { kind: 'course', unitId: 'L1U3', label: 'Half-Step Magnets: G7 → C', why: 'Feel the half-step magnetic pull of B→C and F→E on piano!' },
  },

  {
    id: 'M2L2',
    moduleId: 'M2',
    order: 2,
    code: '2.2',
    title: '2nds, 3rds, 4ths & 5ths by Ear',
    summary: 'Distinguish Minor 3rd, Major 3rd, Perfect 4th, Tritone, and Perfect 5th using song hooks.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: '3rds Give Emotion; 4ths & 5ths Give Architecture',
        title: '3rds Give Emotion; 4ths & 5ths Give Architecture',
        body: 'Minor 3rd (3 half steps, "Greensleeves") sounds tender and moody; Major 3rd (4 half steps, "Oh When the Saints") sounds sunny. Perfect 4th ("Here Comes the Bride") lifts expectantly, while Perfect 5th ("Star Wars") sounds heroic and solid.',
        formula: 'm3 = 3  ·  M3 = 4  ·  P4 = 5  ·  TT = 6  ·  P5 = 7 semitones',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 2, label: 'C4' }, { midi: 64, dur: 2, label: 'E4 (M3)' }, { midi: 65, dur: 2, label: 'F4 (P4)' }, { midi: 67, dur: 2, label: 'G4 (P5)' }], mode: 'melodic', showLabels: true },
        audio: tcIntervalAudio(60, 7, false),
        compareA: { label: '▶ Hear Minor 3rd (C–E♭)', audio: tcIntervalAudio(60, 3, false) },
        compareB: { label: '▶ Hear Major 3rd (C–E)', audio: tcIntervalAudio(60, 4, false) },
      },
    ],
    questions: [
      tcIntervalChoiceQ({
        id: 'M2L2_q1', cardId: 'tc_m2l2_1', lessonId: 'M2L2', rootMidi: 60, targetId: 'M3',
        optionIds: ['m3', 'M3', 'P4', 'P5'],
        prompt: 'Listen to this interval. Which color do you hear?',
      }),
      tcIntervalChoiceQ({
        id: 'M2L2_q2', cardId: 'tc_m2l2_2', lessonId: 'M2L2', rootMidi: 62, targetId: 'm3',
        optionIds: ['M2', 'm3', 'M3', 'P4'],
        prompt: 'Listen to these two notes. Which interval do you hear?',
      }),
      tcIntervalChoiceQ({
        id: 'M2L2_q3', cardId: 'tc_m2l2_3', lessonId: 'M2L2', rootMidi: 60, targetId: 'P4',
        optionIds: ['M3', 'P4', 'TT', 'P5'],
        prompt: 'Listen carefully to the leap between these two notes. Which interval is it?',
      }),
      tcIntervalChoiceQ({
        id: 'M2L2_q4', cardId: 'tc_m2l2_4', lessonId: 'M2L2', rootMidi: 60, targetId: 'P5',
        optionIds: ['M3', 'P4', 'TT', 'P5'],
        prompt: 'Listen to this open interval. Which interval do you hear?',
      }),
      tcKeyboardBuildQ({
        id: 'M2L2_q5', cardId: 'tc_m2l2_5', lessonId: 'M2L2',
        prompt: 'Build a Perfect 5th UP from D4 on the mini-keyboard.',
        subprompt: 'Select D4 and the note a Perfect 5th above it, then press Check Answer.',
        minMidi: 60, maxMidi: 72, rootMidi: 62, targetMidis: [62, 69], matchMode: 'exact',
        targetLabel: 'D4 – A4',
        audioOverride: tcIntervalAudio(62, 7, false),
        explanation: '7 half steps above D4 lands cleanly on A4 — a resonant Perfect 5th.',
      }),
    ],
    ankiCardIds: ['tc_m2l2_1', 'tc_m2l2_2', 'tc_m2l2_3', 'tc_m2l2_4', 'tc_m2l2_5'],
    pianoLink: { kind: 'course', unitId: 'L1U1', label: 'Finding Home: Major & Minor Chords', why: 'Hear Major vs Minor 3rds inside real C and Cm chords!' },
  },

  {
    id: 'M2L3',
    moduleId: 'M2',
    order: 3,
    code: '2.3',
    title: '6ths, 7ths & Octaves (Song Hooks)',
    summary: 'Hear wide expressive leaps by comparing them to the Octave right above them.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Hear Wide Intervals Backwards From the Octave',
        title: 'Hear Wide Intervals Backwards From the Octave',
        body: 'Wide leaps feel effortless when you compare them to the Perfect Octave (12 half steps, "Somewhere Over the Rainbow"). A Major 7th stops just 1 half step shy (dreamy tension); a Minor 7th stops 2 half steps shy (jazzy stretch); Major 6th ("My Bonnie") feels bright and sweet.',
        formula: 'm6 = 8  ·  M6 = 9  ·  m7 = 10  ·  M7 = 11  ·  P8 = 12',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 2, label: 'C4' }, { midi: 69, dur: 2, label: 'A4 (M6)' }, { midi: 71, dur: 2, label: 'B4 (M7)' }, { midi: 72, dur: 2, label: 'C5 (P8)' }], mode: 'melodic', showLabels: true },
        audio: tcIntervalAudio(60, 9, false),
        compareA: { label: '▶ Hear Major 6th (C–A)', audio: tcIntervalAudio(60, 9, false) },
        compareB: { label: '▶ Hear Major 7th (C–B)', audio: tcIntervalAudio(60, 11, false) },
      },
    ],
    questions: [
      tcIntervalChoiceQ({
        id: 'M2L3_q1', cardId: 'tc_m2l3_1', lessonId: 'M2L3', rootMidi: 60, targetId: 'M6',
        optionIds: ['m6', 'M6', 'm7', 'P8'],
        prompt: 'Listen to this wide interval. Which interval do you hear?',
      }),
      tcIntervalChoiceQ({
        id: 'M2L3_q2', cardId: 'tc_m2l3_2', lessonId: 'M2L3', rootMidi: 60, targetId: 'm7',
        optionIds: ['M6', 'm7', 'M7', 'P8'],
        prompt: 'Listen closely to this wide interval and compare it to an octave. Which interval is it?',
      }),
      tcIntervalChoiceQ({
        id: 'M2L3_q3', cardId: 'tc_m2l3_3', lessonId: 'M2L3', rootMidi: 60, targetId: 'M7',
        optionIds: ['m6', 'm7', 'M7', 'P8'],
        prompt: 'Listen to the distance and tension of this wide leap. Which interval do you hear?',
      }),
      tcIntervalChoiceQ({
        id: 'M2L3_q4', cardId: 'tc_m2l3_4', lessonId: 'M2L3', rootMidi: 60, targetId: 'P8',
        optionIds: ['M6', 'm7', 'M7', 'P8'],
        prompt: 'Listen to these two notes. Which wide interval do you hear?',
      }),
    ],
    ankiCardIds: ['tc_m2l3_1', 'tc_m2l3_2', 'tc_m2l3_3', 'tc_m2l3_4'],
    pianoLink: { kind: 'course', unitId: 'L4U6', label: 'Pentatonic Fills & Playing by Ear', why: 'Use wide interval anchors to pick out melodies by ear!' },
  },

  // ================= MODULE 3: SCALES & KEY SIGNATURES =================
  {
    id: 'M3L1',
    moduleId: 'M3',
    order: 1,
    code: '3.1',
    title: 'Major & Minor Scale Formulas',
    summary: 'Build any Major or Natural Minor scale by ear and half-step/whole-step blueprint.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'One Formula Builds Every Major Scale',
        title: 'One Formula Builds Every Major Scale',
        body: 'Every Major scale follows the exact same staircase: W–W–H–W–W–W–H (half steps only between degrees 3–4 and 7–8). Natural Minor shifts those half steps to 2–3 and 5–6 (W–H–W–W–H–W–W), lowering the 3rd, 6th, and 7th.',
        formula: 'Major: W–W–H–W–W–W–H   |   Natural Minor: W–H–W–W–H–W–W',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [60, 62, 64, 65, 67, 69, 71, 72].map(m => ({ midi: m, dur: 1 })), mode: 'melodic', showLabels: false },
        audio: tcMelodyAudio([60, 62, 64, 65, 67, 69, 71, 72], 0.3, 0.42),
        compareA: { label: '▶ Hear C Major Scale', audio: tcMelodyAudio([60, 62, 64, 65, 67, 69, 71, 72], 0.28, 0.4) },
        compareB: { label: '▶ Hear C Natural Minor', audio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 70, 72], 0.28, 0.4) },
      },
    ],
    questions: [
      {
        id: 'M3L1_q1', cardId: 'tc_m3l1_1', lessonId: 'M3L1', category: 'ear_intervals', type: 'ear_choice',
        badge: '🎧 Scale Ear',
        prompt: 'Listen to this scale from bottom to top. Which scale do you hear?',
        subprompt: 'Pay attention to the 3rd degree, the top notes, and how many notes are in the scale.',
        visual: null,
        audio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 70, 72], 0.3, 0.42),
        slowAudio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 70, 72], 0.46, 0.55),
        choices: [
          { value: 'nat_min', label: 'Natural Minor', sub: '1–2–♭3–4–5–♭6–♭7–8', audio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 70, 72], 0.28, 0.4) },
          { value: 'major', label: 'Major Scale', sub: '1–2–3–4–5–6–7–8', audio: tcMelodyAudio([60, 62, 64, 65, 67, 69, 71, 72], 0.28, 0.4) },
          { value: 'harm_min', label: 'Harmonic Minor', sub: '1–2–♭3–4–5–♭6–♮7–8', audio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 71, 72], 0.28, 0.4) },
          { value: 'pent_maj', label: 'Major Pentatonic', sub: '1–2–3–5–6–8', audio: tcMelodyAudio([60, 62, 64, 67, 69, 72], 0.3, 0.45) },
        ],
        answer: 'nat_min',
        keyboardSpec: null,
        explanation: 'Natural Minor lowers the 3rd, 6th, and 7th degrees (E♭, A♭, B♭ in C minor) for a smooth, reflective sound.',
      },
      {
        id: 'M3L1_q2', cardId: 'tc_m3l1_2', lessonId: 'M3L1', category: 'staff', type: 'staff_choice',
        badge: '🎼 Scale Formula',
        prompt: 'Which black key is required to complete the G Major scale (W–W–H–W–W–W–H)?',
        subprompt: 'Apply the Major scale step formula starting on G.',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 67, dur: 2 }, { midi: 69, dur: 2 }, { midi: 71, dur: 2 }, { midi: 72, dur: 2 }, { midi: 74, dur: 2 }, { midi: 76, dur: 2 }], mode: 'melodic', showLabels: false, ariaLabel: 'First six notes of G Major scale on treble staff' },
        audio: tcMelodyAudio([67, 69, 71, 72, 74, 76, 78, 79], 0.28, 0.42),
        slowAudio: null,
        choices: [
          { value: 'F#', label: 'F♯', sub: '', audio: tcMelodyAudio([78, 79], 0.42, 0.65) },
          { value: 'Bb', label: 'B♭', sub: '', audio: tcMelodyAudio([70, 72], 0.42, 0.65) },
          { value: 'C#', label: 'C♯', sub: '', audio: tcMelodyAudio([73, 74], 0.42, 0.65) },
          { value: 'Eb', label: 'E♭', sub: '', audio: tcMelodyAudio([75, 74], 0.42, 0.65) },
        ],
        answer: 'F#',
        keyboardSpec: null,
        explanation: 'Raising F to F♯ creates the final half-step pull (7→8) into G, completing the Major scale formula.',
      },
      tcKeyboardBuildQ({
        id: 'M3L1_q3', cardId: 'tc_m3l1_3', lessonId: 'M3L1',
        prompt: 'Build the first 5 notes of the D Major scale on the mini-keyboard.',
        subprompt: 'Start on D4 and apply the Major scale step formula.',
        minMidi: 60, maxMidi: 72, rootMidi: 62, targetMidis: [62, 64, 66, 67, 69], matchMode: 'exact',
        targetLabel: 'D – E – F♯ – G – A',
        audioOverride: tcMelodyAudio([62, 64, 66, 67, 69], 0.34, 0.5),
        explanation: 'D Major starts D–E (W), E–F♯ (W), F♯–G (H), G–A (W) — using F♯ as its bright Major 3rd.',
      }),
      {
        id: 'M3L1_q4', cardId: 'tc_m3l1_4', lessonId: 'M3L1', category: 'ear_intervals', type: 'ear_choice',
        badge: '🎧 Scale Ear',
        prompt: 'Listen carefully to this ascending scale. Which scale do you hear?',
        subprompt: 'Pay close attention to the 3rd, 6th, and 7th scale degrees.',
        visual: null,
        audio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 71, 72], 0.32, 0.44),
        slowAudio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 71, 72], 0.48, 0.55),
        choices: [
          { value: 'harm_min', label: 'Harmonic Minor', sub: '', audio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 71, 72], 0.28, 0.4) },
          { value: 'nat_min', label: 'Natural Minor', sub: '', audio: tcMelodyAudio([60, 62, 63, 65, 67, 68, 70, 72], 0.28, 0.4) },
          { value: 'major', label: 'Major Scale', sub: '', audio: tcMelodyAudio([60, 62, 64, 65, 67, 69, 71, 72], 0.28, 0.4) },
          { value: 'dorian', label: 'Dorian Mode', sub: '', audio: tcMelodyAudio([60, 62, 63, 65, 67, 69, 70, 72], 0.28, 0.4) },
        ],
        answer: 'harm_min',
        keyboardSpec: null,
        explanation: 'Harmonic Minor raises the 7th degree a half step so minor keys get a strong dominant leading tone into Home.',
      },
    ],
    ankiCardIds: ['tc_m3l1_1', 'tc_m3l1_2', 'tc_m3l1_3', 'tc_m3l1_4'],
    pianoLink: { kind: 'course', unitId: 'L2U6', label: 'Playing in G Major (1 Sharp: F♯)', why: 'Play the W–W–H–W–W–W–H formula live in G Major!' },
  },

  {
    id: 'M3L2',
    moduleId: 'M3',
    order: 2,
    code: '3.2',
    title: 'Circle of Fifths & Sharp/Flat Keys',
    summary: 'Name any Major key signature in 2 seconds flat using the last-sharp and next-to-last-flat tricks.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Two Instant Shortcuts for Reading Any Key Signature',
        title: 'Two Instant Shortcuts for Reading Any Key Signature',
        body: 'For SHARP keys: go 1 half step UP from the LAST sharp (e.g., 2 sharps F♯–C♯ → C♯ + ½ = D Major!). For FLAT keys: look at the SECOND-TO-LAST flat (e.g., 3 flats B♭–E♭–A♭ → E♭ Major!). Just memorize 1 flat = F Major.',
        formula: 'Last ♯ + ½ step = Major Key   |   2nd-to-last ♭ = Major Key',
        visual: { kind: 'staff', clef: 'treble', keySig: 'D Major', notes: [], mode: 'keysig', showLabels: true },
        audio: tcChordAudio([62, 66, 69], 0.03, 1.3),
        compareA: { label: '▶ Hear D Major (2♯)', audio: tcChordAudio([62, 66, 69], 0.025, 1.25) },
        compareB: { label: '▶ Hear E♭ Major (3♭)', audio: tcChordAudio([63, 67, 70], 0.025, 1.25) },
      },
    ],
    questions: [
      tcKeySigQ({
        id: 'M3L2_q1', cardId: 'tc_m3l2_1', lessonId: 'M3L2', keySig: 'D Major',
        prompt: 'Which Major key matches this key signature?',
        subprompt: 'Read the sharps on the staff and apply the sharp-key shortcut.',
        audioNotes: [62, 66, 69],
        choices: [
          { value: 'D Major', label: 'D Major', sub: 'Major key', audio: tcChordAudio([62, 66, 69]) },
          { value: 'G Major', label: 'G Major', sub: 'Major key', audio: tcChordAudio([67, 71, 74]) },
          { value: 'A Major', label: 'A Major', sub: 'Major key', audio: tcChordAudio([69, 73, 76]) },
          { value: 'Bb Major', label: 'B♭ Major', sub: 'Major key', audio: tcChordAudio([58, 62, 65]) },
        ],
        answer: 'D Major',
        explanation: 'The last sharp is C♯; stepping 1 half step up lands directly on D Major.',
      }),
      tcKeySigQ({
        id: 'M3L2_q2', cardId: 'tc_m3l2_2', lessonId: 'M3L2', keySig: 'Eb Major',
        prompt: 'Which Major key matches this key signature?',
        subprompt: 'Read the flats on the staff and apply the flat-key shortcut.',
        audioNotes: [63, 67, 70],
        choices: [
          { value: 'Eb Major', label: 'E♭ Major', sub: 'Major key', audio: tcChordAudio([63, 67, 70]) },
          { value: 'Bb Major', label: 'B♭ Major', sub: 'Major key', audio: tcChordAudio([58, 62, 65]) },
          { value: 'Ab Major', label: 'A♭ Major', sub: 'Major key', audio: tcChordAudio([68, 72, 75]) },
          { value: 'F Major', label: 'F Major', sub: 'Major key', audio: tcChordAudio([65, 69, 72]) },
        ],
        answer: 'Eb Major',
        explanation: 'With 3 flats (B♭, E♭, A♭), the second-to-last flat is E♭, naming E♭ Major instantly.',
      }),
      tcKeySigQ({
        id: 'M3L2_q3', cardId: 'tc_m3l2_3', lessonId: 'M3L2', keySig: 'A Major',
        prompt: 'Identify the Major key shown by this key signature.',
        audioNotes: [69, 73, 76],
        choices: [
          { value: 'A Major', label: 'A Major', sub: 'Major key', audio: tcChordAudio([69, 73, 76]) },
          { value: 'E Major', label: 'E Major', sub: 'Major key', audio: tcChordAudio([64, 68, 71]) },
          { value: 'D Major', label: 'D Major', sub: 'Major key', audio: tcChordAudio([62, 66, 69]) },
          { value: 'G Major', label: 'G Major', sub: 'Major key', audio: tcChordAudio([67, 71, 74]) },
        ],
        answer: 'A Major',
        explanation: 'Going 1 half step up from the 3rd sharp (G♯) gives A Major.',
      }),
      tcKeySigQ({
        id: 'M3L2_q4', cardId: 'tc_m3l2_4', lessonId: 'M3L2', keySig: 'F Major',
        prompt: 'Which Major key matches this key signature?',
        audioNotes: [65, 69, 72],
        choices: [
          { value: 'F Major', label: 'F Major', sub: 'Major key', audio: tcChordAudio([65, 69, 72]) },
          { value: 'Bb Major', label: 'B♭ Major', sub: 'Major key', audio: tcChordAudio([58, 62, 65]) },
          { value: 'C Major', label: 'C Major', sub: 'Major key', audio: tcChordAudio([60, 64, 67]) },
          { value: 'G Major', label: 'G Major', sub: 'Major key', audio: tcChordAudio([67, 71, 74]) },
        ],
        answer: 'F Major',
        explanation: 'F Major sits one step counter-clockwise from C on the Circle of Fifths with 1 flat (B♭).',
      }),
    ],
    ankiCardIds: ['tc_m3l2_1', 'tc_m3l2_2', 'tc_m3l2_3', 'tc_m3l2_4'],
    pianoLink: { kind: 'jam_wheel', key: { root: 7, mode: 'maj' }, label: 'Jam → Circle of Fifths Wheel', why: 'Spin the interactive Circle of Fifths Chord Wheel in Jam Studio!' },
  },

  {
    id: 'M3L3',
    moduleId: 'M3',
    order: 3,
    code: '3.3',
    title: 'Relative Major & Minor Keys',
    summary: 'Every key signature has two homes: find any relative minor 3 half steps below its Major twin.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Same Notes, Different Home Base',
        title: 'Same Notes, Different Home Base',
        body: 'C Major and A Minor share all the exact same white keys — zero sharps or flats! To find any Major key’s Relative Minor, step 3 half steps (a Minor 3rd) DOWN from the Major root: C → A, G → E, F → D, B♭ → G.',
        formula: 'Relative Minor = Major Root − 3 half steps (e.g. G → Em, F → Dm)',
        visual: { kind: 'staff', clef: 'treble', keySig: 'G Major', notes: [{ midi: 67, dur: 2, label: 'G Maj' }, { midi: 64, dur: 2, label: 'E min' }], mode: 'melodic', showLabels: true },
        audio: tcProgressionAudio([[43, 59, 62, 67], [40, 59, 64, 67]], 0.9),
        compareA: { label: '▶ Hear G Major Home', audio: tcChordAudio([43, 59, 62, 67]) },
        compareB: { label: '▶ Hear E Minor Relative', audio: tcChordAudio([40, 59, 64, 67]) },
      },
    ],
    questions: [
      tcKeySigQ({
        id: 'M3L3_q1', cardId: 'tc_m3l3_1', lessonId: 'M3L3', keySig: 'G Major',
        prompt: 'What is the Relative Minor of G Major (sharing 1 sharp: F♯)?',
        subprompt: 'Use the relative-minor relationship from G Major.',
        audioNotes: [64, 67, 71],
        choices: [
          { value: 'E Minor', label: 'E Minor', sub: 'Minor key', audio: tcChordAudio([64, 67, 71]) },
          { value: 'D Minor', label: 'D Minor', sub: 'Minor key', audio: tcChordAudio([62, 65, 69]) },
          { value: 'A Minor', label: 'A Minor', sub: 'Minor key', audio: tcChordAudio([69, 72, 76]) },
          { value: 'B Minor', label: 'B Minor', sub: 'Minor key', audio: tcChordAudio([59, 62, 66]) },
        ],
        answer: 'E Minor',
        explanation: 'Stepping 3 half steps down from G lands on E, so E Minor shares G Major’s 1 sharp (F♯).',
      }),
      tcKeySigQ({
        id: 'M3L3_q2', cardId: 'tc_m3l3_2', lessonId: 'M3L3', keySig: 'F Major',
        prompt: 'Which minor key shares F Major’s 1 flat (B♭)?',
        subprompt: 'Find the relative minor that shares this key signature.',
        audioNotes: [62, 65, 69],
        choices: [
          { value: 'D Minor', label: 'D Minor', sub: 'Minor key', audio: tcChordAudio([62, 65, 69]) },
          { value: 'G Minor', label: 'G Minor', sub: 'Minor key', audio: tcChordAudio([67, 70, 74]) },
          { value: 'C Minor', label: 'C Minor', sub: 'Minor key', audio: tcChordAudio([60, 63, 67]) },
          { value: 'A Minor', label: 'A Minor', sub: 'Minor key', audio: tcChordAudio([69, 72, 76]) },
        ],
        answer: 'D Minor',
        explanation: 'D is 3 half steps below F, making D Minor the relative minor of F Major (1 flat: B♭).',
      }),
      tcKeySigQ({
        id: 'M3L3_q3', cardId: 'tc_m3l3_3', lessonId: 'M3L3', keySig: 'Eb Major',
        prompt: 'Which Major key is the Relative Major of C Minor (sharing this key signature)?',
        subprompt: 'Find the Major key that shares this key signature with C Minor.',
        audioNotes: [63, 67, 70],
        choices: [
          { value: 'Eb Major', label: 'E♭ Major', sub: 'Major key', audio: tcChordAudio([63, 67, 70]) },
          { value: 'Ab Major', label: 'A♭ Major', sub: 'Major key', audio: tcChordAudio([68, 72, 75]) },
          { value: 'Bb Major', label: 'B♭ Major', sub: 'Major key', audio: tcChordAudio([58, 62, 65]) },
          { value: 'F Major', label: 'F Major', sub: 'Major key', audio: tcChordAudio([65, 69, 72]) },
        ],
        answer: 'Eb Major',
        explanation: 'Stepping 3 half steps UP from C lands on E♭, so E♭ Major and C Minor share 3 flats.',
      }),
      tcKeyboardBuildQ({
        id: 'M3L3_q4', cardId: 'tc_m3l3_4', lessonId: 'M3L3',
        prompt: 'Tap the Relative Minor triad of C Major on the mini-keyboard.',
        subprompt: 'Find C Major’s relative minor root first, then tap its 3 triad notes (any inversion works).',
        minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [60, 64, 69], matchMode: 'pc',
        targetLabel: 'A – C – E',
        explanation: 'A Minor (A–C–E) shares C and E with C Major and is 3 half steps below C.',
      }),
    ],
    ankiCardIds: ['tc_m3l3_1', 'tc_m3l3_2', 'tc_m3l3_3', 'tc_m3l3_4'],
    pianoLink: { kind: 'course', unitId: 'L4U2', label: 'Playing in New Keys: G, F & B♭', why: 'Play chords fluently across G, F, and B♭ Major & Minor!' },
  },

  // ================= MODULE 4: TRIADS & INVERSIONS =================
  {
    id: 'M4L1',
    moduleId: 'M4',
    order: 1,
    code: '4.1',
    title: 'Major, Minor, Dim, Aug & Sus4',
    summary: 'Hear and build all 5 core 3-note chord colors by stacking 3rds or suspending the 4th.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Five 3-Note Colors Every Songwriter Uses',
        title: 'Five 3-Note Colors Every Songwriter Uses',
        body: 'Major (4+3 half steps) shines bright; Minor (3+4) softens the 3rd; Diminished (3+3) squeezes the 5th for suspense; Augmented (4+4) stretches the 5th for dreamlike lift; Sus4 replaces the 3rd with the 4th so it hovers until resolving.',
        formula: 'Maj 1–3–5  ·  Min 1–♭3–5  ·  Dim 1–♭3–♭5  ·  Aug 1–3–♯5  ·  Sus4 1–4–5',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 4 }, { midi: 64, dur: 4 }, { midi: 67, dur: 4 }], mode: 'chord', showLabels: true },
        audio: tcChordAudio([60, 64, 67], 0.025, 1.3),
        compareA: { label: '▶ Hear C Sus4 (C–F–G)', audio: tcChordAudio([60, 65, 67], 0.025, 1.25) },
        compareB: { label: '▶ Hear C Dim (C–E♭–G♭)', audio: tcChordAudio([60, 63, 66], 0.025, 1.25) },
      },
    ],
    questions: [
      tcChordChoiceQ({
        id: 'M4L1_q1', cardId: 'tc_m4l1_1', lessonId: 'M4L1', rootMidi: 60, targetId: 'min',
        optionIds: ['maj', 'min', 'dim', 'sus4'],
        prompt: 'Listen to this triad. Which chord quality do you hear?',
      }),
      tcChordChoiceQ({
        id: 'M4L1_q2', cardId: 'tc_m4l1_2', lessonId: 'M4L1', rootMidi: 62, targetId: 'dim',
        optionIds: ['maj', 'min', 'dim', 'aug'],
        prompt: 'Listen closely to this triad. Which triad quality is playing?',
      }),
      tcChordChoiceQ({
        id: 'M4L1_q3', cardId: 'tc_m4l1_3', lessonId: 'M4L1', rootMidi: 60, targetId: 'sus4',
        optionIds: ['maj', 'min', 'aug', 'sus4'],
        prompt: 'Listen to this 3-note chord. Which chord quality do you hear?',
      }),
      tcChordChoiceQ({
        id: 'M4L1_q4', cardId: 'tc_m4l1_4', lessonId: 'M4L1', rootMidi: 60, targetId: 'aug',
        optionIds: ['maj', 'dim', 'aug', 'sus4'],
        prompt: 'Listen to the color of this triad. Which triad quality is playing?',
      }),
      tcKeyboardBuildQ({
        id: 'M4L1_q5', cardId: 'tc_m4l1_5', lessonId: 'M4L1',
        prompt: 'Build a Csus4 chord starting on C4 on the mini-keyboard.',
        subprompt: 'Use the sus4 formula (1 – 4 – 5): replace the 3rd of C Major with the 4th.',
        minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 65, 67], matchMode: 'exact',
        targetLabel: 'C4 – F4 – G4',
        explanation: 'Csus4 uses root (C), 4th (F), and 5th (G), creating open tension that wants F to glide down to E.',
      }),
    ],
    ankiCardIds: ['tc_m4l1_1', 'tc_m4l1_2', 'tc_m4l1_3', 'tc_m4l1_4', 'tc_m4l1_5'],
    pianoLink: { kind: 'course', unitId: 'L3U5', label: 'Floating Sus4 & Add9 Colors', why: 'Hear suspended 4ths resolve into triads live on piano!' },
  },

  {
    id: 'M4L2',
    moduleId: 'M4',
    order: 2,
    code: '4.2',
    title: '1st & 2nd Inversions (Voice Leading)',
    summary: 'Flip any triad’s lowest note to glide smoothly between chords with minimal hand motion.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Same Three Notes, New Bottom Note',
        title: 'Same Three Notes, New Bottom Note',
        body: 'Root Position puts the 1 on the bottom (C–E–G). Flip C to the top for 1st Inversion (E–G–C: 3rd in the bass, lighter and flowing). Flip E up too for 2nd Inversion (G–C–E: 5th in the bass, open and expectant).',
        formula: 'Root: 1–3–5 (C–E–G)  ·  1st Inv: 3–5–1 (E–G–C)  ·  2nd Inv: 5–1–3 (G–C–E)',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 64, dur: 4 }, { midi: 67, dur: 4 }, { midi: 72, dur: 4 }], mode: 'chord', showLabels: true },
        audio: tcChordAudio([64, 67, 72], 0.025, 1.3),
        compareA: { label: '▶ Hear Root (C–E–G)', audio: tcChordAudio([60, 64, 67], 0.024, 1.2) },
        compareB: { label: '▶ Hear 1st Inv (E–G–C)', audio: tcChordAudio([64, 67, 72], 0.024, 1.2) },
      },
    ],
    questions: [
      {
        id: 'M4L2_q1', cardId: 'tc_m4l2_1', lessonId: 'M4L2', category: 'staff', type: 'staff_choice',
        badge: '🎼 Inversion Sight',
        prompt: 'Read this stacked triad on the staff. Which chord & inversion is shown?',
        subprompt: 'Identify the bottom note on the staff and check which chord tone sits in the bass.',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 64, dur: 4 }, { midi: 67, dur: 4 }, { midi: 72, dur: 4 }], mode: 'chord', showLabels: false },
        audio: tcChordAudio([64, 67, 72], 0.025, 1.3),
        slowAudio: tcChordArpAudio([64, 67, 72], 0.24),
        choices: [
          { value: '1st', label: 'C Major — 1st Inversion', sub: '', audio: tcChordAudio([64, 67, 72]) },
          { value: 'root', label: 'C Major — Root Position', sub: '', audio: tcChordAudio([60, 64, 67]) },
          { value: '2nd', label: 'C Major — 2nd Inversion', sub: '', audio: tcChordAudio([55, 60, 64]) },
          { value: 'min', label: 'E Minor — Root Position', sub: '', audio: tcChordAudio([64, 67, 71]) },
        ],
        answer: '1st',
        keyboardSpec: null,
        explanation: 'With E (the 3rd of C Major) on the bottom and C on top, E–G–C is C Major in 1st inversion.',
      },
      {
        id: 'M4L2_q2', cardId: 'tc_m4l2_2', lessonId: 'M4L2', category: 'staff', type: 'staff_choice',
        badge: '🎼 Inversion Sight',
        prompt: 'Read this stacked triad on the staff (bottom to top). Which chord & inversion is it?',
        subprompt: 'Find the root of the triad first, then check which chord tone sits on the bottom.',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 4 }, { midi: 65, dur: 4 }, { midi: 69, dur: 4 }], mode: 'chord', showLabels: false },
        audio: tcChordAudio([60, 65, 69], 0.025, 1.3),
        slowAudio: tcChordArpAudio([60, 65, 69], 0.24),
        choices: [
          { value: 'F_2nd', label: 'F Major — 2nd Inversion', sub: '', audio: tcChordAudio([60, 65, 69]) },
          { value: 'F_1st', label: 'F Major — 1st Inversion', sub: '', audio: tcChordAudio([57, 60, 65]) },
          { value: 'C_root', label: 'C Major — Root Position', sub: '', audio: tcChordAudio([60, 64, 67]) },
          { value: 'Am_1st', label: 'A Minor — 1st Inversion', sub: '', audio: tcChordAudio([60, 64, 69]) },
        ],
        answer: 'F_2nd',
        keyboardSpec: null,
        explanation: 'C is the 5th of F Major, so placing C on the bottom gives F Major in 2nd inversion — letting C→F glide smoothly!',
      },
      tcKeyboardBuildQ({
        id: 'M4L2_q3', cardId: 'tc_m4l2_3', lessonId: 'M4L2',
        prompt: 'Build C Major in 1st Inversion on the mini-keyboard.',
        subprompt: 'Place the 3rd of C Major as your lowest note and stack the remaining chord tones above it.',
        minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [64, 67, 72], matchMode: 'exact', requireBassPc: 4,
        targetLabel: 'E4 – G4 – C5',
        explanation: 'Putting the 3rd (E4) on the bottom with G4 and C5 above gives C Major 1st inversion.',
      }),
      tcKeyboardBuildQ({
        id: 'M4L2_q4', cardId: 'tc_m4l2_4', lessonId: 'M4L2',
        prompt: 'Build F Major in 2nd Inversion on the mini-keyboard.',
        subprompt: 'Place the 5th of F Major as your lowest note and stack the remaining chord tones above it.',
        minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [60, 65, 69], matchMode: 'exact', requireBassPc: 0,
        targetLabel: 'C4 – F4 – A4',
        explanation: 'Anchoring C4 in the bottom and shifting E→F and G→A builds F Major 2nd inversion effortlessly.',
      }),
    ],
    ankiCardIds: ['tc_m4l2_1', 'tc_m4l2_2', 'tc_m4l2_3', 'tc_m4l2_4'],
    pianoLink: { kind: 'course', unitId: 'L1U5', label: 'Smooth Close Inversions', why: 'Glide between inverted triads with zero big hand jumps!' },
  },

  {
    id: 'M4L3',
    moduleId: 'M4',
    order: 3,
    code: '4.3',
    title: 'Slash Chords & Walking Bass',
    summary: 'Decode symbols like G/B and C/E to create silky stepwise bass lines in pop & ballads.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Left of Slash = Chord · Right of Slash = Bass Note',
        title: 'Left of Slash = Chord · Right of Slash = Bass Note',
        body: 'A slash chord like G/B means "play a G Major chord in your right hand over a B in the bass." Songwriters use slash chords to walk the bass smoothly down a scale: C → G/B → Am → F (bass walks C → B → A → F)!',
        formula: 'G/B = G chord over B bass   |   Walkdown: C → G/B → Am',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'C' }, { roman: 'V⁶', chord: 'G/B', highlight: true }, { roman: 'vi', chord: 'Am' }, { roman: 'IV', chord: 'F' }] },
        audio: tcProgressionAudio([[48, 60, 64, 67], [47, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]], 0.85),
        compareA: { label: '▶ Hear Smooth G/B Walkdown', audio: tcProgressionAudio([[48, 60, 64, 67], [47, 59, 62, 67], [45, 60, 64, 69]], 0.82) },
        compareB: { label: '▶ Hear Root-Jump G', audio: tcProgressionAudio([[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69]], 0.82) },
      },
    ],
    questions: [
      {
        id: 'M4L3_q1', cardId: 'tc_m4l3_1', lessonId: 'M4L3', category: 'ear_chords', type: 'ear_choice',
        badge: '🎹 Slash Chords',
        prompt: 'In the slash chord G/B, which note MUST be the lowest bass note?',
        subprompt: 'Remember what the left and right sides of a slash chord symbol mean.',
        visual: { kind: 'progression', steps: [{ roman: 'Symbol', chord: 'G / B', highlight: true }, { roman: 'Bass Note', chord: '?' }] },
        audio: tcChordAudio([47, 59, 62, 67], 0.03, 1.3),
        slowAudio: tcChordArpAudio([47, 59, 62, 67], 0.22),
        choices: [
          { value: 'B', label: 'B', sub: '', audio: tcChordAudio([47, 59, 62, 67]) },
          { value: 'G', label: 'G', sub: '', audio: tcChordAudio([43, 59, 62, 67]) },
          { value: 'D', label: 'D', sub: '', audio: tcChordAudio([50, 59, 62, 67]) },
          { value: 'C', label: 'C', sub: '', audio: tcChordAudio([48, 59, 62, 67]) },
        ],
        answer: 'B',
        keyboardSpec: null,
        explanation: 'The letter after the slash is always the lowest bass note, so G/B puts B underneath a G Major chord.',
      },
      {
        id: 'M4L3_q2', cardId: 'tc_m4l3_2', lessonId: 'M4L3', category: 'ear_progressions', type: 'ear_choice',
        badge: '🎧 Bass Walk Ear',
        prompt: 'Listen to the smooth descending bass line: C → ? → Am → F. Which slash chord connects C to Am by step?',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'C' }, { roman: '?', chord: '?', highlight: true }, { roman: 'vi', chord: 'Am' }, { roman: 'IV', chord: 'F' }] },
        audio: tcProgressionAudio([[48, 60, 64, 67], [47, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]], 0.85),
        slowAudio: tcProgressionAudio([[48, 60, 64, 67], [47, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]], 1.15),
        choices: [
          { value: 'G/B', label: 'G/B', sub: '', audio: tcProgressionAudio([[48, 60, 64, 67], [47, 59, 62, 67], [45, 60, 64, 69]], 0.75) },
          { value: 'C/E', label: 'C/E', sub: '', audio: tcProgressionAudio([[48, 60, 64, 67], [52, 60, 64, 67], [45, 60, 64, 69]], 0.75) },
          { value: 'F/A', label: 'F/A', sub: '', audio: tcProgressionAudio([[48, 60, 64, 67], [45, 60, 65, 69], [45, 60, 64, 69]], 0.75) },
          { value: 'Dm/F', label: 'Dm/F', sub: '', audio: tcProgressionAudio([[48, 60, 64, 67], [41, 57, 62, 65], [45, 60, 64, 69]], 0.75) },
        ],
        answer: 'G/B',
        keyboardSpec: null,
        explanation: 'G/B bridges C and Am with a silky stepwise C → B → A bass walkdown heard in hundreds of hit ballads.',
      },
      tcKeyboardBuildQ({
        id: 'M4L3_q3', cardId: 'tc_m4l3_3', lessonId: 'M4L3',
        prompt: 'Build the slash chord C/G on the mini-keyboard.',
        subprompt: 'Make sure the bass note from the slash symbol is your lowest selected key.',
        minMidi: 55, maxMidi: 67, rootMidi: null, targetMidis: [55, 60, 64], matchMode: 'pc', requireBassPc: 7,
        targetLabel: 'G3 – C4 – E4',
        explanation: 'C/G is a C Major triad over a G bass note (2nd inversion), often used right before a G7 cadence.',
      }),
      tcKeyboardBuildQ({
        id: 'M4L3_q4', cardId: 'tc_m4l3_4', lessonId: 'M4L3',
        prompt: 'Build the slash chord G/B on the mini-keyboard.',
        subprompt: 'Make sure the bass note from the slash symbol is your lowest selected key.',
        minMidi: 59, maxMidi: 71, rootMidi: null, targetMidis: [59, 62, 67], matchMode: 'pc', requireBassPc: 11,
        targetLabel: 'B3 – D4 – G4',
        explanation: 'Putting B at the bottom under D and G builds G/B — ready to walk down smoothly to A minor.',
      }),
    ],
    ankiCardIds: ['tc_m4l3_1', 'tc_m4l3_2', 'tc_m4l3_3', 'tc_m4l3_4'],
    pianoLink: { kind: 'course', unitId: 'L2U3', label: 'Slash Chords & Walking Bass', why: 'Play the classic C → G/B → Am → F walkdown live on piano!' },
  },

  // ================= MODULE 5: 7TH CHORDS & EXTENSIONS =================
  {
    id: 'M5L1',
    moduleId: 'M5',
    order: 1,
    code: '5.1',
    title: 'Maj7, Dom7 & Min7 by Ear & Formula',
    summary: 'Hear the lush shimmer of Maj7, the bluesy pull of Dom7, and the smooth velvet of Min7.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Three Essential 7th Chords',
        title: 'Three Essential 7th Chords',
        body: 'Stack one more 3rd on top of a triad to unlock pro color: Maj7 (1–3–5–7) shimmers like sunset jazz; Dom7 (1–3–5–♭7) hides a magnetic tritone between 3 and ♭7 that pulls home; Min7 (1–♭3–5–♭7) feels warm and effortless.',
        formula: 'Cmaj7: C–E–G–B  ·  C7: C–E–G–B♭  ·  Cm7: C–E♭–G–B♭',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 4 }, { midi: 64, dur: 4 }, { midi: 67, dur: 4 }, { midi: 71, dur: 4 }], mode: 'chord', showLabels: true },
        audio: tcChordAudio([60, 64, 67, 71], 0.028, 1.4),
        compareA: { label: '▶ Hear Cmaj7 (Dreamy)', audio: tcChordAudio([60, 64, 67, 71], 0.025, 1.35) },
        compareB: { label: '▶ Hear C7 (Bluesy Pull)', audio: tcChordAudio([60, 64, 67, 70], 0.025, 1.35) },
      },
    ],
    questions: [
      tcChordChoiceQ({
        id: 'M5L1_q1', cardId: 'tc_m5l1_1', lessonId: 'M5L1', rootMidi: 60, targetId: 'maj7',
        optionIds: ['maj7', 'dom7', 'min7', 'm7b5'],
        prompt: 'Listen to this 4-note chord. Which 7th chord quality do you hear?',
      }),
      tcChordChoiceQ({
        id: 'M5L1_q2', cardId: 'tc_m5l1_2', lessonId: 'M5L1', rootMidi: 60, targetId: 'dom7',
        optionIds: ['maj7', 'dom7', 'min7', 'm7b5'],
        prompt: 'Listen closely to the tension in this 4-note chord. Which 7th chord quality is playing?',
      }),
      tcChordChoiceQ({
        id: 'M5L1_q3', cardId: 'tc_m5l1_3', lessonId: 'M5L1', rootMidi: 62, targetId: 'min7',
        optionIds: ['maj7', 'dom7', 'min7', 'm7b5'],
        prompt: 'Listen closely to this 4-note chord. Which 7th chord quality do you hear?',
      }),
      tcKeyboardBuildQ({
        id: 'M5L1_q4', cardId: 'tc_m5l1_4', lessonId: 'M5L1',
        prompt: 'Build Cmaj7 in root position (starting on C4) on the mini-keyboard.',
        subprompt: 'Stack a C Major triad plus the natural 7th (1 – 3 – 5 – 7).',
        minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 64, 67, 71], matchMode: 'exact',
        targetLabel: 'C4 – E4 – G4 – B4',
        explanation: 'Cmaj7 stacks Major triad C–E–G plus the natural 7th (B), just 1 half step below C5.',
      }),
      tcKeyboardBuildQ({
        id: 'M5L1_q5', cardId: 'tc_m5l1_5', lessonId: 'M5L1',
        prompt: 'Build C7 (C Dominant 7th) in root position (starting on C4) on the mini-keyboard.',
        subprompt: 'Use the Dominant 7th formula (1 – 3 – 5 – ♭7).',
        minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 64, 67, 70], matchMode: 'exact',
        targetLabel: 'C4 – E4 – G4 – B♭4',
        explanation: 'Lowering B to B♭ creates the signature E–B♭ tritone inside C7 that pulls strongly toward F.',
      }),
    ],
    ankiCardIds: ['tc_m5l1_1', 'tc_m5l1_2', 'tc_m5l1_3', 'tc_m5l1_4', 'tc_m5l1_5'],
    pianoLink: { kind: 'course', unitId: 'L3U1', label: 'Warm 7th Chords', why: 'Play lush all-white-key Cmaj7, Fmaj7 & Dm7 on your piano!' },
  },

  {
    id: 'M5L2',
    moduleId: 'M5',
    order: 2,
    code: '5.2',
    title: 'Half-Dim (m7♭5) & Shell Voicings',
    summary: 'Hear the bittersweet m7♭5 chord and master 3-note jazz shell voicings (1–3–7).',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Half-Diminished (m7♭5) & The Magic of 3-Note Shells',
        title: 'Half-Diminished (m7♭5) & The Magic of 3-Note Shells',
        body: 'Half-diminished (m7♭5, like Bm7♭5 = B–D–F–A) is the moody minor-key ii chord. And when voicing ANY 7th chord on piano, you can drop the 5th! Just Root + 3rd + 7th (a "shell voicing") delivers 100% of the chord identity.',
        formula: 'm7♭5 = 1–♭3–♭5–♭7   |   Jazz Shell = Root + 3rd + 7th (skip the 5th)',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 59, dur: 4 }, { midi: 62, dur: 4 }, { midi: 65, dur: 4 }, { midi: 69, dur: 4 }], mode: 'chord', showLabels: true },
        audio: tcChordAudio([59, 62, 65, 69], 0.025, 1.4),
        compareA: { label: '▶ Hear Dm7♭5 (Half-Dim)', audio: tcChordAudio([62, 65, 68, 72], 0.025, 1.35) },
        compareB: { label: '▶ Hear Dm7 (Regular Minor 7)', audio: tcChordAudio([62, 65, 69, 72], 0.025, 1.35) },
      },
    ],
    questions: [
      tcChordChoiceQ({
        id: 'M5L2_q1', cardId: 'tc_m5l2_1', lessonId: 'M5L2', rootMidi: 62, targetId: 'm7b5',
        optionIds: ['m7b5', 'min7', 'dom7', 'maj7'],
        prompt: 'Listen closely to this 4-note chord. Which 7th chord quality is playing?',
      }),
      {
        id: 'M5L2_q2', cardId: 'tc_m5l2_2', lessonId: 'M5L2', category: 'ear_chords', type: 'ear_choice',
        badge: '✨ Shell Voicings',
        prompt: 'Which chord tone can pianists safely drop to create a sleek 3-note Jazz Shell voicing?',
        subprompt: 'Think about which chord tone is least essential for defining a 7th chord’s quality.',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 4 }, { midi: 64, dur: 4 }, { midi: 71, dur: 4 }], mode: 'chord', showLabels: false },
        audio: tcChordAudio([60, 64, 71], 0.025, 1.3),
        slowAudio: tcChordArpAudio([60, 64, 71], 0.24),
        choices: [
          { value: '5th', label: 'The 5th', sub: '', audio: tcChordAudio([60, 64, 71]) },
          { value: '3rd', label: 'The 3rd', sub: '', audio: tcChordAudio([60, 67, 71]) },
          { value: '7th', label: 'The 7th', sub: '', audio: tcChordAudio([60, 64, 67]) },
          { value: 'root', label: 'The Root', sub: '', audio: tcChordAudio([64, 67, 71]) },
        ],
        answer: '5th',
        keyboardSpec: null,
        explanation: 'The 5th is already reinforced by overtones, so Root + 3rd + 7th (guide tones) defines the whole chord cleanly.',
      },
      tcKeyboardBuildQ({
        id: 'M5L2_q3', cardId: 'tc_m5l2_3', lessonId: 'M5L2',
        prompt: 'Build the 3-note G7 Jazz Shell on the mini-keyboard.',
        subprompt: 'Tap the Root, Major 3rd, and flat 7th of G7 (skip the 5th).',
        minMidi: 55, maxMidi: 67, rootMidi: 55, targetMidis: [55, 59, 65], matchMode: 'pc',
        targetLabel: 'G – B – F',
        explanation: 'G, B, and F capture the exact B–F tritone magnet of G7 using just three uncluttered notes.',
      }),
      tcKeyboardBuildQ({
        id: 'M5L2_q4', cardId: 'tc_m5l2_4', lessonId: 'M5L2',
        prompt: 'Build a Bm7♭5 (B Half-Diminished) chord on the mini-keyboard.',
        subprompt: 'Apply the m7♭5 formula (1 – ♭3 – ♭5 – ♭7) starting from B.',
        minMidi: 59, maxMidi: 71, rootMidi: 59, targetMidis: [59, 62, 65, 69], matchMode: 'pc',
        targetLabel: 'B – D – F – A',
        explanation: 'Stacking white keys from B gives B–D–F–A, the natural viiø7 (half-diminished) chord of C Major.',
      }),
    ],
    ankiCardIds: ['tc_m5l2_1', 'tc_m5l2_2', 'tc_m5l2_3', 'tc_m5l2_4'],
    pianoLink: { kind: 'course', unitId: 'L4U1', label: 'Silky Jazz ii–V–I & Shell Voicings', why: 'Play 3-note jazz shell voicings live on your piano!' },
  },

  {
    id: 'M5L3',
    moduleId: 'M5',
    order: 3,
    code: '5.3',
    title: 'Add9 & 6th Color Tones',
    summary: 'Sprinkle modern pop-ballad sparkle (add9) and vintage warmth (6th) onto everyday triads.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Add9 vs. 6th: Instant Songwriter Polish',
        title: 'Add9 vs. 6th: Instant Songwriter Polish',
        body: 'An add9 chord takes a plain triad and slips in the 2nd scale degree (also called the 9th) without adding a 7th: Cadd9 = C–D–E–G (or C–E–G–D). A Major 6th chord adds the warm 6th degree: C6 = C–E–G–A.',
        formula: 'Cadd9 = C–E–G–D (triad + 2/9)   |   C6 = C–E–G–A (triad + 6)',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 4 }, { midi: 62, dur: 4 }, { midi: 64, dur: 4 }, { midi: 67, dur: 4 }], mode: 'chord', showLabels: true },
        audio: tcChordAudio([60, 62, 64, 67], 0.025, 1.4),
        compareA: { label: '▶ Hear Cadd9 (Pop Sparkle)', audio: tcChordAudio([60, 64, 67, 74], 0.025, 1.35) },
        compareB: { label: '▶ Hear C6 (Vintage Warmth)', audio: tcChordAudio([60, 64, 67, 69], 0.025, 1.35) },
      },
    ],
    questions: [
      tcChordChoiceQ({
        id: 'M5L3_q1', cardId: 'tc_m5l3_1', lessonId: 'M5L3', rootMidi: 60, targetId: 'add9',
        optionIds: ['add9', 'maj6', 'dom7', 'dim'],
        prompt: 'Listen closely to this chord. Which chord quality do you hear?',
      }),
      tcChordChoiceQ({
        id: 'M5L3_q2', cardId: 'tc_m5l3_2', lessonId: 'M5L3', rootMidi: 60, targetId: 'maj6',
        optionIds: ['maj6', 'add9', 'min7', 'sus4'],
        prompt: 'Listen to this chord’s color. Which chord quality is playing?',
      }),
      tcKeyboardBuildQ({
        id: 'M5L3_q3', cardId: 'tc_m5l3_3', lessonId: 'M5L3',
        prompt: 'Build Cadd9 on the mini-keyboard.',
        subprompt: 'Start from a C Major triad and add the 9th (scale degree 2), with no 7th.',
        minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 62, 64, 67], matchMode: 'pc',
        targetLabel: 'C – D – E – G',
        explanation: 'Adding D (scale degree 2/9) into C–E–G creates Cadd9’s glowing, modern ballad texture.',
      }),
      tcKeyboardBuildQ({
        id: 'M5L3_q4', cardId: 'tc_m5l3_4', lessonId: 'M5L3',
        prompt: 'Build C6 (C Major 6th) on the mini-keyboard.',
        subprompt: 'Start from a C Major triad and add the major 6th degree.',
        minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 64, 67, 69], matchMode: 'pc',
        targetLabel: 'C – E – G – A',
        explanation: 'C6 adds A above C–E–G (the exact same pitch classes as Am7, anchored by a C bass!).',
      }),
    ],
    ankiCardIds: ['tc_m5l3_1', 'tc_m5l3_2', 'tc_m5l3_3', 'tc_m5l3_4'],
    pianoLink: { kind: 'jam_preset', presetId: 'pop_1564', flavor: 'pop', label: 'Jam → 1–5–6–4 Pop (Add9 Flavor)', why: 'Jam over 1–5–6–4 with Pop Add9 & Sus colors!' },
  },

  // ================= MODULE 6: ROMAN NUMERALS & PROGRESSIONS =================
  {
    id: 'M6L1',
    moduleId: 'M6',
    order: 1,
    code: '6.1',
    title: 'Diatonic Chords & Chord Jobs',
    summary: 'Know why I–IV–V are Major, ii–iii–vi are minor, and hear Home, Journey & Tension.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'The Diatonic Chord Family in Every Major Key',
        title: 'The Diatonic Chord Family in Every Major Key',
        body: 'In ANY Major key, the chord qualities never change: UPPERCASE Roman numerals (I, IV, V) are Major; lowercase (ii, iii, vi) are minor; vii° is diminished. Every chord plays one of 3 jobs: Home (I, vi), Journey (IV, ii), or Tension (V, vii°).',
        formula: 'I (Maj) · ii (min) · iii (min) · IV (Maj) · V (Maj) · vi (min) · vii° (dim)',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'Home (C)', highlight: true }, { roman: 'IV', chord: 'Journey (F)' }, { roman: 'V', chord: 'Tension (G)' }, { roman: 'vi', chord: 'Rel. Min (Am)' }] },
        audio: tcProgressionAudio([[48, 60, 64, 67], [41, 60, 65, 69], [43, 59, 62, 67], [48, 60, 64, 67]], 0.85),
        compareA: { label: '▶ Hear IV → I (Warm Journey)', audio: tcProgressionAudio([[41, 60, 65, 69], [48, 60, 64, 67]], 0.82) },
        compareB: { label: '▶ Hear V → I (Strong Tension)', audio: tcProgressionAudio([[43, 59, 62, 67], [48, 60, 64, 67]], 0.82) },
      },
    ],
    questions: [
      {
        id: 'M6L1_q1', cardId: 'tc_m6l1_1', lessonId: 'M6L1', category: 'ear_progressions', type: 'ear_choice',
        badge: '🎵 Roman Numerals',
        prompt: 'In the key of G Major, which chord is the minor vi chord?',
        subprompt: 'Count 6 scale degrees up from G (or step 3 half steps down from G).',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'G' }, { roman: 'IV', chord: 'C' }, { roman: 'V', chord: 'D' }, { roman: 'vi', chord: '?', highlight: true }] },
        audio: tcProgressionAudio([[43, 59, 62, 67], [48, 60, 64, 67], [50, 62, 66, 69], [40, 59, 64, 67]], 0.8),
        slowAudio: null,
        choices: [
          { value: 'Em', label: 'E minor (Em)', sub: '', audio: tcChordAudio([40, 59, 64, 67]) },
          { value: 'Am', label: 'A minor (Am)', sub: '', audio: tcChordAudio([45, 60, 64, 69]) },
          { value: 'Bm', label: 'B minor (Bm)', sub: '', audio: tcChordAudio([47, 59, 62, 66]) },
          { value: 'Dm', label: 'D minor (Dm)', sub: '', audio: tcChordAudio([50, 62, 65, 69]) },
        ],
        answer: 'Em',
        keyboardSpec: null,
        explanation: 'The 6th scale degree of G Major is E, and the vi chord is always minor (Em).',
      },
      {
        id: 'M6L1_q2', cardId: 'tc_m6l1_2', lessonId: 'M6L1', category: 'ear_progressions', type: 'ear_choice',
        badge: '🎵 Chord Jobs',
        prompt: 'In any Major key, which three chords are ALWAYS Major triads?',
        visual: { kind: 'progression', steps: [{ roman: '?', chord: 'Home (Maj)', highlight: true }, { roman: '?', chord: 'Journey (Maj)', highlight: true }, { roman: '?', chord: 'Tension (Maj)', highlight: true }] },
        audio: tcProgressionAudio([[48, 60, 64, 67], [41, 60, 65, 69], [43, 59, 62, 67]], 0.78),
        slowAudio: null,
        choices: [
          { value: 'I_IV_V', label: 'I, IV, and V', sub: '', audio: tcProgressionAudio([[48, 60, 64, 67], [41, 60, 65, 69], [43, 59, 62, 67]], 0.72) },
          { value: 'ii_iii_vi', label: 'ii, iii, and vi', sub: '', audio: tcProgressionAudio([[50, 62, 65, 69], [52, 64, 67, 71], [45, 60, 64, 69]], 0.72) },
          { value: 'I_ii_V', label: 'I, ii, and V', sub: '', audio: tcProgressionAudio([[48, 60, 64, 67], [50, 62, 65, 69], [43, 59, 62, 67]], 0.72) },
          { value: 'IV_V_vii', label: 'IV, V, and vii°', sub: '', audio: tcProgressionAudio([[41, 60, 65, 69], [43, 59, 62, 67], [47, 59, 62, 65]], 0.72) },
        ],
        answer: 'I_IV_V',
        keyboardSpec: null,
        explanation: 'I, IV, and V are the three primary Major chords in every Major key (C, F, G in C Major).',
      },
      tcProgressionChoiceQ({
        id: 'M6L1_q3', cardId: 'tc_m6l1_3', lessonId: 'M6L1',
        targetId: 'plagal_141',
        optionIds: ['plagal_141', 'fifties_1645', 'jazz_251', 'deceptive_5_6'],
        prompt: 'Listen to this harmonic movement. Which cadence or progression is playing?',
      }),
      tcKeyboardBuildQ({
        id: 'M6L1_q4', cardId: 'tc_m6l1_4', lessonId: 'M6L1',
        prompt: 'In C Major, build the diatonic ii triad on the mini-keyboard.',
        subprompt: 'Start on the 2nd degree of C Major and build its diatonic minor triad (any inversion works).',
        minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [62, 65, 69], matchMode: 'pc',
        targetLabel: 'D – F – A',
        explanation: 'The ii chord in C Major is D minor (D–F–A), a warm Journey chord that leads naturally to G (V).',
      }),
    ],
    ankiCardIds: ['tc_m6l1_1', 'tc_m6l1_2', 'tc_m6l1_3', 'tc_m6l1_4'],
    pianoLink: { kind: 'course', unitId: 'L1U2', label: 'The 3 Chord Jobs: Home, Journey & Tension', why: 'Feel I (Home), IV (Journey), and V (Tension) live on piano!' },
  },

  {
    id: 'M6L2',
    moduleId: 'M6',
    order: 2,
    code: '6.2',
    title: 'Hit-Song Loops (I–V–vi–IV & vi–IV–I–V)',
    summary: 'Recognize the two most famous 4-chord pop loops instantly by ear in any key.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Same Four Chords, Two Completely Different Moods',
        title: 'Same Four Chords, Two Completely Different Moods',
        body: 'I–V–vi–IV (C–G–Am–F) opens bright and hopeful ("Let It Be", "Someone Like You"). Rotate that exact same loop to start on the minor vi chord — vi–IV–I–V (Am–F–C–G) — and it turns instantly dramatic and emotional!',
        formula: 'Hopeful: I–V–vi–IV   |   Emotional: vi–IV–I–V   |   Doo-Wop: I–vi–IV–V',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'C' }, { roman: 'V', chord: 'G' }, { roman: 'vi', chord: 'Am', highlight: true }, { roman: 'IV', chord: 'F' }] },
        audio: tcProgressionAudio(TC_PROGRESSIONS[0].chords, 0.84),
        compareA: { label: '▶ Hear I–V–vi–IV (Hopeful)', audio: tcProgressionAudio(TC_PROGRESSIONS[0].chords, 0.78) },
        compareB: { label: '▶ Hear vi–IV–I–V (Emotional)', audio: tcProgressionAudio(TC_PROGRESSIONS[1].chords, 0.78) },
      },
    ],
    questions: [
      tcProgressionChoiceQ({
        id: 'M6L2_q1', cardId: 'tc_m6l2_1', lessonId: 'M6L2',
        targetId: 'pop_1564',
        optionIds: ['pop_1564', 'axis_6415', 'fifties_1645', 'jazz_251'],
        prompt: 'Listen to this famous pop loop. Which Roman numeral pattern is playing?',
      }),
      tcProgressionChoiceQ({
        id: 'M6L2_q2', cardId: 'tc_m6l2_2', lessonId: 'M6L2',
        targetId: 'axis_6415',
        optionIds: ['axis_6415', 'pop_1564', 'fifties_1645', 'plagal_141'],
        prompt: 'Listen to the opening chord and mood of this loop. Which progression is playing?',
      }),
      tcProgressionChoiceQ({
        id: 'M6L2_q3', cardId: 'tc_m6l2_3', lessonId: 'M6L2',
        targetId: 'fifties_1645',
        optionIds: ['fifties_1645', 'pop_1564', 'axis_6415', 'deceptive_5_6'],
        prompt: 'Listen closely to how chord 1 moves to chord 2 in this ballad loop. Which progression is playing?',
      }),
      {
        id: 'M6L2_q4', cardId: 'tc_m6l2_4', lessonId: 'M6L2', category: 'ear_progressions', type: 'ear_choice',
        badge: '🎵 Transposing',
        prompt: 'Transpose the pop loop I – V – vi – IV into the key of G Major.',
        subprompt: 'Count degrees 1, 5, 6, and 4 of the G Major scale (remember F♯ and vi is minor).',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'G' }, { roman: 'V', chord: '?' }, { roman: 'vi', chord: '?' }, { roman: 'IV', chord: '?' }] },
        audio: tcProgressionAudio([[43, 59, 62, 67], [50, 62, 66, 69], [40, 59, 64, 67], [48, 60, 64, 67]], 0.8),
        slowAudio: null,
        choices: [
          { value: 'G_D_Em_C', label: 'G → D → Em → C', sub: '', audio: tcProgressionAudio([[43, 59, 62, 67], [50, 62, 66, 69], [40, 59, 64, 67], [48, 60, 64, 67]], 0.72) },
          { value: 'G_C_Em_D', label: 'G → C → Em → D', sub: '', audio: tcProgressionAudio([[43, 59, 62, 67], [48, 60, 64, 67], [40, 59, 64, 67], [50, 62, 66, 69]], 0.72) },
          { value: 'G_Dm_Em_C', label: 'G → Dm → Em → C', sub: '', audio: tcProgressionAudio([[43, 59, 62, 67], [50, 62, 65, 69], [40, 59, 64, 67], [48, 60, 64, 67]], 0.72) },
          { value: 'G_D_Am_C', label: 'G → D → Am → C', sub: '', audio: tcProgressionAudio([[43, 59, 62, 67], [50, 62, 66, 69], [45, 60, 64, 69], [48, 60, 64, 67]], 0.72) },
        ],
        answer: 'G_D_Em_C',
        keyboardSpec: null,
        explanation: 'In G Major, I–V–vi–IV becomes G → D → Em → C (using F♯ inside the D Major V chord).',
      },
    ],
    ankiCardIds: ['tc_m6l2_1', 'tc_m6l2_2', 'tc_m6l2_3', 'tc_m6l2_4'],
    pianoLink: { kind: 'jam_preset', presetId: 'pop_1564', flavor: 'smooth', label: 'Jam → 1–5–6–4 Pop Loop', why: 'Play along with the 1–5–6–4 loop in Jam Studio!' },
  },

  {
    id: 'M6L3',
    moduleId: 'M6',
    order: 3,
    code: '6.3',
    title: 'Cadences & Jazz ii–V–I',
    summary: 'Hear Authentic (V–I), Plagal (IV–I), Deceptive (V–vi), and silky Jazz ii7–V7–Imaj7.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'How Phrases End: Cadences & The Jazz ii–V–I',
        title: 'How Phrases End: Cadences & The Jazz ii–V–I',
        body: 'Cadences are musical punctuation. Authentic (V → I) is a firm period; Plagal (IV → I) is a gentle "Amen"; Deceptive (V → vi) is a surprise plot twist! And ii7 → V7 → Imaj7 (Dm7 → G7 → Cmaj7) is the silky engine of jazz and neo-soul.',
        formula: 'V→I Authentic  ·  IV→I Plagal  ·  V→vi Deceptive  ·  ii7→V7→Imaj7 Jazz',
        visual: { kind: 'progression', steps: [{ roman: 'ii⁷', chord: 'Dm7' }, { roman: 'V⁷', chord: 'G7', highlight: true }, { roman: 'Imaj⁷', chord: 'Cmaj7' }] },
        audio: tcProgressionAudio(TC_PROGRESSIONS[2].chords, 0.9),
        compareA: { label: '▶ Hear ii7–V7–Imaj7 (Resolved)', audio: tcProgressionAudio(TC_PROGRESSIONS[2].chords, 0.85) },
        compareB: { label: '▶ Hear V → vi (Deceptive Twist)', audio: tcProgressionAudio(TC_PROGRESSIONS[7].chords, 0.82) },
      },
    ],
    questions: [
      tcProgressionChoiceQ({
        id: 'M6L3_q1', cardId: 'tc_m6l3_1', lessonId: 'M6L3',
        targetId: 'jazz_251',
        optionIds: ['jazz_251', 'pop_1564', 'plagal_141', 'deceptive_5_6'],
        prompt: 'Listen to how this progression builds motion and resolves home. Which pattern is playing?',
      }),
      tcProgressionChoiceQ({
        id: 'M6L3_q2', cardId: 'tc_m6l3_2', lessonId: 'M6L3',
        targetId: 'deceptive_5_6',
        optionIds: ['deceptive_5_6', 'plagal_141', 'jazz_251', 'pop_1564'],
        prompt: 'Listen carefully to the final chord resolution. Which cadence or progression is playing?',
      }),
      tcProgressionChoiceQ({
        id: 'M6L3_q3', cardId: 'tc_m6l3_3', lessonId: 'M6L3',
        targetId: 'plagal_141',
        optionIds: ['plagal_141', 'deceptive_5_6', 'jazz_251', 'borrowed_iv'],
        prompt: 'Listen to how this phrase settles onto the final chord. Which cadence or progression do you hear?',
      }),
      tcKeyboardBuildQ({
        id: 'M6L3_q4', cardId: 'tc_m6l3_4', lessonId: 'M6L3',
        prompt: 'Build Dm7 (the ii7 chord of C Major) on the mini-keyboard.',
        subprompt: 'Stack a D minor triad plus its flat 7th (any inversion works).',
        minMidi: 60, maxMidi: 72, rootMidi: 62, targetMidis: [60, 62, 65, 69], matchMode: 'pc',
        targetLabel: 'D – F – A – C',
        explanation: 'Dm7 (D–F–A–C) launches the classic ii7–V7–Imaj7 turnaround in C Major.',
      }),
    ],
    ankiCardIds: ['tc_m6l3_1', 'tc_m6l3_2', 'tc_m6l3_3', 'tc_m6l3_4'],
    pianoLink: { kind: 'jam_preset', presetId: 'jazz_251', flavor: 'jazz', label: 'Jam → ii–V–I Jazz Bossa', why: 'Comp over a silky Dm7 → G7 → Cmaj7 jazz groove!' },
  },

  // ================= MODULE 7: MODES & BORROWED CHORDS =================
  {
    id: 'M7L1',
    moduleId: 'M7',
    order: 1,
    code: '7.1',
    title: 'Secondary Dominants (V/V & V/vi)',
    summary: 'Aim a temporary outside Dominant 7th spotlight directly at any chord in your key.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Borrowing Another Chord’s Personal V7 Magnet',
        title: 'Borrowing Another Chord’s Personal V7 Magnet',
        body: 'In C Major, G7 pulls to C. Want that same dramatic spotlight aimed at A minor (vi)? Play A minor’s own V7 chord — E7 (V/vi)! Want to spotlight G (V)? Play D7 (V/V)! That one outside sharp (G♯ or F♯) creates irresistible lift.',
        formula: 'In C:  V/vi = E7 → Am   |   V/V = D7 → G   |   V/ii = A7 → Dm',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'C' }, { roman: 'V⁷/vi', chord: 'E7', highlight: true }, { roman: 'vi', chord: 'Am' }, { roman: 'IV', chord: 'F' }] },
        audio: tcProgressionAudio(TC_PROGRESSIONS[6].chords, 0.88),
        compareA: { label: '▶ Hear E7 → Am (Spicy V/vi)', audio: tcProgressionAudio([[40, 59, 62, 68], [45, 60, 64, 69]], 0.85) },
        compareB: { label: '▶ Hear Em → Am (Plain diatonic)', audio: tcProgressionAudio([[40, 59, 64, 67], [45, 60, 64, 69]], 0.85) },
      },
    ],
    questions: [
      tcProgressionChoiceQ({
        id: 'M7L1_q1', cardId: 'tc_m7l1_1', lessonId: 'M7L1',
        targetId: 'sec_dom_v_vi',
        optionIds: ['sec_dom_v_vi', 'pop_1564', 'borrowed_iv', 'jazz_251'],
        prompt: 'Listen closely to chord 2 and how it pulls forward. Which progression is playing?',
      }),
      {
        id: 'M7L1_q2', cardId: 'tc_m7l1_2', lessonId: 'M7L1', category: 'ear_progressions', type: 'ear_choice',
        badge: '🌈 Secondary Dominants',
        prompt: 'In C Major, which Secondary Dominant (V/V) pulls dramatically into the G chord?',
        subprompt: 'Ask: what is the V7 chord of G Major?',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'C' }, { roman: 'V⁷/V', chord: '?', highlight: true }, { roman: 'V', chord: 'G' }] },
        audio: tcProgressionAudio([[48, 60, 64, 67], [50, 60, 66, 69], [43, 59, 62, 67]], 0.84),
        slowAudio: null,
        choices: [
          { value: 'D7', label: 'D7 (D – F♯ – A – C)', sub: '', audio: tcProgressionAudio([[50, 60, 66, 69], [43, 59, 62, 67]], 0.8) },
          { value: 'Dm7', label: 'Dm7 (D – F – A – C)', sub: '', audio: tcProgressionAudio([[50, 60, 65, 69], [43, 59, 62, 67]], 0.8) },
          { value: 'E7', label: 'E7 (E – G♯ – B – D)', sub: '', audio: tcProgressionAudio([[40, 59, 62, 68], [45, 60, 64, 69]], 0.8) },
          { value: 'Fm', label: 'Fm (F – A♭ – C)', sub: '', audio: tcProgressionAudio([[41, 60, 65, 68], [48, 60, 64, 67]], 0.8) },
        ],
        answer: 'D7',
        keyboardSpec: null,
        explanation: 'D7 is the V7 of G; its outside F♯ acts as a half-step magnet pulling straight up into G.',
      },
      {
        id: 'M7L1_q3', cardId: 'tc_m7l1_3', lessonId: 'M7L1', category: 'ear_chords', type: 'ear_choice',
        badge: '🌈 Leading Tone',
        prompt: 'Which outside note inside E7 (V/vi in C) creates the magnetic half-step pull up to A minor?',
        audio: tcMelodyAudio([68, 69], 0.55, 0.85),
        slowAudio: null,
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 68, dur: 2, accOverride: '#', letterOverride: 'G', octaveOverride: 4 }, { midi: 69, dur: 2 }], mode: 'melodic', showLabels: false },
        choices: [
          { value: 'G#', label: 'G♯', sub: '', audio: tcMelodyAudio([68, 69], 0.5, 0.8) },
          { value: 'F#', label: 'F♯', sub: '', audio: tcMelodyAudio([66, 67], 0.5, 0.8) },
          { value: 'Bb', label: 'B♭', sub: '', audio: tcMelodyAudio([70, 69], 0.5, 0.8) },
          { value: 'C#', label: 'C♯', sub: '', audio: tcMelodyAudio([61, 62], 0.5, 0.8) },
        ],
        answer: 'G#',
        keyboardSpec: null,
        explanation: 'Raising G to G♯ turns Em into E7, creating a razor-sharp half-step pull straight into A.',
      },
      tcKeyboardBuildQ({
        id: 'M7L1_q4', cardId: 'tc_m7l1_4', lessonId: 'M7L1',
        prompt: 'Build D7 (V/V in C Major) on the mini-keyboard.',
        subprompt: 'Apply the Dominant 7th formula (1 – 3 – 5 – ♭7) starting on D (any inversion works).',
        minMidi: 60, maxMidi: 72, rootMidi: 62, targetMidis: [60, 62, 66, 69], matchMode: 'pc',
        targetLabel: 'D – F♯ – A – C',
        explanation: 'D7 (D–F♯–A–C) brings the bright F♯ leading tone into C Major to propel cleanly into G.',
      }),
    ],
    ankiCardIds: ['tc_m7l1_1', 'tc_m7l1_2', 'tc_m7l1_3', 'tc_m7l1_4'],
    pianoLink: { kind: 'course', unitId: 'L3U3', label: 'Spicy Outside Magnets: E7 → Am', why: 'Play E7 → Am and A7 → Dm7 live on your piano!' },
  },

  {
    id: 'M7L2',
    moduleId: 'M7',
    order: 2,
    code: '7.2',
    title: 'Borrowed Minor iv & ♭VII',
    summary: 'Steal bittersweet minor iv (Fm in C) and anthemic ♭VII (B♭ in C) from the parallel minor key.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Modal Mixture: Borrowing Colors From Parallel Minor',
        title: 'Modal Mixture: Borrowing Colors From Parallel Minor',
        body: 'Even in a Major key like C Major, you can borrow chords from C Minor! The two all-time favorites are minor iv (F → Fm → C, where A melts down A→A♭→G) and anthemic ♭VII (B♭ → C, the classic rock/Beatles lift).',
        formula: 'In C Major:  iv = Fm (A♭→G melt)   |   ♭VII = B♭ (rock/anthem lift)',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'C' }, { roman: 'IV', chord: 'F' }, { roman: 'iv', chord: 'Fm', highlight: true }, { roman: 'I', chord: 'C' }] },
        audio: tcProgressionAudio(TC_PROGRESSIONS[5].chords, 0.88),
        compareA: { label: '▶ Hear F → Fm → C (Borrowed iv)', audio: tcProgressionAudio([[41, 60, 65, 69], [41, 60, 65, 68], [48, 60, 64, 67]], 0.85) },
        compareB: { label: '▶ Hear B♭ → F → C (♭VII Lift)', audio: tcProgressionAudio([[46, 58, 62, 65], [41, 60, 65, 69], [48, 60, 64, 67]], 0.85) },
      },
    ],
    questions: [
      tcProgressionChoiceQ({
        id: 'M7L2_q1', cardId: 'tc_m7l2_1', lessonId: 'M7L2',
        targetId: 'borrowed_iv',
        optionIds: ['borrowed_iv', 'plagal_141', 'sec_dom_v_vi', 'pop_1564'],
        prompt: 'Listen closely to the chord colors inside this progression. Which Roman numeral pattern is playing?',
      }),
      {
        id: 'M7L2_q2', cardId: 'tc_m7l2_2', lessonId: 'M7L2', category: 'ear_progressions', type: 'ear_choice',
        badge: '🌈 Borrowed ♭VII',
        prompt: 'In the key of C Major, which chord is the anthemic borrowed ♭VII chord?',
        subprompt: 'Count down 1 whole step from the tonic C.',
        visual: { kind: 'progression', steps: [{ roman: 'I', chord: 'C' }, { roman: '♭VII', chord: '?', highlight: true }, { roman: 'IV', chord: 'F' }, { roman: 'I', chord: 'C' }] },
        audio: tcProgressionAudio([[48, 60, 64, 67], [46, 58, 62, 65], [41, 60, 65, 69], [48, 60, 64, 67]], 0.82),
        slowAudio: null,
        choices: [
          { value: 'Bb', label: 'B♭ Major (B♭ – D – F)', sub: '', audio: tcProgressionAudio([[46, 58, 62, 65], [48, 60, 64, 67]], 0.8) },
          { value: 'Bdim', label: 'B Diminished (B – D – F)', sub: '', audio: tcProgressionAudio([[47, 59, 62, 65], [48, 60, 64, 67]], 0.8) },
          { value: 'Ab', label: 'A♭ Major (A♭ – C – E♭)', sub: '', audio: tcProgressionAudio([[44, 60, 63, 68], [48, 60, 64, 67]], 0.8) },
          { value: 'D', label: 'D Major (D – F♯ – A)', sub: '', audio: tcProgressionAudio([[50, 62, 66, 69], [43, 59, 62, 67]], 0.8) },
        ],
        answer: 'Bb',
        keyboardSpec: null,
        explanation: 'B♭ Major (♭VII in C) is borrowed from C Minor/Mixolydian and gives pop & rock choruses a soaring, open lift.',
      },
      tcKeyboardBuildQ({
        id: 'M7L2_q3', cardId: 'tc_m7l2_3', lessonId: 'M7L2',
        prompt: 'Build the borrowed minor iv triad (F minor) in C Major on the mini-keyboard.',
        subprompt: 'Use the Minor triad formula (1 – ♭3 – 5) starting on F (any inversion works).',
        minMidi: 60, maxMidi: 72, rootMidi: 65, targetMidis: [60, 65, 68], matchMode: 'pc',
        targetLabel: 'F – A♭ – C',
        explanation: 'F minor (F–A♭–C) introduces A♭, which resolves down a half step straight into G of the C Major chord.',
      }),
      tcKeyboardBuildQ({
        id: 'M7L2_q4', cardId: 'tc_m7l2_4', lessonId: 'M7L2',
        prompt: 'Build the borrowed ♭VII triad (B♭ Major) in C Major on the mini-keyboard.',
        subprompt: 'Use the Major triad formula (1 – 3 – 5) starting on B♭ (any inversion works).',
        minMidi: 60, maxMidi: 72, rootMidi: 70, targetMidis: [62, 65, 70], matchMode: 'pc',
        targetLabel: 'B♭ – D – F',
        explanation: 'B♭–D–F builds the borrowed ♭VII chord, heard in "Hey Jude" and "Sweet Home Alabama".',
      }),
    ],
    ankiCardIds: ['tc_m7l2_1', 'tc_m7l2_2', 'tc_m7l2_3', 'tc_m7l2_4'],
    pianoLink: { kind: 'course', unitId: 'L3U2', label: 'Bittersweet Borrowed Minor (F → Fm → C)', why: 'Play the tear-jerker F → Fm → C chromatic melt live!' },
  },

  {
    id: 'M7L3',
    moduleId: 'M7',
    order: 3,
    code: '7.3',
    title: 'Dorian & Mixolydian Song Flavors',
    summary: 'Hear Dorian’s cool minor-with-bright-6th groove and Mixolydian’s sunny Major-with-♭7 swagger.',
    durationMin: 3,
    unlocked: true,
    conceptCards: [
      {
        heading: 'Two Practical Modes You Hear on the Radio Every Day',
        title: 'Two Practical Modes You Hear on the Radio Every Day',
        body: 'Don’t memorize 7 obscure Greek scales first — start with the two workhorses! DORIAN is Natural Minor with a bright raised 6th (i → IV, like Dm7 → G7 in "Oye Como Va" / "So What"). MIXOLYDIAN is Major with a laid-back flat 7th (I → ♭VII, like G → F → C).',
        formula: 'Dorian = Minor + ♮6 (i → IV)   |   Mixolydian = Major + ♭7 (I → ♭VII)',
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [62, 64, 65, 67, 69, 71, 72, 74].map(m => ({ midi: m, dur: 1 })), mode: 'melodic', showLabels: false },
        audio: tcMelodyAudio([62, 64, 65, 67, 69, 71, 72, 74], 0.28, 0.42),
        compareA: { label: '▶ Hear D Dorian (Minor + ♮6)', audio: tcProgressionAudio([[50, 60, 65, 69], [43, 59, 65, 67]], 0.9) },
        compareB: { label: '▶ Hear G Mixolydian (Major + ♭7)', audio: tcProgressionAudio([[43, 59, 62, 67], [41, 60, 65, 69]], 0.9) },
      },
    ],
    questions: [
      {
        id: 'M7L3_q1', cardId: 'tc_m7l3_1', lessonId: 'M7L3', category: 'ear_progressions', type: 'ear_choice',
        badge: '🌈 Mode Ear',
        prompt: 'Listen to this cool minor groove bouncing between i7 and IV7. Which mode gives it that bright lift?',
        subprompt: 'Listen to the 6th scale degree inside the second chord.',
        visual: { kind: 'progression', steps: [{ roman: 'i⁷', chord: 'Dm7' }, { roman: 'IV⁷', chord: 'G7', highlight: true }, { roman: 'i⁷', chord: 'Dm7' }] },
        audio: tcProgressionAudio([[50, 60, 65, 69], [43, 59, 65, 67], [50, 60, 65, 69]], 0.88),
        slowAudio: tcMelodyAudio([62, 64, 65, 67, 69, 71, 72, 74], 0.34, 0.46),
        choices: [
          { value: 'dorian', label: 'Dorian Mode', sub: '', audio: tcProgressionAudio([[50, 60, 65, 69], [43, 59, 65, 67]], 0.82) },
          { value: 'mixolydian', label: 'Mixolydian Mode', sub: '', audio: tcProgressionAudio([[43, 59, 62, 67], [41, 60, 65, 69]], 0.82) },
          { value: 'aeolian', label: 'Natural Minor (Aeolian)', sub: '', audio: tcProgressionAudio([[50, 60, 65, 69], [43, 58, 62, 67]], 0.82) },
          { value: 'ionian', label: 'Major (Ionian)', sub: '', audio: tcProgressionAudio([[48, 60, 64, 67], [41, 60, 65, 69]], 0.82) },
        ],
        answer: 'dorian',
        keyboardSpec: null,
        explanation: 'Dorian raises the 6th degree of minor (B♭ → B♮ in D), turning the dark iv chord into a funky Major IV!',
      },
      {
        id: 'M7L3_q2', cardId: 'tc_m7l3_2', lessonId: 'M7L3', category: 'ear_progressions', type: 'ear_choice',
        badge: '🌈 Mode Ear',
        prompt: 'Listen to this bright rock/blues scale starting on G. Focus on the 7th note before the octave — which mode is playing?',
        visual: null,
        audio: tcMelodyAudio([67, 69, 71, 72, 74, 76, 77, 79], 0.3, 0.42),
        slowAudio: tcMelodyAudio([67, 69, 71, 72, 74, 76, 77, 79], 0.46, 0.54),
        choices: [
          { value: 'mixolydian', label: 'Mixolydian Mode', sub: '', audio: tcMelodyAudio([67, 69, 71, 72, 74, 76, 77, 79], 0.28, 0.4) },
          { value: 'ionian', label: 'Major (Ionian)', sub: '', audio: tcMelodyAudio([67, 69, 71, 72, 74, 76, 78, 79], 0.28, 0.4) },
          { value: 'dorian', label: 'Dorian Mode', sub: '', audio: tcMelodyAudio([67, 69, 70, 72, 74, 76, 77, 79], 0.28, 0.4) },
          { value: 'harm_min', label: 'Harmonic Minor', sub: '', audio: tcMelodyAudio([67, 69, 70, 72, 74, 75, 78, 79], 0.28, 0.4) },
        ],
        answer: 'mixolydian',
        keyboardSpec: null,
        explanation: 'Mixolydian lowers just the 7th note of a Major scale (F♯ → F♮ in G), giving rock and blues its relaxed swagger.',
      },
      {
        id: 'M7L3_q3', cardId: 'tc_m7l3_3', lessonId: 'M7L3', category: 'staff', type: 'staff_choice',
        badge: '🌈 Mode Formula',
        prompt: 'Which single note change turns a C Major scale into C Mixolydian?',
        audio: tcMelodyAudio([60, 62, 64, 65, 67, 69, 70, 72], 0.3, 0.42),
        slowAudio: null,
        visual: { kind: 'staff', clef: 'treble', keySig: 'C Major', notes: [{ midi: 69, dur: 2, label: 'A' }, { midi: 70, dur: 2, accOverride: 'b', letterOverride: 'B', octaveOverride: 4, label: '?' }, { midi: 72, dur: 2, label: 'C' }], mode: 'melodic', showLabels: false },
        choices: [
          { value: 'Bb', label: 'Lower B to B♭ (♭7)', sub: '', audio: tcMelodyAudio([69, 70, 72], 0.42, 0.65) },
          { value: 'Eb', label: 'Lower E to E♭ (♭3)', sub: '', audio: tcMelodyAudio([60, 62, 63], 0.42, 0.65) },
          { value: 'F#', label: 'Raise F to F♯ (♯4)', sub: '', audio: tcMelodyAudio([64, 66, 67], 0.42, 0.65) },
          { value: 'Ab', label: 'Lower A to A♭ (♭6)', sub: '', audio: tcMelodyAudio([67, 68, 72], 0.42, 0.65) },
        ],
        answer: 'Bb',
        keyboardSpec: null,
        explanation: 'Lowering only the 7th degree (B → B♭) transforms C Major into C Mixolydian.',
      },
      tcKeyboardBuildQ({
        id: 'M7L3_q4', cardId: 'tc_m7l3_4', lessonId: 'M7L3',
        prompt: 'Tap the Root (C4) and the lowered 7th degree of C Mixolydian on the mini-keyboard.',
        subprompt: 'Select C4 and the note 1 whole step below C5 (a Minor 7th above C4).',
        minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 70], matchMode: 'exact',
        targetLabel: 'C4 – B♭4',
        audioOverride: tcIntervalAudio(60, 10, false),
        explanation: 'The Minor 7th (C to B♭) is the unmistakable signature interval of C Mixolydian.',
      }),
    ],
    ankiCardIds: ['tc_m7l3_1', 'tc_m7l3_2', 'tc_m7l3_3', 'tc_m7l3_4'],
    pianoLink: { kind: 'jam_preset', presetId: 'blues_groove', flavor: 'pop', label: 'Jam → Blues / Mixolydian Groove', why: 'Improvise over a Mixolydian ♭7 groove in Jam Studio!' },
  },
];

// Build complete Anki flashcard catalog from all 21 lessons' interactive checks
export const THEORY_ANKI_CARDS = THEORY_LESSONS.flatMap(lesson =>
  lesson.questions.map(q => ({
    cardId: q.cardId,
    lessonId: lesson.id,
    moduleId: lesson.moduleId,
    lessonCode: lesson.code,
    lessonTitle: lesson.title,
    question: q,
  }))
);

const THEORY_ANKI_CARD_MAP = new Map(THEORY_ANKI_CARDS.map(c => [c.cardId, c]));

export function getTheoryLessonById(lessonId) {
  return THEORY_LESSONS.find(l => l.id === lessonId) || null;
}

export function getTheoryCardById(cardId) {
  return THEORY_ANKI_CARD_MAP.get(cardId) || null;
}

export function getRecommendedTheoryLesson(theoryState) {
  const completed = new Set(Array.isArray(theoryState?.completedLessons) ? theoryState.completedLessons : []);
  const nextIncomplete = THEORY_LESSONS.find(l => !completed.has(l.id));
  if (nextIncomplete) return nextIncomplete;
  return THEORY_LESSONS[0];
}

// ============================================================================
// 4. PRACTICE GYM 10-QUESTION GENERATORS (Deterministic Injectable rng, ZERO Tap-Timing)
// ============================================================================

export const THEORY_GYM_CATEGORIES = [
  {
    id: 'ear_all',
    label: 'Ear Training (All Mix)',
    short: 'All Ear',
    icon: '🎧',
    description: '10 mixed headphone checks across intervals, chords, inversions & progressions.',
  },
  {
    id: 'ear_intervals',
    label: 'Ear: Intervals',
    short: 'Intervals',
    icon: '🎯',
    description: '10 melodic & harmonic intervals (m2 to Octave) with song-hook anchors.',
  },
  {
    id: 'ear_chords',
    label: 'Ear: Chords & Inversions',
    short: 'Chords',
    icon: '🎹',
    description: '10 triads, 7th chords, add9/6 colors & inversions by ear.',
  },
  {
    id: 'ear_progressions',
    label: 'Ear: Progressions',
    short: 'Progressions',
    icon: '🎵',
    description: '10 pop loops, jazz ii–V–I turnarounds, cadences & borrowed chords.',
  },
  {
    id: 'staff',
    label: 'Staff & Key Signatures',
    short: 'Staff & Keys',
    icon: '🎼',
    description: '10 Treble/Bass note reading, accidental & key-signature speed checks.',
  },
  {
    id: 'keyboard',
    label: 'Mini-Keyboard Builder',
    short: 'Build It',
    icon: '⌨️',
    description: '10 hands-on chord, interval & inversion building drills on the inline keyboard.',
  },
  {
    id: 'rhythm',
    label: 'Rhythm Ear & Visual',
    short: 'Rhythm',
    icon: '🥁',
    description: '10 rhythm recognition checks (4/4, 3/4, 6/8, dots, ties, triplets) — zero tap-timing!',
  },
];

const TC_GYM_ALIASES = {
  ear_all: 'ear_all',
  ear_intervals: 'ear_intervals',
  intervals: 'ear_intervals',
  ear_chords: 'ear_chords',
  chords: 'ear_chords',
  ear_progressions: 'ear_progressions',
  progressions: 'ear_progressions',
  staff: 'staff',
  staff_keys: 'staff',
  keyboard: 'keyboard',
  keyboard_builder: 'keyboard',
  rhythm: 'rhythm',
};

function tcGenIntervalGymQ(idx, rng) {
  const rootMidi = tcPickOne([57, 59, 60, 62, 64, 65, 67], rng);
  const target = tcPickOne(TC_INTERVALS, rng);
  const distractors = tcShuffle(TC_INTERVALS.filter(x => x.id !== target.id), rng).slice(0, 3);
  const optionIds = tcShuffle([target.id, ...distractors.map(d => d.id)], rng);
  const harmonic = rng() < 0.25;
  const q = tcIntervalChoiceQ({
    id: `gym_iv_${idx}_${target.id}_${rootMidi}`,
    cardId: null,
    lessonId: null,
    rootMidi,
    targetId: target.id,
    optionIds,
    harmonic,
    prompt: harmonic
      ? 'Listen to both notes sounding together. Which harmonic interval is this?'
      : 'Listen to the two notes. Which interval do you hear?',
  });
  q._sig = `iv_${target.id}`;
  return q;
}

function tcGenChordGymQ(idx, rng) {
  if (rng() < 0.28) {
    // Triad inversions by ear (Root Position, 1st Inversion, 2nd Inversion)
    const rootMidi = tcPickOne([55, 57, 58, 60, 62, 64], rng);
    const isMinor = rng() < 0.45;
    const third = isMinor ? 3 : 4;
    const flatPref = useFlats(rootMidi % 12);
    const rootLabel = pcName(rootMidi % 12, flatPref);
    const thirdLabel = pcName((rootMidi + third) % 12, flatPref || isMinor);
    const fifthLabel = pcName((rootMidi + 7) % 12, flatPref);
    const chordLabel = `${rootLabel} ${isMinor ? 'Minor' : 'Major'}`;

    const deg3 = isMinor ? '♭3' : '3';
    const deg3Ord = isMinor ? '♭3rd' : '3rd';
    const deg10 = isMinor ? '♭10' : '10';

    const voicings = [
      {
        id: 'inv_root',
        label: 'Root Position',
        sub: `Root in the bass (1–${deg3}–5)`,
        midis: [rootMidi, rootMidi + third, rootMidi + 7],
        bassDesc: `${rootLabel} (the root)`,
      },
      {
        id: 'inv_1st',
        label: '1st Inversion',
        sub: `${deg3Ord} in the bass (${deg3}–5–1)`,
        midis: [rootMidi + third, rootMidi + 7, rootMidi + 12],
        bassDesc: `${thirdLabel} (the ${deg3Ord})`,
      },
      {
        id: 'inv_2nd',
        label: '2nd Inversion',
        sub: `5th in the bass (5–1–${deg3})`,
        midis: [rootMidi + 7, rootMidi + 12, rootMidi + 12 + third],
        bassDesc: `${fifthLabel} (the 5th)`,
      },
      {
        id: 'inv_open',
        label: `Open Spread (1–5–${deg10})`,
        sub: `Wide root–5th–${deg10}th voicing`,
        midis: [rootMidi, rootMidi + 7, rootMidi + 12 + third],
        bassDesc: `${rootLabel} with a wide ${deg10}th on top`,
      },
    ];

    const target = tcPickOne(voicings.slice(0, 3), rng);
    const choices = tcShuffle(voicings, rng).map(v => ({
      value: v.id,
      label: v.label,
      sub: v.sub,
      audio: tcChordAudio(v.midis, 0.028, 1.35),
    }));

    return {
      id: `gym_inv_${idx}_${target.id}_${rootMidi}_${isMinor ? 'm' : 'M'}`,
      cardId: null,
      lessonId: null,
      category: 'ear_chords',
      type: 'ear_choice',
      badge: '🎧 Inversion Ear',
      prompt: `Listen to this ${chordLabel} triad. Which inversion is sounding?`,
      subprompt: 'Focus on the lowest note and whether the bottom gap feels like a 3rd or a wide 4th.',
      visual: null,
      audio: tcChordAudio(target.midis, 0.028, 1.35),
      slowAudio: tcChordArpAudio(target.midis, 0.24),
      choices,
      answer: target.id,
      keyboardSpec: null,
      explanation: `In ${chordLabel} ${target.label}, ${target.bassDesc} sits in the bass, giving it its signature spacing.`,
      _sig: `inv_${target.id}`,
    };
  }

  const rootMidi = tcPickOne([57, 58, 60, 62, 64, 65, 67], rng);
  const target = tcPickOne(TC_CHORD_TYPES, rng);
  const isSeventh = target.intervals.length >= 4;
  const samePool = TC_CHORD_TYPES.filter(x => x.id !== target.id && (x.intervals.length >= 4) === isSeventh);
  const fallbackPool = TC_CHORD_TYPES.filter(x => x.id !== target.id && !samePool.includes(x));
  const distractors = tcShuffle(samePool, rng).concat(tcShuffle(fallbackPool, rng)).slice(0, 3);
  const optionIds = tcShuffle([target.id, ...distractors.map(d => d.id)], rng);
  const q = tcChordChoiceQ({
    id: `gym_ch_${idx}_${target.id}_${rootMidi}`,
    cardId: null,
    lessonId: null,
    rootMidi,
    targetId: target.id,
    optionIds,
    prompt: `Listen to this chord rooted on ${pcName(rootMidi % 12, useFlats(rootMidi % 12))}. Which quality do you hear?`,
  });
  q._sig = `ch_${target.id}`;
  return q;
}

function tcGenProgressionGymQ(idx, rng) {
  const target = tcPickOne(TC_PROGRESSIONS, rng);
  const distractors = tcShuffle(TC_PROGRESSIONS.filter(p => p.id !== target.id), rng).slice(0, 3);
  const optionIds = tcShuffle([target.id, ...distractors.map(d => d.id)], rng);
  const q = tcProgressionChoiceQ({
    id: `gym_pr_${idx}_${target.id}`,
    cardId: null,
    lessonId: null,
    targetId: target.id,
    optionIds,
    prompt: 'Listen to the chord progression. Which Roman numeral pattern matches?',
  });
  q._sig = `pr_${target.id}`;
  return q;
}

const TC_STAFF_TREBLE_NOTES = [
  { midi: 60, label: 'C4', sub: 'Middle C ledger' },
  { midi: 62, label: 'D4', sub: 'Space below staff' },
  { midi: 64, label: 'E4', sub: 'Line 1' },
  { midi: 65, label: 'F4', sub: 'Space 1' },
  { midi: 67, label: 'G4', sub: 'Line 2 (Treble G)' },
  { midi: 69, label: 'A4', sub: 'Space 2' },
  { midi: 71, label: 'B4', sub: 'Line 3' },
  { midi: 72, label: 'C5', sub: 'Space 3' },
  { midi: 74, label: 'D5', sub: 'Line 4' },
  { midi: 76, label: 'E5', sub: 'Space 4' },
  { midi: 77, label: 'F5', sub: 'Top line' },
];

const TC_STAFF_BASS_NOTES = [
  { midi: 43, label: 'G2', sub: 'Line 1' },
  { midi: 45, label: 'A2', sub: 'Space 1' },
  { midi: 47, label: 'B2', sub: 'Line 2' },
  { midi: 48, label: 'C3', sub: 'Space 2' },
  { midi: 50, label: 'D3', sub: 'Line 3' },
  { midi: 52, label: 'E3', sub: 'Space 3' },
  { midi: 53, label: 'F3', sub: 'Line 4 (Bass F)' },
  { midi: 55, label: 'G3', sub: 'Space 4' },
  { midi: 57, label: 'A3', sub: 'Top line' },
  { midi: 60, label: 'C4', sub: 'Middle C ledger' },
];

function tcGenStaffGymQ(idx, rng) {
  const roll = rng();
  if (roll < 0.45) {
    // Key signature identification
    const target = tcPickOne(TC_KEY_SIGS, rng);
    const distractors = tcShuffle(TC_KEY_SIGS.filter(k => k.keySig !== target.keySig), rng).slice(0, 3);
    const clef = rng() < 0.35 ? 'bass' : 'treble';
    const rootByKey = { 'C Major': 60, 'G Major': 67, 'D Major': 62, 'A Major': 69, 'E Major': 64, 'F Major': 65, 'Bb Major': 58, 'Eb Major': 63, 'Ab Major': 68 };
    const r = rootByKey[target.keySig] || 60;
    const choices = tcShuffle([target, ...distractors], rng).map(k => {
      const kr = rootByKey[k.keySig] || 60;
      return {
        value: k.keySig,
        label: k.keySig,
        sub: 'Major key',
        audio: tcChordAudio([kr, kr + 4, kr + 7], 0.025, 1.2),
      };
    });
    const q = tcKeySigQ({
      id: `gym_ks_${idx}_${target.keySig.replace(/\s+/g, '_')}`,
      cardId: null,
      lessonId: null,
      clef,
      keySig: target.keySig,
      prompt: 'Which Major key matches this key signature?',
      subprompt: 'Tip: for sharps, step ½ step up from the last sharp; for flats, read the 2nd-to-last flat.',
      audioNotes: [r, r + 4, r + 7],
      choices,
      answer: target.keySig,
      explanation: `${target.keySig} has ${target.detail} (relative minor: ${target.relativeMinor}).`,
    });
    q._sig = `ks_${target.keySig}`;
    return q;
  }

  // Note reading on Treble or Bass clef
  const clef = roll < 0.74 ? 'treble' : 'bass';
  const bank = clef === 'bass' ? TC_STAFF_BASS_NOTES : TC_STAFF_TREBLE_NOTES;
  const target = tcPickOne(bank, rng);
  const distractors = tcShuffle(bank.filter(n => n.label !== target.label), rng).slice(0, 3);
  const staffSub = clef === 'bass' ? 'Bass staff' : 'Treble staff';
  const choices = tcShuffle([target, ...distractors], rng).map(n => ({
    value: n.label,
    label: n.label,
    sub: staffSub,
    audio: tcNoteAudio(n.midi, 0.95),
  }));
  const q = tcStaffNoteQ({
    id: `gym_note_${idx}_${clef}_${target.label}`,
    cardId: null,
    lessonId: null,
    clef,
    targetMidi: target.midi,
    prompt: `Name this note on the ${clef === 'bass' ? 'Bass' : 'Treble'} staff.`,
    subprompt: clef === 'bass'
      ? 'Count lines and spaces from the Bass clef reference dots.'
      : 'Count lines and spaces from the Treble clef curl.',
    choices,
    answer: target.label,
    explanation: `In ${clef === 'bass' ? 'Bass' : 'Treble'} clef, this position is ${target.label} (${target.sub}).`,
  });
  q._sig = `note_${clef}_${target.label}`;
  return q;
}

const TC_KEYBOARD_PROMPTS = [
  { id: 'kb_cmaj', prompt: 'Build a C Major triad on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 64, 67], matchMode: 'pc', requireBassPc: null, targetLabel: 'C – E – G', explanation: 'C Major stacks Major 3rd (C–E) + Minor 3rd (E–G).' },
  { id: 'kb_cmin', prompt: 'Build a C Minor triad on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 63, 67], matchMode: 'pc', requireBassPc: null, targetLabel: 'C – E♭ – G', explanation: 'Lowering E to E♭ turns C Major into warm C Minor.' },
  { id: 'kb_gmaj', prompt: 'Build a G Major triad on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 67, targetMidis: [62, 67, 71], matchMode: 'pc', requireBassPc: null, targetLabel: 'G – B – D', explanation: 'G Major uses G, B, and D (all white keys).' },
  { id: 'kb_dmaj', prompt: 'Build a D Major triad on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 62, targetMidis: [62, 66, 69], matchMode: 'pc', requireBassPc: null, targetLabel: 'D – F♯ – A', explanation: 'D Major raises F to F♯ for its bright Major 3rd.' },
  { id: 'kb_emaj', prompt: 'Build an E Major triad on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 64, targetMidis: [64, 68, 71], matchMode: 'pc', requireBassPc: null, targetLabel: 'E – G♯ – B', explanation: 'E Major stacks E, G♯ (4 half steps up), and B.' },
  { id: 'kb_fmin', prompt: 'Build an F Minor triad on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 65, targetMidis: [60, 65, 68], matchMode: 'pc', requireBassPc: null, targetLabel: 'F – A♭ – C', explanation: 'F Minor lowers the 3rd of F Major to A♭.' },
  { id: 'kb_csus4', prompt: 'Build a Csus4 chord on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 65, 67], matchMode: 'pc', requireBassPc: null, targetLabel: 'C – F – G', explanation: 'Csus4 replaces the 3rd (E) with the 4th (F).' },
  { id: 'kb_c1st', prompt: 'Build C Major in 1st Inversion on the mini-keyboard.', subprompt: 'Place the 3rd of C Major as your lowest selected key.', minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [64, 67, 72], matchMode: 'exact', requireBassPc: 4, targetLabel: 'E4 – G4 – C5', explanation: 'Placing E (the 3rd) on the bottom creates C Major 1st inversion.' },
  { id: 'kb_f2nd', prompt: 'Build F Major in 2nd Inversion on the mini-keyboard.', subprompt: 'Place the 5th of F Major as your lowest selected key.', minMidi: 60, maxMidi: 72, rootMidi: null, targetMidis: [60, 65, 69], matchMode: 'exact', requireBassPc: 0, targetLabel: 'C4 – F4 – A4', explanation: 'Placing C (the 5th) on the bottom gives F Major 2nd inversion.' },
  { id: 'kb_cmaj7', prompt: 'Build a Cmaj7 chord on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 64, 67, 71], matchMode: 'pc', requireBassPc: null, targetLabel: 'C – E – G – B', explanation: 'Cmaj7 adds the natural 7th (B) on top of C–E–G.' },
  { id: 'kb_c7', prompt: 'Build a C7 (C Dominant 7th) chord on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 64, 67, 70], matchMode: 'pc', requireBassPc: null, targetLabel: 'C – E – G – B♭', explanation: 'C7 pairs Major triad C–E–G with a flat 7th (B♭).' },
  { id: 'kb_dm7', prompt: 'Build a Dm7 chord on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 62, targetMidis: [60, 62, 65, 69], matchMode: 'pc', requireBassPc: null, targetLabel: 'D – F – A – C', explanation: 'Dm7 stacks all white keys starting on D: D–F–A–C.' },
  { id: 'kb_g7shell', prompt: 'Build the 3-note G7 Jazz Shell (Root, 3rd, ♭7) on the mini-keyboard.', minMidi: 55, maxMidi: 67, rootMidi: 55, targetMidis: [55, 59, 65], matchMode: 'pc', requireBassPc: null, targetLabel: 'G – B – F', explanation: 'Root + 3rd + ♭7 (G–B–F) captures G7 without needing the 5th.' },
  { id: 'kb_cadd9', prompt: 'Build a Cadd9 chord on the mini-keyboard.', minMidi: 60, maxMidi: 72, rootMidi: 60, targetMidis: [60, 62, 64, 67], matchMode: 'pc', requireBassPc: null, targetLabel: 'C – D – E – G', explanation: 'Cadd9 adds the glowing 9th/2nd (D) into a C triad.' },
  { id: 'kb_p5_f', prompt: 'Build a Perfect 5th UP from F4 on the mini-keyboard.', subprompt: 'Select F4 and the note a Perfect 5th above it.', minMidi: 60, maxMidi: 72, rootMidi: 65, targetMidis: [65, 72], matchMode: 'exact', requireBassPc: null, targetLabel: 'F4 – C5', explanation: '7 half steps up from F4 lands cleanly on C5.' },
];

function tcGenKeyboardGymQ(idx, rng) {
  const item = tcPickOne(TC_KEYBOARD_PROMPTS, rng);
  const q = tcKeyboardBuildQ({
    id: `gym_kb_${idx}_${item.id}`,
    cardId: null,
    lessonId: null,
    prompt: item.prompt,
    subprompt: item.subprompt || (item.requireBassPc !== null
      ? 'Make sure the required inversion bass note is your lowest selected key.'
      : 'Tap the chord or interval notes on the mini-keyboard, then press Check Answer.'),
    minMidi: item.minMidi,
    maxMidi: item.maxMidi,
    rootMidi: item.rootMidi,
    targetMidis: item.targetMidis,
    matchMode: item.matchMode,
    requireBassPc: item.requireBassPc,
    targetLabel: item.targetLabel,
    explanation: item.explanation,
  });
  q._sig = item.id;
  return q;
}

function tcGenRhythmGymQ(idx, rng) {
  const target = tcPickOne(TC_RHYTHM_PATTERNS, rng);
  const sameMeterPool = TC_RHYTHM_PATTERNS.filter(r => r.id !== target.id && r.timeSig === target.timeSig);
  const canShowVisual = sameMeterPool.length >= 3;
  const showVisual = canShowVisual && rng() < 0.55;
  const distractorPool = showVisual
    ? sameMeterPool
    : TC_RHYTHM_PATTERNS.filter(r => r.id !== target.id);
  const distractors = tcShuffle(distractorPool, rng).slice(0, 3);
  const optionIds = tcShuffle([target.id, ...distractors.map(d => d.id)], rng);
  const q = tcRhythmChoiceQ({
    id: `gym_rh_${idx}_${target.id}`,
    cardId: null,
    lessonId: null,
    targetId: target.id,
    optionIds,
    showVisual,
    prompt: showVisual
      ? 'Read the rhythm strip and listen. Which pattern matches?'
      : 'Listen closely to the pulse and rhythm. Which pattern is playing?',
  });
  q._sig = `rh_${target.id}`;
  return q;
}

export function generateTheoryGymRound(categoryId = 'ear_all', opts = {}) {
  const canonical = TC_GYM_ALIASES[categoryId] || 'ear_all';
  const count = Math.max(1, Math.min(20, Math.round(Number.isFinite(opts.count) ? opts.count : 10)));
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;

  const generators = {
    ear_intervals: tcGenIntervalGymQ,
    ear_chords: tcGenChordGymQ,
    ear_progressions: tcGenProgressionGymQ,
    staff: tcGenStaffGymQ,
    keyboard: tcGenKeyboardGymQ,
    rhythm: tcGenRhythmGymQ,
  };

  const earMixOrder = ['ear_intervals', 'ear_chords', 'ear_progressions'];
  const questions = [];
  let prevSig = null;

  for (let i = 0; i < count; i++) {
    const subCat = canonical === 'ear_all' ? earMixOrder[i % earMixOrder.length] : canonical;
    const gen = generators[subCat] || tcGenIntervalGymQ;

    let q = null;
    for (let attempt = 0; attempt < 16; attempt++) {
      const candidate = gen(i, rng);
      if (candidate._sig !== prevSig) {
        q = candidate;
        break;
      }
      q = candidate;
    }
    prevSig = q._sig;
    delete q._sig;
    questions.push(q);
  }

  return {
    categoryId: canonical,
    categoryMeta: THEORY_GYM_CATEGORIES.find(c => c.id === canonical) || THEORY_GYM_CATEGORIES[0],
    questions,
  };
}

// Reference helper so Circle of Fifths stays linked cleanly for UI consumers
export function getTheoryCircleOfFifthsSummary() {
  return CIRCLE_OF_FIFTHS.map(entry => ({
    majLabel: entry.majLabel,
    minLabel: entry.minLabel,
    sigShort: entry.sigShort,
    sigDetail: entry.sigDetail,
  }));
}
