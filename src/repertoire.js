// ============================================================================
// KeySense Public-Domain Classical Repertoire, .mid Parser & Practice Engine
// Pure zero-DOM module (safe in Node ESM unit tests & single-IIFE browser build)
// ============================================================================

const REP_NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

function repClamp(val, min, max, fallback = min) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function repRound(val, decimals = 4) {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function repMidiLabel(midi) {
  const m = Math.round(midi);
  const oct = Math.floor(m / 12) - 1;
  return `${REP_NOTE_NAMES[((m % 12) + 12) % 12]}${oct}`;
}

function repMakeFourBarSections(totalBars) {
  const bars = Math.min(512, Math.max(1, Math.round(totalBars)));
  const sections = [];
  for (let start = 1; start <= bars; start += 4) {
    const end = Math.min(bars, start + 3);
    sections.push({
      id: `bars-${start}-${end}`,
      label: start === end ? `Bar ${start}` : `Bars ${start}–${end}`,
      startBar: start,
      endBar: end,
    });
  }
  return sections;
}

// Compact score builder: each bar spec is { rh: [[midi, offsetInBar, dur, vel?, finger?], ...], lh: [...] }
function repBuildScoreFromBars(bars, beatsPerMeasure, defaultRhVel = 86, defaultLhVel = 66) {
  const notes = [];
  bars.forEach((barObj, idx) => {
    const barNum = idx + 1;
    const barStartBeat = idx * beatsPerMeasure;
    const pushHand = (list, hand, defVel) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        const midi = Math.round(repClamp(item[0], 21, 108, 60));
        const off = Math.max(0, Number(item[1]) || 0);
        const dur = repClamp(item[2], 0.125, 16, 0.5);
        const vel = Math.round(repClamp(item[3] !== undefined ? item[3] : defVel, 25, 118, defVel));
        const noteObj = {
          midi,
          beat: repRound(barStartBeat + off, 4),
          dur: repRound(dur, 4),
          vel,
          hand,
          bar: barNum,
        };
        if (item[4] !== undefined && Number.isInteger(item[4]) && item[4] >= 1 && item[4] <= 5) {
          noteObj.finger = item[4];
        }
        if (item[5]) {
          noteObj.staccato = true;
        }
        notes.push(noteObj);
      }
    };
    pushHand(barObj.rh, 'rh', defaultRhVel);
    pushHand(barObj.lh, 'lh', defaultLhVel);
  });
  notes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
  return notes;
}

// ----------------------------------------------------------------------------
// 1. Alexander Reinagle — Allegretto (Op. 1, No. 1, C Major, 4/4, 16 bars)
// Bright 5-finger RH melody over steady LH half-note / broken bass
// ----------------------------------------------------------------------------
const REP_REINAGLE_BARS = [
  // Bars 1-4: Opening C Major 5-finger phrase (C-E-G-E | D-F-E-C | D-E-F-D | E-D-C)
  { rh: [[64,0,1,84],[67,1,1,88],[65,2,1,84],[62,3,1,82]], lh: [[48,0,2,64],[55,2,2,62]] },
  { rh: [[64,0,1,84],[60,1,1,82],[62,2,1,84],[67,3,1,86]], lh: [[48,0,2,64],[55,2,2,62]] },
  { rh: [[65,0,1,86],[64,1,1,84],[62,2,1,82],[60,3,1,80]], lh: [[53,0,2,64],[55,2,2,62]] },
  { rh: [[62,0,2,84],[67,2,2,82]], lh: [[55,0,2,64],[47,2,2,60]] },
  // Bars 5-8: Answering phrase settling cleanly to C Major
  { rh: [[64,0,1,86],[67,1,1,90],[65,2,1,86],[62,3,1,82]], lh: [[48,0,2,64],[55,2,2,62]] },
  { rh: [[64,0,1,86],[65,1,1,88],[67,2,2,90]], lh: [[48,0,2,64],[52,2,2,62]] },
  { rh: [[65,0,1,86],[64,1,1,84],[62,2,1,82],[62,3,1,80]], lh: [[53,0,2,64],[55,2,2,64]] },
  { rh: [[60,0,4,82]], lh: [[48,0,2,64],[52,0,2,58],[48,2,2,60]] },
  // Bars 9-12: Gentle scalar contrast with light LH alberti motion
  { rh: [[62,0,1,82],[64,1,1,84],[65,2,1,86],[62,3,1,84]], lh: [[55,0,1,60],[59,1,1,58],[55,2,1,60],[59,3,1,58]] },
  { rh: [[64,0,1,86],[65,1,1,88],[67,2,2,90]], lh: [[48,0,1,62],[55,1,1,58],[52,2,1,60],[55,3,1,58]] },
  { rh: [[65,0,1,86],[67,1,1,88],[65,2,1,84],[64,3,1,82]], lh: [[53,0,1,62],[57,1,1,58],[55,2,1,60],[59,3,1,58]] },
  { rh: [[62,0,2,84],[67,2,2,80]], lh: [[55,0,2,64],[50,2,2,60]] },
  // Bars 13-16: Bright reprise and peaceful C Major close
  { rh: [[64,0,1,86],[67,1,1,90],[65,2,1,86],[62,3,1,82]], lh: [[48,0,2,64],[55,2,2,62]] },
  { rh: [[64,0,1,86],[60,1,1,82],[65,2,1,88],[64,3,1,86]], lh: [[48,0,2,64],[53,2,2,64]] },
  { rh: [[62,0,1,84],[64,1,1,82],[62,2,1,84],[59,3,1,80]], lh: [[55,0,2,64],[55,2,2,62]] },
  { rh: [[60,0,4,84]], lh: [[48,0,4,66],[55,0,4,60]] },
];

// ----------------------------------------------------------------------------
// 2. Christian Petzold / J.S. Bach — Minuet in G Major (BWV Anh. 114, 3/4, 16 bars)
// Authentic A section (Bars 1-16) from the Notebook for Anna Magdalena Bach
// ----------------------------------------------------------------------------
const REP_BACH_MINUET_BARS = [
  // Bars 1-4
  { rh: [[74,0,1,88],[67,1,0.5,82],[69,1.5,0.5,84],[71,2,0.5,86],[72,2.5,0.5,88]], lh: [[55,0,2,66],[59,0,2,62],[57,2,1,64]] },
  { rh: [[74,0,1,88],[67,1,1,82],[67,2,1,82]], lh: [[59,0,3,66]] },
  { rh: [[76,0,1,90],[72,1,0.5,84],[74,1.5,0.5,86],[76,2,0.5,88],[78,2.5,0.5,90]], lh: [[60,0,3,66]] },
  { rh: [[79,0,1,92],[67,1,1,82],[67,2,1,82]], lh: [[59,0,3,66]] },
  // Bars 5-8
  { rh: [[72,0,1,88],[74,1,0.5,86],[72,1.5,0.5,84],[71,2,0.5,84],[69,2.5,0.5,82]], lh: [[57,0,3,66]] },
  { rh: [[71,0,1,86],[72,1,0.5,84],[71,1.5,0.5,82],[69,2,0.5,82],[67,2.5,0.5,80]], lh: [[55,0,3,66]] },
  { rh: [[66,0,1,84],[67,1,0.5,82],[69,1.5,0.5,84],[71,2,0.5,86],[67,2.5,0.5,82]], lh: [[50,0,2,66],[55,2,1,64]] },
  { rh: [[69,0,3,86]], lh: [[50,0,1,66],[62,1,0.5,64],[60,1.5,0.5,64],[59,2,0.5,62],[57,2.5,0.5,62]] },
  // Bars 9-12 (Reprise of opening motif)
  { rh: [[74,0,1,88],[67,1,0.5,82],[69,1.5,0.5,84],[71,2,0.5,86],[72,2.5,0.5,88]], lh: [[55,0,2,66],[59,0,2,62],[57,2,1,64]] },
  { rh: [[74,0,1,88],[67,1,1,82],[67,2,1,82]], lh: [[59,0,3,66]] },
  { rh: [[76,0,1,90],[72,1,0.5,84],[74,1.5,0.5,86],[76,2,0.5,88],[78,2.5,0.5,90]], lh: [[60,0,3,66]] },
  { rh: [[79,0,1,92],[67,1,1,82],[67,2,1,82]], lh: [[59,0,3,66]] },
  // Bars 13-16 (Authentic cadence in G Major)
  { rh: [[72,0,1,88],[74,1,0.5,86],[72,1.5,0.5,84],[71,2,0.5,84],[69,2.5,0.5,82]], lh: [[57,0,3,66]] },
  { rh: [[71,0,1,86],[72,1,0.5,84],[71,1.5,0.5,82],[69,2,0.5,82],[67,2.5,0.5,80]], lh: [[55,0,3,66]] },
  { rh: [[69,0,1,86],[71,1,0.5,84],[69,1.5,0.5,84],[67,2,0.5,82],[66,2.5,0.5,84]], lh: [[48,0,1,66],[50,1,2,66]] },
  { rh: [[67,0,3,86]], lh: [[55,0,2,68],[43,2,1,64]] },
];

// ----------------------------------------------------------------------------
// 3. Friedrich Burgmüller — La Candeur (Op. 100, No. 1, C Major, 4/4, 16 bars)
// Lyrical legato phrasing, expressive dynamic swells, and warm LH chords
// ----------------------------------------------------------------------------
const REP_LA_CANDEUR_BARS = [
  // Bars 1-4: Sincere opening arch (p -> mf -> p)
  { rh: [[60,0,0.5,72],[62,0.5,0.5,74],[64,1,0.5,76],[65,1.5,0.5,78],[67,2,0.5,82],[69,2.5,0.5,84],[67,3,0.5,80],[65,3.5,0.5,78]], lh: [[48,0,1.5,58],[52,0,1.5,56],[55,0,1.5,56],[48,2,1.5,58],[52,2,1.5,56],[55,2,1.5,56]] },
  { rh: [[64,0,0.5,78],[65,0.5,0.5,80],[67,1,0.5,84],[69,1.5,0.5,86],[67,2,1,84],[67,3,1,80]], lh: [[48,0,1.5,58],[55,0,1.5,56],[50,2,1.5,60],[55,2,1.5,58]] },
  { rh: [[69,0,0.5,88],[67,0.5,0.5,86],[65,1,0.5,84],[64,1.5,0.5,82],[65,2,0.5,84],[67,2.5,0.5,86],[65,3,0.5,82],[64,3.5,0.5,78]], lh: [[53,0,2,62],[57,0,2,58],[50,2,2,60],[57,2,2,58]] },
  { rh: [[62,0,1.5,76],[64,1.5,0.5,74],[62,2,2,70]], lh: [[55,0,2,60],[59,0,2,56],[55,2,2,56]] },
  // Bars 5-8: Blooming up to C5 peak and serene half-cadence
  { rh: [[60,0,0.5,74],[62,0.5,0.5,76],[64,1,0.5,78],[65,1.5,0.5,82],[67,2,0.5,86],[69,2.5,0.5,88],[71,3,0.5,92],[72,3.5,0.5,94]], lh: [[48,0,2,60],[52,0,2,56],[55,2,2,60],[59,2,2,56]] },
  { rh: [[72,0,1,94],[71,1,0.5,90],[69,1.5,0.5,88],[67,2,1,86],[64,3,1,82]], lh: [[53,0,2,64],[57,0,2,60],[48,2,2,60],[55,2,2,56]] },
  { rh: [[65,0,0.5,84],[64,0.5,0.5,82],[62,1,0.5,80],[60,1.5,0.5,78],[62,2,1,80],[67,3,1,78]], lh: [[50,0,2,62],[53,0,2,58],[55,2,2,62],[59,2,2,58]] },
  { rh: [[60,0,3,76],[67,3,1,74]], lh: [[48,0,3,62],[52,0,3,58],[55,0,3,58]] },
  // Bars 9-12: Warm expressive middle swell (F -> C/E -> Dm7 -> G7)
  { rh: [[69,0,1,86],[72,1,0.5,90],[71,1.5,0.5,88],[69,2,1,86],[65,3,1,82]], lh: [[53,0,2,62],[57,0,2,58],[60,2,2,60]] },
  { rh: [[67,0,1,84],[72,1,0.5,88],[69,1.5,0.5,86],[67,2,1,84],[64,3,1,80]], lh: [[52,0,2,60],[55,0,2,56],[60,2,2,58]] },
  { rh: [[65,0,0.5,84],[67,0.5,0.5,86],[69,1,0.5,90],[65,1.5,0.5,86],[64,2,1,84],[62,3,1,80]], lh: [[50,0,2,62],[57,0,2,58],[55,2,2,62],[59,2,2,58]] },
  { rh: [[67,0,1.5,86],[65,1.5,0.5,82],[64,2,1,78],[62,3,1,74]], lh: [[55,0,2,62],[59,0,2,58],[53,2,2,60],[55,2,2,56]] },
  // Bars 13-16: Tender return & diminuendo cadence in C Major
  { rh: [[60,0,0.5,74],[62,0.5,0.5,76],[64,1,0.5,78],[65,1.5,0.5,80],[67,2,0.5,84],[69,2.5,0.5,86],[67,3,0.5,82],[65,3.5,0.5,78]], lh: [[48,0,2,60],[52,0,2,56],[55,2,2,58]] },
  { rh: [[64,0,0.5,80],[67,0.5,0.5,84],[72,1,1,90],[69,2,1,84],[65,3,1,80]], lh: [[48,0,2,60],[55,0,2,56],[53,2,2,62],[57,2,2,58]] },
  { rh: [[64,0,1,80],[62,1,0.5,78],[64,1.5,0.5,78],[65,2,1,80],[62,3,1,76]], lh: [[55,0,2,60],[59,0,2,56],[53,2,2,58],[55,2,2,56]] },
  { rh: [[60,0,4,72]], lh: [[48,0,4,60],[52,0,4,56],[55,0,4,56]] },
];

