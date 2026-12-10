// ============================================================================
// KeySense 5-Pillar MIDI Skill Profile, Placement & Interleaved Session Engine
// Pure, zero-DOM module (safe for Node 22 ESM unit tests & single-IIFE bundle)
// ============================================================================

import { pcName, useFlats } from './theory.js';

export const SKILL_PILLARS = ['groove', 'smooth', 'pedal', 'balance', 'fluency'];

const SP_FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);

export const SKILL_PILLAR_META = {
  groove: {
    label: 'Groove',
    short: 'Groove',
    cue: 'Let the pulse breathe steadily forward like a calm walking beat.',
  },
  smooth: {
    label: 'Smooth',
    short: 'Smooth',
    cue: 'Hear shared notes ring cleanly as inner voices glide to the next chord.',
  },
  pedal: {
    label: 'Pedal',
    short: 'Pedal',
    cue: 'Refresh the resonance cleanly right as each new harmony blooms.',
  },
  balance: {
    label: 'Balance',
    short: 'Balance',
    cue: 'Let the top melody sing like a bell over a warm, velvet bass.',
  },
  fluency: {
    label: 'Fluency',
    short: 'Fluency',
    cue: 'Hear the next chord color in your mind a beat before it arrives.',
  },
};

const SP_EWMA_ALPHA = 0.35;
const SP_HISTORY_MAX = 16;
const SP_TRANSITIONS_MAX = 48;
const SP_HOUR_MS = 3600 * 1000;
const SP_DAY_MS = 24 * SP_HOUR_MS;

function spClamp(val, lo, hi) {
  return Math.max(lo, Math.min(hi, val));
}

function spFinite(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function spClonePillar(p) {
  if (!p || typeof p !== 'object') {
    return { score: null, samples: 0, history: [] };
  }
  return {
    score: typeof p.score === 'number' && Number.isFinite(p.score) ? spClamp(Math.round(p.score), 0, 100) : null,
    samples: Math.max(0, Math.floor(spFinite(p.samples, 0))),
    history: Array.isArray(p.history)
      ? p.history
        .filter(v => typeof v === 'number' && Number.isFinite(v))
        .map(v => spClamp(Math.round(v), 0, 100))
        .slice(-SP_HISTORY_MAX)
      : [],
  };
}

function spNormalizeProfile(profile, fallbackId = 'adult') {
  const base = createEmptySkillProfile(profile?.profileId || fallbackId);
  if (!profile || typeof profile !== 'object') return base;

  base.takesAnalyzed = Math.max(0, Math.floor(spFinite(profile.takesAnalyzed, 0)));
  base.lastSessionMs = spFinite(profile.lastSessionMs, 0);
  base.placedLevel = typeof profile.placedLevel === 'number' && Number.isFinite(profile.placedLevel)
    ? spClamp(Math.round(profile.placedLevel), 1, 4)
    : null;
  base.placedUnitId = typeof profile.placedUnitId === 'string' ? profile.placedUnitId : null;
  base.placedReason = typeof profile.placedReason === 'string' ? profile.placedReason : '';

  for (const key of SKILL_PILLARS) {
    base.pillars[key] = spClonePillar(profile.pillars?.[key]);
  }

  if (profile.transitions && typeof profile.transitions === 'object') {
    for (const [pair, t] of Object.entries(profile.transitions)) {
      if (SP_FORBIDDEN_KEYS.has(pair) || !t || typeof t !== 'object') continue;
      base.transitions[pair] = {
        attempts: Math.max(1, Math.floor(spFinite(t.attempts, 1))),
        avgDelayMs: Math.max(0, Math.round(spFinite(t.avgDelayMs, 0))),
        avgLeap: Math.max(0, Math.round(spFinite(t.avgLeap, 0) * 10) / 10),
        misses: Math.max(0, Math.floor(spFinite(t.misses, 0))),
        pedalBlurs: Math.max(0, Math.floor(spFinite(t.pedalBlurs, 0))),
        streak: Math.max(0, Math.floor(spFinite(t.streak, 0))),
        lastSeenMs: spFinite(t.lastSeenMs, 0),
        nextReviewMs: spFinite(t.nextReviewMs, 0),
      };
    }
  }

  if (profile.keysPlayed && typeof profile.keysPlayed === 'object') {
    for (const [k, v] of Object.entries(profile.keysPlayed)) {
      if (SP_FORBIDDEN_KEYS.has(k) || !v || typeof v !== 'object') continue;
      base.keysPlayed[k] = {
        takes: Math.max(1, Math.floor(spFinite(v.takes, 1))),
        avgGroove: spClamp(Math.round(spFinite(v.avgGroove, 80)), 0, 100),
        label: typeof v.label === 'string' ? v.label : k,
      };
    }
  }

  if (profile.unitMastery && typeof profile.unitMastery === 'object') {
    for (const [uid, m] of Object.entries(profile.unitMastery)) {
      if (SP_FORBIDDEN_KEYS.has(uid) || !m || typeof m !== 'object') continue;
      base.unitMastery[uid] = {
        status: typeof m.status === 'string' && m.status ? m.status : 'in_progress',
        bestScore: typeof m.bestScore === 'number' && Number.isFinite(m.bestScore)
          ? spClamp(Math.round(m.bestScore), 0, 100)
          : null,
        attempts: Math.max(0, Math.floor(spFinite(m.attempts, 0))),
        lastSeenMs: spFinite(m.lastSeenMs, 0),
        nextReviewMs: spFinite(m.nextReviewMs, 0),
      };
    }
  }

  if (profile.gutChecks && typeof profile.gutChecks === 'object') {
    const total = Math.max(0, Math.floor(spFinite(profile.gutChecks.total, 0)));
    const matched = spClamp(Math.max(0, Math.floor(spFinite(profile.gutChecks.matched, 0))), 0, total);
    base.gutChecks = { total, matched };
  }

  return base;
}

function spUpdateEwma(pillarObj, rawScore) {
  if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) return;
  const clamped = spClamp(Math.round(rawScore), 0, 100);
  const nextScore = pillarObj.score === null
    ? clamped
    : Math.round(pillarObj.score * (1 - SP_EWMA_ALPHA) + clamped * SP_EWMA_ALPHA);
  pillarObj.score = spClamp(nextScore, 0, 100);
  pillarObj.samples += 1;
  pillarObj.history.push(clamped);
  if (pillarObj.history.length > SP_HISTORY_MAX) {
    pillarObj.history = pillarObj.history.slice(-SP_HISTORY_MAX);
  }
}

