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
import { COURSE_LEVELS, COURSE_UNITS, CURRICULUM } from '../src/curriculum.js';
import {
  SKILL_PILLARS,
  createEmptySkillProfile,
  recordTakeIntoProfile,
  evaluateGutCheckMatch,
  evaluatePlacementTake,
  buildOfflineTodaySession,
  summarizeProfileForAi,
  sanitizeSavedDrills,
  migrateSavedProfileStore,
} from '../src/skill_profile.js';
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
  callOptionalAiTutor,
  requestMicrophoneStream,
  restorePlaybackAudioSession,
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

async function testAsync(name, fn) {
  try {
    await fn();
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

console.log('\n2. 4-Level / 24-Unit Curriculum Integrity');
test('Contains 4 Levels and 24 Units (6 per level) with backwards-compatible CURRICULUM alias & valid targets', () => {
  assert.equal(COURSE_LEVELS.length, 4);
  assert.equal(COURSE_UNITS.length, 24);
  assert.equal(CURRICULUM, COURSE_UNITS, 'CURRICULUM must remain an alias to COURSE_UNITS');
  for (let lvl = 1; lvl <= 4; lvl++) {
    assert.equal(COURSE_UNITS.filter(u => u.level === lvl).length, 6, `Level ${lvl} should have 6 units`);
    assert.equal(COURSE_UNITS.filter(u => u.week === lvl).length, 6, `Week ${lvl} alias should have 6 units`);
  }

  const seenIds = new Set();
  const seenLegacyDays = new Set();
  const libTitles = new Set(SONG_LIBRARY.map(s => s.title));
  const validSkills = new Set(SKILL_PILLARS);

  COURSE_UNITS.forEach((lesson, idx) => {
    assert.equal(lesson.day, idx + 1);
    assert.ok(!seenIds.has(lesson.id), `Duplicate unit id: ${lesson.id}`);
    seenIds.add(lesson.id);
    if (typeof lesson.legacyDay === 'number') seenLegacyDays.add(lesson.legacyDay);
    assert.ok(['interactive', 'repertoire'].includes(lesson.kind), `${lesson.id} invalid kind`);
    assert.ok(validSkills.has(lesson.skillTag), `${lesson.id} invalid skillTag: ${lesson.skillTag}`);
    assert.ok(lesson.audiatePrompt && lesson.audiatePrompt.length > 10, `${lesson.id} missing audiatePrompt`);
    assert.ok(Array.isArray(lesson.audiateSeq) && lesson.audiateSeq.length >= 2, `${lesson.id} missing audiateSeq`);
    assert.ok(lesson.transferChallenge?.title && lesson.transferChallenge?.prompt, `${lesson.id} missing transferChallenge`);
    if (lesson.songTitle) {
      assert.ok(libTitles.has(lesson.songTitle), `${lesson.id} songTitle "${lesson.songTitle}" must exist in SONG_LIBRARY`);
    }
    assert.ok(lesson.steps.length >= 3, `${lesson.id} should have >=3 steps`);
    lesson.steps.forEach((step, sIdx) => {
      assert.ok(step.suggestedNotes && step.suggestedNotes.length >= 2, `${lesson.id} step ${sIdx + 1} missing suggestedNotes`);
      if (step.targetChord) {
        const parsed = parseChordSymbol(step.targetChord);
        assert.ok(parsed, `${lesson.id} invalid targetChord: ${step.targetChord}`);
        const detected = detectChord(step.suggestedNotes);
        assert.equal(detected.root, parsed.root, `${lesson.id} step ${sIdx + 1} suggestedNotes root mismatch for ${step.targetChord}`);
      }
    });
  });

  assert.equal(seenLegacyDays.size, 14, 'All 14 original legacyDay values (1..14) must map uniquely');
  assert.ok(COURSE_UNITS.find(u => u.id === 'L1U6').steps.some(s => s.requirePedalLift), 'L1U6 must include requirePedalLift');
  assert.ok(COURSE_UNITS.find(u => u.id === 'L2U4').steps.some(s => s.requireLhSoft), 'L2U4 must include requireLhSoft');
  assert.ok(COURSE_UNITS.find(u => u.id === 'L3U4').steps.some(s => s.requireTopVoiceLoud), 'L3U4 must include requireTopVoiceLoud');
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
  resolveRecordedTakeNotes,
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

console.log('\n9. Gemini Helium Client & AI ChordPro Sheet Extraction');
test('Builds valid Gemini Helium payload with thinkingLevel, Google Search grounding, and multimodal inline_data', () => {
  assert.equal(GEMINI_DEFAULT_MODEL, 'gemini-helium');
  assert.equal(resolveGeminiModel('gemini'), 'gemini-helium');
  assert.equal(resolveGeminiModel('gemini-4-helium'), 'gemini-helium');
  assert.equal(resolveGeminiModel('gemini-4-hydrogen'), 'gemini-4-hydrogen');

  const payload = buildGeminiRequestPayload({
    prompt: 'Transcribe this chord chart',
    attachments: [{ mimeType: 'image/jpeg', data: 'QUJD' }],
    useSearch: true,
    thinkingLevel: 'MEDIUM',
  });
  assert.equal(payload.generationConfig.thinkingConfig.thinkingLevel, 'MEDIUM');
  assert.equal(payload.generationConfig.thinkingConfig.thinkingBudget, undefined, 'Must not set deprecated thinkingBudget on Gemini Helium');
  assert.deepEqual(payload.tools, [{ google_search: {} }]);
  assert.equal(payload.contents[0].parts.length, 2);
  assert.deepEqual(payload.contents[0].parts[0].inline_data, { mime_type: 'image/jpeg', data: 'QUJD' });

  // Gemini Helium supports MINIMAL natively, while unrecognized thinkingLevel clamps safely to LOW
  const minPayload = buildGeminiRequestPayload({ prompt: 'Hi', thinkingLevel: 'MINIMAL' });
  assert.equal(minPayload.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
  const safePayload = buildGeminiRequestPayload({ prompt: 'Hi', thinkingLevel: 'TURBO' });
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

console.log('\n11. 5-Pillar MIDI Skill Profile, Telemetry, Placement & Interleaved Session');
test('Emits structured telemetry on both early-return and full analyzeMidiTake paths', () => {
  const shortRev = analyzeMidiTake({ durationMs: 200, events: [{ t: 0, type: 'noteOn', midi: 60, vel: 80 }] });
  assert.equal(shortRev.ready, false);
  assert.ok(shortRev.telemetry, 'Early return must include telemetry');
  assert.equal(shortRev.telemetry.uniqueChordsCount, 0);
  assert.equal(shortRev.telemetry.usesBothHands, false);
  assert.deepEqual(shortRev.telemetry.transitionDelays, []);

  // Two-hand, pedal-used progression with a mid-song hesitation (+400ms) before Bb, then resolving to F
  const events = [
    { t: 0, type: 'cc', controller: 64, value: 127 },
    { t: 0, type: 'noteOn', midi: 41, vel: 58 }, { t: 4, type: 'noteOn', midi: 53, vel: 78 }, { t: 6, type: 'noteOn', midi: 57, vel: 80 }, { t: 8, type: 'noteOn', midi: 60, vel: 84 },
    { t: 800, type: 'noteOn', midi: 36, vel: 56 }, { t: 804, type: 'noteOn', midi: 52, vel: 78 }, { t: 806, type: 'noteOn', midi: 55, vel: 80 }, { t: 808, type: 'noteOn', midi: 60, vel: 84 },
    { t: 1600, type: 'noteOn', midi: 41, vel: 58 }, { t: 1604, type: 'noteOn', midi: 53, vel: 78 }, { t: 1606, type: 'noteOn', midi: 57, vel: 80 }, { t: 1608, type: 'noteOn', midi: 60, vel: 84 },
    // Deliberate mid-song hesitation before Bb (1280ms gap on 800ms grid -> +480ms hesitation!)
    { t: 2880, type: 'noteOn', midi: 34, vel: 58 }, { t: 2884, type: 'noteOn', midi: 53, vel: 78 }, { t: 2886, type: 'noteOn', midi: 58, vel: 80 }, { t: 2888, type: 'noteOn', midi: 62, vel: 84 },
    { t: 3680, type: 'noteOn', midi: 41, vel: 58 }, { t: 3684, type: 'noteOn', midi: 53, vel: 78 }, { t: 3686, type: 'noteOn', midi: 57, vel: 80 }, { t: 3688, type: 'noteOn', midi: 60, vel: 84 },
  ];
  const rev = analyzeMidiTake({ durationMs: 4400, events });
  assert.equal(rev.ready, true);
  assert.ok(rev.telemetry.keyEstimate && typeof rev.telemetry.keyEstimate.root === 'number');
  assert.ok(rev.telemetry.uniqueChordsCount >= 3, `Expected >=3 unique chords, got ${rev.telemetry.uniqueChordsCount}`);
  assert.equal(rev.telemetry.usesBothHands, true, 'Should detect both hands');
  assert.equal(rev.telemetry.usesSustainPedal, true, 'Should detect sustain pedal');
  assert.ok(rev.telemetry.transitionDelays.length >= 3, 'Should record transitionDelays');
  assert.ok(rev.telemetry.transitionDelays.some(d => d.pair.includes('Bb') && d.delayMs >= 150), 'Should flag hesitation into Bb');
});

test('Updates 5-pillar EWMA cleanly, isolates Adult vs Kid profiles, and schedules SM-2 transition reviews', () => {
  const adult0 = createEmptySkillProfile('adult');
  const kid0 = createEmptySkillProfile('kid');
  const tNow = 1700000000000;

  // Take 1: single-hand, no pedal -> must NOT pollute pedal or balance pillars
  const rev1 = {
    ready: true,
    scores: { groove: 80, smooth: 70, pedal: 96, balance: 94 },
    primaryFocus: { type: 'voicing' },
    telemetry: {
      keyEstimate: { root: 0, mode: 'maj', label: 'C Major' },
      uniqueChordsCount: 3,
      usesBothHands: false,
      usesSustainPedal: false,
      transitionDelays: [
        { pair: 'F->Bb', delayMs: 260, leap: 6.0, pedalBlur: false },
        { pair: 'C->G', delayMs: 20, leap: 1.5, pedalBlur: false },
      ],
    },
  };
  const adult1 = recordTakeIntoProfile(adult0, rev1, { nowMs: tNow, unitId: 'L1U4' });
  assert.equal(adult1.takesAnalyzed, 1);
  assert.equal(adult1.pillars.groove.score, 80);
  assert.equal(adult1.pillars.smooth.score, 70);
  assert.equal(adult1.pillars.pedal.score, null, 'No-pedal take must not fabricate pedal score');
  assert.equal(adult1.pillars.balance.score, null, '1-hand take must not fabricate balance score');
  assert.ok(typeof adult1.pillars.fluency.score === 'number');
  assert.equal(kid0.takesAnalyzed, 0, 'Kid profile must stay untouched');
  assert.ok(adult1.transitions['F->Bb'].nextReviewMs < adult1.transitions['C->G'].nextReviewMs, 'Missed/slow transition must schedule earlier review than clean transition');

  // Take 2: two-hand with pedal -> EWMA (alpha=0.35): groove = round(80*0.65 + 100*0.35) = 87
  const rev2 = {
    ready: true,
    scores: { groove: 100, smooth: 90, pedal: 86, balance: 96 },
    primaryFocus: { type: 'celebrate' },
    telemetry: {
      keyEstimate: { root: 5, mode: 'maj', label: 'F Major' },
      uniqueChordsCount: 5,
      usesBothHands: true,
      usesSustainPedal: true,
      transitionDelays: [{ pair: 'F->Bb', delayMs: 90, leap: 2.0, pedalBlur: false }],
    },
  };
  const adult2 = recordTakeIntoProfile(adult1, rev2, { nowMs: tNow + 60000, gutCheck: 'smooth' });
  assert.equal(adult2.takesAnalyzed, 2);
  assert.equal(adult2.pillars.groove.score, 87);
  assert.equal(adult2.pillars.smooth.score, 77);
  assert.equal(adult2.pillars.pedal.score, 86);
  assert.equal(adult2.pillars.balance.score, 96);
  assert.equal(adult2.gutChecks.total, 1);
  assert.equal(adult2.gutChecks.matched, 1);
  assert.ok(adult2.keysPlayed['5:maj'], 'Should record F Major key played');

  const aiSummary = summarizeProfileForAi(adult2);
  assert.ok(aiSummary.includes('Groove:87%') && aiSummary.includes('F→Bb'), `Expected compact AI summary, got: ${aiSummary}`);
});

test('Placement Check accurately separates beginner vs intermediate takes & Today Session builds 4 interleaved blocks', () => {
  const beginnerRev = {
    ready: true,
    scores: { groove: 66, smooth: 68, pedal: 96, balance: 94 },
    telemetry: {
      keyEstimate: { root: 0, mode: 'maj', label: 'C Major' },
      uniqueChordsCount: 2,
      usesBothHands: false,
      usesSustainPedal: false,
      transitionDelays: [{ pair: 'C->G', delayMs: 220, leap: 7, pedalBlur: false }],
    },
  };
  const begPlace = evaluatePlacementTake(beginnerRev);
  assert.equal(begPlace.level, 1);
  assert.equal(begPlace.clearedLevels.length, 0);
  assert.ok(begPlace.reason.includes('66%') && begPlace.reason.includes('68%'));

  const intermRev = {
    ready: true,
    scores: { groove: 91, smooth: 92, pedal: 90, balance: 96 },
    telemetry: {
      keyEstimate: { root: 10, mode: 'maj', label: 'Bb Major' },
      uniqueChordsCount: 6,
      usesBothHands: true,
      usesSustainPedal: true,
      transitionDelays: [{ pair: 'F/C->C7', delayMs: 240, leap: 3, pedalBlur: false }],
    },
  };
  const intPlace = evaluatePlacementTake(intermRev);
  assert.equal(intPlace.level, 4);
  assert.deepEqual(intPlace.clearedLevels, [1, 2, 3]);
  assert.ok(intPlace.unitId.startsWith('L4'));

  let prof = createEmptySkillProfile('adult');
  prof = recordTakeIntoProfile(prof, intermRev, { nowMs: 1000 });
  prof.placedLevel = 2;
  const session = buildOfflineTodaySession(prof, COURSE_UNITS, null, 1000 + 24 * 3600 * 1000);
  assert.equal(session.blocks.length, 4, 'Interleaved session must have 4 blocks (Warmup, Core, Apply, Cold Retrieval)');
  assert.ok(session.blocks[0].title.includes('F/C → C7'), `Warmup should target slowest/due transition, got: ${session.blocks[0].title}`);
  assert.equal(session.blocks[0].reps, 3);
  assert.ok(session.blocks[1].unitId.startsWith('L2'), `Core unit should start at placedLevel 2, got: ${session.blocks[1].unitId}`);
  assert.equal(session.blocks[3].id, 'retrieval');
  assert.equal(session.blocks[3].cueMode, 'memory', 'Cold Retrieval block must fade guides to memory');
});

test('Gut-Check calibration & lossless v1->v2 localStorage migration preserve all legacy progress', () => {
  const cleanRev = { ready: true, scores: { groove: 92, smooth: 90, pedal: 96, balance: 96 }, primaryFocus: { type: 'celebrate' } };
  assert.equal(evaluateGutCheckMatch('smooth', cleanRev).matched, true);
  assert.equal(evaluateGutCheckMatch('rushed', cleanRev).matched, false);

  const blurRev = { ready: true, scores: { groove: 88, smooth: 84, pedal: 72, balance: 94 }, primaryFocus: { type: 'pedal' } };
  assert.equal(evaluateGutCheckMatch('fuzzy', blurRev).matched, true);

  const legacyV1 = {
    completedDays: [1, 6, 14],
    currentDay: 6,
    savedSongs: [{ title: 'Custom Song', sheet: '| C | G |' }],
    plainOnly: true,
    aiProvider: 'gemini',
    aiKey: 'demo-key-123',
  };
  const v2 = migrateSavedProfileStore(legacyV1, COURSE_UNITS);
  assert.equal(v2.schemaVersion, 2);
  assert.equal(v2.aiKey, 'demo-key-123');
  assert.equal(v2.plainOnly, true);
  assert.equal(v2.savedSongs.length, 1);
  assert.equal(v2.skillProfiles.adult.unitMastery.L1U1.status, 'done');
  assert.equal(v2.skillProfiles.adult.unitMastery.L2U1.status, 'done');
  assert.equal(v2.skillProfiles.adult.unitMastery.L4U5.status, 'done');
  assert.equal(v2.currentDay, 7, 'Legacy Day 6 should map cleanly to Unit L2U1 (day 7)');
  assert.equal(v2.skillProfiles.kid.takesAnalyzed, 0, 'Kid profile starts clean');

  // Re-migrating v2 must be idempotent
  const v2Again = migrateSavedProfileStore(v2, COURSE_UNITS);
  assert.deepEqual(v2Again.completedDays, v2.completedDays);
  assert.equal(v2Again.currentDay, v2.currentDay);
});

test('Promotes unitMastery in_progress -> done monotonically, honors skipUnitMastery, and sanitizes NaN/Infinity/corrupt stores', () => {
  // 1. in_progress -> done promotion & monotonic 'done' preservation
  const weakRev = { ready: true, scores: { groove: 70, smooth: 70, pedal: 95, balance: 94 }, telemetry: { uniqueChordsCount: 2, usesBothHands: false, usesSustainPedal: false, transitionDelays: [] } };
  const strongRev = { ready: true, scores: { groove: 96, smooth: 94, pedal: 95, balance: 94 }, telemetry: { uniqueChordsCount: 3, usesBothHands: false, usesSustainPedal: false, transitionDelays: [] } };
  let p = createEmptySkillProfile('adult');
  p = recordTakeIntoProfile(p, weakRev, { nowMs: 1000, unitId: 'L1U2' });
  assert.equal(p.unitMastery.L1U2.status, 'in_progress');
  p = recordTakeIntoProfile(p, strongRev, { nowMs: 2000, unitId: 'L1U2' });
  assert.equal(p.unitMastery.L1U2.status, 'done', 'Composite >= 85 must promote in_progress -> done');
  p = recordTakeIntoProfile(p, weakRev, { nowMs: 3000, unitId: 'L1U2' });
  assert.equal(p.unitMastery.L1U2.status, 'done', 'Done status must stay monotonic on later lower take');

  // skipUnitMastery leaves unitMastery untouched even if unitId is passed
  p = recordTakeIntoProfile(p, strongRev, { nowMs: 4000, unitId: 'L1U3', skipUnitMastery: true });
  assert.equal(p.unitMastery.L1U3, undefined, 'skipUnitMastery must not touch unitMastery');

  // 2. NaN / Infinity inputs & corrupt stored profile produce zero non-finite values
  const corruptProfile = {
    profileId: 'adult',
    takesAnalyzed: Infinity,
    lastSessionMs: NaN,
    placedLevel: NaN,
    pillars: {
      groove: { score: 150, samples: Infinity, history: [NaN, 82, Infinity, -10] },
      smooth: { score: NaN, samples: -3, history: ['bad', 90] },
      pedal: { score: Infinity, samples: 1, history: [NaN] },
      balance: { score: -Infinity, samples: 1, history: [Infinity] },
      fluency: { score: 80, samples: 1, history: [80] },
    },
    transitions: {
      'C->G': { attempts: Infinity, avgDelayMs: NaN, avgLeap: Infinity, misses: Infinity, pedalBlurs: NaN, streak: Infinity, lastSeenMs: NaN, nextReviewMs: Infinity },
    },
    keysPlayed: { '0:maj': { takes: Infinity, avgGroove: NaN, label: 'C Major' } },
    unitMastery: { L1U1: { status: 'in_progress', bestScore: NaN, attempts: Infinity, lastSeenMs: NaN, nextReviewMs: Infinity } },
    gutChecks: { total: 5, matched: 10 },
  };
  const toxicReview = {
    ready: true,
    scores: { groove: NaN, smooth: Infinity, pedal: NaN, balance: -Infinity },
    primaryFocus: { type: 'voicing' },
    telemetry: {
      keyEstimate: { root: 0, mode: 'maj', label: 'C Major' },
      uniqueChordsCount: 'not-a-number',
      usesBothHands: true,
      usesSustainPedal: true,
      transitionDelays: [
        { pair: 'C->G', delayMs: NaN, leap: Infinity, pedalBlur: false },
        { pair: 'G->F', delayMs: Infinity, leap: NaN, pedalBlur: true },
      ],
    },
  };
  const cleaned = recordTakeIntoProfile(corruptProfile, toxicReview, { nowMs: 5000, unitId: 'L1U1' });
  const assertAllFinite = (obj, path = '') => {
    if (typeof obj === 'number') {
      assert.ok(Number.isFinite(obj), `Non-finite number at ${path}: ${obj}`);
    } else if (Array.isArray(obj)) {
      obj.forEach((v, i) => assertAllFinite(v, `${path}[${i}]`));
    } else if (obj && typeof obj === 'object') {
      Object.entries(obj).forEach(([k, v]) => assertAllFinite(v, path ? `${path}.${k}` : k));
    }
  };
  assertAllFinite(cleaned);
  assert.ok(cleaned.gutChecks.matched <= cleaned.gutChecks.total, 'gutChecks.matched must be clamped <= total');

  const toxicPlacement = evaluatePlacementTake(toxicReview, cleaned);
  assert.ok(!toxicPlacement.reason.includes('NaN') && !toxicPlacement.reason.includes('Infinity'), `Corrupt placement reason: ${toxicPlacement.reason}`);
  for (const feel of ['smooth', 'rushed', 'fuzzy']) {
    const gc = evaluateGutCheckMatch(feel, toxicReview);
    assert.ok(!gc.message.includes('NaN') && !gc.message.includes('Infinity'), `Corrupt gut-check message: ${gc.message}`);
  }
  const aiSum = summarizeProfileForAi(cleaned);
  assert.ok(!aiSum.includes('NaN') && !aiSum.includes('Infinity') && !aiSum.includes('200%'), `Corrupt AI summary: ${aiSum}`);

  // 3. No-pedal evaluatePlacementTake has clean single-period punctuation
  const noPedalL2 = {
    ready: true,
    scores: { groove: 82, smooth: 82, pedal: 95, balance: 94 },
    telemetry: { keyEstimate: { root: 0, mode: 'maj', label: 'C Major' }, uniqueChordsCount: 3, usesBothHands: false, usesSustainPedal: false, transitionDelays: [] },
  };
  const npRes = evaluatePlacementTake(noPedalL2);
  assert.ok(!npRes.reason.includes('..'), `No-pedal reason must not contain double period: ${npRes.reason}`);
  assert.ok(!npRes.reason.includes('adding '), `No-pedal reason must not contain awkward "adding ...": ${npRes.reason}`);

  // 4. migrateSavedProfileStore filters invalid completedDays on both v1 and v2
  const dirtyV1 = migrateSavedProfileStore({ completedDays: [0, 99, 'bad', -1, 1.7, 2.5, 999, 1, 6], currentDay: 99 }, COURSE_UNITS);
  assert.deepEqual(dirtyV1.completedDays, [1, 7], 'v1 migration must ignore invalid/non-integer/out-of-range completedDays');
  const dirtyV2 = migrateSavedProfileStore({ schemaVersion: 2, completedDays: [0, 99, 'bad', -1, 2.5, 999, 1, 5], currentDay: 99 }, COURSE_UNITS);
  assert.deepEqual(dirtyV2.completedDays, [1, 5], 'v2 migration must filter invalid/non-integer/out-of-range completedDays');
});

// ============================================================================
// 12. Phase 2: Classical Repertoire, .mid Parser, Wait/Flow Engine & Waterfall
// ============================================================================
import {
  REPERTOIRE_PIECES,
  getRepertoirePiece,
  PRACTICE_DRILLS,
  getPracticeDrill,
  getPracticeDrillsForUnit,
  parseStandardMidiFile,
  createPieceSession,
  resolveNextCueMode,
} from '../src/repertoire.js';
import { PianoWaterfall } from '../src/waterfall.js';

console.log('\n12. Phase 2: Classical Repertoire, .mid Parser, Wait/Flow Engine & Cue Fading');

test('Curated 7 public-domain classical & blues pieces match curriculum repertoireIds with valid two-hand scores', () => {
  const expectedIds = [
    'reinagle_op1_no1',
    'bach_minuet_g',
    'midnight_blues_c',
    'beethoven_fur_elise',
    'burgmuller_la_candeur',
    'burgmuller_arabesque',
    'bach_prelude_c',
  ];
  assert.equal(REPERTOIRE_PIECES.length, 7, 'Expected exactly 7 curated pieces');

  const curriculumRepIds = COURSE_UNITS.filter(u => u.kind === 'repertoire').map(u => u.repertoireId);
  assert.equal(curriculumRepIds.length, 7, 'Expected exactly 7 repertoire units in curriculum');
  for (const id of expectedIds) {
    assert.ok(curriculumRepIds.includes(id), `Curriculum should link repertoireId "${id}"`);
    const piece = getRepertoirePiece(id);
    assert.ok(piece, `getRepertoirePiece("${id}") must resolve`);
    const expectedBars = id === 'midnight_blues_c' ? 12 : 16;
    const expectedSections = id === 'midnight_blues_c' ? 3 : 4;
    assert.equal(piece.totalBars, expectedBars, `${id} must be ${expectedBars} bars`);
    assert.equal(piece.sections.length, expectedSections, `${id} must have ${expectedSections} four-bar sections`);
    assert.ok(piece.notes.length >= 40, `${id} should have rich two-hand note data`);

    const hands = new Set(piece.notes.map(n => n.hand));
    assert.ok(hands.has('lh') && hands.has('rh'), `${id} must include both lh and rh hands`);

    let prevBeat = -1;
    let prevMidi = -1;
    for (const n of piece.notes) {
      assert.ok(Number.isInteger(n.midi) && n.midi >= 21 && n.midi <= 108, `${id} MIDI out of bounds: ${n.midi}`);
      assert.ok(n.vel >= 25 && n.vel <= 118, `${id} vel out of bounds: ${n.vel}`);
      assert.ok(n.dur > 0, `${id} dur must be > 0`);
      assert.ok(n.bar >= 1 && n.bar <= expectedBars, `${id} bar out of bounds: ${n.bar}`);
      assert.ok(n.beat > prevBeat || (n.beat === prevBeat && n.midi >= prevMidi), `${id} notes must be sorted by (beat, midi)`);
      if (n.finger !== undefined) {
        assert.ok(Number.isInteger(n.finger) && n.finger >= 1 && n.finger <= 5, `${id} invalid finger ${n.finger}`);
      }
      prevBeat = n.beat;
      prevMidi = n.midi;
    }
  }

  const bach = getRepertoirePiece('bach_minuet_g');
  assert.equal(bach.beatsPerMeasure, 3, 'Bach Minuet in G must be 3/4');
  const firstRh = bach.notes.filter(n => n.hand === 'rh' && n.bar === 1).map(n => n.midi);
  assert.deepEqual(firstRh, [74, 67, 69, 71, 72], 'Bach Minuet in G Bar 1 RH must match D5-G4-A4-B4-C5');

  const furElise = getRepertoirePiece('beethoven_fur_elise');
  assert.equal(furElise.beatsPerMeasure, 3, 'Für Elise must be 3/4');
  assert.ok(furElise.notes.some(n => n.midi === 76) && furElise.notes.some(n => n.midi === 75), 'Für Elise must contain iconic E5-D#5 motif');

  const prelude = getRepertoirePiece('bach_prelude_c');
  assert.equal(prelude.beatsPerMeasure, 4, 'Bach Prelude in C must be 4/4');
  assert.ok(prelude.notes.filter(n => n.bar === 1).length >= 8, 'Bach Prelude in C Bar 1 should have broken-chord texture');
});

test('24 Interactive Scale, Reading, Rhythm & Articulation Drills cover all 17 interactive units with fingerings, staccato, rests & 6/8 + 2/4 meters', () => {
  assert.equal(PRACTICE_DRILLS.length, 24, 'Expected 24 interactive Grand Staff practice drills');
  const interactiveUnits = COURSE_UNITS.filter(u => u.kind === 'interactive');
  assert.equal(interactiveUnits.length, 17, 'Expected 17 interactive units in 24-unit course');

  for (const unit of interactiveUnits) {
    assert.ok(unit.drillId, `${unit.id} must link a primary drillId`);
    const primary = getPracticeDrill(unit.drillId);
    assert.ok(primary, `getPracticeDrill("${unit.drillId}") must resolve for ${unit.id}`);
    const unitDrills = getPracticeDrillsForUnit(unit.id);
    assert.ok(unitDrills.length >= 1, `${unit.id} must have >=1 interactive drill`);
  }

  for (const drill of PRACTICE_DRILLS) {
    assert.equal(drill.isPracticeDrill, true, `${drill.id} must be tagged isPracticeDrill: true`);
    assert.ok(drill.notes.length >= 8, `${drill.id} must contain playable notes`);
    assert.ok(drill.notes.some(n => Number.isInteger(n.finger) && n.finger >= 1 && n.finger <= 5), `${drill.id} must include 1-5 fingering numbers`);
    for (const n of drill.notes) {
      assert.ok(Number.isInteger(n.midi) && n.midi >= 21 && n.midi <= 108, `${drill.id} MIDI out of bounds`);
      if (n.finger !== undefined) {
        assert.ok(Number.isInteger(n.finger) && n.finger >= 1 && n.finger <= 5, `${drill.id} invalid finger ${n.finger}`);
      }
    }
  }

  const cScale = getPracticeDrill('drill_c_major_scale');
  const scaleFingers = cScale.notes.filter(n => n.hand === 'rh' && n.bar <= 2).map(n => n.finger);
  assert.deepEqual(scaleFingers, [1, 2, 3, 1, 2, 3, 4, 5], 'C Major Scale ascending RH must have classic 1-2-3-1-2-3-4-5 thumb-under fingering');

  const fScale = getPracticeDrill('drill_d_f_scales');
  const fFingers = fScale.notes.filter(n => n.hand === 'rh' && n.bar <= 2).map(n => n.finger);
  assert.deepEqual(fFingers, [1, 2, 3, 4, 1, 2, 3, 4], 'F Major Scale ascending RH must use 1-2-3-4 | 1-2-3-4 fingering');

  const stac = getPracticeDrill('drill_staccato_touch');
  assert.ok(stac.notes.some(n => n.staccato), 'Staccato touch drill must flag staccato notes');

  const drill68 = getPracticeDrill('drill_compound_68');
  assert.equal(drill68.timeSig, '6/8', 'Compound meter drill must declare 6/8 timeSig');

  const drill24 = getPracticeDrill('drill_semiquavers_24');
  assert.equal(drill24.timeSig, '2/4', 'Semiquavers drill must declare 2/4 timeSig');
  assert.equal(drill24.showRests, true, 'Semiquavers drill must enable vector rests');
});

test('Round-trips encodeStandardMidiFile -> parseStandardMidiFile losslessly (pitches, timing <=5ms, vel, CC 64) + parses Format 1 & rejects corrupt buffers', () => {
  const bpm = 108;
  const origEvents = [
    { t: 0, type: 'cc', controller: 64, value: 120 },
    { t: 0, type: 'noteOn', midi: 48, vel: 64 },
    { t: 0, type: 'noteOn', midi: 64, vel: 92 },
    { t: 500, type: 'noteOff', midi: 48 },
    { t: 500, type: 'noteOff', midi: 64 },
    { t: 556, type: 'noteOn', midi: 55, vel: 70 },
    { t: 556, type: 'noteOn', midi: 67, vel: 96 },
    { t: 1050, type: 'noteOff', midi: 55 },
    { t: 1050, type: 'noteOff', midi: 67 },
    { t: 1100, type: 'cc', controller: 64, value: 0 },
  ];
  const encoded = encodeStandardMidiFile(origEvents, bpm);
  const parsed = parseStandardMidiFile(encoded, 'RoundTrip Test');
  assert.equal(parsed.source, 'midi-import');
  assert.equal(parsed.bpm, bpm);
  assert.equal(parsed.notes.length, 4, `Expected 4 round-tripped notes, got ${parsed.notes.length}`);

  const origNoteOns = origEvents.filter(e => e.type === 'noteOn');
  for (let i = 0; i < origNoteOns.length; i++) {
    const exp = origNoteOns[i];
    const got = parsed.notes[i];
    assert.equal(got.midi, exp.midi, `Pitch mismatch at note ${i}`);
    assert.equal(got.vel, exp.vel, `Velocity mismatch at note ${i}`);
    assert.ok(Math.abs(got.startMs - exp.t) <= 5, `Timing drift > 5ms at note ${i}: got ${got.startMs}ms vs ${exp.t}ms`);
  }
  assert.equal(parsed.pedalEvents.length, 2, 'Should preserve both CC 64 pedal events');
  assert.equal(parsed.pedalEvents[0].value, 120);
  assert.equal(parsed.pedalEvents[1].value, 0);

  // Synthetic Format 1 multi-track MIDI with running status + 0x90 vel=0 Note Off + 3/4 time sig + Track Name
  const makeChunk = (tag, body) => {
    const len = body.length;
    return [
      tag.charCodeAt(0), tag.charCodeAt(1), tag.charCodeAt(2), tag.charCodeAt(3),
      (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff,
      ...body,
    ];
  };
  const header = makeChunk('MThd', [0x00, 0x01, 0x00, 0x03, 0x01, 0xe0]); // Format 1, 3 tracks, 480 TPQ
  const titleBytes = [...'Minuet Test'].map(c => c.charCodeAt(0));
  const trkMeta = makeChunk('MTrk', [
    0x00, 0xff, 0x03, titleBytes.length, ...titleBytes, // Track Name
    0x00, 0xff, 0x51, 0x03, 0x09, 0x27, 0xc0,           // 600,000 us = 100 BPM
    0x00, 0xff, 0x58, 0x04, 0x03, 0x02, 0x18, 0x08,     // 3/4 time signature
    0x00, 0xff, 0x2f, 0x00,
  ]);
  // Track 1 (RH, higher mean pitch, using running status & 0x90 vel=0 note-off!)
  const trkRh = makeChunk('MTrk', [
    0x00, 0x90, 74, 88,         // D5 on at tick 0
    0x83, 0x60, 74, 0,          // running status 0x90 vel=0 off at tick 480
    0x00, 76, 90,               // running status E5 on at tick 480
    0x83, 0x60, 76, 0,          // off at tick 960
    0x00, 0xff, 0x2f, 0x00,
  ]);
  // Track 2 (LH, lower mean pitch)
  const trkLh = makeChunk('MTrk', [
    0x00, 0x91, 48, 66,         // C3 on at tick 0
    0x87, 0x40, 0x81, 48, 0,    // off at tick 960
    0x00, 0xff, 0x2f, 0x00,
  ]);
  const f1Bytes = new Uint8Array([...header, ...trkMeta, ...trkRh, ...trkLh]);
  const f1Parsed = parseStandardMidiFile(f1Bytes);
  assert.equal(f1Parsed.title, 'Minuet Test');
  assert.equal(f1Parsed.bpm, 100);
  assert.equal(f1Parsed.beatsPerMeasure, 3);
  assert.equal(f1Parsed.notes.length, 3);
  assert.equal(f1Parsed.notes.find(n => n.midi === 74).hand, 'rh', 'Higher Format 1 track must assign rh');
  assert.equal(f1Parsed.notes.find(n => n.midi === 48).hand, 'lh', 'Lower Format 1 track must assign lh');

  // Corrupt / truncated buffers must fail gracefully (throw Error, no unhandled crash)
  assert.throws(() => parseStandardMidiFile(new Uint8Array([1, 2, 3])), /too short|MThd/i);
  assert.throws(() => parseStandardMidiFile(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0])), /MThd/i);
  assert.throws(() => parseStandardMidiFile(f1Bytes.slice(0, 24)), /Truncated/i);
});

test('createPieceSession supports LH/RH/Both, Wait/Flow modes, speeds, 4-bar loops, Adaptive Cue Fading & Skill Profile feed', () => {
  const bach = getRepertoirePiece('bach_minuet_g');

  // Wait-Mode RH only at 75% speed, Bars 1-4 loop
  const waitSess = createPieceSession(bach, {
    hand: 'rh',
    mode: 'wait',
    speed: 0.75,
    startBar: 1,
    endBar: 4,
    cueMode: 'full',
  });
  assert.ok(waitSess.slices.length > 10, 'Bars 1-4 RH should produce ordered Wait-Mode slices');
  assert.ok(waitSess.accompanimentNotes.length >= 4, 'RH practice must isolate LH notes into accompanimentNotes');
  assert.ok(waitSess.waterfallBlocks.some(b => b.hand === 'lh' && b.dimmed === true), 'LH waterfall blocks should be dimmed during RH practice');
  assert.ok(waitSess.waterfallBlocks.some(b => b.hand === 'rh' && b.dimmed === false), 'RH waterfall blocks should stay bright');

  // Verify speed scaling (75% -> 4/3 msPerBeat compared to 100%)
  const fastSess = createPieceSession(bach, { hand: 'rh', mode: 'wait', speed: 1.0, startBar: 1, endBar: 4 });
  assert.ok(waitSess.msPerBeat > fastSess.msPerBeat * 1.3, '75% speed must scale msPerBeat accurately');

  // Wrong note does not advance slice; right note completes slice and exposes LH accompaniment
  const s0 = waitSess.getCurrentSlice();
  assert.deepEqual(s0.targetMidis, [74], 'Slice 0 of Bach Minuet RH must target D5 (74)');
  const wrong = waitSess.handleNoteOn(60, 80);
  assert.equal(wrong.wrongNote, true);
  assert.equal(wrong.sliceCompleted, false);
  assert.equal(waitSess.getCurrentSlice().idx, 0);

  const right = waitSess.handleNoteOn(74, 86);
  assert.equal(right.matched, true);
  assert.equal(right.sliceCompleted, true);
  assert.equal(waitSess.getCurrentSlice().idx, 1, 'Correct hit must advance to slice 1');
  const accomp0 = waitSess.getAccompanimentForSlice(0);
  assert.ok(accomp0.length >= 2 && accomp0.every(n => n.hand === 'lh'), 'Slice 0 accompaniment must schedule LH notes');

  // Flow-Mode scoring -> Skill-Profile-compatible review
  const flowSess = createPieceSession(bach, { hand: 'both', mode: 'flow', speed: 1.0, startBar: 1, endBar: 2 });
  for (const pn of flowSess.practiceNotes) {
    const r = flowSess.recordFlowNoteOn(pn.midi, pn.vel, pn.startMs + 18);
    assert.equal(r.matched, true);
  }
  const flowOut = flowSess.finishFlowTake();
  assert.equal(flowOut.stats.pitchAccuracy, 100);
  assert.ok(flowOut.review.scores.groove >= 90);
  assert.equal(flowOut.review.telemetry.usesBothHands, true);

  let prof = createEmptySkillProfile('adult');
  prof = recordTakeIntoProfile(prof, flowOut.review, { nowMs: 1700000000000, unitId: 'L2U6' });
  assert.equal(prof.takesAnalyzed, 1, 'Flow-Mode review must feed directly into recordTakeIntoProfile');
  assert.ok(prof.pillars.groove.score >= 90);
  assert.ok(prof.pillars.balance.score !== null);

  // Adaptive Cue Fading progression: Full (0..1) -> Ghost (2..3) -> Memory (4+)
  assert.equal(resolveNextCueMode('full', 0), 'full');
  assert.equal(resolveNextCueMode('full', 1), 'full');
  assert.equal(resolveNextCueMode('full', 2), 'ghost');
  assert.equal(resolveNextCueMode('ghost', 3), 'ghost');
  assert.equal(resolveNextCueMode('ghost', 4), 'memory');
});

test('PianoWaterfall supports Wait-Mode cursor freeze/resume, wait targets & cueMode, and SoundEngine metronome supports 3/4 meter', () => {
  const wf = new PianoWaterfall(null);
  wf.scheduleFallingNotes([
    { midi: 55, startMs: 0, endMs: 500, vel: 66, hand: 'lh', dimmed: true },
    { midi: 74, startMs: 0, endMs: 500, vel: 88, hand: 'rh', dimmed: false },
  ], 0, 1000);
  assert.equal(wf.fallingNotes[0].hand, 'lh');
  assert.equal(wf.fallingNotes[0].dimmed, true);

  wf.setPlaybackCursorMs(250);
  assert.equal(wf.frozenMs, 250);
  wf.setWaitTargetMidis([74]);
  assert.equal(wf.waitTargetMidis.has(74), true);
  wf.setCueMode('ghost');
  assert.equal(wf.cueMode, 'ghost');
  wf.setCueMode('memory');
  assert.equal(wf.cueMode, 'memory');
  wf.resumeFromCursorMs(250, 2000);
  assert.equal(wf.frozenMs, null);
  assert.equal(wf.fallingStartPerf, 1750);

  // Verify explicit hand coloring overrides midi < 60 fallback
  const lhAboveC4 = wf._colorsForMidi(62, false, true, 'lh');
  const rhAboveC4 = wf._colorsForMidi(62, false, true, 'rh');
  assert.notEqual(lhAboveC4.fill, rhAboveC4.fill, 'Explicit hand must color LH above C4 differently from RH');

  // Verify 3/4 metronome genuinely cycles beats 0, 1, 2, 0, 1, 2 via real tick closure
  const se = new SoundEngine();
  se.enabled = false;
  const seenBeats = [];
  let capturedTick = null;
  const origSetInterval = globalThis.setInterval;
  const origClearInterval = globalThis.clearInterval;
  globalThis.setInterval = (fn) => { capturedTick = fn; return 42; };
  globalThis.clearInterval = () => {};
  try {
    se.startMetronome(120, (b) => seenBeats.push(b), 'all', 3);
    assert.equal(typeof capturedTick, 'function', 'startMetronome must schedule tick callback');
    for (let i = 0; i < 5; i++) capturedTick();
    se.stopMetronome();
  } finally {
    globalThis.setInterval = origSetInterval;
    globalThis.clearInterval = origClearInterval;
  }
  assert.deepEqual(seenBeats, [0, 1, 2, 0, 1, 2], `Expected 3/4 beat cycle, got ${JSON.stringify(seenBeats)}`);

  // Verify scheduleFallingNotes resets prior frozenMs and waitTargetMidis
  wf.setPlaybackCursorMs(400);
  wf.setWaitTargetMidis([60, 64]);
  wf.scheduleFallingNotes([{ midi: 60, startMs: 0, endMs: 300, vel: 80 }], 0, 3000);
  assert.equal(wf.frozenMs, null, 'scheduleFallingNotes must reset frozenMs');
  assert.equal(wf.waitTargetMidis.size, 0, 'scheduleFallingNotes must clear waitTargetMidis');

  // Verify non-numeric string beatsPerBar falls back safely to 4/4 without NaN
  const safeBeats = [];
  let safeTick = null;
  globalThis.setInterval = (fn) => { safeTick = fn; return 43; };
  globalThis.clearInterval = () => {};
  try {
    se.startMetronome(120, (b) => safeBeats.push(b), 'all', 'abc');
    for (let i = 0; i < 4; i++) safeTick();
    se.stopMetronome();
  } finally {
    globalThis.setInterval = origSetInterval;
    globalThis.clearInterval = origClearInterval;
  }
  assert.deepEqual(safeBeats, [0, 1, 2, 3, 0], `Expected safe 4/4 fallback for "abc", got ${JSON.stringify(safeBeats)}`);
});

test('Phase 2 Hardening: rejects hostile uint32/VLQ .mid buffers, fixes Arabesque Slice 0, no-pedal Flow pillar, monotonic cue fading & parser/session edge cases', () => {
  // 1. Corrupt 22-byte .mid with JUNK chunk length 0xFFFFFFF8 (-8 signed) & 0x80000000 (-2^31 signed) must throw cleanly (no hang)
  const junkNeg8 = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0,
    0x4a, 0x55, 0x4e, 0x4b, 0xff, 0xff, 0xff, 0xf8,
  ]);
  const junkHighBit = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0,
    0x4a, 0x55, 0x4e, 0x4b, 0x80, 0x00, 0x00, 0x00,
  ]);
  assert.throws(() => parseStandardMidiFile(junkNeg8), /Truncated MIDI chunk/i);
  assert.throws(() => parseStandardMidiFile(junkHighBit), /Truncated MIDI chunk/i);

  // 2. Hostile 37-byte .mid with tpq=1 + valid 4-byte max VLQ delta (0xFF 0xFF 0xFF 0x7F) must throw cleanly without OOM
  const hugeVlqMid = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 1, // Format 0, 1 track, tpq = 1
    0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 15,
    0xff, 0xff, 0xff, 0x7f, 0x90, 60, 80,
    0x01, 0x80, 60, 0,
    0x00, 0xff, 0x2f, 0x00,
  ]);
  assert.equal(hugeVlqMid.length, 37);
  assert.throws(() => parseStandardMidiFile(hugeVlqMid), /maximum supported/i);

  // 3. Burgmüller Arabesque Bars 1-4 RH Wait-Mode Slice 0 must NOT dump 17 Bar 1-2 intro LH notes at delayMs=0
  const arab = getRepertoirePiece('burgmuller_arabesque');
  const arabRh = createPieceSession(arab, { hand: 'rh', mode: 'wait', startBar: 1, endBar: 4, speed: 1.0 });
  const arabAccomp0 = arabRh.getAccompanimentForSlice(0);
  assert.ok(arabAccomp0.length <= 4, `Arabesque RH Slice 0 must have <= 4 accomp notes, got ${arabAccomp0.length}`);
  assert.ok(arabAccomp0.every(n => n.hand === 'lh'), 'Arabesque RH Slice 0 accomp must be LH notes');

  // 4. No-pedal Flow-Mode take must leave profile.pillars.pedal.score === null
  const bach = getRepertoirePiece('bach_minuet_g');
  const noPedalFlow = createPieceSession(bach, { hand: 'both', mode: 'flow', startBar: 1, endBar: 2 });
  for (const pn of noPedalFlow.practiceNotes) {
    noPedalFlow.recordFlowNoteOn(pn.midi, pn.vel, pn.startMs + 10);
  }
  const noPedalOut = noPedalFlow.finishFlowTake();
  assert.equal(noPedalOut.review.telemetry.usesSustainPedal, false);
  assert.ok(noPedalOut.review.scores.pedal >= 95, `Expected no-pedal score >= 95, got ${noPedalOut.review.scores.pedal}`);
  const cleanProf = recordTakeIntoProfile(createEmptySkillProfile('adult'), noPedalOut.review, { nowMs: 1700000000000 });
  assert.equal(cleanProf.pillars.pedal.score, null, 'No-pedal Flow-Mode take must leave pillars.pedal.score === null');

  // 5. Monotonic resolveNextCueMode never downgrades Ghost or Memory back to Full on a clean pass
  assert.equal(resolveNextCueMode('ghost', 1), 'ghost', 'Ghost mode must not downgrade to Full on 1 clean pass');
  assert.equal(resolveNextCueMode('memory', 1), 'memory', 'Memory mode must not downgrade to Full on 1 clean pass');
  assert.equal(resolveNextCueMode('memory', 0), 'memory', 'Memory mode must not downgrade on 0 passes');
  assert.equal(resolveNextCueMode('ghost', 4), 'memory', 'Ghost mode must still advance to Memory at 4 passes');

  // 6a. endBar: 0 clamps cleanly to 1 instead of expanding to totalBars
  const bar0Sess = createPieceSession(bach, { startBar: 1, endBar: 0 });
  assert.equal(bar0Sess.endBar, 1, `Expected endBar: 0 to clamp to 1, got ${bar0Sess.endBar}`);

  // 6b. Compact keyboardRange octave-folded chord re-strike must NOT increment wrongHits
  const foldPiece = {
    id: 'fold_test',
    title: 'Fold Test',
    bpm: 100,
    beatsPerMeasure: 4,
    totalBars: 1,
    notes: [
      { midi: 43, beat: 0, dur: 1, vel: 68, hand: 'lh', bar: 1 },
      { midi: 67, beat: 0, dur: 1, vel: 88, hand: 'rh', bar: 1 },
    ],
  };
  const foldSess = createPieceSession(foldPiece, {
    hand: 'both',
    mode: 'wait',
    keyboardRange: { minMidi: 48, maxMidi: 72 },
  });
  const hitFold = foldSess.handleNoteOn(55, 80); // 55 (G3) folds to out-of-range 43 (G2)
  assert.equal(hitFold.matched, true);
  assert.equal(hitFold.matchedTarget, 43);
  const restrikeFold = foldSess.handleNoteOn(55, 80); // re-strike folded G3 before playing G4
  assert.equal(restrikeFold.wrongNote, false, 'Re-striking octave-folded already-hit note must not count as wrong');
  assert.equal(foldSess.getProgress().wrongHits, 0, 'wrongHits must stay 0 on folded re-strike');

  // 6c. MIDI velocity = 1 in recordFlowNoteOn must NOT inflate to 127
  const velFlow = createPieceSession(foldPiece, { hand: 'both', mode: 'flow' });
  velFlow.recordFlowNoteOn(43, 1, 0);   // very soft LH vel = 1 (should NOT become 127!)
  velFlow.recordFlowNoteOn(67, 90, 0);  // normal RH vel = 90
  const velOut = velFlow.finishFlowTake();
  assert.ok(velOut.review.scores.balance >= 85, `Expected vel=1 LH under vel=90 RH balance >= 85, got ${velOut.review.scores.balance}`);

  // 6d. 0xF8 realtime byte ignored cleanly without breaking running status + 6/8 time signature denominator scaling
  const trkRtBody = [
    0x00, 0xff, 0x58, 0x04, 0x06, 0x03, 0x18, 0x08, // 6/8 -> 3 quarter-note beats/bar
    0x00, 0xf8,                                     // realtime clock before note
    0x00, 0x90, 60, 80,                             // C4 noteOn (sets running status 0x90)
    0x00, 0xf8,                                     // realtime clock mid-running-status
    0x83, 0x60, 60, 0,                              // running status 0x90 C4 noteOff at tick 480
    0x00, 0xff, 0x2f, 0x00,
  ];
  const rtMid = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, trkRtBody.length,
    ...trkRtBody,
  ]);
  const rtParsed = parseStandardMidiFile(rtMid, 'RT 6-8');
  assert.equal(rtParsed.beatsPerMeasure, 3, `Expected 6/8 to scale to 3 quarter-note beats/bar, got ${rtParsed.beatsPerMeasure}`);
  assert.equal(rtParsed.notes.length, 1, 'Expected 0xF8 realtime bytes to be ignored cleanly preserving running status');
  assert.equal(rtParsed.notes[0].midi, 60);
});

