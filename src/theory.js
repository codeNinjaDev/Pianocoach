// ============================================================================
// KeySense Music Theory Engine & Plain-English Transition Explainer
// ============================================================================

export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLATS  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const FLAT_MAJ_KEYS = new Set([5, 10, 3, 8, 1, 6]); // F, Bb, Eb, Ab, Db, Gb
export const FLAT_MIN_KEYS = new Set([2, 7, 0, 5, 10, 3]); // Dm, Gm, Cm, Fm, Bbm, Ebm

export function useFlats(keyRoot, mode = 'maj') {
  return mode === 'min' ? FLAT_MIN_KEYS.has(keyRoot) : FLAT_MAJ_KEYS.has(keyRoot);
}

export function pcName(pc, flat = false) {
  return (flat ? FLATS : SHARPS)[((pc % 12) + 12) % 12];
}

export function midiName(midi, flat = false) {
  return pcName(midi % 12, flat) + (Math.floor(midi / 12) - 1);
}

export const CHORD_TEMPLATES = [
  { q: '',       label: 'Major',         iv: [0, 4, 7],        formula: '1 · 3 · 5',           prio: 10 },
  { q: 'm',      label: 'Minor',         iv: [0, 3, 7],        formula: '1 · b3 · 5',          prio: 10 },
  { q: 'maj7',   label: 'Major 7',       iv: [0, 4, 7, 11],    formula: '1 · 3 · 5 · 7',       prio: 11 },
  { q: '7',      label: 'Dominant 7',    iv: [0, 4, 7, 10],    formula: '1 · 3 · 5 · b7',      prio: 11 },
  { q: 'm7',     label: 'Minor 7',       iv: [0, 3, 7, 10],    formula: '1 · b3 · 5 · b7',     prio: 11 },
  { q: 'sus2',   label: 'Sus2',          iv: [0, 2, 7],        formula: '1 · 2 · 5',           prio: 8 },
  { q: 'sus4',   label: 'Sus4',          iv: [0, 5, 7],        formula: '1 · 4 · 5',           prio: 8 },
  { q: 'dim',    label: 'Diminished',    iv: [0, 3, 6],        formula: '1 · b3 · b5',         prio: 9 },
  { q: 'aug',    label: 'Augmented',     iv: [0, 4, 8],        formula: '1 · 3 · #5',          prio: 8 },
  { q: 'm7b5',   label: 'Half-Dim 7',    iv: [0, 3, 6, 10],    formula: '1 · b3 · b5 · b7',    prio: 10 },
  { q: 'dim7',   label: 'Dim 7',         iv: [0, 3, 6, 9],     formula: '1 · b3 · b5 · bb7',   prio: 9 },
  { q: '6',      label: 'Major 6',       iv: [0, 4, 7, 9],     formula: '1 · 3 · 5 · 6',       prio: 9 },
  { q: 'm6',     label: 'Minor 6',       iv: [0, 3, 7, 9],     formula: '1 · b3 · 5 · 6',      prio: 9 },
  { q: 'add9',   label: 'Add9',          iv: [0, 2, 4, 7],     formula: '1 · 3 · 5 · 9',       prio: 10 },
  { q: 'madd9',  label: 'Minor Add9',    iv: [0, 2, 3, 7],     formula: '1 · b3 · 5 · 9',      prio: 9 },
  { q: 'mMaj7',  label: 'Min-Maj 7',     iv: [0, 3, 7, 11],    formula: '1 · b3 · 5 · 7',      prio: 9 },
  { q: '7sus4',  label: '7sus4',         iv: [0, 5, 7, 10],    formula: '1 · 4 · 5 · b7',      prio: 9 },
  { q: '9sus4',  label: '9sus4',         iv: [0, 2, 5, 10],    formula: '1 · 2 · 4 · b7',      prio: 10 },
  { q: '9sus4',  label: '9sus4 (full)',  iv: [0, 2, 5, 7, 10], formula: '1 · 2 · 4 · 5 · b7',  prio: 11 },
  { q: 'maj9',   label: 'Major 9',       iv: [0, 2, 4, 7, 11], formula: '1 · 3 · 5 · 7 · 9',   prio: 12 },
  { q: '9',      label: 'Dominant 9',    iv: [0, 2, 4, 7, 10], formula: '1 · 3 · 5 · b7 · 9',  prio: 12 },
  { q: 'm9',     label: 'Minor 9',       iv: [0, 2, 3, 7, 10], formula: '1 · b3 · 5 · b7 · 9', prio: 12 },
  // Piano shell voicings (3-note voicings omitting the 5th)
  { q: 'maj7',   label: 'Major 7 (shell)', iv: [0, 4, 11],     formula: '1 · 3 · 7 (shell)',   prio: 7, shell: true },
  { q: '7',      label: 'Dom 7 (shell)',   iv: [0, 4, 10],     formula: '1 · 3 · b7 (shell)',  prio: 7, shell: true },
  { q: 'm7',     label: 'Min 7 (shell)',   iv: [0, 3, 10],     formula: '1 · b3 · b7 (shell)', prio: 7, shell: true },
  { q: 'maj9',   label: 'Maj9 (no 5)',     iv: [0, 2, 4, 11],  formula: '1 · 3 · 7 · 9',       prio: 8 },
  { q: '9',      label: 'Dom9 (no 5)',     iv: [0, 2, 4, 10],  formula: '1 · 3 · b7 · 9',      prio: 8 },
  { q: 'm9',     label: 'Min9 (no 5)',     iv: [0, 2, 3, 10],  formula: '1 · b3 · b7 · 9',     prio: 8 },
  { q: '5',      label: 'Power (5th)',     iv: [0, 7],         formula: '1 · 5',               prio: 5 },
];