const REP_LA_CANDEUR_PEDAL = [
  { beat: 0, value: 112 }, { beat: 8, value: 0 }, { beat: 8.2, value: 112 },
  { beat: 16, value: 0 }, { beat: 16.2, value: 112 }, { beat: 28, value: 0 },
  { beat: 32, value: 112 }, { beat: 40, value: 0 }, { beat: 48, value: 112 },
  { beat: 60, value: 0 }, { beat: 60.2, value: 108 }, { beat: 63.8, value: 0 },
];

// ----------------------------------------------------------------------------
// 4. Friedrich Burgmüller — Arabesque (Op. 100, No. 2, A Minor, 2/4, 16 bars)
// Crisp staccato LH Am/E7 pulse + agile RH 16th-note runs (A4-B4-C5-B4-A4 motif)
// ----------------------------------------------------------------------------
const REP_ARABESQUE_BARS = [
  // Bars 1-4: Iconic staccato intro vamp (Bars 1-2) + RH 16th-note Arabesque motif (Bars 3-4)
  { rh: [], lh: [[45,0,0.3,68],[52,0.5,0.3,62],[57,0.5,0.3,62],[60,0.5,0.3,62],[45,1,0.3,66],[52,1.5,0.3,60],[57,1.5,0.3,60],[60,1.5,0.3,60]] },
  { rh: [], lh: [[45,0,0.3,68],[52,0.5,0.3,62],[57,0.5,0.3,62],[60,0.5,0.3,62],[45,1,0.3,66],[52,1.5,0.3,60],[57,1.5,0.3,60],[60,1.5,0.3,60]] },
  { rh: [[69,0,0.25,88],[71,0.25,0.25,86],[72,0.5,0.25,90],[71,0.75,0.25,86],[69,1,0.4,88],[76,1.5,0.35,94]], lh: [[45,0,0.35,68],[52,1,0.35,62],[57,1,0.35,62],[60,1,0.35,62]] },
  { rh: [[69,0,0.25,88],[71,0.25,0.25,86],[72,0.5,0.25,90],[71,0.75,0.25,86],[69,1,0.4,88],[76,1.5,0.35,94]], lh: [[45,0,0.35,68],[52,1,0.35,62],[57,1,0.35,62],[60,1,0.35,62]] },
  // Bars 5-8: Rising run to E5/F5 + crisp harmonic-minor E7 -> Am cadence
  { rh: [[69,0,0.25,90],[71,0.25,0.25,90],[72,0.5,0.25,92],[74,0.75,0.25,94],[76,1,0.4,96],[76,1.5,0.35,96]], lh: [[45,0,0.35,68],[57,1,0.35,64],[60,1,0.35,64]] },
  { rh: [[77,0,0.4,94],[74,0.5,0.4,90],[71,1,0.4,88],[68,1.5,0.4,90]], lh: [[50,0,0.4,68],[53,0,0.4,64],[52,1,0.4,70],[56,1,0.4,66]] },
  { rh: [[69,0,0.25,90],[71,0.25,0.25,88],[72,0.5,0.25,90],[71,0.75,0.25,86],[69,1,0.4,86],[64,1.5,0.35,84]], lh: [[45,0,0.4,68],[52,1,0.4,62],[57,1,0.4,62]] },
  { rh: [[69,0,1.2,88]], lh: [[45,0,0.4,70],[52,0.5,0.35,64],[57,0.5,0.35,64],[45,1,0.4,66]] },
  // Bars 9-12: Bright C Major / G7 contrast & agile descending 16ths
  { rh: [[72,0,0.25,86],[74,0.25,0.25,88],[76,0.5,0.25,90],[74,0.75,0.25,88],[72,1,0.4,88],[79,1.5,0.35,92]], lh: [[48,0,0.35,66],[55,1,0.35,62],[60,1,0.35,62]] },
  { rh: [[77,0,0.25,88],[76,0.25,0.25,86],[74,0.5,0.25,86],[72,0.75,0.25,84],[71,1,0.4,86],[67,1.5,0.35,84]], lh: [[43,0,0.35,66],[55,1,0.35,62],[59,1,0.35,62]] },
  { rh: [[76,0,0.25,90],[74,0.25,0.25,88],[72,0.5,0.25,88],[71,0.75,0.25,86],[69,1,0.4,88],[64,1.5,0.35,84]], lh: [[45,0,0.35,68],[52,1,0.35,64],[57,1,0.35,64]] },
  { rh: [[68,0,0.4,90],[71,0.5,0.4,92],[76,1,0.8,94]], lh: [[40,0,0.4,70],[52,0.5,0.35,64],[56,0.5,0.35,64],[59,1,0.4,66]] },
  // Bars 13-16: Energetic reprise & crisp staccato Am finale
  { rh: [[69,0,0.25,90],[71,0.25,0.25,88],[72,0.5,0.25,92],[71,0.75,0.25,88],[69,1,0.4,90],[76,1.5,0.35,96]], lh: [[45,0,0.35,70],[52,1,0.35,64],[57,1,0.35,64],[60,1,0.35,64]] },
  { rh: [[77,0,0.25,94],[76,0.25,0.25,92],[74,0.5,0.25,90],[72,0.75,0.25,88],[71,1,0.4,90],[69,1.5,0.35,88]], lh: [[50,0,0.35,68],[53,0,0.35,64],[57,1,0.35,64]] },
  { rh: [[68,0,0.25,90],[69,0.25,0.25,90],[71,0.5,0.25,92],[68,0.75,0.25,90],[76,1,0.4,96],[71,1.5,0.35,92]], lh: [[40,0,0.35,70],[52,1,0.35,66],[56,1,0.35,66],[59,1,0.35,66]] },
  { rh: [[69,0,0.4,94],[72,0,0.4,90],[76,0,0.4,94],[69,1,0.5,96]], lh: [[45,0,0.4,74],[52,0,0.4,68],[45,1,0.5,76]] },
];