function spComputeFluencyScore(review) {
  const tel = review?.telemetry || {};
  const uniqueChords = Math.max(0, spFinite(Number(tel.uniqueChordsCount), 0));
  const delays = Array.isArray(tel.transitionDelays) ? tel.transitionDelays : [];
  const hesitations = delays.filter(d => spFinite(d?.delayMs, 0) >= 160).length;
  const hesitationRate = delays.length > 0 ? hesitations / delays.length : 0;
  const keyEst = tel.keyEstimate || null;
  const nonCKeyBonus = keyEst && (keyEst.root !== 0 || keyEst.mode === 'min') ? 6 : 0;
  const bothHandsBonus = tel.usesBothHands ? 5 : 0;
  const smoothBonus = spFinite(review?.scores?.smooth, 0) >= 86 ? 4 : 0;

  const raw = 56
    + Math.min(28, uniqueChords * 6)
    - Math.round(hesitationRate * 24)
    + nonCKeyBonus
    + bothHandsBonus
    + smoothBonus;
  return spClamp(Math.round(raw), 45, 99);
}

function spFindWeakestPillar(scoresMap) {
  let weakest = 'smooth';
  let lowest = Infinity;
  for (const key of SKILL_PILLARS) {
    const val = scoresMap[key];
    if (typeof val === 'number' && Number.isFinite(val) && val < lowest) {
      lowest = val;
      weakest = key;
    }
  }
  return weakest;
}

function spFormatKeyLabel(keyEst) {
  if (!keyEst || typeof keyEst.root !== 'number' || !Number.isFinite(keyEst.root)) return 'C Major';
  if (keyEst.label) return keyEst.label;
  const flat = useFlats(keyEst.root, keyEst.mode || 'maj');
  return `${pcName(keyEst.root, flat)} ${keyEst.mode === 'min' ? 'Minor' : 'Major'}`;
}

export function createEmptySkillProfile(profileId = 'adult') {
  return {
    profileId: profileId === 'kid' ? 'kid' : 'adult',
    takesAnalyzed: 0,
    lastSessionMs: 0,
    placedLevel: null,
    placedUnitId: null,
    placedReason: '',
    pillars: {
      groove: { score: null, samples: 0, history: [] },
      smooth: { score: null, samples: 0, history: [] },
      pedal: { score: null, samples: 0, history: [] },
      balance: { score: null, samples: 0, history: [] },
      fluency: { score: null, samples: 0, history: [] },
    },
    transitions: {},
    keysPlayed: {},
    unitMastery: {},
    gutChecks: { total: 0, matched: 0 },
  };
}

export function evaluateGutCheckMatch(feel, review) {
  const normalizedFeel = ['smooth', 'rushed', 'fuzzy'].includes(feel) ? feel : 'smooth';
  const scores = review?.scores || { groove: 85, smooth: 85, pedal: 95, balance: 94 };
  const focusType = review?.primaryFocus?.type || 'celebrate';
  const g = spClamp(Math.round(spFinite(scores.groove, 85)), 0, 100);
  const s = spClamp(Math.round(spFinite(scores.smooth, 85)), 0, 100);
  const p = spClamp(Math.round(spFinite(scores.pedal, 95)), 0, 100);
  const b = spClamp(Math.round(spFinite(scores.balance, 94)), 0, 100);

  if (normalizedFeel === 'smooth') {
    const matched = g >= 80 && s >= 80 && p >= 80;
    return {
      feel: normalizedFeel,
      matched,
      message: matched
        ? `Spot-on ear! MIDI confirmed that calm, flowing sound (Groove ${g}%, Smooth ${s}%).`
        : (p < 80
          ? `Nice flow overall — your ear felt steady, and MIDI noticed a touch of pedal haze (${p}%). Refreshing the resonance on chord changes will make it shimmer.`
          : (g < 80
            ? `Good musical feel — MIDI caught one small pulse hitch (Groove ${g}%). Letting the beat breathe through that seam will make it feel effortless.`
            : `Steady pulse (${g}%) — MIDI spotted a wide hand shift (Smooth ${s}%). Closer voice leading will keep the melody gliding.`)),
    };
  }

  if (normalizedFeel === 'rushed') {
    const matched = g < 86 || focusType === 'rhythm';
    return {
      feel: normalizedFeel,
      matched,
      message: matched
        ? `Sharp internal clock! Your ear caught the exact pulse drift MIDI measured (Groove ${g}%) — breathing into the downbeat will lock it in.`
        : `Steadier than it felt! Your MIDI groove actually held a solid ${g}% — trust that relaxed forward flow.`,
    };
  }

  // 'fuzzy'
  const matched = p < 90 || s < 84 || b < 88 || ['pedal', 'voicing', 'balance'].includes(focusType);
  return {
    feel: normalizedFeel,
    matched,
    message: matched
      ? `Great self-awareness! Your ear matched the MIDI clarity data (Pedal ${p}%, Smooth ${s}%) — letting each chord bloom cleanly will clear the air.`
      : `Cleaner than it felt! Your MIDI clarity scored Pedal ${p}% and Smooth ${s}% — let the top melody ring with confidence.`,
  };
}

