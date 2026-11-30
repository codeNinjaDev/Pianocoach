// ============================================================================
// KeySense Chord Sheet Parser, 4-Stage Song Lesson Builder & Song Library
// ============================================================================

import {
  parseChordSymbol,
  estimateKey,
  useFlats,
  pcName,
  getRomanNumeral,
  getChordJob,
  buildVoicing,
  bestVoiceLeading,
  explainTransition,
} from './theory.js';

// Strict chord token validator so lyric words like "A" or "Am" aren't misread as chords
function isChordToken(tok) {
  if (!tok) return false;
  const cleaned = tok.replace(/[|[\](),.:;]/g, '');
  if (!cleaned) return false;
  // Reject lowercase-only words
  if (!/^[A-G]/.test(cleaned)) return false;
  return parseChordSymbol(cleaned) !== null;
}

export function extractChordSheetFromAiReply(rawReply) {
  const cleaned = (rawReply || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return { sheetText: '', coachNote: '' };

  // Prefer fenced chord sheet block if present
  const fenceMatch = cleaned.match(/```(?:chordpro|chords|text|markdown)?\s*\n([\s\S]*?)```/i);
  if (fenceMatch) {
    const sheetText = fenceMatch[1].trim();
    const after = cleaned.slice(fenceMatch.index + fenceMatch[0].length).trim();
    const before = cleaned.slice(0, fenceMatch.index).trim();
    const coachNote = (after || before).replace(/^(?:COACH_NOTE|WHY IT WORKS|NOTES?)\s*:\s*/i, '').trim();
    return { sheetText, coachNote };
  }

  // Otherwise split on explicit COACH_NOTE: marker
  const noteIdx = cleaned.search(/^(?:COACH_NOTE|WHY IT WORKS)\s*:/im);
  if (noteIdx >= 0) {
    const sheetText = cleaned.slice(0, noteIdx).trim();
    const coachNote = cleaned.slice(noteIdx).replace(/^(?:COACH_NOTE|WHY IT WORKS)\s*:\s*/i, '').trim();
    return { sheetText, coachNote };
  }

  return { sheetText: cleaned, coachNote: '' };
}

function parseChordTokenWithBeats(rawTok) {
  if (!rawTok) return null;
  const trimmed = rawTok.trim().replace(/[|[\](),;]/g, '');
  if (!trimmed) return null;
  let chordStr = trimmed;
  let explicitBeats = null;
  const beatMatch = trimmed.match(/^(.+):(\d+(?:\.\d+)?)$/);
  if (beatMatch) {
    chordStr = beatMatch[1].trim();
    const b = parseFloat(beatMatch[2]);
    if (Number.isFinite(b) && b >= 0.5 && b <= 12) explicitBeats = b;
  }
  if (!/^[A-G]/.test(chordStr)) return null;
  const parsed = parseChordSymbol(chordStr);
  if (!parsed) return null;
  return { parsed, explicitBeats, raw: chordStr };
}

function distributeMeasureCellBeats(cellItems, beatsPerMeasure) {
  const n = cellItems.length;
  if (!n) return [];
  // Support hold markers like `| F . . G |` via slot weights
  const totalSlots = cellItems.reduce((s, it) => s + (it.slots || 1), 0);
  const hasHolds = cellItems.some(it => (it.slots || 1) > 1);
  return cellItems.map((it, idx) => {
    if (it.explicitBeats !== null) return it.explicitBeats;
    if (hasHolds) return Math.max(0.5, Number(((beatsPerMeasure * (it.slots || 1)) / totalSlots).toFixed(2)));
    if (n === 1) return beatsPerMeasure;
    if (n === 2) return beatsPerMeasure / 2;
    if (n === 3 && beatsPerMeasure === 4) return idx === 0 ? 2 : 1;
    if (n === 3 && beatsPerMeasure === 3) return 1;
    return Math.max(0.5, Number((beatsPerMeasure / n).toFixed(2)));
  });
}

function estimateChordProLineBeats(items, beatsPerMeasure) {
  const n = items.length;
  const totalLyricLen = items.reduce((s, it) => s + (it.lyric || '').length, 0);
  return items.map((it, idx) => {
    if (it.explicitBeats !== null) return it.explicitBeats;
    if (n === 1) return beatsPerMeasure;
    if (n === 2) {
      const longBoth = (items[0].lyric || '').length > 26 && (items[1].lyric || '').length > 26;
      return (!longBoth && totalLyricLen <= 54) ? beatsPerMeasure / 2 : beatsPerMeasure;
    }
    if (n === 3) {
      const tightPair = (items[1].lyric || '').length <= 14;
      if (tightPair && beatsPerMeasure === 4) return idx === 0 ? 2 : 1;
      return beatsPerMeasure / 2;
    }
    if (n === 4) {
      if (totalLyricLen <= 22) return 1;
      return beatsPerMeasure / 2;
    }
    return (it.lyric || '').length <= 12 ? 1 : beatsPerMeasure / 2;
  });
}

export function parseChordSheet(rawText, fallbackTitle = 'Custom Song') {
  const unfenced = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/^```[^\n]*\n?/gm, '')
    .replace(/^```\s*$/gm, '');
  const lines = unfenced.split('\n');
  let title = fallbackTitle;
  let artist = '';
  let explicitKey = null;
  let explicitBpm = null;
  let beatsPerMeasure = 4;
  let currentSection = 'Main';
  const sectionsMap = [];
  const flatBars = [];

  const ensureSection = (name) => {
    let sec = sectionsMap[sectionsMap.length - 1];
    if (!sec || sec.name !== name) {
      sec = { name, bars: [] };
      sectionsMap.push(sec);
    }
    return sec;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // ChordPro metadata directives: {title: ...}, {artist: ...}, {key: ...}, {tempo: ...}, {time: 3/4}
    const dirMatch = line.match(/^\{(title|t|artist|subtitle|st|key|tempo|bpm|time|meter|comment|c)\s*:\s*([^}]+)\}$/i);
    if (dirMatch) {
      const k = dirMatch[1].toLowerCase();
      const v = dirMatch[2].trim();
      if (k === 'title' || k === 't') title = v;
      else if (k === 'artist' || k === 'subtitle' || k === 'st') artist = v;
      else if (k === 'key') explicitKey = v;
      else if (k === 'tempo' || k === 'bpm') {
        const n = parseInt(v, 10);
        if (Number.isFinite(n) && n >= 40 && n <= 220) explicitBpm = n;
      } else if (k === 'time' || k === 'meter') {
        const tm = v.match(/^(\d+)\s*\/\s*(\d+)$/);
        if (tm) {
          const num = parseInt(tm[1], 10);
          const den = parseInt(tm[2], 10);
          if (num === 3 && den === 4) beatsPerMeasure = 3;
          else if (num === 6 && den === 8) beatsPerMeasure = 3;
          else if (num >= 2 && num <= 6 && den === 4) beatsPerMeasure = num;
        }
      }
      else if (k === 'comment' || k === 'c') currentSection = v;
      continue;
    }

    // Section headers: [Verse], [Chorus 1], Verse:, Bridge:
    const secBracket = line.match(/^\[(Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro|Solo|Interlude|Instrumental|Refrain|Hook|Coda|Turnaround|Part|Section)[^\]]*\]$/i);
    if (secBracket) {
      currentSection = line.slice(1, -1).trim();
      continue;
    }
    const secColon = line.match(/^(Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro|Solo|Interlude|Instrumental|Refrain|Hook|Coda)\s*\d*\s*:$/i);
    if (secColon) {
      currentSection = line.replace(/:$/, '').trim();
      continue;
    }

    // Check for inline ChordPro brackets: [C]When I find [G]myself or [C:2]When I find [G:2]myself
    const bracketMatches = [...line.matchAll(/\[([^\]]+)\]/g)];
    if (bracketMatches.length) {
      const validBracketChords = bracketMatches
        .map(m => {
          const tok = parseChordTokenWithBeats(m[1].trim());
          return tok ? { ...tok, index: m.index, len: m[0].length } : null;
        })
        .filter(Boolean);

      if (validBracketChords.length) {
        const items = validBracketChords.map((item, idx) => {
          const start = item.index + item.len;
          const end = idx + 1 < validBracketChords.length ? validBracketChords[idx + 1].index : line.length;
          const lyric = line.slice(start, end).replace(/\s+/g, ' ').trim();
          return { ...item, lyric };
        });
        const beatsList = estimateChordProLineBeats(items, beatsPerMeasure);
        const sec = ensureSection(currentSection);
        items.forEach((item, idx) => {
          const bar = { ...item.parsed, section: currentSection, lyric: item.lyric, beats: beatsList[idx] };
          sec.bars.push(bar);
          flatBars.push(bar);
        });
        continue;
      }
    }

    // Check for bar-line notation with explicit measures: "| C G | Am F |" or "| F . . G |"
    if (line.includes('|')) {
      const rawCells = line.split('|').map(c => c.trim()).filter(Boolean);
      const parsedCells = [];
      let totalTokens = 0;
      let totalValid = 0;
      for (const cell of rawCells) {
        const toks = cell.replace(/[→•·]/g, ' ').split(/\s+/).filter(Boolean);
        const cellItems = [];
        for (const t of toks) {
          if ((t === '.' || t === '-' || t === '/') && cellItems.length > 0) {
            cellItems[cellItems.length - 1].slots = (cellItems[cellItems.length - 1].slots || 1) + 1;
            continue;
          }
          totalTokens++;
          const res = parseChordTokenWithBeats(t);
          if (res) {
            totalValid++;
            cellItems.push({ ...res, slots: 1 });
          }
        }
        if (cellItems.length) parsedCells.push(cellItems);
      }
      if (totalValid >= 1 && totalTokens > 0 && totalValid / totalTokens >= 0.65) {
        const sec = ensureSection(currentSection);
        for (const cellItems of parsedCells) {
          const cellBeats = distributeMeasureCellBeats(cellItems, beatsPerMeasure);
          cellItems.forEach((item, idx) => {
            const bar = {
              ...item.parsed,
              section: currentSection,
              lyric: '',
              beats: cellBeats[idx],
            };
            sec.bars.push(bar);
            flatBars.push(bar);
          });
        }
        continue;
      }
    }

    // Check for plain chord-only lines without `|`: "C   G   Am   F"
    const normalized = line.replace(/[→•·]/g, ' ').replace(/\s+-\s+/g, ' ');
    const tokens = normalized.split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;

    // Ignore separator lines like "---" or "==="
    if (tokens.every(t => /^[-=_*]+$/.test(t))) continue;

    // Count valid chords vs non-chord words
    const parsedTokens = tokens.map(t => ({ t, res: parseChordTokenWithBeats(t) }));
    const validChords = parsedTokens.filter(x => x.res !== null);
    const ratio = validChords.length / tokens.length;

    // Avoid mistaking short English sentences like "A man" or "Am I" for chord lines
    const allAmbiguousWords = validChords.every(x => x.t === 'A' || x.t === 'Am');
    const isLikelyChordLine =
      validChords.length >= 1 &&
      ratio >= 0.65 &&
      !(allAmbiguousWords && tokens.length > 1 && validChords.length < tokens.length) &&
      !(tokens.length === 1 && (tokens[0] === 'A' || tokens[0] === 'Am'));

    if (isLikelyChordLine) {
      // Peek at next line to see if it's a lyric line paired under this chord line
      let lyricLine = '';
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        if (nextLine && !/^\[.*\]$/.test(nextLine)) {
          const nextTokens = nextLine.replace(/[|→]/g, ' ').split(/\s+/).filter(Boolean);
          const nextValid = nextTokens.filter(isChordToken).length;
          if (nextTokens.length && nextValid / nextTokens.length < 0.5) {
            lyricLine = nextLine;
          }
        }
      }

      const sec = ensureSection(currentSection);
      validChords.forEach((item, idx) => {
        const bar = {
          ...item.res.parsed,
          section: currentSection,
          lyric: idx === 0 ? lyricLine : '',
          beats: item.res.explicitBeats !== null ? item.res.explicitBeats : beatsPerMeasure,
        };
        sec.bars.push(bar);
        flatBars.push(bar);
      });
    }
  }

  return {
    title,
    artist,
    explicitKey,
    bpm: explicitBpm,
    beatsPerMeasure,
    sections: sectionsMap.filter(s => s.bars.length > 0),
    bars: flatBars
  };
}