export function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function detectChord(midiNotes, flat = false) {
  if (!midiNotes || !midiNotes.length) return null;
  const sorted = [...midiNotes].sort((a, b) => a - b);
  const bassPc = sorted[0] % 12;
  const pcs = [...new Set(sorted.map(n => n % 12))].sort((a, b) => a - b);

  if (pcs.length === 1) {
    return {
      root: bassPc, bass: bassPc, q: 'note', isSingle: true,
      symbol: pcName(bassPc, flat), baseSymbol: pcName(bassPc, flat),
      label: 'Single Note', formula: 'Root', pcs
    };
  }

  let best = null;
  for (const r of pcs) {
    const rel = pcs.map(p => (p - r + 12) % 12).sort((a, b) => a - b);
    for (const t of CHORD_TEMPLATES) {
      if (arraysEqual(rel, t.iv)) {
        const isRootPos = r === bassPc;
        const score = t.prio + (isRootPos ? 6 : 0) - (t.shell ? 1 : 0);
        if (!best || score > best.score) {
          best = { root: r, bass: bassPc, q: t.q, iv: t.iv, label: t.label, formula: t.formula, pcs, score };
        }
      }
    }
  }

  if (best) {
    const rootStr = pcName(best.root, flat);
    const slash = best.root !== best.bass ? `/${pcName(best.bass, flat)}` : '';
    best.baseSymbol = rootStr + best.q;
    best.symbol = best.baseSymbol + slash;
    return best;
  }

  const names = pcs.map(p => pcName(p, flat));
  return {
    root: bassPc, bass: bassPc, q: 'custom', unknown: true,
    symbol: names.join(' + '), baseSymbol: names.join('+'),
    label: 'Custom Voicing', formula: `${pcs.length} tones`, pcs
  };
}

