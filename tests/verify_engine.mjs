import assert from 'node:assert/strict';
import {
  detectChord,
  parseChordSymbol,
  estimateKey,
  getRomanNumeral,
  getChordJob,
  bestVoiceLeading,
  explainTransition,
  getNextChordSuggestions,
} from '../src/theory.js';
import { CURRICULUM } from '../src/curriculum.js';
import {
  parseChordSheet,
  extractChordSheetFromAiReply,
  buildLessonFromSong,
  matchSongInLibrary,
  parseMediaUrl,
  SONG_LIBRARY,
} from '../src/sheet_builder.js';
import {
  synthesizeProgressionPcm,
  analyzePcmAudio,
  analyzeChromaFrames,
  detectChordFromPcmFrame,
  encodePcmToWavBuffer,
} from '../src/audio_dsp.js';
import {
  GEMINI_DEFAULT_MODEL,
  resolveGeminiModel,
  buildGeminiRequestPayload,
  extractGeminiResponseText,
  extractGeminiGroundingSources,
} from '../src/audio_midi.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}\n   -> ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('\n1. Music Theory Engine');
test('Detects root-position triads and 7ths accurately', () => {
  assert.equal(detectChord([60, 64, 67]).symbol, 'C');
  assert.equal(detectChord([60, 63, 67]).symbol, 'Cm');
  assert.equal(detectChord([60, 64, 67, 71]).symbol, 'Cmaj7');
  assert.equal(detectChord([55, 59, 62, 65]).symbol, 'G7');
  assert.equal(detectChord([57, 60, 64, 67]).symbol, 'Am7');
  assert.equal(detectChord([60, 64, 67, 69]).symbol, 'C6');
  assert.equal(detectChord([60, 65, 67]).symbol, 'Csus4');
  assert.equal(detectChord([60, 62, 64, 67]).symbol, 'Cadd9');
  assert.equal(detectChord([59, 62, 65, 69]).symbol, 'Bm7b5');
});

test('Detects inversions & slash chords cleanly', () => {
  const cFirstInv = detectChord([64, 67, 72]);
  assert.equal(cFirstInv.baseSymbol, 'C');
  assert.equal(cFirstInv.symbol, 'C/E');
  const fSecondInv = detectChord([60, 65, 69]);
  assert.equal(fSecondInv.baseSymbol, 'F');
  assert.equal(fSecondInv.symbol, 'F/C');
});

test('Detects shell voicings (3-note piano 7ths)', () => {
  assert.equal(detectChord([55, 59, 65]).baseSymbol, 'G7');
  assert.equal(detectChord([60, 64, 71]).baseSymbol, 'Cmaj7');
});

test('Estimates keys & Roman numerals accurately', () => {
  const progC = ['C', 'G', 'Am', 'F'].map(parseChordSymbol);
  const keyC = estimateKey(progC);
  assert.deepEqual(keyC, { root: 0, mode: 'maj' });
  assert.equal(getRomanNumeral(progC[2], keyC), 'vi');

  const progG = ['G', 'D', 'Em', 'C'].map(parseChordSymbol);
  const keyG = estimateKey(progG);
  assert.deepEqual(keyG, { root: 7, mode: 'maj' });

  const singleDom = [parseChordSymbol('G7')];
  assert.deepEqual(estimateKey(singleDom), { root: 0, mode: 'maj' });
});

test('Finds half-step magnets and shared notes in voice leading', () => {
  // G7 (G3,B3,D4,F4) -> C (C4,E4,G4): B3->C4 and F4->E4
  const vl = bestVoiceLeading(0, '', [55, 59, 62, 65]);
  assert.ok(vl.magnets.length >= 1, 'Expected at least 1 half-step magnet from G7 to C');
  // C (C4,E4,G4) -> Am: keeps C4 and E4
  const vlAm = bestVoiceLeading(9, 'm', [60, 64, 67]);
  assert.equal(vlAm.common.length, 2, 'C -> Am should keep 2 shared notes');
});

test('Plain-English transitions explain borrowed & magnet chords clearly', () => {
  const keyC = { root: 0, mode: 'maj' };
  const fToFm = explainTransition(parseChordSymbol('F'), parseChordSymbol('Fm'), keyC);
  assert.ok(fToFm.plain.toLowerCase().includes('half-step') || fToFm.plain.toLowerCase().includes('bittersweet'));
  assert.equal(fToFm.tricky, true);

  const cToE7 = explainTransition(parseChordSymbol('C'), parseChordSymbol('E7'), keyC);
  assert.equal(cToE7.tricky, true);
  assert.equal(getChordJob(parseChordSymbol('E7'), keyC).badge, 'Magnet');

  const nexts = getNextChordSuggestions(parseChordSymbol('G7'), keyC, [55, 59, 62, 65]);
  assert.equal(nexts.length, 4);
  assert.equal(nexts[0].symbol, 'Cmaj7');
});

console.log('\n2. 2-Week Curriculum Integrity');
test('Contains all 14 days (7 in Week 1, 7 in Week 2) with valid chord/note targets', () => {
  assert.equal(CURRICULUM.length, 14);
  assert.equal(CURRICULUM.filter(d => d.week === 1).length, 7);
  assert.equal(CURRICULUM.filter(d => d.week === 2).length, 7);
  CURRICULUM.forEach((lesson, idx) => {
    assert.equal(lesson.day, idx + 1);
    assert.ok(lesson.steps.length >= 3, `Day ${lesson.day} should have >=3 steps`);
    lesson.steps.forEach((step, sIdx) => {
      assert.ok(step.suggestedNotes && step.suggestedNotes.length >= 2, `Day ${lesson.day} step ${sIdx + 1} missing suggestedNotes`);
      if (step.targetChord) {
        const parsed = parseChordSymbol(step.targetChord);
        assert.ok(parsed, `Day ${lesson.day} invalid targetChord: ${step.targetChord}`);
        const detected = detectChord(step.suggestedNotes);
        assert.equal(detected.root, parsed.root, `Day ${lesson.day} step ${sIdx + 1} suggestedNotes root mismatch for ${step.targetChord}`);
      }
    });
  });
});