export function recordTakeIntoProfile(profile, review, opts = {}) {
  const next = spNormalizeProfile(profile, opts.profileId || 'adult');
  if (!review || !review.ready) return next;

  const nowMs = spFinite(opts.nowMs, Date.now());
  const scores = review.scores || {};
  const tel = review.telemetry || {};

  next.takesAnalyzed += 1;
  next.lastSessionMs = nowMs;

  if (Number.isFinite(scores.groove)) spUpdateEwma(next.pillars.groove, scores.groove);
  if (Number.isFinite(scores.smooth)) spUpdateEwma(next.pillars.smooth, scores.smooth);

  // Only update pedal when pedal was actually used or a pedal blur was caught
  if (tel.usesSustainPedal || (Number.isFinite(scores.pedal) && scores.pedal < 95)) {
    spUpdateEwma(next.pillars.pedal, spFinite(scores.pedal, 95));
  }

  // Only update two-hand touch balance when both hands were actually played
  if (tel.usesBothHands && Number.isFinite(scores.balance)) {
    spUpdateEwma(next.pillars.balance, scores.balance);
  }

  // Fluency derived from chord variety, hesitation rate, and key variety
  const fluencyRaw = spComputeFluencyScore(review);
  spUpdateEwma(next.pillars.fluency, fluencyRaw);

  // Log per-transition hesitation & SM-2-style spaced review schedule
  const delays = Array.isArray(tel.transitionDelays) ? tel.transitionDelays : [];
  for (const d of delays) {
    if (!d || !d.pair) continue;
    const pair = String(d.pair);
    const delayMs = Math.max(0, Math.round(spFinite(d.delayMs, 0)));
    const leap = Math.max(0, Math.round(spFinite(d.leap, 0) * 10) / 10);
    const isMiss = delayMs >= 180 || leap >= 5;
    const isBlur = !!d.pedalBlur;

    const prev = next.transitions[pair];
    if (!prev) {
      const clean = !isMiss && !isBlur;
      next.transitions[pair] = {
        attempts: 1,
        avgDelayMs: delayMs,
        avgLeap: leap,
        misses: isMiss ? 1 : 0,
        pedalBlurs: isBlur ? 1 : 0,
        streak: clean ? 1 : 0,
        lastSeenMs: nowMs,
        nextReviewMs: nowMs + (clean ? 3 * SP_DAY_MS : 12 * SP_HOUR_MS),
      };
    } else {
      const clean = !isMiss && !isBlur;
      const newStreak = clean ? prev.streak + 1 : 0;
      const cleanDays = [3, 7, 14, 21][Math.min(3, Math.max(0, newStreak - 1))];
      const intervalMs = clean ? cleanDays * SP_DAY_MS : (isMiss ? 12 * SP_HOUR_MS : 24 * SP_HOUR_MS);
      next.transitions[pair] = {
        attempts: prev.attempts + 1,
        avgDelayMs: Math.round(prev.avgDelayMs * 0.6 + delayMs * 0.4),
        avgLeap: Math.round((prev.avgLeap * 0.6 + leap * 0.4) * 10) / 10,
        misses: prev.misses + (isMiss ? 1 : 0),
        pedalBlurs: prev.pedalBlurs + (isBlur ? 1 : 0),
        streak: newStreak,
        lastSeenMs: nowMs,
        nextReviewMs: nowMs + intervalMs,
      };
    }
  }

  // Cap transitions dictionary to keep storage compact
  const pairEntries = Object.entries(next.transitions);
  if (pairEntries.length > SP_TRANSITIONS_MAX) {
    pairEntries.sort((a, b) => (b[1].lastSeenMs || 0) - (a[1].lastSeenMs || 0));
    next.transitions = Object.fromEntries(pairEntries.slice(0, SP_TRANSITIONS_MAX));
  }

  // Track keys played
  if (tel.keyEstimate && typeof tel.keyEstimate.root === 'number' && Number.isFinite(tel.keyEstimate.root)) {
    const mode = tel.keyEstimate.mode === 'min' ? 'min' : 'maj';
    const keyId = `${tel.keyEstimate.root}:${mode}`;
    const label = spFormatKeyLabel(tel.keyEstimate);
    const grooveVal = spClamp(spFinite(scores.groove, 85), 0, 100);
    const prevKey = next.keysPlayed[keyId];
    if (!prevKey) {
      next.keysPlayed[keyId] = { takes: 1, avgGroove: Math.round(grooveVal), label };
    } else {
      const tCount = prevKey.takes + 1;
      next.keysPlayed[keyId] = {
        takes: tCount,
        avgGroove: Math.round((prevKey.avgGroove * prevKey.takes + grooveVal) / tCount),
        label,
      };
    }
  }

  // Optional unit mastery update
  if (opts.unitId && !opts.skipUnitMastery) {
    const uid = String(opts.unitId);
    const gScore = spClamp(spFinite(scores.groove, 85), 0, 100);
    const sScore = spClamp(spFinite(scores.smooth, 85), 0, 100);
    const composite = Math.round((gScore + sScore) / 2);
    const prevU = next.unitMastery[uid];
    const bestScore = prevU && typeof prevU.bestScore === 'number' && Number.isFinite(prevU.bestScore)
      ? Math.max(prevU.bestScore, composite)
      : composite;
    next.unitMastery[uid] = {
      status: opts.unitStatus || (prevU?.status === 'done' ? 'done' : (composite >= 85 ? 'done' : (prevU?.status || 'in_progress'))),
      bestScore,
      attempts: (prevU?.attempts || 0) + 1,
      lastSeenMs: nowMs,
      nextReviewMs: nowMs + (composite >= 85 ? 5 * SP_DAY_MS : 1 * SP_DAY_MS),
    };
  }

  // Optional self-evaluation gut-check calibration
  if (opts.gutCheck) {
    const res = evaluateGutCheckMatch(opts.gutCheck, review);
    next.gutChecks.total += 1;
    if (res.matched) next.gutChecks.matched += 1;
  }

  return next;
}

