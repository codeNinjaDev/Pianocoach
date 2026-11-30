// ============================================================================
// KeySense Handel Studio — Kid-Friendly (Age 7+) Composing Secrets & Toys
// Celebrates George Frideric Handel's real Baroque composing superpowers:
// 1. Musical Stairs (Sequences)  2. Copycat Voices (Fugue/Canon)
// 3. Loud Boat vs. Whisper Boat (Terraced Dynamics)  4. Royal Magnets
// 5. 4-Brick "Compose Like Handel!" Builder + 4 Simplified Handel Classics
// ============================================================================

// C Major white-key scale from C3 (48) to E5 (76) for diatonic staircase sequences
const C_SCALE = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76];

export const HANDEL_FACTS = [
  'Handel wrote music like building with LEGO bricks — take one tiny tune, then repeat it, echo it, or walk it down musical stairs!',
  'In 1717, Handel put 50 musicians on a floating riverboat next to King George’s boat and called it Water Music!',
  'Handel loved the Harpsichord — a royal keyboard whose strings are plucked like a guitar so every note sparkles!',
  'When Handel’s Hallelujah Chorus played in London, the story says the King was so excited he jumped right out of his chair!'
];

export const HANDEL_SECRETS = [
  {
    id: 'stairs',
    num: 1,
    badge: 'Trick #1 · Musical Stairs',
    title: 'Walk a Tiny Tune Down the Stairs!',
    story: 'Handel’s favorite trick is called a Sequence. He took one tiny chord or melody shape and walked it down one white key at a time—just like skipping down palace stairs!',
    kidTip: 'Watch your fingers slide down 1 white key at a time—same hand shape, lower stair!',
    demoA: { label: 'Hear 1 Step Alone', seq: [[60, 64, 67]] },
    demoB: { label: 'Hear Handel’s Musical Stairs!', seq: [[60, 64, 67], [59, 62, 67], [57, 60, 64], [53, 57, 60]] },
    steps: [
      {
        prompt: 'Top Stair: Play C (C · E · G) at the top of the castle stairs.',
        why: 'This is our first LEGO brick! Bright and tall.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Top stair: C · E · G'
      },
      {
        prompt: 'Step Down 1 Stair: Play Am (A · C · E).',
        why: 'Keep C and E glued down and step gently into A! Handel loved keeping notes connected.',
        targetChord: 'Am',
        suggestedNotes: [57, 60, 64],
        magnetNote: 'Keep C, E · Step down to A'
      },
      {
        prompt: 'Step Down Again: Play F (F · A · C).',
        why: 'Same cozy triangle shape, one stair lower! Your ear can feel the staircase falling smoothly.',
        targetChord: 'F',
        suggestedNotes: [53, 57, 60],
        magnetNote: 'Keep A, C · Step down to F'
      },
      {
        prompt: 'Land Safe at Home: Jump back up to bright C!',
        why: 'You just walked Handel’s staircase! He used this exact falling pattern in Passacaglia and Water Music.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Back to the Royal Palace!'
      }
    ]
  },
  {
    id: 'copycat',
    num: 2,
    badge: 'Trick #2 · Copycat Voices',
    title: 'Play Copycat Like the Hallelujah Choir!',
    story: 'How did Handel make ONE tiny tune sound like a giant royal choir? He played Copycat! First one voice sings a melody, and right after, a second voice jumps in singing the EXACT same notes!',
    kidTip: 'Listen in the Copycat Toy below—Green keys sing first, Amber keys chase right behind!',
    demoA: { label: 'Hear 1 Voice Alone', seq: [[72], [67], [69], [67]] },
    demoB: { label: 'Hear Copycat Choir!', seq: [[72], [67, 60], [69, 55], [67, 57], [60, 64, 67]] },
    steps: [
      {
        prompt: 'Voice 1 sings high! Play C5 (the high C on the right).',
        why: 'In Hallelujah, Handel starts with a bold high trumpet-like note!',
        targetNotes: [72],
        suggestedNotes: [72],
        magnetNote: 'Voice 1 calls out: C5!'
      },
      {
        prompt: 'Now Voice 2 copies down low! Play C4 (middle C).',
        why: 'Same note name, lower voice—just like a dad voice echoing a kid voice!',
        targetNotes: [60],
        suggestedNotes: [60],
        magnetNote: 'Voice 2 echoes: C4!'
      },
      {
        prompt: 'Now BOTH voices sing together in a big C Major chord (C · E · G)!',
        why: 'When Handel’s copycat voices finally team up on one big chord, the whole castle shakes!',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Everyone together: Hal-le-lu-jah!'
      }
    ]
  },
  {
    id: 'boat',
    num: 3,
    badge: 'Trick #3 · Loud Boat vs. Whisper Boat',
    title: 'Surprise the King With a Secret Whisper Echo!',
    story: 'Handel’s harpsichord couldn’t slowly get louder or softer—so he invented a fun game! Play a royal fanfare BIG AND LOUD, then immediately repeat it as a tiny whisper echo!',
    kidTip: 'Play C → G → C strong like trumpets, then tap the same chords super gently!',
    demoA: { label: 'BIG Royal Boat (Loud!)', seq: [[60, 64, 67], [55, 59, 62], [60, 64, 67]] },
    demoB: { label: 'Tiny Whisper Echo (Soft…)', seq: [[60, 64, 67], [53, 57, 60], [60, 64, 67]] },
    steps: [
      {
        prompt: 'Trumpets Loud! Play C (C · E · G).',
        why: 'Imagine a royal boat floating down the Thames River with golden trumpets shining.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'FORTE = Big & Loud!'
      },
      {
        prompt: 'Sail Out on the River: Play G (G · B · D).',
        why: 'G makes the boat rock forward—everyone waits for it to come back!',
        targetChord: 'G',
        suggestedNotes: [55, 59, 62],
        magnetNote: 'Boat rocks forward!'
      },
      {
        prompt: 'Whisper Echo Home! Play C (C · E · G) softly.',
        why: 'Musicians call Loud "Forte" and Soft "Piano". Handel switched between them like flipping a light switch!',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'PIANO = Secret whisper!'
      }
    ]
  },
  {
    id: 'hallelujah',
    num: 4,
    badge: 'Trick #4 · The Royal Ending',
    title: 'The Giant Hallelujah Magnet (F → G7 → C)',
    story: 'Whenever Handel wanted everyone in the room to cheer at the end of a piece, he stacked three magic chords in a row: Open Sky (F) → Magnet Squeeze (G7) → Giant Home (C)!',
    kidTip: 'Look for B squeezing up to C and F melting down to E!',
    demoA: { label: 'Hear F → G → C', seq: [[53, 57, 60], [55, 59, 62], [60, 64, 67]] },
    demoB: { label: 'Hear Royal F → G7 → C!', seq: [[53, 57, 60], [55, 59, 62, 65], [60, 64, 67, 72]] },
    steps: [
      {
        prompt: '1. Open the Sky: Play F (F · A · C).',
        why: 'Lifts the music wide open right before the grand finale!',
        targetChord: 'F',
        suggestedNotes: [53, 57, 60],
        magnetNote: 'Open sky (F)'
      },
      {
        prompt: '2. Royal Magnet Squeeze: Play G7 (G · B · D · F).',
        why: 'B is 1 tiny key below C and F is 1 tiny key above E—both magnets are ready to snap!',
        targetChord: 'G7',
        suggestedNotes: [55, 59, 62, 65],
        magnetNote: 'Magnets ready: B ↑ C, F ↓ E'
      },
      {
        prompt: '3. Grand Finale! Snap into C (C · E · G)!',
        why: 'Stand up like the King! That F → G7 → C ending is called a Royal Cadence, and Handel made it famous.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Grand Finale Home!'
      }
    ]
  },
  {
    id: 'sarabande',
    num: 5,
    badge: 'Trick #5 · Dramatic Castle Music',
    title: 'Walk Down Dark Castle Stairs (Sarabande!)',
    story: 'Handel didn’t only write happy boat parties—his Sarabande is one of the most dramatic movie-castle pieces ever written! Walk slowly down Am → G → F, then add ONE mysterious black key (G#) in E7!',
    kidTip: 'That single black key (G#) acts like a secret doorknob opening back to Am!',
    demoA: { label: 'Hear Castle Stairs (Am → G → F)', seq: [[57, 60, 64], [55, 59, 62], [53, 57, 60]] },
    demoB: { label: 'Hear Secret Black Key (E7 → Am)!', seq: [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59, 62], [57, 60, 64]] },
    steps: [
      {
        prompt: 'Castle Step 1: Play Am (A · C · E).',
        why: 'Minor chords sound mysterious, like walking through a giant stone castle.',
        targetChord: 'Am',
        suggestedNotes: [57, 60, 64],
        magnetNote: 'Mysterious minor home'
      },
      {
        prompt: 'Castle Step 2: Walk down 1 white key to G (G · B · D).',
        why: 'Every finger moves down 1 white key together!',
        targetChord: 'G',
        suggestedNotes: [55, 59, 62],
        magnetNote: 'All 3 fingers ↓ 1 white key'
      },
      {
        prompt: 'Castle Step 3: Walk down 1 more white key to F (F · A · C).',
        why: 'Feel those slow, royal footsteps marching down the hallway!',
        targetChord: 'F',
        suggestedNotes: [53, 57, 60],
        magnetNote: 'All 3 fingers ↓ 1 white key'
      },
      {
        prompt: 'Secret Black Key! Play E7 (E · G# · B · D).',
        why: 'G# sits just 1 tiny key below A—it makes the whole castle pause in suspense!',
        targetChord: 'E7',
        suggestedNotes: [52, 56, 59, 62],
        magnetNote: 'Secret black key: G# ↑ A!'
      },
      {
        prompt: 'Snap Back to the Castle: Play Am (A · C · E)!',
        why: 'You just played the heart of Handel’s legendary Sarabande!',
        targetChord: 'Am',
        suggestedNotes: [57, 60, 64],
        magnetNote: 'G# snapped right into A!'
      }
    ]
  }
];