console.log('\n3. Chord Sheet Parser & 4-Stage Song Lesson Builder');
test('Parses ChordPro format with directives, sections, and lyrics', () => {
  const sheet = `{title: Let It Be}\n{artist: The Beatles}\n[Verse]\n[C]When I find myself in [G]times of trouble\n[Am]Mother Mary [F]comes to me`;
  const parsed = parseChordSheet(sheet);
  assert.equal(parsed.title, 'Let It Be');
  assert.equal(parsed.artist, 'The Beatles');
  assert.equal(parsed.bars.length, 4);
  assert.deepEqual(parsed.bars.map(b => b.baseSymbol), ['C', 'G', 'Am', 'F']);
  assert.ok(parsed.bars[0].lyric.includes('When I find'));
});

test('Parses Ultimate Guitar chord-over-lyric sheets without false-positive English words', () => {
  const ug = `
[Verse]
C               G
A long time ago I am here
Am              F
Walking down a lonely road
[Chorus]
| F | Fm | C | G7 |
`;
  const parsed = parseChordSheet(ug, 'Test UG');
  assert.deepEqual(parsed.bars.map(b => b.baseSymbol), ['C', 'G', 'Am', 'F', 'F', 'Fm', 'C', 'G7']);
  assert.equal(parsed.sections.length, 2);
});

test('Builds complete 4-stage song lessons for all library songs (including Vienna)', () => {
  assert.ok(SONG_LIBRARY.length >= 17);
  for (const s of SONG_LIBRARY) {
    const parsed = parseChordSheet(s.sheet, s.title);
    const lesson = buildLessonFromSong({ ...parsed, bpm: s.bpm });
    assert.ok(lesson.palette.length >= 3, `${s.title} should have >=3 unique chords`);
    assert.ok(lesson.insights.length >= 2, `${s.title} should have >=2 plain-English insights`);
    assert.ok(lesson.drills.length >= 1, `${s.title} should have >=1 transition drill`);
    assert.ok(lesson.bars.length >= 4, `${s.title} should have >=4 bars`);
  }
  const vienna = SONG_LIBRARY.find(s => s.title === 'Vienna');
  assert.ok(vienna, 'Vienna should be in SONG_LIBRARY');
  const vLesson = buildLessonFromSong({ ...parseChordSheet(vienna.sheet, vienna.title), bpm: vienna.bpm });
  assert.equal(vLesson.keyLabel, 'Bb Major');
  assert.ok(vLesson.palette.some(c => c.baseSymbol === 'D9sus4'), 'Vienna palette should include D9sus4');
  assert.equal(detectChord([50, 60, 64, 67], true).baseSymbol, 'D9sus4');
});

test('Matches songs and parses YouTube & Spotify URLs cleanly', () => {
  assert.equal(matchSongInLibrary('Beatles Let It Be')?.title, 'Let It Be');
  assert.equal(matchSongInLibrary('Billy Joel Vienna')?.title, 'Vienna');
  assert.equal(matchSongInLibrary('Radiohead creep')?.title, 'Creep');
  assert.equal(matchSongInLibrary('Hey Jude Beatles'), null, 'Must not falsely match Let It Be on artist-only overlap');
  assert.equal(matchSongInLibrary('Piano Man Billy Joel'), null, 'Must not falsely match Vienna on artist-only overlap');
  assert.equal(parseMediaUrl('https://www.youtube.com/watch?v=QDYfEBY9NM4').platform, 'youtube');
  assert.equal(parseMediaUrl('https://youtu.be/QDYfEBY9NM4').id, 'QDYfEBY9NM4');
  assert.equal(parseMediaUrl('https://open.spotify.com/track/7iN1s7xHE4ifF5povM6A48?si=123').platform, 'spotify');
});

console.log('\n4. Real Client-Side DSP Audio Analyzer');
test('Detects C -> G -> Am -> F progression and C Major key from real synthesized PCM audio', () => {
  const prog = [
    [48, 60, 64, 67], // C
    [43, 55, 59, 62], // G
    [45, 57, 60, 64], // Am
    [41, 53, 57, 60], // F
  ];
  const { samples, sampleRate } = synthesizeProgressionPcm(prog, 2.0, 22050);
  const wav = encodePcmToWavBuffer(samples, sampleRate);
  assert.ok(wav.byteLength > 44);

  const result = analyzePcmAudio(samples, sampleRate);
  assert.equal(result.key.root, 0, `Expected key C (0), got ${result.keyLabel}`);
  assert.equal(result.key.mode, 'maj', `Expected Major, got ${result.keyLabel}`);
  const roots = result.segments.map(s => `${s.root}:${s.q.startsWith('m') && !s.q.startsWith('maj') ? 'm' : ''}`);
  assert.deepEqual(roots, ['0:', '7:', '9:m', '5:'], `Detected segments: ${result.segments.map(s => s.symbol).join(' -> ')}`);
});