export const REPERTOIRE_PIECES = [
  {
    id: 'reinagle_op1_no1',
    title: 'Allegretto (Op. 1, No. 1)',
    composer: 'Alexander Reinagle',
    level: 1,
    unitId: 'L1U6',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 100,
    beatsPerMeasure: 4,
    totalBars: 16,
    source: 'curated',
    audiateCue: 'Hear the bright, singing 5-finger melody glide over warm, unhurried C–G bass notes.',
    sections: repMakeFourBarSections(16),
    notes: repBuildScoreFromBars(REP_REINAGLE_BARS, 4, 86, 63),
    pedalEvents: [],
  },
  {
    id: 'bach_minuet_g',
    title: 'Minuet in G Major (BWV Anh. 114)',
    composer: 'Christian Petzold / J.S. Bach',
    level: 2,
    unitId: 'L2U6',
    key: { root: 7, mode: 'maj', label: 'G Major' },
    bpm: 108,
    beatsPerMeasure: 3,
    totalBars: 16,
    source: 'curated',
    audiateCue: 'Listen to two graceful voices dancing in 3/4: bright singing right hand answered by poised Baroque bass.',
    sections: repMakeFourBarSections(16),
    notes: repBuildScoreFromBars(REP_BACH_MINUET_BARS, 3, 86, 65),
    pedalEvents: [],
  },
  {
    id: 'burgmuller_la_candeur',
    title: 'La Candeur (Op. 100, No. 1)',
    composer: 'Friedrich Burgmüller',
    level: 3,
    unitId: 'L3U6',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 104,
    beatsPerMeasure: 4,
    totalBars: 16,
    source: 'curated',
    audiateCue: 'Shape each 4-bar arch like a lyrical breath: bloom softly toward the phrase crest, then taper tenderly.',
    sections: repMakeFourBarSections(16),
    notes: repBuildScoreFromBars(REP_LA_CANDEUR_BARS, 4, 82, 59),
    pedalEvents: REP_LA_CANDEUR_PEDAL,
  },
  {
    id: 'burgmuller_arabesque',
    title: 'Arabesque (Op. 100, No. 2)',
    composer: 'Friedrich Burgmüller',
    level: 4,
    unitId: 'L4U4',
    key: { root: 9, mode: 'min', label: 'A Minor' },
    bpm: 112,
    beatsPerMeasure: 2,
    timeSig: '2/4',
    totalBars: 16,
    source: 'curated',
    audiateCue: 'Feel the crisp, springy pizzicato pulse in the left hand launching sparkling 16th-note motifs above.',
    sections: repMakeFourBarSections(16),
    notes: repBuildScoreFromBars(REP_ARABESQUE_BARS, 2, 90, 66),
    pedalEvents: [],
  },
  // --------------------------------------------------------------------------
  // 5. Midnight 12-Bar Blues in C (4/4, 12 bars, Walking Boogie LH + Blue-Note RH)
  // --------------------------------------------------------------------------
  {
    id: 'midnight_blues_c',
    title: 'Midnight 12-Bar Blues in C',
    composer: 'KeySense Blues Studio',
    level: 3,
    unitId: 'L3U2',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 96,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 12,
    source: 'curated',
    audiateCue: 'Feel the relaxed walking boogie bass in the left hand while the right hand sings blue-note Eb → E slides.',
    sections: repMakeFourBarSections(12),
    notes: repBuildScoreFromBars([
      // Bars 1-4: I7 (C7) Groove
      { rh: [[67,0,1,86,3],[63,1,0.5,84,2],[64,1.5,1.5,88,3],[60,3,1,84,1]], lh: [[48,0,1,68,5],[52,1,1,64,3],[55,2,1,66,2],[57,3,1,64,1]] },
      { rh: [[63,0,0.5,84,2],[64,0.5,1.5,88,3],[67,2,1,88,4],[70,3,1,90,5]], lh: [[58,0,1,68,1],[57,1,1,64,2],[55,2,1,66,3],[52,3,1,64,4]] },
      { rh: [[72,0,1.5,92,5],[70,1.5,0.5,86,4],[67,2,1,86,3],[64,3,1,84,2]], lh: [[48,0,1,68,5],[52,1,1,64,3],[55,2,1,66,2],[57,3,1,64,1]] },
      { rh: [[63,0,0.5,84,2],[64,0.5,1.5,86,3],[60,2,2,84,1]], lh: [[58,0,1,68,1],[57,1,1,64,2],[55,2,1,66,3],[52,3,1,64,4]] },
      // Bars 5-8: IV7 (F7) -> I7 (C7)
      { rh: [[65,0,1,88,1],[68,1,0.5,86,2],[69,1.5,1.5,90,3],[72,3,1,92,5]], lh: [[41,0,1,68,5],[45,1,1,64,3],[48,2,1,66,2],[50,3,1,64,1]] },
      { rh: [[70,0,1.5,90,4],[69,1.5,0.5,86,3],[65,2,2,86,1]], lh: [[51,0,1,68,1],[50,1,1,64,2],[48,2,1,66,3],[45,3,1,64,4]] },
      { rh: [[67,0,1,88,3],[63,1,0.5,84,2],[64,1.5,1.5,88,3],[60,3,1,84,1]], lh: [[48,0,1,68,5],[52,1,1,64,3],[55,2,1,66,2],[57,3,1,64,1]] },
      { rh: [[67,0,1,88,3],[70,1,1,90,4],[72,2,2,92,5]], lh: [[58,0,1,68,1],[57,1,1,64,2],[55,2,1,66,3],[52,3,1,64,4]] },
      // Bars 9-12: V7 (G7) -> IV7 (F7) -> I7 (C7) -> V7 Turnaround
      { rh: [[71,0,1,92,4],[74,1,1,94,5],[71,2,1,88,4],[67,3,1,86,2]], lh: [[43,0,1,70,5],[47,1,1,66,3],[50,2,1,66,2],[53,3,1,68,1]] },
      { rh: [[69,0,1,90,3],[72,1,1,92,5],[69,2,1,86,3],[65,3,1,84,1]], lh: [[41,0,1,70,5],[45,1,1,66,3],[48,2,1,66,2],[51,3,1,68,1]] },
      { rh: [[63,0,0.5,86,2],[64,0.5,1,88,3],[67,1.5,0.5,88,4],[60,2,2,86,1]], lh: [[48,0,1,70,5],[52,1,1,66,3],[55,2,1,66,2],[58,3,1,66,1]] },
      { rh: [[64,0,1,86,2],[67,0,1,86,4],[70,0,1,88,5],[65,2,2,88,2],[71,2,2,90,5]], lh: [[48,0,2,70,5],[43,2,2,72,5]] },
    ], 4, 88, 66),
    pedalEvents: [],
  },
  // --------------------------------------------------------------------------
  // 6. Ludwig van Beethoven — Für Elise (WoO 59, Theme A, A Minor, 3/4, 16 bars)
  // Public-domain iconic motif + flowing broken-chord LH arpeggios with fingerings
  // --------------------------------------------------------------------------
  {
    id: 'beethoven_fur_elise',
    title: 'Für Elise (Theme A, WoO 59)',
    composer: 'Ludwig van Beethoven',
    level: 3,
    unitId: 'L3U5',
    key: { root: 9, mode: 'min', label: 'A Minor' },
    bpm: 108,
    beatsPerMeasure: 3,
    timeSig: '3/4',
    totalBars: 16,
    source: 'curated',
    audiateCue: 'Let the silky E–D♯–E motif float lightly above the rolling left-hand A–E–A and E–E–G♯ arpeggios.',
    sections: repMakeFourBarSections(16),
    notes: repBuildScoreFromBars([
      // Bars 1-4: Iconic opening phrase (Am -> E7 -> Am)
      { rh: [[76,0,0.5,84,5],[75,0.5,0.5,82,4],[76,1,0.5,84,5],[75,1.5,0.5,82,4],[76,2,0.5,84,5],[71,2.5,0.5,82,2]], lh: [] },
      { rh: [[74,0,0.5,84,4],[72,0.5,0.5,82,3],[69,1,1,86,1],[60,2,0.5,78,1],[64,2.5,0.5,80,2]], lh: [[45,1,0.5,64,5],[52,1.5,0.5,62,2],[57,2,1,62,1]] },
      { rh: [[69,0,0.5,82,4],[71,0.5,1,84,5],[64,1.5,0.5,78,1],[68,2,0.5,80,2],[71,2.5,0.5,84,4]], lh: [[40,0.5,0.5,64,5],[52,1,0.5,62,2],[56,1.5,1,62,1]] },
      { rh: [[72,0,1.5,88,5],[64,1.5,0.5,78,1],[76,2,0.5,84,5],[75,2.5,0.5,82,4]], lh: [[45,0,0.5,64,5],[52,0.5,0.5,62,2],[57,1,1,62,1]] },
      // Bars 5-8: Answering phrase resolving cleanly to A Minor (Am -> E7 -> Am)
      { rh: [[76,0,0.5,84,5],[75,0.5,0.5,82,4],[76,1,0.5,84,5],[71,1.5,0.5,82,2],[74,2,0.5,84,4],[72,2.5,0.5,82,3]], lh: [] },
      { rh: [[69,0,1,86,1],[60,1,0.5,78,1],[64,1.5,0.5,80,2],[69,2,0.5,82,4],[71,2.5,0.5,84,5]], lh: [[45,0,0.5,64,5],[52,0.5,0.5,62,2],[57,1,1,62,1]] },
      { rh: [[64,0,0.5,78,1],[72,0.5,0.5,84,4],[71,1,0.5,82,3],[69,1.5,1.5,84,1]], lh: [[40,0,0.5,64,5],[52,0.5,0.5,62,2],[56,1,0.5,62,1],[45,1.5,1.5,66,5]] },
      { rh: [[71,0,0.5,82,2],[72,0.5,0.5,84,3],[74,1,0.5,86,4],[76,1.5,1.5,90,5]], lh: [[48,1.5,0.5,64,5],[55,2,0.5,62,2],[60,2.5,0.5,62,1]] },
      // Bars 9-12: Bright Relative Major C -> G -> Am -> E7 bridge!
      { rh: [[67,0,0.5,80,1],[77,0.5,0.5,90,5],[76,1,0.5,88,4],[74,1.5,1.5,86,3]], lh: [[43,1.5,0.5,64,5],[55,2,0.5,62,2],[59,2.5,0.5,62,1]] },
      { rh: [[65,0,0.5,80,1],[76,0.5,0.5,88,5],[74,1,0.5,86,4],[72,1.5,1.5,84,3]], lh: [[45,1.5,0.5,64,5],[52,2,0.5,62,2],[57,2.5,0.5,62,1]] },
      { rh: [[64,0,0.5,78,1],[74,0.5,0.5,86,5],[72,1,0.5,84,4],[71,1.5,1.5,84,3]], lh: [[40,1.5,0.5,66,5],[52,2,0.5,62,2],[56,2.5,0.5,62,1]] },
      { rh: [[64,0,0.5,78,1],[76,0.5,0.5,84,5],[75,1,0.5,82,4],[76,1.5,0.5,84,5],[75,2,0.5,82,4],[76,2.5,0.5,84,5]], lh: [[40,0,1.5,64,5]] },
      // Bars 13-16: Tender return of the main motif & peaceful A Minor cadence
      { rh: [[71,0,0.5,82,2],[74,0.5,0.5,84,4],[72,1,0.5,82,3],[69,1.5,1.5,86,1]], lh: [[45,1.5,0.5,64,5],[52,2,0.5,62,2],[57,2.5,0.5,62,1]] },
      { rh: [[60,0,0.5,78,1],[64,0.5,0.5,80,2],[69,1,0.5,82,4],[71,1.5,1.5,84,5]], lh: [[40,1.5,0.5,64,5],[52,2,0.5,62,2],[56,2.5,0.5,62,1]] },
      { rh: [[64,0,0.5,78,1],[72,0.5,0.5,84,4],[71,1,0.5,82,3],[69,1.5,1.5,84,1]], lh: [[40,0,0.5,64,5],[52,0.5,0.5,62,2],[56,1,0.5,62,1],[45,1.5,1.5,66,5]] },
      { rh: [[69,0,3,80,1],[72,0,3,78,3],[76,0,3,82,5]], lh: [[45,0,3,66,5],[52,0,3,60,2],[57,0,3,60,1]] },
    ], 3, 84, 62),
    pedalEvents: [],
  },
  // --------------------------------------------------------------------------
  // 7. J.S. Bach — Prelude in C Major (BWV 846, Opening 16 Bars, 4/4)
  // Authentic broken-chord harmonic journey: pure chord theory turned into poetry!
  // --------------------------------------------------------------------------
  {
    id: 'bach_prelude_c',
    title: 'Prelude in C Major (BWV 846)',
    composer: 'Johann Sebastian Bach',
    level: 4,
    unitId: 'L4U5',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 84,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 16,
    source: 'curated',
    audiateCue: 'Let each bar ripple like water: hold the gentle left-hand foundation while your right hand paints one shifting chord per measure.',
    sections: repMakeFourBarSections(16),
    notes: repBuildScoreFromBars([
      // Helper pattern: 2 identical 4-eighth arches per bar (authentic BWV 846 harmonic sequence!)
      // 1: C
      { lh: [[60,0,2,66,2],[64,0.5,1.5,64,1],[60,2,2,64,2],[64,2.5,1.5,62,1]], rh: [[67,1,0.5,78,1],[72,1.5,0.5,82,3],[76,2,0.5,86,5],[67,3,0.5,78,1],[72,3.5,0.5,82,3]] },
      // 2: Dm7/C
      { lh: [[60,0,2,66,3],[62,0.5,1.5,64,2],[60,2,2,64,3],[62,2.5,1.5,62,2]], rh: [[69,1,0.5,78,1],[74,1.5,0.5,82,3],[77,2,0.5,86,5],[69,3,0.5,78,1],[74,3.5,0.5,82,3]] },
      // 3: G7/B
      { lh: [[59,0,2,66,3],[62,0.5,1.5,64,1],[59,2,2,64,3],[62,2.5,1.5,62,1]], rh: [[67,1,0.5,78,1],[74,1.5,0.5,82,4],[77,2,0.5,86,5],[67,3,0.5,78,1],[74,3.5,0.5,82,4]] },
      // 4: C
      { lh: [[60,0,2,66,2],[64,0.5,1.5,64,1],[60,2,2,64,2],[64,2.5,1.5,62,1]], rh: [[67,1,0.5,78,1],[72,1.5,0.5,82,3],[76,2,0.5,86,5],[67,3,0.5,78,1],[72,3.5,0.5,82,3]] },
      // 5: Am/C
      { lh: [[60,0,2,66,2],[64,0.5,1.5,64,1],[60,2,2,64,2],[64,2.5,1.5,62,1]], rh: [[69,1,0.5,80,1],[76,1.5,0.5,84,3],[81,2,0.5,88,5],[69,3,0.5,80,1],[76,3.5,0.5,84,3]] },
      // 6: D7/C
      { lh: [[60,0,2,66,2],[62,0.5,1.5,64,1],[60,2,2,64,2],[62,2.5,1.5,62,1]], rh: [[66,1,0.5,80,1],[69,1.5,0.5,82,2],[74,2,0.5,86,5],[66,3,0.5,80,1],[69,3.5,0.5,82,2]] },
      // 7: G/B
      { lh: [[59,0,2,66,3],[62,0.5,1.5,64,1],[59,2,2,64,3],[62,2.5,1.5,62,1]], rh: [[67,1,0.5,80,1],[74,1.5,0.5,84,3],[79,2,0.5,88,5],[67,3,0.5,80,1],[74,3.5,0.5,84,3]] },
      // 8: Cmaj7/B
      { lh: [[59,0,2,66,3],[60,0.5,1.5,64,2],[59,2,2,64,3],[60,2.5,1.5,62,2]], rh: [[64,1,0.5,78,1],[67,1.5,0.5,82,2],[72,2,0.5,86,5],[64,3,0.5,78,1],[67,3.5,0.5,82,2]] },
      // 9: Am7
      { lh: [[57,0,2,66,3],[60,0.5,1.5,64,1],[57,2,2,64,3],[60,2.5,1.5,62,1]], rh: [[64,1,0.5,78,1],[67,1.5,0.5,82,2],[72,2,0.5,86,5],[64,3,0.5,78,1],[67,3.5,0.5,82,2]] },
      // 10: D7
      { lh: [[50,0,2,68,5],[57,0.5,1.5,64,1],[50,2,2,66,5],[57,2.5,1.5,62,1]], rh: [[62,1,0.5,78,1],[66,1.5,0.5,82,2],[72,2,0.5,86,5],[62,3,0.5,78,1],[66,3.5,0.5,82,2]] },
      // 11: G
      { lh: [[55,0,2,68,3],[59,0.5,1.5,64,1],[55,2,2,66,3],[59,2.5,1.5,62,1]], rh: [[62,1,0.5,78,1],[67,1.5,0.5,82,3],[71,2,0.5,86,5],[62,3,0.5,78,1],[67,3.5,0.5,82,3]] },
      // 12: C#dim7/G
      { lh: [[55,0,2,68,3],[58,0.5,1.5,64,2],[55,2,2,66,3],[58,2.5,1.5,62,2]], rh: [[64,1,0.5,80,1],[67,1.5,0.5,82,2],[73,2,0.5,88,5],[64,3,0.5,80,1],[67,3.5,0.5,82,2]] },
      // 13: Dm/F
      { lh: [[53,0,2,68,3],[57,0.5,1.5,64,1],[53,2,2,66,3],[57,2.5,1.5,62,1]], rh: [[62,1,0.5,78,1],[69,1.5,0.5,82,3],[74,2,0.5,86,5],[62,3,0.5,78,1],[69,3.5,0.5,82,3]] },
      // 14: Bdim7/F
      { lh: [[53,0,2,68,3],[56,0.5,1.5,64,2],[53,2,2,66,3],[56,2.5,1.5,62,2]], rh: [[62,1,0.5,80,1],[65,1.5,0.5,82,2],[71,2,0.5,88,5],[62,3,0.5,80,1],[65,3.5,0.5,82,2]] },
      // 15: C/E
      { lh: [[52,0,2,68,3],[55,0.5,1.5,64,1],[52,2,2,66,3],[55,2.5,1.5,62,1]], rh: [[60,1,0.5,78,1],[67,1.5,0.5,82,3],[72,2,0.5,86,5],[60,3,0.5,78,1],[67,3.5,0.5,82,3]] },
      // 16: Fmaj7/E -> C resolve feel
      { lh: [[52,0,2,66,3],[53,0.5,1.5,64,2],[52,2,2,64,3],[53,2.5,1.5,62,2]], rh: [[57,1,0.5,76,1],[60,1.5,0.5,80,2],[65,2,0.5,84,5],[60,3,1,82,2],[64,3,1,84,4]] },
    ], 4, 82, 64),
    pedalEvents: [],
  },
];