// ============================================================================
// Interactive Toy 1: Handel's Musical Stairs (Diatonic Sequence Generator)
// ============================================================================
export const STAIRCASE_SHAPES = [
  { id: 'hop',       name: 'Happy Hop (3 notes)',      offsets: [0, 2, 1],    desc: 'Up a skip, back a step — classic Handel bounce!' },
  { id: 'waterfall', name: 'Sparkle Waterfall (4 notes)', offsets: [2, 1, 0, 1], desc: 'Tumbles down like Handel’s Passacaglia!' },
  { id: 'fanfare',   name: 'Royal Trumpet (3 notes)',  offsets: [0, 2, 4],    desc: 'Arpeggio climbing a royal chord on every stair!' }
];

export function buildStaircaseEvents(shapeId = 'waterfall', direction = 'down') {
  const shape = STAIRCASE_SHAPES.find(s => s.id === shapeId) || STAIRCASE_SHAPES[0];
  const events = [];
  const stepMs = 230;
  let t = 0;

  // 4 consecutive stairs in C Major scale
  const startIndices = direction === 'up' ? [7, 8, 9, 10] : [11, 10, 9, 8];
  startIndices.forEach((baseIdx, stairNum) => {
    shape.offsets.forEach((off, noteIdx) => {
      const idx = Math.max(0, Math.min(C_SCALE.length - 1, baseIdx + off));
      const note = C_SCALE[idx];
      const bassIdx = Math.max(0, baseIdx - 7);
      const isFirstOfStair = noteIdx === 0;
      events.push({
        timeMs: t,
        notes: isFirstOfStair ? [C_SCALE[bassIdx], note] : [note],
        voice1: [note],
        voice2: isFirstOfStair ? [C_SCALE[bassIdx]] : [],
        dur: isFirstOfStair ? 0.65 : 0.42,
        velocity: 0.85,
        label: `Stair ${stairNum + 1} (${direction === 'down' ? 'stepping down' : 'climbing up'})`
      });
      t += stepMs;
    });
  });

  // Grand Home C landing!
  events.push({
    timeMs: t + 40,
    notes: [48, 60, 64, 67, 72],
    voice1: [60, 64, 67, 72],
    voice2: [48],
    dur: 1.2,
    velocity: 0.9,
    label: 'Home Landing (C Major!)'
  });

  return events;
}