test('Detects jazz Dm7 -> G7 -> Cmaj7 progression from synthesized PCM audio', () => {
  const prog = [
    [50, 57, 60, 65], // Dm7
    [43, 55, 59, 62, 65], // G7
    [48, 60, 64, 67, 71], // Cmaj7
  ];
  const { samples, sampleRate } = synthesizeProgressionPcm(prog, 2.2, 22050);
  const result = analyzePcmAudio(samples, sampleRate);
  const roots = result.segments.map(s => s.root);
  assert.deepEqual(roots, [2, 7, 0], `Expected roots [2,7,0], got ${result.segments.map(s => s.symbol).join(' -> ')}`);
});

test('Live Mic linear-PCM Goertzel + Viterbi detects non-C Ab -> Bb -> Cm -> Eb progression cleanly', () => {
  const prog = [
    [44, 56, 60, 63], // Ab
    [46, 58, 62, 65], // Bb
    [48, 60, 63, 67], // Cm
    [51, 58, 63, 67], // Eb
  ];
  const { samples, sampleRate } = synthesizeProgressionPcm(prog, 1.8, 22050);
  const frameLen = 8192;
  const hop = Math.floor(sampleRate * 0.24);
  const frames = [];
  for (let off = 0; off + frameLen <= samples.length; off += hop) {
    const res = detectChordFromPcmFrame(samples.subarray(off, off + frameLen), sampleRate, null, 0.01);
    frames.push({ time: (off + frameLen / 2) / sampleRate, ...res });
  }
  const refined = analyzeChromaFrames(frames, 0.24, null, 0.01);
  assert.equal(refined.keyLabel, 'Eb Major');
  assert.deepEqual(refined.segments.map(s => s.baseSymbol), ['Ab', 'Bb', 'Cm', 'Eb']);
});

import {
  HANDEL_SECRETS,
  HANDEL_SONGS,
  buildStaircaseEvents,
  buildCopycatEvents,
  buildLoudWhisperEvents,
  buildHandelComposition,
} from '../src/handel.js';

console.log('\n5. Handel Studio (Kid Mode)');
test('Validates all 5 Handel composing tricks and 4 simplified classics', () => {
  assert.equal(HANDEL_SECRETS.length, 5);
  HANDEL_SECRETS.forEach(tr => {
    assert.ok(tr.steps.length >= 3);
    tr.steps.forEach(st => assert.ok(st.suggestedNotes.length >= 1));
  });
  assert.equal(HANDEL_SONGS.length, 4);
  HANDEL_SONGS.forEach(s => {
    const parsed = parseChordSheet(s.sheet, s.title);
    const lesson = buildLessonFromSong({ ...parsed, bpm: s.bpm });
    assert.ok(lesson.bars.length >= 4);
  });
});

test('Generates Musical Stairs, Copycat 2-voice canon, Loud/Whisper echo, and 4-brick compositions', () => {
  const stairs = buildStaircaseEvents('waterfall', 'down');
  assert.ok(stairs.length >= 16);
  const copycat = buildCopycatEvents('hallelujah', true);
  assert.ok(copycat.some(ev => ev.voice1.length > 0 && ev.voice2.length > 0), 'Expected overlapping 2-voice copycat events');
  const echo = buildLoudWhisperEvents();
  assert.ok(echo.some(ev => ev.velocity >= 0.9) && echo.some(ev => ev.velocity <= 0.35));
  const comp = buildHandelComposition(['palace', 'trumpet', 'castle', 'magnet'], { addWhisperEcho: true, addSparkle: true });
  assert.ok(comp.events.length >= 10);
  assert.equal(comp.chords[comp.chords.length - 1], 'C');
});

import {
  SoundEngine,
  MidiRecorder,
  encodeStandardMidiFile,
  formatMidiTakeForCopy,
} from '../src/audio_midi.js';

console.log('\n6. Sustain Pedal Voice Manager & MIDI Recorder');
test('Holds released notes while sustain pedal is down and damps them on pedal release', () => {
  const se = new SoundEngine();
  se.enabled = false; // test voice state machine cleanly without Web Audio context
  const damped = [];
  se.dampVoice = (m) => damped.push(m);

  // Pedal down -> press C4 (60) & E4 (64) -> lift C4 -> C4 stays sustained (NOT damped!)
  se.setSustain(true);
  se.noteOn(60, 0.8);
  se.noteOn(64, 0.8);
  se.noteOff(60);
  assert.equal(damped.length, 0, 'C4 should stay ringing while sustain pedal is held');
  assert.ok(se.sustainedKeys.has(60));
  assert.ok(se.heldKeys.has(64));

  // Release pedal -> C4 damps immediately, E4 (still physically held) stays ringing!
  se.setSustain(false);
  assert.deepEqual(damped, [60], 'Only released sustained note C4 should damp on pedal up');
  assert.equal(se.sustainedKeys.size, 0);

  // Lift E4 -> now E4 damps!
  se.noteOff(64);
  assert.deepEqual(damped, [60, 64]);
});

test('Analog sustain pedal (CC 64) supports half-pedaling and hysteresis without choppy cutoffs', () => {
  const se = new SoundEngine();
  se.enabled = false;
  const damped = [];
  const halfDamped = [];
  se.dampVoice = (m) => damped.push(m);
  se.halfDampVoice = (m, depth) => halfDamped.push([m, depth]);

  // Press analog pedal halfway (CC 64 = 60 -> ~47%)
  assert.equal(se.setSustainCC(60), true);
  se.noteOn(60, 0.8);
  se.noteOff(60);
  assert.equal(damped.length, 0, 'Half-pedal should not abruptly damp note');
  assert.equal(halfDamped.length, 1, 'Half-pedal should apply gentle partial damping');

  // Slight foot jitter down to CC 64 = 32 (~25%) stays engaged due to hysteresis
  assert.equal(se.setSustainCC(32), true);
  assert.equal(damped.length, 0);

  // Full release (CC 64 = 10 -> ~8%) damps cleanly
  assert.equal(se.setSustainCC(10), false);
  assert.deepEqual(damped, [60]);
});