// ============================================================================
// INTERACTIVE SCALE, SIGHT-READING & BROKEN-CHORD PRACTICE DRILLS
// (Bill Hilton-inspired progressive reading & technique drills with fingerings)
// ============================================================================
export const PRACTICE_DRILLS = [
  {
    id: 'drill_treble_reading',
    isPracticeDrill: true,
    title: 'Treble Clef Sight-Reading (C4–G4)',
    composer: 'Reading & Landmarks Drill',
    level: 1,
    category: 'reading',
    unitId: 'L1U1',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 84,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Place RH thumb (1) on Middle C4. Read steps (line→space) and skips (line→line) cleanly without guessing!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,1,84,1],[62,1,1,84,2],[64,2,1,86,3],[65,3,1,86,4]], lh: [] },
      { rh: [[67,0,2,88,5],[64,2,2,84,3]], lh: [] },
      { rh: [[65,0,1,86,4],[64,1,1,84,3],[62,2,1,84,2],[64,3,1,86,3]], lh: [] },
      { rh: [[60,0,4,86,1]], lh: [] },
    ], 4, 84, 64),
    pedalEvents: [],
  },
  {
    id: 'drill_bass_reading',
    isPracticeDrill: true,
    title: 'Bass Clef & Hands-Together Reading',
    composer: 'Reading & Landmarks Drill',
    level: 1,
    category: 'reading',
    unitId: 'L1U2',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 82,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Remember: LH finger numbers mirror RH (pinky 5 on C3, thumb 1 on G3). Let both staves converse cleanly!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[64,2,2,84,3]], lh: [[48,0,2,72,5],[55,2,2,70,1]] },
      { rh: [[65,0,2,86,4],[64,2,2,84,3]], lh: [[53,0,2,72,2],[48,2,2,70,5]] },
      { rh: [[62,0,2,84,2],[67,2,2,86,5]], lh: [[55,0,2,72,1],[50,2,2,70,4]] },
      { rh: [[60,0,4,86,1]], lh: [[48,0,4,72,5]] },
    ], 4, 84, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_c_major_scale',
    isPracticeDrill: true,
    title: 'C Major Scale (Thumb-Under 1-2-3 | 1-2-3-4-5)',
    composer: 'Scale Lab · Level 1',
    level: 1,
    category: 'scales',
    unitId: 'L1U3',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 86,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Watch finger 1 tuck smoothly under finger 3 on F4 (RH going up) and finger 3 cross over thumb on E4 (coming down)!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,1,84,1],[62,1,1,84,2],[64,2,1,86,3],[65,3,1,88,1]], lh: [[48,0,1,68,5],[50,1,1,66,4],[52,2,1,66,3],[53,3,1,66,2]] },
      { rh: [[67,0,1,86,2],[69,1,1,86,3],[71,2,1,88,4],[72,3,1,90,5]], lh: [[55,0,1,68,1],[57,1,1,68,3],[59,2,1,68,2],[60,3,1,70,1]] },
      { rh: [[72,0,1,90,5],[71,1,1,88,4],[69,2,1,86,3],[67,3,1,86,2]], lh: [[60,0,1,70,1],[59,1,1,68,2],[57,2,1,68,3],[55,3,1,68,1]] },
      { rh: [[65,0,1,86,1],[64,1,1,86,3],[62,2,1,84,2],[60,3,1,86,1]], lh: [[53,0,1,66,2],[52,1,1,66,3],[50,2,1,66,4],[48,3,1,70,5]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_eighth_rests',
    isPracticeDrill: true,
    showRests: true,
    title: 'Eighth Notes (Quavers) & Rests',
    composer: 'Rhythm Reading Drill',
    level: 1,
    category: 'rhythm',
    unitId: 'L1U4',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 84,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Count "1 & 2 & 3 & 4 &" steadily! Breathe cleanly on the quarter & half rests and keep beamed eighth notes crisp and even.',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,0.5,84,1],[62,0.5,0.5,84,2],[64,1,1,86,3],[67,3,1,88,5]], lh: [[48,0,2,66,5]] },
      { rh: [[65,0,0.5,86,4],[64,0.5,0.5,84,3],[62,1,0.5,84,2],[64,1.5,0.5,86,3],[60,2,2,84,1]], lh: [[53,0,2,66,2],[48,2,2,66,5]] },
      { rh: [[64,0,0.5,86,3],[65,0.5,0.5,86,4],[67,1,1,88,5],[65,3,0.5,86,4],[64,3.5,0.5,84,3]], lh: [[48,0,2,66,5],[55,2,2,66,1]] },
      { rh: [[62,0,1,84,2],[64,1,0.5,86,3],[62,1.5,0.5,84,2],[60,2,2,86,1]], lh: [[55,0,2,66,1],[48,2,2,68,5]] },
    ], 4, 86, 66),
    pedalEvents: [],
  },
  {
    id: 'drill_g_major_scale',
    isPracticeDrill: true,
    title: 'G Major Scale (1♯: F♯) & Thumb Crossing',
    composer: 'Scale Lab · Level 1',
    level: 1,
    category: 'scales',
    unitId: 'L1U5',
    key: { root: 7, mode: 'maj', label: 'G Major' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Same 1-2-3 | 1-2-3-4-5 fingering as C Major — just raise every F up to the black key F♯ (your leading-tone magnet into G)!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[67,0,1,84,1],[69,1,1,84,2],[71,2,1,86,3],[72,3,1,88,1]], lh: [[43,0,1,68,5],[45,1,1,66,4],[47,2,1,66,3],[48,3,1,66,2]] },
      { rh: [[74,0,1,86,2],[76,1,1,86,3],[78,2,1,88,4],[79,3,1,90,5]], lh: [[50,0,1,68,1],[52,1,1,68,3],[54,2,1,68,2],[55,3,1,70,1]] },
      { rh: [[79,0,1,90,5],[78,1,1,88,4],[76,2,1,86,3],[74,3,1,86,2]], lh: [[55,0,1,70,1],[54,1,1,68,2],[52,2,1,68,3],[50,3,1,68,1]] },
      { rh: [[72,0,1,86,1],[71,1,1,86,3],[69,2,1,84,2],[67,3,1,86,1]], lh: [[48,0,1,66,2],[47,1,1,66,3],[45,2,1,66,4],[43,3,1,70,5]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_keys_accidentals',
    isPracticeDrill: true,
    title: 'Accidentals Spotlight (♯, ♭ & ♮ Bar-Line Cancel)',
    composer: 'Sight-Reading Drill · Level 2',
    level: 2,
    category: 'reading',
    unitId: 'L2U1',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 84,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Watch how a sharp (♯) or flat (♭) lasts until the barline — unless a natural (♮) cancels it right inside the bar!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[64,0,1,84,2],[66,1,1,86,3],[67,2,1,88,4],[65,3,1,84,3]], lh: [[48,0,2,66,5],[55,2,2,66,1]] },
      { rh: [[64,0,1,84,2],[70,1,1,88,5],[69,2,1,86,4],[71,3,1,88,5]], lh: [[48,0,2,66,5],[53,2,2,66,2]] },
      { rh: [[72,0,1,90,5],[68,1,1,86,3],[69,2,1,86,4],[67,3,1,84,2]], lh: [[57,0,2,66,1],[52,2,2,66,3]] },
      { rh: [[65,0,1,84,2],[66,1,1,86,3],[67,2,1,88,4],[60,3,1,86,1]], lh: [[50,0,2,66,4],[55,2,1,66,1],[48,3,1,68,5]] },
    ], 4, 86, 66),
    pedalEvents: [],
  },
  {
    id: 'drill_d_f_scales',
    isPracticeDrill: true,
    title: 'F Major Scale (1♭: B♭) — RH 1-2-3-4 Fingering',
    composer: 'Scale Lab · Level 2',
    level: 2,
    category: 'scales',
    unitId: 'L2U2',
    key: { root: 5, mode: 'maj', label: 'F Major' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'F Major secret: RH uses 1-2-3-4 on F–G–A–B♭, then tucks thumb (1) under to C! Never put your thumb on a black key.',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[65,0,1,84,1],[67,1,1,84,2],[69,2,1,86,3],[70,3,1,88,4]], lh: [[41,0,1,68,5],[43,1,1,66,4],[45,2,1,66,3],[46,3,1,66,2]] },
      { rh: [[72,0,1,88,1],[74,1,1,86,2],[76,2,1,88,3],[77,3,1,90,4]], lh: [[48,0,1,68,1],[50,1,1,68,3],[52,2,1,68,2],[53,3,1,70,1]] },
      { rh: [[77,0,1,90,4],[76,1,1,88,3],[74,2,1,86,2],[72,3,1,86,1]], lh: [[53,0,1,70,1],[52,1,1,68,2],[50,2,1,68,3],[48,3,1,68,1]] },
      { rh: [[70,0,1,88,4],[69,1,1,86,3],[67,2,1,84,2],[65,3,1,86,1]], lh: [[46,0,1,66,2],[45,1,1,66,3],[43,2,1,66,4],[41,3,1,70,5]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_d_major_scale',
    isPracticeDrill: true,
    title: 'D Major Scale (2♯: F♯, C♯)',
    composer: 'Scale Lab · Level 2',
    level: 2,
    category: 'scales',
    unitId: 'L2U2',
    key: { root: 2, mode: 'maj', label: 'D Major' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Two sharps (F♯ & C♯) with the same 1-2-3 | 1-2-3-4-5 fingering as C & G Major — keep your hand shifted slightly forward toward the black keys!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[62,0,1,84,1],[64,1,1,84,2],[66,2,1,86,3],[67,3,1,88,1]], lh: [[38,0,1,68,5],[40,1,1,66,4],[42,2,1,66,3],[43,3,1,66,2]] },
      { rh: [[69,0,1,86,2],[71,1,1,86,3],[73,2,1,88,4],[74,3,1,90,5]], lh: [[45,0,1,68,1],[47,1,1,68,3],[49,2,1,68,2],[50,3,1,70,1]] },
      { rh: [[74,0,1,90,5],[73,1,1,88,4],[71,2,1,86,3],[69,3,1,86,2]], lh: [[50,0,1,70,1],[49,1,1,68,2],[47,2,1,68,3],[45,3,1,68,1]] },
      { rh: [[67,0,1,86,1],[66,1,1,86,3],[64,2,1,84,2],[62,3,1,86,1]], lh: [[43,0,1,66,2],[42,1,1,66,3],[40,2,1,66,4],[38,3,1,70,5]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_staccato_touch',
    isPracticeDrill: true,
    title: 'Staccato Touch & Wrist Bounce (• Dots)',
    composer: 'Articulation Lab · Level 2',
    level: 2,
    category: 'rhythm',
    unitId: 'L2U2',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 96,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Dots above/below noteheads mean STACCATO: bounce cleanly off each key like touching a hot stove, contrasting with smooth legato half notes!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,1,84,1,1],[64,1,1,86,3,1],[67,2,1,88,5,1],[64,3,1,84,3,1]], lh: [[48,0,1,66,5,1],[55,1,1,64,1,1],[48,2,1,66,5,1],[55,3,1,64,1,1]] },
      { rh: [[65,0,1,86,4,1],[62,1,1,84,2,1],[67,2,2,88,5,0]], lh: [[53,0,1,66,2,1],[50,1,1,64,4,1],[55,2,2,66,1,0]] },
      { rh: [[69,0,1,88,5,1],[67,1,1,86,4,1],[65,2,1,84,3,1],[64,3,1,84,2,1]], lh: [[53,0,1,66,2,1],[52,1,1,64,3,1],[50,2,1,64,4,1],[48,3,1,66,5,1]] },
      { rh: [[62,0,1,84,2,1],[67,1,1,88,5,1],[60,2,2,86,1,0]], lh: [[55,0,1,66,1,1],[43,1,1,66,5,1],[48,2,2,68,5,0]] },
    ], 4, 86, 66),
    pedalEvents: [],
  },
  {
    id: 'drill_broken_chords',
    isPracticeDrill: true,
    title: 'Major Broken Chords (C & G Major Arpeggios)',
    composer: 'Technique Lab · Level 2',
    level: 2,
    category: 'chords',
    unitId: 'L2U3',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 90,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Roll your wrist smoothly through C Major & G Major broken chords (1-2-4-5) — the exact foundation for pop ballads and classical preludes!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,0.5,82,1],[64,0.5,0.5,84,2],[67,1,0.5,86,4],[72,1.5,0.5,88,5],[67,2,0.5,84,4],[64,2.5,0.5,82,2],[60,3,1,84,1]], lh: [[48,0,2,66,5],[55,2,2,64,1]] },
      { rh: [[64,0,0.5,82,1],[67,0.5,0.5,84,2],[72,1,0.5,86,4],[76,1.5,0.5,88,5],[72,2,0.5,84,4],[67,2.5,0.5,82,2],[64,3,1,84,1]], lh: [[52,0,2,66,3],[48,2,2,64,5]] },
      { rh: [[67,0,0.5,82,1],[71,0.5,0.5,84,2],[74,1,0.5,86,4],[79,1.5,0.5,88,5],[74,2,0.5,84,4],[71,2.5,0.5,82,2],[67,3,1,84,1]], lh: [[43,0,2,66,5],[50,2,2,64,1]] },
      { rh: [[59,0,0.5,82,1],[62,0.5,0.5,84,2],[65,1,0.5,86,3],[67,1.5,0.5,88,5],[65,2,0.5,84,3],[62,2.5,0.5,82,2],[60,3,1,86,1]], lh: [[43,0,2,66,5],[48,2,2,68,1]] },
    ], 4, 86, 66),
    pedalEvents: [],
  },
  {
    id: 'drill_minor_broken_chords',
    isPracticeDrill: true,
    title: 'Minor Broken Chords (A Minor & E Minor)',
    composer: 'Technique Lab · Level 2',
    level: 2,
    category: 'chords',
    unitId: 'L2U3',
    key: { root: 9, mode: 'min', label: 'A Minor' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Practice root-position & inverted minor broken chords in A Minor (A–C–E) and E Minor (E–G–B) — keeping wrists supple and relaxed.',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[69,0,0.5,82,1],[72,0.5,0.5,84,2],[76,1,0.5,86,4],[81,1.5,0.5,88,5],[76,2,0.5,84,4],[72,2.5,0.5,82,2],[69,3,1,84,1]], lh: [[45,0,2,66,5],[52,2,2,64,1]] },
      { rh: [[64,0,0.5,82,1],[67,0.5,0.5,84,2],[71,1,0.5,86,4],[76,1.5,0.5,88,5],[71,2,0.5,84,4],[67,2.5,0.5,82,2],[64,3,1,84,1]], lh: [[40,0,2,66,5],[47,2,2,64,1]] },
      { rh: [[60,0,0.5,82,1],[64,0.5,0.5,84,2],[69,1,0.5,86,4],[72,1.5,0.5,88,5],[69,2,0.5,84,4],[64,2.5,0.5,82,2],[60,3,1,84,1]], lh: [[48,0,2,66,3],[45,2,2,64,5]] },
      { rh: [[64,0,0.5,82,1],[68,0.5,0.5,86,3],[71,1,0.5,88,4],[76,1.5,0.5,88,5],[72,2,0.5,86,3],[69,2.5,0.5,84,2],[69,3,1,86,1]], lh: [[40,0,2,66,5],[45,2,2,68,2]] },
    ], 4, 86, 66),
    pedalEvents: [],
  },
  {
    id: 'drill_lh_soft_balance',
    isPracticeDrill: true,
    title: 'LH Sempre Piano (Soft Accompaniment vs Singing Melody)',
    composer: 'Hand Balance Etude · Level 2',
    level: 2,
    category: 'chords',
    unitId: 'L2U4',
    key: { root: 7, mode: 'maj', label: 'G Major' },
    bpm: 84,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Keep your Left Hand whisper-quiet (sempre piano) like a cushion while your Right Hand sings the G Major melody clearly on top!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[71,0,1,90,3],[74,1,1,92,5],[72,2,1,88,4],[71,3,1,88,3]], lh: [[43,0,1,46,5],[47,0,1,44,3],[50,0,1,44,1],[43,2,1,46,5],[47,2,1,44,3],[50,2,1,44,1]] },
      { rh: [[69,0,1.5,88,2],[71,1.5,0.5,86,3],[72,2,2,90,4]], lh: [[48,0,2,46,5],[52,0,2,44,3],[55,0,2,44,1],[48,2,2,44,5],[52,2,2,42,3]] },
      { rh: [[74,0,1,92,5],[72,1,1,88,4],[71,2,1,88,3],[69,3,1,86,2]], lh: [[50,0,2,46,2],[54,0,2,44,1],[45,2,2,44,5],[50,2,2,44,2]] },
      { rh: [[67,0,4,90,1]], lh: [[43,0,2,46,5],[50,0,2,44,1],[47,2,2,44,3],[43,2,2,46,5]] },
    ], 4, 90, 46),
    pedalEvents: [],
  },
  {
    id: 'drill_compound_68',
    isPracticeDrill: true,
    title: '6/8 Compound Time Barcarolle',
    composer: 'Rhythm Lab · Level 2',
    level: 2,
    category: 'rhythm',
    unitId: 'L2U5',
    key: { root: 7, mode: 'maj', label: 'G Major' },
    bpm: 112,
    beatsPerMeasure: 3,
    timeSig: '6/8',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Feel 6/8 as TWO gentle rocking beats of three: "ONE-two-three, FOUR-five-six" — like a Venetian boat song!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[71,0,0.5,86,3],[72,0.5,0.5,84,4],[74,1,0.5,88,5],[71,1.5,0.5,84,3],[69,2,0.5,82,2],[67,2.5,0.5,82,1]], lh: [[43,0,1.5,66,5],[50,1.5,1.5,64,1]] },
      { rh: [[69,0,0.5,84,2],[71,0.5,0.5,86,3],[72,1,0.5,88,4],[69,1.5,1.5,84,2]], lh: [[48,0,1.5,66,5],[55,1.5,1.5,64,1]] },
      { rh: [[74,0,0.5,88,5],[72,0.5,0.5,86,4],[71,1,0.5,84,3],[69,1.5,0.5,84,2],[66,2,0.5,82,1],[69,2.5,0.5,84,2]], lh: [[50,0,1.5,66,2],[45,1.5,1.5,64,5]] },
      { rh: [[67,0,3,86,1]], lh: [[43,0,1.5,68,5],[50,1.5,1.5,64,1]] },
    ], 3, 86, 65),
    pedalEvents: [],
  },
  {
    id: 'drill_rhythm_rests_dotted',
    isPracticeDrill: true,
    showRests: true,
    title: 'Dotted Rhythms & Rest Sight-Reading',
    composer: 'Rhythm Lab · Level 2',
    level: 2,
    category: 'rhythm',
    unitId: 'L2U5',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 84,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'A dot adds half the note’s value (dotted quarter = 1.5 beats, dotted half = 3 beats). Count through every quarter & half rest!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,1.5,86,1],[62,1.5,0.5,84,2],[64,2,1,86,3]], lh: [[48,0,2,66,5]] },
      { rh: [[65,0,1.5,88,4],[64,1.5,0.5,84,3],[62,2,2,84,2]], lh: [[53,0,2,66,2],[55,2,2,64,1]] },
      { rh: [[67,0,3,88,5]], lh: [[48,0,1,66,5],[52,1,1,64,3],[55,2,1,66,1]] },
      { rh: [[64,0,1.5,86,3],[62,1.5,0.5,84,2],[60,2,2,88,1]], lh: [[55,0,2,66,1],[48,2,2,68,5]] },
    ], 4, 86, 66),
    pedalEvents: [],
  },
  {
    id: 'drill_a_minor_scales',
    isPracticeDrill: true,
    title: 'A Harmonic Minor Scale (G♯ Leading Tone)',
    composer: 'Scale Lab · Level 3',
    level: 3,
    category: 'scales',
    unitId: 'L3U1',
    key: { root: 9, mode: 'min', label: 'A Minor' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Hear the exotic leap F → G♯ → A! Raising the 7th note to G♯ turns minor into Harmonic Minor (just like Für Elise & Arabesque).',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[69,0,1,84,1],[71,1,1,84,2],[72,2,1,86,3],[74,3,1,88,1]], lh: [[45,0,1,68,5],[47,1,1,66,4],[48,2,1,66,3],[50,3,1,66,2]] },
      { rh: [[76,0,1,86,2],[77,1,1,88,3],[80,2,1,90,4],[81,3,1,92,5]], lh: [[52,0,1,68,1],[53,1,1,68,3],[56,2,1,70,2],[57,3,1,72,1]] },
      { rh: [[81,0,1,92,5],[80,1,1,90,4],[77,2,1,88,3],[76,3,1,86,2]], lh: [[57,0,1,72,1],[56,1,1,70,2],[53,2,1,68,3],[52,3,1,68,1]] },
      { rh: [[74,0,1,86,1],[72,1,1,86,3],[71,2,1,84,2],[69,3,1,88,1]], lh: [[50,0,1,66,2],[48,1,1,66,3],[47,2,1,66,4],[45,3,1,70,5]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_d_minor_scales',
    isPracticeDrill: true,
    title: 'D Harmonic Minor Scale (1♭: B♭ + C♯ Leading Tone)',
    composer: 'Scale Lab · Level 3',
    level: 3,
    category: 'scales',
    unitId: 'L3U1',
    key: { root: 2, mode: 'min', label: 'D Minor' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'D Minor shares F Major’s B♭ key signature — plus raise the 7th note (C → C♯) for dramatic Harmonic Minor tension!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[62,0,1,84,1],[64,1,1,84,2],[65,2,1,86,3],[67,3,1,88,1]], lh: [[38,0,1,68,5],[40,1,1,66,4],[41,2,1,66,3],[43,3,1,66,2]] },
      { rh: [[69,0,1,86,2],[70,1,1,88,3],[73,2,1,90,4],[74,3,1,92,5]], lh: [[45,0,1,68,1],[46,1,1,68,3],[49,2,1,70,2],[50,3,1,72,1]] },
      { rh: [[74,0,1,92,5],[73,1,1,90,4],[70,2,1,88,3],[69,3,1,86,2]], lh: [[50,0,1,72,1],[49,1,1,70,2],[46,2,1,68,3],[45,3,1,68,1]] },
      { rh: [[67,0,1,86,1],[65,1,1,86,3],[64,2,1,84,2],[62,3,1,88,1]], lh: [[43,0,1,66,2],[41,1,1,66,3],[40,2,1,66,4],[38,3,1,70,5]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_semiquavers_24',
    isPracticeDrill: true,
    showRests: true,
    title: '2/4 Time & Semiquavers (16th-Note Runs)',
    composer: 'Rhythm Lab · Level 3',
    level: 3,
    category: 'rhythm',
    unitId: 'L3U3',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 76,
    beatsPerMeasure: 2,
    timeSig: '2/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Count 2/4 in crisp subdivisions: "1-e-&-a, 2-e-&-a" — four smooth 16th notes fit inside a single quarter beat (prep for Burgmüller Arabesque!).',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,0.25,84,1],[62,0.25,0.25,84,2],[64,0.5,0.25,86,3],[65,0.75,0.25,86,4],[67,1,1,88,5]], lh: [[48,0,1,66,5]] },
      { rh: [[67,0,0.25,88,5],[65,0.25,0.25,86,4],[64,0.5,0.25,84,3],[62,0.75,0.25,84,2],[60,1,1,86,1]], lh: [[55,0,1,66,1],[48,1,1,66,5]] },
      { rh: [[64,0,0.5,86,3],[67,0.5,0.5,88,5],[65,1,0.25,86,4],[64,1.25,0.25,84,3],[62,1.5,0.25,84,2],[64,1.75,0.25,86,3]], lh: [[48,0,1,66,5],[55,1,1,66,1]] },
      { rh: [[60,0,1,88,1]], lh: [[48,0,1,68,5]] },
    ], 2, 86, 66),
    pedalEvents: [],
  },
  {
    id: 'drill_phrasing_dynamics',
    isPracticeDrill: true,
    title: 'Phrase Arcs & Top-Voice Singing Melody',
    composer: 'Expression Lab · Level 3',
    level: 3,
    category: 'reading',
    unitId: 'L3U4',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 82,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Shape each 2-bar phrase like a sung sentence: lean slightly more weight into finger 5 (top melody) and taper softly at the end of Bar 2 & Bar 4.',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[64,0,1,78,2],[67,1,1,84,3],[72,2,1.5,94,5],[71,3.5,0.5,84,4]], lh: [[48,0,2,56,5],[55,2,2,54,1]] },
      { rh: [[69,0,1,86,3],[67,1,1,80,2],[64,2,2,72,1]], lh: [[45,0,2,56,5],[52,2,2,52,1]] },
      { rh: [[65,0,1,82,2],[69,1,1,88,4],[72,2,1,92,5],[74,3,1,96,5]], lh: [[41,0,2,56,5],[48,2,2,54,1]] },
      { rh: [[72,0,2,88,4],[71,2,1,80,3],[72,3,1,76,4]], lh: [[43,0,2,56,5],[48,2,2,54,2]] },
    ], 4, 88, 55),
    pedalEvents: [],
  },
  {
    id: 'drill_jazz_251_arpeggios',
    isPracticeDrill: true,
    title: 'Jazz ii7 – V7 – Imaj7 Broken-Chord Voicings',
    composer: 'Jazz Harmony Lab · Level 4',
    level: 4,
    category: 'chords',
    unitId: 'L4U1',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 86,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Hear the silky 7th → 3rd voice-leading magnets (C → B from Dm7 to G7, F → E from G7 to Cmaj7) unfold cleanly as broken chords!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[65,0,1,82,1],[69,1,1,84,3],[72,2,1,88,5],[69,3,1,84,3]], lh: [[50,0,2,66,5],[57,2,2,62,1]] },
      { rh: [[65,0,1,82,1],[67,1,1,84,2],[71,2,1,88,4],[74,3,1,86,5]], lh: [[43,0,2,66,5],[50,2,2,62,1]] },
      { rh: [[64,0,1,82,1],[67,1,1,84,2],[71,2,1,88,4],[72,3,1,90,5]], lh: [[48,0,2,66,5],[55,2,2,62,1]] },
      { rh: [[64,0,4,82,1],[67,0,4,84,2],[71,0,4,88,4]], lh: [[48,0,4,68,5],[55,0,4,62,1]] },
    ], 4, 86, 64),
    pedalEvents: [],
  },
  {
    id: 'drill_circle_scales',
    isPracticeDrill: true,
    title: 'Bb Major Scale (2♭: B♭, E♭) & Flat-Key Fingering',
    composer: 'Scale Theory Lab · Level 4',
    level: 4,
    category: 'scales',
    unitId: 'L4U2',
    key: { root: 10, mode: 'maj', label: 'Bb Major' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Flat-key rule: start on B♭ with finger 2 (RH) / 3 (LH), land thumb (1) on white keys C and F — effortless black-key ergonomics!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[70,0,1,86,2],[72,1,1,86,1],[74,2,1,86,2],[75,3,1,88,3]], lh: [[46,0,1,68,3],[48,1,1,66,2],[50,2,1,66,1],[51,3,1,68,4]] },
      { rh: [[77,0,1,88,1],[79,1,1,88,2],[81,2,1,90,3],[82,3,1,92,4]], lh: [[53,0,1,68,3],[55,1,1,68,2],[57,2,1,68,1],[58,3,1,70,2]] },
      { rh: [[82,0,1,92,4],[81,1,1,90,3],[79,2,1,88,2],[77,3,1,88,1]], lh: [[58,0,1,70,2],[57,1,1,68,1],[55,2,1,68,2],[53,3,1,68,3]] },
      { rh: [[75,0,1,88,3],[74,1,1,86,2],[72,2,1,86,1],[70,3,1,88,2]], lh: [[51,0,1,68,4],[50,1,1,66,1],[48,2,1,66,2],[46,3,1,70,3]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_eb_g_minor_scales',
    isPracticeDrill: true,
    title: 'Eb Major (3♭: B♭, E♭, A♭) Scale Lab',
    composer: 'Scale Theory Lab · Level 4',
    level: 4,
    category: 'scales',
    unitId: 'L4U2',
    key: { root: 3, mode: 'maj', label: 'Eb Major' },
    bpm: 88,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Three flats (B♭, E♭, A♭): RH starts finger 3 on E♭ and lands thumb (1) on F and C — notice how natural the 3-black-key group feels!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[63,0,1,86,3],[65,1,1,86,1],[67,2,1,86,2],[68,3,1,88,3]], lh: [[39,0,1,68,3],[41,1,1,66,2],[43,2,1,66,1],[44,3,1,68,4]] },
      { rh: [[70,0,1,88,4],[72,1,1,88,1],[74,2,1,90,2],[75,3,1,92,3]], lh: [[46,0,1,68,3],[48,1,1,68,2],[50,2,1,68,1],[51,3,1,70,3]] },
      { rh: [[75,0,1,92,3],[74,1,1,90,2],[72,2,1,88,1],[70,3,1,88,4]], lh: [[51,0,1,70,3],[50,1,1,68,1],[48,2,1,68,2],[46,3,1,68,3]] },
      { rh: [[68,0,1,88,3],[67,1,1,86,2],[65,2,1,86,1],[63,3,1,88,3]], lh: [[44,0,1,68,4],[43,1,1,66,1],[41,2,1,66,2],[39,3,1,70,3]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_g_harmonic_minor',
    isPracticeDrill: true,
    title: 'G Harmonic Minor Scale (B♭, E♭ + F♯)',
    composer: 'Scale Theory Lab · Level 4',
    level: 4,
    category: 'scales',
    unitId: 'L4U2',
    key: { root: 7, mode: 'min', label: 'G Minor' },
    bpm: 86,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Relative minor of B♭ Major (B♭ & E♭) plus F♯ as the raised 7th leading tone — standard 1-2-3 | 1-2-3-4-5 fingering!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[67,0,1,84,1],[69,1,1,84,2],[70,2,1,86,3],[72,3,1,88,1]], lh: [[43,0,1,68,5],[45,1,1,66,4],[46,2,1,66,3],[48,3,1,66,2]] },
      { rh: [[74,0,1,86,2],[75,1,1,88,3],[78,2,1,90,4],[79,3,1,92,5]], lh: [[50,0,1,68,1],[51,1,1,68,3],[54,2,1,70,2],[55,3,1,72,1]] },
      { rh: [[79,0,1,92,5],[78,1,1,90,4],[75,2,1,88,3],[74,3,1,86,2]], lh: [[55,0,1,72,1],[54,1,1,70,2],[51,2,1,68,3],[50,3,1,68,1]] },
      { rh: [[72,0,1,86,1],[70,1,1,86,3],[69,2,1,84,2],[67,3,1,88,1]], lh: [[48,0,1,66,2],[46,1,1,66,3],[45,2,1,66,4],[43,3,1,70,5]] },
    ], 4, 86, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_blues_turnaround',
    isPracticeDrill: true,
    title: 'Gospel & Blues Walk-Down Turnaround (IV → I/3 → ii → I)',
    composer: 'Groove Lab · Level 4',
    level: 4,
    category: 'chords',
    unitId: 'L4U3',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 84,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'Hear the soulful stepwise bass walk F → E → D → C under sparkling RH blues/gospel triad fills (just like Let It Be & classic soul)!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[65,0,1,86,1],[69,0,1,88,3],[72,0,1,90,5],[69,1,1,84,3],[64,2,1,84,1],[67,2,1,86,2],[72,2,1,90,5],[67,3,1,84,2]], lh: [[53,0,2,70,2],[52,2,2,70,3]] },
      { rh: [[62,0,1,84,1],[65,0,1,86,2],[69,0,1,88,4],[65,1,1,82,2],[60,2,2,86,1],[64,2,2,88,3],[67,2,2,90,5]], lh: [[50,0,2,70,4],[48,2,2,72,5]] },
      { rh: [[63,0,0.5,86,2],[64,0.5,0.5,88,3],[67,1,1,90,5],[65,2,1,86,4],[64,3,1,84,3]], lh: [[48,0,2,68,5],[55,2,2,66,1]] },
      { rh: [[62,0,1,84,2],[65,1,1,86,4],[60,2,2,88,1],[64,2,2,88,3],[67,2,2,90,5]], lh: [[43,0,2,68,5],[48,2,2,72,5]] },
    ], 4, 88, 68),
    pedalEvents: [],
  },
  {
    id: 'drill_mastery_scales_medley',
    isPracticeDrill: true,
    title: 'Ongoing Daily Warmup: Broken Chords & Cadence (C → F → G7 → C)',
    composer: 'Graduation Warmup · Level 4',
    level: 4,
    category: 'chords',
    unitId: 'L4U6',
    key: { root: 0, mode: 'maj', label: 'C Major' },
    bpm: 94,
    beatsPerMeasure: 4,
    timeSig: '4/4',
    totalBars: 4,
    source: 'drill',
    audiateCue: 'A 1-minute daily pianist’s warmup: sweep across flowing broken chords with relaxed wrists and land on a resonant Cmaj7 cadence!',
    sections: repMakeFourBarSections(4),
    notes: repBuildScoreFromBars([
      { rh: [[60,0,0.5,84,1],[64,0.5,0.5,84,2],[67,1,0.5,86,4],[72,1.5,0.5,88,5],[76,2,1,90,5],[72,3,1,86,3]], lh: [[48,0,2,66,5],[55,2,2,64,1]] },
      { rh: [[65,0,0.5,84,1],[69,0.5,0.5,86,2],[72,1,0.5,88,4],[77,1.5,0.5,90,5],[72,2,1,86,3],[69,3,1,84,2]], lh: [[41,0,2,66,5],[48,2,2,64,1]] },
      { rh: [[67,0,0.5,84,1],[71,0.5,0.5,86,2],[74,1,0.5,88,4],[77,1.5,0.5,90,5],[74,2,1,86,4],[71,3,1,84,2]], lh: [[43,0,2,66,5],[50,2,2,64,1]] },
      { rh: [[64,0,4,84,1],[67,0,4,86,2],[71,0,4,88,4],[72,0,4,90,5]], lh: [[48,0,4,70,5],[55,0,4,64,1]] },
    ], 4, 88, 66),
    pedalEvents: [],
  },
];

