// ============================================================================
// KeySense Jam Studio Engine (Pure JS, Zero DOM Dependencies)
// Features:
//  1. Record Chords -> Offline + Gemini 4 Hydrogen AI Melody Partner
//  2. 4-Bar Groove Looper (Ballad / Blues / 3/4 Waltz / Bossa) + Role Flip
//  3. Live Safe-Notes Keyboard Highlighter (Chord Tones vs Scale Passing Notes)
//  4. 4-Flavor Voicing Explorer (Triads / Smooth / Pop add9-7 / Jazz Shell)
// ============================================================================

import {
  useFlats,
  pcName,
  detectChord,
  parseChordSymbol,
  getRomanNumeral,
  getChordIntervals,
  buildVoicing,
  bestVoiceLeading,
  MAJ_DIATONIC,
  MIN_DIATONIC,
} from './theory.js';
import { buildGeminiRequestPayload } from './audio_midi.js';

export const JAM_GROOVES = {
  ballad: {
    id: 'ballad',
    label: 'Ballad',
    beatsPerMeasure: 4,
    timeSig: '4/4',
    defaultBpm: 82,
    swing: 0,
    feelNote: 'Warm ballad pulse — let chords bloom on Beat 1 & 3.',
  },
  blues: {
    id: 'blues',
    label: 'Blues',
    beatsPerMeasure: 4,
    timeSig: '4/4',
    defaultBpm: 94,
    swing: 0.14,
    feelNote: 'Blues shuffle — lean into the blue note (♭3) sliding up to major 3rd!',
  },
  waltz: {
    id: 'waltz',
    label: 'Waltz 3/4',
    beatsPerMeasure: 3,
    timeSig: '3/4',
    defaultBpm: 104,
    swing: 0,
    feelNote: 'Graceful 3/4 sway — deep bass on Beat 1, light chords on Beats 2 & 3.',
  },
  bossa: {
    id: 'bossa',
    label: 'Bossa',
    beatsPerMeasure: 4,
    timeSig: '4/4',
    defaultBpm: 98,
    swing: 0,
    feelNote: 'Smooth Latin groove — syncopated bass & silky major 7th / 9th colors.',
  },
};

export const JAM_FLAVORS = [
  { id: 'triads', label: 'Triads', desc: 'Clean root-position chords — easiest shapes to see and learn.' },
  { id: 'smooth', label: 'Smooth', desc: 'Voice-led inversions — minimal hand jumping between bars.' },
  { id: 'pop', label: 'Pop (add9/7)', desc: 'Modern ballad shimmer (add9, maj7, m7, 6) like hit songs.' },
  { id: 'jazz', label: 'Jazz (Shell)', desc: 'Warm 7th & 9th shell voicings with walking bass roots.' },
];

export const JAM_PRESETS = [
  {
    id: 'pop_1564',
    label: '1–5–6–4 Pop',
    groove: 'ballad',
    degrees: [
      { offset: 0, q: 'maj' },
      { offset: 7, q: 'maj' },
      { offset: 9, q: 'min' },
      { offset: 5, q: 'maj' },
    ],
  },
  {
    id: 'jazz_251',
    label: 'ii–V–I Jazz',
    groove: 'bossa',
    degrees: [
      { offset: 2, q: 'm7' },
      { offset: 7, q: '7' },
      { offset: 0, q: 'maj7' },
      { offset: 9, q: 'm7' },
    ],
  },
  {
    id: 'blues_groove',
    label: 'Blues Jam',
    groove: 'blues',
    degrees: [
      { offset: 0, q: '7' },
      { offset: 5, q: '7' },
      { offset: 0, q: '7' },
      { offset: 7, q: '7' },
    ],
  },
  {
    id: 'sad_ballad',
    label: 'Emotional',
    groove: 'waltz',
    degrees: [
      { offset: 9, q: 'min' },
      { offset: 5, q: 'maj' },
      { offset: 0, q: 'maj' },
      { offset: 7, q: 'maj' },
    ],
  },
];