// ============================================================================
// Interactive Toy 2: Handel's Copycat Voices (1 Voice vs. 2-Voice Canon)
// ============================================================================
export const COPYCAT_THEMES = [
  {
    id: 'hallelujah',
    name: 'Hallelujah Call',
    desc: 'Bold royal leap! Hear Voice 2 chase Voice 1 an octave lower.',
    notes: [72, 67, 69, 67, 69, 71, 72, 72],
    delaySteps: 2,
    transpose: -12
  },
  {
    id: 'joy',
    name: 'Royal Staircase Song',
    desc: 'Famous tumbling scale! Voice 2 chases Voice 1 down the stairs.',
    notes: [72, 71, 69, 67, 65, 64, 62, 60],
    delaySteps: 2,
    transpose: -7
  },
  {
    id: 'water',
    name: 'Boat Party March',
    desc: 'Bouncy riverboat dance with playful echo.',
    notes: [67, 72, 71, 72, 74, 71, 72, 67],
    delaySteps: 2,
    transpose: -12
  }
];

export function buildCopycatEvents(themeId = 'hallelujah', twoVoices = true) {
  const theme = COPYCAT_THEMES.find(t => t.id === themeId) || COPYCAT_THEMES[0];
  const stepMs = 340;
  const totalSteps = theme.notes.length + (twoVoices ? theme.delaySteps : 0);
  const events = [];

  for (let i = 0; i < totalSteps; i++) {
    const v1 = i < theme.notes.length ? [theme.notes[i]] : [];
    const v2Idx = i - theme.delaySteps;
    const v2 = (twoVoices && v2Idx >= 0 && v2Idx < theme.notes.length)
      ? [Math.max(48, theme.notes[v2Idx] + theme.transpose)]
      : [];
    const all = [...v2, ...v1];
    if (!all.length) continue;
    events.push({
      timeMs: i * stepMs,
      notes: all,
      voice1: v1,
      voice2: v2,
      dur: 0.45,
      velocity: 0.85,
      label: twoVoices
        ? (v1.length && v2.length ? 'Both voices dancing together!' : (v1.length ? 'Voice 1 starts…' : 'Voice 2 catches up!'))
        : '1 Voice playing solo'
    });
  }

  // Final royal cadence chord
  events.push({
    timeMs: totalSteps * stepMs + 60,
    notes: [48, 60, 64, 67, 72],
    voice1: [60, 64, 67, 72],
    voice2: [48],
    dur: 1.1,
    velocity: 0.9,
    label: 'Big Royal Finish!'
  });

  return events;
}