test('Grand Piano sample loader never infinitely recurses with ensureContext() on HTTPS', () => {
  const se = new SoundEngine();
  se.timbre = 'grand';
  se.ctx = { state: 'running', decodeAudioData: async () => ({ duration: 2 }) };
  se.unlocked = true;
  // Simulate calling ensureContext() with grand timbre before samples load
  let ensureCalls = 0;
  const origEnsure = se.ensureContext.bind(se);
  se.ensureContext = () => { ensureCalls++; return origEnsure(); };
  se.ensureContext();
  assert.ok(ensureCalls <= 2, `Expected no recursion in ensureContext/loadGrandSamples, got ${ensureCalls} calls`);
  assert.equal(se._grandLoadStarted, true);
});

test('Records MIDI notes & sustain, trims leading silence, formats copy text, and encodes valid .mid binary', () => {
  const rec = new MidiRecorder();
  rec.start(1000);
  rec.recordNoteOn(60, 0.8, 1500);
  rec.recordNoteOn(64, 0.75, 1520);
  rec.recordSustain(true, 1600);
  rec.recordNoteOff(60, 2000);
  rec.recordSustain(false, 2200);
  const take = rec.stop(2300);

  assert.equal(take.noteCount, 2);
  assert.equal(take.events[0].t, 0, 'Leading silence should be trimmed');
  assert.equal(take.durationMs, 800);

  const copyText = formatMidiTakeForCopy(take, false);
  assert.ok(copyText.includes('C4 (60)'), 'Copy text should include readable note name and MIDI number');
  assert.ok(copyText.includes('keysense-midi-v1'), 'Copy text should include structured JSON payload');

  const mid = encodeStandardMidiFile(take.events, 120);
  assert.equal(String.fromCharCode(...mid.slice(0, 4)), 'MThd', 'SMF header should start with MThd');
  assert.equal(String.fromCharCode(...mid.slice(14, 18)), 'MTrk', 'SMF track should start with MTrk');
  assert.deepEqual([...mid.slice(-3)], [0xff, 0x2f, 0x00], 'SMF track should end with End-of-Track meta event');
});

test('Routes Web MIDI Output noteOn, noteOff, sustain CC 64, playNote, and panicMidiOut cleanly', () => {
  const se = new SoundEngine();
  const sent = [];
  const mockPort = { name: 'Yamaha Digital Piano', send: (bytes) => sent.push([...bytes]) };

  se.setMidiOutput(mockPort, true);
  assert.equal(se.midiOut, mockPort);
  assert.equal(se.useMidiOut, true);

  const gen1 = se.sendMidiNoteOn(60, 0.8);
  assert.ok(gen1);
  assert.equal(se.sendMidiSustainCC(64), true);
  assert.equal(se.sendMidiNoteOff(60, gen1), true);
  assert.equal(se.midiOutActiveNotes.size, 0);

  // Stale generation note-off should not kill a newer strike on the same pitch
  const genA = se.sendMidiNoteOn(67, 0.7);
  const genB = se.sendMidiNoteOn(67, 0.9);
  assert.equal(se.sendMidiNoteOff(67, genA), false);
  assert.ok(se.midiOutActiveNotes.has(67));
  assert.equal(se.sendMidiNoteOff(67, genB), true);
  assert.equal(se.midiOutActiveNotes.has(67), false);

  // playNote routes directly to midiOut without needing Web Audio context
  se.playNote(64, 100, 0, 0.2);
  assert.ok(se.midiOutActiveNotes.has(64));

  // panicMidiOut sends Note Off for active notes + CC 64 = 0 + CC 123 = 0 and clears timers
  se.panicMidiOut();
  assert.equal(se.midiOutActiveNotes.size, 0);
  assert.equal(se._midiOutTimers.length, 0);

  assert.deepEqual(sent[0], [0x90, 60, 102]);
  assert.deepEqual(sent[1], [0xb0, 64, 64]);
  assert.deepEqual(sent[2], [0x80, 60, 0]);
  assert.ok(sent.some(m => m[0] === 0x90 && m[1] === 64 && m[2] === 100), 'playNote should emit Note On for E4');
  assert.ok(sent.some(m => m[0] === 0x80 && m[1] === 64 && m[2] === 0), 'panicMidiOut should silence active note 64');
  assert.ok(sent.some(m => m[0] === 0xb0 && m[1] === 64 && m[2] === 0), 'panicMidiOut should release sustain CC 64');
  assert.ok(sent.some(m => m[0] === 0xb0 && m[1] === 123 && m[2] === 0), 'panicMidiOut should send All Notes Off CC 123');
});

import {
  buildKeyboardLayout,
  getKeyLaneGeometry,
  pairMidiEventsToNotes,
  buildSequenceNoteBlocks,
  buildTimedEventNoteBlocks,
} from '../src/waterfall.js';