function jamClamp(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function jamNormKey(keyObj) {
  const root = Number.isFinite(keyObj?.root) ? ((Math.round(keyObj.root) % 12) + 12) % 12 : 0;
  const mode = keyObj?.mode === 'min' ? 'min' : 'maj';
  const flat = useFlats(root, mode);
  const label = keyObj?.label || `${pcName(root, flat)} ${mode === 'min' ? 'Minor' : 'Major'}`;
  return { root, mode, flat, label };
}

function jamNormQ(q) {
  if (!q || q === 'maj') return '';
  if (q === 'min') return 'm';
  return q;
}

function jamFormatQuality(q) {
  return jamNormQ(q);
}

export function buildPresetBars(presetId, keyObj = { root: 0, mode: 'maj' }) {
  const k = jamNormKey(keyObj);
  const preset = JAM_PRESETS.find(p => p.id === presetId) || JAM_PRESETS[0];
  return preset.degrees.map(deg => {
    const root = (k.root + deg.offset) % 12;
    const q = jamNormQ(deg.q);
    const symbol = `${pcName(root, k.flat)}${jamFormatQuality(q)}`;
    return {
      root,
      q,
      bassPc: root,
      symbol,
      roman: getRomanNumeral({ root, q }, k) || '',
    };
  });
}

export function getDiatonicPaletteForKey(keyObj = { root: 0, mode: 'maj' }) {
  const k = jamNormKey(keyObj);
  const table = k.mode === 'min' ? MIN_DIATONIC : MAJ_DIATONIC;
  const list = table.map(d => {
    const root = (k.root + d.deg) % 12;
    const q = jamNormQ(Array.isArray(d.qual) ? d.qual[0] : d.q);
    const symbol = `${pcName(root, k.flat)}${jamFormatQuality(q)}`;
    return { root, q, bassPc: root, symbol, roman: d.roman };
  });
  // Add helpful V7 & borrowed iv color chords
  const vRoot = (k.root + 7) % 12;
  const ivRoot = (k.root + 5) % 12;
  list.push({ root: vRoot, q: '7', bassPc: vRoot, symbol: `${pcName(vRoot, k.flat)}7`, roman: 'V7' });
  if (k.mode === 'maj') {
    list.push({ root: ivRoot, q: 'm', bassPc: ivRoot, symbol: `${pcName(ivRoot, k.flat)}m`, roman: 'iv' });
  }
  return list;
}

function upgradeQualityForFlavor(bar, flavor, keyObj) {
  const rel = ((bar.root - keyObj.root) % 12 + 12) % 12;
  const q = jamNormQ(bar.q);
  if (flavor === 'triads' || flavor === 'smooth') {
    return q;
  }
  if (flavor === 'pop') {
    if (q === '') {
      if (rel === 0) return 'add9';
      if (rel === 5) return 'maj7';
      if (rel === 7) return '6';
      return 'add9';
    }
    if (q === 'm') return 'm7';
    return q;
  }
  if (flavor === 'jazz') {
    if (q === '' || q === 'add9' || q === '6') {
      return rel === 7 ? '7' : 'maj7';
    }
    if (q === 'm') return 'm7';
    if (q === 'dim') return 'm7b5';
    return q;
  }
  return q;
}

/**
 * Transform a chord bar sequence into one of 4 musical voicing flavors:
 * 'triads' | 'smooth' | 'pop' | 'jazz'
 */
export function applyVoicingFlavor(rawBars, flavor = 'smooth', keyObj = { root: 0, mode: 'maj' }) {
  const k = jamNormKey(keyObj);
  const safeFlavor = ['triads', 'smooth', 'pop', 'jazz'].includes(flavor) ? flavor : 'smooth';
  const source = Array.isArray(rawBars) && rawBars.length ? rawBars : buildPresetBars('pop_1564', k);

  let prevRh = null;
  return source.map((raw, idx) => {
    const parsed = typeof raw === 'string' ? parseChordSymbol(raw) : raw;
    const root = Number.isFinite(parsed?.root) ? ((parsed.root % 12) + 12) % 12 : 0;
    const baseQ = jamNormQ(parsed?.q);
    const bassPc = Number.isFinite(parsed?.bassPc) ? ((parsed.bassPc % 12) + 12) % 12 : root;
    const q = upgradeQualityForFlavor({ root, q: baseQ }, safeFlavor, k);

    let rhMidis;
    let lhMidis;
    const bassRootMidi = 36 + ((bassPc + 12) % 12); // C2..B2 range
    const lhBass = bassRootMidi < 40 ? bassRootMidi + 12 : bassRootMidi; // E2..D#3 warm piano bass

    if (safeFlavor === 'triads') {
      const ivs = getChordIntervals(q);
      const baseC4 = 60 + root;
      const anchor = baseC4 > 68 ? baseC4 - 12 : baseC4;
      rhMidis = ivs.map(i => anchor + i);
      lhMidis = [lhBass];
    } else if (safeFlavor === 'smooth') {
      if (!prevRh) {
        rhMidis = buildVoicing(root, q, 0, 57, 74);
      } else {
        const vl = bestVoiceLeading(root, q, prevRh, k.flat, 57, 74);
        rhMidis = vl.notes;
      }
      lhMidis = [lhBass];
    } else if (safeFlavor === 'pop') {
      if (!prevRh) {
        rhMidis = buildVoicing(root, q, 0, 58, 76);
      } else {
        const vl = bestVoiceLeading(root, q, prevRh, k.flat, 58, 76);
        rhMidis = vl.notes;
      }
      lhMidis = [lhBass, lhBass + 7]; // Open 5th ballad left hand!
    } else {
      // 'jazz': warm shell + upper extension (LH root + 7th/5th, RH 3rd + 5th/7th + 9th)
      const ivs = getChordIntervals(q);
      const seventh = ivs.find(i => i === 10 || i === 11) ?? 7;
      const third = ivs.find(i => i === 3 || i === 4) ?? 4;
      const fifth = ivs.find(i => i === 6 || i === 7 || i === 8) ?? 7;
      lhMidis = [lhBass, lhBass + seventh];
      const targetShell = [60 + ((root + third) % 12), 60 + ((root + fifth) % 12), 60 + ((root + 2) % 12)];
      rhMidis = [...new Set(targetShell)].sort((a, b) => a - b);
      if (prevRh) {
        // Keep RH shell close to previous bar's center
        const prevCenter = prevRh.reduce((s, n) => s + n, 0) / prevRh.length;
        const curCenter = rhMidis.reduce((s, n) => s + n, 0) / rhMidis.length;
        if (curCenter - prevCenter > 7) rhMidis = rhMidis.map(n => n - 12);
        else if (prevCenter - curCenter > 7) rhMidis = rhMidis.map(n => n + 12);
      }
    }

    const prevSet = new Set(prevRh || []);
    const sharedMidis = prevRh ? rhMidis.filter(m => prevSet.has(m)) : [];
    const movedMidis = prevRh ? rhMidis.filter(m => !prevSet.has(m)) : rhMidis.slice();
    prevRh = rhMidis;

    const slashSuffix = bassPc !== root ? `/${pcName(bassPc, k.flat)}` : '';
    const symbol = `${pcName(root, k.flat)}${jamFormatQuality(q)}${slashSuffix}`;
    const roman = getRomanNumeral({ root, q }, k) || '';

    return {
      bar: idx + 1,
      root,
      q,
      bassPc,
      symbol,
      roman,
      flavor: safeFlavor,
      lhMidis,
      rhMidis,
      sharedMidis,
      movedMidis,
    };
  });
}

/**
 * Extract a clean 4-bar chord loop from a recorded MIDI take (recorder.events).
 * Falls back gracefully to detected chords or key home chord if sparse.
 */
export function extractChordLoopFromMidiTake(events, keyObj = { root: 0, mode: 'maj' }, targetBars = 4) {
  const k = jamNormKey(keyObj);
  const noteOns = Array.isArray(events)
    ? events.filter(e => e && e.type === 'noteOn' && Number.isFinite(e.midi) && Number.isFinite(e.t)).sort((a, b) => a.t - b.t)
    : [];
  if (!noteOns.length) return [];

  const tMin = noteOns[0].t;
  const tMax = noteOns[noteOns.length - 1].t;
  const totalSpan = Math.max(400, tMax - tMin);
  const barCount = Math.max(2, Math.min(8, Math.round(targetBars)));
  const sliceMs = totalSpan / barCount;

  const extracted = [];
  let lastValid = null;

  for (let i = 0; i < barCount; i++) {
    const start = tMin + i * sliceMs - 60;
    const end = tMin + (i + 1) * sliceMs + (i === barCount - 1 ? 120 : -20);
    const midis = noteOns.filter(e => e.t >= start && e.t <= end).map(e => e.midi);
    const uniqMidis = [...new Set(midis)].sort((a, b) => a - b);

    let detected = null;
    if (uniqMidis.length >= 2) {
      detected = detectChord(uniqMidis, k.flat);
    }
    if (detected && Number.isFinite(detected.root)) {
      const qNorm = jamNormQ(detected.q);
      const barObj = {
        root: detected.root,
        q: qNorm,
        bassPc: Number.isFinite(detected.bassPc) ? detected.bassPc : detected.root,
        symbol: detected.symbol,
        roman: getRomanNumeral({ ...detected, q: qNorm }, k) || '',
      };
      extracted.push(barObj);
      lastValid = barObj;
    } else if (uniqMidis.length === 1) {
      const root = uniqMidis[0] % 12;
      const qNorm = k.mode === 'min' && root === k.root ? 'm' : '';
      const barObj = {
        root,
        q: qNorm,
        bassPc: root,
        symbol: `${pcName(root, k.flat)}${qNorm}`,
        roman: getRomanNumeral({ root, q: qNorm }, k) || '',
      };
      extracted.push(barObj);
      lastValid = barObj;
    } else if (lastValid) {
      extracted.push({ ...lastValid });
    } else {
      const defQ = k.mode === 'min' ? 'm' : '';
      extracted.push({
        root: k.root,
        q: defQ,
        bassPc: k.root,
        symbol: `${pcName(k.root, k.flat)}${defQ}`,
        roman: k.mode === 'min' ? 'i' : 'I',
      });
    }
  }
  return extracted;
}

/**
 * Compute live Safe Notes on the piano keyboard for a given chord bar, key, and groove.
 * - chordToneMidis: rock-solid chord tones (bright emerald highlight)
 * - scaleMidis: safe pentatonic / key passing notes (soft amber highlight)
 */
export function getSafeNotesForChordBar(bar, keyObj = { root: 0, mode: 'maj' }, groove = 'ballad', minMidi = 48, maxMidi = 84) {
  const k = jamNormKey(keyObj);
  const root = Number.isFinite(bar?.root) ? ((bar.root % 12) + 12) % 12 : k.root;
  const q = bar?.q !== undefined ? jamNormQ(bar.q) : (k.mode === 'min' ? 'm' : '');
  const chordIvs = getChordIntervals(q);
  const chordPcs = new Set(chordIvs.map(iv => (root + iv) % 12));

  // Choose musical scale palette: Pentatonic + Blues b3/b5 for Blues, or Diatonic Major/Minor scale
  const scaleOffsets = groove === 'blues'
    ? [0, 3, 5, 6, 7, 10] // Minor Blues scale over key root
    : (k.mode === 'min' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]);
  const scalePcs = new Set(scaleOffsets.map(off => (k.root + off) % 12));
  const bluePc = (k.root + 3) % 12;

  const chordToneMidis = [];
  const scaleMidis = [];
  const blueNoteMidis = [];
  for (let m = Math.max(21, minMidi); m <= Math.min(108, maxMidi); m++) {
    const pc = m % 12;
    if (chordPcs.has(pc)) {
      chordToneMidis.push(m);
    } else if (scalePcs.has(pc)) {
      scaleMidis.push(m);
      if (groove === 'blues' && pc === bluePc) blueNoteMidis.push(m);
    }
  }

  return {
    chordToneMidis,
    scaleMidis,
    blueNoteMidis,
    chordSymbol: bar?.symbol || pcName(root, k.flat),
    scaleLabel: groove === 'blues'
      ? `${pcName(k.root, k.flat)} Blues Scale`
      : k.label,
  };
}

/**
 * Sanitize and parse a user's optional free-text melody style/vibe prompt
 * (e.g. "dreamy Studio Ghibli lullaby", "high sparkling fast run", "slow soulful blues")
 * so BOTH Gemini 4 Hydrogen and the offline melody engine honor the requested vibe.
 */