// ============================================================================
// Interactive Toy 3: Loud Boat vs. Whisper Boat (Terraced Dynamics)
// ============================================================================
export function buildLoudWhisperEvents() {
  const phrase = [
    { notes: [48, 60, 64, 67], dur: 0.45 },
    { notes: [55, 62, 67, 71], dur: 0.45 },
    { notes: [48, 64, 67, 72], dur: 0.70 },
  ];
  const events = [];
  let t = 0;
  // Pass 1: BIG LOUD ROYAL BOAT (Forte)
  phrase.forEach((p, idx) => {
    events.push({
      timeMs: t,
      notes: p.notes,
      voice1: p.notes,
      voice2: [],
      dur: p.dur,
      velocity: 1.0,
      label: `TRUMPET BOAT (LOUD!) — Beat ${idx + 1}`
    });
    t += 480;
  });
  t += 320;
  // Pass 2: TINY WHISPER ECHO (Piano)
  phrase.forEach((p, idx) => {
    events.push({
      timeMs: t,
      notes: p.notes,
      voice1: [],
      voice2: p.notes,
      dur: p.dur,
      velocity: 0.28,
      label: `whisper boat (soft echo…) — Beat ${idx + 1}`
    });
    t += 480;
  });
  return events;
}

// ============================================================================
// Interactive Toy 4: "Compose Like Handel!" 4-Brick Royal Composer
// ============================================================================
export const HANDEL_BRICKS = [
  { id: 'palace',  label: 'Royal Palace',   chord: 'C',  notes: [48, 60, 64, 67], melody: [67, 72],   story: 'Stand tall at Home!' },
  { id: 'river',   label: 'River Sail',     chord: 'F',  notes: [53, 60, 65, 69], melody: [69, 65],   story: 'Float out on the river!' },
  { id: 'trumpet', label: 'Trumpet Call',   chord: 'G',  notes: [55, 59, 62, 67], melody: [67, 71],   story: 'Exciting royal fanfare!' },
  { id: 'castle',  label: 'Castle Shadow',  chord: 'Am', notes: [57, 60, 64, 69], melody: [69, 64],   story: 'Mysterious castle echo!' },
  { id: 'stairs',  label: 'Walking Stairs', chord: 'Dm', notes: [50, 57, 62, 65], melody: [65, 62],   story: 'Stepping down to the finale!' },
  { id: 'magnet',  label: 'Big Finale Pull',chord: 'G7', notes: [55, 59, 62, 65], melody: [65, 71],   story: 'Squeeze ready for Home!' },
  { id: 'drama',   label: 'Secret Black Key',chord:'E7', notes: [52, 56, 59, 64], melody: [64, 68],   story: 'Spooky castle twist!' }
];