console.log('\n7. Piano Waterfall Geometry, 88-Key Layout & Falling Note Blocks');
test('Generates exact 2.5-Oct (29), 61-Key, and Full 88-Key (A0–C8) layouts aligned with waterfall lanes', () => {
  const compact = buildKeyboardLayout('compact', 0);
  assert.equal(compact.totalKeys, 29);
  assert.equal(compact.whiteOffsets.length, 17);
  assert.equal(compact.blackDefs.length, 12);

  const k61 = buildKeyboardLayout('61', 0);
  assert.equal(k61.totalKeys, 61);
  assert.equal(k61.baseMidi, 36);
  assert.equal(k61.endMidi, 96);

  const k88 = buildKeyboardLayout('88', 0);
  assert.equal(k88.totalKeys, 88);
  assert.equal(k88.whiteOffsets.length, 52);
  assert.equal(k88.blackDefs.length, 36);
  assert.equal(k88.baseMidi, 21); // A0
  assert.equal(k88.endMidi, 108); // C8

  const a0 = getKeyLaneGeometry(21, k88.baseMidi, 1040, k88.whiteOffsets, k88.blackDefs);
  const as0 = getKeyLaneGeometry(22, k88.baseMidi, 1040, k88.whiteOffsets, k88.blackDefs);
  const c8 = getKeyLaneGeometry(108, k88.baseMidi, 1040, k88.whiteOffsets, k88.blackDefs);
  assert.equal(a0.inRange, true);
  assert.equal(as0.inRange, true);
  assert.equal(as0.isBlack, true);
  assert.equal(c8.inRange, true);
  assert.ok(c8.centerX > 1000 && c8.centerX < 1040, 'C8 lane must sit at rightmost white key');
});

test('Aligns white/black key lanes pixel-for-pixel and flags out-of-range 88-key notes', () => {
  const c3 = getKeyLaneGeometry(48, 48, 850);
  const cs3 = getKeyLaneGeometry(49, 48, 850);
  const d3 = getKeyLaneGeometry(50, 48, 850);
  const lowC2 = getKeyLaneGeometry(36, 48, 850);
  const highC6 = getKeyLaneGeometry(84, 48, 850);

  assert.equal(c3.inRange, true);
  assert.equal(c3.isBlack, false);
  assert.equal(cs3.inRange, true);
  assert.equal(cs3.isBlack, true);
  assert.ok(cs3.centerX > c3.centerX && cs3.centerX < d3.centerX, 'C#3 must sit centered between C3 and D3');
  assert.equal(lowC2.inRange, false);
  assert.equal(lowC2.side, 'left');
  assert.equal(highC6.inRange, false);
  assert.equal(highC6.side, 'right');
});

test('Pairs MIDI recorder takes and sequences into falling waterfall note blocks', () => {
  const blocks = pairMidiEventsToNotes([
    { t: 0, type: 'noteOn', midi: 60, vel: 100 },
    { t: 100, type: 'noteOn', midi: 64, vel: 90 },
    { t: 400, type: 'noteOff', midi: 60 },
    { t: 500, type: 'noteOff', midi: 64 },
  ], 500);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].midi, 60);
  assert.equal(blocks[0].startMs, 0);
  assert.equal(blocks[0].endMs, 400);

  const seqBlocks = buildSequenceNoteBlocks([[60, 64, 67], [65, 69, 72]], 800);
  assert.equal(seqBlocks.length, 6);
  assert.ok(seqBlocks[3].startMs >= 800);

  const timedBlocks = buildTimedEventNoteBlocks([{ timeMs: 250, dur: 0.5, notes: [60, 67], velocity: 0.8 }]);
  assert.equal(timedBlocks.length, 2);
  assert.equal(timedBlocks[0].startMs, 250);
  assert.equal(timedBlocks[0].endMs, 750);
});

import {
  chooseArrangementStyle,
  arrangeSongForPiano,
  analyzeMidiTake,
  tokenizeMusicText,
} from '../src/coach.js';

console.log('\n8. Expressive Two-Hand Song Arranger & Positive Live Coach');
test('Arranges songs into expressive two-hand piano performances with LH bass, RH chords, and CC 64 re-pedaling', () => {
  const vienna = SONG_LIBRARY.find(s => /vienna/i.test(s.title));
  const lesson = buildLessonFromSong({ ...parseChordSheet(vienna.sheet, vienna.title), bpm: vienna.bpm });
  assert.equal(chooseArrangementStyle(lesson), 'ballad');

  const arr = arrangeSongForPiano(lesson, { style: 'auto', speed: 1.0, barCount: 6 });
  assert.ok(arr.events.length > 40, 'Expected rich two-hand note & pedal events');
  assert.ok(arr.noteBlocks.some(b => b.midi < 55), 'Expected left-hand bass accompaniment');
  assert.ok(arr.noteBlocks.some(b => b.midi >= 60), 'Expected right-hand voice-led chords');
  assert.ok(arr.events.some(e => e.type === 'cc' && e.controller === 64 && e.value >= 70), 'Expected sustain pedal press');
  assert.ok(arr.events.some(e => e.type === 'cc' && e.controller === 64 && e.value === 0), 'Expected clean sustain re-pedal lift');
  assert.equal(arr.barTimings.length, 6);

  const arp = arrangeSongForPiano(lesson, { style: 'arpeggio', speed: 0.75, barCount: 4 });
  assert.equal(arp.style, 'arpeggio');
  assert.ok(arp.noteBlocks.length >= 16, `Expected >= 16 arpeggio notes across Vienna's 2-beat intro chords, got ${arp.noteBlocks.length}`);
});