export function evaluatePlacementTake(review, profile = null) {
  const hasTake = !!(review && review.ready);
  const tel = hasTake ? (review.telemetry || {}) : {};
  const p = profile ? spNormalizeProfile(profile) : null;

  const groove = spClamp(Math.round(hasTake ? spFinite(review.scores?.groove, 75) : spFinite(p?.pillars.groove.score, 70)), 0, 100);
  const smooth = spClamp(Math.round(hasTake ? spFinite(review.scores?.smooth, 75) : spFinite(p?.pillars.smooth.score, 70)), 0, 100);
  const pedal = spClamp(Math.round(hasTake ? spFinite(review.scores?.pedal, 95) : spFinite(p?.pillars.pedal.score, 92)), 0, 100);
  const balance = spClamp(Math.round(hasTake ? spFinite(review.scores?.balance, 94) : spFinite(p?.pillars.balance.score, 92)), 0, 100);
  const fluency = spClamp(Math.round(hasTake ? spComputeFluencyScore(review) : spFinite(p?.pillars.fluency.score, 68)), 0, 100);

  const uniqueChords = hasTake
    ? Math.max(0, Math.floor(spFinite(Number(tel.uniqueChordsCount), 0)))
    : Object.keys(p?.transitions || {}).length;
  const usesBothHands = hasTake ? !!tel.usesBothHands : (p?.pillars.balance.samples > 0);
  const usesSustainPedal = hasTake ? !!tel.usesSustainPedal : (p?.pillars.pedal.samples > 0);
  const keyEst = hasTake ? tel.keyEstimate : null;
  const nonCKey = !!(keyEst && (keyEst.root !== 0 || keyEst.mode === 'min'))
    || Object.keys(p?.keysPlayed || {}).some(k => k !== '0:maj');

  const pillarScores = {
    groove,
    smooth,
    pedal: usesSustainPedal || pedal < 95 ? pedal : 95,
    balance: usesBothHands || balance < 90 ? balance : 94,
    fluency,
  };
  const weakestPillar = spFindWeakestPillar(pillarScores);
  const weakLabel = SKILL_PILLAR_META[weakestPillar]?.label || 'Smooth';

  let level = 1;
  let unitIndex = 0; // 0-based into 24 units
  let unitId = 'L1U1';
  let clearedLevels = [];

  if (usesBothHands && uniqueChords >= 5 && groove >= 86 && smooth >= 86 && (nonCKey || usesSustainPedal)) {
    level = 4;
    clearedLevels = [1, 2, 3];
    if (!nonCKey) {
      unitIndex = 19;
      unitId = 'L4U2';
    } else {
      unitIndex = 18;
      unitId = 'L4U1';
    }
  } else if (uniqueChords >= 4 && groove >= 82 && smooth >= 82 && (usesBothHands || usesSustainPedal)) {
    level = 3;
    clearedLevels = [1, 2];
    if (weakestPillar === 'balance') {
      unitIndex = 15;
      unitId = 'L3U4';
    } else {
      unitIndex = 12;
      unitId = 'L3U1';
    }
  } else if (uniqueChords >= 3 && groove >= 75 && smooth >= 76) {
    level = 2;
    clearedLevels = [1];
    if (usesBothHands && balance < 85) {
      unitIndex = 9;
      unitId = 'L2U4';
    } else if (usesBothHands) {
      unitIndex = 8;
      unitId = 'L2U3';
    } else {
      unitIndex = 6;
      unitId = 'L2U1';
    }
  } else {
    level = 1;
    clearedLevels = [];
    if (usesSustainPedal && pedal < 82 && uniqueChords >= 2) {
      unitIndex = 5;
      unitId = 'L1U6';
    } else if (uniqueChords >= 3 && smooth < 76) {
      unitIndex = 4;
      unitId = 'L1U5';
    } else if (uniqueChords >= 2 && groove >= 72) {
      unitIndex = 3;
      unitId = 'L1U4';
    } else {
      unitIndex = 0;
      unitId = 'L1U1';
    }
  }

  const levelNames = {
    1: 'Level 1 · Foundations & Smooth Chords',
    2: 'Level 2 · Groove, Bass & Independence',
    3: 'Level 3 · Harmony Colors & Singing Melody',
    4: 'Level 4 · Expressive Arranging & Jazz',
  };

  const headline = `Placed at ${levelNames[level]} (${unitId})`;
  const chordPhrase = uniqueChords > 0 ? `${uniqueChords} distinct chord${uniqueChords === 1 ? '' : 's'}` : 'a first phrase';
  const handPhrase = usesBothHands ? 'two-hand playing' : 'single-hand phrasing';
  const cueClean = (SKILL_PILLAR_META[weakestPillar]?.cue || 'Let each chord change breathe smoothly').replace(/\.+$/, '');
  const pedalNote = usesSustainPedal
    ? (pedal < 85 ? ` with a quick ${weakLabel.toLowerCase()} warmup to keep chord resonances crisp` : ` with clean sustain resonance (${pedal}%)`)
    : (clearedLevels.length ? ` — next focus: ${cueClean}` : `. Next focus: ${cueClean}`);

  const clearText = clearedLevels.length
    ? `Your steady groove (${groove}%), smooth transitions (${smooth}%), and ${chordPhrase} in ${handPhrase} already clear Level ${clearedLevels.join(' & ')}`
    : `Your take showed ${chordPhrase} (${groove}% groove, ${smooth}% smooth) — starting in Level 1 will build effortless sound and shared-note flow right away`;

  const reason = `${clearText}${pedalNote}.`;

  return {
    level,
    unitIndex,
    unitId,
    weakestPillar,
    headline,
    reason,
    clearedLevels,
  };
}