export function parseMelodyPromptStyle(melodyPrompt) {
  const clean = String(melodyPrompt || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const lower = clean.toLowerCase();
  const density = /\b(fast|upbeat|runs?|catchy|energetic|bouncy|hook|arpegg\w*|lively|rapid|busy|virtuos\w*|syncopat\w*|playful)\b/.test(lower)
    ? 'dense'
    : /\b(slow|dreamy|minimal\w*|sparse|calm|sad|gentle|ghibli|lullaby|ambient|simple|spacious|emotional|tender|floating)\b/.test(lower)
    ? 'sparse'
    : 'normal';
  const registerShift = /\b(high|sparkl\w*|bright|airy|bell\w*|twinkl\w*|music box|angelic|celestial|flute)\b/.test(lower)
    ? 4
    : /\b(low|warm|deep|mellow|dark|moody|cello|velvet|brooding)\b/.test(lower)
    ? -4
    : 0;
  const scaleHint = /\b(blues\w*|soul\w*|jazz\w*|groov\w*|funk\w*|gospel)\b/.test(lower)
    ? 'blues'
    : null;
  const staccato = /\b(staccato|playful|bouncy|choppy|plucky|crisp|marimba)\b/.test(lower);
  const classical = /\b(classical|mozart|bach|baroque|chopin|beethoven|etude|arpegg\w*)\b/.test(lower);
  return { clean, density, registerShift, scaleHint, staccato, classical };
}

/**
 * Offline Chord-Tone + Arch-Contour Melody Generator ($0, instant, musical).
 * Uses `variation` seed so tapping "Generate Melody" repeatedly gives fresh musical hooks!
 * Honors optional `opts.melodyPrompt` for vibe, density, register, blues scale, and articulation.
 */
export function generateOfflineMelodyForLoop(flavoredBars, opts = {}) {
  const k = jamNormKey(opts.key || { root: 0, mode: 'maj' });
  const grooveCfg = JAM_GROOVES[opts.groove] || JAM_GROOVES.ballad;
  const beatsPerMeasure = grooveCfg.beatsPerMeasure;
  const variation = Math.abs(Math.round(Number(opts.variation) || 0));
  const style = parseMelodyPromptStyle(opts.melodyPrompt);
  const effectiveGroove = style.scaleHint === 'blues' ? 'blues' : grooveCfg.id;
  const bars = Array.isArray(flavoredBars) && flavoredBars.length
    ? flavoredBars
    : applyVoicingFlavor(buildPresetBars('pop_1564', k), 'smooth', k);

  // Rhythmic templates per groove (array of [offsetInBar, dur, isStrongBeat])
  const rhythmBanks = {
    ballad: [
      [[0, 1.5, true], [1.5, 0.5, false], [2, 1, true], [3, 1, false]],
      [[0, 1, true], [1, 0.5, false], [1.5, 0.5, false], [2, 2, true]],
      [[0, 2, true], [2, 1, true], [3, 0.5, false], [3.5, 0.5, false]],
    ],
    blues: [
      [[0, 0.5, true], [0.5, 0.5, false], [1, 1, true], [2, 0.5, true], [2.5, 0.5, false], [3, 1, false]],
      [[0, 1, true], [1, 0.5, false], [1.5, 0.5, false], [2, 1, true], [3, 1, false]],
      [[0, 0.5, true], [0.5, 1, false], [1.5, 0.5, false], [2, 1.5, true], [3.5, 0.5, false]],
    ],
    waltz: [
      [[0, 1.5, true], [1.5, 0.5, false], [2, 1, false]],
      [[0, 1, true], [1, 1, false], [2, 1, false]],
      [[0, 2, true], [2, 1, false]],
    ],
    bossa: [
      [[0, 1, true], [1, 0.5, false], [1.5, 1, true], [2.5, 0.5, false], [3, 1, false]],
      [[0, 1.5, true], [1.5, 1, false], [2.5, 0.5, false], [3, 1, true]],
      [[0, 0.5, true], [0.5, 1, false], [1.5, 0.5, false], [2, 1, true], [3, 1, false]],
    ],
  };

  const denseBank = beatsPerMeasure === 3
    ? [
        [[0, 0.5, true], [0.5, 0.5, false], [1, 0.5, false], [1.5, 0.5, false], [2, 0.5, true], [2.5, 0.5, false]],
        [[0, 0.5, true], [0.5, 0.5, false], [1, 1, true], [2, 0.5, false], [2.5, 0.5, false]],
      ]
    : [
        [[0, 0.5, true], [0.5, 0.5, false], [1, 0.5, false], [1.5, 0.5, false], [2, 0.5, true], [2.5, 0.5, false], [3, 0.5, false], [3.5, 0.5, false]],
        [[0, 0.5, true], [0.5, 0.5, false], [1, 1, true], [2, 0.5, true], [2.5, 0.5, false], [3, 0.5, false], [3.5, 0.5, false]],
      ];

  const sparseBank = beatsPerMeasure === 3
    ? [
        [[0, 2, true], [2, 1, false]],
        [[0, 3, true]],
      ]
    : [
        [[0, 2, true], [2, 2, true]],
        [[0, 1.5, true], [1.5, 0.5, false], [2, 2, true]],
      ];

  const bank = style.density === 'dense'
    ? denseBank
    : (style.density === 'sparse' ? sparseBank : (rhythmBanks[grooveCfg.id] || rhythmBanks.ballad));

  const minMidi = Math.round(jamClamp(64 + style.registerShift, 58, 74, 64));
  const maxMidi = Math.round(jamClamp(81 + style.registerShift, 74, 88, 81));
  const notes = [];
  // Arch target center across bars: gentle rise to Bar 3 peak, calm landing in final bar
  let prevMidi = Math.round(jamClamp(72 + style.registerShift + (variation % 3) * 2, minMidi + 2, maxMidi - 2, 72));

  bars.forEach((bar, barIdx) => {
    const isLastBar = barIdx === bars.length - 1;
    const safe = getSafeNotesForChordBar(bar, k, effectiveGroove, minMidi, maxMidi);
    const chordTones = safe.chordToneMidis.length ? safe.chordToneMidis : [minMidi, minMidi + 3, minMidi + 7];
    const allSafe = [...new Set([...chordTones, ...safe.scaleMidis])].sort((a, b) => a - b);

    const baseArch = barIdx === 0 ? 71
      : (barIdx === bars.length - 2 ? 76
      : (isLastBar ? 71 : 73));
    const archCenter = Math.round(jamClamp(baseArch + style.registerShift, minMidi + 1, maxMidi - 1, baseArch));

    let pattern;
    if (isLastBar) {
      if (style.density === 'sparse') {
        pattern = beatsPerMeasure === 3 ? [[0, 3, true]] : [[0, 2, true], [2, 2, true]];
      } else if (style.density === 'dense') {
        pattern = beatsPerMeasure === 3
          ? [[0, 0.5, true], [0.5, 0.5, false], [1, 2, true]]
          : [[0, 0.5, true], [0.5, 0.5, false], [1, 1, false], [2, 2, true]];
      } else {
        pattern = beatsPerMeasure === 3 ? [[0, 1, true], [1, 2, true]] : [[0, 1, true], [1, 1, false], [2, 2, true]];
      }
    } else {
      pattern = bank[(barIdx + variation) % bank.length];
    }

    pattern.forEach(([off, dur, isStrong], noteIdx) => {
      const useChordPool = isStrong || (style.classical && noteIdx % 2 === 0);
      const pool = useChordPool ? chordTones : allSafe;
      const isFinalNote = isLastBar && noteIdx === pattern.length - 1;

      let chosen;
      if (isFinalNote) {
        // Resolve warmly to chord root or 3rd nearest prevMidi
        const homePcs = new Set([bar.root, (bar.root + (bar.q?.startsWith('m') && bar.q !== 'maj7' ? 3 : 4)) % 12]);
        const homeCands = chordTones.filter(m => homePcs.has(m % 12));
        const resolvePool = homeCands.length ? homeCands : chordTones;
        chosen = resolvePool.reduce((best, m) => (Math.abs(m - prevMidi) < Math.abs(best - prevMidi) ? m : best), resolvePool[0]);
      } else {
        // Prefer smooth melodic motion (step or small leap <= 5 semitones) pulled gently toward archCenter
        const ranked = pool
          .map(m => {
            const stepDist = Math.abs(m - prevMidi);
            const repeatPenalty = m === prevMidi ? 3.5 : 0;
            const leapPenalty = stepDist > 5 ? (stepDist - 5) * 2.2 : 0;
            const archPull = Math.abs(m - archCenter) * 0.45;
            const seedJitter = (((m * 7 + barIdx * 13 + noteIdx * 5 + variation * 11) % 5) - 2) * 0.55;
            return { m, score: stepDist + repeatPenalty + leapPenalty + archPull + seedJitter };
          })
          .sort((a, b) => a.score - b.score);
        chosen = ranked[0].m;
      }

      prevMidi = chosen;
      const noteObj = {
        midi: chosen,
        beat: Number((barIdx * beatsPerMeasure + off).toFixed(4)),
        dur: Number(dur.toFixed(4)),
        vel: isStrong ? 90 : 80,
        hand: 'rh',
        bar: barIdx + 1,
        isChordTone: chordTones.includes(chosen),
      };
      if (style.staccato && !isFinalNote && dur <= 1) noteObj.staccato = true;
      notes.push(noteObj);
    });
  });

  const tipByGroove = {
    ballad: `Strong beats land directly on chord tones (${bars.map(b => b.symbol).join(' → ')}), linked by smooth ${k.label} steps.`,
    blues: `Rides the ${pcName(k.root, k.flat)} Blues scale and locks into each chord’s 3rd & 7th on strong beats.`,
    waltz: `Arcs gracefully in 3/4 time — cresting in Bar ${Math.max(1, bars.length - 1)} before resolving home.`,
    bossa: `Syncopated Latin melody floating across ${bars.map(b => b.symbol).join(' → ')} chord tones.`,
  };
  const baseTip = tipByGroove[effectiveGroove] || tipByGroove.ballad;

  return {
    title: style.clean
      ? `${grooveCfg.label} · ${style.clean.slice(0, 26)}${style.clean.length > 26 ? '…' : ''}`
      : `${grooveCfg.label} Melody #${(variation % 9) + 1}`,
    source: 'local',
    groove: grooveCfg.id,
    beatsPerMeasure,
    notes,
    ...(style.clean ? { prompt: style.clean } : {}),
    tip: style.clean ? `Shaped for "${style.clean}" — ${baseTip}` : baseTip,
  };
}

const NOTE_NAME_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function parseNoteNameToMidi(val, fallback = 72) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.round(jamClamp(val, 48, 96, fallback));
  }
  const s = String(val ?? '').trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    return Math.round(jamClamp(Number(s), 48, 96, fallback));
  }
  const m = s.match(/^([A-Ga-g])([#b♯♭]?)(-?\d)$/);
  if (!m) return fallback;
  let pc = NOTE_NAME_SEMITONES[m[1].toUpperCase()];
  if (m[2] === '#' || m[2] === '♯') pc += 1;
  else if (m[2] === 'b' || m[2] === '♭') pc -= 1;
  const oct = Number(m[3]);
  return Math.round(jamClamp((oct + 1) * 12 + pc, 48, 96, fallback));
}

function extractRawNotesArrayFromAiObj(obj) {
  if (Array.isArray(obj)) return obj;
  if (!obj || typeof obj !== 'object') return [];
  if (Array.isArray(obj.notes)) return obj.notes;
  if (Array.isArray(obj.melody)) return obj.melody;
  if (Array.isArray(obj.melodyNotes)) return obj.melodyNotes;
  if (Array.isArray(obj.bars)) {
    const flat = [];
    obj.bars.forEach((b, idx) => {
      if (b && Array.isArray(b.notes)) {
        b.notes.forEach(n => flat.push({ bar: b.bar || idx + 1, ...n }));
      }
    });
    return flat;
  }
  return [];
}

/**
 * Build Gemini 4 Hydrogen strict-JSON payload for 4-Bar Loop AI Melody Partner.
 */
export function buildGeminiMelodyPromptPayload(flavoredBars, opts = {}) {
  const k = jamNormKey(opts.key || { root: 0, mode: 'maj' });
  const grooveCfg = JAM_GROOVES[opts.groove] || JAM_GROOVES.ballad;
  const bpm = Math.round(jamClamp(opts.bpm, 50, 160, grooveCfg.defaultBpm));
  const barCount = Math.max(1, Array.isArray(flavoredBars) ? flavoredBars.length : 4);
  const barsDesc = (flavoredBars || []).map((b, i) => `Bar ${i + 1}: ${b.symbol} (${b.roman || 'chord'})`).join(', ');
  const style = parseMelodyPromptStyle(opts.melodyPrompt);
  const minMidi = Math.round(jamClamp(62 + style.registerShift, 60, 72, 62));
  const maxMidi = Math.round(jamClamp(82 + style.registerShift, 74, 84, 82));

  const schemaExample = '{"title":"Midnight Glow","tip":"Targets chord 3rds on downbeats with smooth passing steps.","notes":[{"bar":1,"offset":0,"dur":1,"midi":76},{"bar":1,"offset":1,"dur":0.5,"midi":74},{"bar":1,"offset":1.5,"dur":0.5,"midi":72},{"bar":1,"offset":2,"dur":2,"midi":76}]}';
  const systemInstruction =
    'You are an inspiring piano composer. Compose a singable right-hand melody over the given chord bars. ' +
    `Return ONLY a single valid JSON object matching this exact schema: ${schemaExample}. ` +
    `Required: include 10 to 26 notes total (2 to 7 notes in every bar 1..${barCount}), MIDI integers ${minMidi}..${maxMidi}, offset in [0..${grooveCfg.beatsPerMeasure - 0.5}], dur in [0.5, 1, 1.5, 2, 3]. No markdown fences or extra text.`;

  const vibeDirective = style.clean
    ? `User's requested melody style/vibe: "${style.clean}". Match this mood, rhythm density, register, and phrasing closely! `
    : '';

  const prompt =
    `Compose a ${grooveCfg.label} right-hand melody in ${k.label} (${grooveCfg.timeSig}, ${bpm} BPM) over these ${barCount} bars: ${barsDesc}. ` +
    vibeDirective +
    `Variation #${(Number(opts.variation) || 0) + 1}: craft a memorable motif in Bars 1-2 and resolve smoothly in Bars 3-${barCount}. ` +
    `Respond ONLY with JSON containing "title", "tip", and a "notes" array of 10-24 objects {"bar", "offset", "dur", "midi"}.`;

  return buildGeminiRequestPayload({
    prompt,
    systemInstruction,
    thinkingLevel: 'LOW',
    useGrounding: false,
    responseMimeType: 'application/json',
  });
}

/**
 * Strictly parse & sanitize Gemini AI Melody JSON into playable Grand Staff notes.
 */
export function parseAndValidateAiMelody(rawText, flavoredBars, groove = 'ballad') {
  const grooveCfg = JAM_GROOVES[groove] || JAM_GROOVES.ballad;
  const beatsPerMeasure = grooveCfg.beatsPerMeasure;
  const totalBars = Math.max(1, Array.isArray(flavoredBars) ? flavoredBars.length : 4);

  let cleaned = String(rawText || '').trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');
  if (firstBrace >= 0 && (firstBracket < 0 || firstBrace < firstBracket)) {
    const lastBrace = cleaned.lastIndexOf('}');
    if (lastBrace > firstBrace) cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  } else if (firstBracket >= 0) {
    const lastBracket = cleaned.lastIndexOf(']');
    if (lastBracket > firstBracket) cleaned = cleaned.slice(firstBracket, lastBracket + 1);
  }

  let obj;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse AI melody JSON');
  }
  const rawNotes = extractRawNotesArrayFromAiObj(obj);
  if (!rawNotes.length || rawNotes.length < 3) {
    throw new Error('AI melody returned too few notes');
  }

  const validNotes = [];
  for (const n of rawNotes) {
    if (!n || typeof n !== 'object') continue;
    const rawPitch = n.midi ?? n.pitch ?? n.note ?? n.key;
    if (rawPitch === undefined || rawPitch === null) continue;
    const midi = Math.round(jamClamp(parseNoteNameToMidi(rawPitch, 72), 60, 84, 72));
    let bar;
    let off;
    if (Number.isFinite(Number(n.bar))) {
      bar = Math.round(jamClamp(n.bar, 1, totalBars, 1));
      const rawOff = Number.isFinite(Number(n.offset))
        ? Number(n.offset)
        : (Number.isFinite(Number(n.beat)) ? (Number(n.beat) % beatsPerMeasure) : 0);
      off = Math.round(jamClamp(rawOff, 0, beatsPerMeasure - 0.5, 0) * 2) / 2;
    } else if (Number.isFinite(Number(n.beat))) {
      const absBeat = Math.max(0, Number(n.beat));
      bar = Math.round(jamClamp(Math.floor(absBeat / beatsPerMeasure) + 1, 1, totalBars, 1));
      off = Math.round(jamClamp(absBeat % beatsPerMeasure, 0, beatsPerMeasure - 0.5, 0) * 2) / 2;
    } else {
      bar = Math.min(totalBars, Math.floor(validNotes.length / 3) + 1);
      off = Math.min(beatsPerMeasure - 0.5, (validNotes.length % beatsPerMeasure));
    }
    const maxDur = Math.max(0.5, beatsPerMeasure - off);
    const dur = Math.round(jamClamp(n.dur ?? n.duration ?? n.beats, 0.5, maxDur, 1) * 2) / 2;
    validNotes.push({
      midi,
      beat: Number(((bar - 1) * beatsPerMeasure + off).toFixed(4)),
      dur: Number(dur.toFixed(4)),
      vel: off === 0 ? 90 : 82,
      hand: 'rh',
      bar,
    });
  }

  if (validNotes.length < 3) {
    throw new Error('AI melody contained fewer than 3 valid notes');
  }
  validNotes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));

  const title = String(obj?.title || `AI ${grooveCfg.label} Melody`).replace(/[<>]/g, '').slice(0, 60);
  const tip = String(obj?.tip || 'Generated by Gemini 4 Hydrogen to highlight chord tones over your progression.').replace(/[<>]/g, '').slice(0, 220);

  return {
    title,
    source: 'ai',
    groove: grooveCfg.id,
    beatsPerMeasure,
    notes: validNotes,
    tip,
  };
}