test('Positive Live Coach gives 1 Win + 1 cause-linked Voice-Leading Focus, ghost bars, pedal blur detection & Kid Mode', () => {
  // Simulated take: C4-E4-G4 (t=0) -> big jump to G4-B4-D5 (t=820, slight hesitation!) -> A4-C5-E5 (t=1500) -> F4-A4-C5 (t=2300)
  const take = {
    noteCount: 12,
    durationMs: 2800,
    events: [
      { t: 0, type: 'cc', controller: 64, value: 110 },
      { t: 0, type: 'noteOn', midi: 60, vel: 90 },
      { t: 8, type: 'noteOn', midi: 64, vel: 88 },
      { t: 12, type: 'noteOn', midi: 67, vel: 96 },
      { t: 700, type: 'noteOff', midi: 60 },
      { t: 700, type: 'noteOff', midi: 64 },
      { t: 700, type: 'noteOff', midi: 67 },
      // Big 7-semitone hand jump + pedal never lifted!
      { t: 820, type: 'noteOn', midi: 67, vel: 90 },
      { t: 825, type: 'noteOn', midi: 71, vel: 88 },
      { t: 830, type: 'noteOn', midi: 74, vel: 96 },
      { t: 1420, type: 'noteOff', midi: 67 },
      { t: 1420, type: 'noteOff', midi: 71 },
      { t: 1420, type: 'noteOff', midi: 74 },
      // Am
      { t: 1500, type: 'noteOn', midi: 69, vel: 90 },
      { t: 1505, type: 'noteOn', midi: 72, vel: 88 },
      { t: 1510, type: 'noteOn', midi: 76, vel: 96 },
      { t: 2150, type: 'noteOff', midi: 69 },
      { t: 2150, type: 'noteOff', midi: 72 },
      { t: 2150, type: 'noteOff', midi: 76 },
      // Final chord with slight natural ritardando (exempted!)
      { t: 2300, type: 'noteOn', midi: 65, vel: 85 },
      { t: 2305, type: 'noteOn', midi: 69, vel: 85 },
      { t: 2310, type: 'noteOn', midi: 72, vel: 92 },
    ],
  };

  const review = analyzeMidiTake(take, { kidMode: false, targetBpm: 88 });
  assert.equal(review.ready, true);
  assert.ok(review.win.length > 15, 'Coach must always lead with a specific positive Win');
  assert.equal(review.primaryFocus.type, 'voicing', 'Should prioritize the big C -> G hand jump');
  assert.ok(review.primaryFocus.yoursNotes && review.primaryFocus.smoothNotes, 'Should provide Ear-First compare voicings');
  assert.ok(review.waterfallMarkers.some(m => m.ghostNotes && m.ghostNotes.length >= 3), 'Should emit ghost inversion bars for Waterfall Replay');
  assert.ok(review.secondaryTips.some(t => t.type === 'pedal'), 'Should detect un-lifted pedal blur in secondary details');

  const kidReview = analyzeMidiTake(take, { kidMode: true, targetBpm: 88 });
  assert.ok(kidReview.primaryFocus.title.includes('Superglue'), 'Kid Mode should use playful Handel mission wording');
});

test('Calibrates cleanly on real mid-register ballad playing (Hey Jude F3–C4 RH + alternating LH bass + syncopated pedal)', () => {
  // Authentic Hey Jude voicing: RH F3-A3-C4 (53,57,60) -> C/E E3-G3-C4 (52,55,60) -> Fmaj7 -> F7 (pedal blur!) -> 1.48s hesitation -> Bb
  const events = [
    // Bar 1: F with alternating LH F2 offbeats + textbook syncopated legato pedal (+36ms after attack)
    { t: 1406, type: 'noteOn', midi: 53, vel: 66 }, { t: 1407, type: 'noteOn', midi: 57, vel: 72 }, { t: 1409, type: 'noteOn', midi: 60, vel: 68 },
    { t: 1442, type: 'cc', controller: 64, value: 0 }, { t: 1444, type: 'noteOn', midi: 29, vel: 53 }, { t: 1626, type: 'cc', controller: 64, value: 127 },
    { t: 1874, type: 'noteOn', midi: 41, vel: 46 }, // LH off-beat F2
    { t: 2315, type: 'noteOn', midi: 53, vel: 66 }, { t: 2316, type: 'noteOn', midi: 57, vel: 72 }, { t: 2322, type: 'noteOn', midi: 60, vel: 68 },
    { t: 2783, type: 'noteOn', midi: 41, vel: 45 },
    { t: 3229, type: 'noteOn', midi: 53, vel: 67 }, { t: 3234, type: 'noteOn', midi: 57, vel: 74 }, { t: 3234, type: 'noteOn', midi: 60, vel: 72 },
    { t: 3690, type: 'noteOn', midi: 41, vel: 44 },
    // Bar 2: Smooth C (E3-G3-C4) with clean syncopated re-pedal (+10ms after attack!)
    { t: 4120, type: 'noteOn', midi: 52, vel: 64 }, { t: 4122, type: 'noteOn', midi: 55, vel: 72 }, { t: 4125, type: 'noteOn', midi: 60, vel: 66 },
    { t: 4132, type: 'cc', controller: 64, value: 0 }, { t: 4145, type: 'noteOn', midi: 36, vel: 52 }, { t: 4320, type: 'cc', controller: 64, value: 127 },
    { t: 4580, type: 'noteOn', midi: 48, vel: 46 },
    { t: 5030, type: 'noteOn', midi: 52, vel: 65 }, { t: 5032, type: 'noteOn', midi: 55, vel: 72 }, { t: 5035, type: 'noteOn', midi: 60, vel: 66 },
    // Bar 3: Fmaj7 (53,57,60,64) -> F7 (53,57,60,63) with NO pedal lift (half-step E4 vs Eb4 clash!)
    { t: 5930, type: 'noteOn', midi: 53, vel: 70 }, { t: 5932, type: 'noteOn', midi: 57, vel: 78 }, { t: 5935, type: 'noteOn', midi: 60, vel: 74 }, { t: 5936, type: 'noteOn', midi: 64, vel: 72 },
    { t: 5945, type: 'cc', controller: 64, value: 0 }, { t: 5950, type: 'noteOn', midi: 29, vel: 52 }, { t: 6090, type: 'cc', controller: 64, value: 127 },
    { t: 6820, type: 'noteOn', midi: 53, vel: 72 }, { t: 6822, type: 'noteOn', midi: 57, vel: 78 }, { t: 6825, type: 'noteOn', midi: 60, vel: 74 }, { t: 6826, type: 'noteOn', midi: 63, vel: 80 },
    // Real 1.48s hesitation before Bb (53,58,62)
    { t: 8300, type: 'noteOn', midi: 53, vel: 68 }, { t: 8302, type: 'noteOn', midi: 58, vel: 74 }, { t: 8304, type: 'noteOn', midi: 62, vel: 68 },
    { t: 8315, type: 'cc', controller: 64, value: 0 }, { t: 8320, type: 'noteOn', midi: 34, vel: 54 }, { t: 8460, type: 'cc', controller: 64, value: 127 },
  ];
  const rev = analyzeMidiTake({ durationMs: 9200, events }, { kidMode: false });
  assert.equal(rev.ready, true);
  assert.ok(rev.bpm >= 60 && rev.bpm <= 74, `Expected ~66 BPM pulse (ignoring offbeat LH F2), got ${rev.bpm}`);
  assert.ok(rev.scores.smooth >= 90, `Smooth F->C->Bb voice leading should score high, got ${rev.scores.smooth}`);
  assert.ok(rev.scores.balance >= 92, `Supportive soft LH bass (vel 45-53) under RH (vel 66-78) should score high, got ${rev.scores.balance}`);
  assert.equal(rev.primaryFocus.type, 'rhythm', `Should catch the 1.48s hesitation as primary focus, got ${rev.primaryFocus.type}`);
  assert.ok(rev.secondaryTips.some(t => t.type === 'pedal'), 'Should detect half-step Fmaj7 -> F7 pedal blur while crediting syncopated lifts');
});