export function getRepertoirePiece(id) {
  if (!id) return null;
  return REPERTOIRE_PIECES.find(p => p.id === id) || null;
}

export function getPracticeDrill(id) {
  if (!id) return null;
  return PRACTICE_DRILLS.find(d => d.id === id) || null;
}

export function getPracticeDrillsForUnit(unitId) {
  if (!unitId) return [];
  return PRACTICE_DRILLS.filter(d => d.unitId === unitId);
}

// ============================================================================
// STANDARD MIDI FILE (.mid) PARSER (Format 0 & Format 1)
// ============================================================================
function repReadUint16BE(bytes, pos) {
  if (pos + 2 > bytes.length) throw new Error('Unexpected end of MIDI file while reading uint16');
  return (bytes[pos] << 8) | bytes[pos + 1];
}

function repReadUint32BE(bytes, pos) {
  if (pos + 4 > bytes.length) throw new Error('Unexpected end of MIDI file while reading uint32');
  return (((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0);
}

function repReadVlq(bytes, cursor, limit) {
  let value = 0;
  let count = 0;
  while (cursor.pos < limit && count < 4) {
    const b = bytes[cursor.pos++];
    value = (value << 7) | (b & 0x7f);
    count++;
    if ((b & 0x80) === 0) return value;
  }
  throw new Error('Malformed or truncated MIDI variable-length quantity (VLQ)');
}

function repReadAscii(bytes, pos, len) {
  let s = '';
  const end = Math.min(bytes.length, pos + len);
  for (let i = pos; i < end; i++) {
    const ch = bytes[i];
    if (ch >= 32 && ch <= 126) s += String.fromCharCode(ch);
  }
  return s.trim();
}

function repAssignFormat0Hands(notes) {
  // Voice-aware split on simultaneous chords (>= 12 semitone span); otherwise C4 (60) split
  let i = 0;
  while (i < notes.length) {
    let j = i + 1;
    while (j < notes.length && Math.abs(notes[j].beat - notes[i].beat) <= 0.06) j++;
    const slice = notes.slice(i, j);
    if (slice.length >= 2) {
      const sortedPitch = [...slice].sort((a, b) => a.midi - b.midi);
      const span = sortedPitch[sortedPitch.length - 1].midi - sortedPitch[0].midi;
      if (span >= 12) {
        const pivot = Math.max(54, Math.min(64, Math.round((sortedPitch[0].midi + sortedPitch[sortedPitch.length - 1].midi) / 2)));
        for (const n of slice) n.hand = n.midi < pivot ? 'lh' : 'rh';
      } else {
        for (const n of slice) n.hand = n.midi < 60 ? 'lh' : 'rh';
      }
    } else {
      slice[0].hand = slice[0].midi < 60 ? 'lh' : 'rh';
    }
    i = j;
  }
}

export function parseStandardMidiFile(arrayBuffer, fallbackTitle = 'Imported MIDI') {
  if (!arrayBuffer) throw new Error('Empty MIDI input');
  let bytes;
  if (arrayBuffer instanceof Uint8Array) {
    bytes = arrayBuffer;
  } else if (arrayBuffer instanceof ArrayBuffer) {
    bytes = new Uint8Array(arrayBuffer);
  } else if (ArrayBuffer.isView(arrayBuffer)) {
    bytes = new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength);
  } else {
    throw new Error('MIDI input must be an ArrayBuffer or Uint8Array');
  }

  if (bytes.length < 14) {
    throw new Error('MIDI file is too short (missing MThd header)');
  }
  if (bytes[0] !== 0x4d || bytes[1] !== 0x54 || bytes[2] !== 0x68 || bytes[3] !== 0x64) {
    throw new Error('Invalid MIDI header: expected MThd');
  }

  const headerLen = repReadUint32BE(bytes, 4);
  if (headerLen < 6 || 8 + headerLen > bytes.length) {
    throw new Error('Corrupt MIDI MThd header length');
  }
  const format = repReadUint16BE(bytes, 8);
  const ntrks = repReadUint16BE(bytes, 10);
  const division = repReadUint16BE(bytes, 12);
  if (format > 2) throw new Error(`Unsupported MIDI format ${format}`);
  if (division === 0 || (division & 0x8000) !== 0) {
    throw new Error('Unsupported SMPTE MIDI timing division (ticks-per-quarter required)');
  }
  const tpq = division;

  let offset = 8 + headerLen;
  let initialUsPerBeat = 500000; // 120 BPM default
  let sawTempo = false;
  let beatsPerMeasure = 4;
  let detectedTitle = '';
  const rawTrackNotes = []; // per track: array of { midi, startTick, endTick, vel, trackIdx }
  const rawPedalTicks = []; // { tick, value }

  let skippedChunks = 0;
  const MAX_SKIPPED_CHUNKS = 64;
  for (let trk = 0; trk < ntrks; trk++) {
    if (offset + 8 > bytes.length) {
      throw new Error(`Truncated MIDI file before track ${trk + 1}`);
    }
    const chunkTag = repReadAscii(bytes, offset, 4);
    const chunkLen = repReadUint32BE(bytes, offset + 4);
    offset += 8;
    const trackEnd = offset + chunkLen;
    if (trackEnd < offset || trackEnd > bytes.length) {
      throw new Error(`Truncated MIDI chunk "${chunkTag}" in track ${trk + 1}`);
    }
    if (chunkTag !== 'MTrk') {
      skippedChunks++;
      if (skippedChunks > MAX_SKIPPED_CHUNKS) {
        throw new Error('Too many non-MTrk chunks in MIDI file');
      }
      offset = trackEnd;
      trk--; // non-track chunk; skip cleanly
      continue;
    }

    const cursor = { pos: offset };
    let tick = 0;
    let runningStatus = 0;
    const openNotes = new Map(); // key `${ch}:${midi}` -> stack of { startTick, vel }
    const trackNotes = [];

    while (cursor.pos < trackEnd) {
      const delta = repReadVlq(bytes, cursor, trackEnd);
      tick += delta;
      if (cursor.pos >= trackEnd) break;

      let status = bytes[cursor.pos];
      if (status < 0x80) {
        if (!runningStatus) {
          throw new Error(`Invalid MIDI running status at byte ${cursor.pos}`);
        }
        status = runningStatus;
      } else {
        cursor.pos++;
        if (status < 0xf0) {
          runningStatus = status;
        } else if (status === 0xf0 || status === 0xf7 || status === 0xff) {
          runningStatus = 0;
        }
      }

      if (status === 0xff) {
        if (cursor.pos >= trackEnd) break;
        const metaType = bytes[cursor.pos++];
        const metaLen = repReadVlq(bytes, cursor, trackEnd);
        if (cursor.pos + metaLen > trackEnd) {
          throw new Error('Truncated MIDI meta event');
        }
        if (metaType === 0x51 && metaLen === 3 && !sawTempo) {
          const us = (bytes[cursor.pos] << 16) | (bytes[cursor.pos + 1] << 8) | bytes[cursor.pos + 2];
          if (us > 0) {
            initialUsPerBeat = us;
            sawTempo = true;
          }
        } else if (metaType === 0x58 && metaLen >= 2) {
          const num = bytes[cursor.pos];
          const denPow = bytes[cursor.pos + 1];
          const qBeats = denPow <= 4 ? Math.round(num * (4 / Math.pow(2, denPow))) : num;
          if (qBeats >= 2 && qBeats <= 12) beatsPerMeasure = qBeats;
        } else if (metaType === 0x03 && metaLen > 0 && !detectedTitle) {
          const candidate = repReadAscii(bytes, cursor.pos, metaLen);
          if (candidate && candidate.length >= 2) detectedTitle = candidate;
        } else if (metaType === 0x2f) {
          cursor.pos = trackEnd;
          break;
        }
        cursor.pos += metaLen;
      } else if (status >= 0xf8) {
        // System realtime (0xF8..0xFE): 0-byte events; ignore cleanly without clearing runningStatus
        continue;
      } else if (status === 0xf0 || status === 0xf7) {
        const sysexLen = repReadVlq(bytes, cursor, trackEnd);
        if (cursor.pos + sysexLen > trackEnd) {
          throw new Error('Truncated MIDI SysEx event');
        }
        cursor.pos += sysexLen;
      } else {
        const cmd = status & 0xf0;
        const ch = status & 0x0f;
        const needsTwo = cmd !== 0xc0 && cmd !== 0xd0;
        if (cursor.pos + (needsTwo ? 2 : 1) > trackEnd) {
          throw new Error('Truncated MIDI channel event');
        }
        const d1 = bytes[cursor.pos++];
        const d2 = needsTwo ? bytes[cursor.pos++] : 0;

        if (cmd === 0x90 && d2 > 0) {
          const key = `${ch}:${d1}`;
          if (!openNotes.has(key)) openNotes.set(key, []);
          openNotes.get(key).push({ startTick: tick, vel: d2 });
        } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
          const key = `${ch}:${d1}`;
          const stack = openNotes.get(key);
          if (stack && stack.length) {
            const started = stack.shift();
            trackNotes.push({
              midi: repClamp(d1, 21, 108, 60),
              startTick: started.startTick,
              endTick: Math.max(started.startTick + Math.round(tpq * 0.06), tick),
              vel: Math.round(repClamp(started.vel, 1, 127, 84)),
              trackIdx: trk,
            });
          }
        } else if (cmd === 0xb0 && d1 === 64) {
          rawPedalTicks.push({ tick, value: Math.round(repClamp(d2, 0, 127, 0)) });
        }
      }
    }

    // Close any unclosed notes gracefully
    for (const [key, stack] of openNotes.entries()) {
      const midi = parseInt(key.split(':')[1], 10);
      for (const started of stack) {
        trackNotes.push({
          midi: repClamp(midi, 21, 108, 60),
          startTick: started.startTick,
          endTick: Math.max(started.startTick + Math.round(tpq * 0.5), tick),
          vel: Math.round(repClamp(started.vel, 1, 127, 84)),
          trackIdx: trk,
        });
      }
    }

    if (trackNotes.length) rawTrackNotes.push(trackNotes);
    offset = trackEnd;
  }

  if (!rawTrackNotes.length) {
    throw new Error('No playable MIDI notes found in file');
  }

  const bpm = Math.round(repClamp(60000000 / initialUsPerBeat, 30, 240, 120));
  const msPerBeat = initialUsPerBeat / 1000;

  // Assign hands: Format 1 with >=2 note-bearing tracks -> higher mean pitch is RH, lower is LH
  const allNotes = [];
  if (format === 1 && rawTrackNotes.length >= 2) {
    const ranked = rawTrackNotes.map((list, idx) => ({
      idx,
      list,
      mean: list.reduce((s, n) => s + n.midi, 0) / list.length,
    })).sort((a, b) => a.mean - b.mean);
    const lhCutoff = Math.floor(ranked.length / 2);
    ranked.forEach((entry, rankIdx) => {
      const hand = rankIdx < lhCutoff ? 'lh' : 'rh';
      for (const n of entry.list) {
        const beat = repRound(n.startTick / tpq, 4);
        const dur = repRound(Math.max(0.0625, (n.endTick - n.startTick) / tpq), 4);
        allNotes.push({
          midi: Math.round(n.midi),
          beat,
          dur,
          startMs: Math.round(beat * msPerBeat),
          vel: n.vel,
          hand,
          bar: Math.floor(beat / beatsPerMeasure) + 1,
        });
      }
    });
    allNotes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
  } else {
    for (const list of rawTrackNotes) {
      for (const n of list) {
        const beat = repRound(n.startTick / tpq, 4);
        const dur = repRound(Math.max(0.0625, (n.endTick - n.startTick) / tpq), 4);
        allNotes.push({
          midi: Math.round(n.midi),
          beat,
          dur,
          startMs: Math.round(beat * msPerBeat),
          vel: n.vel,
          hand: 'rh',
          bar: Math.floor(beat / beatsPerMeasure) + 1,
        });
      }
    }
    allNotes.sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));
    repAssignFormat0Hands(allNotes);
  }

  const maxEndBeat = allNotes.reduce((m, n) => Math.max(m, n.beat + n.dur), beatsPerMeasure);
  if (!Number.isFinite(maxEndBeat) || maxEndBeat > 4096) {
    throw new Error('MIDI file duration exceeds maximum supported length (4096 beats)');
  }
  const totalBars = Math.max(1, Math.ceil(maxEndBeat / beatsPerMeasure));
  if (totalBars > 512) {
    throw new Error('MIDI file exceeds maximum supported bar count (512 bars)');
  }
  const pedalEvents = rawPedalTicks
    .sort((a, b) => a.tick - b.tick)
    .map(ev => {
      const beat = repRound(ev.tick / tpq, 4);
      return { beat, tMs: Math.round(beat * msPerBeat), value: ev.value };
    });

  const cleanTitle = (detectedTitle || fallbackTitle || 'Imported MIDI')
    .replace(/\.midi?$/i, '')
    .trim() || 'Imported MIDI';

  return {
    id: `midi_${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'import'}`,
    title: cleanTitle,
    composer: 'Imported MIDI (.mid)',
    level: 2,
    unitId: null,
    key: { root: 0, mode: 'maj', label: 'MIDI Import' },
    bpm,
    beatsPerMeasure,
    totalBars,
    source: 'midi-import',
    audiateCue: 'Hear the imported phrase first, then practice hands separate in Wait-Mode before combining.',
    sections: repMakeFourBarSections(totalBars),
    notes: allNotes,
    pedalEvents,
  };
}