export function buildOfflineTodaySession(profile, units = [], activeSong = null, nowMs = Date.now()) {
  const p = spNormalizeProfile(profile);
  const safeUnits = Array.isArray(units) ? units : [];
  const safeNowMs = spFinite(nowMs, Date.now());

  // Find weakest pillar across sampled pillars
  const sampledMap = {};
  for (const key of SKILL_PILLARS) {
    if (p.pillars[key].score !== null) sampledMap[key] = p.pillars[key].score;
  }
  const weakestPillar = Object.keys(sampledMap).length ? spFindWeakestPillar(sampledMap) : 'smooth';

  // Block 1: Warmup — top due or slowest transition, else weakest pillar drill
  const transList = Object.entries(p.transitions).map(([pair, stats]) => {
    const isDue = (stats.nextReviewMs || 0) <= safeNowMs;
    const priority = (isDue ? 500 : 0) + (stats.avgDelayMs || 0) + (stats.misses || 0) * 120 + (stats.pedalBlurs || 0) * 90;
    return { pair, stats, isDue, priority };
  }).sort((a, b) => b.priority - a.priority);

  const topSpot = transList[0] || null;
  const pillarUnitFallback = safeUnits.find(u => u.skillTag === weakestPillar) || safeUnits[0] || null;
  const warmupDrillId = pillarUnitFallback?.drillId
    || safeUnits.find(u => u.skillTag === weakestPillar && u.drillId)?.drillId
    || (weakestPillar === 'pedal' ? 'drill_broken_chords' : null)
    || safeUnits.find(u => u.drillId)?.drillId
    || null;

  const warmupBlock = topSpot
    ? {
      id: 'warmup',
      stepNum: 1,
      title: `Warmup: ${topSpot.pair.replace('->', ' → ')}`,
      duration: '2–3 min',
      reps: 3,
      cueMode: 'full',
      targetPair: topSpot.pair,
      unitDay: pillarUnitFallback?.day || 1,
      blockCategory: 'drill',
      drillId: warmupDrillId,
      actionLabel: 'Start 3-Rep Drill',
      detail: `3 calm reps (${topSpot.stats.avgDelayMs}ms avg hesitation). Hear the arrival chord sing before your hands move.`,
    }
    : {
      id: 'warmup',
      stepNum: 1,
      title: `Warmup: ${SKILL_PILLAR_META[weakestPillar].label} Focus`,
      duration: '2–3 min',
      reps: 3,
      cueMode: 'full',
      targetPair: null,
      unitDay: pillarUnitFallback?.day || 1,
      blockCategory: 'drill',
      drillId: warmupDrillId,
      actionLabel: 'Start 3-Rep Drill',
      detail: `3 unhurried reps — ${SKILL_PILLAR_META[weakestPillar].cue}`,
    };

  // Block 2: Core Unit — first unmastered unit at or above placedLevel
  const minLevel = p.placedLevel || 1;
  const coreUnit = safeUnits.find(u => u.level >= minLevel && p.unitMastery[u.id]?.status !== 'done')
    || safeUnits.find(u => p.unitMastery[u.id]?.status !== 'done')
    || safeUnits[0]
    || { id: 'L1U1', day: 1, level: 1, title: 'Finding Home: Your First Major & Minor Chords', songTitle: 'Let It Be' };

  const coreBlock = {
    id: 'core',
    stepNum: 2,
    title: `Core: ${coreUnit.id} · ${coreUnit.title}`,
    duration: '5 min',
    reps: 1,
    cueMode: 'full',
    unitId: coreUnit.id,
    unitDay: coreUnit.day || 1,
    blockCategory: 'lesson',
    drillId: coreUnit.drillId || null,
    actionLabel: 'Open Lesson',
    detail: coreUnit.audiatePrompt || coreUnit.bigIdea || 'Audiate the sound first, then glide through each chord step.',
  };

  // Block 3: Apply in Music — linked repertoire or song
  const applySongTitle = coreUnit.songTitle || activeSong?.title || 'Let It Be';
  const applyBlock = {
    id: 'apply',
    stepNum: 3,
    title: coreUnit.repertoireId
      ? `Apply: Repertoire · ${coreUnit.title}`
      : `Apply: Song · ${applySongTitle}`,
    duration: '5 min',
    reps: 1,
    cueMode: 'ghost',
    songTitle: applySongTitle,
    repertoireId: coreUnit.repertoireId || null,
    unitDay: coreUnit.day || 1,
    blockCategory: 'repertoire',
    drillId: null,
    actionLabel: 'Play in Music',
    detail: coreUnit.repertoireId
      ? 'Bring the unit’s sound into a real classical piece with Ghost guides.'
      : `Play 4–8 bars of ${applySongTitle} focusing on phrase shape and smooth resonance.`,
  };

  // Block 4: Cold Retrieval — return to Block 1's spot with Memory (No-Guide) cues
  const retrievalTarget = topSpot ? topSpot.pair.replace('->', ' → ') : `${SKILL_PILLAR_META[weakestPillar].label} spot`;
  const retrievalBlock = {
    id: 'retrieval',
    stepNum: 4,
    title: `Cold Retrieval: ${retrievalTarget}`,
    duration: '1–2 min',
    reps: 1,
    cueMode: 'memory',
    targetPair: topSpot?.pair || null,
    unitDay: warmupBlock.unitDay,
    blockCategory: 'memory_drill',
    drillId: warmupDrillId,
    actionLabel: 'Start Memory Check',
    detail: 'Switch guides to Memory (no visual hints) and play Block 1 cleanly from ear to lock it in overnight.',
  };

  return {
    title: "Today's 15-Min Interleaved Session",
    subtitle: topSpot
      ? `Targeting ${topSpot.pair.replace('->', ' → ')} + Level ${coreUnit.level || minLevel}`
      : `Level ${coreUnit.level || minLevel} · ${SKILL_PILLAR_META[weakestPillar].label} & Musical Flow`,
    weakestPillar,
    blocks: [warmupBlock, coreBlock, applyBlock, retrievalBlock],
  };
}