console.log('\n9. Gemini 4 Hydrogen Client & AI ChordPro Sheet Extraction');
test('Builds valid Gemini 4 Hydrogen payload with thinkingLevel, Google Search grounding, and multimodal inline_data', () => {
  assert.equal(GEMINI_DEFAULT_MODEL, 'gemini-4-hydrogen');
  assert.equal(resolveGeminiModel('gemini'), 'gemini-4-hydrogen');

  const payload = buildGeminiRequestPayload({
    prompt: 'Transcribe this chord chart',
    attachments: [{ mimeType: 'image/jpeg', data: 'QUJD' }],
    useSearch: true,
    thinkingLevel: 'MEDIUM',
  });
  assert.equal(payload.generationConfig.thinkingConfig.thinkingLevel, 'MEDIUM');
  assert.equal(payload.generationConfig.thinkingConfig.thinkingBudget, undefined, 'Must not set deprecated thinkingBudget on Gemini 4');
  assert.deepEqual(payload.tools, [{ google_search: {} }]);
  assert.equal(payload.contents[0].parts.length, 2);
  assert.deepEqual(payload.contents[0].parts[0].inline_data, { mime_type: 'image/jpeg', data: 'QUJD' });

  // Invalid MINIMAL level should safely clamp to LOW (avoiding HTTP 400 on Hydrogen)
  const safePayload = buildGeminiRequestPayload({ prompt: 'Hi', thinkingLevel: 'MINIMAL' });
  assert.equal(safePayload.generationConfig.thinkingConfig.thinkingLevel, 'LOW');

  // Thought parts must be excluded from final text, and grounding sources extracted cleanly
  const mockResp = {
    candidates: [{
      content: {
        parts: [
          { thought: true, text: 'Internal reasoning draft...' },
          { text: '{title: Hey Jude}\n| F | C |' },
        ],
      },
      groundingMetadata: {
        groundingChunks: [
          { web: { uri: 'https://example.com/hey-jude', title: 'Hey Jude Chords' } },
          { web: { uri: 'https://example.com/hey-jude', title: 'Duplicate' } },
        ],
      },
    }],
  };
  assert.equal(extractGeminiResponseText(mockResp), '{title: Hey Jude}\n| F | C |');
  const sources = extractGeminiGroundingSources(mockResp);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].title, 'Hey Jude Chords');
});

test('Extracts fenced AI ChordPro sheets with {tempo} and COACH_NOTE into 4-stage lesson', () => {
  const aiReply = [
    '```chordpro',
    '{title: Hey Jude}',
    '{artist: The Beatles}',
    '{key: F}',
    '{tempo: 74}',
    '[Verse]',
    '| F | C | C7 | F |',
    '[Chorus]',
    '| Bb | F/A | Gm7 | C7 | F |',
    '```',
    '',
    'COACH_NOTE:',
    'The walking bass from Bb down through F/A to Gm7 creates a warm emotional staircase home to F.',
  ].join('\n');

  const { sheetText, coachNote } = extractChordSheetFromAiReply(aiReply);
  assert.ok(coachNote.includes('walking bass'), 'Should extract plain-English coach note');
  const parsed = parseChordSheet(sheetText, 'Fallback');
  assert.equal(parsed.title, 'Hey Jude');
  assert.equal(parsed.artist, 'The Beatles');
  assert.equal(parsed.bpm, 74);
  assert.equal(parsed.bars.length, 9);
  const lesson = buildLessonFromSong({ ...parsed, source: 'gemini-search' });
  assert.equal(lesson.bpm, 74);
  assert.equal(lesson.keyLabel, 'F Major');
});

