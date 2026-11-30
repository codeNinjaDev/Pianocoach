// ============================================================================
// KeySense 2-Week Guided Piano & Music Theory Curriculum (14 Daily Lessons)
// Philosophy: Feel First, Name Second — Plain English + Finger-Level Clarity
// ============================================================================

export const CURRICULUM = [
  // ==========================================================================
  // WEEK 1: FEELING MUSICAL GRAVITY, SHARED NOTES & INVERSIONS
  // ==========================================================================
  {
    day: 1,
    week: 1,
    title: 'Finding Home & The Skip-a-Key Shape',
    duration: '4 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Foundations',
    bigIdea: 'Most chords on piano start from one simple hand shape: play a white key, skip one, play, skip one, play. Changing just the middle finger by 1 tiny key switches the entire mood from bright to tender.',
    compare: {
      labelA: 'Hear C Major (Bright)',
      seqA: [[60, 64, 67]],
      labelB: 'Hear C Minor (Tender)',
      seqB: [[60, 63, 67]],
      takeaway: 'Listen to the middle note: E (white key) feels open and sunny; Eb (1 key lower) instantly feels moody and reflective.'
    },
    steps: [
      {
        prompt: 'Play C Major (C · E · G) — your Home base.',
        why: 'Notice the "skip-a-white-key" shape. C is the anchor, E gives it brightness, and G makes it feel solid.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Skip D and F — 3 white keys'
      },
      {
        prompt: 'Now lower ONLY the middle note 1 key down (E → Eb) to play C Minor.',
        why: 'Keep C and G anchored! Dropping just the 3rd by one half-step is what separates EVERY Major chord from EVERY Minor chord.',
        targetChord: 'Cm',
        suggestedNotes: [60, 63, 67],
        magnetNote: 'Keep C & G · Drop E ↓ Eb'
      },
      {
        prompt: 'Lift Eb back up to E to return to bright C Major.',
        why: 'Feel that instant sunshine! You just discovered the #1 emotional lever in all of music.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Lift Eb ↑ E back to Home'
      }
    ]
  },
  {
    day: 2,
    week: 1,
    title: 'The 3 Chord Jobs: Home, Journey, Tension',
    duration: '5 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Gravity',
    bigIdea: 'Every chord in a song has one of three jobs: Home (rest), Journey (stepping away), or Tension (pulling you back). In C Major, that is C (1), F (4), and G (5).',
    compare: {
      labelA: 'Stop on G (Unfinished)',
      seqA: [[60, 64, 67], [53, 57, 60], [55, 59, 62]],
      labelB: 'Resolve G → C (Finished!)',
      seqB: [[60, 64, 67], [53, 57, 60], [55, 59, 62], [60, 64, 67]],
      takeaway: 'Stopping on G feels like someone stopped mid-sentence. Returning to C closes the loop.'
    },
    steps: [
      {
        prompt: 'Start at Home: play C (1).',
        why: 'This establishes musical gravity — your ear now treats C as the ground floor.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Job: Home (1)'
      },
      {
        prompt: 'Go on a Journey: play F (4) using F · A · C.',
        why: 'F steps away from Home and opens up the sky. Notice it still shares the note C with Home!',
        targetChord: 'F',
        suggestedNotes: [53, 57, 60],
        magnetNote: 'Job: Journey (4) · Shares C'
      },
      {
        prompt: 'Build Tension: slide up 1 white key to G (5) using G · B · D.',
        why: 'Feel how G refuses to rest? B is sitting right below C, begging to climb home.',
        targetChord: 'G',
        suggestedNotes: [55, 59, 62],
        magnetNote: 'Job: Tension (5) · B wants ↑ C'
      },
      {
        prompt: 'Come Home: play C (1) to release the tension.',
        why: 'You just played the 1 → 4 → 5 → 1 backbone behind folk, rock, blues, and classical music.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Tension resolved → Home!'
      }
    ]
  },
  {
    day: 3,
    week: 1,
    title: 'Half-Step Magnets: Why G7 Pulls So Hard',
    duration: '5 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Tension',
    bigIdea: 'Why does a dominant 7th chord (G7) pull magnetically into C? Two notes inside it—B and F—each sit one tiny half-step away from notes inside C (B ↑ C and F ↓ E).',
    compare: {
      labelA: 'Plain G → C',
      seqA: [[55, 59, 62], [60, 64, 67]],
      labelB: 'Magnetic G7 → C',
      seqB: [[55, 59, 62, 65], [60, 64, 67]],
      takeaway: 'Adding F to G creates a gritty double-magnet: B pulls up to C while F melts down to E.'
    },
    steps: [
      {
        prompt: 'Play ONLY the 2 magnet notes together: B3 and F4.',
        why: 'Hear that crunchy tension? Musicians call this a tritone — it is literally two coiled springs.',
        targetNotes: [59, 65],
        suggestedNotes: [59, 65],
        magnetNote: 'Two coiled springs: B & F'
      },
      {
        prompt: 'Snap them 1 half-step apart into C4 and E4!',
        why: 'B moved UP 1 key to C, and F moved DOWN 1 key to E. That tiny double motion is the engine of Western harmony.',
        targetNotes: [60, 64],
        suggestedNotes: [60, 64],
        magnetNote: 'B ↑ C · F ↓ E (half-step snap!)'
      },
      {
        prompt: 'Now play full G7 (G · B · D · F).',
        why: 'You can hear those exact two magnets (B and F) pulsing right inside the chord.',
        targetChord: 'G7',
        suggestedNotes: [55, 59, 62, 65],
        magnetNote: 'Magnets armed: B & F'
      },
      {
        prompt: 'Resolve cleanly into C (C · E · G).',
        why: 'Pure release! Whenever you see a "7" chord (like D7, A7, E7), it is holding this exact double-magnet.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'B ↑ C · F ↓ E · G stays!'
      }
    ]
  },
  {
    day: 4,
    week: 1,
    title: 'Shared Notes: Move Just 1 Finger (C → Am)',
    duration: '5 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Voice Leading',
    bigIdea: 'Chords sound glued together when they share notes. C (C–E–G) and Am (A–C–E) share TWO notes—so you only move one finger to switch from bright to emotional.',
    compare: {
      labelA: 'C → Am (1 finger moves)',
      seqA: [[60, 64, 67], [60, 64, 69]],
      labelB: 'C → Am → F → G',
      seqB: [[60, 64, 67], [60, 64, 69], [60, 65, 69], [59, 62, 67]],
      takeaway: 'Notice how smooth the top melody sounds when your hand barely travels!'
    },
    steps: [
      {
        prompt: 'Play C Major (C4 · E4 · G4).',
        why: 'Feel where your three fingers sit—we are about to keep two of them glued down.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Anchor C & E'
      },
      {
        prompt: 'Keep C & E down and move ONLY G → A to play Am!',
        why: 'This is A minor (C · E · A). Same chord, zero hand-jump! Sharing 2 notes makes C → Am feel seamless.',
        targetChord: 'Am',
        suggestedNotes: [60, 64, 69],
        magnetNote: 'Keep C, E · Move G ↑ A'
      },
      {
        prompt: 'Keep C & A down and move ONLY E → F to play F Major!',
        why: 'Whoa—just ONE finger moved again! Am and F also share two notes (C and A).',
        targetChord: 'F',
        suggestedNotes: [60, 65, 69],
        magnetNote: 'Keep C, A · Move E ↑ F'
      },
      {
        prompt: 'Step into G (B3 · D4 · G4) to set up the return home.',
        why: 'You just played C → Am → F → G (the classic 50s ballad loop) barely moving your hand!',
        targetChord: 'G',
        suggestedNotes: [59, 62, 67],
        magnetNote: 'Tension ready for C'
      }
    ]
  },
  {
    day: 5,
    week: 1,
    title: 'Stop Jumping! Smooth Inversions in 1 Hand Position',
    duration: '6 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Voice Leading',
    bigIdea: 'An "inversion" just means stacking the same 3 notes in a closer order so you never leap across the keyboard. Professionals use inversions constantly so their chords sound rich and effortless.',
    compare: {
      labelA: 'Jumpy Root-Position Chords',
      seqA: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]],
      labelB: 'Smooth Close Inversions',
      seqB: [[60, 64, 67], [60, 65, 69], [59, 62, 67], [60, 64, 67]],
      takeaway: 'Exact same chords (C–F–G–C), totally different polish—the smooth version sounds like a real pianist!'
    },
    steps: [
      {
        prompt: 'Play C in root position (C4 · E4 · G4).',
        why: 'Keep your thumb hovering around B3/C4 for this entire loop.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'C · E · G (Home)'
      },
      {
        prompt: 'Play F right next door: keep C4, lift E→F and G→A (C4 · F4 · A4).',
        why: 'This is F in 2nd inversion. Your thumb never even leaves C!',
        targetChord: 'F',
        suggestedNotes: [60, 65, 69],
        magnetNote: 'Keep C · E↑F, G↑A'
      },
      {
        prompt: 'Play G right below: drop C→B, F→D, A→G (B3 · D4 · G4).',
        why: 'G in 1st inversion puts the B magnet right under your thumb.',
        targetChord: 'G',
        suggestedNotes: [59, 62, 67],
        magnetNote: 'B3 is 1 key below C4'
      },
      {
        prompt: 'Slide right back into C (C4 · E4 · G4).',
        why: 'Keep G anchored, let B ↑ C and D ↑ E. Silky smooth!',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Keep G · B↑C, D↑E'
      }
    ]
  },
  {
    day: 6,
    week: 1,
    title: 'The Hit-Song Loop (1–5–6–4) & Emotional Twists',
    duration: '6 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Songwriting',
    bigIdea: 'Hundreds of iconic songs (Let It Be, Someone Like You, Don\'t Stop Believin\') use C → G → Am → F. The secret is G → Am: your ear expects Home (C), but it lands on minor Am instead—a "plot twist" cadence.',
    compare: {
      labelA: 'Expected: G → C',
      seqA: [[60, 64, 67], [59, 62, 67], [60, 64, 67]],
      labelB: 'Plot Twist: G → Am',
      seqB: [[60, 64, 67], [59, 62, 67], [60, 64, 69]],
      takeaway: 'Because Am shares C and E with C Major, G → Am satisfies the B ↑ C magnet while sneaking in a bittersweet A!'
    },
    steps: [
      {
        prompt: 'Bar 1 — Home: play C (C4 · E4 · G4).',
        why: 'Confident, open start to the phrase.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: '1 (Home)'
      },
      {
        prompt: 'Bar 2 — Tension: play G (B3 · D4 · G4).',
        why: 'Notice G stays glued on top while B3 pulls upward.',
        targetChord: 'G',
        suggestedNotes: [59, 62, 67],
        magnetNote: '5 (Tension) · Keep G'
      },
      {
        prompt: 'Bar 3 — Emotional Twist: play Am (C4 · E4 · A4).',
        why: 'The "deceptive cadence"! B resolves up to C, but landing on A turns the arrival emotional.',
        targetChord: 'Am',
        suggestedNotes: [60, 64, 69],
        magnetNote: '6 (Plot twist!) · B ↑ C'
      },
      {
        prompt: 'Bar 4 — Journey: keep C & A, nudge E ↑ F for F Major!',
        why: 'Just one finger moves—leaving you poised to loop right back to C!',
        targetChord: 'F',
        suggestedNotes: [60, 65, 69],
        magnetNote: '4 (Journey) · Move only E ↑ F'
      }
    ]
  },
  {
    day: 7,
    week: 1,
    title: 'Week 1 Milestone: Build Your First Musical Story',
    duration: '6 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Milestone',
    bigIdea: 'You now know all 4 pillar chords of pop & folk (C, G, Am, F) plus Dm! Let\'s weave a full 5-chord story using inversions and hear how Dm smoothly bridges Am into G7.',
    compare: {
      labelA: 'Full Story Preview',
      seqA: [[60, 64, 67], [60, 64, 69], [57, 62, 65], [59, 62, 65, 67], [60, 64, 67]],
      labelB: 'Start Emotional (Am first)',
      seqB: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
      takeaway: 'Changing WHICH chord starts the loop transforms the same 4 chords from upbeat pop to cinematic drama!'
    },
    steps: [
      {
        prompt: 'Chapter 1 (Home): Play C.',
        why: 'Sets the bright scene.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Home (1)'
      },
      {
        prompt: 'Chapter 2 (Reflection): Move G ↑ A to play Am.',
        why: '1-finger shift into emotional reflection.',
        targetChord: 'Am',
        suggestedNotes: [60, 64, 69],
        magnetNote: 'Keep C, E · G ↑ A'
      },
      {
        prompt: 'Chapter 3 (Stepping Stone): Play Dm (D · F · A).',
        why: 'Dm shares A with Am and sets up the strongest possible runway into G7.',
        targetChord: 'Dm',
        suggestedNotes: [62, 65, 69],
        magnetNote: 'Journey (2) · Shares A'
      },
      {
        prompt: 'Chapter 4 (Magnet): Play G7 (B · D · F · G).',
        why: 'Keep D and F glued down—just swap A for B and G!',
        targetChord: 'G7',
        suggestedNotes: [59, 62, 65, 67],
        magnetNote: 'Keep D, F · Magnets armed'
      },
      {
        prompt: 'Chapter 5 (Resolution): Land smoothly back on C!',
        why: 'Week 1 complete! You understand gravity, magnets, shared notes, and inversions.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'B ↑ C · F ↓ E · Home!'
      }
    ]
  },

  // ==========================================================================
  // WEEK 2: WARMTH, JAZZ GLOW, BORROWED BLACK KEYS & NEW KEYS
  // ==========================================================================
  {
    day: 8,
    week: 2,
    title: 'Instant Warmth: 7th Chords (Lo-Fi & Neo-Soul Glow)',
    duration: '5 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Color',
    bigIdea: 'Adding one extra skip-a-key note on top of a triad gives you a 7th chord. Major 7ths sound dreamy and nostalgic; Minor 7ths sound cozy and soulful.',
    compare: {
      labelA: 'Plain Triads (F → Em → Dm → C)',
      seqA: [[53, 57, 60], [52, 55, 59], [50, 53, 57], [48, 52, 55]],
      labelB: 'Lush 7ths (Fmaj7 → Em7 → Dm7 → Cmaj7)',
      seqB: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]],
      takeaway: 'Still 100% white keys—just adding that 4th note instantly gives you lo-fi, R&B, and jazz warmth!'
    },
    steps: [
      {
        prompt: 'Play Fmaj7 (F · A · C · E).',
        why: 'Notice how E (one key below F) gives F major a floating, sunset glow.',
        targetChord: 'Fmaj7',
        suggestedNotes: [53, 57, 60, 64],
        magnetNote: 'All white keys — warm glow'
      },
      {
        prompt: 'Walk every finger down 1 white key to Em7 (E · G · B · D).',
        why: 'Exact same hand shape shifted down one step! Super cozy downward motion.',
        targetChord: 'Em7',
        suggestedNotes: [52, 55, 59, 62],
        magnetNote: 'Slide whole shape ↓ 1 white key'
      },
      {
        prompt: 'Walk down 1 more white key to Dm7 (D · F · A · C).',
        why: 'Notice how Dm7 is literally an F chord sitting on top of a D bass note!',
        targetChord: 'Dm7',
        suggestedNotes: [50, 53, 57, 60],
        magnetNote: 'Slide whole shape ↓ 1 white key'
      },
      {
        prompt: 'Land home on Cmaj7 (C · E · G · B).',
        why: 'Dreamy, peaceful landing. Try playing this slow and soft with sustain!',
        targetChord: 'Cmaj7',
        suggestedNotes: [48, 52, 55, 59],
        magnetNote: 'Dreamy Home (Imaj7)'
      }
    ]
  },
  {
    day: 9,
    week: 2,
    title: 'The Smooth Jazz Engine (Dm7 → G7 → Cmaj7)',
    duration: '6 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Jazz',
    bigIdea: 'The famous "ii–V–I" sounds like butter because of a chain of tiny half-step magnets: the C in Dm7 melts down 1 key to B in G7, and then F melts down 1 key to E in Cmaj7!',
    compare: {
      labelA: 'Hear the Butter Chain (Dm7 → G7 → Cmaj7)',
      seqA: [[50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 59, 64]],
      labelB: 'Watch Just the 2 Moving Notes (C→B, F→E)',
      seqB: [[60, 65], [59, 65], [59, 64]],
      takeaway: 'Only ONE note moves by a half-step on each chord change (C ↓ B, then F ↓ E)!'
    },
    steps: [
      {
        prompt: 'Play Dm7 (D · F · A · C).',
        why: 'Keep your eye on F and C — those are the two "guide tones" that drive the jazz magic.',
        targetChord: 'Dm7',
        suggestedNotes: [50, 53, 57, 60],
        magnetNote: 'Watch C (about to drop ↓ B)'
      },
      {
        prompt: 'Melt C ↓ B to play G7 (D · F · G · B).',
        why: 'F stayed completely still! C simply slipped down one half-step to B, arming the tritone magnet.',
        targetChord: 'G7',
        suggestedNotes: [50, 53, 55, 59],
        magnetNote: 'Keep D, F · Melt C ↓ B'
      },
      {
        prompt: 'Melt F ↓ E to land on Cmaj7 (C · E · G · B).',
        why: 'Now B stays completely still while F slips down one half-step to E! That is the secret of jazz piano.',
        targetChord: 'Cmaj7',
        suggestedNotes: [48, 52, 55, 59],
        magnetNote: 'Keep G, B · Melt F ↓ E'
      }
    ]
  },
  {
    day: 10,
    week: 2,
    title: 'Stealing 1 Black Key: The Bittersweet Move (F → Fm → C)',
    duration: '5 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Emotion',
    bigIdea: 'Want instant movie-score nostalgia? Play F Major (all white keys), then steal ONE black key (Ab) to turn it into F Minor. That creates a melting line: A → Ab → G right back into C.',
    compare: {
      labelA: 'Standard: C → F → C',
      seqA: [[60, 64, 67], [60, 65, 69], [60, 64, 67]],
      labelB: 'Bittersweet: C → F → Fm → C',
      seqB: [[60, 64, 67], [60, 65, 69], [60, 65, 68], [60, 64, 67]],
      takeaway: 'Listen to the top note sing A → Ab → G! Beatles ballads, Disney endings, and Oasis love this trick.'
    },
    steps: [
      {
        prompt: 'Start at Home: play C (C4 · E4 · G4).',
        why: 'Establishes sunny all-white-key expectations.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Top note: G'
      },
      {
        prompt: 'Lift to F Major (C4 · F4 · A4).',
        why: 'Bright Journey chord — top note climbs up to A.',
        targetChord: 'F',
        suggestedNotes: [60, 65, 69],
        magnetNote: 'Top note climbs to A'
      },
      {
        prompt: 'Steal the black key! Drop ONLY A → Ab for F Minor (C4 · F4 · Ab4).',
        why: 'Instant chills! Ab is borrowed from C minor and sits 1 half-step above G, aching to fall.',
        targetChord: 'Fm',
        suggestedNotes: [60, 65, 68],
        magnetNote: 'Steal Ab! (A ↓ Ab)'
      },
      {
        prompt: 'Let Ab melt 1 half-step down to G, landing back on C!',
        why: 'A → Ab → G! Now whenever you hear that nostalgic ache in a song, you\'ll recognize the borrowed iv chord immediately.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Ab ↓ G · F ↓ E → Home!'
      }
    ]
  },
  {
    day: 11,
    week: 2,
    title: 'Mini-Homes: Borrow a Magnet for Any Chord (E7 → Am)',
    duration: '6 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Spice',
    bigIdea: 'Remember how G7 pulls into C? You can put a temporary magnet in front of ANY chord! Normally E in C Major is minor (Em). Raise G → G# (E7) and suddenly G# acts as a magnet pulling straight into Am!',
    compare: {
      labelA: 'Gentle: C → Em → Am',
      seqA: [[60, 64, 67], [59, 64, 67], [60, 64, 69]],
      labelB: 'Passionate: C → E7 → Am',
      seqB: [[60, 64, 67], [59, 62, 64, 68], [60, 64, 69]],
      takeaway: 'That single black key (G#) gives you the dramatic pull heard in "Creep", "Yesterday", and "Georgia on My Mind".'
    },
    steps: [
      {
        prompt: 'Start on C (C4 · E4 · G4).',
        why: 'Normal bright Home chord.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Watch G (about to lift ↑ G#)'
      },
      {
        prompt: 'Play E7 (B3 · D4 · E4 · G#4) — lift G up to the black key G#!',
        why: 'G# sits 1 half-step below A. Your ear immediately craves Am like a mini-home!',
        targetChord: 'E7',
        suggestedNotes: [59, 62, 64, 68],
        magnetNote: 'Magnet: G# wants ↑ A!'
      },
      {
        prompt: 'Snap G# ↑ A to land passionately on Am (C4 · E4 · A4).',
        why: 'Boom! Theory books call E7 a "secondary dominant (V7/vi)"—now you know it is just a borrowed magnet for Am.',
        targetChord: 'Am',
        suggestedNotes: [60, 64, 69],
        magnetNote: 'G# ↑ A · B ↑ C!'
      },
      {
        prompt: 'Bonus magnet! Play A7 (A3 · C#4 · E4 · G4) to pull into Dm7.',
        why: 'Raising C → C# creates a brand-new magnet pointing straight into D!',
        targetChord: 'A7',
        suggestedNotes: [57, 61, 64, 67],
        magnetNote: 'Magnet: C# wants ↑ D!'
      },
      {
        prompt: 'Snap C# ↑ D into Dm7 (A3 · C4 · D4 · F4).',
        why: 'You just unlocked the secret behind 90% of "weird outside chords" in Beatles, jazz, and pop charts!',
        targetChord: 'Dm7',
        suggestedNotes: [57, 60, 62, 65],
        magnetNote: 'C# ↑ D · G ↓ F!'
      }
    ]
  },
  {
    day: 12,
    week: 2,
    title: 'Suspended Chords & Ballad Sparkle (sus4, sus2, add9)',
    duration: '5 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Texture',
    bigIdea: 'Want your piano chords to sound modern and cinematic instead of blocky? Temporarily replace the middle note (3rd) with its neighbor (4th = sus4, or 2nd = sus2) to create floating anticipation.',
    compare: {
      labelA: 'Static C Chord',
      seqA: [[60, 64, 67], [60, 64, 67]],
      labelB: 'Floating Csus4 → C → Cadd9',
      seqB: [[60, 65, 67], [60, 64, 67], [60, 62, 64, 67]],
      takeaway: 'Csus4 holds its breath on F, then exhales down 1 half-step to E. Cadd9 adds D for instant Coldplay/Adele sparkle.'
    },
    steps: [
      {
        prompt: 'Play Csus4 (C · F · G) — replace E with F.',
        why: 'Without E, the chord feels suspended in mid-air—neither major nor minor yet.',
        targetChord: 'Csus4',
        suggestedNotes: [60, 65, 67],
        magnetNote: 'F wants to exhale ↓ E'
      },
      {
        prompt: 'Exhale! Drop F ↓ E to resolve into C (C · E · G).',
        why: 'Hear that gentle sigh? This 1-finger move turns plain held chords into expressive piano playing.',
        targetChord: 'C',
        suggestedNotes: [60, 64, 67],
        magnetNote: 'Keep C, G · F ↓ E'
      },
      {
        prompt: 'Add sparkle: press D alongside C · E · G to play Cadd9!',
        why: 'Adding the 2nd (called "add9") gives a shimmering, modern pop-ballad texture.',
        targetChord: 'Cadd9',
        suggestedNotes: [60, 62, 64, 67],
        magnetNote: 'C · D · E · G sparkle'
      }
    ]
  },
  {
    day: 13,
    week: 2,
    title: 'New Keys Without Relearning: G Major & F Major',
    duration: '6 min',
    key: { root: 7, mode: 'maj' },
    tag: 'Transposing',
    bigIdea: 'Because you learned in NUMBERS (Home 1, Tension 5, Emotional 6, Journey 4), moving to a new key is easy! G Major uses just ONE black key (F#); F Major uses just ONE black key (Bb).',
    compare: {
      labelA: '1–5–6–4 in C (All white keys)',
      seqA: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
      labelB: 'Exact Same 1–5–6–4 in G (Only F#)',
      seqB: [[55, 59, 62], [50, 54, 57], [52, 55, 59], [48, 52, 55]],
      takeaway: 'Your ears recognize the exact same emotional story—just pitched higher or lower for a singer\'s voice!'
    },
    steps: [
      {
        prompt: 'Key of G — Home (1): Play G (G · B · D).',
        why: 'G is now your new ground floor.',
        targetChord: 'G',
        suggestedNotes: [55, 59, 62],
        magnetNote: '1 in G Major'
      },
      {
        prompt: 'Key of G — Tension (5): Play D (D · F# · A) using that 1 black key F#!',
        why: 'F# sits 1 half-step below G—it is the exact same upward magnet B was in C Major!',
        targetChord: 'D',
        suggestedNotes: [50, 54, 57],
        magnetNote: '5 in G · F# wants ↑ G!'
      },
      {
        prompt: 'Key of G — Emotional (6): Play Em (E · G · B).',
        why: 'Plot twist cadence again! F# resolves up to G while landing on minor Em.',
        targetChord: 'Em',
        suggestedNotes: [52, 55, 59],
        magnetNote: '6 in G · Shares G & B'
      },
      {
        prompt: 'Key of G — Journey (4): Play C (C · E · G).',
        why: 'Notice C isn\'t Home anymore here—in the key of G, C has the open "Journey (4)" feel!',
        targetChord: 'C',
        suggestedNotes: [48, 52, 55],
        magnetNote: '4 in G · Move only B ↑ C'
      }
    ]
  },
  {
    day: 14,
    week: 2,
    title: 'Graduation: Upgrade a Basic Loop Like a Pro',
    duration: '7 min',
    key: { root: 0, mode: 'maj' },
    tag: 'Graduation',
    bigIdea: 'Let\'s combine everything from Weeks 1 & 2! Take a plain C → G → Am → F loop and reharmonize it live using warm 7ths, a mini-home E7 magnet, and a bittersweet borrowed Fm ending.',
    compare: {
      labelA: 'Basic: C → G → Am → F → C',
      seqA: [[60, 64, 67], [59, 62, 67], [60, 64, 69], [60, 65, 69], [60, 64, 67]],
      labelB: 'Upgraded: Cmaj7 → E7 → Am7 → Fmaj7 → Fm → Cmaj7',
      seqB: [[60, 64, 67, 71], [59, 62, 64, 68], [60, 64, 67, 69], [60, 64, 65, 69], [60, 65, 68], [60, 64, 67, 71]],
      takeaway: 'Every single upgrade uses a rule you now actually understand—no guesswork, no blind memorization!'
    },
    steps: [
      {
        prompt: '1. Warm Home: Play Cmaj7 (C · E · G · B).',
        why: 'Upgraded from plain C with a dreamy major 7th.',
        targetChord: 'Cmaj7',
        suggestedNotes: [60, 64, 67, 71],
        magnetNote: 'Day 8: Warm 7th glow'
      },
      {
        prompt: '2. Borrowed Magnet: Play E7 (B · D · E · G#).',
        why: 'Swaps G for a dramatic E7 magnet pulling straight into Am7.',
        targetChord: 'E7',
        suggestedNotes: [59, 62, 64, 68],
        magnetNote: 'Day 11: G# pulls ↑ A'
      },
      {
        prompt: '3. Soulful Landing: Play Am7 (A · C · E · G).',
        why: 'G# snaps up to A while C and E anchor the warm minor 7th.',
        targetChord: 'Am7',
        suggestedNotes: [57, 60, 64, 67],
        magnetNote: 'Day 4 + 8: G# ↑ A + 7th glow'
      },
      {
        prompt: '4. Open Journey: Play Fmaj7 (F · A · C · E).',
        why: 'Keeps A, C, and E completely glued down—only the bass note moves!',
        targetChord: 'Fmaj7',
        suggestedNotes: [53, 57, 60, 64],
        magnetNote: 'Day 5: Keep A, C, E · Move G ↓ F'
      },
      {
        prompt: '5. Bittersweet Ache: Drop A → Ab for Fm (C · F · Ab).',
        why: 'Stealing that 1 black key sets up the iconic falling line A → Ab → G.',
        targetChord: 'Fm',
        suggestedNotes: [60, 65, 68],
        magnetNote: 'Day 10: Borrowed iv ache'
      },
      {
        prompt: '6. Final Glow: Melt Ab ↓ G back home to Cmaj7!',
        why: 'Congratulations—you finished the 2-Week Coach! Next, upload any chord sheet or MP3 in the tabs above to turn your favorite songs into lessons.',
        targetChord: 'Cmaj7',
        suggestedNotes: [60, 64, 67, 71],
        magnetNote: 'Ab ↓ G · Graduated!'
      }
    ]
  }
];
