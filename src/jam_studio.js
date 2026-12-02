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
 * Offline Chord-Tone + Arch-Contour Melody Generator ($0, instant, musical).
 * Uses `variation` seed so tapping "Generate Melody" repeatedly gives fresh musical hooks!
 */
export function generateOfflineMelodyForLoop(flavoredBars, opts = {}) {
  const k = jamNormKey(opts.key || { root: 0, mode: 'maj' });
  const grooveCfg = JAM_GROOVES[opts.groove] || JAM_GROOVES.ballad;
  const beatsPerMeasure = grooveCfg.beatsPerMeasure;
  const variation = Math.abs(Math.round(Number(opts.variation) || 0));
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

  const bank = rhythmBanks[grooveCfg.id] || rhythmBanks.ballad;
  const notes = [];
  // Arch target center across bars: gentle rise to Bar 3 peak, calm landing in final bar
  let prevMidi = 72 + (variation % 3) * 2; // Start near C5..E5 singing range

  bars.forEach((bar, barIdx) => {
    const isLastBar = barIdx === bars.length - 1;
    const safe = getSafeNotesForChordBar(bar, k, grooveCfg.id, 64, 81);
    const chordTones = safe.chordToneMidis.length ? safe.chordToneMidis : [64, 67, 72];
    const allSafe = [...new Set([...chordTones, ...safe.scaleMidis])].sort((a, b) => a - b);

    const archCenter = barIdx === 0 ? 71
      : (barIdx === bars.length - 2 ? 76
      : (isLastBar ? 71 : 73));

    const pattern = isLastBar
      ? (beatsPerMeasure === 3 ? [[0, 1, true], [1, 2, true]] : [[0, 1, true], [1, 1, false], [2, 2, true]])
      : bank[(barIdx + variation) % bank.length];

    pattern.forEach(([off, dur, isStrong], noteIdx) => {
      const pool = isStrong ? chordTones : allSafe;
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
      notes.push({
        midi: chosen,
        beat: Number((barIdx * beatsPerMeasure + off).toFixed(4)),
        dur: Number(dur.toFixed(4)),
        vel: isStrong ? 90 : 80,
        hand: 'rh',
        bar: barIdx + 1,
        isChordTone: chordTones.includes(chosen),
      });
    });
  });

  const tipByGroove = {
    ballad: `Strong beats land directly on chord tones (${bars.map(b => b.symbol).join(' → ')}), linked by smooth ${k.label} steps.`,
    blues: `Rides the ${pcName(k.root, k.flat)} Blues scale and locks into each chord’s 3rd & 7th on strong beats.`,
    waltz: `Arcs gracefully in 3/4 time — cresting in Bar ${Math.max(1, bars.length - 1)} before resolving home.`,
    bossa: `Syncopated Latin melody floating across ${bars.map(b => b.symbol).join(' → ')} chord tones.`,
  };

  return {
    title: `${grooveCfg.label} Melody #${(variation % 9) + 1}`,
    source: 'local',
    groove: grooveCfg.id,
    beatsPerMeasure,
    notes,
    tip: tipByGroove[grooveCfg.id] || tipByGroove.ballad,
  };
}

/**
 * Build Gemini 4 Hydrogen strict-JSON payload for AI Melody Partner.
 */
export function buildGeminiMelodyPromptPayload(flavoredBars, opts = {}) {
  const k = jamNormKey(opts.key || { root: 0, mode: 'maj' });
  const grooveCfg = JAM_GROOVES[opts.groove] || JAM_GROOVES.ballad;
  const bpm = Math.round(jamClamp(opts.bpm, 50, 160, grooveCfg.defaultBpm));
  const barsDesc = (flavoredBars || []).map((b, i) => `Bar ${i + 1}: ${b.symbol} (${b.roman || 'chord'})`).join(', ');

  const systemInstruction =
    'You are an inspiring piano composer and teacher. Compose a singable, musical right-hand piano melody over the user’s chord progression. ' +
    'Return ONLY valid JSON with no markdown fences: {"title":"short title","tip":"1 concise sentence explaining why the melody fits the chords","notes":[{"bar":1,"offset":0,"dur":1,"midi":72}]}. ' +
    `Rules: MIDI pitches 62..82 (treble clef), bar 1..${flavoredBars.length}, offset >= 0 and < ${grooveCfg.beatsPerMeasure}, dur in [0.5, 1, 1.5, 2, 3], 3 to 6 notes per bar, strong beats favor chord tones, smooth melodic motion.`;

  const prompt =
    `Compose a ${grooveCfg.label} right-hand melody in ${k.label} (${grooveCfg.timeSig}, ${bpm} BPM) over these ${flavoredBars.length} bars: ${barsDesc}. ` +
    `Variation hint #${(Number(opts.variation) || 0) + 1}: create a memorable motif in Bars 1-2 and answer/resolve it smoothly in Bars 3-${flavoredBars.length}.`;

  return buildGeminiRequestPayload({
    prompt,
    systemInstruction,
    thinkingLevel: 'LOW',
    useGrounding: false,
    responseMimeType: 'application/json',
    maxOutputTokens: 1200,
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
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  let obj;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse AI melody JSON');
  }
  if (!obj || !Array.isArray(obj.notes) || obj.notes.length < 4) {
    throw new Error('AI melody returned too few notes');
  }

  const validNotes = [];
  for (const n of obj.notes) {
    if (!n || typeof n !== 'object') continue;
    const bar = Math.round(jamClamp(n.bar, 1, totalBars, 1));
    const rawOff = Number.isFinite(Number(n.offset)) ? Number(n.offset) : (Number.isFinite(Number(n.beat)) ? Number(n.beat) % beatsPerMeasure : 0);
    const off = Math.round(jamClamp(rawOff, 0, beatsPerMeasure - 0.5, 0) * 2) / 2;
    const maxDur = Math.max(0.5, beatsPerMeasure - off);
    const dur = Math.round(jamClamp(n.dur, 0.5, maxDur, 1) * 2) / 2;
    const midi = Math.round(jamClamp(n.midi, 60, 84, 72));
    validNotes.push({
      midi,
      beat: Number(((bar - 1) * beatsPerMeasure + off).toFixed(4)),
      dur: Number(dur.toFixed(4)),
      vel: off === 0 ? 90 : 82,
      hand: 'rh',
      bar,
    });
  }

  if (validNotes.length < 4) {
    throw new Error('AI melody contained fewer than 4 valid notes');
  }
  validNotes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));

  const title = String(obj.title || `AI ${grooveCfg.label} Melody`).replace(/[<>]/g, '').slice(0, 60);
  const tip = String(obj.tip || 'Generated by Gemini 4 Hydrogen to highlight chord tones over your progression.').replace(/[<>]/g, '').slice(0, 220);

  return {
    title,
    source: 'ai',
    groove: grooveCfg.id,
    beatsPerMeasure,
    notes: validNotes,
    tip,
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