console.log('\n10. Harmonic Rhythm, Signature Let It Be Performance & Interactive Music Pills');
test('Parses | measure splits, dot holds, {time: 3/4}, [Chord:beats], and lyric-phrase harmonic rhythm', () => {
  const splitBars = parseChordSheet('| C G | Am F | F . . G | F Em7 Dm7 C |', 'Test');
  assert.deepEqual(splitBars.bars.map(b => b.beats), [2, 2, 2, 2, 3, 1, 1, 1, 1, 1]);

  const waltz = parseChordSheet('{time: 3/4}\n| C | Am | F G |', 'Waltz');
  assert.equal(waltz.beatsPerMeasure, 3);
  assert.deepEqual(waltz.bars.map(b => b.beats), [3, 3, 1.5, 1.5]);

  const lyricEstimate = parseChordSheet('[C]When I find myself in [G]times of trouble', 'Estimate');
  assert.deepEqual(lyricEstimate.bars.map(b => b.beats), [2, 2]);
});

test('Plays Let It Be with authentic 2-beat harmonic rhythm, singing melody, and F->C/E->Dm7 turnaround', () => {
  const letItBe = SONG_LIBRARY.find(s => /let it be/i.test(s.title));
  const parsed = parseChordSheet(letItBe.sheet, letItBe.title);
  assert.equal(parsed.bars.length, 16);
  assert.ok(parsed.bars.every(b => b.beats === 2), 'All Let It Be chord slots should be 2 beats');

  const lesson = buildLessonFromSong({ ...parsed, bpm: letItBe.bpm });
  const arr = arrangeSongForPiano(lesson, { style: 'auto', speed: 1.0 });
  assert.equal(arr.signature, true, 'Let It Be should trigger Signature Two-Hand Performance');
  assert.ok(arr.durationMs >= 24000 && arr.durationMs <= 34000, `Expected natural ~28s duration (not 52s half-speed crawl), got ${arr.durationMs}ms`);
  assert.ok(arr.noteBlocks.some(b => b.midi >= 76), 'Signature performance should include singing melody above E5');
  // Turnaround F (41) -> C/E (40) -> Dm7 (38) bass walkdown must be present
  assert.ok(arr.noteBlocks.some(b => b.midi === 40) && arr.noteBlocks.some(b => b.midi === 38), 'Expected F -> C/E -> Dm7 descending bass riff');
});

test('Tokenizes Coach Details & Ask AI feedback into playable/highlightable voicing, chord, note & timestamp pills', () => {
  const s1 = 'Smoother Inversion: F/C → C7 (0:09): Keep C4 anchored and shift to E3–G3–Bb3–C4 (saves 3 keys of motion).';
  const t1 = tokenizeMusicText(s1).filter(t => t.type !== 'text');
  assert.deepEqual(t1.map(t => `${t.type}:${t.text}`), [
    'chord:F/C',
    'chord:C7',
    'time:0:09',
    'note:C4',
    'voicing:E3–G3–Bb3–C4',
  ]);
  assert.deepEqual(t1[4].notes, [52, 55, 58, 60]);
  assert.equal(t1[2].ms, 9000);

  const s2 = 'Clean Pedal Lift: C/E → F/C (0:09): A quick up-down legato lift. Try leaning into C9sus4 at 0:09.';
  const t2 = tokenizeMusicText(s2).filter(t => t.type !== 'text');
  assert.ok(t2.some(t => t.type === 'chord' && t.text === 'C/E'));
  assert.ok(t2.some(t => t.type === 'chord' && t.text === 'C9sus4' && t.notes.length >= 4));
  assert.ok(!t2.some(t => t.text === 'A'), 'Must never turn English article "A" into a chord pill');
});

test('Builds full timestamped chordTimeline and flags out-of-chart chords when practicing a known song', () => {
  const letItBe = SONG_LIBRARY.find(s => /let it be/i.test(s.title));
  const songLesson = buildLessonFromSong({ ...parseChordSheet(letItBe.sheet, letItBe.title), bpm: letItBe.bpm });
  // Play C, G, then an out-of-chart F#m (66,69,73), then F/C (48,65,69,72 — inversion of F must NOT be flagged!)
  const events = [
    { t: 0, type: 'noteOn', midi: 60, vel: 82 }, { t: 4, type: 'noteOn', midi: 64, vel: 82 }, { t: 8, type: 'noteOn', midi: 67, vel: 85 },
    { t: 800, type: 'noteOn', midi: 59, vel: 80 }, { t: 804, type: 'noteOn', midi: 62, vel: 80 }, { t: 808, type: 'noteOn', midi: 67, vel: 84 },
    { t: 1600, type: 'noteOn', midi: 66, vel: 82 }, { t: 1604, type: 'noteOn', midi: 69, vel: 82 }, { t: 1608, type: 'noteOn', midi: 73, vel: 85 },
    { t: 2400, type: 'noteOn', midi: 48, vel: 72 }, { t: 2404, type: 'noteOn', midi: 65, vel: 80 }, { t: 2408, type: 'noteOn', midi: 69, vel: 82 }, { t: 2410, type: 'noteOn', midi: 72, vel: 86 },
  ];
  const rev = analyzeMidiTake({ durationMs: 3200, events }, { expectedSong: songLesson });
  assert.equal(rev.songTitle, 'Let It Be');
  assert.ok(rev.chordTimeline.length >= 4, 'Expected full timestamped chordTimeline');
  assert.ok(rev.chordTimelineText.includes('0:00 C'), `Expected timestamped timeline text, got: ${rev.chordTimelineText}`);
  const allTips = [rev.primaryFocus, ...(rev.secondaryTips || [])].filter(Boolean);
  const chartTip = allTips.find(t => t.type === 'chart');
  assert.ok(chartTip, 'Should emit a Chart Check tip for the out-of-chart F#m chord');
  assert.ok(chartTip.title.includes('F#m') || chartTip.detail.includes('F#m'), 'Chart Check tip should name the unexpected chord');
});

console.log(`\nSummary: ${passed} tests passed.\n`);