export function summarizeProfileForAi(profile) {
  const p = spNormalizeProfile(profile);
  const pillarParts = SKILL_PILLARS.map(k => {
    const sc = p.pillars[k].score;
    return `${SKILL_PILLAR_META[k].short}:${sc === null ? 'n/a' : `${sc}%`}`;
  }).join(', ');

  const slowest = Object.entries(p.transitions)
    .sort((a, b) => (b[1].avgDelayMs || 0) - (a[1].avgDelayMs || 0))
    .slice(0, 3)
    .map(([pair, s]) => `${pair.replace('->', '→')}(${s.avgDelayMs}ms${s.pedalBlurs ? ',pedal' : ''})`)
    .join('; ') || 'none yet';

  const keys = Object.values(p.keysPlayed)
    .sort((a, b) => b.takes - a.takes)
    .slice(0, 3)
    .map(k => `${k.label}(${k.takes})`)
    .join(', ') || 'C Major';

  const sampledMap = {};
  for (const k of SKILL_PILLARS) {
    if (p.pillars[k].score !== null) sampledMap[k] = p.pillars[k].score;
  }
  const weakest = Object.keys(sampledMap).length ? spFindWeakestPillar(sampledMap) : 'smooth';
  const gutAcc = p.gutChecks.total > 0
    ? `${Math.round((p.gutChecks.matched / p.gutChecks.total) * 100)}% (${p.gutChecks.matched}/${p.gutChecks.total})`
    : 'n/a';

  return [
    `Profile:${p.profileId} | Placed:L${p.placedLevel || 1}${p.placedUnitId ? `(${p.placedUnitId})` : ''} | Takes:${p.takesAnalyzed}`,
    `Pillars: ${pillarParts} | Weakest:${SKILL_PILLAR_META[weakest].label}`,
    `Slowest Transitions: ${slowest}`,
    `Recent Keys: ${keys} | Ear Calibration: ${gutAcc}`,
  ].join('\n');
}

const SP_MAX_SAVED_DRILLS_PER_PROFILE = 12;

function spFiniteNum(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function spSanitizeText(val, maxLen, fallback) {
  if (typeof val !== 'string') return fallback;
  const clean = val.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen).trim();
  return clean || fallback;
}

function spRound4(val) {
  return Math.round(val * 10000) / 10000;
}

function spBuildDefaultDrillSections(totalBars) {
  const secs = [];
  for (let start = 1; start <= totalBars; start += 4) {
    const end = Math.min(totalBars, start + 3);
    secs.push({
      id: `bars-${start}-${end}`,
      label: start === end ? `Bar ${start}` : `Bars ${start}–${end}`,
      startBar: start,
      endBar: end,
    });
  }
  return secs;
}

function spNormalizeKeyEstimate(rawEstimate, keyLabel) {
  if (rawEstimate && typeof rawEstimate === 'object' && !Array.isArray(rawEstimate)) {
    const rootNum = spFiniteNum(rawEstimate.root);
    const mode = rawEstimate.mode === 'min' ? 'min' : (rawEstimate.mode === 'maj' ? 'maj' : null);
    if (rootNum !== null && mode) {
      const root = spClamp(Math.round(rootNum), 0, 11);
      return {
        root,
        mode,
        label: spSanitizeText(rawEstimate.label, 40, keyLabel || 'C Major'),
      };
    }
  }
  return { root: 0, mode: 'maj', label: keyLabel || 'C Major' };
}

export function sanitizeSavedDrills(rawDrills) {
  if (!Array.isArray(rawDrills)) return [];
  const out = [];
  const counts = { adult: 0, kid: 0 };
  const seen = { adult: new Set(), kid: new Set() };

  for (let idx = 0; idx < rawDrills.length; idx++) {
    const item = rawDrills[idx];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const cleanId = typeof item.id === 'string'
      ? item.id.replace(/[<>]/g, '').trim().slice(0, 80)
      : '';
    if (!cleanId) continue;

    const profileId = item.profileId === 'kid' ? 'kid' : 'adult';
    if (counts[profileId] >= SP_MAX_SAVED_DRILLS_PER_PROFILE) continue;
    if (seen[profileId].has(cleanId)) continue;
    if (!Array.isArray(item.notes)) continue;

    const rawBpm = spFiniteNum(item.bpm);
    const bpm = rawBpm !== null ? spClamp(Math.round(rawBpm), 48, 160) : 84;
    const rawMeter = spFiniteNum(item.beatsPerMeasure);
    const beatsPerMeasure = rawMeter !== null ? spClamp(Math.round(rawMeter), 2, 6) : 4;
    const maxTotalBeats = 8 * beatsPerMeasure;

    const validatedNotes = [];
    for (let i = 0; i < item.notes.length && validatedNotes.length < 256; i++) {
      const entry = item.notes[i];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const midiNum = spFiniteNum(entry.midi);
      const beatNum = spFiniteNum(entry.beat);
      if (midiNum === null || beatNum === null) continue;

      const midi = spClamp(Math.round(midiNum), 21, 108);
      const beat = spRound4(spClamp(beatNum, 0, maxTotalBeats - 0.125));
      const rawDur = spFiniteNum(entry.dur);
      const dur = spRound4(rawDur !== null ? spClamp(rawDur, 0.125, 8) : 1);
      const rawVel = spFiniteNum(entry.vel);
      const vel = rawVel !== null ? spClamp(Math.round(rawVel), 24, 118) : 76;
      const rawHand = typeof entry.hand === 'string' ? entry.hand.trim().toLowerCase() : '';
      const hand = rawHand === 'lh' || rawHand === 'rh' ? rawHand : (midi < 60 ? 'lh' : 'rh');

      validatedNotes.push({
        midi,
        beat,
        dur,
        vel,
        hand,
        bar: spClamp(Math.floor(beat / beatsPerMeasure) + 1, 1, 8),
        _origIdx: i,
      });
    }

    if (validatedNotes.length === 0) continue;

    validatedNotes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi) || (a._origIdx - b._origIdx));
    const maxEndBeat = validatedNotes.reduce((m, n) => Math.max(m, n.beat + n.dur), beatsPerMeasure);
    const totalBars = spClamp(Math.ceil(maxEndBeat / beatsPerMeasure), 1, 8);
    const notes = validatedNotes.map(({ _origIdx, ...n }) => ({
      ...n,
      bar: spClamp(Math.floor(n.beat / beatsPerMeasure) + 1, 1, totalBars),
    }));

    let sections = [];
    if (Array.isArray(item.sections)) {
      for (let i = 0; i < item.sections.length && sections.length < 8; i++) {
        const s = item.sections[i];
        if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
        const sStart = spFiniteNum(s.startBar);
        const sEnd = spFiniteNum(s.endBar);
        if (sStart === null || sEnd === null) continue;
        const startBar = spClamp(Math.round(sStart), 1, totalBars);
        const endBar = spClamp(Math.round(sEnd), startBar, totalBars);
        const fallbackLabel = startBar === endBar ? `Bar ${startBar}` : `Bars ${startBar}–${endBar}`;
        sections.push({
          id: spSanitizeText(s.id, 40, `bars-${startBar}-${endBar}`),
          label: spSanitizeText(s.label, 40, fallbackLabel),
          startBar,
          endBar,
        });
      }
    }
    if (sections.length === 0) {
      sections = spBuildDefaultDrillSections(totalBars);
    }

    const rawPedal = Array.isArray(item.pedalEvents)
      ? item.pedalEvents
      : (Array.isArray(item.pedal) ? item.pedal : []);
    const pedal = [];
    for (let i = 0; i < rawPedal.length && pedal.length < 64; i++) {
      const p = rawPedal[i];
      if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
      const pBeat = spFiniteNum(p.beat);
      const pVal = spFiniteNum(p.value);
      if (pBeat === null || pVal === null) continue;
      pedal.push({
        beat: spRound4(spClamp(pBeat, 0, maxTotalBeats)),
        value: spClamp(Math.round(pVal), 0, 127),
      });
    }
    pedal.sort((a, b) => a.beat - b.beat);

    const rawChords = Array.isArray(item.chordLabels) ? item.chordLabels : [];
    const chordLabels = [];
    for (let i = 0; i < rawChords.length && chordLabels.length < 32; i++) {
      const c = rawChords[i];
      if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
      const cBeat = spFiniteNum(c.beat);
      const cSym = spSanitizeText(c.chord, 24, '');
      if (cBeat === null || !cSym) continue;
      chordLabels.push({
        beat: spRound4(spClamp(cBeat, 0, maxTotalBeats)),
        chord: cSym,
      });
    }
    chordLabels.sort((a, b) => a.beat - b.beat);

    const title = spSanitizeText(item.title, 80, 'Custom 4-Bar Micro-Etude');
    const goal = spSanitizeText(item.goal !== undefined ? item.goal : item.audiateCue, 160, '');
    const audiateCue = spSanitizeText(item.audiateCue !== undefined ? item.audiateCue : item.goal, 160, goal);
    const rawKey = typeof item.key === 'string'
      ? item.key
      : (typeof item.key?.label === 'string' ? item.key.label : '');
    const key = spSanitizeText(rawKey, 40, 'C Major');
    const composer = spSanitizeText(item.composer, 60, 'Gemini 4 Hydrogen Coach');

    out.push({
      id: cleanId,
      isAiDrill: true,
      source: 'ai-drill',
      profileId,
      title,
      composer,
      goal,
      audiateCue,
      key,
      keyEstimate: spNormalizeKeyEstimate(item.keyEstimate, key),
      bpm,
      beatsPerMeasure,
      totalBars,
      sections,
      notes,
      pedal,
      pedalEvents: pedal,
      chordLabels,
    });
    seen[profileId].add(cleanId);
    counts[profileId] += 1;
  }

  return out;
}