// ============================================================================
// RECORDING-ALIGNED MELODY PARTNER (Plays Alongside YOUR Exact MIDI Recording!)
// ============================================================================

/**
 * Extract millisecond-accurate chord spans from a real MIDI recording take
 * so an AI or offline melody can play directly alongside the user's exact rubato,
 * phrasing, dynamics, and sustain pedal!
 */
export function extractChordTimelineFromRecording(take, keyObj = { root: 0, mode: 'maj' }) {
  const k = jamNormKey(keyObj);
  const events = Array.isArray(take?.events) ? take.events : [];
  const noteOns = events
    .filter(e => e && e.type === 'noteOn' && Number.isFinite(e.midi) && Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t);
  const durationMs = Math.max(1200, Math.round(Number(take?.durationMs) || (noteOns.length ? noteOns[noteOns.length - 1].t + 800 : 4000)));
  if (!noteOns.length) {
    return { durationMs, key: k, spans: [] };
  }

  // Group simultaneous / arpeggiated notes within 260ms attack windows into harmonic clusters
  const clusters = [];
  for (const ev of noteOns) {
    const prev = clusters[clusters.length - 1];
    if (!prev || ev.t - prev.lastT > 260) {
      clusters.push({ startMs: ev.t, lastT: ev.t, midis: [ev.midi] });
    } else {
      prev.lastT = ev.t;
      prev.midis.push(ev.midi);
    }
  }

  // Detect chord per cluster, then merge adjacent identical chords into clean spans
  const rawSpans = [];
  let lastValid = null;
  clusters.forEach((cl, idx) => {
    const nextStart = idx + 1 < clusters.length ? clusters[idx + 1].startMs : durationMs;
    const endMs = Math.max(cl.startMs + 250, nextStart);
    const uniq = [...new Set(cl.midis)].sort((a, b) => a - b);
    const topMidi = uniq[uniq.length - 1] || 64;
    let detected = uniq.length >= 2 ? detectChord(uniq, k.flat) : null;

    let chordInfo;
    if (detected && Number.isFinite(detected.root)) {
      const qNorm = jamNormQ(detected.q);
      chordInfo = {
        root: detected.root,
        q: qNorm,
        symbol: detected.symbol,
        roman: getRomanNumeral({ ...detected, q: qNorm }, k) || '',
      };
      lastValid = chordInfo;
    } else if (lastValid && uniq.length === 1) {
      chordInfo = { ...lastValid };
    } else {
      const root = (uniq[0] ?? k.root) % 12;
      const qNorm = k.mode === 'min' && root === k.root ? 'm' : '';
      chordInfo = {
        root,
        q: qNorm,
        symbol: `${pcName(root, k.flat)}${qNorm}`,
        roman: getRomanNumeral({ root, q: qNorm }, k) || '',
      };
      lastValid = chordInfo;
    }

    const prevSpan = rawSpans[rawSpans.length - 1];
    if (prevSpan && prevSpan.symbol === chordInfo.symbol && (endMs - prevSpan.startMs) <= 4500) {
      prevSpan.endMs = endMs;
      prevSpan.topMidi = Math.max(prevSpan.topMidi, topMidi);
    } else {
      rawSpans.push({
        startMs: Math.round(cl.startMs),
        endMs: Math.round(endMs),
        ...chordInfo,
        topMidi,
      });
    }
  });

  // Cap at 16 spans for ultra-clean UI & prompt size
  const spans = rawSpans.slice(0, 16);
  if (spans.length) {
    spans[0].startMs = Math.min(spans[0].startMs, 150);
    spans[spans.length - 1].endMs = Math.max(spans[spans.length - 1].endMs, durationMs);
  }
  return { durationMs, key: k, spans };
}