export function buildHandelComposition(brickIds = ['palace', 'trumpet', 'castle', 'magnet'], options = {}) {
  const { addWhisperEcho = true, addSparkle = true } = options;
  const chosen = brickIds.map(id => HANDEL_BRICKS.find(b => b.id === id) || HANDEL_BRICKS[0]);
  const events = [];
  const chords = [];
  let t = 0;

  const pushPass = (velocity, tag) => {
    chosen.forEach((b, idx) => {
      if (tag === 'Royal') chords.push(b.chord);
      events.push({
        timeMs: t,
        notes: b.notes,
        voice1: tag === 'Royal' ? b.notes : [],
        voice2: tag === 'Whisper' ? b.notes : [],
        dur: 0.72,
        velocity,
        strum: 0.02,
        label: `${tag} Brick ${idx + 1}: ${b.label} (${b.chord})`
      });
      if (addSparkle && b.melody) {
        events.push({
          timeMs: t + 260,
          notes: [b.melody[0]],
          voice1: [b.melody[0]],
          voice2: [],
          dur: 0.3,
          velocity: velocity * 0.9,
          label: `${tag} Sparkle!`
        });
        events.push({
          timeMs: t + 470,
          notes: [b.melody[1]],
          voice1: [b.melody[1]],
          voice2: [],
          dur: 0.35,
          velocity: velocity * 0.9,
          label: `${tag} Sparkle!`
        });
      }
      t += 760;
    });
  };

  pushPass(0.92, 'Royal');
  if (addWhisperEcho) {
    t += 120;
    pushPass(0.32, 'Whisper');
  }

  // Always land warmly on Royal Palace C at the very end!
  chords.push('C');
  events.push({
    timeMs: t + 60,
    notes: [48, 60, 64, 67, 72],
    voice1: [60, 64, 67, 72],
    voice2: [48],
    dur: 1.4,
    velocity: 0.95,
    strum: 0.03,
    label: 'Grand Royal Ending (C)!'
  });

  return { events, chords, sheetText: `{title: My Handel Composition}\n{artist: Young Composer}\n[My Royal Piece]\n| ${chords.join(' | ')} |` };
}

// ============================================================================
// 4 Kid-Friendly Simplified Handel Classics (Easy White Keys!)
// ============================================================================
export const HANDEL_SONGS = [
  {
    title: 'Hallelujah Chorus (Kid Royal Version)',
    artist: 'George Frideric Handel',
    bpm: 96,
    kidBlurb: 'The song so exciting even the King stood up! Listen for F → G7 → C cheering at the end.',
    tags: ['handel', 'classical', 'royal', 'beginner'],
    sheet: `{title: Hallelujah Chorus (Easy Royal Version)}\n{artist: George Frideric Handel}\n[Hal-le-lu-jah!]\n| C | F | G | C |\n| C | Am | F | G7 | C |`
  },
  {
    title: 'Water Music — Boat Party (Hornpipe)',
    artist: 'George Frideric Handel',
    bpm: 108,
    kidBlurb: 'Played by 50 musicians on a floating riverboat! Try playing it loud, then soft like an echo.',
    tags: ['handel', 'classical', 'water-music', 'beginner'],
    sheet: `{title: Water Music — Boat Party}\n{artist: George Frideric Handel}\n[Trumpet Boat]\n| C | G | C | F | G | C |\n[Whisper Boat Echo]\n| C | G | Am | F | G7 | C |`
  },
  {
    title: 'Royal Castle Sarabande',
    artist: 'George Frideric Handel',
    bpm: 66,
    kidBlurb: 'Slow, mysterious castle footsteps walking down Am → G → F, with Handel’s secret black key in E7!',
    tags: ['handel', 'classical', 'sarabande', 'minor'],
    sheet: `{title: Royal Castle Sarabande}\n{artist: George Frideric Handel}\n[Castle Hallway]\n| Am | G | F | E7 |\n| Am | Dm | E7 | Am |`
  },
  {
    title: 'Passacaglia (Falling Waterfall Stairs)',
    artist: 'George Frideric Handel',
    bpm: 84,
    kidBlurb: 'Handel’s famous endless musical staircase—keeps spinning smoothly around the piano!',
    tags: ['handel', 'classical', 'passacaglia', 'stairs'],
    sheet: `{title: Passacaglia (Falling Waterfall)}\n{artist: George Frideric Handel}\n[Musical Stairs]\n| Am | Dm | G | C |\n| F | Dm | E7 | Am |`
  }
];