const SP_THEORY_STATES = new Set(['new', 'learning', 'review', 'relearning']);
const SP_THEORY_RATINGS = new Set(['again', 'hard', 'good', 'easy']);
const SP_THEORY_MAX_CARDS = 400;
const SP_THEORY_MAX_LESSONS = 64;
const SP_THEORY_MAX_CATEGORIES = 32;

function spSanitizeTheoryId(raw, maxLen = 64) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
  if (!cleaned || SP_FORBIDDEN_KEYS.has(cleaned)) return '';
  return cleaned;
}

export function createEmptyTheoryState() {
  return {
    completedLessons: [],
    lessonScores: {},
    lastLessonId: null,
    ankiCards: {},
    gymStats: {
      roundsCompleted: 0,
      totalAnswered: 0,
      totalCorrect: 0,
      byCategory: {},
    },
    dailyStreak: 0,
    lastStudyDate: null,
  };
}

export function sanitizeTheoryState(raw) {
  const base = createEmptyTheoryState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;

  // completedLessons (unique sanitized non-empty strings, capped at 64)
  if (Array.isArray(raw.completedLessons)) {
    const seen = new Set();
    for (let i = 0; i < raw.completedLessons.length && base.completedLessons.length < SP_THEORY_MAX_LESSONS; i++) {
      const id = spSanitizeTheoryId(raw.completedLessons[i], 40);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      base.completedLessons.push(id);
    }
  }

  // lessonScores
  if (raw.lessonScores && typeof raw.lessonScores === 'object' && !Array.isArray(raw.lessonScores)) {
    let scoreCount = 0;
    for (const [rawKey, entry] of Object.entries(raw.lessonScores)) {
      if (scoreCount >= SP_THEORY_MAX_LESSONS) break;
      const lessonId = spSanitizeTheoryId(rawKey, 40);
      if (!lessonId || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      base.lessonScores[lessonId] = {
        bestPct: spClamp(Math.round(spFinite(entry.bestPct, 0)), 0, 100),
        attempts: Math.max(0, Math.floor(spFinite(entry.attempts, 0))),
        lastCompletedAt: Math.max(0, Math.floor(spFinite(entry.lastCompletedAt, 0))),
      };
      scoreCount++;
    }
  }

  // lastLessonId
  const cleanLastLesson = spSanitizeTheoryId(raw.lastLessonId, 40);
  base.lastLessonId = cleanLastLesson || null;

  // ankiCards (capped at 400)
  if (raw.ankiCards && typeof raw.ankiCards === 'object' && !Array.isArray(raw.ankiCards)) {
    let cardCount = 0;
    for (const [rawKey, card] of Object.entries(raw.ankiCards)) {
      if (cardCount >= SP_THEORY_MAX_CARDS) break;
      if (!card || typeof card !== 'object' || Array.isArray(card)) continue;
      const cardId = spSanitizeTheoryId(typeof card.cardId === 'string' && card.cardId.trim() ? card.cardId : rawKey, 80);
      if (!cardId || Object.prototype.hasOwnProperty.call(base.ankiCards, cardId)) continue;
      const state = SP_THEORY_STATES.has(card.state) ? card.state : 'new';
      const easeRaw = spFinite(card.ease, 2.5);
      const ease = Math.round(spClamp(easeRaw, 1.3, 3.0) * 100) / 100;
      const intervalDays = Math.max(0, Math.min(36500, Math.round(spFinite(card.intervalDays, 0) * 100) / 100));
      const reps = Math.max(0, Math.floor(spFinite(card.reps, 0)));
      const lapses = Math.max(0, Math.floor(spFinite(card.lapses, 0)));
      const rawDue = card.dueAt !== undefined ? card.dueAt : card.dueMs;
      const dueAt = Math.max(0, Math.floor(spFinite(rawDue, 0)));
      const lastRating = SP_THEORY_RATINGS.has(card.lastRating) ? card.lastRating : null;
      const lastReviewedAt = Math.max(0, Math.floor(spFinite(card.lastReviewedAt, 0)));

      base.ankiCards[cardId] = {
        cardId,
        state,
        ease,
        intervalDays,
        reps,
        lapses,
        dueAt,
        lastRating,
        lastReviewedAt,
      };
      cardCount++;
    }
  }

  // gymStats
  if (raw.gymStats && typeof raw.gymStats === 'object' && !Array.isArray(raw.gymStats)) {
    const gs = raw.gymStats;
    const totalAnswered = Math.max(0, Math.floor(spFinite(gs.totalAnswered, 0)));
    const totalCorrect = spClamp(Math.floor(spFinite(gs.totalCorrect, 0)), 0, totalAnswered);
    base.gymStats.roundsCompleted = Math.max(0, Math.floor(spFinite(gs.roundsCompleted, 0)));
    base.gymStats.totalAnswered = totalAnswered;
    base.gymStats.totalCorrect = totalCorrect;

    if (gs.byCategory && typeof gs.byCategory === 'object' && !Array.isArray(gs.byCategory)) {
      let catCount = 0;
      for (const [rawCat, stats] of Object.entries(gs.byCategory)) {
        if (catCount >= SP_THEORY_MAX_CATEGORIES) break;
        const catId = spSanitizeTheoryId(rawCat, 40);
        if (!catId || !stats || typeof stats !== 'object' || Array.isArray(stats)) continue;
        const answered = Math.max(0, Math.floor(spFinite(stats.answered, 0)));
        const correct = spClamp(Math.floor(spFinite(stats.correct, 0)), 0, answered);
        base.gymStats.byCategory[catId] = { answered, correct };
        catCount++;
      }
    }
  }

  // dailyStreak & lastStudyDate
  base.dailyStreak = Math.max(0, Math.min(10000, Math.floor(spFinite(raw.dailyStreak, 0))));
  const rawDate = spSanitizeTheoryId(raw.lastStudyDate, 16);
  base.lastStudyDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;

  return base;
}

export function migrateSavedProfileStore(saved, units = []) {
  const raw = saved && typeof saved === 'object' ? saved : {};
  const safeUnits = Array.isArray(units) ? units : [];
  const maxDay = Math.max(1, safeUnits.length || 24);
  const isV2 = Number(raw.schemaVersion || 0) >= 2;

  const adultProfile = spNormalizeProfile(raw.skillProfiles?.adult, 'adult');
  const kidProfile = spNormalizeProfile(raw.skillProfiles?.kid, 'kid');
  adultProfile.profileId = 'adult';
  kidProfile.profileId = 'kid';

  let completedDays = [];
  let currentDay = Number.isFinite(raw.currentDay) ? Math.max(1, Math.floor(raw.currentDay)) : 1;

  if (!isV2) {
    // Non-destructive v1 -> v2 migration using unit.legacyDay mapping
    const legacyCompleted = Array.isArray(raw.completedDays) ? raw.completedDays : [];
    const byLegacyDay = new Map();
    for (const u of safeUnits) {
      if (typeof u.legacyDay === 'number') byLegacyDay.set(u.legacyDay, u);
    }

    const migratedSet = new Set();
    for (const legacyNum of legacyCompleted) {
      if (!Number.isInteger(legacyNum) || legacyNum < 1) continue;
      const mappedUnit = byLegacyDay.get(legacyNum);
      if (mappedUnit) {
        migratedSet.add(mappedUnit.day);
        if (!adultProfile.unitMastery[mappedUnit.id]) {
          adultProfile.unitMastery[mappedUnit.id] = {
            status: 'done',
            bestScore: null,
            attempts: 1,
            lastSeenMs: Date.now(),
            nextReviewMs: Date.now() + 7 * SP_DAY_MS,
          };
        }
      } else if (legacyNum <= maxDay) {
        migratedSet.add(legacyNum);
      }
    }
    completedDays = [...migratedSet].sort((a, b) => a - b);

    const mappedCurrent = byLegacyDay.get(currentDay);
    if (mappedCurrent) {
      currentDay = mappedCurrent.day;
    } else {
      currentDay = spClamp(currentDay, 1, maxDay);
    }
  } else {
    completedDays = Array.isArray(raw.completedDays)
      ? [...new Set(raw.completedDays.filter(n => Number.isInteger(n) && n >= 1 && n <= maxDay))].sort((a, b) => a - b)
      : [];
    currentDay = spClamp(currentDay, 1, maxDay);
  }

  return {
    schemaVersion: 2,
    completedDays,
    currentDay,
    savedSongs: Array.isArray(raw.savedSongs) ? raw.savedSongs.slice(0, 12) : [],
    plainOnly: !!raw.plainOnly,
    aiProvider: raw.aiProvider === 'openai' ? 'openai' : 'gemini',
    aiKey: typeof raw.aiKey === 'string' ? raw.aiKey : '',
    activeProfile: raw.activeProfile === 'kid' ? 'kid' : 'adult',
    skillProfiles: {
      adult: adultProfile,
      kid: kidProfile,
    },
    savedDrills: sanitizeSavedDrills(raw.savedDrills),
    cueFadingMode: ['full', 'ghost', 'memory'].includes(raw.cueFadingMode) ? raw.cueFadingMode : 'full',
    theory: sanitizeTheoryState(raw.theory),
  };
}