/**
 * Offline millisecond-aligned melody composer that sings directly over the user's exact recording!
 * Honors optional `opts.melodyPrompt` for vibe, density, register, blues scale, and articulation.
 */
export function generateOfflineRecordingMelody(timeline, opts = {}) {
  const k = jamNormKey(opts.key || timeline?.key || { root: 0, mode: 'maj' });
  const grooveId = JAM_GROOVES[opts.groove] ? opts.groove : 'ballad';
  const variation = Math.abs(Math.round(Number(opts.variation) || 0));
  const style = parseMelodyPromptStyle(opts.melodyPrompt);
  const effectiveGroove = style.scaleHint === 'blues' ? 'blues' : grooveId;
  const spans = Array.isArray(timeline?.spans) ? timeline.spans : [];
  const durationMs = Math.max(1200, Math.round(Number(timeline?.durationMs) || 4000));
  if (!spans.length) {
    return { title: 'Recording Melody', source: 'local', durationMs, notes: [], tip: 'Record 2+ chords first!' };
  }

  const notes = [];
  const avgTop = spans.reduce((s, sp) => s + (sp.topMidi || 64), 0) / spans.length;
  const floorMidi = Math.round(jamClamp(Math.round(avgTop + 3) + style.registerShift, 60, 78, 68));
  const ceilMidi = Math.min(90, floorMidi + 14);
  let prevMidi = Math.min(ceilMidi - 2, floorMidi + 5 + (variation % 3) * 2);

  const msPerNote = style.density === 'dense' ? 320 : (style.density === 'sparse' ? 950 : 560);
  const minNotesPerSpan = style.density === 'sparse' ? 1 : (style.density === 'dense' ? 3 : 2);
  const maxNotesPerSpan = style.density === 'sparse' ? 3 : (style.density === 'dense' ? 8 : 6);

  spans.forEach((sp, spIdx) => {
    const spanMs = Math.max(350, sp.endMs - sp.startMs);
    const isLast = spIdx === spans.length - 1;
    const safe = getSafeNotesForChordBar(sp, k, effectiveGroove, floorMidi, ceilMidi);
    const chordTones = safe.chordToneMidis.length ? safe.chordToneMidis : [floorMidi, floorMidi + 4, floorMidi + 7];
    const allSafe = [...new Set([...chordTones, ...safe.scaleMidis])].sort((a, b) => a - b);

    // Choose natural number of singing notes proportional to how long you held this chord & prompt density!
    const noteCount = isLast
      ? (style.density === 'sparse' ? 1 : (spanMs >= 1600 ? 3 : 2))
      : Math.max(minNotesPerSpan, Math.min(maxNotesPerSpan, Math.round(spanMs / msPerNote)));

    const ratios = noteCount === 1 ? [0]
      : noteCount === 2 ? [0, 0.55]
      : noteCount === 3 ? (variation % 2 === 0 ? [0, 0.45, 0.72] : [0, 0.35, 0.68])
      : noteCount === 4 ? [0, 0.3, 0.52, 0.76]
      : Array.from({ length: noteCount }, (_, i) => i / noteCount);

    const archCenter = spIdx === 0 ? floorMidi + 5
      : (spIdx === Math.max(1, spans.length - 2) ? floorMidi + 10
      : (isLast ? floorMidi + 5 : floorMidi + 7));

    ratios.forEach((r, idx) => {
      const tMs = Math.round(sp.startMs + r * spanMs);
      const nextRatio = idx + 1 < ratios.length ? ratios[idx + 1] : 0.96;
      const isFinalNote = isLast && idx === ratios.length - 1;
      const durScale = (style.staccato && !isFinalNote) ? 0.55 : 0.92;
      const durMs = Math.max(180, Math.round((nextRatio - r) * spanMs * durScale));
      const isStrong = idx === 0 || isFinalNote || (style.classical && idx % 2 === 0);
      const pool = isStrong ? chordTones : allSafe;

      let chosen;
      if (isFinalNote) {
        const homePcs = new Set([sp.root, (sp.root + (sp.q === 'm' ? 3 : 4)) % 12]);
        const cands = chordTones.filter(m => homePcs.has(m % 12));
        const resolvePool = cands.length ? cands : chordTones;
        chosen = resolvePool.reduce((b, m) => (Math.abs(m - prevMidi) < Math.abs(b - prevMidi) ? m : b), resolvePool[0]);
      } else {
        const ranked = pool
          .map(m => {
            const dist = Math.abs(m - prevMidi);
            const repPen = m === prevMidi ? 3.5 : 0;
            const leapPen = dist > 5 ? (dist - 5) * 2.2 : 0;
            const arch = Math.abs(m - archCenter) * 0.4;
            const jitter = (((m * 7 + spIdx * 11 + idx * 5 + variation * 13) % 5) - 2) * 0.5;
            return { m, score: dist + repPen + leapPen + arch + jitter };
          })
          .sort((a, b) => a.score - b.score);
        chosen = ranked[0].m;
      }

      prevMidi = chosen;
      const noteObj = {
        midi: chosen,
        tMs,
        durMs,
        vel: isStrong ? 92 : 82,
        spanIdx: spIdx,
      };
      if (style.staccato && !isFinalNote) noteObj.staccato = true;
      notes.push(noteObj);
    });
  });

  return {
    title: style.clean
      ? `Take Melody · ${style.clean.slice(0, 24)}${style.clean.length > 24 ? '…' : ''}`
      : `Melody for Your Take #${(variation % 9) + 1}`,
    source: 'local',
    durationMs,
    notes,
    ...(style.clean ? { prompt: style.clean } : {}),
    tip: style.clean
      ? `Shaped for "${style.clean}" & synced directly to your ${(durationMs / 1000).toFixed(1)}s recording (${spans.map(s => s.symbol).join(' → ')}).`
      : `Synced directly to your ${(durationMs / 1000).toFixed(1)}s recording (${spans.map(s => s.symbol).join(' → ')}) and voiced above your highest chords.`,
  };
}

/**
 * Build Gemini 4 Hydrogen strict-JSON payload for a melody aligned to the user's exact MIDI recording!
 */