// ============================================================================
// ADAPTIVE CUE FADING PROGRESSION (Guidance Hypothesis: Full -> Ghost -> Memory)
// ============================================================================
export function resolveNextCueMode(currentCueMode = 'full', cleanPasses = 0) {
  const passes = Math.max(0, Math.floor(Number(cleanPasses) || 0));
  const target = passes < 2 ? 'full' : (passes <= 3 ? 'ghost' : 'memory');
  const cur = (currentCueMode === 'ghost' || currentCueMode === 'memory') ? currentCueMode : 'full';
  const rank = { full: 0, ghost: 1, memory: 2 };
  return rank[target] > rank[cur] ? target : cur;
}

// ============================================================================
// INTERACTIVE TWO-HAND PRACTICE CONTROLLER (Wait-Mode + Flow-Mode + Loops)
// ============================================================================
export function createPieceSession(piece, opts = {}) {
  if (!piece || !Array.isArray(piece.notes)) {
    throw new Error('createPieceSession requires a valid piece with a notes array');
  }

  const hand = ['both', 'rh', 'lh'].includes(opts.hand) ? opts.hand : 'both';
  const mode = ['wait', 'flow'].includes(opts.mode) ? opts.mode : 'wait';
  const speed = repClamp(opts.speed !== undefined ? opts.speed : 1.0, 0.4, 1.5, 1.0);
  const beatsPerMeasure = Math.max(2, Math.min(12, Math.round(piece.beatsPerMeasure || 4)));
  const totalBars = Math.max(1, Math.round(piece.totalBars || 16));
  const rawStartBar = (opts.startBar !== undefined && opts.startBar !== null) ? Number(opts.startBar) : 1;
  const startBar = Math.max(1, Math.min(totalBars, Math.round(Number.isFinite(rawStartBar) ? rawStartBar : 1)));
  const rawEndBar = (opts.endBar !== undefined && opts.endBar !== null) ? Number(opts.endBar) : totalBars;
  const endBar = Math.max(startBar, Math.min(totalBars, Math.round(Number.isFinite(rawEndBar) ? rawEndBar : totalBars)));
  let cueMode = ['full', 'ghost', 'memory'].includes(opts.cueMode) ? opts.cueMode : 'full';
  const keyboardRange = opts.keyboardRange && Number.isFinite(opts.keyboardRange.minMidi) && Number.isFinite(opts.keyboardRange.maxMidi)
    ? { minMidi: opts.keyboardRange.minMidi, maxMidi: opts.keyboardRange.maxMidi }
    : null;

  const bpm = repClamp(piece.bpm || 100, 30, 240, 100);
  const effectiveBpm = Math.round(bpm * speed);
  const msPerBeat = 60000 / (bpm * speed);
  const baseBeat = (startBar - 1) * beatsPerMeasure;
  const endBeatLimit = endBar * beatsPerMeasure;

  // Slice & rebase section notes
  const sectionNotes = piece.notes
    .filter(n => {
      if (!n || typeof n !== 'object' || !Number.isFinite(n.midi) || !Number.isFinite(n.beat)) return false;
      const b = n.bar !== undefined ? n.bar : (Math.floor(n.beat / beatsPerMeasure) + 1);
      return b >= startBar && b <= endBar;
    })
    .map((n, idx) => {
      const relBeat = repRound(Math.max(0, n.beat - baseBeat), 4);
      const startMs = Math.round(relBeat * msPerBeat);
      const durMs = Math.max(90, Math.round(Math.max(0.08, n.dur || 0.5) * msPerBeat));
      return {
        idx,
        midi: Math.round(n.midi),
        beat: relBeat,
        dur: n.dur || 0.5,
        startMs,
        endMs: startMs + durMs,
        durMs,
        vel: Math.round(repClamp(n.vel !== undefined ? n.vel : 84, 25, 127, 84)),
        hand: n.hand === 'lh' ? 'lh' : 'rh',
        bar: n.bar !== undefined ? n.bar : (Math.floor(n.beat / beatsPerMeasure) + 1),
      };
    })
    .sort((a, b) => (a.beat - b.beat) || (a.midi - b.midi));

  const sectionPedalEvents = (Array.isArray(piece.pedalEvents) ? piece.pedalEvents : [])
    .filter(p => p && typeof p === 'object' && Number.isFinite(p.beat) && p.beat >= baseBeat - 0.001 && p.beat <= endBeatLimit + 0.001)
    .map(p => ({
      beat: repRound(Math.max(0, p.beat - baseBeat), 4),
      tMs: Math.round(Math.max(0, p.beat - baseBeat) * msPerBeat),
      value: Math.round(repClamp(p.value, 0, 127, 0)),
    }));

  const practiceNotes = hand === 'both'
    ? sectionNotes
    : sectionNotes.filter(n => n.hand === hand);
  const accompanimentNotes = hand === 'both'
    ? []
    : sectionNotes.filter(n => n.hand !== hand);

  const waterfallBlocks = sectionNotes.map(n => ({
    midi: n.midi,
    startMs: n.startMs,
    endMs: n.endMs,
    vel: n.vel,
    hand: n.hand,
    dimmed: hand !== 'both' && n.hand !== hand,
  }));

  const demoBlocks = sectionNotes.map(n => ({
    midi: n.midi,
    startMs: n.startMs,
    endMs: n.endMs,
    vel: n.vel,
    hand: n.hand,
    dimmed: false,
  }));

  const sectionDurationMs = sectionNotes.reduce((m, n) => Math.max(m, n.endMs), Math.round((endBar - startBar + 1) * beatsPerMeasure * msPerBeat));

  // Group practiceNotes within <= 0.08 beats into ordered Wait-Mode slices
  const slices = [];
  for (const n of practiceNotes) {
    const prev = slices[slices.length - 1];
    if (prev && Math.abs(n.beat - prev.beat) <= 0.08) {
      if (!prev.targetMidis.includes(n.midi)) prev.targetMidis.push(n.midi);
      if (n.hand === 'rh' && !prev.rhMidis.includes(n.midi)) prev.rhMidis.push(n.midi);
      if (n.hand === 'lh' && !prev.lhMidis.includes(n.midi)) prev.lhMidis.push(n.midi);
      prev.notes.push(n);
    } else {
      slices.push({
        idx: slices.length,
        beat: n.beat,
        startMs: n.startMs,
        targetMidis: [n.midi],
        rhMidis: n.hand === 'rh' ? [n.midi] : [],
        lhMidis: n.hand === 'lh' ? [n.midi] : [],
        bar: n.bar,
        notes: [n],
        accompToFire: [],
      });
    }
  }

  // Attach accompaniment notes in [slice[i].beat, slice[i+1].beat) to each slice
  for (let i = 0; i < slices.length; i++) {
    const cur = slices[i];
    const minBeat = cur.beat - 0.001;
    const maxBeat = i + 1 < slices.length ? (slices[i + 1].beat - 0.001) : Infinity;
    const accomp = accompanimentNotes
      .filter(a => a.beat >= minBeat && a.beat < maxBeat)
      .map(a => ({
        midi: a.midi,
        vel: a.vel,
        hand: a.hand,
        delayMs: Math.max(0, Math.round((a.beat - cur.beat) * msPerBeat)),
        durMs: a.durMs,
      }));
    cur.accompToFire = accomp;
  }

  // Mutable session runtime state
  let currentSliceIdx = 0;
  let hitMidis = new Set();
  let wrongHits = 0;
  let totalTargetHits = 0;
  let completed = slices.length === 0;

  // Flow-Mode tracking
  const matchedPracticeIndices = new Set();
  const flowMatches = [];
  const flowExtraHits = [];
  let flowUsedPedal = false;
  let flowUsedLh = false;
  let flowUsedRh = false;
  const flowLhVels = [];
  const flowRhVels = [];

  function findMatchTargetMidi(inputMidi, targets, alreadyHit) {
    if (targets.includes(inputMidi) && !alreadyHit.has(inputMidi)) return inputMidi;
    // Compact keyboard octave-fold fallback ONLY when keyboardRange excludes targetMidi
    if (keyboardRange) {
      const inputPc = ((inputMidi % 12) + 12) % 12;
      for (const tm of targets) {
        if (alreadyHit.has(tm)) continue;
        const outOfRange = tm < keyboardRange.minMidi || tm > keyboardRange.maxMidi;
        if (outOfRange && (((tm % 12) + 12) % 12) === inputPc) {
          return tm;
        }
      }
    }
    return null;
  }

  function getProgress() {
    const total = slices.length;
    const done = Math.min(total, currentSliceIdx);
    const accuracy = (totalTargetHits + wrongHits) > 0
      ? Math.round((totalTargetHits / (totalTargetHits + wrongHits)) * 100)
      : 100;
    return {
      sliceIdx: currentSliceIdx,
      totalSlices: total,
      pct: total > 0 ? Math.round((done / total) * 100) : 100,
      wrongHits,
      totalTargetHits,
      accuracy,
      completed,
    };
  }

  function getCurrentSlice() {
    if (completed || currentSliceIdx >= slices.length) return null;
    return slices[currentSliceIdx];
  }

  function getAccompanimentForSlice(sliceIdx = currentSliceIdx) {
    const s = slices[sliceIdx];
    return s ? s.accompToFire : [];
  }

  function advanceSlice() {
    if (completed) return null;
    currentSliceIdx += 1;
    hitMidis = new Set();
    if (currentSliceIdx >= slices.length) {
      completed = true;
      return null;
    }
    return slices[currentSliceIdx];
  }

  function handleNoteOn(midi, vel = 80, nowMs = Date.now()) {
    const slice = getCurrentSlice();
    if (!slice) {
      return {
        matched: false,
        wrongNote: false,
        sliceCompleted: false,
        sessionCompleted: true,
        slice: null,
        nextSlice: null,
        progress: getProgress(),
        nowMs,
      };
    }

    const matchedTarget = findMatchTargetMidi(midi, slice.targetMidis, hitMidis);
    if (matchedTarget !== null) {
      hitMidis.add(matchedTarget);
      totalTargetHits += 1;
      const sliceCompleted = slice.targetMidis.every(tm => hitMidis.has(tm));
      let nextSlice = slice;
      if (sliceCompleted) {
        nextSlice = advanceSlice();
      }
      return {
        matched: true,
        matchedTarget,
        wrongNote: false,
        sliceCompleted,
        sessionCompleted: completed,
        slice,
        nextSlice,
        remainingMidis: sliceCompleted ? [] : slice.targetMidis.filter(tm => !hitMidis.has(tm)),
        progress: getProgress(),
        nowMs,
      };
    }

    // Re-striking an already-hit note in the same chord isn't penalized as wrong
    // (including octave-folded re-strikes of out-of-range targets on compact keyboards)
    let alreadyHitMatch = hitMidis.has(midi) ? midi : null;
    if (alreadyHitMatch === null && keyboardRange) {
      const inputPc = ((midi % 12) + 12) % 12;
      for (const hm of hitMidis) {
        const outOfRange = hm < keyboardRange.minMidi || hm > keyboardRange.maxMidi;
        if (outOfRange && (((hm % 12) + 12) % 12) === inputPc) {
          alreadyHitMatch = hm;
          break;
        }
      }
    }
    if (alreadyHitMatch !== null) {
      return {
        matched: true,
        matchedTarget: alreadyHitMatch,
        wrongNote: false,
        sliceCompleted: false,
        sessionCompleted: false,
        slice,
        nextSlice: slice,
        remainingMidis: slice.targetMidis.filter(tm => !hitMidis.has(tm)),
        progress: getProgress(),
        nowMs,
      };
    }

    wrongHits += 1;
    return {
      matched: false,
      wrongNote: true,
      sliceCompleted: false,
      sessionCompleted: false,
      slice,
      nextSlice: slice,
      remainingMidis: slice.targetMidis.filter(tm => !hitMidis.has(tm)),
      progress: getProgress(),
      nowMs,
    };
  }

  function recordFlowNoteOn(midi, vel = 80, elapsedMs = 0) {
    const v = Math.round(repClamp(vel > 0 && vel < 1 ? vel * 127 : vel, 1, 127, 80));
    const tMs = Math.max(0, Number(elapsedMs) || 0);
    const windowMs = Math.round(260 / Math.min(1, speed));
    let bestIdx = -1;
    let bestAbsErr = Infinity;
    const inputPc = ((midi % 12) + 12) % 12;

    for (let i = 0; i < practiceNotes.length; i++) {
      if (matchedPracticeIndices.has(i)) continue;
      const pn = practiceNotes[i];
      const absErr = Math.abs(tMs - pn.startMs);
      if (absErr > windowMs) continue;
      const exactMatch = pn.midi === midi;
      const rangeFoldMatch = !exactMatch && keyboardRange
        && (pn.midi < keyboardRange.minMidi || pn.midi > keyboardRange.maxMidi)
        && (((pn.midi % 12) + 12) % 12) === inputPc;
      if ((exactMatch || rangeFoldMatch) && absErr < bestAbsErr) {
        bestAbsErr = absErr;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      matchedPracticeIndices.add(bestIdx);
      const pn = practiceNotes[bestIdx];
      const errMs = Math.round(tMs - pn.startMs);
      flowMatches.push({
        practiceIdx: bestIdx,
        midi: pn.midi,
        playedMidi: midi,
        expectedMs: pn.startMs,
        actualMs: Math.round(tMs),
        errMs,
        absErrMs: Math.abs(errMs),
        vel: v,
        hand: pn.hand,
      });
      if (pn.hand === 'lh') {
        flowUsedLh = true;
        flowLhVels.push(v);
      } else {
        flowUsedRh = true;
        flowRhVels.push(v);
      }
      return { matched: true, errMs, absErrMs: Math.abs(errMs), note: pn };
    }

    flowExtraHits.push({ midi, vel: v, tMs: Math.round(tMs) });
    return { matched: false, errMs: null, absErrMs: null, note: null };
  }

  function recordFlowPedal(ccValue = 0) {
    if (Number(ccValue) >= 38) flowUsedPedal = true;
  }

  function finishFlowTake() {
    const total = practiceNotes.length;
    const matchedCount = flowMatches.length;
    const extraCount = flowExtraHits.length;
    const denominator = Math.max(1, total + Math.round(extraCount * 0.5));
    const pitchAccuracy = total > 0 ? Math.round(repClamp((matchedCount / denominator) * 100, 0, 100, 0)) : 100;

    const meanAbsErrMs = matchedCount > 0
      ? Math.round(flowMatches.reduce((s, m) => s + m.absErrMs, 0) / matchedCount)
      : 260;
    const groove = matchedCount > 0
      ? Math.round(repClamp(100 - (meanAbsErrMs / 3.2), 35, 100, 70))
      : 45;
    const smooth = Math.round(repClamp(pitchAccuracy * 0.78 + groove * 0.22, 30, 100, 65));

    let balance = 92;
    const usesBothHands = flowUsedLh && flowUsedRh;
    if (usesBothHands && flowLhVels.length && flowRhVels.length) {
      const avgLh = flowLhVels.reduce((a, b) => a + b, 0) / flowLhVels.length;
      const avgRh = flowRhVels.reduce((a, b) => a + b, 0) / flowRhVels.length;
      const diff = avgRh - avgLh; // ideal: RH melody slightly louder (+4..+24) than LH
      if (diff >= 2 && diff <= 26) balance = 96;
      else if (diff < -10) balance = Math.round(repClamp(82 + diff, 50, 90, 74));
      else balance = 88;
    }

    const pedal = flowUsedPedal ? 90 : 96;
    const cleanPass = pitchAccuracy >= 85 && groove >= 78;

    const stats = {
      matchedCount,
      totalPractice: total,
      extraCount,
      pitchAccuracy,
      meanAbsErrMs,
      cleanPass,
      hand,
      speed,
      startBar,
      endBar,
    };

    const review = {
      ready: true,
      source: 'repertoire-flow',
      pieceId: piece.id,
      songTitle: piece.title,
      scores: { groove, smooth, balance, pedal },
      win: cleanPass
        ? `Clean ${piece.title} flow pass (${pitchAccuracy}% notes matched, ${groove}% groove at ${Math.round(speed * 100)}% speed)!`
        : `${matchedCount}/${total} notes locked in on ${piece.title} (${pitchAccuracy}% pitch, ${groove}% groove).`,
      primaryFocus: {
        type: cleanPass ? 'celebrate' : (pitchAccuracy < groove ? 'voicing' : 'rhythm'),
        title: cleanPass ? 'Ready to Fade Guides!' : (pitchAccuracy < groove ? 'Lock In Pitch Accuracy' : 'Steady the Pulse'),
        detail: cleanPass
          ? 'Your phrase flowed naturally — let the melody sing with lighter visual guides next pass.'
          : 'Try a 4-bar loop in Wait-Mode or at 75% speed until every note feels effortless.',
      },
      telemetry: {
        keyEstimate: piece.keyEstimate
          || (piece.key && typeof piece.key === 'object' ? piece.key : { root: 0, mode: 'maj', label: typeof piece.key === 'string' && piece.key ? piece.key : 'C Major' }),
        uniqueChordsCount: Math.max(2, Math.min(8, Math.round((endBar - startBar + 1) / 2) + 1)),
        usesBothHands,
        usesSustainPedal: flowUsedPedal,
        transitionDelays: [],
      },
    };

    return { completed: true, stats, review };
  }

  function reset() {
    currentSliceIdx = 0;
    hitMidis = new Set();
    wrongHits = 0;
    totalTargetHits = 0;
    completed = slices.length === 0;
    matchedPracticeIndices.clear();
    flowMatches.length = 0;
    flowExtraHits.length = 0;
    flowUsedPedal = false;
    flowUsedLh = false;
    flowUsedRh = false;
    flowLhVels.length = 0;
    flowRhVels.length = 0;
  }

  function setCueMode(nextMode) {
    if (['full', 'ghost', 'memory'].includes(nextMode)) {
      cueMode = nextMode;
    }
    return cueMode;
  }

  return {
    pieceId: piece.id,
    title: piece.title,
    hand,
    mode,
    speed,
    bpm,
    effectiveBpm,
    beatsPerMeasure,
    msPerBeat,
    startBar,
    endBar,
    sectionDurationMs,
    get cueMode() { return cueMode; },
    setCueMode,
    sectionNotes,
    practiceNotes,
    accompanimentNotes,
    sectionPedalEvents,
    waterfallBlocks,
    demoBlocks,
    slices,
    getCurrentSlice,
    getAccompanimentForSlice,
    getProgress,
    handleNoteOn,
    advanceSlice,
    recordFlowNoteOn,
    recordFlowPedal,
    finishFlowTake,
    reset,
    formatSliceNotes(slice) {
      if (!slice) return '';
      return slice.targetMidis.map(repMidiLabel).join(' + ');
    },
  };
}