// ============================================================================
// 13. Phase 3: Gemini Helium JSON Mode, 4-Bar Micro-Etude & Song Simplifier
// ============================================================================
import {
  parseAndValidateAiEtude,
  simplifySongForLevel,
  matchTargetNotes,
  summarizeTakeForAiPrompt,
  buildTakeAiQuestionPrompt,
  buildAcousticTakeAiPrompt,
  parseAiPlayableDemos,
} from '../src/coach.js';

console.log('\n13. Phase 3: Gemini Helium JSON Mode, 4-Bar Micro-Etude & Song Simplifier');

test('buildGeminiRequestPayload supports responseMimeType JSON mode, blocks google_search+JSON conflict, and enforces valid thinkingLevel', () => {
  assert.equal(GEMINI_DEFAULT_MODEL, 'gemini-helium');
  assert.equal(resolveGeminiModel('gemini'), 'gemini-helium');

  // JSON mode with useSearch: true MUST omit tools (Gemini rejects tools + application/json)
  const jsonPayload = buildGeminiRequestPayload({
    prompt: 'Compose a 4-bar drill',
    useSearch: true,
    thinkingLevel: 'MEDIUM',
    responseMimeType: 'application/json',
  });
  assert.equal(jsonPayload.generationConfig.responseMimeType, 'application/json');
  assert.equal(jsonPayload.generationConfig.thinkingConfig.thinkingLevel, 'MEDIUM');
  assert.equal(jsonPayload.generationConfig.thinkingConfig.thinkingBudget, undefined);
  assert.equal(jsonPayload.tools, undefined, 'tools must NOT be sent when responseMimeType is set');

  // Text mode with useSearch: true MUST still include google_search tool
  const searchPayload = buildGeminiRequestPayload({
    prompt: 'Look up Hey Jude chords',
    useSearch: true,
    thinkingLevel: 'INVALID_LEVEL', // invalid -> clamped to LOW
    responseMimeType: null,
  });
  assert.equal(searchPayload.generationConfig.responseMimeType, undefined);
  assert.equal(searchPayload.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  assert.deepEqual(searchPayload.tools, [{ google_search: {} }]);

  // HIGH and XHIGH pass through cleanly
  const highPayload = buildGeminiRequestPayload({ prompt: 'Deep check', thinkingLevel: 'HIGH' });
  const xhighPayload = buildGeminiRequestPayload({ prompt: 'Deepest check', thinkingLevel: 'XHIGH' });
  assert.equal(highPayload.generationConfig.thinkingConfig.thinkingLevel, 'HIGH');
  assert.equal(xhighPayload.generationConfig.thinkingConfig.thinkingLevel, 'XHIGH');

  // Thought parts filtered out cleanly even when JSON is returned
  const extracted = extractGeminiResponseText({
    candidates: [{
      content: {
        parts: [
          { thought: true, text: 'Internal chain of thought about voice leading' },
          { text: '{"title":"Smooth F to Bb","notes":[]}' },
        ],
      },
    }],
  });
  assert.equal(extracted, '{"title":"Smooth F to Bb","notes":[]}');
  assert.ok(!extracted.includes('Internal chain of thought'));
});

test('parseAndValidateAiEtude validates, clamps, strips fences/HTML, rejects bad payloads & plugs directly into createPieceSession + PianoWaterfall', () => {
  const fencedJson = [
    'Here is your custom micro-etude:',
    '```json',
    JSON.stringify({
      title: '<b>Smooth F/C to C7 Glide</b>',
      goal: 'Let the top <i>C5</i> sing like a bell while bass shifts warmly.',
      key: 'F Major',
      bpm: 86,
      beatsPerMeasure: 4,
      notes: [
        { midi: 48, beat: 0, dur: 2, vel: 60, hand: 'lh' },
        { midi: 65, beat: 0, dur: 1, vel: 84, hand: 'rh' },
        { midi: 69, beat: 1, dur: 1, vel: 86, hand: 'rh' },
        { midi: 72, beat: 2, dur: 2, vel: 90, hand: 'rh' },
        { midi: 48, beat: 4, dur: 4, vel: 62, hand: 'lh' },
        { midi: 64, beat: 4, dur: 2, vel: 82, hand: 'rh' },
        { midi: 70, beat: 6, dur: 2, vel: 86, hand: 'rh' },
      ],
      pedal: [
        { beat: 0, value: 127 },
        { beat: 3.9, value: 0 },
        { beat: 4.1, value: 127 },
        { beat: 7.9, value: 0 },
      ],
      chordLabels: [
        { beat: 0, chord: 'F/C' },
        { beat: 4, chord: 'C7' },
      ],
    }),
    '```',
  ].join('\n');

  const etude = parseAndValidateAiEtude(fencedJson);
  assert.equal(etude.isAiDrill, true);
  assert.ok(etude.id.startsWith('ai_drill_'));
  assert.equal(etude.title, 'Smooth F/C to C7 Glide', 'HTML tags must be stripped from title');
  assert.ok(!etude.goal.includes('<i>'), 'HTML tags must be stripped from goal');
  assert.equal(etude.key, 'F Major');
  assert.equal(etude.bpm, 86);
  assert.equal(etude.beatsPerMeasure, 4);
  assert.equal(etude.totalBars, 2);
  assert.equal(etude.notes.length, 7);
  assert.equal(etude.pedal.length, 4);
  assert.equal(etude.chordLabels.length, 2);
  assert.equal(etude.noteBlocks.length, 7);
  assert.equal(etude.events.length, 14); // 7 noteOn + 7 noteOff

  // Direct interoperability with createPieceSession (RH Wait-Mode + LH auto-accompaniment)
  const sess = createPieceSession(etude, { hand: 'rh', mode: 'wait', speed: 1.0 });
  assert.equal(sess.slices.length, 5, 'Should create 5 RH Wait-Mode slices');
  assert.deepEqual(sess.getCurrentSlice().targetMidis, [65]);
  const hit = sess.handleNoteOn(65, 84);
  assert.equal(hit.matched, true);
  assert.equal(hit.sliceCompleted, true);
  const accomp0 = sess.getAccompanimentForSlice(0);
  assert.equal(accomp0.length, 1);
  assert.equal(accomp0[0].midi, 48);

  // Direct interoperability with PianoWaterfall
  const wf = new PianoWaterfall(null);
  wf.scheduleFallingNotes(etude.noteBlocks, 0, 1000);
  assert.equal(wf.fallingNotes.length, 7);

  // Out-of-range clamping & 256-note cap
  const extremeNotes = [];
  for (let i = 0; i < 310; i++) {
    extremeNotes.push({
      midi: i === 0 ? 5 : (i === 1 ? 127 : 60 + (i % 12)),
      beat: i === 0 ? -4 : (i === 1 ? 99 : (i % 16) * 0.5),
      dur: i === 0 ? 0.01 : (i === 1 ? 25 : 0.5),
      vel: i === 0 ? 2 : (i === 1 ? 200 : 80),
    });
  }
  const clampedLow = parseAndValidateAiEtude({ bpm: 10, beatsPerMeasure: 1, notes: extremeNotes });
  assert.equal(clampedLow.bpm, 48, 'BPM below 48 must clamp to 48');
  assert.equal(clampedLow.beatsPerMeasure, 2, 'beatsPerMeasure below 2 must clamp to 2');
  assert.equal(clampedLow.notes.length, 256, 'Must cap notes at 256 max');
  assert.ok(clampedLow.notes.every(n => n.midi >= 21 && n.midi <= 108));
  assert.ok(clampedLow.notes.every(n => n.vel >= 24 && n.vel <= 118));
  assert.ok(clampedLow.notes.every(n => n.dur >= 0.125 && n.dur <= 8));
  assert.ok(clampedLow.notes.every(n => n.beat >= 0 && n.beat <= 32));
  assert.ok(clampedLow.notes.some(n => n.midi === 21), 'MIDI 5 must clamp to 21');
  assert.ok(clampedLow.notes.some(n => n.midi === 108), 'MIDI 127 must clamp to 108');

  const clampedHigh = parseAndValidateAiEtude({ bpm: 300, beatsPerMeasure: 9, notes: [{ midi: 60, beat: 0 }] });
  assert.equal(clampedHigh.bpm, 160, 'BPM above 160 must clamp to 160');
  assert.equal(clampedHigh.beatsPerMeasure, 6, 'beatsPerMeasure above 6 must clamp to 6');

  // Clean rejection of malformed/empty payloads
  assert.throws(() => parseAndValidateAiEtude(null), /Invalid AI micro-etude/i);
  assert.throws(() => parseAndValidateAiEtude('not json at all'), /Invalid AI micro-etude/i);
  assert.throws(() => parseAndValidateAiEtude('[]'), /Invalid AI micro-etude/i);
  assert.throws(() => parseAndValidateAiEtude('{"title":"Empty","notes":[]}'), /missing or empty notes/i);
  assert.throws(() => parseAndValidateAiEtude('{"notes":[{"midi":"bad","beat":"bad"}]}'), /no valid notes/i);
});

test('simplifySongForLevel simplifies chords accurately across Levels 1-3 + Original without mutating source songs or lyrics', () => {
  const letItBe = SONG_LIBRARY.find(s => /let it be/i.test(s.title));
  const vienna = SONG_LIBRARY.find(s => /vienna/i.test(s.title));
  const autumn = SONG_LIBRARY.find(s => /autumn leaves/i.test(s.title));
  const viennaSnapshot = JSON.stringify(vienna);
  const autumnSnapshot = JSON.stringify(autumn);

  // Let It Be (pure triads already) -> Level 1 preserves lyrics, directives, and :2 beats untouched
  const libL1 = simplifySongForLevel(letItBe, 1);
  assert.equal(libL1.changesCount, 0);
  assert.equal(libL1.chordPro, letItBe.sheet);

  // Vienna: Level 1 strips slash bass, 7ths, aug, and 9sus4 while preserving directives, lyrics, and :beats
  const vL1 = simplifySongForLevel(vienna, 1);
  assert.ok(vL1.changesCount >= 12, `Expected >= 12 simplified chords on Vienna L1, got ${vL1.changesCount}`);
  assert.ok(vL1.chordPro.includes('{title: Vienna}') && vL1.chordPro.includes('{key: Bb}') && vL1.chordPro.includes('{tempo: 64}'));
  assert.ok(vL1.chordPro.includes('[D:1]afraid [D:1]'), 'D9sus4:1 must simplify to D:1 keeping exact :1 suffix and lyric');
  assert.ok(vL1.chordPro.includes('[Dm:2]what you want'), 'Dm/A:2 must strip slash bass to Dm:2');
  assert.ok(vL1.chordPro.includes('[Bb:2]just get old'), 'Bb/F:2 must strip slash bass to Bb:2');
  assert.ok(!vL1.chordPro.includes('D9sus4') && !vL1.chordPro.includes('Dm/A') && !vL1.chordPro.includes('Am7'));

  // Vienna: Level 2 preserves slash bass (Dm/A, Bb/F, Ebm/Gb) and dom7/m7 while simplifying D9sus4 -> D7 & Bbaug -> Bb
  const vL2 = simplifySongForLevel(vienna, 2);
  assert.ok(vL2.chordPro.includes('[Dm/A:2]what you want'), 'Level 2 must preserve slash bass Dm/A');
  assert.ok(vL2.chordPro.includes('[Bb/F:2]just get old'), 'Level 2 must preserve slash bass Bb/F');
  assert.ok(vL2.chordPro.includes('[Am7:1]even get [D7:1]'), 'Level 2 must preserve m7 and dom7');
  assert.ok(vL2.chordPro.includes('[D7:1]afraid'), 'Level 2 must simplify D9sus4 -> D7');
  assert.ok(vL2.chordPro.includes('| Bb D7 | Eb Ebm/Gb |'), 'Level 2 must simplify Bbaug -> Bb while keeping Ebm/Gb');

  // Vienna: Level 3 preserves slash bass & 7ths and simplifies D9sus4 -> Dsus4
  const vL3 = simplifySongForLevel(vienna, 3);
  assert.ok(vL3.chordPro.includes('[Dsus4:1]afraid'), 'Level 3 must simplify D9sus4 -> Dsus4');
  assert.ok(vL3.chordPro.includes('[Dm/A:2]') && vL3.chordPro.includes('[Am7:1]'));

  // Original / Level 4 returns exact untouched original
  const vOrig = simplifySongForLevel(vienna, 'original');
  const vL4 = simplifySongForLevel(vienna, 4);
  assert.equal(vOrig.chordPro, vienna.sheet);
  assert.equal(vOrig.changesCount, 0);
  assert.equal(vL4.chordPro, vienna.sheet);

  // Autumn Leaves: Level 1 -> triads, Level 2 -> keeps m7/7 and simplifies maj7/m7b5, Level 3 -> preserves all 7ths
  const aL1 = simplifySongForLevel(autumn, 1);
  assert.ok(aL1.chordPro.includes('| Am | D | G | C |') && aL1.chordPro.includes('| F#dim | B | Em | Em |'));
  const aL2 = simplifySongForLevel(autumn, 2);
  assert.ok(aL2.chordPro.includes('| Am7 | D7 | G | C |') && aL2.chordPro.includes('| F#dim | B7 | Em7 | Em7 |'));
  const aL3 = simplifySongForLevel(autumn, 3);
  assert.equal(aL3.chordPro, autumn.sheet);

  // Extended jazz tensions test: G13 -> G7, Cmaj9 -> Cmaj7, D9sus4 -> Dsus4, Dm11 -> Dm7, E7b9 -> E7
  const jazzSheet = '{title: Jazz Test}\n{c: Chorus}\n[Cmaj9:2]Fly [Dm11:2]me [G13:2]to [E7b9:2]the [D9sus4:2]moon [G/B:2]tonight [Fmaj7:2]now';
  const jL1 = simplifySongForLevel({ chordPro: jazzSheet }, 1);
  assert.ok(jL1.chordPro.includes('[C:2]Fly [Dm:2]me [G:2]to [E:2]the [D:2]moon [G:2]tonight [F:2]now'));
  const jL3 = simplifySongForLevel({ chordPro: jazzSheet }, 3);
  assert.ok(jL3.chordPro.includes('[Cmaj7:2]Fly [Dm7:2]me [G7:2]to [E7:2]the [Dsus4:2]moon [G/B:2]tonight [Fmaj7:2]now'));

  // Strict immutability check on SONG_LIBRARY entries
  assert.equal(JSON.stringify(vienna), viennaSnapshot, 'simplifySongForLevel must NEVER mutate source song');
  assert.equal(JSON.stringify(autumn), autumnSnapshot, 'simplifySongForLevel must NEVER mutate source song');
});

test('Phase 3 Hardening: multi-fence/brace JSON extraction, meter-aware beat ceiling, unclosed tag strip, invalid simplify levels, Cm(maj7) & per-profile savedDrills sanitization', () => {
  // 1a. Non-JSON fence before ```json block
  const multiFence = parseAndValidateAiEtude(
    'Pulse:\n```text\n1 2 3 4\n```\nEtude:\n```json\n{"title":"SecondFence","notes":[{"midi":64,"beat":0,"dur":1}]}\n```'
  );
  assert.equal(multiFence.title, 'SecondFence');
  assert.equal(multiFence.notes.length, 1);

  // 1b. Prose containing {C} -> {G} braces before JSON
  const afterBraces = parseAndValidateAiEtude(
    'Here is a drill for {C} -> {G}:\n{"title":"AfterBraces","notes":[{"midi":60,"beat":0,"dur":1}]}'
  );
  assert.equal(afterBraces.title, 'AfterBraces');
  assert.equal(afterBraces.notes[0].midi, 60);

  // 1c. Small JSON snippet without notes before real etude JSON
  const multiJson = parseAndValidateAiEtude(
    'Profile: {"weak":"smooth"}\nEtude: {"title":"RealEtude","notes":[{"midi":67,"beat":0,"dur":1}]}'
  );
  assert.equal(multiJson.title, 'RealEtude');
  assert.equal(multiJson.notes[0].midi, 67);

  // 1c2. Empty {"notes":[]} example in prose before real populated etude JSON must not short-circuit
  const emptyBeforeReal = parseAndValidateAiEtude(
    'Example: {"notes":[]}\nReal: {"title":"Real","notes":[{"midi":60,"beat":0,"dur":1}]}'
  );
  assert.equal(emptyBeforeReal.title, 'Real');
  assert.equal(emptyBeforeReal.notes.length, 1);
  assert.equal(emptyBeforeReal.notes[0].midi, 60);
  assert.throws(() => parseAndValidateAiEtude('{"notes":[]}'), /missing or empty notes/i);

  // 1d. 2/4 beat overflow stays strictly within 8 * beatsPerMeasure (16 beats) and preserves pedal in createPieceSession
  const meter24 = parseAndValidateAiEtude({
    title: '2/4 Beat Overflow',
    bpm: 80,
    beatsPerMeasure: 2,
    notes: [
      { midi: 48, beat: 0, dur: 1, hand: 'lh' },
      { midi: 60, beat: 32, dur: 1, hand: 'rh' },
    ],
    pedal: [
      { beat: 0, value: 127 },
      { beat: 32, value: 0 },
    ],
  });
  assert.equal(meter24.totalBars, 8);
  assert.ok(meter24.notes.every(n => n.beat >= 0 && n.beat <= 15.875 && n.bar >= 1 && n.bar <= 8));
  assert.equal(meter24.pedal[1].beat, 16, 'Pedal beat must clamp to 8 * beatsPerMeasure = 16');
  const sess24 = createPieceSession(meter24, { startBar: 1, endBar: meter24.totalBars });
  assert.equal(sess24.sectionNotes.length, 2);
  assert.equal(sess24.sectionPedalEvents.length, 2, 'Clamped pedal event at beat 16 must be preserved by createPieceSession');

  // 1e. Unclosed HTML tags / stray angle brackets stripped cleanly
  const unclosedHtml = parseAndValidateAiEtude({
    title: 'Hello <script>alert(1)',
    goal: 'Play <img src=x onerror=alert(1)',
    notes: [{ midi: 60, beat: 0, dur: 1 }],
  });
  assert.ok(!unclosedHtml.title.includes('<') && !unclosedHtml.title.includes('>'));
  assert.ok(!unclosedHtml.goal.includes('<') && !unclosedHtml.goal.includes('>'));

  // 2a. simplifySongForLevel invalid levels fall back to 'original' with changesCount === 0
  const vienna = SONG_LIBRARY.find(s => /vienna/i.test(s.title));
  for (const badLevel of [0, -1, '   ', false, 99, null, 'abc']) {
    const res = simplifySongForLevel(vienna, badLevel);
    assert.equal(res.level, 'original', `Expected level ${JSON.stringify(badLevel)} to fall back to original`);
    assert.equal(res.changesCount, 0, `Expected changesCount 0 for invalid level ${JSON.stringify(badLevel)}`);
    assert.equal(res.chordPro, vienna.sheet);
  }

  // 2b. Parenthesized & lowercase minor-major-7th chords simplify cleanly across L1/L2/L3
  const minMajSheet = '[Cm(maj7):2]one [Cm(Maj7):2]two [Cmin(maj7):2]three [Cmmaj7:2]four';
  assert.equal(simplifySongForLevel(minMajSheet, 1).chordPro, '[Cm:2]one [Cm:2]two [Cm:2]three [Cm:2]four');
  assert.equal(simplifySongForLevel(minMajSheet, 2).chordPro, '[Cm7:2]one [Cm7:2]two [Cm7:2]three [Cm7:2]four');
  assert.equal(simplifySongForLevel(minMajSheet, 3).chordPro, '[Cm7:2]one [Cm7:2]two [Cm7:2]three [Cm7:2]four');

  // 3a. Corrupt savedDrills hydration sanitization in migrateSavedProfileStore & sanitizeSavedDrills
  const corruptStore = migrateSavedProfileStore({
    schemaVersion: 2,
    savedDrills: [
      null,
      'not-an-object',
      ['array-item'],
      { id: '', notes: [{ midi: 60, beat: 0 }] },
      { id: 'bad_null_notes', profileId: 'adult', title: 'Bad', notes: [null, { midi: 'NaN', beat: 0 }], sections: 'bad' },
      {
        id: 'recoverable_drill',
        profileId: 'adult',
        title: 'Clean <img src=x onerror=alert(1)',
        goal: '<b>Sing</b> <svg onload=1',
        bpm: 999,
        beatsPerMeasure: 1,
        sections: 'not-an-array',
        notes: [null, { midi: 120, beat: 50, dur: 0.01, vel: 999 }, { midi: 50, beat: 0, dur: 1 }],
        pedal: [null, { beat: 50, value: 200 }],
      },
    ],
  }, COURSE_UNITS);
  assert.equal(corruptStore.savedDrills.length, 1, 'Corrupt and 0-valid-note drills must be discarded');
  const recovered = corruptStore.savedDrills[0];
  assert.equal(recovered.id, 'recoverable_drill');
  assert.equal(recovered.bpm, 160);
  assert.equal(recovered.beatsPerMeasure, 2);
  assert.ok(!recovered.title.includes('<') && !recovered.goal.includes('<'));
  assert.ok(Array.isArray(recovered.sections) && recovered.sections.length > 0, 'Malformed sections must rebuild to valid array');
  assert.equal(recovered.notes.length, 2, 'Null note entry must be filtered out while keeping valid notes');
  assert.ok(recovered.notes.every(n => n.midi >= 21 && n.midi <= 108 && n.beat <= 15.875));
  const recoveredSess = createPieceSession(recovered, { startBar: 1, endBar: recovered.totalBars });
  assert.equal(recoveredSess.sectionNotes.length, 2);

  // 3b. Per-profile 12-drill cap preserves 12 Adult + 12 Kid drills (24 total) without cross-profile eviction
  const mixedRaw = [];
  for (let i = 1; i <= 15; i++) {
    mixedRaw.push({ id: `adult_${i}`, profileId: 'adult', title: `Adult ${i}`, notes: [{ midi: 60, beat: 0, dur: 1 }] });
  }
  for (let i = 1; i <= 15; i++) {
    mixedRaw.push({ id: `kid_${i}`, profileId: 'kid', title: `Kid ${i}`, notes: [{ midi: 64, beat: 0, dur: 1 }] });
  }
  const capped = sanitizeSavedDrills(mixedRaw);
  const adultCapped = capped.filter(d => d.profileId === 'adult');
  const kidCapped = capped.filter(d => d.profileId === 'kid');
  assert.equal(capped.length, 24, 'Per-profile cap must keep 12 adult + 12 kid = 24 total');
  assert.equal(adultCapped.length, 12);
  assert.equal(kidCapped.length, 12);
  assert.deepEqual(adultCapped.map(d => d.id), Array.from({ length: 12 }, (_, i) => `adult_${i + 1}`));
  assert.deepEqual(kidCapped.map(d => d.id), Array.from({ length: 12 }, (_, i) => `kid_${i + 1}`));
});

await testAsync('callOptionalAiTutor OpenAI path handles null/omitted responseMimeType cleanly and enables JSON mode case-insensitively', async () => {
  const origFetch = globalThis.fetch;
  const captured = [];
  globalThis.fetch = async (url, init) => {
    captured.push({ url, body: JSON.parse(init.body) });
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'openai-ok' } }] }),
    };
  };
  try {
    // a. Explicit null responseMimeType must succeed without throwing and omit response_format
    const resNull = await callOptionalAiTutor({
      provider: 'openai',
      apiKey: 'unit-test-openai-key',
      prompt: 'Give one short piano coaching tip.',
      responseMimeType: null,
    });
    assert.equal(resNull, 'openai-ok');
    assert.equal(captured[0].url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(captured[0].body.response_format, undefined, 'null responseMimeType must omit response_format');

    // b. Omitted responseMimeType (default) must also succeed and omit response_format
    const resOmitted = await callOptionalAiTutor({
      provider: 'openai',
      apiKey: 'unit-test-openai-key',
      prompt: 'Give another tip.',
    });
    assert.equal(resOmitted, 'openai-ok');
    assert.equal(captured[1].body.response_format, undefined, 'omitted responseMimeType must omit response_format');

    // c. Case-insensitive APPLICATION/JSON must set response_format: { type: 'json_object' }
    const resJson = await callOptionalAiTutor({
      provider: 'openai',
      apiKey: 'unit-test-openai-key',
      prompt: 'Return JSON only.',
      responseMimeType: 'APPLICATION/JSON',
    });
    assert.equal(resJson, 'openai-ok');
    assert.deepEqual(
      captured[2].body.response_format,
      { type: 'json_object' },
      'APPLICATION/JSON must set OpenAI response_format to json_object'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ============================================================================
// 14. Grand Staff Sheet Music Engraving Engine (src/notation.js)
// ============================================================================
import {
  parseKeySignature,
  midiToStaffNote,
  classifyNoteDuration,
  buildSheetScoreFromSong,
  buildSheetScoreFromCourseUnit,
  buildGrandStaffLayout,
  renderGrandStaffSvg,
  analyzePieceTheory,
  analyzeSongTheoryLinks,
} from '../src/notation.js';

console.log('\n14. Grand Staff Sheet Music Engraving Engine');

test('parseKeySignature & midiToStaffNote spell sharps, flats & Middle C accurately', () => {
  const gMaj = parseKeySignature('G Major');
  assert.equal(gMaj.sharps, 1);
  assert.equal(gMaj.flats, 0);
  assert.equal(gMaj.accByLetter.F, 1);

  const ebMaj = parseKeySignature('Eb Major');
  assert.equal(ebMaj.flats, 3);
  assert.equal(ebMaj.preferFlats, true);
  assert.equal(ebMaj.accByLetter.B, -1);
  assert.equal(ebMaj.accByLetter.E, -1);
  assert.equal(ebMaj.accByLetter.A, -1);

  const midC = midiToStaffNote(60, gMaj);
  assert.equal(midC.letter, 'C');
  assert.equal(midC.octave, 4);
  assert.equal(midC.diatonicStep, 28);

  const fSharpInG = midiToStaffNote(66, gMaj);
  assert.equal(fSharpInG.letter, 'F');
  assert.equal(fSharpInG.accidental, 1);

  const bFlatInEb = midiToStaffNote(70, ebMaj);
  assert.equal(bFlatInEb.letter, 'B');
  assert.equal(bFlatInEb.accidental, -1);

  assert.equal(classifyNoteDuration(4).kind, 'whole');
  assert.equal(classifyNoteDuration(3).kind, 'dotted-half');
  assert.equal(classifyNoteDuration(2).kind, 'half');
  assert.equal(classifyNoteDuration(1).kind, 'quarter');
  assert.equal(classifyNoteDuration(0.5).kind, 'eighth');
});

test('buildGrandStaffLayout & renderGrandStaffSvg engrave Bach Minuet in G with 4 bars/system, vector clefs & Cue Fading', () => {
  const bach = getRepertoirePiece('bach_minuet_g');
  assert.ok(bach);

  // Full 16-bar piece -> 4 systems of 4 bars
  const fullLayout = buildGrandStaffLayout(bach, { startBar: 1, endBar: 16, barsPerSystem: 4, cueMode: 'full' });
  assert.equal(fullLayout.systems.length, 4, '16-bar piece should lay out as 4 systems of 4 bars');
  assert.equal(fullLayout.keySig.sharps, 1, 'Minuet in G must have 1 sharp in key signature');

  // 4-bar loop -> 1 crisp system
  const svgFull = renderGrandStaffSvg(bach, { startBar: 1, endBar: 4, barsPerSystem: 4, cueMode: 'full' });
  assert.ok(svgFull.includes('data-sheet-system="0"'));
  assert.ok(!svgFull.includes('data-sheet-system="1"'), 'Bars 1-4 should fit in 1 system');
  assert.ok(svgFull.includes('sheet-note-label'), 'Full cue mode must render note letter labels');
  assert.ok(svgFull.includes('class="sheet-clef"'), 'Must use vector SVG clefs (not fragile Plane-1 Unicode)');
  assert.ok(!svgFull.includes('𝄞') && !svgFull.includes('𝄢'), 'Must never rely on Plane-1 Unicode clef glyphs');

  // Memory cue mode -> pure sight-reading with ZERO note letters
  const svgMem = renderGrandStaffSvg(bach, { startBar: 1, endBar: 4, barsPerSystem: 4, cueMode: 'memory' });
  assert.ok(!svgMem.includes('sheet-note-label'), 'Memory cue mode must hide all note letter labels');
});

test('buildSheetScoreFromSong converts Song Builder two-hand arrangement (Let It Be) into Grand Staff SVG with chord symbols', () => {
  const letItBe = SONG_LIBRARY.find(s => /let it be/i.test(s.title));
  assert.ok(letItBe);
  const parsed = parseChordSheet(letItBe.sheet, letItBe.title);
  const song = buildLessonFromSong({ ...parsed, bpm: letItBe.bpm, source: 'library' });
  const arr = arrangeSongForPiano(song, { startBar: 0, style: 'auto', speed: 1.0 });
  const score = buildSheetScoreFromSong(song, arr);

  assert.ok(score.notes.length >= 24, 'Song sheet score must contain quantized two-hand notes');
  assert.ok(score.notes.some(n => n.hand === 'rh'), 'Must include RH treble notes');
  assert.ok(score.notes.some(n => n.hand === 'lh'), 'Must include LH bass notes');
  assert.equal(score.chordMarkers.length, song.bars.length, 'Chord markers must align 1-to-1 with song bars');

  const svg = renderGrandStaffSvg(score, { startBar: 1, endBar: Math.min(8, score.totalBars), barsPerSystem: 4, cueMode: 'full', showTheory: true });
  assert.ok(svg.includes('data-sheet-bar-hit="1"'));
  assert.ok(svg.includes('>C<') && svg.includes('>G<') && svg.includes('>Am<'), 'Song sheet SVG must display chord symbols above staff');
  assert.ok(svg.includes('sheet-theory-tag'), 'Song sheet SVG must render Roman numeral theory tags when showTheory=true');
  const svgOff = renderGrandStaffSvg(score, { startBar: 1, endBar: Math.min(8, score.totalBars), barsPerSystem: 4, cueMode: 'full', showTheory: false });
  assert.ok(!svgOff.includes('sheet-theory-tag'), 'Song sheet SVG must hide Roman numeral tags when showTheory=false');
});

test('analyzePieceTheory & analyzeSongTheoryLinks connect classical pieces, custom MIDI & Song Builder songs to Course Units', () => {
  // 1. All 7 curated repertoire pieces have full bar annotations, phrase section insights, and valid Course Unit links
  for (const p of REPERTOIRE_PIECES) {
    const theory = analyzePieceTheory(p, COURSE_UNITS);
    assert.equal(theory.bars.length, p.totalBars, `${p.id} must have ${p.totalBars} bar theory annotations`);
    assert.equal(theory.sections.length, p.sections.length, `${p.id} must have ${p.sections.length} phrase section summaries`);
    assert.ok(theory.concepts.length >= 3, `${p.id} must link to >=3 Course Theory Units`);
    for (const c of theory.concepts) {
      assert.ok(c.day >= 1 && c.day <= COURSE_UNITS.length, `Invalid unit day for ${c.unitId}`);
    }
    const svgOn = renderGrandStaffSvg(p, { startBar: 1, endBar: 4, chordMarkers: theory.chordMarkers, showTheory: true });
    assert.ok(svgOn.includes('sheet-theory-tag'), `${p.id} must render Roman numeral tags when showTheory=true`);
    const svgOff = renderGrandStaffSvg(p, { startBar: 1, endBar: 4, chordMarkers: theory.chordMarkers, showTheory: false });
    assert.ok(!svgOff.includes('sheet-theory-tag'), `${p.id} must hide Roman numeral tags when showTheory=false`);
  }

  // 1b. Grand Staff SVG renders 1-5 fingering numbers in Full/Ghost cue modes, hides them in Memory mode, and renders 6/8 timeSig
  const cScaleDrill = getPracticeDrill('drill_c_major_scale');
  const svgScaleFull = renderGrandStaffSvg(cScaleDrill, { startBar: 1, endBar: 4, cueMode: 'full' });
  assert.ok(svgScaleFull.includes('sheet-finger-num'), 'Scale drill SVG in Full mode must render 1-5 fingering numbers');
  const svgScaleMem = renderGrandStaffSvg(cScaleDrill, { startBar: 1, endBar: 4, cueMode: 'memory' });
  assert.ok(!svgScaleMem.includes('sheet-finger-num'), 'Scale drill SVG in Memory mode must hide fingering numbers');

  const drill68 = getPracticeDrill('drill_compound_68');
  const svg68 = renderGrandStaffSvg(drill68, { startBar: 1, endBar: 4, cueMode: 'full' });
  assert.ok(svg68.includes('>6<') && svg68.includes('>8<'), '6/8 drill SVG must engrave compound 6/8 time signature');

  // 1c. Staccato dots, vector rests, 2/4 semiquavers, and live Course Unit chord sheet music
  const stacDrill = getPracticeDrill('drill_staccato_touch');
  const svgStac = renderGrandStaffSvg(stacDrill, { startBar: 1, endBar: 4, cueMode: 'full' });
  assert.ok(svgStac.includes('sheet-staccato-dot'), 'Staccato drill SVG must engrave .sheet-staccato-dot dots');

  const restDrill = getPracticeDrill('drill_eighth_rests');
  const svgRest = renderGrandStaffSvg(restDrill, { startBar: 1, endBar: 4, cueMode: 'full' });
  assert.ok(svgRest.includes('sheet-rest'), 'Rests drill SVG must engrave vector .sheet-rest symbols');

  const semi24 = getPracticeDrill('drill_semiquavers_24');
  const svg24 = renderGrandStaffSvg(semi24, { startBar: 1, endBar: 4, cueMode: 'full' });
  assert.ok(svg24.includes('>2<') && svg24.includes('>4<') && svg24.includes('sheet-rest'), '2/4 semiquavers drill SVG must engrave 2/4 timeSig & rests');

  for (const u of COURSE_UNITS) {
    const unitScore = buildSheetScoreFromCourseUnit(u);
    assert.equal(unitScore.totalBars, u.steps.length, `${u.id} chord sheet score must have 1 bar per step`);
    assert.equal(unitScore.chordMarkers.length, u.steps.length, `${u.id} chord sheet score must label every step`);
    const uSvg = renderGrandStaffSvg(unitScore, { startBar: 1, endBar: unitScore.totalBars, chordMarkers: unitScore.chordMarkers, showTheory: true });
    assert.ok(uSvg.includes('sheet-note-col') && uSvg.includes('data-sheet-bar-hit="1"'), `${u.id} chord sheet SVG must engrave notes & bar hit targets`);
  }

  // 2. Dynamic analysis on a custom 2-bar C -> G7 MIDI piece
  const customPiece = {
    id: 'custom_midi_test',
    title: 'Custom Etude',
    key: 'C Major',
    beatsPerMeasure: 4,
    totalBars: 2,
    notes: [
      { midi: 48, beat: 0, dur: 4, vel: 70, hand: 'lh', bar: 1 },
      { midi: 60, beat: 0, dur: 2, vel: 80, hand: 'rh', bar: 1 },
      { midi: 64, beat: 0, dur: 2, vel: 80, hand: 'rh', bar: 1 },
      { midi: 67, beat: 0, dur: 2, vel: 80, hand: 'rh', bar: 1 },
      { midi: 43, beat: 4, dur: 4, vel: 70, hand: 'lh', bar: 2 },
      { midi: 59, beat: 4, dur: 2, vel: 80, hand: 'rh', bar: 2 },
      { midi: 62, beat: 4, dur: 2, vel: 80, hand: 'rh', bar: 2 },
      { midi: 65, beat: 4, dur: 2, vel: 80, hand: 'rh', bar: 2 },
    ],
  };
  const dyn = analyzePieceTheory(customPiece, COURSE_UNITS);
  assert.equal(dyn.bars[0].roman, 'I', 'Dynamic analyzer should detect Bar 1 as I (C Major)');
  assert.ok(dyn.bars[1].roman === 'V7' || dyn.bars[1].roman === 'V', `Expected Bar 2 V/V7, got ${dyn.bars[1].roman}`);
  assert.ok(dyn.concepts.some(c => c.unitId === 'L1U3' || c.unitId === 'L3U1'), 'Should link dominant 7th custom piece to magnet/7th unit');

  // 3. Song Builder theory links for Let It Be (I-V-vi-IV + Gospel turnaround) & Autumn Leaves (7ths + ii-V-I)
  const letItBe = SONG_LIBRARY.find(s => /let it be/i.test(s.title));
  const libSong = buildLessonFromSong({ ...parseChordSheet(letItBe.sheet, letItBe.title), bpm: letItBe.bpm });
  const libLinks = analyzeSongTheoryLinks(libSong, COURSE_UNITS);
  assert.ok(libLinks.some(l => l.unitId === 'L2U1'), 'Let It Be should link to L2U1 (Hit-Song Loop)');
  assert.ok(libLinks.some(l => l.unitId === 'L4U3' || l.unitId === 'L2U3'), 'Let It Be should link to turnaround / slash bass unit');

  const autumn = SONG_LIBRARY.find(s => /autumn leaves/i.test(s.title));
  const autSong = buildLessonFromSong({ ...parseChordSheet(autumn.sheet, autumn.title), bpm: autumn.bpm });
  const autLinks = analyzeSongTheoryLinks(autSong, COURSE_UNITS);
  assert.ok(autLinks.some(l => l.unitId === 'L3U1' || l.unitId === 'L4U1'), 'Autumn Leaves should link to 7th / Jazz ii-V-I unit');
});

// ============================================================================
// 15. Jam Studio: Voicing Flavors, MIDI Loop Extraction, Safe Notes & Melody Partner
// ============================================================================
import {
  JAM_GROOVES,
  JAM_FLAVORS,
  JAM_PRESETS,
  buildPresetBars,
  getDiatonicPaletteForKey,
  applyVoicingFlavor,
  extractChordLoopFromMidiTake,
  getSafeNotesForChordBar,
  parseMelodyPromptStyle,
  generateOfflineMelodyForLoop,
  buildGeminiMelodyPromptPayload,
  parseAndValidateAiMelody,
  buildJamSheetScore,
  parseNoteNameToMidi,
  extractChordTimelineFromRecording,
  generateOfflineRecordingMelody,
  buildGeminiRecordingMelodyPromptPayload,
  parseAndValidateRecordingMelody,
  buildRecordingMelodySheetScore,
  CIRCLE_OF_FIFTHS,
  getWheelKeyNeighborhood,
  findChordOnWheel,
  explainWheelChordInKey,
  renderChordWheelSvg,
} from '../src/jam_studio.js';

console.log('\n15. Jam Studio: Looper, 4 Voicing Flavors, Safe Notes, AI Melody Partner & Chord Wheel');

test('applyVoicingFlavor transforms 1-5-6-4 across Triads, Smooth, Pop (add9/7) and Jazz Shell voicings', () => {
  const key = { root: 0, mode: 'maj', label: 'C Major' };
  const raw = buildPresetBars('pop_1564', key);
  assert.deepEqual(raw.map(b => b.symbol), ['C', 'G', 'Am', 'F']);

  const triads = applyVoicingFlavor(raw, 'triads', key);
  assert.equal(triads[0].symbol, 'C');

  const smooth = applyVoicingFlavor(raw, 'smooth', key);
  assert.ok(smooth[1].sharedMidis.length >= 1, 'Smooth C -> G must keep shared note G');
  assert.ok(smooth[3].sharedMidis.length >= 2, 'Smooth Am -> F must keep 2 shared notes (A, C)');

  const pop = applyVoicingFlavor(raw, 'pop', key);
  assert.deepEqual(pop.map(b => b.symbol), ['Cadd9', 'G6', 'Am7', 'Fmaj7']);

  const jazz = applyVoicingFlavor(raw, 'jazz', key);
  assert.deepEqual(jazz.map(b => b.symbol), ['Cmaj7', 'G7', 'Am7', 'Fmaj7']);
  assert.equal(jazz[0].lhMidis.length, 2, 'Jazz flavor should build 2-note LH shell bass');
});

test('extractChordLoopFromMidiTake detects 4-bar chord loop from raw MIDI events & getSafeNotesForChordBar separates chord vs scale tones', () => {
  const events = [
    { t: 0, type: 'noteOn', midi: 60 }, { t: 10, type: 'noteOn', midi: 64 }, { t: 20, type: 'noteOn', midi: 67 },
    { t: 1000, type: 'noteOn', midi: 55 }, { t: 1010, type: 'noteOn', midi: 59 }, { t: 1020, type: 'noteOn', midi: 62 },
    { t: 2000, type: 'noteOn', midi: 57 }, { t: 2010, type: 'noteOn', midi: 60 }, { t: 2020, type: 'noteOn', midi: 64 },
    { t: 3000, type: 'noteOn', midi: 53 }, { t: 3010, type: 'noteOn', midi: 57 }, { t: 3020, type: 'noteOn', midi: 60 },
  ];
  const key = { root: 0, mode: 'maj', label: 'C Major' };
  const loop = extractChordLoopFromMidiTake(events, key, 4);
  assert.equal(loop.length, 4);
  assert.deepEqual(loop.map(b => b.symbol), ['C', 'G', 'Am', 'F']);

  const safePop = getSafeNotesForChordBar(loop[0], key, 'ballad', 60, 72);
  assert.ok(safePop.chordToneMidis.includes(60) && safePop.chordToneMidis.includes(64) && safePop.chordToneMidis.includes(67));
  assert.ok(safePop.scaleMidis.includes(62) && !safePop.scaleMidis.includes(61), 'D4 is safe in C Major, C#4 is not');

  const safeBlues = getSafeNotesForChordBar(loop[0], key, 'blues', 60, 72);
  assert.ok(safeBlues.blueNoteMidis.includes(63), 'Blues mode must include blue note Eb4 (63)');
});

test('Offline + Gemini Helium AI Melody Partner generate valid, playable melodies and engrave cleanly on Grand Staff', () => {
  const key = { root: 0, mode: 'maj', label: 'C Major' };
  const bars = applyVoicingFlavor(buildPresetBars('pop_1564', key), 'pop', key);

  const mel1 = generateOfflineMelodyForLoop(bars, { key, groove: 'ballad', variation: 1 });
  const mel2 = generateOfflineMelodyForLoop(bars, { key, groove: 'waltz', variation: 2 });
  assert.equal(mel1.source, 'local');
  assert.ok(mel1.notes.length >= 10, '4-bar ballad melody should have >=10 notes');
  assert.equal(mel2.beatsPerMeasure, 3, 'Waltz melody must use 3/4 meter');
  assert.ok(mel1.notes.every(n => n.midi >= 60 && n.midi <= 84 && n.dur > 0));

  const payload = buildGeminiMelodyPromptPayload(bars, { key, groove: 'bossa', bpm: 98, variation: 1 });
  assert.equal(payload.generationConfig.responseMimeType, 'application/json');
  assert.equal(payload.generationConfig.thinkingConfig.thinkingLevel, 'LOW');

  const aiMel = parseAndValidateAiMelody(
    '```json\n{"title":"Sunset Hook","tip":"Targets chord 3rds on downbeats.","notes":[{"bar":1,"offset":0,"dur":1,"midi":76},{"bar":1,"offset":2,"dur":1,"midi":72},{"bar":2,"offset":0,"dur":2,"midi":74},{"bar":3,"offset":0,"dur":1,"midi":72},{"bar":4,"offset":0,"dur":2,"midi":69}]}\n```',
    bars,
    'ballad'
  );
  assert.equal(aiMel.source, 'ai');
  assert.equal(aiMel.title, 'Sunset Hook');
  assert.equal(aiMel.notes.length, 5);
  assert.throws(() => parseAndValidateAiMelody('not json', bars, 'ballad'));

  const score = buildJamSheetScore(bars, aiMel, { key, groove: 'ballad', bpm: 84 });
  const svg = renderGrandStaffSvg(score, { startBar: 1, endBar: 4, chordMarkers: score.chordMarkers, showTheory: true });
  assert.ok(svg.includes('Cadd9') && svg.includes('Fmaj7') && svg.includes('sheet-note-col'));
  const palette = getDiatonicPaletteForKey(key);
  assert.ok(palette.length >= 8 && palette.some(c => c.symbol === 'Dm' && c.roman === 'ii') && palette.some(c => c.symbol === 'G7' && c.roman === 'V7'));
});

test('Interactive Circle of Fifths Chord Wheel computes 6-chord key neighborhoods, explains borrowed/diatonic chords & renders SVG with progression path', () => {
  assert.equal(CIRCLE_OF_FIFTHS.length, 12, 'Circle of Fifths must have 12 clock positions');
  const gHood = getWheelKeyNeighborhood({ root: 7, mode: 'maj' });
  assert.equal(gHood.keyLabel, 'G Major');
  assert.equal(gHood.sigShort, '1♯');
  assert.equal(Object.keys(gHood.inKeyMap).length, 6, 'Key neighborhood must highlight exactly 6 diatonic slices');
  assert.equal(gHood.inKeyMap['outer:1'].roman, 'I');
  assert.equal(gHood.inKeyMap['outer:0'].roman, 'IV');
  assert.equal(gHood.inKeyMap['outer:2'].roman, 'V');

  const fmSlice = findChordOnWheel({ root: 5, q: 'm' });
  assert.equal(fmSlice.ring, 'inner');
  assert.equal(fmSlice.symbol, 'Fm');
  const borrowedInfo = explainWheelChordInKey(fmSlice, { root: 0, mode: 'maj' });
  assert.equal(borrowedInfo.inKey, false);
  assert.ok(/Borrowed Minor/i.test(borrowedInfo.badge), 'Fm in C Major should be explained as Borrowed Minor iv');

  const path = [findChordOnWheel({ root: 0, q: '' }), findChordOnWheel({ root: 7, q: '' }), findChordOnWheel({ root: 9, q: 'm' }), findChordOnWheel({ root: 5, q: '' })];
  const wheelSvg = renderChordWheelSvg({ key: { root: 0, mode: 'maj' }, activeSlice: path[0], pathSlices: path });
  assert.ok(wheelSvg.includes('data-wheel-slice="1"') && wheelSvg.includes('wheel-prog-path') && wheelSvg.includes('C Major'));
});

test('Recording-Aligned Melody Partner extracts exact chord timeline, parses flexible Gemini JSON & stays above recorded chords', () => {
  assert.equal(parseNoteNameToMidi('E5'), 76);
  assert.equal(parseNoteNameToMidi('F#4'), 66);
  assert.equal(parseNoteNameToMidi('Bb4'), 70);

  const take = {
    durationMs: 6000,
    events: [
      { t: 0, type: 'noteOn', midi: 48 }, { t: 10, type: 'noteOn', midi: 60 }, { t: 15, type: 'noteOn', midi: 64 }, { t: 20, type: 'noteOn', midi: 67 },
      { t: 1600, type: 'noteOn', midi: 45 }, { t: 1610, type: 'noteOn', midi: 57 }, { t: 1615, type: 'noteOn', midi: 60 }, { t: 1620, type: 'noteOn', midi: 64 },
      { t: 3200, type: 'noteOn', midi: 41 }, { t: 3210, type: 'noteOn', midi: 53 }, { t: 3215, type: 'noteOn', midi: 57 }, { t: 3220, type: 'noteOn', midi: 60 },
      { t: 4600, type: 'noteOn', midi: 43 }, { t: 4610, type: 'noteOn', midi: 55 }, { t: 4615, type: 'noteOn', midi: 59 }, { t: 4620, type: 'noteOn', midi: 62 },
    ],
  };
  const key = { root: 0, mode: 'maj', label: 'C Major' };
  const timeline = extractChordTimelineFromRecording(take, key);
  assert.equal(timeline.spans.length, 4, 'Should extract 4 exact recorded chord spans');
  assert.deepEqual(timeline.spans.map(s => s.symbol), ['C', 'Am', 'F', 'G']);

  const offlineMel = generateOfflineRecordingMelody(timeline, { key, groove: 'ballad', variation: 1 });
  assert.ok(offlineMel.notes.length >= 8, 'Offline recording melody should generate rich singing notes across all spans');
  assert.ok(offlineMel.notes.every(n => n.midi >= 66 && n.tMs >= 0 && n.tMs < 6000 && n.durMs >= 200));

  const geminiPayload = buildGeminiRecordingMelodyPromptPayload(timeline, { key, groove: 'ballad', variation: 1 });
  assert.ok(geminiPayload.systemInstruction?.parts?.[0]?.text?.includes('"tMs"'), 'Gemini recording payload must carry camelCase systemInstruction with tMs schema');

  // Verify flexible parsing (note strings like "E5", seconds vs ms, "melody" array key)
  const parsedRec = parseAndValidateRecordingMelody(
    '{"title":"Take Partner","tip":"Sings above chords.","melody":[{"timeSec":0.1,"durSec":0.8,"note":"E5"},{"timeSec":1.6,"durSec":0.7,"note":"G5"},{"timeSec":3.2,"durSec":0.9,"note":"A5"},{"timeSec":4.6,"durSec":1.0,"note":"G5"}]}',
    6000
  );
  assert.equal(parsedRec.source, 'ai');
  assert.equal(parsedRec.notes.length, 4);
  assert.equal(parsedRec.notes[0].midi, 76);
  assert.equal(parsedRec.notes[0].tMs, 100);

  // Also verify hardened loop melody parser accepts note strings & nested bars!
  const loopBars = applyVoicingFlavor(buildPresetBars('pop_1564', key), 'smooth', key);
  const loopFlex = parseAndValidateAiMelody(
    '{"title":"Flex","bars":[{"bar":1,"notes":[{"offset":0,"dur":2,"note":"E5"},{"offset":2,"dur":2,"note":"G5"}]},{"bar":2,"notes":[{"offset":0,"dur":2,"note":"D5"},{"offset":2,"dur":2,"note":"B4"}]}]}',
    loopBars,
    'ballad'
  );
  assert.equal(loopFlex.notes.length, 4);
  assert.equal(loopFlex.notes[0].midi, 76);

  const recScore = buildRecordingMelodySheetScore(timeline, parsedRec, key);
  const recSvg = renderGrandStaffSvg(recScore, { startBar: 1, endBar: 4, chordMarkers: recScore.chordMarkers, showTheory: true });
  assert.ok(recSvg.includes('sheet-note-col') && recSvg.includes('>C<') && recSvg.includes('>Am<'));
});

test('Custom Melody Vibe Prompt shapes both Gemini payloads and offline Loop & Recording melodies', () => {
  const key = { root: 0, mode: 'maj', label: 'C Major' };
  const bars = applyVoicingFlavor(buildPresetBars('pop_1564', key), 'smooth', key);

  const parsedStyle = parseMelodyPromptStyle('  <High> sparkling playful fast run\nwith energy  ');
  assert.equal(parsedStyle.clean, 'High sparkling playful fast run with energy');
  assert.equal(parsedStyle.density, 'dense');
  assert.equal(parsedStyle.registerShift, 4);
  assert.equal(parsedStyle.staccato, true);

  // 1) Gemini payloads embed custom vibe cleanly for both Loop and My Recording
  const loopGemini = buildGeminiMelodyPromptPayload(bars, {
    key,
    groove: 'ballad',
    bpm: 84,
    variation: 1,
    melodyPrompt: 'Dreamy Studio Ghibli lullaby',
  });
  const loopPromptText = loopGemini.contents[0].parts[0].text;
  assert.ok(loopPromptText.includes('Dreamy Studio Ghibli lullaby'), 'Loop Gemini payload must include user melody vibe prompt');

  const take = {
    durationMs: 6400,
    events: [
      { t: 0, type: 'noteOn', midi: 48 }, { t: 10, type: 'noteOn', midi: 60 }, { t: 15, type: 'noteOn', midi: 64 }, { t: 20, type: 'noteOn', midi: 67 },
      { t: 1600, type: 'noteOn', midi: 45 }, { t: 1610, type: 'noteOn', midi: 57 }, { t: 1615, type: 'noteOn', midi: 60 }, { t: 1620, type: 'noteOn', midi: 64 },
      { t: 3200, type: 'noteOn', midi: 41 }, { t: 3210, type: 'noteOn', midi: 53 }, { t: 3215, type: 'noteOn', midi: 57 }, { t: 3220, type: 'noteOn', midi: 60 },
      { t: 4800, type: 'noteOn', midi: 43 }, { t: 4810, type: 'noteOn', midi: 55 }, { t: 4815, type: 'noteOn', midi: 59 }, { t: 4820, type: 'noteOn', midi: 62 },
    ],
  };
  const timeline = extractChordTimelineFromRecording(take, key);
  const recGemini = buildGeminiRecordingMelodyPromptPayload(timeline, {
    key,
    groove: 'ballad',
    variation: 1,
    melodyPrompt: 'Slow soulful blues hook',
  });
  const recPromptText = recGemini.contents[0].parts[0].text;
  assert.ok(recPromptText.includes('Slow soulful blues hook'), 'Recording Gemini payload must include user melody vibe prompt');

  // 2) Offline Loop melody genuinely responds to prompt density, register & staccato
  const highFastLoop = generateOfflineMelodyForLoop(bars, {
    key,
    groove: 'ballad',
    variation: 2,
    melodyPrompt: 'High sparkling playful fast run',
  });
  const lowSlowLoop = generateOfflineMelodyForLoop(bars, {
    key,
    groove: 'ballad',
    variation: 2,
    melodyPrompt: 'Low warm slow dreamy minimal lullaby',
  });
  const avgMidi = ns => ns.reduce((s, n) => s + n.midi, 0) / Math.max(1, ns.length);
  assert.ok(highFastLoop.notes.length > lowSlowLoop.notes.length + 6, `Expected fast run (${highFastLoop.notes.length}) to have clearly more notes than slow minimal (${lowSlowLoop.notes.length})`);
  assert.ok(avgMidi(highFastLoop.notes) > avgMidi(lowSlowLoop.notes) + 4, 'Expected high sparkling prompt to sit clearly higher in register than low warm prompt');
  assert.ok(highFastLoop.notes.some(n => n.staccato), 'Playful prompt should tag staccato articulation');
  assert.ok(highFastLoop.tip.includes('High sparkling playful fast run'));

  // 3) Offline Recording melody also genuinely responds to prompt density & register
  const highFastRec = generateOfflineRecordingMelody(timeline, {
    key,
    groove: 'ballad',
    variation: 2,
    melodyPrompt: 'High sparkling playful fast run',
  });
  const lowSlowRec = generateOfflineRecordingMelody(timeline, {
    key,
    groove: 'ballad',
    variation: 2,
    melodyPrompt: 'Low warm slow dreamy minimal lullaby',
  });
  assert.ok(highFastRec.notes.length > lowSlowRec.notes.length + 4, `Expected fast recording melody (${highFastRec.notes.length}) to have more notes than sparse (${lowSlowRec.notes.length})`);
  assert.ok(avgMidi(highFastRec.notes) > avgMidi(lowSlowRec.notes) + 3, 'Expected high recording melody to sit clearly higher than low warm melody');
  assert.ok(highFastRec.tip.includes('High sparkling playful fast run'));
});

// ============================================================================
// 16. Course Revamp: Pedagogy, Interactive "Apply It", Validator & Notation Fixes
// ============================================================================
console.log('\n16. Course Revamp: Pedagogy, Interactive Apply It, Validator & Notation Fixes');

test('All 24 units have gentle 4-6 step pedagogy, explicit hand/fingering/coachTip/demoSeq & fixed L3U5 key', () => {
  const validHands = new Set(['rh', 'lh', 'both']);
  assert.equal(COURSE_UNITS.length, 24);

  for (const unit of COURSE_UNITS) {
    assert.ok(typeof unit.goal === 'string' && unit.goal.length >= 15, `${unit.id} missing plain-English goal`);
    assert.ok(typeof unit.whyItMatters === 'string' && unit.whyItMatters.length >= 15, `${unit.id} missing whyItMatters`);
    assert.ok(typeof unit.handSetup === 'string' && unit.handSetup.length >= 10, `${unit.id} missing handSetup`);
    assert.ok(Array.isArray(unit.conceptGlossary) && unit.conceptGlossary.length >= 1, `${unit.id} missing conceptGlossary`);
    for (const item of unit.conceptGlossary) {
      assert.ok(item.term && item.plain, `${unit.id} glossary entry missing term/plain`);
    }
    assert.ok(unit.steps.length >= 4 && unit.steps.length <= 6, `${unit.id} should have 4-6 progressive steps, got ${unit.steps.length}`);

    unit.steps.forEach((step, sIdx) => {
      assert.ok(typeof step.stageLabel === 'string' && step.stageLabel.length >= 3, `${unit.id} step ${sIdx + 1} missing stageLabel`);
      assert.ok(validHands.has(step.hand), `${unit.id} step ${sIdx + 1} invalid hand: ${step.hand}`);
      assert.ok(typeof step.fingering === 'string' && step.fingering.length >= 3, `${unit.id} step ${sIdx + 1} missing fingering`);
      assert.ok(typeof step.coachTip === 'string' && step.coachTip.length >= 10, `${unit.id} step ${sIdx + 1} missing coachTip`);
      assert.ok(Array.isArray(step.demoSeq) && step.demoSeq.length >= 1, `${unit.id} step ${sIdx + 1} missing demoSeq`);
      assert.ok(Array.isArray(step.suggestedNotes) && step.suggestedNotes.length >= 2, `${unit.id} step ${sIdx + 1} suggestedNotes < 2`);
      const selfMatch = matchTargetNotes(step.suggestedNotes, step.targetChord || null, step.targetNotes || null, {
        requireBassPc: step.requireBassPc,
        allowShell: step.allowShell,
      });
      assert.equal(selfMatch.matched, true, `${unit.id} step ${sIdx + 1} suggestedNotes failed matchTargetNotes (${selfMatch.reason})`);
    });
  }

  // L3U5 key bug fix: Csus4 -> C -> Cadd9 -> D9sus4 must live in C Major so Roman numerals are accurate
  const l3u5 = COURSE_UNITS.find(u => u.id === 'L3U5');
  assert.equal(l3u5.key.root, 0, 'L3U5 key.root must be 0 (C Major)');
  assert.equal(l3u5.key.mode, 'maj', 'L3U5 key.mode must be maj');
  const l3u5Score = buildSheetScoreFromCourseUnit(l3u5);
  assert.equal(l3u5Score.chordMarkers[1].roman, 'I', 'L3U5 step 2 (C) must have Roman numeral I in C Major');
});

test('All 24 units have structured interactive Apply It (transferChallenge) targets & demos', () => {
  const validHands = new Set(['rh', 'lh', 'both']);
  for (const unit of COURSE_UNITS) {
    const tc = unit.transferChallenge;
    assert.ok(tc, `${unit.id} missing transferChallenge`);
    assert.ok(typeof tc.title === 'string' && tc.title.length >= 4, `${unit.id} transferChallenge missing title`);
    assert.ok(typeof tc.prompt === 'string' && tc.prompt.length >= 10, `${unit.id} transferChallenge missing prompt`);
    assert.ok(typeof tc.badge === 'string' && tc.badge.startsWith('Apply It'), `${unit.id} transferChallenge badge should use plain-English Apply It`);
    assert.ok(typeof tc.goal === 'string' && tc.goal.length >= 15, `${unit.id} transferChallenge missing goal`);
    assert.ok(typeof tc.hintText === 'string' && tc.hintText.length >= 10, `${unit.id} transferChallenge missing hintText`);
    assert.ok(typeof tc.defaultShowKeys === 'boolean', `${unit.id} transferChallenge missing boolean defaultShowKeys`);
    assert.ok(Array.isArray(tc.demoSeq) && tc.demoSeq.length >= 2, `${unit.id} transferChallenge demoSeq must have >= 2 items`);
    assert.ok(Array.isArray(tc.targets) && tc.targets.length >= 3 && tc.targets.length <= 6, `${unit.id} transferChallenge targets must have 3-6 steps, got ${tc.targets?.length}`);

    tc.targets.forEach((t, tIdx) => {
      assert.ok(typeof t.label === 'string' && t.label.length >= 1, `${unit.id} target ${tIdx + 1} missing label`);
      assert.ok(validHands.has(t.hand), `${unit.id} target ${tIdx + 1} invalid hand: ${t.hand}`);
      assert.ok(typeof t.fingering === 'string' && t.fingering.length >= 3, `${unit.id} target ${tIdx + 1} missing fingering`);
      assert.ok(Array.isArray(t.suggestedNotes) && t.suggestedNotes.length >= 2, `${unit.id} target ${tIdx + 1} suggestedNotes < 2`);
      if (t.targetChord) {
        const parsed = parseChordSymbol(t.targetChord);
        assert.ok(parsed, `${unit.id} target ${tIdx + 1} invalid targetChord: ${t.targetChord}`);
        const detected = detectChord(t.suggestedNotes);
        assert.equal(detected.root, parsed.root, `${unit.id} target ${tIdx + 1} suggestedNotes root mismatch for ${t.targetChord}`);
      }
      const res = matchTargetNotes(t.suggestedNotes, t.targetChord || null, t.targetNotes || null, {
        requireBassPc: t.requireBassPc,
        allowShell: t.allowShell,
      });
      assert.equal(res.matched, true, `${unit.id} target ${tIdx + 1} suggestedNotes failed matchTargetNotes (${res.reason})`);
    });
  }
});

test('matchTargetNotes enforces slash-bass requireBassPc and optional 3-note shell voicings accurately', () => {
  // 1) 3-note G7 shell [55, 59, 65] (G3, B3, F4)
  const shellPass = matchTargetNotes([55, 59, 65], 'G7', null, { allowShell: true });
  assert.equal(shellPass.matched, true);
  assert.equal(shellPass.reason, 'shell_match');

  const shellFail = matchTargetNotes([55, 59, 65], 'G7', null, { allowShell: false });
  assert.equal(shellFail.matched, false);
  assert.equal(shellFail.reason, 'chord_mismatch');

  // Dm7 & Cmaj7 shells
  assert.equal(matchTargetNotes(new Set([50, 60, 65]), 'Dm7', null, { allowShell: true }).matched, true);
  assert.equal(matchTargetNotes([48, 59, 64], 'Cmaj7', null, { allowShell: true }).matched, true);

  // 2) Slash-bass G/B rejects root-position G [55, 59, 62] and accepts B in bass [47, 59, 62, 67]
  const gbFail = matchTargetNotes([55, 59, 62], 'G/B');
  assert.equal(gbFail.matched, false);
  assert.equal(gbFail.reason, 'bass_mismatch');
  assert.equal(gbFail.missingBassPc, 11);

  const gbPass = matchTargetNotes([47, 59, 62, 67], 'G/B');
  assert.equal(gbPass.matched, true);

  // 3) Slash-bass C/E rejects C in bass [48, 60, 64, 67] and accepts E in bass [40, 64, 67, 72]
  const ceFail = matchTargetNotes([48, 60, 64, 67], 'C/E');
  assert.equal(ceFail.matched, false);
  assert.equal(ceFail.reason, 'bass_mismatch');
  assert.equal(ceFail.missingBassPc, 4);

  const cePass = matchTargetNotes([40, 64, 67, 72], 'C/E');
  assert.equal(cePass.matched, true);

  // 4) Exact targetNotes match (e.g., L1U1 hand frame C4+G4)
  assert.equal(matchTargetNotes([60, 67], null, [60, 67]).matched, true);
  assert.equal(matchTargetNotes([60, 64, 67], null, [60, 67]).matched, false);
  assert.equal(matchTargetNotes([], 'C').reason, 'empty');
});

test('buildSheetScoreFromCourseUnit honors explicit step.hand clefs & spells sharp keys (F#) cleanly', () => {
  // 1) L1U2: every step has hand:'rh' -> ZERO bass-clef ('lh') jumps!
  const l1u2 = COURSE_UNITS.find(u => u.id === 'L1U2');
  const l1u2Score = buildSheetScoreFromCourseUnit(l1u2);
  assert.ok(l1u2Score.notes.length > 0);
  assert.equal(l1u2Score.notes.filter(n => n.hand === 'lh').length, 0, 'L1U2 RH-only steps must never jump to bass clef');
  assert.ok(l1u2Score.notes.every(n => n.hand === 'rh'), 'All L1U2 notes must stay on treble clef (rh)');

  // 2) L2U2: LH-only warmup bars stay purely on 'lh', both-hands bars split cleanly across 'lh' + 'rh'
  const l2u2 = COURSE_UNITS.find(u => u.id === 'L2U2');
  const l2u2Score = buildSheetScoreFromCourseUnit(l2u2);
  const bar1Notes = l2u2Score.notes.filter(n => n.bar === 1);
  const bar3Notes = l2u2Score.notes.filter(n => n.bar === 3);
  assert.ok(bar1Notes.every(n => n.hand === 'lh'), 'L2U2 Bar 1 (hand: lh) must stay exclusively on bass clef');
  assert.ok(bar3Notes.some(n => n.hand === 'lh') && bar3Notes.some(n => n.hand === 'rh'), 'L2U2 Bar 3 (hand: both) must split cleanly across LH & RH');

  // 3) L2U6 (G Major): renders sharp F# and never flat Gb
  const l2u6 = COURSE_UNITS.find(u => u.id === 'L2U6');
  const l2u6Score = buildSheetScoreFromCourseUnit(l2u6);
  const l2u6Svg = renderGrandStaffSvg(l2u6Score, { width: 800, cueMode: 'full', showTheory: true });
  assert.ok(l2u6Svg.includes('F#') || l2u6Svg.includes('F♯'), 'L2U6 (G Major) sheet SVG should spell F#');
  assert.ok(!l2u6Svg.includes('Gb') && !l2u6Svg.includes('G♭'), 'L2U6 (G Major) sheet SVG must NOT spell Gb');

  // Direct verification of detectChord(rawMidis, flat) boolean fix on a G Major sharp step without targetChord
  const sharpProbeScore = buildSheetScoreFromCourseUnit({
    id: 'PROBE_G',
    title: 'G Major Sharp Probe',
    key: { root: 7, mode: 'maj' },
    steps: [{ hand: 'rh', suggestedNotes: [54, 57] }], // F#3 + A3
  });
  assert.ok(sharpProbeScore.chordMarkers[0].symbol.includes('F#'), `Expected F# in G Major fallback marker, got ${sharpProbeScore.chordMarkers[0].symbol}`);
  assert.ok(!sharpProbeScore.chordMarkers[0].symbol.includes('Gb'), `Must not spell Gb in G Major, got ${sharpProbeScore.chordMarkers[0].symbol}`);
});

test('All 24 PRACTICE_DRILLS carry valid category & level, and buildOfflineTodaySession carries rich block metadata', () => {
  const validCategories = new Set(['reading', 'scales', 'rhythm', 'chords']);
  const unitLevelMap = new Map(COURSE_UNITS.map(u => [u.id, u.level]));
  assert.equal(PRACTICE_DRILLS.length, 24);

  for (const drill of PRACTICE_DRILLS) {
    assert.ok(validCategories.has(drill.category), `${drill.id} invalid category: ${drill.category}`);
    assert.ok(Number.isInteger(drill.level) && drill.level >= 1 && drill.level <= 4, `${drill.id} invalid level: ${drill.level}`);
    if (drill.unitId && unitLevelMap.has(drill.unitId)) {
      assert.equal(drill.level, unitLevelMap.get(drill.unitId), `${drill.id} level must match linked unit ${drill.unitId}`);
    }
  }

  const profile = createEmptySkillProfile('adult');
  const session = buildOfflineTodaySession(profile, COURSE_UNITS, null);
  assert.equal(session.blocks.length, 4);
  const validBlockCats = new Set(['drill', 'lesson', 'repertoire', 'memory_drill']);
  assert.deepEqual(
    session.blocks.map(b => b.blockCategory),
    ['drill', 'lesson', 'repertoire', 'memory_drill']
  );
  assert.deepEqual(
    session.blocks.map(b => b.actionLabel),
    ['Start 3-Rep Drill', 'Open Lesson', 'Play in Music', 'Start Memory Check']
  );
  for (const b of session.blocks) {
    assert.ok(validBlockCats.has(b.blockCategory));
    assert.ok(typeof b.actionLabel === 'string' && b.actionLabel.length >= 6);
    assert.ok(b.drillId === null || typeof b.drillId === 'string');
  }
  assert.ok(typeof session.blocks[0].drillId === 'string', 'Warmup block should link a matching practice drillId');
  assert.equal(session.blocks[3].drillId, session.blocks[0].drillId, 'Retrieval block should pair with warmup drillId');
});

test('matchTargetNotes preserves +1 color-tone tolerance on non-chord-tone slash chords (F/G, Dm/C)', () => {
  // F/G (bass G2=43, F4=65, A4=69, C5=72) plus 1 extra color tone D5=74 should still match
  const fgWithColor = matchTargetNotes([43, 65, 69, 72, 74], 'F/G');
  assert.equal(fgWithColor.matched, true, `F/G + color tone D should match, got ${fgWithColor.reason}`);
  // Two extra non-bass tones (D5=74 + E5=76) should still be rejected
  assert.equal(matchTargetNotes([43, 65, 69, 72, 74, 76], 'F/G').matched, false);
  // Wrong bass (F2=41 instead of G2=43) should return bass_mismatch
  const fgWrongBass = matchTargetNotes([41, 65, 69, 72], 'F/G');
  assert.equal(fgWrongBass.matched, false);
  assert.equal(fgWrongBass.reason, 'bass_mismatch');
  assert.equal(fgWrongBass.missingBassPc, 7);

  // Dm/C (bass C3=48, D4=62, F4=65, A4=69) plus 1 extra color tone E4=64 should match
  const dmcWithColor = matchTargetNotes([48, 62, 64, 65, 69], 'Dm/C');
  assert.equal(dmcWithColor.matched, true, `Dm/C + color tone E should match, got ${dmcWithColor.reason}`);
});

test('buildOfflineTodaySession pedal fallback uses drill_broken_chords & migrateSavedProfileStore pins profileIds', () => {
  const pedalWeakProfile = createEmptySkillProfile('adult');
  pedalWeakProfile.pillars.groove = { score: 88, samples: 4 };
  pedalWeakProfile.pillars.fluency = { score: 86, samples: 4 };
  pedalWeakProfile.pillars.voicing = { score: 85, samples: 4 };
  pedalWeakProfile.pillars.balance = { score: 84, samples: 4 };
  pedalWeakProfile.pillars.pedal = { score: 42, samples: 4 };
  const pedalSession = buildOfflineTodaySession(pedalWeakProfile, COURSE_UNITS, null);
  assert.equal(pedalSession.weakestPillar, 'pedal');
  assert.equal(pedalSession.blocks[0].drillId, 'drill_broken_chords', 'Pedal weakest pillar should warm up with drill_broken_chords');

  // Even if corrupted localStorage swaps profileId inside adult/kid slots, migration pins them cleanly
  const swappedStore = migrateSavedProfileStore({
    schemaVersion: 2,
    skillProfiles: {
      adult: { ...createEmptySkillProfile('adult'), profileId: 'kid' },
      kid: { ...createEmptySkillProfile('kid'), profileId: 'adult' },
    },
  }, COURSE_UNITS);
  assert.equal(swappedStore.skillProfiles.adult.profileId, 'adult');
  assert.equal(swappedStore.skillProfiles.kid.profileId, 'kid');
});

test('All 24 course units render in 1 Grand Staff system, honor explicit sheetLabel (C + Eb, F + Ab), and enforce 9sus4 bass notes', () => {
  for (const unit of COURSE_UNITS) {
    const score = buildSheetScoreFromCourseUnit(unit);
    const layout = buildGrandStaffLayout(score, {
      barsPerSystem: Math.min(6, Math.max(2, unit.steps.length)),
    });
    assert.equal(
      layout.systems.length,
      1,
      `${unit.id} (${unit.steps.length} steps) must render in 1 Grand Staff system, got ${layout.systems.length}`
    );
  }

  const l1u1 = COURSE_UNITS.find(u => u.id === 'L1U1');
  const l1u1Score = buildSheetScoreFromCourseUnit(l1u1);
  assert.equal(l1u1Score.chordMarkers[2].symbol, 'C + Eb', 'L1U1 Bar 3 must display C + Eb instead of C + D#');

  const l3u2 = COURSE_UNITS.find(u => u.id === 'L3U2');
  const l3u2Score = buildSheetScoreFromCourseUnit(l3u2);
  assert.equal(l3u2Score.chordMarkers[2].symbol, 'F + Ab', 'L3U2 Bar 3 must display F + Ab instead of F + G#');

  // L3U5 D9sus4 must enforce D in the bass (requireBassPc: 2) so Cadd9 [60,62,64,67] never falsely passes
  const l3u5 = COURSE_UNITS.find(u => u.id === 'L3U5');
  assert.equal(l3u5.steps[4].requireBassPc, 2, 'L3U5 Step 5 (D9sus4) must require D bass (pc=2)');
  assert.equal(l3u5.transferChallenge.targets[3].requireBassPc, 2, 'L3U5 Apply It target 4 (D9sus4) must require D bass (pc=2)');
  const cadd9VsD9sus4 = matchTargetNotes([60, 62, 64, 67], 'D9sus4', null, { requireBassPc: l3u5.steps[4].requireBassPc });
  assert.equal(cadd9VsD9sus4.matched, false);
  assert.equal(cadd9VsD9sus4.reason, 'bass_mismatch');
  assert.equal(cadd9VsD9sus4.missingBassPc, 2);
  assert.equal(
    matchTargetNotes([50, 60, 64, 67], 'D9sus4', null, { requireBassPc: l3u5.steps[4].requireBassPc }).matched,
    true
  );

  // L4U6 C9sus4 must enforce C in the bass (requireBassPc: 0) so Bbadd9 [58,60,62,65] never falsely passes
  const l4u6 = COURSE_UNITS.find(u => u.id === 'L4U6');
  assert.equal(l4u6.steps[2].requireBassPc, 0, 'L4U6 Step 3 (C9sus4) must require C bass (pc=0)');
  const bbadd9VsC9sus4 = matchTargetNotes([58, 60, 62, 65], 'C9sus4', null, { requireBassPc: l4u6.steps[2].requireBassPc });
  assert.equal(bbadd9VsC9sus4.matched, false);
  assert.equal(bbadd9VsC9sus4.reason, 'bass_mismatch');
  assert.equal(bbadd9VsC9sus4.missingBassPc, 0);
  assert.equal(
    matchTargetNotes([48, 58, 62, 65], 'C9sus4', null, { requireBassPc: l4u6.steps[2].requireBassPc }).matched,
    true
  );
});

// ============================================================================
// 17. Dedicated Music Theory Course, Anki SM-2, Practice Gym & Offline Audio
// ============================================================================
console.log('\n17. Music Theory Course, Anki SM-2 Spaced Repetition & Practice Gym');
import {
  THEORY_MODULES,
  THEORY_LESSONS,
  THEORY_ANKI_CARDS,
  THEORY_GYM_CATEGORIES,
  createAnkiCard,
  scheduleAnkiReview,
  formatAnkiInterval,
  previewAnkiSchedule,
  previewAnkiIntervals,
  getAnkiDeckCounts,
  enrollLessonAnkiCards,
  recordTheoryLessonCompletion,
  createAnkiReviewSession,
  advanceAnkiSession,
  validateMiniKeyboardAnswer,
  getTheoryAudioPlanForPick,
  getRecommendedTheoryLesson,
  getTheoryLessonById,
  getTheoryCardById,
  renderTheoryVisualSvg,
  generateTheoryGymRound,
} from '../src/theory_course.js';
import {
  renderSingleStaffSvg,
  renderRhythmStripSvg,
} from '../src/notation.js';
import {
  createEmptyTheoryState,
  sanitizeTheoryState,
} from '../src/skill_profile.js';

test('17.1 Anki SM-2 state machine and deterministic interval progression (New -> Good/Easy/Hard)', () => {
  const DAY = 24 * 3600 * 1000;
  const t0 = 1_700_000_000_000;

  const fresh = createAnkiCard('tc_m1l1_1', t0);
  assert.equal(fresh.state, 'new');
  assert.equal(fresh.ease, 2.5);
  assert.equal(fresh.intervalDays, 0);
  assert.equal(fresh.reps, 0);
  assert.equal(fresh.lapses, 0);
  assert.equal(fresh.dueAt, t0);

  // 1st Good: graduates to review 1d
  const r1 = scheduleAnkiReview(fresh, 'good', t0);
  assert.equal(r1.state, 'review');
  assert.equal(r1.reps, 1);
  assert.equal(r1.intervalDays, 1);
  assert.equal(r1.dueAt, t0 + 1 * DAY);
  assert.equal(r1.ease, 2.5);

  // 2nd Good: 6d
  const t1 = t0 + 1 * DAY;
  const r2 = scheduleAnkiReview(r1, 'good', t1);
  assert.equal(r2.state, 'review');
  assert.equal(r2.reps, 2);
  assert.equal(r2.intervalDays, 6);
  assert.equal(r2.dueAt, t1 + 6 * DAY);

  // 3rd Good: round(6 * 2.5) = 15d
  const t2 = t1 + 6 * DAY;
  const r3 = scheduleAnkiReview(r2, 'good', t2);
  assert.equal(r3.reps, 3);
  assert.equal(r3.intervalDays, 15);
  assert.equal(r3.ease, 2.5);

  // Easy from New: immediate 4d graduation and +0.15 ease
  const easyNew = scheduleAnkiReview(fresh, 'easy', t0);
  assert.equal(easyNew.state, 'review');
  assert.equal(easyNew.intervalDays, 4);
  assert.equal(easyNew.ease, 2.65);

  // Easy from Review: strictly greater than Good and +0.15 ease (capped at 3.0)
  const easyRev = scheduleAnkiReview(r2, 'easy', t2);
  assert.ok(easyRev.intervalDays > r3.intervalDays, `Easy (${easyRev.intervalDays}d) must exceed Good (${r3.intervalDays}d)`);
  assert.equal(easyRev.ease, 2.65);

  // Hard from Review: shorter than Good and -0.15 ease
  const hardRev = scheduleAnkiReview(r2, 'hard', t2);
  assert.ok(hardRev.intervalDays < r3.intervalDays, `Hard (${hardRev.intervalDays}d) must be shorter than Good (${r3.intervalDays}d)`);
  assert.equal(hardRev.ease, 2.35);

  // Hard from New: 12h learning step
  const hardNew = scheduleAnkiReview(fresh, 'hard', t0);
  assert.equal(hardNew.state, 'learning');
  assert.equal(hardNew.dueAt, t0 + 12 * 3600 * 1000);
});

test('17.2 Anki SM-2 lapses, 1.3 ease floor, relearning and finiteness under repeated misses', () => {
  const MIN = 60 * 1000;
  const t0 = 1_700_000_000_000;
  let card = {
    cardId: 'tc_m2l1_1',
    state: 'review',
    ease: 2.5,
    intervalDays: 15,
    reps: 3,
    lapses: 0,
    dueAt: t0,
    lastRating: 'good',
    lastReviewedAt: t0 - 15 * 86400_000,
  };

  // First Again from review: lapses increments, ease drops by 0.2, state=relearning, due in 10m
  card = scheduleAnkiReview(card, 'again', t0);
  assert.equal(card.lapses, 1);
  assert.equal(card.ease, 2.3);
  assert.equal(card.state, 'relearning');
  assert.equal(card.reps, 0);
  assert.equal(card.intervalDays, 0);
  assert.equal(card.dueAt, t0 + 10 * MIN);

  // Repeatedly rate Again 10x: ease floor strictly >= 1.3
  for (let i = 0; i < 10; i++) {
    card = scheduleAnkiReview(card, 'again', t0 + (i + 1) * 10 * MIN);
    assert.ok(card.ease >= 1.3, `Ease dropped below floor: ${card.ease}`);
    assert.ok(Number.isFinite(card.ease) && Number.isFinite(card.dueAt) && Number.isFinite(card.intervalDays));
  }
  assert.equal(card.ease, 1.3);
  assert.equal(card.lapses, 11);

  // Repeatedly rate Hard 15x: ease floor >= 1.3 never breached
  let hardCard = createAnkiCard('tc_m2l2_1', t0);
  for (let i = 0; i < 15; i++) {
    hardCard = scheduleAnkiReview(hardCard, 'hard', t0 + i * 3600_000);
    assert.ok(hardCard.ease >= 1.3, `Hard ease dropped below floor: ${hardCard.ease}`);
  }
  assert.equal(hardCard.ease, 1.3);
});

test('17.3 previewAnkiIntervals formatting and strict monotonic ordering across card states', () => {
  const t0 = 1_700_000_000_000;
  const rx = /^\d+(\.\d+)?(m|h|d|mo|y)$/;

  const samples = [
    createAnkiCard('c_new', t0),
    scheduleAnkiReview(createAnkiCard('c_learn', t0), 'again', t0),
    { cardId: 'c_rev1', state: 'review', ease: 2.5, intervalDays: 1, reps: 1, lapses: 0, dueAt: t0, lastRating: 'good', lastReviewedAt: t0 },
    { cardId: 'c_rev6', state: 'review', ease: 2.5, intervalDays: 6, reps: 2, lapses: 0, dueAt: t0, lastRating: 'good', lastReviewedAt: t0 },
    { cardId: 'c_rev20', state: 'review', ease: 2.4, intervalDays: 20, reps: 4, lapses: 0, dueAt: t0, lastRating: 'good', lastReviewedAt: t0 },
    { cardId: 'c_rev45', state: 'review', ease: 2.5, intervalDays: 45, reps: 5, lapses: 0, dueAt: t0, lastRating: 'good', lastReviewedAt: t0 },
    { cardId: 'c_rev400', state: 'review', ease: 2.5, intervalDays: 400, reps: 8, lapses: 0, dueAt: t0, lastRating: 'good', lastReviewedAt: t0 },
    { cardId: 'c_relearn', state: 'relearning', ease: 1.9, intervalDays: 0, reps: 0, lapses: 2, dueAt: t0, lastRating: 'again', lastReviewedAt: t0 },
  ];

  for (const card of samples) {
    const labels = previewAnkiIntervals(card, t0);
    const sched = previewAnkiSchedule(card, t0);
    for (const k of ['again', 'hard', 'good', 'easy']) {
      assert.match(labels[k], rx, `Invalid interval label for ${card.cardId}.${k}: ${labels[k]}`);
    }
    assert.ok(sched.dueAt.again < sched.dueAt.hard, `${card.cardId}: again must be < hard`);
    assert.ok(sched.dueAt.hard <= sched.dueAt.good, `${card.cardId}: hard must be <= good`);
    assert.ok(sched.dueAt.good < sched.dueAt.easy, `${card.cardId}: good must be < easy`);
  }

  assert.equal(formatAnkiInterval(10 * 60_000), '10m');
  assert.equal(formatAnkiInterval(12 * 3600_000), '12h');
  assert.equal(formatAnkiInterval(6 * 86400_000), '6d');
  assert.equal(formatAnkiInterval(45 * 86400_000), '1.5mo');
  assert.equal(formatAnkiInterval(730 * 86400_000), '2y');
});

test('17.4 Intra-session Anki re-queue on Again, idempotent lesson enrollment, and time-shifted deck counts', () => {
  const MIN = 60 * 1000;
  const DAY = 24 * 3600 * 1000;
  const t0 = 1_700_000_000_000;

  // Idempotent lesson enrollment
  let st = createEmptyTheoryState();
  const enr1 = enrollLessonAnkiCards(st, 'M1L1', t0);
  assert.equal(enr1.newlyEnrolled, 4);
  st = enr1.theoryState;
  const enr2 = enrollLessonAnkiCards(st, 'M1L1', t0 + 1000);
  assert.equal(enr2.newlyEnrolled, 0, 'Re-enrolling M1L1 must be idempotent');

  // 3-card intra-session re-queue test
  const threeIds = ['tc_m1l1_1', 'tc_m1l1_2', 'tc_m1l1_3'];
  let sess = createAnkiReviewSession(st, { cardIds: threeIds, nowMs: t0 });
  assert.equal(sess.queue.length, 3);
  assert.equal(sess.done, false);

  // Miss c1 with 'again': c1 re-queued later, cursor moves to c2 (not stuck at c1!)
  let step = advanceAnkiSession(sess, 'again', t0);
  sess = step.session;
  assert.equal(step.requeued, true);
  assert.equal(sess.done, false);
  assert.equal(sess.requeuedCount, 1);
  assert.equal(sess.queue[sess.currentIndex], 'tc_m1l1_2', 'Next card must be c2, not stuck on c1');
  assert.ok(sess.queue.slice(sess.currentIndex).includes('tc_m1l1_1'), 'Missed c1 must be re-queued ahead in session');

  // Pass c2 and c3 -> session still NOT done because re-queued c1 remains!
  sess = advanceAnkiSession(sess, 'good', t0 + 5000).session;
  assert.equal(sess.done, false);
  sess = advanceAnkiSession(sess, 'easy', t0 + 10000).session;
  assert.equal(sess.done, false);
  assert.equal(sess.queue[sess.currentIndex], 'tc_m1l1_1', 'Re-queued c1 must return before completion');

  // Pass c1 on retry -> session completes cleanly
  sess = advanceAnkiSession(sess, 'good', t0 + 15000).session;
  assert.equal(sess.done, true);
  assert.equal(sess.completedIds.length, 3);

  // Deck count verification as clock advances (+0, +10m, +1d, +7d)
  let deckState = createEmptyTheoryState();
  deckState.ankiCards = {
    tc_m1l1_1: scheduleAnkiReview(createAnkiCard('tc_m1l1_1', t0), 'again', t0), // learning, due +10m
    tc_m1l1_2: scheduleAnkiReview(createAnkiCard('tc_m1l1_2', t0), 'good', t0),  // review 1d, due +1d
    tc_m1l1_3: scheduleAnkiReview(scheduleAnkiReview(createAnkiCard('tc_m1l1_3', t0), 'good', t0), 'good', t0), // review 6d, mastered
    tc_m1l1_4: createAnkiCard('tc_m1l1_4', t0), // new, due now
  };
  const c0 = getAnkiDeckCounts(deckState, t0);
  assert.equal(c0.enrolled, 4);
  assert.equal(c0.newCount, 1);
  assert.equal(c0.learning, 1);
  assert.equal(c0.mastered, 1);
  assert.equal(c0.due, 1, 'Only new card due at t0');

  const c10m = getAnkiDeckCounts(deckState, t0 + 10 * MIN);
  assert.equal(c10m.due, 2, 'New + 10m learning card due at +10m');

  const c1d = getAnkiDeckCounts(deckState, t0 + 1 * DAY);
  assert.equal(c1d.due, 3, 'New + learning + 1d review card due at +1d');

  const c7d = getAnkiDeckCounts(deckState, t0 + 7 * DAY);
  assert.equal(c7d.due, 4, 'All 4 cards due at +7d');

  // recordTheoryLessonCompletion records completion, score, streak, and recommended next lesson
  const comp = recordTheoryLessonCompletion(createEmptyTheoryState(), 'M1L1', 100, t0);
  assert.ok(comp.theoryState.completedLessons.includes('M1L1'));
  assert.equal(comp.theoryState.dailyStreak, 1);
  assert.equal(getRecommendedTheoryLesson(comp.theoryState).id, 'M1L2');
});

test('17.5 7-Module Theory curriculum integrity (21 open-access lessons, Anki catalog & verified pianoLink targets)', () => {
  assert.equal(THEORY_MODULES.length, 7);
  assert.equal(THEORY_LESSONS.length, 21);

  const validCourseIds = new Set(COURSE_UNITS.map(u => u.id));
  const validJamPresetIds = new Set(JAM_PRESETS.map(p => p.id));
  const moduleIds = new Set(THEORY_MODULES.map(m => m.id));
  const seenLessonIds = new Set();
  const seenQuestionIds = new Set();
  const forbiddenTypes = new Set(['tap-timing', 'tap_timing', 'millisecond', 'tap-tempo', 'tap_tempo']);

  for (const mod of THEORY_MODULES) {
    assert.equal(mod.unlocked, true, `Module ${mod.id} must be open-access unlocked`);
    assert.equal(mod.lessonIds.length, 3, `Module ${mod.id} must have 3 lessons`);
    for (const lid of mod.lessonIds) {
      assert.ok(getTheoryLessonById(lid), `Module ${mod.id} references missing lesson ${lid}`);
    }
  }

  for (const lesson of THEORY_LESSONS) {
    assert.ok(!seenLessonIds.has(lesson.id), `Duplicate lesson ID ${lesson.id}`);
    seenLessonIds.add(lesson.id);
    assert.ok(moduleIds.has(lesson.moduleId), `Invalid moduleId on ${lesson.id}`);
    assert.equal(lesson.unlocked, true, `Lesson ${lesson.id} must be open-access unlocked`);
    assert.ok(lesson.durationMin >= 2 && lesson.durationMin <= 4, `${lesson.id} durationMin out of 2..4`);

    // 1-2 concept cards with audio
    assert.ok(lesson.conceptCards.length >= 1 && lesson.conceptCards.length <= 2, `${lesson.id} must have 1-2 conceptCards`);
    for (const cc of lesson.conceptCards) {
      assert.ok(cc.heading && cc.body && cc.formula, `${lesson.id} conceptCard missing text`);
      assert.ok(Array.isArray(cc.audio) && cc.audio.length > 0, `${lesson.id} conceptCard missing playable audio`);
      if (cc.visual) {
        const svg = renderTheoryVisualSvg(cc.visual);
        assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `${lesson.id} concept visual failed to render SVG`);
        assert.ok(!svg.includes('𝄞') && !svg.includes('𝄢'), `${lesson.id} SVG must not use Plane-1 Unicode clefs`);
      }
    }

    // 4-5 mixed interactive questions (zero tap-timing, playable audio on question & every choice)
    assert.ok(lesson.questions.length >= 4 && lesson.questions.length <= 5, `${lesson.id} must have 4-5 questions`);
    for (const q of lesson.questions) {
      assert.ok(!seenQuestionIds.has(q.id), `Duplicate question ID ${q.id}`);
      seenQuestionIds.add(q.id);
      assert.ok(!forbiddenTypes.has(q.type), `Forbidden tap-timing question type in ${q.id}`);
      assert.ok(q.prompt && q.prompt.length >= 8, `Empty prompt on ${q.id}`);
      assert.ok(q.explanation && q.explanation.length >= 10, `Missing explanation on ${q.id}`);
      assert.ok(Array.isArray(q.audio) && q.audio.length > 0, `Missing audio on ${q.id}`);
      if (q.type === 'keyboard') {
        assert.ok(q.keyboardSpec && Array.isArray(q.keyboardSpec.targetMidis) && q.keyboardSpec.targetMidis.length >= 1);
      } else {
        assert.ok(Array.isArray(q.choices) && q.choices.length >= 3 && q.choices.length <= 4, `${q.id} choices count`);
        const vals = new Set(q.choices.map(c => c.value));
        assert.equal(vals.size, q.choices.length, `${q.id} has duplicate choice values`);
        assert.ok(vals.has(q.answer), `${q.id} answer "${q.answer}" not found in choices`);
        for (const ch of q.choices) {
          assert.ok(Array.isArray(ch.audio) && ch.audio.length > 0, `${q.id} choice "${ch.value}" missing A/B replay audio`);
        }
      }
    }

    // >= 3 Anki cards per lesson, all resolvable
    assert.ok(lesson.ankiCardIds.length >= 3, `${lesson.id} must enroll >= 3 Anki cards`);
    for (const cid of lesson.ankiCardIds) {
      const cardEntry = getTheoryCardById(cid);
      assert.ok(cardEntry && cardEntry.question, `${lesson.id} Anki card ${cid} not found in catalog`);
    }

    // Verified pianoLink target
    const link = lesson.pianoLink;
    assert.ok(link && typeof link === 'object', `${lesson.id} missing pianoLink`);
    if (link.kind === 'course') {
      assert.ok(validCourseIds.has(link.unitId), `${lesson.id} pianoLink course unitId "${link.unitId}" does not exist`);
    } else if (link.kind === 'jam_preset') {
      assert.ok(validJamPresetIds.has(link.presetId), `${lesson.id} pianoLink jam preset "${link.presetId}" does not exist`);
    } else {
      assert.equal(link.kind, 'jam_wheel', `${lesson.id} invalid pianoLink kind "${link.kind}"`);
    }
  }

  assert.ok(THEORY_ANKI_CARDS.length >= 84, `Expected >= 84 catalog Anki cards, got ${THEORY_ANKI_CARDS.length}`);
});

test('17.6 Practice Gym 10-question generators across all 7 categories (deterministic rng, zero tap-timing)', () => {
  const makeRng = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  const catIds = ['ear_all', 'ear_intervals', 'ear_chords', 'ear_progressions', 'staff', 'keyboard', 'rhythm'];
  assert.equal(THEORY_GYM_CATEGORIES.length, 7);
  const forbiddenTypes = new Set(['tap-timing', 'tap_timing', 'millisecond', 'tap-tempo', 'tap_tempo']);

  for (const catId of catIds) {
    for (const seed of [17, 42, 999]) {
      const round = generateTheoryGymRound(catId, { count: 10, rng: makeRng(seed) });
      assert.equal(round.categoryId, catId);
      assert.equal(round.questions.length, 10, `${catId} seed ${seed} must return 10 questions`);

      let prevKey = null;
      for (const q of round.questions) {
        assert.ok(!forbiddenTypes.has(q.type), `Gym ${catId} produced forbidden tap-timing question`);
        assert.ok(q.prompt && q.prompt.length >= 8);
        assert.ok(q.explanation && q.explanation.length >= 10);
        assert.ok(Array.isArray(q.audio) && q.audio.length > 0, `Gym ${catId} question missing audio`);
        const curKey = q.type === 'keyboard' ? q.prompt : `${q.type}:${q.answer}`;
        assert.notEqual(curKey, prevKey, `Consecutive duplicate in ${catId}: ${curKey}`);
        prevKey = curKey;

        if (q.type === 'keyboard') {
          assert.ok(q.keyboardSpec && q.keyboardSpec.targetMidis.length >= 2);
        } else {
          assert.equal(q.choices.length, 4, `Gym ${catId} choice question should have 4 options`);
          const vals = new Set(q.choices.map(c => c.value));
          assert.equal(vals.size, 4, `Gym ${catId} duplicate choices`);
          assert.ok(vals.has(q.answer), `Gym ${catId} answer missing from choices`);
          for (const ch of q.choices) {
            assert.ok(Array.isArray(ch.audio) && ch.audio.length > 0, `Gym ${catId} choice missing audio for A/B replay`);
          }
        }
      }
    }
  }
});

test('17.7 Inline Mini-Keyboard validator (exact, pc, enharmonics, bass enforcement) & compact offline Staff/Rhythm SVGs', () => {
  // Exact match
  const exactSpec = { targetMidis: [60, 64, 67], matchMode: 'exact' };
  assert.equal(validateMiniKeyboardAnswer([60, 64, 67], exactSpec).correct, true);
  assert.equal(validateMiniKeyboardAnswer([64, 67, 72], exactSpec).correct, false);
  assert.equal(validateMiniKeyboardAnswer([], exactSpec).reason, 'empty');

  // Pitch-class match with enharmonic equivalence (F#4 = Gb4 = MIDI 66 = pc 6)
  const dmajSpec = { targetMidis: [62, 66, 69], targetPcs: [2, 6, 9], matchMode: 'pc' };
  assert.equal(validateMiniKeyboardAnswer([66, 69, 74], dmajSpec).correct, true, 'D Major with Gb/F# (MIDI 66) in inversion must match pc');
  assert.equal(validateMiniKeyboardAnswer([62, 65, 69], dmajSpec).correct, false, 'D Minor must fail D Major check');

  // Inversion bass enforcement (C Major 1st Inversion: lowest note MUST be E = pc 4)
  const c1stSpec = { targetMidis: [64, 67, 72], matchMode: 'exact', requireBassPc: 4 };
  const wrongBass = validateMiniKeyboardAnswer([60, 64, 67], c1stSpec);
  assert.equal(wrongBass.correct, false);
  assert.equal(wrongBass.reason, 'bass_mismatch');
  assert.equal(validateMiniKeyboardAnswer([64, 67, 72], c1stSpec).correct, true);

  // A/B pick audio helper
  const m2q = getTheoryLessonById('M2L1').questions[0];
  const pickAudio = getTheoryAudioPlanForPick(m2q, 'M2');
  assert.ok(Array.isArray(pickAudio) && pickAudio.length > 0, 'Wrong choice pick must return playable A/B audio');
  const kbQ = getTheoryLessonById('M4L1').questions[4];
  const kbPickAudio = getTheoryAudioPlanForPick(kbQ, [60, 64, 67]);
  assert.ok(Array.isArray(kbPickAudio) && kbPickAudio.length > 0, 'Keyboard pick must return playable chord audio');

  // Compact single-staff SVG (treble, bass, key sig, chord with explicit enharmonic override)
  const staffSvgs = [
    renderSingleStaffSvg({ clef: 'treble', keySig: 'D Major', mode: 'keysig', showLabels: true }),
    renderSingleStaffSvg({ clef: 'bass', keySig: 'Eb Major', notes: [{ midi: 53, dur: 2 }, { midi: 60, dur: 2 }], mode: 'melodic', showLabels: true }),
    renderSingleStaffSvg({ clef: 'treble', keySig: 'C Major', notes: [{ midi: 60, dur: 4 }, { midi: 64, dur: 4 }, { midi: 68, dur: 4, accOverride: '#', letterOverride: 'G', octaveOverride: 4 }], mode: 'chord' }),
  ];
  for (const svg of staffSvgs) {
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    assert.ok(!svg.includes('𝄞') && !svg.includes('𝄢'), 'Single staff SVG must contain zero Plane-1 Unicode clefs');
  }

  // Compact rhythm-strip SVG (4/4 beams/dots/rests/ties, 3/4, 6/8, triplets)
  const rhythmSvgs = [
    renderRhythmStripSvg({ timeSig: '4/4', totalBeats: 4, events: [{ beat: 0, dur: 1.5, accent: true }, { beat: 1.5, dur: 0.5, tieToNext: true }, { beat: 2, dur: 1 }, { beat: 3, dur: 1, isRest: true }] }),
    renderRhythmStripSvg({ timeSig: '4/4', totalBeats: 4, events: [{ beat: 0, dur: 1 }, { beat: 1, dur: 0.34, tripletGroup: 1 }, { beat: 1.33, dur: 0.34, tripletGroup: 1 }, { beat: 1.67, dur: 0.34, tripletGroup: 1 }, { beat: 2, dur: 2 }] }),
    renderRhythmStripSvg({ timeSig: '6/8', totalBeats: 3, events: [{ beat: 0, dur: 0.5 }, { beat: 0.5, dur: 0.5 }, { beat: 1, dur: 0.5 }, { beat: 1.5, dur: 0.5 }, { beat: 2, dur: 0.5 }, { beat: 2.5, dur: 0.5 }] }),
  ];
  for (const svg of rhythmSvgs) {
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    assert.ok(!svg.includes('𝄞') && !svg.includes('𝄢'));
  }
  assert.ok(rhythmSvgs[1].includes('>3</text>'), 'Triplet rhythm strip must render triplet 3 bracket');
});

test('17.8 SoundEngine stopScheduledVoices, playPercussion & playTheoryAudio zero-jitter headless safety', () => {
  const se = new SoundEngine();
  assert.ok(se._scheduledNodes instanceof Set, '_scheduledNodes must be initialized as a Set');

  // Verify stopScheduledVoices cancels tracked voices cleanly and clears Set
  let cancelCalled = 0;
  let targetCalled = 0;
  let stopCalled = 0;
  se._trackScheduledVoice(
    { currentTime: 1.5 },
    {
      gain: {
        cancelScheduledValues: () => { cancelCalled++; },
        setTargetAtTime: () => { targetCalled++; },
      },
    },
    [{ stop: () => { stopCalled++; } }],
    2.5
  );
  assert.equal(se._scheduledNodes.size, 1);
  se.cancelSequences();
  assert.equal(se._scheduledNodes.size, 0, 'cancelSequences must clear tracked scheduled voices');
  assert.equal(cancelCalled, 1);
  assert.equal(targetCalled, 1);
  assert.equal(stopCalled, 1);

  // Verify playTheoryAudio fails safely with zero throws in headless Node (no window.AudioContext)
  se.sequenceLeadInMs = 1400; // stale waterfall lead-in must be ignored
  se.timbre = 'harpsichord';
  const ok = se.playTheoryAudio([
    { timeSec: 0, notes: [60, 64, 67], dur: 0.25, stepIdx: 0 },
    { timeSec: 0.1, perc: 'accent', vel: 0.85 },
  ]);
  assert.equal(ok, true);
  se.allNotesOff();

  // Verify mock WebAudio context schedules grand fallback (not harpsichord) & percussion tracked in _scheduledNodes
  const scheduledFreqs = [];
  const makeParam = () => ({
    value: 0,
    setValueAtTime: (v) => { scheduledFreqs.push(v); },
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    cancelScheduledValues: () => {},
    setTargetAtTime: () => {},
  });
  const mockCtx = {
    state: 'running',
    currentTime: 2.0,
    sampleRate: 44100,
    destination: {},
    createGain: () => ({ gain: makeParam(), connect: () => {} }),
    createBiquadFilter: () => ({ type: '', frequency: makeParam(), Q: makeParam(), gain: makeParam(), connect: () => {} }),
    createOscillator: () => ({ type: '', frequency: makeParam(), detune: makeParam(), connect: () => {}, start: () => {}, stop: () => {}, onended: null }),
    createBuffer: (ch, len) => ({ sampleRate: 44100, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => ({ buffer: null, connect: () => {}, start: () => {}, stop: () => {}, onended: null }),
  };
  se.ensureContext = () => mockCtx;
  se.master = mockCtx.destination;
  se.playTheoryAudio([
    { timeSec: 0, notes: [60], dur: 0.4, stepIdx: 0 },
    { timeSec: 0.2, perc: 'kick', vel: 0.9 },
    { timeSec: 0.4, perc: 'accent', vel: 0.85 },
    { timeSec: 0.6, perc: 'beat', vel: 0.7 },
    { timeSec: 0.8, perc: 'sub', vel: 0.5 },
  ]);
  assert.ok(se._scheduledNodes.size >= 5, `Expected >= 5 tracked scheduled voices (note + 4 percussion), got ${se._scheduledNodes.size}`);
  se.stopScheduledVoices();
  assert.equal(se._scheduledNodes.size, 0);
});

test('17.9 Lossless keysense_coach_v1 migration (schemaVersion: 2), theory round-trip & toxic/XSS sanitization', () => {
  const assertAllFinite = (obj, path = '') => {
    if (typeof obj === 'number') {
      assert.ok(Number.isFinite(obj), `Non-finite number at ${path}: ${obj}`);
    } else if (Array.isArray(obj)) {
      obj.forEach((v, i) => assertAllFinite(v, `${path}[${i}]`));
    } else if (obj && typeof obj === 'object') {
      Object.entries(obj).forEach(([k, v]) => assertAllFinite(v, path ? `${path}.${k}` : k));
    }
  };

  // 1. Legacy v1 migration preserves all fields and initializes empty theory state (schemaVersion stays 2)
  const v1Migrated = migrateSavedProfileStore({
    completedDays: [1, 6, 14],
    currentDay: 6,
    aiKey: 'keep-me',
    savedSongs: [{ title: 'Song A', sheet: '| C | G |' }],
  }, COURSE_UNITS);
  assert.equal(v1Migrated.schemaVersion, 2);
  assert.equal(v1Migrated.aiKey, 'keep-me');
  assert.deepEqual(v1Migrated.theory, createEmptyTheoryState());
  assert.equal(v1Migrated.skillProfiles.kid.takesAnalyzed, 0);

  // 2. Populated v2 round-trip preserves theory progress losslessly & idempotently
  const t0 = 1_700_000_000_000;
  let th = recordTheoryLessonCompletion(createEmptyTheoryState(), 'M1L1', 90, t0).theoryState;
  th.ankiCards.tc_m1l1_1 = scheduleAnkiReview(th.ankiCards.tc_m1l1_1, 'good', t0);
  th.gymStats = { roundsCompleted: 2, totalAnswered: 20, totalCorrect: 17, byCategory: { ear_intervals: { answered: 10, correct: 9 } } };
  const v2Populated = {
    schemaVersion: 2,
    completedDays: [1, 2],
    currentDay: 3,
    cueFadingMode: 'ghost',
    theory: th,
  };
  const migrated1 = migrateSavedProfileStore(v2Populated, COURSE_UNITS);
  const migrated2 = migrateSavedProfileStore(migrated1, COURSE_UNITS);
  assert.equal(migrated1.schemaVersion, 2);
  assert.deepEqual(migrated1.theory, migrated2.theory, 'Theory migration must be idempotent');
  assert.deepEqual(migrated1.theory.completedLessons, ['M1L1']);
  assert.equal(migrated1.theory.ankiCards.tc_m1l1_1.intervalDays, 1);
  assert.equal(migrated1.theory.gymStats.totalCorrect, 17);

  // 3. Toxic / corrupt / XSS payload sanitization + caps (<= 400 cards, <= 64 lessons)
  const bigCards = {};
  for (let i = 0; i < 450; i++) {
    bigCards[`card_${i}`] = { cardId: `card_${i}`, state: 'review', ease: 2.5, intervalDays: 3, reps: 2, lapses: 0, dueAt: t0 };
  }
  const bigLessons = Array.from({ length: 80 }, (_, i) => `L_${i}`);
  const toxic = {
    completedLessons: ['<script>M1L1</script>', 'M1L1', 123, null, ...bigLessons],
    lessonScores: { '<img src=x>M1L1': { bestPct: 999, attempts: -5, lastCompletedAt: Infinity } },
    lastLessonId: '<b>M2L1</b>',
    ankiCards: {
      bad_card: {
        cardId: '<script>x</script>',
        state: 'hacked',
        ease: 0.2,
        intervalDays: Infinity,
        reps: -4,
        lapses: NaN,
        dueAt: -999,
        lastRating: 'bogus',
        lastReviewedAt: NaN,
      },
      hi_ease: { cardId: 'hi_ease', state: 'review', ease: 9.9, intervalDays: 5, reps: 2, lapses: 0, dueAt: t0 },
      ...bigCards,
    },
    gymStats: {
      roundsCompleted: Infinity,
      totalAnswered: 5,
      totalCorrect: 99,
      byCategory: { '<cat>': { answered: 4, correct: 10 } },
    },
    dailyStreak: -10,
    lastStudyDate: 'not-a-date',
  };
  const clean = sanitizeTheoryState(toxic);
  assertAllFinite(clean);
  assert.ok(clean.completedLessons.length <= 64, 'completedLessons capped at 64');
  assert.ok(Object.keys(clean.ankiCards).length <= 400, 'ankiCards capped at 400');
  assert.equal(clean.ankiCards['scriptx/script'].ease, 1.3, 'Low ease clamped to 1.3');
  assert.equal(clean.ankiCards['scriptx/script'].state, 'new', 'Invalid state falls back to new');
  assert.equal(clean.ankiCards['scriptx/script'].lastRating, null, 'Invalid rating falls back to null');
  assert.equal(clean.ankiCards.hi_ease.ease, 3.0, 'High ease clamped to 3.0');
  assert.equal(clean.gymStats.totalCorrect, 5, 'totalCorrect clamped <= totalAnswered');
  assert.equal(clean.lastStudyDate, null, 'Invalid date string becomes null');
  const serialized = JSON.stringify(clean);
  assert.ok(!serialized.includes('<') && !serialized.includes('>'), 'Sanitized theory state must contain zero < or >');
});

test('17.10 Tied syncopation audio (no beat-2 re-attack), triplet single beam & 6/8 compound ticks', () => {
  // 1. r_44_syncopated_tie: 4 attacks per bar = 8 across 2 bars, zero beat-2 re-attack (stepIdx: 3)
  const qTie = getTheoryLessonById('M1L3').questions.find(q => q.id === 'M1L3_q3');
  assert.ok(qTie, 'M1L3_q3 must exist');
  const noteAttacks = qTie.audio.filter(e => Array.isArray(e.notes) && e.notes.length > 0);
  assert.equal(noteAttacks.length, 8, `Expected 8 note attacks across 2 bars (4/bar), got ${noteAttacks.length}`);
  assert.equal(noteAttacks.some(e => e.stepIdx === 3), false, 'Tied beat-2 continuation (stepIdx 3) must NOT emit a note attack');
  const tiedNote = noteAttacks.find(e => e.stepIdx === 2);
  assert.ok(tiedNote && tiedNote.dur >= 0.85, `Tied beat-1.5 note should sustain across beat 2 (>= 0.85s), got ${tiedNote?.dur}`);
  const tieChoice = qTie.choices.find(c => c.value === 'r_44_syncopated_tie');
  assert.equal(tieChoice.sub, '4/4: ♩ ♪ ♪‿♩ ♩', 'r_44_syncopated_tie.short must match beat 1.5 eighth tied to beat 3 quarter');

  // 2. Eighth-note triplet classification & single beam SVG (0 secondary 16th beams)
  assert.equal(classifyNoteDuration(1 / 3).kind, 'eighth');
  assert.equal(classifyNoteDuration(1 / 3).flags, 1);
  assert.equal(classifyNoteDuration(0.34).kind, 'eighth');
  assert.equal(classifyNoteDuration(0.34).flags, 1);
  assert.equal(classifyNoteDuration(0.25).kind, 'sixteenth');
  assert.equal(classifyNoteDuration(0.25).flags, 2);

  const tripletSvg = renderRhythmStripSvg({
    timeSig: '4/4',
    totalBeats: 4,
    events: [
      { beat: 0, dur: 1, accent: true },
      { beat: 1, dur: 0.34, tripletGroup: 1 },
      { beat: 1.33, dur: 0.34, tripletGroup: 1 },
      { beat: 1.67, dur: 0.34, tripletGroup: 1 },
      { beat: 2, dur: 1 },
      { beat: 3, dur: 1 },
    ],
  });
  const secondaryBeams = (tripletSvg.match(/stroke-width="2\.6"\s*\/>/g) || []).length;
  assert.equal(secondaryBeams, 0, `Eighth-note triplet must render 0 secondary 16th beams, got ${secondaryBeams}`);
  assert.ok(tripletSvg.includes('stroke-width="3.2"'), 'Triplet must still render its primary eighth beam');

  // 3. 6/8 compound meter renders exactly 2 bottom beat ticks (at beats 0 and 1.5)
  const sixEightSvg = renderRhythmStripSvg({
    timeSig: '6/8',
    totalBeats: 3,
    events: [
      { beat: 0, dur: 0.5, accent: true },
      { beat: 0.5, dur: 0.5 },
      { beat: 1, dur: 0.5 },
      { beat: 1.5, dur: 0.5, accent: true },
      { beat: 2, dur: 0.5 },
      { beat: 2.5, dur: 0.5 },
    ],
  });
  const beatTickMatches = [...sixEightSvg.matchAll(/<line x1="([^"]+)" y1="62" x2="[^"]+" y2="66" stroke="currentColor" stroke-width="1" opacity="0\.22" \/>/g)];
  assert.equal(beatTickMatches.length, 2, `6/8 compound meter must render 2 dotted-quarter beat ticks, got ${beatTickMatches.length}`);
  assert.equal(beatTickMatches[0][1], '48.0', 'First 6/8 pulse tick at beat 0');
  assert.equal(beatTickMatches[1][1], '159.0', 'Second 6/8 pulse tick at beat 1.5');
});

test('17.11 Programmatic anti-spoiler linter (all 87 lesson Qs + 1,400 Gym Qs), M3L1 CC1 alignment & ear_chords inversions', () => {
  // M6L1_q2 visual masked with '?' placeholders
  const m6l1q2 = getTheoryLessonById('M6L1').questions[1];
  assert.ok(!JSON.stringify(m6l1q2.visual).includes('"roman":"I"'), 'M6L1_q2 visual must not leak I/IV/V');
  assert.ok(m6l1q2.visual.steps.every(s => s.roman === '?'), 'M6L1_q2 visual slots must use ? placeholders');

  // M6L2_q4 subprompt non-spoiling
  const m6l2q4 = getTheoryLessonById('M6L2').questions[3];
  assert.ok(!/V\s*=\s*D/.test(m6l2q4.subprompt), 'M6L2_q4 subprompt must not spoil V = D');

  // M3L1 Concept Card 1 visual & audio key alignment (C Major = MIDI 60)
  const m3l1cc0 = getTheoryLessonById('M3L1').conceptCards[0];
  assert.equal(m3l1cc0.visual.keySig, 'C Major');
  assert.equal(m3l1cc0.visual.notes[0].midi, m3l1cc0.audio[0].notes[0], 'M3L1 CC1 visual & audio root must match');

  // Non-ear lesson choices must not leak staff line/sharp/flat/answer hints in .sub
  const noSpoilerIds = [
    ['M1L1', ['M1L1_q1', 'M1L1_q2', 'M1L1_q3']],
    ['M1L2', ['M1L2_q1', 'M1L2_q2', 'M1L2_q3']],
    ['M3L1', ['M3L1_q2', 'M3L1_q4']],
    ['M3L2', ['M3L2_q1', 'M3L2_q2', 'M3L2_q3', 'M3L2_q4']],
    ['M3L3', ['M3L3_q1', 'M3L3_q2', 'M3L3_q3']],
    ['M4L2', ['M4L2_q1', 'M4L2_q2']],
    ['M4L3', ['M4L3_q1', 'M4L3_q2']],
    ['M5L2', ['M5L2_q2']],
    ['M6L1', ['M6L1_q1', 'M6L1_q2']],
    ['M6L2', ['M6L2_q4']],
    ['M7L1', ['M7L1_q2', 'M7L1_q3']],
    ['M7L2', ['M7L2_q2']],
    ['M7L3', ['M7L3_q1', 'M7L3_q2', 'M7L3_q3']],
  ];
  for (const [lid, qids] of noSpoilerIds) {
    const lesson = getTheoryLessonById(lid);
    for (const qid of qids) {
      const q = lesson.questions.find(x => x.id === qid);
      for (const ch of q.choices) {
        assert.ok(
          !/line|space|ledger|sharp|flat|half step|relative of|mixolydian|lydian|diminished|diatonic|6th degree|v\/vi|v\/v/i.test(ch.sub || ''),
          `${qid} choice "${ch.value}" leaked hint in sub: "${ch.sub}"`
        );
      }
    }
  }

  // Programmatic 6-rule+ Anti-Spoiler Linter (R1..R6 + aria-label, cross-meter showVisual, keyboard active recall)
  const STOP_WORDS = new Set([
    'the','and','for','with','from','that','this','which','what','into','onto','over','under',
    'your','note','notes','chord','chords','scale','key','keys','major','minor','triad','triads',
    'mode','interval','progression','pattern','cadence','rhythm','sound','sounds','listen','hear',
    'play','playing','step','steps','half','whole','tone','tones','bass','root','line','space',
    'staff','clef','treble','beat','beats','loop','song','ballad','feel','color','bright','warm',
    'dark','open','smooth','gentle','classic','famous','music','just','only','both','same','first',
    'last','next','very','does','have','has','are','not','one','two','three','four','five','six',
    'seven','eight','top','bottom','middle','below','above','between','inside','around','before',
    'after','about','like','more','most','each','every','other','also','than','then','when','where',
    'how','why','all','any','can','its','you','use','using','look','check','count','name','build',
    'identify','match','matches','notice','focus','anchor','tip','shortcut','remember','think',
    '2nd','3rd','4th','5th','6th','7th',
  ]);
  const normText = (s) => String(s || '').normalize('NFKC').replace(/[–—−]/g, '-')
    .replace(/♯/g, '#').replace(/♭/g, 'b').replace(/♮/g, 'nat')
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();
  const normAliases = (s) => normText(s)
    .replace(/\b(lowered|flat)\s+5(th)?\b/g, 'b5')
    .replace(/\b(lowered|flat)\s+7(th)?\b/g, 'b7')
    .replace(/\b(lowered|flat)\s+3(rd)?\b/g, 'b3')
    .replace(/\b(raised|bright|natural)\s+6(th)?\b/g, 'nat6')
    .replace(/\b(raised|leading)\s+7(th)?\b/g, 'nat7');
  const extractToks = (s) => (normAliases(s).match(/[a-z0-9#\/]+/g) || []).filter(t => t.length >= 2 && !STOP_WORDS.has(t));
  const extractCsMusic = (s) => [...new Set((String(s || '').replace(/♯/g, '#').replace(/♭/g, 'b').replace(/♮/g, '')
    .match(/(?<![A-Za-z0-9])(b?VII|b?VI|b?III|b?II|IV|iv|iii|ii|vi|vii°?|m2|M2|m3|M3|m6|M6|m7|M7|P4|P5|P8)(?![A-Za-z0-9])/g) || []))];
  const extractNoteSeqs = (s) => (String(s || '').replace(/♯/g, '#').replace(/♭/g, 'b').replace(/♮/g, '')
    .match(/[A-G][#b]?\d?(?:\s*[–—\-→]\s*[A-G][#b]?\d?){2,}/g) || [])
    .map(m => m.replace(/\d/g, '').split(/\s*[–—\-→]\s*/).map(x => x.toLowerCase()).join('-'));
  const SELF_DISQ_RX = /\b(that would be|would be written|loses\s+\w+|turns back into|only leaves|standard root position|lands on\s+\w+\s+early|bass jumps|bass drops to|creates\s+\S+\s+tension|outside note|wrong|incorrect)\b/i;
  const KEYBOARD_NOTE_CHAIN_RX = /(?<![A-Za-z])[A-G][#♯b♭]?\d?\s*[–—-]\s*[A-G][#♯b♭]?\d?(?![A-Za-z])/;
  const KEYBOARD_TEXT_LEAK_RX = /plus\s+[A-G]\s+and\s+[A-G]|between\s+E\s+and\s+F|tap\s+A,\s*C|B♭,\s*D,\s*and\s*F/i;
  const wordHas = (hay, needle, cs = false) => {
    if (!needle || needle.length < 2) return false;
    const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^a-zA-Z0-9#])' + esc + '([^a-zA-Z0-9#]|$)', cs ? '' : 'i').test(hay);
  };

  function lintQuestionForSpoilers(q) {
    const issues = [];
    const prompt = String(q.prompt || '');
    const subprompt = String(q.subprompt || '');
    const promptAll = (prompt + ' ' + subprompt).trim();
    const promptNorm = normText(promptAll);

    // R4a: Staff visuals must never have showLabels: true on quiz questions
    if (q.visual?.kind === 'staff' && q.visual.showLabels === true) {
      issues.push('[R4:showLabels] staff visual has showLabels: true');
    }

    // R4b: Rendered SVG aria-label must never leak key signature name or rhythm time signature
    if (q.visual) {
      const svg = renderTheoryVisualSvg(q.visual);
      const ariaMatch = svg.match(/aria-label="([^"]*)"/i);
      const aria = ariaMatch ? ariaMatch[1] : '';
      if (q.visual.kind === 'staff' && q.visual.mode === 'keysig') {
        if (wordHas(normText(aria), normText(q.visual.keySig))) {
          issues.push(`[R4:aria-keysig] aria-label "${aria}" leaks keySig "${q.visual.keySig}"`);
        }
      }
      if (q.visual.kind === 'rhythm' && q.visual.timeSig && aria.includes(q.visual.timeSig)) {
        issues.push(`[R4:aria-rhythm] aria-label "${aria}" leaks timeSig "${q.visual.timeSig}"`);
      }
    }

    // R6g: Keyboard build questions must not spell out note chains or leak hidden bass/staff targets via rootMidi
    if (q.type === 'keyboard') {
      if (KEYBOARD_NOTE_CHAIN_RX.test(promptAll) || KEYBOARD_TEXT_LEAK_RX.test(promptAll)) {
        issues.push(`[R6:kb-chain] keyboard prompt/subprompt spells out target notes: "${promptAll}"`);
      }
      if (q.keyboardSpec && (q.keyboardSpec.requireBassPc !== null || q.visual?.kind === 'staff') && q.keyboardSpec.rootMidi !== null) {
        issues.push(`[R6:kb-rootmidi] keyboard question leaks bass/staff target via rootMidi=${q.keyboardSpec.rootMidi}`);
      }
      return issues;
    }

    if (!Array.isArray(q.choices) || q.choices.length === 0) return issues;
    const ans = q.choices.find(c => c.value === q.answer);
    if (!ans) return issues;
    const distractors = q.choices.filter(c => c.value !== q.answer);
    const coreLabel = (lbl) => normText(lbl).replace(/\([^)]*\)/g, '').trim();
    const parenTokens = (lbl) => [...String(lbl || '').matchAll(/\(([^)]+)\)/g)].map(m => m[1].trim()).filter(t => t.length >= 2);

    // R1a/b/c: Answer label, exact token, or distinctive 2-word phrase uniquely in prompt/subprompt
    const mentionedByCore = q.choices.filter(c => { const cl = coreLabel(c.label); return cl.length >= 3 && wordHas(promptNorm, cl); });
    const ansCore = coreLabel(ans.label);
    if (ansCore.length >= 2) {
      const hits = q.choices.filter(c => { const cl = coreLabel(c.label); return cl.length >= 2 && wordHas(promptNorm, cl); });
      if (hits.length === 1 && hits[0].value === ans.value && (ansCore.length >= 3 || /^[a-g][#b]?\d$/i.test(ansCore))) {
        issues.push(`[R1:label] "${ans.label}" uniquely in prompt/subprompt`);
      }
    }
    for (const code of [...new Set([String(ans.value || ''), ...parenTokens(ans.label)].filter(t => t.length >= 2))]) {
      const isIv = /^[mM][2367]$|^P[458]$|^TT$/.test(code);
      const isCode = /^[A-G][#♯b♭]?\d$|^m7[b♭]5$|^sus4$|^add9$|^dim$|^aug$|^plagal$|^deceptive$/i.test(code);
      if (!isIv && !isCode) continue;
      const hits = q.choices.filter(c => [String(c.value || ''), ...parenTokens(c.label)]
        .some(cc => wordHas(isIv ? promptAll : promptNorm, isIv ? cc : normText(cc), isIv)));
      if (hits.length === 1 && hits[0].value === ans.value) {
        issues.push(`[R1:token] "${code}" uniquely in prompt/subprompt`);
      }
    }
    if (mentionedByCore.length < 2) {
      const words = normText(ans.label).replace(/[^a-z0-9# ]/g, ' ').split(/\s+/).filter(Boolean);
      for (let i = 0; i <= words.length - 2; i++) {
        const phrase = words.slice(i, i + 2).join(' ');
        if (words.slice(i, i + 2).some(w => !STOP_WORDS.has(w)) && phrase.length >= 6 && wordHas(promptNorm, phrase)) {
          const hits = q.choices.filter(c => wordHas(normText(c.label), phrase));
          if (hits.length === 1 && hits[0].value === ans.value) {
            issues.push(`[R1:phrase] "${phrase}" uniquely in prompt/subprompt`);
            break;
          }
        }
      }
    }

    // R2: Unique prompt/subprompt phrase, note-sequence, or music token echoed ONLY in correct .sub
    const ansSub = String(ans.sub || '').trim();
    if (ansSub) {
      for (const m of promptAll.matchAll(/"([^"]{3,})"/g)) {
        const hits = q.choices.filter(c => normText(c.sub).includes(normText(m[1])));
        if (hits.length === 1 && hits[0].value === ans.value) issues.push(`[R2:quote] "${m[1]}" echoed in correct .sub`);
      }
      for (const seq of extractNoteSeqs(promptAll)) {
        const hits = q.choices.filter(c => extractNoteSeqs(c.sub).some(cs => cs.includes(seq) || seq.includes(cs)));
        if (hits.length === 1 && hits[0].value === ans.value) issues.push(`[R2:noteseq] "${seq}" echoed in correct .sub`);
      }
      const pCs = new Set(extractCsMusic(promptAll));
      const uniqCs = extractCsMusic(ansSub).filter(t => pCs.has(t) && !distractors.some(d => extractCsMusic(d.sub).includes(t)));
      if (uniqCs.length > 0) issues.push(`[R2:music-tok] [${uniqCs.join(',')}] echoed in correct .sub`);
      const pToks = new Set(extractToks(promptAll));
      const uniqToks = [...new Set(extractToks(ansSub).filter(t => pToks.has(t) && !distractors.some(d => extractToks(d.sub).includes(t))))];
      if (uniqToks.length >= 2 || uniqToks.some(t => /[#b]\d|nat\d|^[a-g]nat$|\/|^b[357]$/.test(t))) {
        issues.push(`[R2:tok] [${uniqToks.join(',')}] echoed in correct .sub`);
      }
    }

    // R3: Self-disqualifying distractor wording
    for (const d of distractors) {
      const m = ((d.label || '') + ' | ' + (d.sub || '')).match(SELF_DISQ_RX);
      if (m) issues.push(`[R3:disq] distractor "${d.value}" says "${m[0]}"`);
    }

    // R5: Non-masked answer values inside progression visuals
    if (q.visual?.kind === 'progression' && Array.isArray(q.visual.steps)) {
      for (const st of q.visual.steps) {
        const r = String(st.roman || ''), ch = String(st.chord || '');
        if (st.highlight || r === '?' || ch === '?') {
          const bm = ch.match(/bass\s*[:=]\s*([A-G][#♯b♭]?)/i);
          if (bm) {
            const hits = q.choices.filter(c => normText(c.label).endsWith('/' + normText(bm[1])));
            if (hits.length === 1 && hits[0].value === ans.value) issues.push(`[R5:prog-bass] "${ch}" leaks "${ans.label}"`);
          }
        }
        if (r && r !== '?' && ans.value.includes('_')) {
          const parts = ans.value.split('_').map(x => x.toLowerCase());
          const visR = q.visual.steps.map(s => normText(s.roman));
          if (parts.length >= 2 && parts.every(p => visR.includes(p))) {
            issues.push('[R5:prog-roman] steps leak all answer numerals');
            break;
          }
        }
      }
    }

    // R6a: Scale enumeration in subprompt
    if (/count\s+\d+\s+step/i.test(subprompt)) {
      for (const seq of extractNoteSeqs(subprompt)) {
        const notes = seq.split('-');
        if (notes.length >= 4 && normText(ans.value).startsWith(notes[notes.length - 1])) {
          issues.push(`[R6:scale-enum] subprompt enumerates "${seq}"`);
        }
      }
    }

    // R6b: Ear-progression chord-count narrowing & structural giveaways
    if (q.category === 'ear_progressions' && q.choices.every(c => /[–\-].*[–\-]/.test(c.label))) {
      const counts = q.choices.map(c => c.label.replace(/\([^)]*\)/g, '').split(/[–\-→]/).filter(Boolean).length);
      const cm = promptAll.match(/\b([234])-chord\b/i);
      if (cm && new Set(counts).size > 1) issues.push(`[R6:chord-count] "${cm[0]}" narrows [${counts.join(',')}]`);
      if (/opens on a minor|from\s+I\s+to\s+vi|detoured to minor vi|spotlighting\s+A\s+minor|church-bell\s+"?Amen"?|chromatic drop right before Home|jazz turnaround/i.test(promptAll)) {
        issues.push('[R6:ear-prog] prompt gives away progression without audio');
      }
    }

    // R6c: Resolution-arrow leak
    if (/\bto\s+([A-G][#♯b♭]?)\b/.test(prompt) && q.choices.every(c => /→\s*[A-G][#♯b♭]?$/i.test(c.label))) {
      issues.push('[R6:arrow-leak] choice labels print resolution arrows matching prompt target');
    }

    // R6d: Minor triad inversion .sub accuracy (must use ♭3, never major 3)
    if (['inv_root', 'inv_1st', 'inv_2nd'].includes(q.answer) && /\bminor\b/i.test(prompt)) {
      for (const ch of q.choices) {
        if (/\(1[–\-]3[–\-]5\)|\(3[–\-]5[–\-]1\)|\(5[–\-]1[–\-]3\)|(?<![♭b])3rd in the bass/i.test(ch.sub || '')) {
          issues.push(`[R6:minor-inv-sub] minor inversion "${ch.value}" uses major 3rd in .sub`);
        }
      }
    }

    // R6f: Rhythm strip showVisual must NOT appear when choices span multiple time signatures
    if (q.type === 'rhythm_choice' && q.visual?.kind === 'rhythm' && q.visual.timeSig) {
      const meterPrefix = `${q.visual.timeSig}:`;
      const matchingMeter = q.choices.filter(c => String(c.sub || '').startsWith(meterPrefix));
      if (matchingMeter.length < q.choices.length) {
        issues.push(`[R6:rhythm-cross-meter] visual shows ${q.visual.timeSig} but only ${matchingMeter.length}/${q.choices.length} choices match`);
      }
    }

    return issues;
  }

  // Run programmatic anti-spoiler linter across ALL 87 lesson questions
  const allLessonQs = THEORY_LESSONS.flatMap(l => l.questions);
  assert.equal(allLessonQs.length, 87, `Expected 87 total lesson questions, got ${allLessonQs.length}`);
  const byId = Object.fromEntries(allLessonQs.map(q => [q.id, q]));
  for (const q of allLessonQs) {
    assert.deepEqual(lintQuestionForSpoilers(q), [], `Lesson spoiler lint failed on ${q.id}`);
    if (q.choices.length > 0) {
      const sigs = new Set(q.choices.map(c => JSON.stringify(c.audio)));
      assert.equal(sigs.size, q.choices.length, `${q.id} must keep distinct playable audio for every choice`);
    }
  }

  // Targeted regression checks for M1-M7 subtle verbal/visual leaks
  assert.ok(!/\(G\)/i.test(byId.M1L1_q1.subprompt), 'M1L1_q1 must not leak (G)');
  assert.ok(!/\bF clef\b/i.test(byId.M1L1_q2.subprompt), 'M1L1_q2 must not leak F clef');
  assert.ok(!/C4|G4|Middle C/i.test(byId.M1L1_q4.prompt), 'M1L1_q4 must not name C4/G4 in prompt');
  assert.ok(!/\bF4\b/.test(byId.M1L2_q1.subprompt), 'M1L2_q1 must not leak F4 in subprompt');
  assert.ok(!/flat/i.test(byId.M1L2_q2.prompt) && !/\bB4\b/.test(byId.M1L2_q2.subprompt), 'M1L2_q2 must not spell B-flat');
  assert.ok(byId.M1L2_q4.keyboardSpec.rootMidi === null, 'M1L2_q4 rootMidi must be null');
  assert.ok(byId.M1L3_q4.visual === null, 'M1L3_q4 cross-meter question must hide rhythm strip visual');
  assert.ok(byId.M3L1_q2.visual?.keySig !== 'G Major' && !(byId.M3L1_q2.visual?.notes || []).some(n => (n.midi ?? n) === 78), 'M3L1_q2 must not draw F# on staff');
  assert.ok(!/C♯|F♯/.test(byId.M3L2_q1.prompt + ' ' + byId.M3L2_q1.subprompt), 'M3L2_q1 must not list sharps in text');
  assert.ok(!/B♭|E♭|A♭/.test(byId.M3L2_q2.prompt), 'M3L2_q2 must not list flats in text');
  assert.ok(!/F♯|C♯|G♯/.test(byId.M3L2_q3.prompt), 'M3L2_q3 must not list sharps in text');
  assert.ok(!/B♭|E♭|A♭/.test(byId.M3L3_q3.prompt), 'M3L3_q3 must not list flats in text');
  assert.ok(!/A Minor|tap A/i.test(byId.M3L3_q4.prompt + ' ' + byId.M3L3_q4.subprompt) && byId.M3L3_q4.keyboardSpec.rootMidi === null, 'M3L3_q4 must not leak A Minor');
  assert.ok(!/D Major/i.test(renderTheoryVisualSvg(byId.M3L2_q1.visual)), 'tcKeySigQ SVG aria-label must not leak D Major');
  assert.ok(!/squeeze|cramped|tense/i.test(byId.M4L1_q2.prompt), 'M4L1_q2 neutral prompt');
  assert.ok(!/major|minor|float/i.test(byId.M4L1_q3.prompt), 'M4L1_q3 neutral prompt');
  assert.ok(!/symmetrical|stretch|wide|dreamy/i.test(byId.M4L1_q4.prompt), 'M4L1_q4 neutral prompt');
  assert.ok(!/lush/i.test(byId.M5L1_q1.prompt), 'M5L1_q1 neutral prompt');
  assert.ok(!/bluesy|resolve to F/i.test(byId.M5L1_q2.prompt), 'M5L1_q2 neutral prompt');
  assert.ok(!/pop-ballad|shimmer|4-note/i.test(byId.M5L3_q1.prompt), 'M5L3_q1 neutral prompt');
  assert.ok(!/vintage|swing|4-note/i.test(byId.M5L3_q2.prompt), 'M5L3_q2 neutral prompt');

  // Run programmatic anti-spoiler linter across ALL 7 Gym categories × 20 seeds (1,400 generated Gym questions)
  const makeRng = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };
  const gymCats = ['ear_all', 'ear_intervals', 'ear_chords', 'ear_progressions', 'staff', 'keyboard', 'rhythm'];
  const staffKeySigSubs = new Set();
  const invSeen = new Set();
  let minorInvChecked = 0;

  for (const cat of gymCats) {
    for (let seed = 1; seed <= 20; seed++) {
      const round = generateTheoryGymRound(cat, { count: 10, rng: makeRng(seed * 97 + cat.length * 13) });
      for (const q of round.questions) {
        assert.deepEqual(lintQuestionForSpoilers(q), [], `Gym ${cat} seed ${seed} spoiler lint failed on ${q.id}`);
        if (cat === 'staff') {
          for (const ch of q.choices) {
            assert.ok(
              ch.sub === 'Major key' || ch.sub === 'Treble staff' || ch.sub === 'Bass staff',
              `Staff Gym choice sub should be neutral, got "${ch.sub}"`
            );
          }
          if (q.visual?.mode === 'keysig') {
            staffKeySigSubs.add(q.subprompt);
          }
        }
        if (cat === 'ear_chords' && ['inv_root', 'inv_1st', 'inv_2nd'].includes(q.answer)) {
          invSeen.add(q.answer);
          assert.equal(q.choices.length, 4, 'Inversion question must have 4 choices');
          const audioSigs = new Set(q.choices.map(c => JSON.stringify(c.audio[0].notes)));
          assert.equal(audioSigs.size, 4, 'All 4 inversion choices must have distinct playable voicings');
          if (/\bMinor\b/.test(q.prompt)) {
            minorInvChecked++;
            assert.ok(q.choices.every(c => c.sub.includes('♭3') || c.sub.includes('♭10')), `Minor inversion choices must use ♭3/♭10: ${JSON.stringify(q.choices.map(c => c.sub))}`);
          }
        }
      }
    }
  }
  assert.equal(staffKeySigSubs.size, 1, `Staff KeySig subprompt must be target-independent (1 constant string), saw ${staffKeySigSubs.size}: ${[...staffKeySigSubs].join(' | ')}`);
  assert.ok(minorInvChecked >= 1, 'Must exercise minor triad inversion check in ear_chords Gym');
  assert.ok(
    invSeen.has('inv_root') && invSeen.has('inv_1st') && invSeen.has('inv_2nd'),
    `ear_chords Gym must generate Root, 1st, and 2nd inversion questions, saw: ${[...invSeen].join(', ')}`
  );
});

test('17.12 SM-2 520-step easy-spam ceiling, cardId sanitization, lapsed-card recovery & weak/mastered disjointness', () => {
  const t0 = 1_765_000_000_000;
  const rx = /^\d+(\.\d+)?(m|h|d|mo|y)$/;
  let c = createAnkiCard('c_easy_spam', t0);
  let now = t0;

  for (let i = 0; i < 520; i++) {
    const p = previewAnkiSchedule(c, now);
    for (const r of ['again', 'hard', 'good', 'easy']) {
      assert.match(p.labels[r], rx, `Bad preview label at step ${i} (${r}): ${p.labels[r]}`);
      assert.ok(Number.isFinite(p.dueAt[r]), `Non-finite dueAt at step ${i} (${r})`);
    }
    if (c.state === 'review') {
      assert.ok(
        p.dueAt.again < p.dueAt.hard && p.dueAt.hard <= p.dueAt.good && p.dueAt.good < p.dueAt.easy,
        `Monotonicity broken at step ${i}: ${JSON.stringify(p.dueAt)}`
      );
    }
    c = scheduleAnkiReview(c, 'easy', now);
    assert.ok(Number.isFinite(c.intervalDays) && c.intervalDays <= 36500, `intervalDays exceeded cap at step ${i}: ${c.intervalDays}`);
    assert.ok(Number.isFinite(c.dueAt), `dueAt non-finite at step ${i}`);
    now += 86400_000;
  }

  // formatAnkiInterval Infinity safety (must not collapse to 1m)
  assert.equal(formatAnkiInterval(Infinity), '100y');
  assert.equal(formatAnkiInterval(NaN), '1m');

  // scheduleAnkiReview sanitizes cardId angle brackets consistently with createAnkiCard
  const xssCard = scheduleAnkiReview({ cardId: '<script>alert(1)</script>', state: 'new' }, 'good', t0);
  assert.ok(!xssCard.cardId.includes('<') && !xssCard.cardId.includes('>'), `cardId not sanitized: ${xssCard.cardId}`);

  // Lapsed card recovery: starts in weak, recovers out of weak and into mastered at intervalDays >= 14 & ease >= 2.0
  const lapsedSt = createEmptyTheoryState();
  lapsedSt.ankiCards.tc_m1l1_1 = {
    cardId: 'tc_m1l1_1',
    state: 'relearning',
    ease: 2.1,
    intervalDays: 0,
    reps: 0,
    lapses: 2,
    dueAt: t0,
    lastRating: 'again',
    lastReviewedAt: t0,
  };
  const beforeRec = getAnkiDeckCounts(lapsedSt, t0);
  assert.equal(beforeRec.weak, 1);
  assert.equal(beforeRec.mastered, 0);

  const recoveredSt = createEmptyTheoryState();
  recoveredSt.ankiCards.tc_m1l1_1 = {
    cardId: 'tc_m1l1_1',
    state: 'review',
    ease: 2.1,
    intervalDays: 14,
    reps: 3,
    lapses: 2,
    dueAt: t0 + 14 * 86400_000,
    lastRating: 'good',
    lastReviewedAt: t0,
  };
  const afterRec = getAnkiDeckCounts(recoveredSt, t0);
  assert.equal(afterRec.weak, 0, 'Recovered lapsed card (>=14d, ease>=2.0) must leave weak');
  assert.equal(afterRec.mastered, 1, 'Recovered lapsed card (>=14d, ease>=2.0) must enter mastered');
  const weakSess = createAnkiReviewSession(recoveredSt, { mode: 'weak', nowMs: t0 });
  assert.equal(weakSess.queue.length, 0, 'Recovered card must not appear in weak-only session');

  // Strict weak/mastered disjointness on 3x 'hard' -> 2x 'good' trajectory (low ease, intervalDays >= 6, lapses: 0)
  let hCard = createAnkiCard('tc_m1l1_2', t0);
  let hNow = t0;
  for (let i = 0; i < 3; i++) {
    hCard = scheduleAnkiReview(hCard, 'hard', hNow);
    hNow += 86400_000;
  }
  for (let i = 0; i < 2; i++) {
    hCard = scheduleAnkiReview(hCard, 'good', hNow);
    hNow += 86400_000 * Math.max(1, Math.ceil(hCard.intervalDays));
  }
  const hardSt = createEmptyTheoryState();
  hardSt.ankiCards.tc_m1l1_2 = hCard;
  const hardCounts = getAnkiDeckCounts(hardSt, hNow);
  assert.equal(hardCounts.weak, 1, `3x hard -> 2x good card (ease=${hCard.ease}, interval=${hCard.intervalDays}) should be weak`);
  assert.equal(hardCounts.mastered, 0, 'Weak card must NEVER be simultaneously counted as mastered');
  // Advance with 'good' until intervalDays >= 14 (with ease >= 2.0): leaves weak and enters mastered
  while (hCard.intervalDays < 14) {
    hCard = scheduleAnkiReview(hCard, 'good', hNow);
    hNow += 86400_000 * Math.max(1, Math.ceil(hCard.intervalDays));
  }
  hardSt.ankiCards.tc_m1l1_2 = hCard;
  const gradCounts = getAnkiDeckCounts(hardSt, hNow);
  assert.equal(gradCounts.weak, 0, 'After reaching intervalDays >= 14 with ease >= 2.0, card leaves weak');
  assert.equal(gradCounts.mastered, 1, 'After leaving weak with intervalDays >= 14, card enters mastered');
});

test('17.13 Prototype-hijack hardening & Anki session defensive guards', () => {
  const t0 = 1_765_000_000_000;
  const poisonTheory = JSON.parse(
    '{"completedLessons":["__proto__","constructor","prototype","M1L1"],"lessonScores":{"__proto__":{"bestPct":99},"constructor":{"bestPct":50},"prototype":{"bestPct":50},"toString":{"bestPct":1},"valueOf":{"bestPct":1},"hasOwnProperty":{"bestPct":1},"M1L1":{"bestPct":95}},"lastLessonId":"__proto__","ankiCards":{"__proto__":{"cardId":"__proto__","state":"review"},"constructor":{"cardId":"constructor","state":"review"},"prototype":{"cardId":"prototype","state":"review"},"toString":{"cardId":"toString","state":"review"},"hasOwnProperty":{"cardId":"hasOwnProperty","state":"review"},"tc_m1l1_1":{"cardId":"tc_m1l1_1","state":"review","ease":2.5,"intervalDays":6}},"gymStats":{"byCategory":{"__proto__":{"answered":10,"correct":9},"toString":{"answered":2,"correct":1},"ear_intervals":{"answered":5,"correct":4}}}}'
  );
  const s = sanitizeTheoryState(poisonTheory);
  assert.equal(Object.getPrototypeOf(s.lessonScores), Object.prototype);
  assert.equal(Object.getPrototypeOf(s.gymStats.byCategory), Object.prototype);
  assert.equal(Object.getPrototypeOf(s.ankiCards), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(s.ankiCards, 'prototype'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(s.ankiCards, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(s.lessonScores, 'toString'), false);
  assert.deepEqual(s.completedLessons, ['M1L1']);
  assert.equal(s.lastLessonId, null);
  assert.equal(typeof String(s.lessonScores), 'string');
  assert.equal(typeof String(s.gymStats.byCategory), 'string');

  // migrateSavedProfileStore blocks __proto__ / forbidden keys on profile maps too
  const poisonStore = JSON.parse(
    '{"schemaVersion":2,"skillProfiles":{"adult":{"transitions":{"__proto__":{"attempts":5},"C->G":{"attempts":2}},"keysPlayed":{"__proto__":{"takes":3},"C":{"takes":1}},"unitMastery":{"__proto__":{"status":"mastered"},"L1U1":{"status":"in_progress"}}}},"theory":{"lessonScores":{"__proto__":{"bestPct":99}}}}'
  );
  const mig = migrateSavedProfileStore(poisonStore, COURSE_UNITS);
  assert.equal(Object.getPrototypeOf(mig.skillProfiles.adult.transitions), Object.prototype);
  assert.equal(Object.getPrototypeOf(mig.skillProfiles.adult.keysPlayed), Object.prototype);
  assert.equal(Object.getPrototypeOf(mig.skillProfiles.adult.unitMastery), Object.prototype);
  assert.equal(Object.getPrototypeOf(mig.theory.lessonScores), Object.prototype);

  // recordTheoryLessonCompletion rejects forbidden keys & strips <>
  for (const badKey of ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty', '', '   ']) {
    const res = recordTheoryLessonCompletion(s, badKey, 88, t0);
    assert.equal(Object.getPrototypeOf(res.theoryState.lessonScores), Object.prototype);
    assert.ok(!res.theoryState.completedLessons.includes(badKey));
    assert.equal(Object.prototype.hasOwnProperty.call(res.theoryState.lessonScores, badKey), false);
  }
  const xssLesson = recordTheoryLessonCompletion(createEmptyTheoryState(), '<script>M1L1</script>', 88, t0);
  assert.ok(!JSON.stringify(xssLesson.theoryState).includes('<') && !JSON.stringify(xssLesson.theoryState).includes('>'));

  // createAnkiReviewSession deduplicates opts.cardIds
  const dedupSess = createAnkiReviewSession(createEmptyTheoryState(), {
    cardIds: ['tc_m1l1_1', 'tc_m1l1_1', 'tc_m1l1_2', 'tc_m1l1_1'],
    nowMs: t0,
  });
  assert.deepEqual(dedupSess.queue, ['tc_m1l1_1', 'tc_m1l1_2']);

  // advanceAnkiSession handles malformed inputs safely without throwing
  for (const badSess of [
    null,
    undefined,
    {},
    { done: false, queue: null, currentIndex: 0 },
    { done: false, queue: ['tc_m1l1_1'], currentIndex: -1, cardsById: {}, completedIds: [] },
    { done: false, queue: ['tc_m1l1_1'], currentIndex: 5, cardsById: {}, completedIds: [] },
  ]) {
    const out = advanceAnkiSession(badSess, 'good', t0);
    assert.equal(out.session.done, true);
    assert.equal(out.updatedCard, null);
  }
  // Missing cardsById / completedIds on valid queue still works without throwing
  const partialOut = advanceAnkiSession({ done: false, queue: ['tc_m1l1_1'], currentIndex: 0 }, 'good', t0);
  assert.equal(partialOut.session.done, true);
  assert.equal(partialOut.updatedCard.cardId, 'tc_m1l1_1');

  // Rating 'again' strips cardId from completedIds if previously present
  const againOut = advanceAnkiSession(
    { done: false, queue: ['tc_m1l1_1', 'tc_m1l1_2'], currentIndex: 0, completedIds: ['tc_m1l1_1'], cardsById: {} },
    'again',
    t0
  );
  assert.equal(againOut.requeued, true);
  assert.equal(againOut.session.completedIds.includes('tc_m1l1_1'), false);
});

test('17.14 SoundEngine stopScheduledVoices cancelAndHoldAtTime & hammerSrc tracking', () => {
  const se = new SoundEngine();
  let holdCalled = 0;
  let targetCalled = 0;
  let stopCalled = 0;
  se._trackScheduledVoice(
    { currentTime: 3.0 },
    {
      gain: {
        cancelAndHoldAtTime: () => { holdCalled++; },
        cancelScheduledValues: () => { throw new Error('Should prefer cancelAndHoldAtTime'); },
        setTargetAtTime: () => { targetCalled++; },
      },
    },
    [{ stop: () => { stopCalled++; } }],
    4.0
  );
  se.stopScheduledVoices(0.025);
  assert.equal(holdCalled, 1, 'stopScheduledVoices must call cancelAndHoldAtTime when available');
  assert.equal(targetCalled, 1);
  assert.equal(stopCalled, 1);

  // buildGrandPianoVoice includes hammerSrc in v.oscs (4 oscillators + 1 hammer BufferSource = 5)
  const makeParam = () => ({
    value: 0.5,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    cancelAndHoldAtTime: () => {},
    cancelScheduledValues: () => {},
    setTargetAtTime: () => {},
  });
  const mockCtx = {
    state: 'running',
    currentTime: 1.0,
    sampleRate: 44100,
    destination: {},
    createGain: () => ({ gain: makeParam(), connect: () => {} }),
    createBiquadFilter: () => ({ type: '', frequency: makeParam(), Q: makeParam(), gain: makeParam(), connect: () => {} }),
    createOscillator: () => ({ type: '', frequency: makeParam(), detune: makeParam(), connect: () => {}, start: () => {}, stop: () => {}, onended: null }),
    createBuffer: (ch, len) => ({ sampleRate: 44100, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => ({ _isHammer: true, buffer: null, connect: () => {}, start: () => {}, stop: () => {}, onended: null }),
  };
  se.master = mockCtx.destination;
  const voice = se.buildGrandPianoVoice(mockCtx, 60, 0.85, 1.0, 1.0, false);
  assert.equal(voice.oscs.length, 5, 'Grand piano voice must track all 4 oscillators plus hammerSrc');
  assert.equal(voice.oscs[4]._isHammer, true, '5th tracked source must be hammerSrc');
});

console.log('\n18. Dedicated Record & Ask AI Tab (Melody Contour Serializer & Custom Gemini Q&A Prompt)');

test('18.1 summarizeTakeForAiPrompt & buildTakeAiQuestionPrompt capture exact melody notes, transposition-invariant contour & custom user questions', () => {
  // Jurassic Park opening motif in Bb Major: Bb4 (70) -> A4 (69) -> Bb4 (70) -> F4 (65) -> Eb4 (63)
  const jpTake = {
    durationMs: 3200,
    noteCount: 5,
    events: [
      { t: 0, type: 'noteOn', midi: 70, vel: 88 }, { t: 450, type: 'noteOff', midi: 70 },
      { t: 500, type: 'noteOn', midi: 69, vel: 82 }, { t: 950, type: 'noteOff', midi: 69 },
      { t: 1000, type: 'noteOn', midi: 70, vel: 90 }, { t: 1900, type: 'noteOff', midi: 70 },
      { t: 2000, type: 'noteOn', midi: 65, vel: 85 }, { t: 2450, type: 'noteOff', midi: 65 },
      { t: 2500, type: 'noteOn', midi: 63, vel: 84 }, { t: 3100, type: 'noteOff', midi: 63 },
    ],
  };
  const rev = analyzeMidiTake(jpTake);
  const sum = summarizeTakeForAiPrompt(jpTake, rev);
  assert.equal(sum.playingStyle, 'single-note melody');
  assert.equal(sum.stepCount, 5);
  assert.equal(sum.melodyIntervalsText, '-1, +1, -5, -2', 'Must emit exact transposition-invariant semitone contour');
  assert.ok(sum.noteTimelineText.includes('0.00s:') && sum.noteTimelineText.includes('2.50s:'));

  const qPrompt = buildTakeAiQuestionPrompt({
    take: jpTake,
    rev,
    question: 'What song is this melody from and what chords go with it?',
  });
  assert.ok(qPrompt.includes('User\'s Question: "What song is this melody from and what chords go with it?"'));
  assert.ok(qPrompt.includes('-1, +1, -5, -2'));
  assert.ok(qPrompt.includes('single-note melody'));

  const defaultReviewPrompt = buildTakeAiQuestionPrompt({ take: jpTake, rev, question: '' });
  assert.ok(defaultReviewPrompt.includes('External Focus of Attention'));
  assert.ok(defaultReviewPrompt.includes('Melodic Semitone Contour'));
  assert.ok(qPrompt.includes('[DEMO:'), 'Custom question prompt must teach Gemini the inline [DEMO: ...] playable section format');

  const voicePrompt = buildTakeAiQuestionPrompt({ take: jpTake, rev, question: '', hasVoiceAudio: true });
  assert.ok(voicePrompt.includes('attached voice audio clip'), 'Voice audio prompt must instruct Gemini to listen to the attached audio clip');
  assert.ok(voicePrompt.includes('[DEMO:'), 'Voice audio prompt must still include playable [DEMO: ...] card guidance');
});

test('18.2 parseAiPlayableDemos parses inline playable melody+chord sections, rests & simultaneous voicings cleanly', () => {
  const reply = [
    'This is the Jurassic Park main theme in Bb Major!',
    '[DEMO: Jurassic Park Theme (Bb Major) | bpm=84 | notes=Bb4:1, A4:0.5, Bb4:1.5, R:0.5, F4:1, Eb4:1 | chords=Bb:2, Eb:2, F7:1.5]',
    'Notice how Bb4 drops a half step to A4 and leaps down to F4.',
    '[DEMO: Two-Note Harmony | bpm=90 | notes=D4+F4:2, C4+Eb4:2]',
  ].join('\n');
  const segs = parseAiPlayableDemos(reply);
  assert.equal(segs.length, 4, 'Should preserve alternating text and playable demo sections');
  assert.equal(segs[0].type, 'text');
  assert.equal(segs[1].type, 'demo');
  assert.equal(segs[1].title, 'Jurassic Park Theme (Bb Major)');
  assert.equal(segs[1].bpm, 84);
  const rhEvents = segs[1].events.filter(e => e.hand === 'rh');
  const lhEvents = segs[1].events.filter(e => e.hand === 'lh');
  assert.equal(rhEvents.length, 5, 'Should parse 5 melody notes and skip the R:0.5 rest while advancing beat');
  assert.equal(rhEvents[0].midis[0], 70); // Bb4
  assert.equal(rhEvents[3].beat, 3.5, 'Rest R:0.5 must shift F4 beat from 3.0 to 3.5');
  assert.equal(lhEvents.length, 3, 'Should voice all 3 LH chords (Bb, Eb, F7)');
  assert.equal(segs[3].type, 'demo');
  assert.deepEqual(segs[3].events[0].midis, [62, 65], 'Simultaneous notes D4+F4 must parse as a 2-note chord');
});

test('18.3 MidiRecorder burst sorting & resolveRecordedTakeNotes preserve exact two-hand chord alignment and sustain pedal holds', () => {
  const rec = new MidiRecorder();
  rec.start(1000);
  // Two-hand C Major chord arriving slightly out-of-order in a USB-C MIDI packet burst:
  // RH (60, 64, 67) at 1500ms, LH (48, 55) at 1498ms -> must sort cleanly & trim to t=0..2ms!
  rec.recordNoteOn(60, 96, 1500);
  rec.recordNoteOn(64, 92, 1500);
  rec.recordNoteOn(67, 94, 1500);
  rec.recordNoteOn(48, 80, 1498);
  rec.recordNoteOn(55, 78, 1498);
  rec.recordSustain(127, 1510);
  // Fingers lift at 1900ms while sustain pedal is held until 2700ms!
  rec.recordNoteOff(48, 1900);
  rec.recordNoteOff(55, 1900);
  rec.recordNoteOff(60, 1900);
  rec.recordNoteOff(64, 1900);
  rec.recordNoteOff(67, 1900);
  rec.recordSustain(0, 2700);
  const take = rec.stop(2800);

  assert.equal(take.events[0].t, 0, 'Earliest sorted event must trim to t=0');
  assert.equal(take.events[0].midi, 48, 'Burst-sorted earliest LH note must come first');

  const resolved = resolveRecordedTakeNotes(take.events, take.durationMs);
  assert.equal(resolved.length, 5, 'Should resolve all 5 notes of the two-hand chord');
  const lhC = resolved.find(n => n.midi === 48);
  const rhC = resolved.find(n => n.midi === 60);
  assert.equal(lhC.startMs, 0);
  assert.equal(rhC.startMs, 2, 'LH and RH onsets must stay locked within exact 2ms recorded offset');
  // Pedal lifted at 2700 - 1498 = 1202ms, so durMs must extend past finger release (402ms) to ~1202ms!
  assert.ok(lhC.durMs >= 1190 && lhC.durMs <= 1215, `Expected sustain-extended LH duration ~1202ms, got ${lhC.durMs}ms`);
  assert.ok(rhC.durMs >= 1190 && rhC.durMs <= 1215, `Expected sustain-extended RH duration ~1200ms, got ${rhC.durMs}ms`);
});

test('18.4 buildAcousticTakeAiPrompt builds clean single & dual-clip Gemini Helium prompts for real acoustic pianos', () => {
  const singlePrompt = buildAcousticTakeAiPrompt({
    durationSec: 6.4,
    question: 'What song is this and what key am I playing in?',
    hasVoiceAudio: false,
  });
  assert.ok(singlePrompt.includes('real acoustic piano'), 'Should identify input as a real acoustic piano');
  assert.ok(singlePrompt.includes('6.4s'), 'Should include acoustic clip duration');
  assert.ok(singlePrompt.includes('User\'s Question: "What song is this and what key am I playing in?"'));
  assert.ok(singlePrompt.includes('[DEMO:'), 'Acoustic prompt must include inline [DEMO: ...] playable section instructions');

  const dualPrompt = buildAcousticTakeAiPrompt({
    durationSec: 8.2,
    question: '',
    hasVoiceAudio: true,
    coachingSong: { title: 'Let It Be', keyLabel: 'C Major', bpm: 76, bars: [{ symbol: 'C' }, { symbol: 'G' }] },
  });
  assert.ok(dualPrompt.includes('Audio Clip 1 (~8.2s)'), 'Dual-audio prompt must label Audio Clip 1 as the acoustic piano recording');
  assert.ok(dualPrompt.includes('Audio Clip 2'), 'Dual-audio prompt must label Audio Clip 2 as the spoken voice question');
  assert.ok(dualPrompt.includes('Let It Be'), 'Should include active song context when provided');
});

await testAsync('18.5 iOS Safari AudioSession switches playback -> play-and-record before getUserMedia (zero InvalidStateError)', async () => {
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const mockSession = { type: 'playback' };
  const fakeStream = { getTracks: () => [{ stop: () => {} }] };
  let seenSessionDuringGum = null;
  let seenConstraints = null;
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      audioSession: mockSession,
      mediaDevices: {
        getUserMedia: async (constraints) => {
          seenSessionDuringGum = mockSession.type;
          seenConstraints = constraints;
          if (mockSession.type === 'playback') {
            const err = new Error('blocked in playback');
            err.name = 'InvalidStateError';
            throw err;
          }
          return fakeStream;
        },
      },
    },
    configurable: true,
  });
  try {
    const stream = await requestMicrophoneStream({ rawInstrument: true });
    assert.equal(stream, fakeStream);
    assert.equal(seenSessionDuringGum, 'play-and-record', 'Must switch iOS audioSession to play-and-record BEFORE calling getUserMedia');
    assert.equal(seenConstraints.audio.echoCancellation, false, 'Raw instrument mic must disable echoCancellation');

    // SoundEngine.configureAudioSession() must preserve play-and-record while mic is active!
    const se = new SoundEngine();
    se.configureAudioSession();
    assert.equal(mockSession.type, 'play-and-record', 'SoundEngine must NOT clobber active play-and-record back to playback');

    // Restoring playback restores 'playback' cleanly
    restorePlaybackAudioSession();
    assert.equal(mockSession.type, 'playback');
  } finally {
    if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
    else delete globalThis.navigator;
  }
});

console.log(`\nSummary: ${passed} tests passed.\n`);