export function buildGeminiRecordingMelodyPromptPayload(timeline, opts = {}) {
  const k = jamNormKey(opts.key || timeline?.key || { root: 0, mode: 'maj' });
  const grooveCfg = JAM_GROOVES[opts.groove] || JAM_GROOVES.ballad;
  const style = parseMelodyPromptStyle(opts.melodyPrompt);
  const spans = Array.isArray(timeline?.spans) ? timeline.spans : [];
  const durationMs = Math.max(1200, Math.round(Number(timeline?.durationMs) || 4000));
  const avgTop = spans.length ? spans.reduce((s, sp) => s + (sp.topMidi || 64), 0) / spans.length : 64;
  const minMelodyMidi = Math.round(jamClamp(Math.round(avgTop + 2) + style.registerShift, 60, 78, 68));
  const maxMelodyMidi = Math.min(88, minMelodyMidi + 14);

  const timelineDesc = spans
    .map(sp => `${(sp.startMs / 1000).toFixed(2)}s–${(sp.endMs / 1000).toFixed(2)}s: ${sp.symbol}${sp.roman ? ` (${sp.roman})` : ''}`)
    .join(' | ');

  const schemaExample = '{"title":"Velvet Countermelody","tip":"Sings above your recorded chords, landing on chord tones at each change.","notes":[{"tMs":0,"durMs":650,"midi":76},{"tMs":680,"durMs":420,"midi":74},{"tMs":1120,"durMs":900,"midi":72}]}';
  const systemInstruction =
    'You are an inspiring piano accompanist and composer. The user recorded a real piano chord take and wants a lyrical right-hand melody that plays right alongside their exact recording timestamps. ' +
    `Return ONLY a single valid JSON object matching this exact schema: ${schemaExample}. ` +
    `Required: 8 to 34 notes spread across 0..${durationMs} ms, MIDI integers ${minMelodyMidi}..${maxMelodyMidi}, tMs >= 0 and < ${durationMs}, durMs between 180 and 2400. No markdown fences or extra text.`;

  const vibeDirective = style.clean
    ? `User's requested melody style/vibe: "${style.clean}". Match this mood, rhythm density, register, and phrasing closely! `
    : '';

  const prompt =
    `Compose a ${grooveCfg.label}-style singing melody in ${k.label} to play directly alongside the user's ${(durationMs / 1000).toFixed(1)}s piano recording. ` +
    `Exact recorded chord timeline: ${timelineDesc}. ` +
    vibeDirective +
    `Variation #${(Number(opts.variation) || 0) + 1}: stay in MIDI range ${minMelodyMidi}..${maxMelodyMidi} so the melody floats cleanly above their recorded chords, hit chord tones when chords change, and resolve warmly at the end. ` +
    'Return ONLY JSON with "title", "tip", and "notes" array of {"tMs", "durMs", "midi"}.';

  return buildGeminiRequestPayload({
    prompt,
    systemInstruction,
    thinkingLevel: 'LOW',
    useGrounding: false,
    responseMimeType: 'application/json',
  });
}

/**
 * Strictly parse & sanitize Gemini Recording-Aligned Melody JSON.
 */
export function parseAndValidateRecordingMelody(rawText, durationMs = 6000) {
  const safeDur = Math.max(1200, Math.round(Number(durationMs) || 6000));
  let cleaned = String(rawText || '').trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');
  if (firstBrace >= 0 && (firstBracket < 0 || firstBrace < firstBracket)) {
    const lastBrace = cleaned.lastIndexOf('}');
    if (lastBrace > firstBrace) cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  } else if (firstBracket >= 0) {
    const lastBracket = cleaned.lastIndexOf(']');
    if (lastBracket > firstBracket) cleaned = cleaned.slice(firstBracket, lastBracket + 1);
  }

  let obj;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse AI recording melody JSON');
  }
  const rawNotes = extractRawNotesArrayFromAiObj(obj);
  if (!rawNotes.length || rawNotes.length < 3) {
    throw new Error('AI recording melody returned too few notes');
  }

  const validNotes = [];
  for (const n of rawNotes) {
    if (!n || typeof n !== 'object') continue;
    const rawPitch = n.midi ?? n.pitch ?? n.note ?? n.key;
    if (rawPitch === undefined || rawPitch === null) continue;
    const midi = Math.round(jamClamp(parseNoteNameToMidi(rawPitch, 74), 60, 88, 74));

    let tMs;
    if (Number.isFinite(Number(n.tMs))) tMs = Number(n.tMs);
    else if (Number.isFinite(Number(n.timeMs))) tMs = Number(n.timeMs);
    else if (Number.isFinite(Number(n.timeSec))) tMs = Number(n.timeSec) * 1000;
    else if (Number.isFinite(Number(n.time))) tMs = Number(n.time) <= safeDur / 100 ? Number(n.time) * 1000 : Number(n.time);
    else if (Number.isFinite(Number(n.t))) tMs = Number(n.t) <= safeDur / 100 ? Number(n.t) * 1000 : Number(n.t);
    else tMs = Math.round((validNotes.length / Math.max(1, rawNotes.length)) * (safeDur - 400));

    let durMs;
    if (Number.isFinite(Number(n.durMs))) durMs = Number(n.durMs);
    else if (Number.isFinite(Number(n.durSec))) durMs = Number(n.durSec) * 1000;
    else if (Number.isFinite(Number(n.dur))) durMs = Number(n.dur) <= 12 ? Number(n.dur) * 1000 : Number(n.dur);
    else if (Number.isFinite(Number(n.duration))) durMs = Number(n.duration) <= 12 ? Number(n.duration) * 1000 : Number(n.duration);
    else durMs = 550;

    tMs = Math.round(jamClamp(tMs, 0, Math.max(0, safeDur - 150), 0));
    durMs = Math.round(jamClamp(durMs, 180, Math.max(250, safeDur - tMs), 500));

    validNotes.push({
      midi,
      tMs,
      durMs,
      vel: 90,
    });
  }

  if (validNotes.length < 3) {
    throw new Error('AI recording melody contained fewer than 3 valid notes');
  }
  validNotes.sort((a, b) => (a.tMs - b.tMs) || (a.midi - b.midi));

  return {
    title: String(obj?.title || 'AI Recording Melody').replace(/[<>]/g, '').slice(0, 60),
    source: 'ai',
    durationMs: safeDur,
    notes: validNotes,
    tip: String(obj?.tip || 'Generated by Gemini 4 Hydrogen to sing cleanly above your recorded chords.').replace(/[<>]/g, '').slice(0, 220),
  };
}

/**
 * Build a readable Grand Staff score from a Recording Timeline + Generated Recording Melody
 * (1 bar per chord span, quantized cleanly to eighth-note grid for crisp sight-reading!).
 */
export function buildRecordingMelodySheetScore(timeline, recMelody, keyObj = { root: 0, mode: 'maj' }) {
  const k = jamNormKey(keyObj || timeline?.key || { root: 0, mode: 'maj' });
  const spans = Array.isArray(timeline?.spans) && timeline.spans.length ? timeline.spans : [];
  const totalBars = Math.max(1, spans.length);
  const beatsPerMeasure = 4;
  const notes = [];
  const chordMarkers = [];

  spans.forEach((sp, idx) => {
    const barNum = idx + 1;
    const barStartBeat = idx * beatsPerMeasure;
    const bassMidi = 36 + ((sp.root + 12) % 12);
    const lhMidi = bassMidi < 40 ? bassMidi + 12 : bassMidi;
    chordMarkers.push({
      bar: barNum,
      beat: barStartBeat,
      offsetInBar: 0,
      symbol: sp.symbol,
      roman: sp.roman || '',
      songBarIdx: idx,
    });
    notes.push({ midi: lhMidi, beat: barStartBeat, dur: beatsPerMeasure, vel: 66, hand: 'lh', bar: barNum });

    const spanDur = Math.max(250, sp.endMs - sp.startMs);
    const melInSpan = (recMelody?.notes || []).filter(n => n.tMs >= sp.startMs - 40 && n.tMs < sp.endMs - 20);
    if (melInSpan.length) {
      melInSpan.forEach(n => {
        const rel = Math.max(0, Math.min(0.95, (n.tMs - sp.startMs) / spanDur));
        const off = Math.round(rel * beatsPerMeasure * 2) / 2;
        const safeOff = Math.min(beatsPerMeasure - 0.5, off);
        const durBeats = Math.max(0.5, Math.min(beatsPerMeasure - safeOff, Math.round((n.durMs / spanDur) * beatsPerMeasure * 2) / 2));
        notes.push({
          midi: n.midi,
          beat: Number((barStartBeat + safeOff).toFixed(4)),
          dur: Number(durBeats.toFixed(4)),
          vel: n.vel || 88,
          hand: 'rh',
          bar: barNum,
          ...(n.staccato ? { staccato: true } : {}),
        });
      });
    } else {
      const ivs = getChordIntervals(sp.q);
      const anchor = 60 + sp.root > 68 ? 48 + sp.root : 60 + sp.root;
      ivs.forEach(iv => {
        notes.push({ midi: anchor + iv, beat: barStartBeat, dur: beatsPerMeasure, vel: 76, hand: 'rh', bar: barNum });
      });
    }
  });

  notes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
  return {
    id: `rec_melody_sheet_${totalBars}`,
    title: recMelody?.title || 'Your Recorded Take',
    key: k.label,
    bpm: 86,
    beatsPerMeasure,
    timeSig: '4/4',
    totalBars,
    notes,
    chordMarkers,
  };
}

/**
 * Build a Grand Staff score object for Jam Studio (Chords + Optional Melody)
 * directly compatible with renderGrandStaffSvg() and updateGrandStaffCursor().
 */