export function parseChordSymbol(str) {
  if (!str || typeof str !== 'string') return null;
  const cleaned = str.trim().replace(/[()[\],|]/g, '');
  const m = cleaned.match(/^([A-G])([#b]?)(maj9|maj7|maj|min9|min7|min6|min|mMaj7|madd9|add9|m7b5|dim7|dim|aug|9sus4|7sus4|sus4|sus2|m9|m7|m6|m|M7|Δ7|Δ|°7|°|ø7|ø|9|7|6|5|\+|-7|-)?(?:\/([A-G][#b]?))?$/);
  if (!m) return null;

  const baseMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = m[1];
  const acc = m[2] || '';
  let root = baseMap[letter];
  if (acc === '#') root = (root + 1) % 12;
  if (acc === 'b') root = (root + 11) % 12;

  let q = m[3] || '';
  if (q === 'min' || q === '-') q = 'm';
  else if (q === 'min7' || q === '-7') q = 'm7';
  else if (q === 'min9') q = 'm9';
  else if (q === 'min6') q = 'm6';
  else if (q === 'maj') q = '';
  else if (q === 'M7' || q === 'Δ7' || q === 'Δ') q = 'maj7';
  else if (q === '°') q = 'dim';
  else if (q === '°7') q = 'dim7';
  else if (q === 'ø' || q === 'ø7') q = 'm7b5';
  else if (q === '+') q = 'aug';

  let bass = root;
  if (m[4]) {
    const bm = m[4].match(/^([A-G])([#b]?)$/);
    if (bm) {
      bass = baseMap[bm[1]];
      if (bm[2] === '#') bass = (bass + 1) % 12;
      if (bm[2] === 'b') bass = (bass + 11) % 12;
    }
  }

  const tpl = CHORD_TEMPLATES.find(t => t.q === q && !t.shell) || CHORD_TEMPLATES[0];
  const flat = acc === 'b';
  const slashFlat = m[4] ? m[4].includes('b') : flat;
  const baseSymbol = pcName(root, flat) + tpl.q;
  const slash = bass !== root ? `/${pcName(bass, slashFlat)}` : '';
  return {
    root,
    bass,
    q: tpl.q,
    iv: tpl.iv,
    pcs: tpl.iv.map(step => (root + step) % 12),
    label: tpl.label,
    formula: tpl.formula,
    baseSymbol,
    symbol: baseSymbol + slash,
  };
}

export const MAJ_DIATONIC = [
  { deg: 0,  qual: ['', 'maj7', '6', 'add9', 'maj9', 'sus2', 'sus4'], roman: 'I' },
  { deg: 2,  qual: ['m', 'm7', 'm9', 'madd9', 'm6'], roman: 'ii' },
  { deg: 4,  qual: ['m', 'm7'], roman: 'iii' },
  { deg: 5,  qual: ['', 'maj7', '6', 'add9', 'maj9', 'sus2'], roman: 'IV' },
  { deg: 7,  qual: ['', '7', '9', 'sus4', '7sus4', '9sus4', 'add9'], roman: 'V' },
  { deg: 9,  qual: ['m', 'm7', 'm9', 'madd9'], roman: 'vi' },
  { deg: 11, qual: ['dim', 'm7b5'], roman: 'vii°' },
];

export const MIN_DIATONIC = [
  { deg: 0,  qual: ['m', 'm7', 'm9', 'madd9', 'm6'], roman: 'i' },
  { deg: 2,  qual: ['dim', 'm7b5'], roman: 'ii°' },
  { deg: 3,  qual: ['', 'maj7', '6', 'add9'], roman: 'bIII' },
  { deg: 5,  qual: ['m', 'm7', 'm9', 'm6'], roman: 'iv' },
  { deg: 7,  qual: ['m', 'm7', '', '7', '9'], roman: 'V' },
  { deg: 8,  qual: ['', 'maj7', '6', 'add9'], roman: 'bVI' },
  { deg: 10, qual: ['', '7', 'add9', '6'], roman: 'bVII' },
];

export function estimateKey(chords, manualKey = 'auto') {
  if (manualKey && manualKey !== 'auto') {
    const [r, mode] = manualKey.split(':');
    return { root: parseInt(r, 10), mode };
  }
  const list = (chords || []).filter(c => c && !c.isSingle && !c.unknown);
  if (!list.length) return { root: 0, mode: 'maj' };

  if (list.length === 1) {
    const c = list[0];
    if (c.q === '7' || c.q === '9' || c.q === '7sus4' || c.q === '9sus4') {
      return { root: (c.root + 5) % 12, mode: 'maj' };
    }
    if (c.q.startsWith('m') && !c.q.startsWith('maj')) {
      return { root: c.root, mode: 'min' };
    }
    return { root: c.root, mode: 'maj' };
  }

  let best = { root: 0, mode: 'maj', score: -1 };
  for (let k = 0; k < 12; k++) {
    for (const mode of ['maj', 'min']) {
      const table = mode === 'maj' ? MAJ_DIATONIC : MIN_DIATONIC;
      let score = 0;
      list.forEach((ch, idx) => {
        const deg = (ch.root - k + 12) % 12;
        const hit = table.find(d => d.deg === deg && d.qual.includes(ch.q));
        if (hit) {
          score += 2;
          if (deg === 0 && (idx === 0 || idx === list.length - 1)) score += 2.2;
          if (deg === 7 && idx > 0) score += 0.3;
        }
      });
      // Slight preference for major key on exact tie unless first chord is minor tonic
      if (mode === 'maj') score += 0.05;
      if (score > best.score) best = { root: k, mode, score };
    }
  }
  return { root: best.root, mode: best.mode };
}

export function getRomanNumeral(chord, key) {
  if (!chord || chord.isSingle || chord.unknown) return '';
  const deg = (chord.root - key.root + 12) % 12;
  const isMinor = chord.q.startsWith('m') && !chord.q.startsWith('maj');
  const isDim = chord.q === 'dim' || chord.q === 'dim7' || chord.q === 'm7b5';
  const isDom = chord.q === '7' || chord.q === '9' || chord.q === '7sus4' || chord.q === '9sus4';
  const majMap = { 0:'I', 1:'bII', 2:'II', 3:'bIII', 4:'III', 5:'IV', 6:'#IV', 7:'V', 8:'bVI', 9:'VI', 10:'bVII', 11:'VII' };
  let base = majMap[deg];
  if (isMinor || isDim) base = base.toLowerCase();
  if (chord.q === 'm7b5') return base + 'ø7';
  if (chord.q === 'dim' || chord.q === 'dim7') return base + '°';
  if (chord.q === 'maj7') return base + 'maj7';
  if (chord.q === 'm7') return base + '7';
  if (isDom) return base + '7';
  return base;
}

// Plain-English Chord Job Classifier ("Home", "Journey", "Tension", "Color", "Magnet")
export function getChordJob(chord, key) {
  if (!chord || chord.isSingle || chord.unknown) {
    return { job: 'Explore', badge: 'Explore', color: 'muted', plain: 'Play a 3-note chord to hear its role.' };
  }
  const deg = (chord.root - key.root + 12) % 12;
  const isMin = chord.q.startsWith('m') && !chord.q.startsWith('maj');
  const isDom = chord.q === '7' || chord.q === '9' || chord.q === '7sus4' || chord.q === '9sus4';
  const flat = useFlats(key.root, key.mode);
  const homeName = pcName(key.root, flat);

  if (key.mode === 'maj') {
    if (deg === 0 && !isMin && !isDom && chord.q !== 'aug') return { job: 'Home', badge: 'Home (1)', color: 'success', plain: `Home base in ${homeName} — settled, open, and grounded.` };
    if (deg === 9 && isMin) return { job: 'Emotional Home', badge: 'Emotional (6)', color: 'primary', plain: `Relative minor — shares 2 notes with ${homeName}, turning Home reflective.` };
    if (deg === 4 && isMin) return { job: 'Soft Home', badge: 'Soft (3)', color: 'primary', plain: `Gentle bridge chord — shares 2 notes with both Home and Emotional 6.` };
    if (deg === 5 && !isMin) return { job: 'Journey', badge: 'Journey (4)', color: 'accent', plain: `Steps away from Home — lifts the energy and opens up the story.` };
    if (deg === 5 && isMin) return { job: 'Borrowed Color', badge: 'Borrowed (iv)', color: 'warning', plain: `Stolen minor chord! Lowers one note by a half-step for instant nostalgia.` };
    if (deg === 2 && isMin) return { job: 'Journey', badge: 'Journey (2)', color: 'accent', plain: `Smooth stepping stone that naturally leans into Tension (5).` };
    if (deg === 7 && !isMin) return { job: 'Tension', badge: 'Tension (5)', color: 'warning', plain: `Creates magnetic pull that wants to resolve straight back to ${homeName}.` };
    if (deg === 11 && (chord.q === 'dim' || chord.q === 'm7b5')) return { job: 'Tension', badge: 'Tension (7°)', color: 'warning', plain: `Sharp leading-tone tension just 1 key below Home.` };
    if (isDom || (!isMin && [2, 4, 9].includes(deg))) {
      const targetRoot = (chord.root + 5) % 12;
      const targetName = pcName(targetRoot, flat);
      return { job: 'Mini-Home Magnet', badge: 'Magnet', color: 'warning', plain: `Borrowed magnet! Adds an outside note 1 key below ${targetName} to pull you straight into it.` };
    }
    return { job: 'Outside Color', badge: 'Borrowed Color', color: 'warning', plain: `Steals outside-the-key color for a surprise cinematic twist.` };
  } else {
    if (deg === 0 && isMin) return { job: 'Home', badge: 'Minor Home (i)', color: 'success', plain: `Moody home base in ${homeName} minor.` };
    if (deg === 8 && !isMin) return { job: 'Emotional Lift', badge: 'Warm Lift (bVI)', color: 'primary', plain: `Lush major chord underneath minor Home — warm and cinematic.` };
    if (deg === 10 && !isMin) return { job: 'Driving Lift', badge: 'Drive (bVII)', color: 'accent', plain: `Open step below Home — drives forward into a heroic climb.` };
    if (deg === 5 && isMin) return { job: 'Journey', badge: 'Journey (iv)', color: 'accent', plain: `Deepens the minor story before turning back toward Tension.` };
    if (deg === 3 && !isMin) return { job: 'Bright Release', badge: 'Relative Maj (bIII)', color: 'success', plain: `Relative major — opens a window of sunlight inside a minor key.` };
    if (deg === 7) return { job: 'Tension', badge: 'Tension (V)', color: 'warning', plain: `Builds strong magnetic pull back down to ${homeName}m.` };
    return { job: 'Outside Color', badge: 'Color', color: 'warning', plain: `Adds unexpected chromatic color to the minor landscape.` };
  }
}

// ============================================================================
// Voice-Leading & Half-Step Magnet Analyzer
// ============================================================================
export function getChordIntervals(q, voicing = 'default') {
  if (voicing === 'shell') {
    if (q === 'maj7' || q === 'maj9') return [0, 4, 11];
    if (q === '7' || q === '9') return [0, 4, 10];
    if (q === 'm7' || q === 'm9' || q === 'm7b5') return [0, 3, 10];
  }
  const tpl = CHORD_TEMPLATES.find(t => t.q === q && !t.shell) || CHORD_TEMPLATES[0];
  return tpl.iv;
}

export function buildVoicing(root, q, voicingMode = 0, minMidi = 48, maxMidi = 76) {
  const iv = getChordIntervals(q, voicingMode);
  const baseOctave = root >= 8 ? 48 : 60;
  let notes = iv.map(step => baseOctave + root + step);
  if (typeof voicingMode === 'number' && voicingMode > 0) {
    for (let i = 0; i < voicingMode && i < notes.length; i++) notes[i] += 12;
    notes.sort((a, b) => a - b);
  }
  while (Math.max(...notes) > maxMidi) notes = notes.map(n => n - 12);
  while (Math.min(...notes) < minMidi) notes = notes.map(n => n + 12);
  return notes.filter(n => n >= minMidi && n <= maxMidi);
}

export function bestVoiceLeading(targetRoot, targetQ, currentNotes, flat = false, minMidi = 48, maxMidi = 76) {
  const iv = getChordIntervals(targetQ);
  const candidates = [];

  for (const oct of [48, 60]) {
    for (let inv = 0; inv < iv.length; inv++) {
      let notes = iv.map(step => oct + targetRoot + step);
      for (let i = 0; i < inv; i++) notes[i] += 12;
      notes.sort((a, b) => a - b);
      if (notes[0] >= minMidi && notes[notes.length - 1] <= maxMidi) {
        candidates.push(notes);
      }
    }
  }
  if (!candidates.length) candidates.push(buildVoicing(targetRoot, targetQ, 0, minMidi, maxMidi));

  const ref = currentNotes && currentNotes.length ? currentNotes : [60, 64, 67];
  let best = candidates[0];
  let bestCost = Infinity;

  for (const cand of candidates) {
    let cost = 0;
    for (const n of cand) {
      let minDist = Infinity;
      for (const r of ref) minDist = Math.min(minDist, Math.abs(n - r));
      cost += minDist;
    }
    const avg = cand.reduce((s, x) => s + x, 0) / cand.length;
    cost += Math.abs(avg - 62) * 0.14;
    if (cost < bestCost) {
      bestCost = cost;
      best = cand;
    }
  }

  const refSet = new Set(currentNotes || []);
  const common = best.filter(n => refSet.has(n));
  const moved = best.filter(n => !refSet.has(n));

  // Find actual half-step magnets (1 semitone move from a held note to a target note)
  const magnets = [];
  if (currentNotes && currentNotes.length) {
    for (const targetNote of moved) {
      for (const prevNote of currentNotes) {
        if (Math.abs(targetNote - prevNote) === 1 && !common.includes(prevNote)) {
          const arrow = targetNote > prevNote ? '↑' : '↓';
          magnets.push({
            from: prevNote,
            to: targetNote,
            text: `${pcName(prevNote % 12, flat)} ${arrow} ${pcName(targetNote % 12, flat)}`
          });
          break;
        }
      }
    }
  }

  let hint = '';
  if (currentNotes && currentNotes.length) {
    const parts = [];
    if (common.length) parts.push(`Keep ${common.map(n => pcName(n % 12, flat)).join(', ')}`);
    if (magnets.length) parts.push(`Magnet: ${magnets.slice(0, 2).map(m => m.text).join(', ')}`);
    else if (moved.length) parts.push(`Move to ${moved.map(n => pcName(n % 12, flat)).join(', ')}`);
    hint = parts.join(' · ');
  } else {
    hint = best.map(n => pcName(n % 12, flat)).join(' · ');
  }

  return { notes: best, common, moved, magnets, cost: Math.round(bestCost * 10) / 10, hint };
}

export function explainTransition(fromChord, toChord, key, plainOnly = false) {
  const flat = useFlats(key.root, key.mode);
  const toJob = getChordJob(toChord, key);
  const toRoman = getRomanNumeral(toChord, key);

  if (!fromChord) {
    return {
      headline: `${toChord.symbol} — ${toJob.badge}`,
      plain: toJob.plain,
      theory: `${toRoman} in ${pcName(key.root, flat)} ${key.mode === 'min' ? 'Minor' : 'Major'}`,
      sharedNames: [],
      magnets: [],
      tricky: toJob.badge.includes('Borrowed') || toJob.badge.includes('Magnet')
    };
  }

  const fromNotes = buildVoicing(fromChord.root, fromChord.q, 0);
  const vl = bestVoiceLeading(toChord.root, toChord.q, fromNotes, flat);
  const sharedNames = [...new Set(vl.common.map(n => pcName(n % 12, flat)))];
  const fromDeg = (fromChord.root - key.root + 12) % 12;
  const toDeg = (toChord.root - key.root + 12) % 12;
  const rootStep = (toChord.root - fromChord.root + 12) % 12;
  const fromIsDom = fromChord.q === '7' || fromChord.q === '9' || fromChord.q === '7sus4' || fromChord.q === '9sus4';

  let plain = toJob.plain;
  let tricky = false;

  // Specific iconic plain-English explanations
  if (rootStep === 5 && (fromIsDom || (fromDeg === 7 && toDeg === 0))) {
    const mag = vl.magnets.length ? ` (${vl.magnets.map(m => m.text).join(', ')})` : '';
    plain = `Classic release of tension! ${fromChord.symbol} pulls straight down into ${toChord.symbol} using half-step magnets${mag}.`;
  } else if (fromDeg === 7 && toDeg === 9 && key.mode === 'maj') {
    plain = `Emotional plot twist! Your ear expected Home, but it lands on minor ${toChord.symbol} instead — keeping you hooked.`;
  } else if (fromDeg === 5 && toDeg === 5 && fromChord.q === '' && toChord.q.startsWith('m')) {
    plain = `The bittersweet move! Lowering just 1 note by a half-step (${vl.magnets[0]?.text || '3rd ↓ b3'}) turns sunshine into nostalgia.`;
    tricky = true;
  } else if (toJob.job === 'Mini-Home Magnet') {
    plain = `Steals a black key to build a mini-magnet pointing into the next chord — adds instant spice!`;
    tricky = true;
  } else if (sharedNames.length >= 2) {
    plain = `Super smooth glue: shares ${sharedNames.join(' & ')} with ${fromChord.symbol}, so barely any fingers move!`;
  } else if (vl.magnets.length) {
    plain = `Smooth half-step pull (${vl.magnets.map(m => m.text).join(', ')}) glides right into ${toJob.job.toLowerCase()}.`;
  }

  if (toChord.q === 'm7b5' || toChord.q === 'dim7' || toChord.q === 'dim' || vl.cost > 7) {
    tricky = true;
  }

  const theoryLabel = `${getRomanNumeral(fromChord, key)} → ${toRoman} in ${pcName(key.root, flat)}${key.mode === 'min' ? 'm' : ''}`;
  return {
    headline: plainOnly ? `${toChord.symbol} — ${toJob.job}` : `${toChord.symbol} (${toRoman}) · ${toJob.job}`,
    plain,
    theory: theoryLabel,
    sharedNames,
    magnets: vl.magnets,
    voicing: vl,
    tricky
  };
}

// ============================================================================
// "What Goes Next & Why" Progression Compass
// ============================================================================
export function getNextChordSuggestions(chord, key, currentNotes, plainOnly = false) {
  const flat = useFlats(key.root, key.mode);
  const make = (degOffset, q, roman, vibe, plainWhy, theoryWhy) => {
    const root = (key.root + degOffset + 12) % 12;
    const symbol = pcName(root, flat) + q;
    const vl = bestVoiceLeading(root, q, currentNotes, flat);
    return {
      root, q, symbol, roman, vibe,
      why: plainOnly ? plainWhy : `${plainWhy} (${theoryWhy})`,
      plainWhy, theoryWhy, vl
    };
  };

  if (!chord || chord.isSingle || chord.unknown) {
    return [
      make(0, 'maj7', 'Imaj7', 'Home',      'Warm, settled starting point — feels like home.', 'Tonic Imaj7'),
      make(9, 'm7',   'vi7',   'Emotional', 'Soft, soulful minor — shares 3 notes with Home.', 'Relative minor vi7'),
      make(5, 'maj7', 'IVmaj7','Journey',   'Lifts gently away from home — open & hopeful.', 'Subdominant IVmaj7'),
      make(7, '7',    'V7',    'Tension',   'Half-step magnets pull strongly back to Home.', 'Dominant V7'),
    ];
  }

  const deg = (chord.root - key.root + 12) % 12;
  const isDom = chord.q === '7' || chord.q === '9' || chord.q === '7sus4';
  const isMin = chord.q.startsWith('m') && !chord.q.startsWith('maj');

  if (isDom && deg !== 7) {
    const resDeg = (deg + 5) % 12;
    const resIsMinor = key.mode === 'maj' && [2, 4, 9].includes(resDeg);
    const resQ = resIsMinor ? 'm7' : (resDeg === 0 ? 'maj7' : '');
    const resName = pcName((key.root + resDeg) % 12, flat) + resQ;
    const resRoman = getRomanNumeral({ root: (key.root + resDeg) % 12, q: resQ }, key);
    return [
      make(resDeg, resQ, resRoman, 'Resolve', `Releases your magnet straight into ${resName}!`, 'Resolves down a 5th'),
      make((deg + 11) % 12, 'maj7', 'Slide', 'Smooth', 'Drops every finger down 1 key for a silky jazz twist.', 'Chromatic slide'),
      make(0, key.mode === 'min' ? 'm7' : 'maj7', key.mode === 'min' ? 'i7' : 'Imaj7', 'Home', 'Jumps straight back to Home for dramatic contrast.', 'Direct tonic return'),
      make(7, '7', 'V7', 'Tension', 'Chains into the main Tension chord for extra momentum.', 'Dominant chain'),
    ];
  }

  if (key.mode === 'maj') {
    switch (deg) {
      case 0:
        return [
          make(5, 'maj7', 'IVmaj7', 'Journey',   'Keeps your Home note on top while opening the mood.', 'I → IV lift'),
          make(9, 'm7',   'vi7',    'Emotional', 'Only 1 finger moves — instantly adds warmth & depth.', 'Relative minor vi7'),
          make(5, 'm',    'iv',     'Nostalgic', 'Steals 1 black key for an aching, movie-score feel.', 'Borrowed minor iv'),
          make(9, '7',    'V7/ii',  'Spicy',     'Sneaks in a magnet that pulls brightly toward Dm7.', 'Secondary dominant'),
        ];
      case 2:
        return [
          make(7, '7',    'V7',     'Tension',   'One note melts down a half-step to build pull home.', 'Classic ii–V'),
          make(5, 'maj7', 'IVmaj7', 'Smooth',    'Shares 2 notes — floats softly instead of rushing.', 'ii → IV cushion'),
          make(1, '7',    'bII7',   'Jazz',      'Slides down 1 key at a time straight into Home!', 'Tritone sub bII7'),
          make(2, '7',    'V7/V',   'Bright',    'Turns minor into bright major, pushing into V.', 'Secondary V/V'),
        ];
      case 4:
        return [
          make(9, 'm7',   'vi7',    'Smooth',    'Natural effortless fall into Emotional 6.', 'iii → vi drop'),
          make(5, 'maj7', 'IVmaj7', 'Lift',      'Steps up 1 key to open up like a big chorus.', 'Stepwise iii → IV'),
          make(2, 'm7',   'ii7',    'Flow',      'Steps gently down to launch a smooth turnaround.', 'Descending iii → ii'),
          make(4, '7',    'V7/vi',  'Spicy',     'Adds a sharp magnet pulling strongly into Am.', 'Secondary V/vi'),
        ];
      case 5:
        if (isMin) {
          return [
            make(0, 'maj7', 'Imaj7',  'Resolve',   'That lowered black key melts 1 half-step down to Home!', 'Minor plagal iv → I'),
            make(7, '7',    'V7',     'Tension',   'Turns nostalgia into strong pull back home.', 'iv → V7'),
            make(10,'7',    'bVII7',  'Soulful',   'Lush gospel/jazz backdoor slide home.', 'Backdoor bVII7'),
            make(8, 'maj7', 'bVImaj7','Cinematic', 'Deepens the borrowed minor mood even further.', 'Borrowed bVI'),
          ];
        }
        return [
          make(7, '7',    'V7',     'Tension',   'Steps up to Tension — builds clear drive back Home.', 'IV → V7 build'),
          make(0, '',     'I',      'Gentle',    'Soft, hymn-like return Home without harsh tension.', 'Plagal IV → I'),
          make(5, 'm',    'iv',     'Nostalgic', 'Drops 1 note by a half-step — classic Beatles magic.', 'Major IV → minor iv'),
          make(6, 'dim7', '#iv°7',  'Spicy',     'Climbs 1 black key up straight toward V.', 'Passing #iv°7'),
        ];
      case 7:
        return [
          make(0, 'maj7', 'Imaj7',  'Home',      'Both half-step magnets snap home — pure satisfaction.', 'Authentic V7 → I'),
          make(9, 'm7',   'vi7',    'Twist',     'Surprises the ear by landing on emotional minor instead.', 'Deceptive V → vi'),
          make(5, 'maj7', 'IVmaj7', 'Float',     'Steps back to Journey instead of ending the sentence.', 'Retrogression V → IV'),
          make(8, 'maj7', 'bVImaj7','Epic',      'Dramatic film-score twist borrowing from minor.', 'Epic deceptive bVI'),
        ];
      case 9:
        return [
          make(5, 'maj7', 'IVmaj7', 'Smooth',    'Shares 2 notes — backbone of hundreds of hit songs.', 'Pop vi → IV'),
          make(2, 'm7',   'ii7',    'Flow',      'Natural downward gravity starting a ii–V–I.', 'Circle vi → ii'),
          make(7, '',     'V',      'Lift',      'Steps up into bright Tension for a chorus push.', 'Anthemic vi → V'),
          make(10,'',     'bVII',   'Color',     'Steals a warm rock/folk chord for wide-open feel.', 'Mixolydian bVII'),
        ];
      default:
        return [
          make(0, 'maj7', 'Imaj7',  'Home',      'Brings everything cleanly back to Home.', 'Return to I'),
          make(7, '7',    'V7',     'Tension',   'Resets musical gravity with a clear magnet.', 'Funnel to V7'),
          make(5, 'maj7', 'IVmaj7', 'Journey',   'Open, friendly chord that resets the ear.', 'Subdominant IV'),
          make(2, 'm7',   'ii7',    'Jazz',      'Launches a smooth ii–V–I turnaround.', 'Pre-dominant ii7'),
        ];
    }
  } else {
    switch (deg) {
      case 0:
        return [
          make(8, 'maj7', 'bVImaj7','Emotional', 'Shares 2 notes — blooms into lush cinema.', 'i → bVI'),
          make(5, 'm7',   'iv7',    'Journey',   'Deep minor warmth — classic ballad movement.', 'i → iv'),
          make(10,'',     'bVII',   'Drive',     'Steps down 1 key for wide, driving energy.', 'i → bVII'),
          make(7, '7',    'V7',     'Tension',   'Raises a black key 1 step below Home for sharp pull.', 'Harmonic minor V7'),
        ];
      case 8:
        return [
          make(10,'',     'bVII',   'Climb',     'Iconic heroic stair-step climbing back to minor Home.', 'bVI → bVII → i'),
          make(7, '7',    'V7',     'Drama',     'Half-step drop into fiery Tension (Andalusian feel).', 'bVI → V7'),
          make(3, 'maj7', 'bIIImaj7','Bright',   'Opens a sunny window into the relative major.', 'bVI → bIII'),
          make(2, 'm7b5', 'iiø7',   'Jazz',      'Sets up a silky minor jazz turnaround.', 'Minor iiø7–V7–i'),
        ];
      case 10:
        return [
          make(0, 'm7',   'i7',     'Home',      'Steps up 1 whole step into heroic minor Home.', 'Modal bVII → i'),
          make(3, 'maj7', 'bIIImaj7','Sunrise',  'Resolves brightly into the relative major key!', 'V–I into bIII'),
          make(8, 'maj7', 'bVImaj7','Moody',     'Walks down smoothly for a brooding descending bass.', 'Andalusian walkdown'),
          make(5, 'm7',   'iv7',    'Smooth',    'Natural gravity into warm minor Journey.', 'bVII → iv'),
        ];
      case 5:
        return [
          make(7, '7',    'V7',     'Tension',   'Pushes strongly back toward minor Home.', 'iv → V7'),
          make(0, 'm7',   'i7',     'Gentle',    'Quiet, reflective step straight back Home.', 'Minor plagal iv → i'),
          make(10,'7',    'bVII7',  'Lift',      'Lifts out of minor toward sunny relative major.', 'iv → bVII7'),
          make(8, 'maj7', 'bVImaj7','Warm',      'Shares 2 notes — widens the emotional space.', 'iv → bVI'),
        ];
      case 7:
        return [
          make(0, 'm7',   'i7',     'Home',      'Pulls cleanly back to minor Home.', 'V7 → i'),
          make(8, 'maj7', 'bVImaj7','Twist',     'Deceptive minor move — holds onto dramatic longing.', 'Deceptive V → bVI'),
          make(0, 'maj7', 'I',      'Sunlight',  'Surprise major ending — like clouds parting!', 'Picardy third I'),
          make(5, 'm7',   'iv7',    'Extend',    'Steps back to Journey to keep the phrase going.', 'V → iv'),
        ];
      default:
        return [
          make(0, 'm7',   'i7',     'Home',      'Returns cleanly to minor Home.', 'Return to i'),
          make(7, '7',    'V7',     'Tension',   'Builds magnetic pull back to Home.', 'Dominant V7'),
          make(8, 'maj7', 'bVImaj7','Warm',      'Rich, cinematic minor-key anchor.', 'bVI'),
          make(10,'',     'bVII',   'Drive',     'Open, driving modal step.', 'bVII'),
        ];
    }
  }
}