// ============================================================================
// 4-Stage Interactive Song Lesson Generator
// ============================================================================
function resolveExplicitKey(explicitKey) {
  if (!explicitKey || typeof explicitKey !== 'string') return 'auto';
  const s = explicitKey.trim();
  const isMin = /\b(min|minor)\b/i.test(s) || /^[A-G][#b]?m$/.test(s);
  const rootTok = s.replace(/\s*(major|maj|minor|min)\s*$/i, '').replace(/m$/, '');
  const parsed = parseChordSymbol(rootTok);
  return parsed ? `${parsed.root}:${isMin ? 'min' : 'maj'}` : 'auto';
}

export function buildLessonFromSong({ title = 'Custom Song', artist = '', explicitKey = null, sections = [], bars = [], keyOverride = 'auto', bpm = 96, beatsPerMeasure = 4, source = 'sheet' }) {
  const safeBpm = Number.isFinite(Number(bpm)) && Number(bpm) >= 40 && Number(bpm) <= 220 ? Math.round(Number(bpm)) : 96;
  const safeBeatsPerMeasure = Number.isFinite(Number(beatsPerMeasure)) && Number(beatsPerMeasure) >= 2 && Number(beatsPerMeasure) <= 6 ? Math.round(Number(beatsPerMeasure)) : 4;
  const flatBars = (bars.length ? bars : sections.flatMap(s => s.bars || [])).map(b => ({
    ...b,
    beats: Number.isFinite(Number(b.beats)) && Number(b.beats) >= 0.5 ? Number(b.beats) : safeBeatsPerMeasure,
  }));
  const effectiveKey = keyOverride && keyOverride !== 'auto' ? keyOverride : resolveExplicitKey(explicitKey);
  const key = estimateKey(flatBars, effectiveKey);
  const flat = useFlats(key.root, key.mode);
  const keyLabel = `${pcName(key.root, flat)} ${key.mode === 'min' ? 'Minor' : 'Major'}`;

  // Stage 1: Unique Chord Palette
  const paletteMap = new Map();
  flatBars.forEach(ch => {
    if (!paletteMap.has(ch.baseSymbol)) {
      const job = getChordJob(ch, key);
      const roman = getRomanNumeral(ch, key);
      const notes = buildVoicing(ch.root, ch.q, 0);
      paletteMap.set(ch.baseSymbol, {
        ...ch,
        roman,
        job: job.job,
        jobBadge: job.badge,
        plain: job.plain,
        notes,
        count: 1
      });
    } else {
      paletteMap.get(ch.baseSymbol).count++;
    }
  });
  const palette = [...paletteMap.values()];

  // Analyze every bar transition with voice leading
  let prevNotes = flatBars.length ? buildVoicing(flatBars[0].root, flatBars[0].q, 0) : [];
  const analyzedBars = flatBars.map((bar, idx) => {
    const prev = idx > 0 ? flatBars[idx - 1] : null;
    const vl = idx === 0
      ? { notes: prevNotes, common: [], moved: prevNotes, magnets: [], cost: 0, hint: prevNotes.map(n => pcName(n % 12, flat)).join(' · ') }
      : bestVoiceLeading(bar.root, bar.q, prevNotes, flat);
    prevNotes = vl.notes;

    const info = explainTransition(prev, bar, key, false);
    return {
      ...bar,
      index: idx,
      roman: getRomanNumeral(bar, key),
      job: getChordJob(bar, key),
      voicing: vl,
      explanation: info
    };
  });

  // Stage 2: Plain-English "Why This Song Works" Story Insights
  const insights = [];
  const homeName = pcName(key.root, flat);
  insights.push({
    title: `Home Base: ${keyLabel}`,
    text: `Your ear treats ${homeName}${key.mode === 'min' ? 'm' : ''} as ground floor. The song uses ${palette.length} distinct chord${palette.length === 1 ? '' : 's'} to travel away from and back to ${homeName}.`
  });

  // Detect iconic patterns
  const romans = analyzedBars.map(b => b.roman.replace(/maj7|7|ø7/g, ''));
  const romanStr = romans.join('-');
  if (romanStr.includes('I-V-vi-IV') || romanStr.includes('vi-IV-I-V')) {
    insights.push({
      title: 'Hit-Song 4-Chord Loop (1–5–6–4)',
      text: 'This uses the most beloved loop in pop music: Tension (5) twists emotionally into Minor (6) instead of resolving right away, keeping the momentum endlessly replayable.'
    });
  }
  if (romanStr.includes('ii-V-I')) {
    insights.push({
      title: 'Silky Jazz Turnaround (ii → V → I)',
      text: 'Watch the smooth half-step dominoes inside ii → V → I: one note slips down 1 key on each chord change, making the progression feel like gliding downhill.'
    });
  }
  if (romanStr.includes('bVI-bVII-i') || romanStr.includes('i-bVI-bVII')) {
    insights.push({
      title: 'Cinematic Minor Climb (bVI → bVII → i)',
      text: 'Stepping upward through two lush major chords beneath a minor home creates a heroic, film-score emotional lift.'
    });
  }

  // Spot borrowed / outside-key chords
  const borrowed = palette.filter(c => c.jobBadge.includes('Borrowed') || c.jobBadge.includes('Color'));
  if (borrowed.length) {
    insights.push({
      title: `Emotional Color: ${borrowed.map(c => c.baseSymbol).join(', ')}`,
      text: `These chords steal a note from outside ${keyLabel}. That single unexpected note acts like a half-step magnet, creating nostalgia or surprise.`
    });
  }

  // Spot secondary dominants / mini-home magnets
  const magnets = palette.filter(c => c.jobBadge === 'Magnet');
  if (magnets.length) {
    insights.push({
      title: `Mini-Home Magnets: ${magnets.map(c => c.baseSymbol).join(', ')}`,
      text: `Instead of staying strictly diatonic, the song borrows a bright magnet chord to pull your ear strongly into the next chord like a temporary home.`
    });
  }

  // Shared-note smoothness stat
  const smoothCount = analyzedBars.filter((b, i) => i > 0 && b.voicing.common.length >= 1).length;
  if (analyzedBars.length > 1) {
    const pct = Math.round((smoothCount / (analyzedBars.length - 1)) * 100);
    insights.push({
      title: `Voice-Leading Glue (${pct}% Shared-Note Moves)`,
      text: `${smoothCount} of ${analyzedBars.length - 1} chord changes keep at least one finger anchored on the same key—use the green highlights on the piano so you never have to jump!`
    });
  }

  // Stage 3: Tricky Transition Drills (deduplicated hardest pairs)
  const pairMap = new Map();
  for (let i = 1; i < analyzedBars.length; i++) {
    const from = analyzedBars[i - 1];
    const to = analyzedBars[i];
    if (from.baseSymbol === to.baseSymbol) continue;
    const pairKey = `${from.baseSymbol}->${to.baseSymbol}`;
    if (pairMap.has(pairKey)) continue;

    let priority = to.voicing.cost;
    if (to.explanation.tricky) priority += 6;
    if (to.voicing.magnets.length) priority += 2.5;
    if (to.q.includes('7') || to.q === 'dim' || to.q === 'm7b5') priority += 2;

    pairMap.set(pairKey, {
      id: pairKey,
      from,
      to,
      priority,
      why: to.explanation.plain,
      hint: to.voicing.hint,
      magnets: to.voicing.magnets
    });
  }
  const drills = [...pairMap.values()]
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 4);

  return {
    id: `song_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    artist,
    source,
    bpm: safeBpm,
    beatsPerMeasure: safeBeatsPerMeasure,
    key,
    keyLabel,
    palette,
    insights,
    drills,
    bars: analyzedBars,
    sections: sections.length ? sections : [{ name: 'Progression', bars: analyzedBars }]
  };
}

// ============================================================================
// Built-in Iconic Song Library (Instant Lessons + Harmonic Rhythm Beats)
// ============================================================================
export const SONG_LIBRARY = [
  {
    title: 'Let It Be',
    artist: 'The Beatles',
    bpm: 72,
    tags: ['pop', 'beginner', '1-5-6-4'],
    sheet: `{title: Let It Be}\n{artist: The Beatles}\n{tempo: 72}\n[Verse]\n[C:2]When I find myself in [G:2]times of trouble\n[Am:2]Mother Mary [F:2]comes to me\n[C:2]Speaking words of [G:2]wisdom, let it [F:2]be [C:2]\n[Chorus]\n[Am:2]Let it be, [G:2]let it be, [F:2]let it be, [C:2]let it be\n[C:2]Whisper words of [G:2]wisdom, let it [F:2]be [C:2]`
  },
  {
    title: 'Vienna',
    artist: 'Billy Joel',
    bpm: 64,
    tags: ['piano', 'ballad', 'classic', 'borrowed', 'magnet', 'walkdown'],
    sheet: `{title: Vienna}\n{artist: Billy Joel}\n{key: Bb}\n{tempo: 64}\n[Intro]\n| Bbaug D7 | Eb Ebm/Gb | F7 | Bb |\n[Verse 1]\n[Gm:2]Slow down you [Bb:2]crazy child\n[F:2]You're so ambitious for a [Ab:2]juvenile\n[Eb:2]But then if you're so smart tell me [Bb:2]why\n[C:2]Are you still so [D9sus4:1]afraid [D:1]\n[Gm:2]Where's the fire, what's the [Bb:2]hurry about\n[F:2]You better cool it off before you [Ab:2]burn it out\n[Eb:2]You got so much to do and only\n[Bb:1]So many [Am:1]hours in a [D9sus4:1]day [D:1]\n[Chorus]\n[Eb:2]But you know that when the [F:2]truth is told\n[Bb:2]That you can get [Dm/A:2]what you want\n[Gm:2]Or you can [Bb/F:2]just get old\n[Eb:2]You're gonna kick off before you [Am7:1]even get [D7:1]halfway [Gm7:1]through [C7:1]\n[Gb7:2]When will you realize\n[F:2]Vienna waits for [Bb:4]you\n[Verse 2]\n[Gm:2]Slow down you're [Bb:2]doing fine\n[F:2]You can't be everything you want to be\n[Ab:2]Before your time\n[Eb:2]Although it's so romantic on the [Bb:2]borderline to[C:2]night,\n[D9sus4:1]to[D:1]night\n[Gm:2]Too bad but it's the [Bb:2]life you lead\n[F:2]You're so ahead of yourself\n[Ab:2]That you forgot what you need\n[Eb:2]Though you can see when you're wrong\n[Bb:1]You know you can't always see when you're [Am:1]right, you're\n[D9sus4:1]ri-[D:1]ight\n[Chorus 2]\n[Eb:2]You got your passion, you [F:2]got your pride\n[Bb:2]But don't you know that [Dm/A:2]only [Gm:2]fools are satis[Bb/F:2]fied\n[Eb:2]Dream on, but don't i[Am7:1]magine they'll [D7:1]all come [Gm7:1]true [C7:1]\n[Gb7:2]When will you realize\n[F:2]Vienna waits for [Bb:4]you`
  },
  {
    title: 'Creep',
    artist: 'Radiohead',
    bpm: 92,
    tags: ['rock', 'borrowed', 'magnet'],
    sheet: `{title: Creep}\n{artist: Radiohead}\n[Main Loop]\n| G | B7 | C | Cm |\n| G | B7 | C | Cm |`
  },
  {
    title: 'Someone Like You',
    artist: 'Adele',
    bpm: 68,
    tags: ['ballad', 'piano', '1-5-6-4'],
    sheet: `{title: Someone Like You (Transposed to C)}\n{artist: Adele}\n[Verse]\n| C | G/B | Am | F |\n[Chorus]\n| C | G | Am | F |\n| C | G | Am | F |`
  },
  {
    title: 'All of Me',
    artist: 'John Legend',
    bpm: 63,
    tags: ['ballad', 'piano', 'minor'],
    sheet: `{title: All of Me (Easy Key of Am)}\n{artist: John Legend}\n[Verse]\n| Am F | C G |\n[Pre-Chorus]\n| Dm | Am | G | G |\n[Chorus]\n| C | Am | Dm | G |`
  },
  {
    title: 'Hallelujah',
    artist: 'Leonard Cohen',
    bpm: 56,
    tags: ['ballad', 'classic', 'magnet'],
    sheet: `{title: Hallelujah}\n{artist: Leonard Cohen}\n{time: 3/4}\n[Verse]\n| C | Am | C | Am |\n| F | G | C | G |\n| C | F G | Am | F | G | E7 | Am |\n[Chorus]\n| F | Am | F | C G | C |`
  },
  {
    title: 'Stand By Me',
    artist: 'Ben E. King',
    bpm: 118,
    tags: ['soul', 'beginner', '50s'],
    sheet: `{title: Stand By Me (Key of C)}\n{artist: Ben E. King}\n[Loop]\n| C | C | Am | Am |\n| F | G | C | C |`
  },
  {
    title: 'Autumn Leaves',
    artist: 'Jazz Standard',
    bpm: 112,
    tags: ['jazz', 'ii-V-I', '7ths'],
    sheet: `{title: Autumn Leaves (Key of G / Em)}\n{artist: Jazz Standard}\n[A Section]\n| Am7 | D7 | Gmaj7 | Cmaj7 |\n| F#m7b5 | B7 | Em7 | Em7 |`
  },
  {
    title: 'Fly Me to the Moon',
    artist: 'Bart Howard / Frank Sinatra',
    bpm: 118,
    tags: ['jazz', 'circle-of-fifths', '7ths'],
    sheet: `{title: Fly Me to the Moon}\n{artist: Jazz Standard}\n[A Section]\n| Am7 | Dm7 | G7 | Cmaj7 |\n| Fmaj7 | Bm7b5 | E7 | Am7 |`
  },
  {
    title: 'Clocks',
    artist: 'Coldplay',
    bpm: 131,
    tags: ['piano', 'pop', 'modal'],
    sheet: `{title: Clocks (Easy Key of C)}\n{artist: Coldplay}\n[Main Riff]\n| C | Gm | Gm | Dm |\n| C | Gm | Gm | Dm |`
  },
  {
    title: 'Lean on Me',
    artist: 'Bill Withers',
    bpm: 76,
    tags: ['soul', 'beginner', 'piano'],
    sheet: `{title: Lean on Me}\n{artist: Bill Withers}\n[Verse]\n| C | F | C | G7 |\n| C | F | C G7 | C |`
  },
  {
    title: 'Imagine',
    artist: 'John Lennon',
    bpm: 76,
    tags: ['piano', 'ballad', 'classic'],
    sheet: `{title: Imagine}\n{artist: John Lennon}\n[Verse]\n| C Cmaj7 | F |\n| C Cmaj7 | F |\n[Pre-Chorus]\n| Am Dm | F G7 |\n[Chorus]\n| F G | C E7 |`
  },
  {
    title: 'Yesterday',
    artist: 'The Beatles',
    bpm: 96,
    tags: ['classic', 'magnet', 'ballad'],
    sheet: `{title: Yesterday (Key of C)}\n{artist: The Beatles}\n[Verse]\n| C | Bm7b5 E7 | Am G | F G7 | C |`
  },
  {
    title: 'Canon in D (in C)',
    artist: 'Pachelbel',
    bpm: 72,
    tags: ['classical', 'voice-leading'],
    sheet: `{title: Canon in C}\n{artist: Pachelbel}\n[Main Cycle]\n| C G | Am Em |\n| F C | F G |`
  },
  {
    title: 'Stay With Me',
    artist: 'Sam Smith',
    bpm: 84,
    tags: ['soul', 'beginner', 'pop'],
    sheet: `{title: Stay With Me}\n{artist: Sam Smith}\n[Main Loop]\n| Am F | C | Am F | C G |`
  },
  {
    title: 'Fix You',
    artist: 'Coldplay',
    bpm: 69,
    tags: ['ballad', 'piano', 'emotional'],
    sheet: `{title: Fix You (Key of C)}\n{artist: Coldplay}\n[Verse]\n| C | Em | Am | G |\n[Chorus]\n| F | C | G | G |\n| F | C | G | C |`
  },
  {
    title: 'Perfect',
    artist: 'Ed Sheeran',
    bpm: 63,
    tags: ['ballad', 'pop', 'beginner'],
    sheet: `{title: Perfect (Key of G)}\n{artist: Ed Sheeran}\n{time: 3/4}\n[Verse]\n| G | Em | C | D |\n[Chorus]\n| Em | C | G | D |`
  }
];