export function buildJamSheetScore(flavoredBars, melodyObj = null, opts = {}) {
  const k = jamNormKey(opts.key || { root: 0, mode: 'maj' });
  const grooveCfg = JAM_GROOVES[opts.groove] || JAM_GROOVES.ballad;
  const beatsPerMeasure = grooveCfg.beatsPerMeasure;
  const bars = Array.isArray(flavoredBars) && flavoredBars.length
    ? flavoredBars
    : applyVoicingFlavor(buildPresetBars('pop_1564', k), 'smooth', k);

  const notes = [];
  const chordMarkers = [];
  const hasMelody = !!(melodyObj && Array.isArray(melodyObj.notes) && melodyObj.notes.length);

  bars.forEach((b, idx) => {
    const barNum = idx + 1;
    const barStartBeat = idx * beatsPerMeasure;
    chordMarkers.push({
      bar: barNum,
      beat: barStartBeat,
      offsetInBar: 0,
      symbol: b.symbol,
      roman: b.roman || '',
      songBarIdx: idx,
    });

    // LH chord/bass foundation on Bass Clef
    (b.lhMidis || []).forEach(midi => {
      notes.push({
        midi,
        beat: barStartBeat,
        dur: beatsPerMeasure,
        vel: 68,
        hand: 'lh',
        bar: barNum,
      });
    });

    // If no melody generated yet, engrave the voiced RH chords directly on Treble Clef!
    if (!hasMelody) {
      (b.rhMidis || []).forEach(midi => {
        notes.push({
          midi,
          beat: barStartBeat,
          dur: beatsPerMeasure,
          vel: 82,
          hand: 'rh',
          bar: barNum,
        });
      });
    }
  });

  if (hasMelody) {
    melodyObj.notes.forEach(n => {
      notes.push({
        midi: n.midi,
        beat: n.beat,
        dur: n.dur,
        vel: n.vel || 86,
        hand: 'rh',
        bar: n.bar,
        ...(n.staccato ? { staccato: true } : {}),
      });
    });
  }

  notes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
  return {
    id: `jam_loop_${grooveCfg.id}_${bars.length}`,
    title: hasMelody ? melodyObj.title : 'Your Jam Chord Loop',
    key: k.label,
    bpm: Math.round(jamClamp(opts.bpm, 50, 160, grooveCfg.defaultBpm)),
    beatsPerMeasure,
    timeSig: grooveCfg.timeSig,
    totalBars: bars.length,
    notes,
    chordMarkers,
  };
}

// ============================================================================
// INTERACTIVE CHORD WHEEL (CIRCLE OF FIFTHS)
// Pure geometry & music-theory helpers + responsive touch-first SVG renderer
// ============================================================================
export const CIRCLE_OF_FIFTHS = [
  { idx: 0,  majRoot: 0,  majLabel: 'C',  minRoot: 9,  minLabel: 'Am',  sigShort: '0♯/♭', sigDetail: 'All white keys' },
  { idx: 1,  majRoot: 7,  majLabel: 'G',  minRoot: 4,  minLabel: 'Em',  sigShort: '1♯',   sigDetail: 'F♯' },
  { idx: 2,  majRoot: 2,  majLabel: 'D',  minRoot: 11, minLabel: 'Bm',  sigShort: '2♯',   sigDetail: 'F♯, C♯' },
  { idx: 3,  majRoot: 9,  majLabel: 'A',  minRoot: 6,  minLabel: 'F♯m', sigShort: '3♯',   sigDetail: 'F♯, C♯, G♯' },
  { idx: 4,  majRoot: 4,  majLabel: 'E',  minRoot: 1,  minLabel: 'C♯m', sigShort: '4♯',   sigDetail: 'F♯, C♯, G♯, D♯' },
  { idx: 5,  majRoot: 11, majLabel: 'B',  minRoot: 8,  minLabel: 'G♯m', sigShort: '5♯',   sigDetail: 'F♯, C♯, G♯, D♯, A♯' },
  { idx: 6,  majRoot: 6,  majLabel: 'G♭', minRoot: 3,  minLabel: 'E♭m', sigShort: '6♭',   sigDetail: 'B♭, E♭, A♭, D♭, G♭, C♭' },
  { idx: 7,  majRoot: 1,  majLabel: 'D♭', minRoot: 10, minLabel: 'B♭m', sigShort: '5♭',   sigDetail: 'B♭, E♭, A♭, D♭, G♭' },
  { idx: 8,  majRoot: 8,  majLabel: 'A♭', minRoot: 5,  minLabel: 'Fm',  sigShort: '4♭',   sigDetail: 'B♭, E♭, A♭, D♭' },
  { idx: 9,  majRoot: 3,  majLabel: 'E♭', minRoot: 0,  minLabel: 'Cm',  sigShort: '3♭',   sigDetail: 'B♭, E♭, A♭' },
  { idx: 10, majRoot: 10, majLabel: 'B♭', minRoot: 7,  minLabel: 'Gm',  sigShort: '2♭',   sigDetail: 'B♭, E♭' },
  { idx: 11, majRoot: 5,  majLabel: 'F',  minRoot: 2,  minLabel: 'Dm',  sigShort: '1♭',   sigDetail: 'B♭' },
];

/**
 * Compute the 6-chord diatonic "Neighborhood Wedge" on the Circle of Fifths
 * for any Major or Minor key.
 */
export function getWheelKeyNeighborhood(keyObj = { root: 0, mode: 'maj' }) {
  const k = jamNormKey(keyObj);
  const entry = k.mode === 'min'
    ? (CIRCLE_OF_FIFTHS.find(c => c.minRoot === k.root) || CIRCLE_OF_FIFTHS[0])
    : (CIRCLE_OF_FIFTHS.find(c => c.majRoot === k.root) || CIRCLE_OF_FIFTHS[0]);
  const centerIdx = entry.idx;
  const leftIdx = (centerIdx + 11) % 12;
  const rightIdx = (centerIdx + 1) % 12;

  const inKeyMap = {};
  if (k.mode === 'min') {
    inKeyMap[`inner:${centerIdx}`] = { roman: 'i',   role: 'Home',      inKey: true };
    inKeyMap[`inner:${leftIdx}`]   = { roman: 'iv',  role: 'Journey',   inKey: true };
    inKeyMap[`inner:${rightIdx}`]  = { roman: 'v',   role: 'Tension',   inKey: true };
    inKeyMap[`outer:${centerIdx}`] = { roman: 'III', role: 'Rel. Major', inKey: true };
    inKeyMap[`outer:${leftIdx}`]   = { roman: 'VI',  role: 'Warm Lift', inKey: true };
    inKeyMap[`outer:${rightIdx}`]  = { roman: 'VII', role: 'Anthem',    inKey: true };
  } else {
    inKeyMap[`outer:${centerIdx}`] = { roman: 'I',   role: 'Home',       inKey: true };
    inKeyMap[`outer:${leftIdx}`]   = { roman: 'IV',  role: 'Journey',    inKey: true };
    inKeyMap[`outer:${rightIdx}`]  = { roman: 'V',   role: 'Tension',    inKey: true };
    inKeyMap[`inner:${centerIdx}`] = { roman: 'vi',  role: 'Rel. Minor', inKey: true };
    inKeyMap[`inner:${leftIdx}`]   = { roman: 'ii',  role: 'Pre-Dom',    inKey: true };
    inKeyMap[`inner:${rightIdx}`]  = { roman: 'iii', role: 'Color',      inKey: true };
  }

  return {
    centerIdx,
    leftIdx,
    rightIdx,
    keyRoot: k.root,
    mode: k.mode,
    keyLabel: k.mode === 'min' ? `${entry.minLabel.replace(/m$/, '')} Minor` : `${entry.majLabel} Major`,
    sigShort: entry.sigShort,
    sigDetail: entry.sigDetail,
    inKeyMap,
  };
}

/**
 * Find the matching Chord Wheel slice ({ ring, idx, root, q, symbol }) for any played chord.
 */
export function findChordOnWheel(chord) {
  if (!chord || !Number.isFinite(chord.root)) return null;
  const root = ((Math.round(chord.root) % 12) + 12) % 12;
  const q = jamNormQ(chord.q);
  const isMinor = q === 'm' || q === 'm7' || q === 'm6' || q === 'm9' || q === 'madd9' || q === 'mMaj7';
  const entry = isMinor
    ? CIRCLE_OF_FIFTHS.find(c => c.minRoot === root)
    : CIRCLE_OF_FIFTHS.find(c => c.majRoot === root);
  if (!entry) return null;
  return {
    ring: isMinor ? 'inner' : 'outer',
    idx: entry.idx,
    root,
    q: isMinor ? 'm' : '',
    symbol: isMinor ? entry.minLabel : entry.majLabel,
  };
}

/**
 * Plain-English explanation of how any tapped/played wheel chord relates to the current key.
 */
export function explainWheelChordInKey(slice, keyObj = { root: 0, mode: 'maj' }) {
  const hood = getWheelKeyNeighborhood(keyObj);
  if (!slice) return { badge: hood.keyLabel, text: `The 6 glowing slices are your ${hood.keyLabel} neighborhood (${hood.sigShort}: ${hood.sigDetail}). Tap any slice or play your piano!` };
  const mapKey = `${slice.ring}:${slice.idx}`;
  const info = hood.inKeyMap[mapKey];
  if (info) {
    const tips = {
      I:   `${slice.symbol} is Home (I) in ${hood.keyLabel} — your musical resting place at the center of the wedge.`,
      IV:  `${slice.symbol} sits 1 step counter-clockwise from Home (IV · Journey) — it opens up space and lifts the emotion.`,
      V:   `${slice.symbol} sits 1 step clockwise from Home (V · Tension) — its leading tone pulls strongly right back to Home!`,
      vi:  `${slice.symbol} is the Relative Minor (vi) directly underneath Home — shares 2 notes with ${CIRCLE_OF_FIFTHS[hood.centerIdx].majLabel} for instant bittersweet warmth.`,
      ii:  `${slice.symbol} (ii · Pre-Dominant) launches the famous ii → V → I walk counter-clockwise straight back Home!`,
      iii: `${slice.symbol} (iii · Mediant) bridges Home and Tension softly — great for dreamy ballad turns.`,
      i:   `${slice.symbol} is Home (i) in ${hood.keyLabel} — centered on the inner minor ring.`,
      iv:  `${slice.symbol} (iv · Journey) sits 1 step counter-clockwise on the minor ring — deepens the minor story.`,
      v:   `${slice.symbol} (v · Tension) sits 1 step clockwise — try raising its 3rd to major (V7) for a classic harmonic-minor pull!`,
      III: `${slice.symbol} is the Relative Major (III) directly above Home — brings sudden sunlight into a minor key!`,
      VI:  `${slice.symbol} (VI) adds soaring cinematic lift in ${hood.keyLabel}.`,
      VII: `${slice.symbol} (VII) gives a bold rock/folk push heading back toward Home.`,
    };
    return {
      badge: `${info.roman} · ${info.role}`,
      inKey: true,
      text: tips[info.roman] || `${slice.symbol} (${info.roman}) belongs right inside your ${hood.keyLabel} neighborhood!`,
    };
  }
  // Outside the 6-chord neighborhood: explain the borrowed / secondary spice!
  const rel = ((slice.root - hood.keyRoot) % 12 + 12) % 12;
  if (hood.mode === 'maj' && slice.q === 'm' && rel === 5) {
    return {
      badge: 'iv · Borrowed Minor',
      inKey: false,
      text: `${slice.symbol} is the famous Borrowed Minor iv chord — reaching outside the wedge steals a flat note for instant movie-score nostalgia!`,
    };
  }
  if (slice.q === '' && (rel === 2 || rel === 4 || rel === 9)) {
    return {
      badge: 'Secondary Dominant Spice',
      inKey: false,
      text: `${slice.symbol} reaches clockwise outside your ${hood.keyLabel} wedge to act as a bright Secondary Dominant pull into its neighbor!`,
    };
  }
  return {
    badge: 'Outside Color',
    inKey: false,
    text: `${slice.symbol} sits outside ${hood.keyLabel}’s 6-chord wedge — great for a surprise key change, or tap "Set as Key Center" to rotate the wheel here!`,
  };
}

function wheelPolar(cx, cy, r, deg) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function wheelArcPath(cx, cy, rInner, rOuter, startDeg, endDeg) {
  const p1 = wheelPolar(cx, cy, rOuter, startDeg);
  const p2 = wheelPolar(cx, cy, rOuter, endDeg);
  const p3 = wheelPolar(cx, cy, rInner, endDeg);
  const p4 = wheelPolar(cx, cy, rInner, startDeg);
  return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${rOuter} ${rOuter} 0 0 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)} A ${rInner} ${rInner} 0 0 0 ${p4.x.toFixed(1)} ${p4.y.toFixed(1)} Z`;
}

/**
 * Render an interactive, responsive, touch-first Circle of Fifths Chord Wheel SVG.
 */
export function renderChordWheelSvg(opts = {}) {
  const hood = getWheelKeyNeighborhood(opts.key || { root: 0, mode: 'maj' });
  const activeSlice = opts.activeSlice || null;
  const pathSlices = Array.isArray(opts.pathSlices) ? opts.pathSlices : [];

  const cx = 180;
  const cy = 180;
  const rOutMax = 168;
  const rOutMin = 113;
  const rInMax = 110;
  const rInMin = 62;

  let svg = `<svg viewBox="0 0 360 360" class="w-full h-auto max-w-[350px] mx-auto block select-none" role="img" aria-label="Interactive Circle of Fifths Chord Wheel in ${hood.keyLabel}">`;

  const sliceCenter = (ring, idx) => {
    const midDeg = -90 + idx * 30;
    const midR = ring === 'outer' ? (rOutMax - 9) : (rInMin + 8);
    return wheelPolar(cx, cy, midR, midDeg);
  };

  // Draw all 12 outer (Major) and 12 inner (Minor) slices
  for (const item of CIRCLE_OF_FIFTHS) {
    const startDeg = -105 + item.idx * 30;
    const endDeg = startDeg + 30;
    const midDeg = startDeg + 15;

    for (const ring of ['outer', 'inner']) {
      const isOuter = ring === 'outer';
      const rIn = isOuter ? rOutMin : rInMin;
      const rOut = isOuter ? rOutMax : rInMax;
      const root = isOuter ? item.majRoot : item.minRoot;
      const q = isOuter ? '' : 'm';
      const label = isOuter ? item.majLabel : item.minLabel;
      const mapKey = `${ring}:${item.idx}`;
      const keyInfo = hood.inKeyMap[mapKey] || null;
      const isHome = keyInfo && (keyInfo.roman === 'I' || keyInfo.roman === 'i');
      const isActive = !!(activeSlice && activeSlice.ring === ring && activeSlice.idx === item.idx);

      let fill = 'var(--background)';
      let stroke = 'var(--card-border)';
      let textFill = 'var(--muted-foreground)';
      let romanFill = 'var(--primary)';
      let strokeW = '1.2';

      if (isActive) {
        fill = 'var(--primary)';
        stroke = 'var(--primary)';
        textFill = 'var(--primary-foreground)';
        romanFill = 'var(--primary-foreground)';
        strokeW = '2';
      } else if (isHome) {
        fill = 'color-mix(in srgb, var(--primary) 24%, var(--card))';
        stroke = 'var(--primary)';
        textFill = 'var(--foreground)';
        strokeW = '2';
      } else if (keyInfo) {
        fill = 'color-mix(in srgb, var(--primary) 11%, var(--card))';
        stroke = 'color-mix(in srgb, var(--primary) 55%, var(--card-border))';
        textFill = 'var(--foreground)';
        strokeW = '1.5';
      }

      const d = wheelArcPath(cx, cy, rIn, rOut, startDeg + 0.6, endDeg - 0.6);
      const pos = wheelPolar(cx, cy, (rIn + rOut) / 2, midDeg);
      const fontSize = isOuter ? '13.5' : '11';

      svg += `<g class="wheel-slice cursor-pointer" data-wheel-slice="1" data-wheel-ring="${ring}" data-wheel-idx="${item.idx}" data-wheel-root="${root}" data-wheel-q="${q}" data-wheel-symbol="${label}" data-wheel-inkey="${keyInfo ? 'true' : 'false'}" data-wheel-active="${isActive ? 'true' : 'false'}">`;
      svg += `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />`;
      if (keyInfo) {
        svg += `<text x="${pos.x.toFixed(1)}" y="${(pos.y - 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="${fontSize}" font-weight="800" fill="${textFill}">${label}</text>`;
        svg += `<text x="${pos.x.toFixed(1)}" y="${(pos.y + (isOuter ? 12 : 10)).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="700" font-family="ui-monospace,monospace" fill="${romanFill}" opacity="0.95">${keyInfo.roman}</text>`;
      } else {
        svg += `<text x="${pos.x.toFixed(1)}" y="${pos.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="${fontSize}" font-weight="600" fill="${textFill}" opacity="0.72">${label}</text>`;
      }
      svg += `</g>`;
    }
  }

  // Progression geometric path overlay (connects last 2..4 tapped/played chords!)
  if (pathSlices.length >= 2) {
    const pts = pathSlices.map(s => sliceCenter(s.ring, s.idx));
    let poly = '';
    for (let i = 0; i < pts.length; i++) {
      poly += (i === 0 ? 'M ' : ' L ') + `${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
    }
    svg += `<path class="wheel-prog-path" d="${poly}" fill="none" stroke="var(--warning)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="5 3" opacity="0.92" pointer-events="none" />`;
    pts.forEach((pt, idx) => {
      svg += `<g pointer-events="none">`;
      svg += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="6.4" fill="var(--warning)" stroke="var(--card)" stroke-width="1.4" />`;
      svg += `<text x="${pt.x.toFixed(1)}" y="${pt.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="7.8" font-weight="800" fill="#18181b">${idx + 1}</text>`;
      svg += `</g>`;
    });
  }

  // Center Key Hub
  svg += `<circle cx="${cx}" cy="${cy}" r="57" fill="var(--card)" stroke="var(--primary)" stroke-width="2" />`;
  svg += `<text x="${cx}" y="${cy - 15}" text-anchor="middle" font-size="9" font-weight="700" font-family="ui-monospace,monospace" fill="var(--muted-foreground)">KEY CENTER</text>`;
  svg += `<text x="${cx}" y="${cy + 3}" text-anchor="middle" font-size="14.5" font-weight="800" fill="var(--foreground)">${hood.keyLabel}</text>`;
  svg += `<text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="10" font-weight="700" font-family="ui-monospace,monospace" fill="var(--primary)">${hood.sigShort}</text>`;
  svg += `</svg>`;

  return svg;
}