export function matchSongInLibrary(query) {
  if (!query) return null;
  const q = query.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
  if (!q) return null;
  const words = [...new Set(q.split(/\s+/).filter(w => w.length >= 2))];
  let best = null;
  let bestScore = 0;
  for (const song of SONG_LIBRARY) {
    const titleLower = song.title.toLowerCase();
    const artistLower = song.artist.toLowerCase();
    const titleWords = titleLower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 2);
    let score = 0;
    let titleHits = 0;
    if (titleLower === q || `${titleLower} ${artistLower}`.includes(q) && q.length >= 4 && titleLower.includes(q)) {
      score += 10;
      titleHits += 1;
    }
    for (const w of words) {
      if (titleWords.some(tw => tw === w || (w.length >= 4 && tw.includes(w)))) {
        score += 4;
        titleHits += 1;
      } else if (artistLower.includes(w)) {
        score += 2;
      } else if (song.tags.some(t => t === w)) {
        score += 1;
      }
    }
    // Never falsely match a completely different song just because the artist matches (e.g. "Hey Jude Beatles" != "Let It Be")
    if (titleHits === 0) continue;
    if (score > bestScore) {
      bestScore = score;
      best = song;
    }
  }
  return bestScore >= 4 ? best : null;
}

// ============================================================================
// YouTube & Spotify URL Parser + Optional oEmbed Metadata Lookup
// ============================================================================
export function parseMediaUrl(input) {
  const s = (input || '').trim();
  if (!s) return null;

  // YouTube patterns
  const ytMatch = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (ytMatch) {
    const id = ytMatch[1];
    return {
      platform: 'youtube',
      id,
      canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
      oembedUrl: `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`,
      embedUrl: `https://www.youtube.com/embed/${id}`
    };
  }

  // Spotify patterns
  const spMatch = s.match(/(?:open\.spotify\.com\/track\/|spotify:track:)([A-Za-z0-9]{22})/);
  if (spMatch) {
    const id = spMatch[1];
    return {
      platform: 'spotify',
      id,
      canonicalUrl: `https://open.spotify.com/track/${id}`,
      oembedUrl: `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${id}`)}`,
      embedUrl: `https://open.spotify.com/embed/track/${id}`
    };
  }

  return { platform: 'query', query: s };
}
