// ============================================================================
// KeySense 2-Week Piano & Theory Coach — Main Application Controller
// ============================================================================

import {
  pcName,
  midiName,
  useFlats,
  detectChord,
  parseChordSymbol,
  estimateKey,
  getRomanNumeral,
  getChordJob,
  buildVoicing,
  bestVoiceLeading,
  getNextChordSuggestions,
  CHORD_TEMPLATES,
  FLAT_MAJ_KEYS,
} from './theory.js';
import { COURSE_LEVELS, COURSE_UNITS, CURRICULUM } from './curriculum.js';
import {
  HANDEL_FACTS,
  HANDEL_SECRETS,
  HANDEL_BRICKS,
  HANDEL_SONGS,
  buildStaircaseEvents,
  buildCopycatEvents,
  buildLoudWhisperEvents,
  buildHandelComposition,
} from './handel.js';
import {
  parseChordSheet,
  extractChordSheetFromAiReply,
  buildLessonFromSong,
  SONG_LIBRARY,
  matchSongInLibrary,
  parseMediaUrl,
} from './sheet_builder.js';
import {
  analyzePcmAudio,
  analyzeChromaFrames,
  detectChordFromPcmFrame,
  estimateKeyFromChroma,
  synthesizeProgressionPcm,
  encodePcmToWavBuffer,
} from './audio_dsp.js';
import {
  SoundEngine,
  MidiRecorder,
  resolveRecordedTakeNotes,
  encodeStandardMidiFile,
  formatMidiTakeForCopy,
  callOptionalAiTutor,
  fileToInlineAttachment,
} from './audio_midi.js';
import {
  PianoWaterfall,
  buildKeyboardLayout,
  pairMidiEventsToNotes,
  buildSequenceNoteBlocks,
  buildTimedEventNoteBlocks,
} from './waterfall.js';
import {
  arrangeSongForPiano,
  analyzeMidiTake,
  tokenizeMusicText,
  parseAndValidateAiEtude,
  simplifySongForLevel,
  matchTargetNotes,
  summarizeTakeForAiPrompt,
  buildTakeAiQuestionPrompt,
  buildAcousticTakeAiPrompt,
  parseAiPlayableDemos,
} from './coach.js';
import {
  SKILL_PILLARS,
  SKILL_PILLAR_META,
  createEmptySkillProfile,
  recordTakeIntoProfile,
  evaluateGutCheckMatch,
  evaluatePlacementTake,
  buildOfflineTodaySession,
  summarizeProfileForAi,
  sanitizeSavedDrills,
  createEmptyTheoryState,
  sanitizeTheoryState,
  migrateSavedProfileStore,
} from './skill_profile.js';
import {
  REPERTOIRE_PIECES,
  PRACTICE_DRILLS,
  getRepertoirePiece,
  getPracticeDrill,
  getPracticeDrillsForUnit,
  parseStandardMidiFile,
  createPieceSession,
  resolveNextCueMode,
} from './repertoire.js';
import {
  buildSheetScoreFromSong,
  buildSheetScoreFromCourseUnit,
  renderGrandStaffSvg,
  updateGrandStaffCursor,
  analyzePieceTheory,
  analyzeSongTheoryLinks,
} from './notation.js';
import {
  JAM_GROOVES,
  JAM_FLAVORS,
  JAM_PRESETS,
  buildPresetBars,
  getDiatonicPaletteForKey,
  applyVoicingFlavor,
  extractChordLoopFromMidiTake,
  getSafeNotesForChordBar,
  generateOfflineMelodyForLoop,
  buildGeminiMelodyPromptPayload,
  parseAndValidateAiMelody,
  buildJamSheetScore,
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
} from './jam_studio.js';
import {
  THEORY_MODULES,
  THEORY_LESSONS,
  THEORY_ANKI_CARDS,
  THEORY_GYM_CATEGORIES,
  createAnkiCard,
  scheduleAnkiReview,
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
} from './theory_course.js';

const STORAGE_KEY = 'keysense_coach_v1';

// Keyboard layout (2.5 octaves: C3 [48] to E5 [76], shiftable ±12)
const BASE_WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24, 26, 28];
const BASE_BLACK_DEFS = [
  { off: 1, afterWhite: 0 }, { off: 3, afterWhite: 1 },
  { off: 6, afterWhite: 3 }, { off: 8, afterWhite: 4 }, { off: 10, afterWhite: 5 },
  { off: 13, afterWhite: 7 }, { off: 15, afterWhite: 8 },
  { off: 18, afterWhite: 10 }, { off: 20, afterWhite: 11 }, { off: 22, afterWhite: 12 },
  { off: 25, afterWhite: 14 }, { off: 27, afterWhite: 15 },
];
const KB_MAP = {
  z: 0, x: 2, c: 4, v: 5, b: 7, n: 9, m: 11,
  a: 12, w: 13, s: 14, e: 15, d: 16, f: 17, t: 18, g: 19, y: 20, h: 21, u: 22, j: 23, k: 24, o: 25, l: 26, p: 27, ';': 28
};
const OFF_TO_KB = Object.fromEntries(Object.entries(KB_MAP).map(([k, v]) => [v, k.toUpperCase()]));

const LOOKUP_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const LOOKUP_QUALS = [
  { q: '', label: 'Maj' }, { q: 'm', label: 'min' }, { q: '7', label: '7' },
  { q: 'maj7', label: 'maj7' }, { q: 'm7', label: 'm7' }, { q: 'sus4', label: 'sus4' },
  { q: 'sus2', label: 'sus2' }, { q: 'add9', label: 'add9' }, { q: '6', label: '6' },
  { q: 'dim', label: 'dim' }, { q: 'm7b5', label: 'm7b5' }, { q: 'aug', label: 'aug' },
];

function loadSavedData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {
    completedDays: [],
    currentDay: 1,
    savedSongs: [],
    plainOnly: false,
    aiProvider: 'gemini',
    aiKey: '',
  };
}

function saveData(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (_) {}
}

export function initApp() {
  const sound = new SoundEngine();
  sound.timbre = 'harpsichord';
  const recorder = new MidiRecorder();
  const rawSaved = loadSavedData();
  const saved = migrateSavedProfileStore(rawSaved, COURSE_UNITS);

  const state = {
    tab: 'handel', // 'handel' | 'coach' | 'sheet' | 'audio' | 'jam'
    toolsBarOpen: false,
    showQwerty: false,
    octaveShift: 0, // -12, 0, +12
    latch: true,
    plainOnly: !!saved.plainOnly,
    keySelect: 'auto',
    jamSongName: '',
    activeNotes: new Set(),
    activeVelocities: new Map(), // midi -> MIDI velocity 1..127
    lastNoteSource: 'touch', // 'midi' | 'touch'
    sustainedNotes: new Set(),
    sustainPedal: false,
    lastPedalLiftMs: 0,
    lastPedalDownMs: 0,
    lessonStepStartMs: Date.now(),
    hintCommon: new Set(),
    hintMove: new Set(),
    history: [],

    // Dual-Profile Skill Profile & Adaptive Learning state
    activeProfile: saved.activeProfile || 'adult', // 'adult' | 'kid'
    skillProfiles: saved.skillProfiles || {
      adult: createEmptySkillProfile('adult'),
      kid: createEmptySkillProfile('kid'),
    },
    savedDrills: saved.savedDrills || [],
    cueFadingMode: saved.cueFadingMode || 'full', // 'full' | 'ghost' | 'memory'
    skillProfileOpen: false,
    placementOpen: false,
    placementRecording: false,
    placementTimer: null,
    placementStartMs: 0,
    placementResult: null,
    sessionCardOpen: false,
    activeSessionBlockId: null,
    lessonDemoTimer: null,
    aiSessionPlanByProfile: { adult: '', kid: '' },
    aiSessionPlanOpen: false,
    aiSessionLoading: false,
    aiDrillLoading: false,
    activeGutFeel: null,
    gutFeedback: '',
    audiatedUnits: new Set(),

    // Handel Kid Composer Lab state
    handelSub: 'tricks', // 'tricks' | 'toys' | 'compose' | 'songs'
    handelFactIdx: 0,
    handelTrickIdx: 0,
    handelStepIdx: 0,
    handelTricksOpen: false,
    handelWhyOpen: false,
    handelDoneTricks: new Set(),
    handelBanner: '',
    handelBricks: ['palace', 'trumpet', 'castle', 'magnet'],

    // 4-Level Adaptive Course state
    completedDays: new Set(saved.completedDays || []),
    currentDay: Math.max(1, Math.min(COURSE_UNITS.length, saved.currentDay || 1)),
    courseSubTab: 'lessons', // 'lessons' | 'drills' | 'repertoire' | 'progress'
    courseLessonView: 'map', // 'map' | 'studio'
    courseLessonPhase: 'learn', // 'learn' | 'play' | 'apply'
    courseMapLevel: Math.max(1, Math.min(4, (COURSE_UNITS[Math.max(0, Math.min(COURSE_UNITS.length - 1, (saved.currentDay || 1) - 1))]?.level) || 1)),
    drillsFilter: 'all', // 'all' | 'reading' | 'scales' | 'rhythm' | 'chords'
    studioMode: 'none', // 'none' | 'drill' | 'piece'
    repActivePieceId: null,
    lessonStepIdx: 0,
    lessonBanner: '',
    transferStepIdx: 0,
    transferShowKeys: false,
    transferLastMatchMs: 0,
    transferWaitingRelease: false,
    transferLastMatchedTarget: null,
    transferLastMatchedNotes: null,
    transferStatusMsg: '',

    // Repertoire Piece Player state (Phase 2 + Grand Staff Sheet Music)
    practiceViewMode: ['sheet', 'waterfall', 'both'].includes(rawSaved?.practiceViewMode)
      ? rawSaved.practiceViewMode
      : 'both', // 'sheet' | 'waterfall' | 'both' (Repertoire)
    songPlayView: ['chords', 'sheet'].includes(rawSaved?.songPlayView)
      ? rawSaved.songPlayView
      : 'chords', // 'chords' | 'sheet' (Song Builder Stage 4)
    showTheoryOverlay: rawSaved?.showTheoryOverlay !== false,
    repTheoryAnalysis: null,
    returnToSource: null,
    repSheetCursorTimer: null,
    repSheetCacheKey: '',
    songSheetScore: null,
    songSheetCacheKey: '',
    repImportedPiece: null,
    repActiveDrillId: null,
    coachShowStepSheet: true,
    coachStepSheetCacheKey: '',
    jamSubTab: 'compass', // 'compass' | 'studio' | 'wheel'
    jamSource: 'loop', // 'loop' | 'recording'
    jamPresetId: 'pop_1564',
    jamRawBars: null,
    jamFlavor: 'smooth', // 'triads' | 'smooth' | 'pop' | 'jazz'
    jamGroove: 'ballad', // 'ballad' | 'blues' | 'waltz' | 'bossa'
    jamRole: 'play_melody', // 'play_chords' | 'play_melody' | 'listen_both'
    jamBpm: 82,
    jamSafeNotes: true,
    jamShowSheet: true,
    jamEditingBarIdx: -1,
    jamMelody: null,
    jamMelodyPrompt: '',
    jamMelodyVariation: 0,
    jamMelodyLoading: false,
    jamLoopPlaying: false,
    jamLoopTimers: [],
    jamActiveBarIdx: 0,
    jamActiveBeatInBar: 0,
    jamSheetCacheKey: '',
    jamStatusNote: '',
    jamWheelActiveSlice: null,
    jamWheelPath: [],
    recMelody: null,
    recMelodyVariation: 0,
    recMelodyLoading: false,
    repHand: 'both', // 'lh' | 'rh' | 'both'
    repMode: 'wait', // 'wait' | 'flow'
    repSpeed: 1.0, // 0.6 | 0.75 | 1.0
    repSectionIdx: -1, // -1 = Full Piece, 0..N = 4-bar section
    pieceActive: false,
    repDemoPlaying: false,
    repSession: null,
    repTimers: [],
    repStartPerf: 0,
    repFlowUserNotes: 0,
    repLiveStatus: '',
    repError: '',
    repPassCounts: (() => {
      const out = {};
      if (rawSaved?.repPassCounts && typeof rawSaved.repPassCounts === 'object') {
        for (const [k, v] of Object.entries(rawSaved.repPassCounts)) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
          const n = Number(v);
          out[k] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
        }
      }
      return out;
    })(),

    // Song Builder state
    savedSongs: saved.savedSongs || [],
    activeSong: null,
    songStage: 'palette', // 'palette' | 'why' | 'drills' | 'play'
    songPaletteDone: new Set(),
    activeDrillIdx: 0,
    drillPhase: 0, // 0 = from chord, 1 = to chord
    drillReps: 0,
    songBarIdx: 0,
    songShowHint: true,
    songMetronomeOn: false,
    songMetronomeMode: 'off', // 'off' | 'all' | 'backbeat' | 'bar1'
    songPlaying: false,
    songPlayTimers: [],
    songStyle: 'auto',
    songSpeed: 1.0,
    songEditorOpen: false,
    songOriginalChordPro: '',
    songOriginalMeta: null,
    songSimplifyLevel: 'original',
    songSimplifyStatus: '',
    songAiSimplifying: false,

    // MIDI Recorder & Positive Live Coach state
    recPlaying: false,
    recPlayTimers: [],
    recPlayInterval: null,
    recTickTimer: null,
    coachReview: null,
    prevCoachReviewByProfile: { adult: null, kid: null },
    latestReviewByProfile: { adult: null, kid: null },
    coachOpen: false,
    coachDetailsOpen: false,

    // Audio / MP3 & Links state
    audioAnalysis: null, // { title, duration, bpm, key, keyLabel, peaks, segments }
    audioUrl: null,
    audioEl: null,
    audioPlaying: false,
    audioSpeed: 1.0,
    audioActiveSegIdx: -1,
    audioAnimId: null,
    micRunning: false,
    micStream: null,
    micCtx: null,
    micTimer: null,
    micFrames: [],
    micKey: null,
    micCaptured: [],
    linkResult: null,

    // Free Jam / Lookup / AI state
    lookupOpen: false,
    lookupRoot: 0,
    lookupQ: 'maj7',
    lookupVoicing: 0,
    settingsOpen: false,
    aiProvider: saved.aiProvider || 'gemini',
    aiKey: saved.aiKey || '',
    coachAnswer: '',
    midiCount: 0,
    keyRange: 'compact', // 'compact' (2.5 Oct) | '61' (C2-C7) | '88' (A0-C8)
    waterfallOpen: false,
    waterfallTall: false,
    waterfallFull: false,
    pianoKeysMinimized: false,

    // Dedicated Record & Ask Gemini tab + Voice Dictation state
    askAiMessages: [],
    askAiLoading: false,
    aiDemoTimers: [],
    aiDemoActiveBtn: null,
    aiDemoActiveDefaultLabel: '',
    voiceRecognition: null,
    voiceMediaSession: null,
    voiceActiveBtn: null,
    voiceActiveStatusEl: null,

    // Global Acoustic Piano Mic (live chord listening for real acoustic pianos without MIDI)
    acousticMicRunning: false,
    acousticMicStream: null,
    acousticMicCtx: null,
    acousticMicTimer: null,
    acousticLastChordSymbol: '',

    // Ask AI Real Acoustic Piano Audio Take (direct audio upload to Gemini Helium)
    askAiAcousticRecording: false,
    askAiAcousticSession: null,
    askAiAcousticTake: null, // { mimeType, data, durationSec, blobUrl }
    askAiAcousticAudioEl: null,
    askAiAcousticPlaying: false,
    askAiActiveTakeSource: 'midi', // 'midi' | 'acoustic'

    // Dedicated Music Theory & Anki Spaced Repetition state (Adult-owned, isolated from Kid/Handel)
    theory: sanitizeTheoryState(saved.theory),
    theorySubTab: 'lessons', // 'lessons' | 'gym'
    theoryScreen: 'browse', // 'browse' | 'lesson' | 'quiz'
    theoryPeekPiano: false,
    theoryAudioTimers: [],
    theorySession: null,
    theoryMiniSelected: new Set(),
  };

  // Preload Let It Be as the default song lesson so Song Builder is rich immediately
  const starterSong = SONG_LIBRARY[0];
  state.activeSong = buildLessonFromSong({ ...parseChordSheet(starterSong.sheet, starterSong.title), bpm: starterSong.bpm, source: 'library' });
  state.songOriginalChordPro = starterSong.sheet;
  state.songOriginalMeta = {
    title: starterSong.title,
    artist: starterSong.artist,
    bpm: starterSong.bpm,
    beatsPerMeasure: 4,
    source: 'library',
  };
  state.activeSong.originalChordPro = starterSong.sheet;

  function getEffectiveProfileId() {
    if (state.tab === 'handel' || state.activeProfile === 'kid') return 'kid';
    if (state.tab === 'sheet' && (
      state.activeSong?.source === 'handel'
      || state.activeSong?.source === 'handel-composer'
      || HANDEL_SONGS.some(h => h.title === state.activeSong?.title)
    )) {
      return 'kid';
    }
    return 'adult';
  }

  function getActiveSkillProfile(overrideId = null) {
    const pid = overrideId || getEffectiveProfileId();
    if (!state.skillProfiles[pid]) state.skillProfiles[pid] = createEmptySkillProfile(pid);
    return state.skillProfiles[pid];
  }

  function getProfileDoneDays(profileId = state.activeProfile) {
    const prof = getActiveSkillProfile(profileId);
    const doneSet = new Set();
    for (const u of COURSE_UNITS) {
      if (prof.unitMastery?.[u.id]?.status === 'done') doneSet.add(u.day);
    }
    if (profileId === 'adult') {
      for (const d of state.completedDays) {
        if (Number.isInteger(d) && d >= 1 && d <= COURSE_UNITS.length) doneSet.add(d);
      }
    }
    return doneSet;
  }

  function resetLessonStepTiming() {
    state.lessonStepStartMs = Date.now();
    state.lastPedalLiftMs = 0;
  }

  function persist() {
    saveData({
      schemaVersion: 2,
      completedDays: [...state.completedDays],
      currentDay: state.currentDay,
      savedSongs: state.savedSongs.slice(0, 12),
      plainOnly: state.plainOnly,
      aiProvider: state.aiProvider,
      aiKey: state.aiKey,
      activeProfile: state.activeProfile,
      skillProfiles: state.skillProfiles,
      savedDrills: sanitizeSavedDrills(state.savedDrills),
      cueFadingMode: state.cueFadingMode,
      practiceViewMode: state.practiceViewMode,
      songPlayView: state.songPlayView,
      showTheoryOverlay: state.showTheoryOverlay,
      repPassCounts: state.repPassCounts,
      theory: sanitizeTheoryState(state.theory),
    });
  }

  const $ = (id) => document.getElementById(id);

  function getEffectiveCueMode() {
    const inApplyShowKeys = state.tab === 'coach'
      && state.courseSubTab === 'lessons'
      && state.courseLessonView === 'studio'
      && state.courseLessonPhase === 'apply'
      && state.transferShowKeys;
    return (state.tab === 'coach' && !state.repDemoPlaying && !inApplyShowKeys) ? state.cueFadingMode : 'full';
  }

  function applyCueFadingVisuals() {
    const keysEl = $('pianoKeys');
    const mode = getEffectiveCueMode();
    if (keysEl) {
      keysEl.classList.toggle('cue-ghost', mode === 'ghost');
      keysEl.classList.toggle('cue-memory', mode === 'memory');
    }
    if (typeof waterfall !== 'undefined' && waterfall) {
      waterfall.setCueMode(mode);
    }
    if (state.repSession) {
      state.repSession.setCueMode(mode);
    }
  }

  // ==========================================================================
  // PIANO WATERFALL VISUALIZER
  // ==========================================================================
  const waterfall = new PianoWaterfall($('waterfallCanvas'), {
    whiteOffsets: BASE_WHITE_OFFSETS,
    blackDefs: BASE_BLACK_DEFS,
    baseMidi: 48,
    onModeChange: (mode) => {
      const badge = $('waterfallModeBadge');
      if (!badge) return;
      badge.textContent = mode === 'falling' ? 'Falling ↓' : 'Live ↑';
      badge.className = mode === 'falling'
        ? 'font-mono font-semibold text-[#38bdf8] shrink-0'
        : 'font-mono font-semibold text-[#2dd4bf] shrink-0';
    },
    onActiveMarker: (mk) => {
      const cap = $('waterfallCaption');
      if (!cap) return;
      if (!mk) {
        cap.classList.add('hidden');
        cap.textContent = '';
        return;
      }
      cap.classList.remove('hidden');
      cap.textContent = mk.caption || mk.badge || '';
      cap.className = mk.kind === 'good'
        ? 'truncate text-emerald-300 font-medium'
        : (mk.kind === 'pedal' ? 'truncate text-purple-300 font-medium' : 'truncate text-amber-300 font-medium');
    },
  });

  function updateWaterfallUI() {
    const dock = $('pianoDock');
    const wrap = $('waterfallWrap');
    const btn = $('waterfallBtn');
    const canvas = $('waterfallCanvas');
    const sizeBtn = $('waterfallSizeBtn');
    const fullBtn = $('waterfallFullBtn');
    const isFull = state.waterfallOpen && state.waterfallFull;

    if (state.waterfallOpen && state.pianoKeysMinimized) {
      state.pianoKeysMinimized = false;
      syncPianoDockVisibility();
    }
    if (dock) dock.classList.toggle('is-waterfall-full', isFull);
    document.body.style.overflow = isFull ? 'hidden' : '';

    if (wrap) wrap.classList.toggle('hidden', !state.waterfallOpen);
    if (btn) {
      btn.textContent = state.waterfallOpen ? 'Waterfall ●' : 'Waterfall';
      btn.classList.toggle('border-[var(--primary)]', state.waterfallOpen);
      btn.classList.toggle('text-[var(--primary)]', state.waterfallOpen);
      btn.classList.toggle('border-[var(--card-border)]', !state.waterfallOpen);
      btn.classList.toggle('text-[var(--foreground)]', !state.waterfallOpen);
    }
    if (canvas) {
      canvas.classList.toggle('h-[260px]', !isFull && state.waterfallTall);
      canvas.classList.toggle('h-[168px]', !isFull && !state.waterfallTall);
    }
    if (sizeBtn) {
      sizeBtn.textContent = state.waterfallTall ? 'Med' : 'Tall';
    }
    if (fullBtn) {
      fullBtn.textContent = isFull ? '⤢ Exit Full' : '⛶ Full';
    }
    sound.sequenceLeadInMs = isFull ? 1400 : (state.waterfallOpen ? 900 : 0);
    waterfall.setKeyboardLayout(buildKeyboardLayout(state.keyRange, state.octaveShift));
    waterfall.setHints(state.hintCommon, state.hintMove);
    waterfall.setCueMode(getEffectiveCueMode());
    waterfall.setVisible(state.waterfallOpen);
    if (state.waterfallOpen) {
      requestAnimationFrame(() => waterfall.resize());
    }
  }

  function setWaterfallFull(enabled) {
    state.waterfallFull = !!enabled;
    if (state.waterfallFull) state.waterfallOpen = true;
    updateWaterfallUI();
    try {
      if (state.waterfallFull && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!state.waterfallFull && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
  }

  // ==========================================================================
  // AUDIO & MIDI WIRING
  // ==========================================================================
  sound.onStateChange = () => updateTopBadges();
  sound.onCancelSequences = () => waterfall.clearFalling();
  sound.onPlayChord = (notes, dur, vel) => {
    if (!state.waterfallOpen) return;
    const ms = Math.max(320, Math.round((dur || 1.1) * 700));
    notes.forEach(m => waterfall.pulseNote(m, ms, vel || 0.82));
  };
  sound.onScheduleSequence = (payload) => {
    if (!state.waterfallOpen) return;
    if (payload.kind === 'sequence') {
      waterfall.scheduleFallingNotes(buildSequenceNoteBlocks(payload.chordArrays, payload.stepMs), payload.leadIn);
    } else if (payload.kind === 'timed') {
      waterfall.scheduleFallingNotes(buildTimedEventNoteBlocks(payload.events), payload.leadIn);
    }
  };

  ['click', 'touchend', 'keydown'].forEach(evt => {
    window.addEventListener(evt, () => sound.unlockFromGesture(), { passive: true });
  });

  function updateMidiOutUI() {
    const outBtn = $('midiOutBtn');
    if (!outBtn) return;
    if (!sound.midiOut) {
      outBtn.classList.add('hidden');
      return;
    }
    outBtn.classList.remove('hidden');
    outBtn.textContent = sound.useMidiOut ? 'Out: Piano' : 'Out: Tablet';
    outBtn.classList.toggle('border-[var(--primary)]', sound.useMidiOut);
    outBtn.classList.toggle('text-[var(--primary)]', sound.useMidiOut);
    outBtn.classList.toggle('border-[var(--card-border)]', !sound.useMidiOut);
    outBtn.classList.toggle('text-[var(--muted-foreground)]', !sound.useMidiOut);
  }

  async function connectMIDI(silent = false) {
    const btn = $('midiBtn');
    const status = $('pianoStatus');
    const bar = $('pianoStatusBar');
    if (!navigator.requestMIDIAccess) {
      if (!silent) {
        if (bar) bar.classList.remove('hidden');
        btn.textContent = 'MIDI: N/A';
        status.textContent = 'Web MIDI works in Chrome on Android/Desktop or MIDIWeb Browser on iPhone.';
      }
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      const bind = () => {
        let count = 0;
        let firstName = '';
        for (const input of access.inputs.values()) {
          count++;
          if (!firstName && input.name) firstName = input.name.trim();
          input.onmidimessage = handleMIDI;
        }
        let firstOut = null;
        let matchedOut = null;
        const firstLower = firstName.toLowerCase();
        for (const output of access.outputs.values()) {
          if (!firstOut) firstOut = output;
          const outName = (output.name || '').trim().toLowerCase();
          if (!matchedOut && firstLower && outName && (outName === firstLower || outName.includes(firstLower) || firstLower.includes(outName))) {
            matchedOut = output;
          } else if (!matchedOut && outName && !outName.includes('through')) {
            matchedOut = output;
          }
        }
        const chosenOut = matchedOut || firstOut;
        const hadOut = !!sound.midiOut;
        sound.setMidiOutput(chosenOut, chosenOut ? (hadOut ? sound.useMidiOut : true) : false);
        updateMidiOutUI();

        state.midiCount = count;
        if (count > 0) {
          const shortName = firstName ? firstName.split(/\s+/)[0].slice(0, 10) : String(count);
          btn.textContent = `● MIDI: ${shortName}`;
          btn.classList.add('text-[var(--success)]', 'border-[var(--success)]');
          state.latch = false;
          updateLatchUI();
          if (bar) bar.classList.remove('hidden');
          status.textContent = chosenOut
            ? `Connected: ${firstName || 'MIDI Piano'} — Playback routed to your piano speakers (tap "Out: Piano" to switch to Tablet).`
            : `Connected: ${firstName || count + ' MIDI device'} (Hold switched off for live keys).`;
        } else if (!silent) {
          btn.textContent = 'MIDI: 0';
          btn.classList.remove('text-[var(--success)]', 'border-[var(--success)]');
          if (bar) bar.classList.remove('hidden');
          status.textContent = 'No MIDI device detected — on Android, pull down the USB notification and switch USB mode to MIDI, then tap MIDI again.';
        }
      };
      bind();
      access.onstatechange = bind;
    } catch (_) {
      if (!silent) {
        if (bar) bar.classList.remove('hidden');
        btn.textContent = 'MIDI: Local';
        status.textContent = 'Open index.html directly in Chrome (Android/Desktop) over HTTPS/localhost for live USB MIDI.';
      }
    }
  }

  function replayCurrentTargetHandsFree() {
    if (state.tab === 'handel' && state.handelSub === 'tricks') {
      const st = HANDEL_SECRETS[state.handelTrickIdx]?.steps[state.handelStepIdx];
      if (st) sound.playChord(st.suggestedNotes);
    } else if (
      state.tab === 'coach'
      && state.courseSubTab === 'lessons'
      && state.courseLessonView === 'studio'
      && !isRepertoirePanelVisible()
    ) {
      const lesson = COURSE_UNITS[state.currentDay - 1];
      if (!lesson) return;
      if (state.courseLessonPhase === 'learn') {
        const seq = (lesson.audiateSeq && lesson.audiateSeq.length)
          ? lesson.audiateSeq
          : lesson.steps.map(s => s.suggestedNotes);
        if (seq?.length) playCoachDemoAndRestoreHints(seq, 820);
      } else if (state.courseLessonPhase === 'apply') {
        const curTarget = lesson.transferChallenge?.targets?.[state.transferStepIdx];
        if (curTarget?.suggestedNotes?.length) sound.playChord(curTarget.suggestedNotes);
      } else {
        const st = lesson.steps?.[state.lessonStepIdx];
        if (st?.suggestedNotes?.length) sound.playChord(st.suggestedNotes);
      }
    } else if (state.tab === 'sheet' && state.activeSong) {
      const bar = state.activeSong.bars[state.songBarIdx];
      if (bar) sound.playChord(bar.voicing.notes);
    }
  }

  let midiUiRaf = null;
  let midiPendingRecord = false;
  function scheduleMidiUiUpdate(recordHistory) {
    if (recordHistory) midiPendingRecord = true;
    if (midiUiRaf !== null) return;
    midiUiRaf = requestAnimationFrame(() => {
      const rec = midiPendingRecord;
      midiUiRaf = null;
      midiPendingRecord = false;
      onNotesChanged(rec);
    });
  }

  function updatePedalBadge(ccValue, isDown) {
    const badge = $('pedalBadge');
    if (!badge) return;
    if (!isDown) {
      badge.classList.add('hidden');
      return;
    }
    badge.classList.remove('hidden');
    badge.textContent = ccValue < 96 ? 'Half-Pedal ◐' : 'Pedal ●';
  }

  function handleMIDI(ev) {
    const [statusByte, d1, d2] = ev.data;
    const cmd = statusByte & 0xf0;
    const pianoHandlesLocalSound = !!(sound.midiOut && sound.useMidiOut);
    const perfNow = performance.now();
    const midiTs = (Number.isFinite(ev.timeStamp) && Math.abs(ev.timeStamp - perfNow) < 5000)
      ? ev.timeStamp
      : perfNow;

    if (cmd === 0x90 && d2 > 0) {
      if ($('handsFreeChk')?.checked && d1 < 48 && !state.pieceActive && !state.repDemoPlaying) {
        replayCurrentTargetHandsFree();
        return;
      }
      // Expressive piano velocity curve (avoids harsh jump at soft playing)
      const vel = 0.08 + 0.92 * Math.pow(d2 / 127, 1.35);
      recorder.recordNoteOn(d1, d2, midiTs);
      waterfall.noteOn(d1, d2);
      state.sustainedNotes.delete(d1);
      state.activeNotes.add(d1);
      state.activeVelocities.set(d1, d2);
      state.lastNoteSource = 'midi';
      if (!pianoHandlesLocalSound) sound.noteOn(d1, vel);
      if (state.pieceActive && state.tab === 'coach') {
        handlePieceUserNoteOn(d1, d2);
      }
      scheduleMidiUiUpdate(true);
    } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
      recorder.recordNoteOff(d1, midiTs);
      waterfall.noteOff(d1);
      if (!pianoHandlesLocalSound) sound.noteOff(d1);
      if (state.sustainPedal) {
        state.sustainedNotes.add(d1);
      } else {
        state.activeNotes.delete(d1);
        state.activeVelocities.delete(d1);
        scheduleMidiUiUpdate(false);
      }
    } else if (cmd === 0xb0 && d1 === 64) {
      const prevDown = state.sustainPedal;
      const isDown = pianoHandlesLocalSound
        ? (prevDown ? d2 >= 26 : d2 >= 38)
        : sound.setSustainCC(d2);
      state.sustainPedal = isDown;
      if (prevDown && !isDown) state.lastPedalLiftMs = Date.now();
      if (!prevDown && isDown) state.lastPedalDownMs = Date.now();
      recorder.recordSustain(d2, midiTs);
      waterfall.setSustain(d2 / 127);
      if (state.pieceActive && state.repSession && state.repMode === 'flow') {
        state.repSession.recordFlowPedal(d2);
      }
      updatePedalBadge(d2, isDown);
      if (prevDown && !isDown && state.sustainedNotes.size) {
        state.sustainedNotes.forEach(n => {
          state.activeNotes.delete(n);
          state.activeVelocities.delete(n);
        });
        state.sustainedNotes.clear();
        scheduleMidiUiUpdate(false);
      } else if (prevDown && !isDown && state.tab === 'coach') {
        scheduleMidiUiUpdate(false);
      }
    }
  }

  // ==========================================================================
  // PIANO KEYBOARD RENDERING & INTERACTION
  // ==========================================================================
  function getBaseMidi() {
    return 48 + state.octaveShift;
  }

  function buildPiano() {
    const el = $('pianoKeys');
    el.innerHTML = '';
    const layout = buildKeyboardLayout(state.keyRange, state.octaveShift);
    const isCompact = layout.key === 'compact';
    const is88 = layout.key === '88';
    waterfall.setKeyboardLayout(layout);

    el.classList.toggle('is-full-range', !isCompact);
    const rangeBtn = $('keyRangeBtn');
    if (rangeBtn) {
      rangeBtn.textContent = `Keys: ${layout.label}`;
      rangeBtn.classList.toggle('border-[var(--primary)]', !isCompact);
      rangeBtn.classList.toggle('text-[var(--primary)]', !isCompact);
      rangeBtn.classList.toggle('border-[var(--card-border)]', isCompact);
      rangeBtn.classList.toggle('text-[var(--foreground)]', isCompact);
    }
    const octGroup = $('octGroup');
    if (octGroup) octGroup.classList.toggle('hidden', !layout.shiftable);

    const base = layout.baseMidi;
    const whiteW = 100 / layout.whiteOffsets.length;

    layout.whiteOffsets.forEach((off, idx) => {
      const midi = base + off;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.midi = midi;
      btn.className = `piano-white absolute top-0 bottom-0 flex flex-col justify-end items-center ${is88 ? 'pb-1 rounded-b-sm' : 'pb-2 rounded-b-md'} cursor-pointer focus:outline-none`;
      btn.style.left = `${idx * whiteW}%`;
      btn.style.width = `${whiteW}%`;
      const isC = midi % 12 === 0;
      const isMidC = midi === 60;
      if (isCompact) {
        const kb = OFF_TO_KB[off] || '';
        const kbHtml = state.showQwerty ? `<span class="text-xs font-mono opacity-55 leading-none mb-0.5">${kb}</span>` : '';
        btn.innerHTML = `
          ${kbHtml}
          <span class="text-xs ${isC ? 'font-extrabold' : 'font-semibold opacity-80'} leading-none">${isC ? midiName(midi) : pcName(midi % 12)}</span>
        `;
      } else if (isC) {
        btn.innerHTML = `<span class="${is88 ? 'text-[9px]' : 'text-[10px]'} ${isMidC ? 'font-black text-[var(--primary)]' : 'font-bold opacity-80'} leading-none">${midiName(midi)}</span>`;
      }
      bindKeyButton(btn, midi);
      el.appendChild(btn);
    });

    layout.blackDefs.forEach(({ off, afterWhite }) => {
      const midi = base + off;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.midi = midi;
      const bkW = whiteW * 0.64;
      btn.className = `piano-black absolute top-0 h-[60%] z-10 flex flex-col justify-end items-center ${is88 ? 'pb-0.5 rounded-b-sm' : 'pb-1.5 rounded-b-md'} cursor-pointer focus:outline-none`;
      btn.style.left = `${(afterWhite + 1) * whiteW - bkW / 2}%`;
      btn.style.width = `${bkW}%`;
      const kb = isCompact ? (OFF_TO_KB[off] || '') : '';
      btn.innerHTML = isCompact && state.showQwerty
        ? `<span class="text-xs font-mono opacity-80 leading-none">${kb}</span>`
        : '';
      bindKeyButton(btn, midi);
      el.appendChild(btn);
    });

    updatePianoVisuals();
  }

  function bindKeyButton(el, midi) {
    el.addEventListener('click', () => {
      if (!state.latch) return;
      state.lastNoteSource = 'touch';
      if (state.pieceActive && state.tab === 'coach') {
        state.activeNotes.clear();
        state.activeNotes.add(midi);
        state.activeVelocities.set(midi, 88);
        recorder.recordNoteOn(midi, 0.86);
        waterfall.pulseNote(midi, 380, 0.86);
        sound.playNote(midi, 0.86);
        handlePieceUserNoteOn(midi, 88);
        onNotesChanged(false);
        return;
      }
      if (state.activeNotes.has(midi)) {
        state.activeNotes.delete(midi);
        state.activeVelocities.delete(midi);
        recorder.recordNoteOff(midi);
        waterfall.noteOff(midi);
      } else {
        state.activeNotes.add(midi);
        state.activeVelocities.set(midi, 88);
        recorder.recordNoteOn(midi, 0.86);
        waterfall.pulseNote(midi, 480, 0.86);
        sound.playNote(midi, 0.86);
      }
      onNotesChanged(true);
    });
    el.addEventListener('pointerdown', () => {
      if (state.latch) return;
      state.lastNoteSource = 'touch';
      state.activeNotes.add(midi);
      state.activeVelocities.set(midi, 88);
      recorder.recordNoteOn(midi, 0.86);
      waterfall.noteOn(midi, 0.86);
      if (sound.midiOut && sound.useMidiOut) sound.sendMidiNoteOn(midi, 0.86);
      else sound.noteOn(midi, 0.86);
      if (state.pieceActive && state.tab === 'coach') {
        handlePieceUserNoteOn(midi, 88);
      }
      onNotesChanged(true);
    });
    const releaseKey = () => {
      if (!state.latch && state.activeNotes.has(midi)) {
        recorder.recordNoteOff(midi);
        waterfall.noteOff(midi);
        if (sound.midiOut && sound.useMidiOut) sound.sendMidiNoteOff(midi);
        else sound.noteOff(midi);
        if (!state.sustainPedal) {
          state.activeNotes.delete(midi);
          state.activeVelocities.delete(midi);
          onNotesChanged(false);
        }
      }
    };
    el.addEventListener('pointerup', releaseKey);
    el.addEventListener('pointercancel', releaseKey);
    el.addEventListener('pointerleave', releaseKey);
  }

  function updatePianoVisuals() {
    document.querySelectorAll('#pianoKeys button').forEach(btn => {
      const m = parseInt(btn.dataset.midi, 10);
      btn.classList.toggle('is-active', state.activeNotes.has(m));
      btn.classList.toggle('is-hint-common', !state.activeNotes.has(m) && state.hintCommon.has(m));
      btn.classList.toggle('is-hint-move', !state.activeNotes.has(m) && !state.hintCommon.has(m) && state.hintMove.has(m));
    });
  }

  function setHints(commonArr = [], moveArr = []) {
    state.hintCommon = new Set(commonArr);
    state.hintMove = new Set(moveArr);
    waterfall.setHints(state.hintCommon, state.hintMove);
    updatePianoVisuals();
  }

  // Matches pitch classes cleanly regardless of inversion or enharmonic spelling (e.g. Am7 / C6)
  function notesMatchTarget(activeNotes, targetChordSym, targetExactNotes) {
    const activeArr = [...activeNotes];
    if (!activeArr.length) return false;
    const activePcs = new Set(activeArr.map(n => n % 12));

    if (targetExactNotes && targetExactNotes.length) {
      const reqPcs = new Set(targetExactNotes.map(n => n % 12));
      return reqPcs.size === activePcs.size && [...reqPcs].every(p => activePcs.has(p));
    }
    if (targetChordSym) {
      const parsed = parseChordSymbol(targetChordSym);
      if (!parsed) return false;
      const reqPcs = new Set(parsed.pcs);
      return [...reqPcs].every(p => activePcs.has(p)) && activePcs.size <= reqPcs.size + 1;
    }
    return false;
  }

  // ==========================================================================
  // CORE NOTE-CHANGE DISPATCHER
  // ==========================================================================
  function pushHistory(chord, notes) {
    if (!chord || chord.isSingle || chord.unknown) return;
    const last = state.history[state.history.length - 1];
    if (last && last.baseSymbol === chord.baseSymbol) {
      last.notes = [...notes];
      return;
    }
    state.history.push({ ...chord, notes: [...notes] });
    if (state.history.length > 6) state.history.shift();
  }

  function onNotesChanged(recordHistory) {
    const notes = [...state.activeNotes].sort((a, b) => a - b);
    const provisionalKey = estimateKey(state.history, state.keySelect);
    const provFlat = useFlats(provisionalKey.root, provisionalKey.mode);
    let chord = detectChord(notes, provFlat);

    if (recordHistory && chord && !chord.isSingle && !chord.unknown) {
      pushHistory(chord, notes);
    }

    const activeKey = state.tab === 'coach'
      ? CURRICULUM[state.currentDay - 1].key
      : (state.tab === 'sheet' && state.activeSong ? state.activeSong.key : estimateKey(state.history.length ? state.history : (chord ? [chord] : []), state.keySelect));
    const flat = useFlats(activeKey.root, activeKey.mode);
    chord = detectChord(notes, flat);

    // Update live readout on the piano bar
    const chordEl = $('liveChordName');
    const jobEl = $('liveJobBadge');
    const notesEl = $('liveNotesText');

    if (!chord) {
      chordEl.textContent = 'Ready';
      jobEl.classList.add('hidden');
      notesEl.textContent = 'Tap keys or play your MIDI keyboard';
    } else {
      chordEl.textContent = chord.symbol;
      const job = getChordJob(chord, activeKey);
      const roman = getRomanNumeral(chord, activeKey);
      jobEl.textContent = state.plainOnly || !roman ? job.badge : `${roman} · ${job.job}`;
      jobEl.classList.remove('hidden');
      notesEl.textContent = `${notes.map(n => midiName(n, flat)).join(' · ')} (${chord.formula})`;
    }

    renderTrail();
    updatePianoVisuals();

    // Check active interactive exercises
    if (state.activeNotes.size === 0) {
      state.transferWaitingRelease = false;
      state.transferLastMatchedTarget = null;
      state.transferLastMatchedNotes = null;
    }
    if (state.tab === 'handel') checkHandelStepMatch();
    if (state.tab === 'coach' && state.courseSubTab === 'lessons' && state.courseLessonView === 'studio' && !isRepertoirePanelVisible()) {
      checkLessonStepMatch();
    }
    if (state.tab === 'sheet') checkSongPracticeMatch();
    if (state.tab === 'jam') {
      renderJamSuggestions(chord, activeKey);
      if (state.jamSubTab === 'studio' && state.jamEditingBarIdx >= 0 && chord && !chord.isSingle && !chord.unknown) {
        punchInJamBarChord(chord, activeKey);
      }
      if (state.jamSubTab === 'wheel' && chord && !chord.isSingle && !chord.unknown) {
        const matchedSlice = findChordOnWheel(chord);
        if (matchedSlice) {
          state.jamWheelActiveSlice = matchedSlice;
          const last = state.jamWheelPath[state.jamWheelPath.length - 1];
          if (!last || last.ring !== matchedSlice.ring || last.idx !== matchedSlice.idx) {
            state.jamWheelPath = [...state.jamWheelPath.slice(-3), matchedSlice];
          }
          renderJamWheel();
        }
      }
    }
  }

  function renderTrail() {
    const wrap = $('trailChips');
    const btn = $('playTrailBtn');
    wrap.innerHTML = '';
    if (!state.history.length) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    state.history.forEach((ch, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'text-[var(--muted-foreground)]';
        sep.textContent = '→';
        wrap.appendChild(sep);
      }
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `px-2 py-0.5 rounded font-mono text-xs border transition-colors ${
        idx === state.history.length - 1
          ? 'bg-[var(--background)] text-[var(--primary)] border-[var(--primary)] font-semibold'
          : 'bg-[var(--card)] text-[var(--foreground)] border-[var(--card-border)]'
      }`;
      chip.textContent = ch.baseSymbol || ch.symbol;
      chip.addEventListener('click', () => {
        state.activeNotes = new Set(ch.notes);
        sound.playChord(ch.notes);
        onNotesChanged(false);
      });
      wrap.appendChild(chip);
    });
  }

  // ==========================================================================
  // TAB 1: 4-LEVEL ADAPTIVE PIANO COURSE (24 UNITS)
  // ==========================================================================
  let lessonAdvanceLock = false;
  let lessonAdvanceTimer = null;

  function clearLessonAdvanceTimer() {
    if (lessonAdvanceTimer) {
      clearTimeout(lessonAdvanceTimer);
      lessonAdvanceTimer = null;
    }
    lessonAdvanceLock = false;
  }

  function getCueModePlainLabel(mode) {
    if (mode === 'ghost') return 'Faint';
    if (mode === 'memory') return 'Off';
    return 'Full';
  }

  function formatHandFingerLabel(hand, fingering) {
    const f = String(fingering || '').trim();
    if (hand === 'both') return f ? `Both Hands · ${f}` : 'Both Hands';
    if (hand === 'lh') {
      if (!f) return 'LH Only';
      return /^LH\b/i.test(f) ? `LH Only · ${f.replace(/^LH\s*/i, '')}` : `LH Only · ${f}`;
    }
    if (!f) return 'RH';
    return /^RH\b/i.test(f) ? `RH · ${f.replace(/^RH\s*/i, '')}` : `RH · ${f}`;
  }

  function setCourseSubTab(subTab) {
    const valid = ['lessons', 'drills', 'repertoire', 'progress'].includes(subTab) ? subTab : 'lessons';
    if (state.placementRecording && valid !== 'progress') {
      cancelPlacementCheck();
    }
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback(true);
    stopMidiPlayback();
    state.courseSubTab = valid;
    state.studioMode = 'none';
    state.repImportedPiece = null;
    state.repActiveDrillId = null;
    state.repActivePieceId = null;
    state.repSectionIdx = -1;
    state.repLiveStatus = '';
    state.repError = '';
    state.transferLastMatchedTarget = null;
    state.transferLastMatchedNotes = null;
    if (valid !== 'lessons') {
      state.courseLessonView = 'map';
    }
    state.activeNotes.clear();
    state.activeVelocities.clear();
    setHints([], []);
    renderCoachTab();
    updatePianoVisuals();
    window.scrollTo(0, 0);
  }

  function openLessonStudio(dayNum, opts = {}) {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback(true);
    stopMidiPlayback();
    const clampedDay = Math.max(1, Math.min(COURSE_UNITS.length, Number(dayNum) || 1));
    const unit = COURSE_UNITS[clampedDay - 1] || COURSE_UNITS[0];
    state.courseSubTab = 'lessons';
    state.courseLessonView = 'studio';
    state.studioMode = 'none';
    state.repImportedPiece = null;
    state.repActiveDrillId = null;
    state.repActivePieceId = null;
    state.repSectionIdx = -1;
    state.repLiveStatus = '';
    state.repError = '';
    state.currentDay = clampedDay;
    state.courseMapLevel = unit.level || 1;
    state.courseLessonPhase = ['learn', 'play', 'apply'].includes(opts.phase) ? opts.phase : 'learn';
    state.lessonStepIdx = Math.max(0, Math.min((unit.steps?.length || 1) - 1, opts.stepIdx || 0));
    state.transferStepIdx = 0;
    state.transferShowKeys = !!unit.transferChallenge?.defaultShowKeys;
    state.transferLastMatchMs = 0;
    state.transferWaitingRelease = false;
    state.transferLastMatchedTarget = null;
    state.transferLastMatchedNotes = null;
    state.transferStatusMsg = '';
    state.lessonBanner = opts.banner || '';
    if (!opts.keepSessionBlock) state.activeSessionBlockId = null;
    if (!opts.keepReturnToSource) state.returnToSource = null;
    resetLessonStepTiming();
    state.activeNotes.clear();
    state.activeVelocities.clear();
    persist();
    renderCoachTab();
    updatePianoVisuals();
    window.scrollTo(0, 0);
  }

  function exitLessonStudio() {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback(true);
    stopMidiPlayback();
    state.courseLessonView = 'map';
    state.studioMode = 'none';
    state.returnToSource = null;
    const unit = COURSE_UNITS[state.currentDay - 1] || COURSE_UNITS[0];
    state.courseMapLevel = unit.level || 1;
    state.lessonBanner = '';
    state.transferLastMatchedTarget = null;
    state.transferLastMatchedNotes = null;
    state.activeNotes.clear();
    state.activeVelocities.clear();
    setHints([], []);
    renderCoachTab();
    updatePianoVisuals();
    window.scrollTo(0, 0);
  }

  function openDrillInStudio(drillOrId, opts = {}) {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback(true);
    stopArrangedSong();
    stopMidiPlayback();
    state.courseSubTab = 'drills';
    state.courseLessonView = 'map';
    state.studioMode = 'drill';
    state.repActivePieceId = null;
    state.repSectionIdx = -1;
    state.repMode = 'wait';
    state.repError = '';
    if (typeof drillOrId === 'string') {
      state.repImportedPiece = null;
      state.repActiveDrillId = drillOrId;
    } else if (drillOrId && typeof drillOrId === 'object') {
      state.repImportedPiece = drillOrId;
      state.repActiveDrillId = null;
    }
    state.repLiveStatus = opts.status || '';
    state.activeNotes.clear();
    state.activeVelocities.clear();
    renderCoachTab();
    updatePianoVisuals();
    window.scrollTo(0, 0);
  }

  function openPieceInStudio(pieceOrId, opts = {}) {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback(true);
    stopArrangedSong();
    stopMidiPlayback();
    state.courseSubTab = 'repertoire';
    state.courseLessonView = 'map';
    state.studioMode = 'piece';
    state.repActiveDrillId = null;
    state.repSectionIdx = -1;
    state.repMode = 'wait';
    state.repError = '';
    if (typeof pieceOrId === 'string') {
      state.repImportedPiece = null;
      state.repActivePieceId = pieceOrId;
    } else if (pieceOrId && typeof pieceOrId === 'object') {
      state.repImportedPiece = pieceOrId;
      state.repActivePieceId = null;
    }
    state.repLiveStatus = opts.status || '';
    state.activeNotes.clear();
    state.activeVelocities.clear();
    renderCoachTab();
    updatePianoVisuals();
    window.scrollTo(0, 0);
  }

  function exitRepertoireStudio() {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback(true);
    stopMidiPlayback();
    const backTab = state.studioMode === 'drill' ? 'drills' : 'repertoire';
    state.studioMode = 'none';
    state.courseSubTab = backTab;
    state.repImportedPiece = null;
    state.repActiveDrillId = null;
    state.repActivePieceId = null;
    state.repSectionIdx = -1;
    state.repLiveStatus = '';
    state.repError = '';
    state.activeNotes.clear();
    state.activeVelocities.clear();
    setHints([], []);
    renderCoachTab();
    updatePianoVisuals();
    window.scrollTo(0, 0);
  }

  function renderSkillProfileDrawer() {
    const profile = getActiveSkillProfile(state.activeProfile);
    const badge = $('skillProfileActiveBadge');
    const takesEl = $('skillProfileTakesCount');
    const gutEl = $('skillProfileGutBadge');
    const grid = $('skillPillarsGrid');
    const transWrap = $('skillTransitionsWrap');
    const transChips = $('skillTransitionsChips');

    if (badge) badge.textContent = profile.profileId === 'kid' ? 'Kid Profile' : 'Adult Profile';
    if (takesEl) takesEl.textContent = `${profile.takesAnalyzed} take${profile.takesAnalyzed === 1 ? '' : 's'} analyzed`;
    if (gutEl) {
      if (profile.gutChecks && profile.gutChecks.total > 0) {
        const pct = Math.round((profile.gutChecks.matched / profile.gutChecks.total) * 100);
        gutEl.textContent = `Ear Calibration: ${pct}% (${profile.gutChecks.matched}/${profile.gutChecks.total})`;
      } else {
        gutEl.textContent = 'Ear Calibration: —';
      }
    }

    if (grid) {
      grid.innerHTML = '';
      SKILL_PILLARS.forEach(key => {
        const meta = SKILL_PILLAR_META[key];
        const pObj = profile.pillars[key] || { score: null, samples: 0 };
        const hasVal = typeof pObj.score === 'number';
        const val = hasVal ? pObj.score : 0;
        const barColor = !hasVal
          ? 'bg-[var(--border)]'
          : (val >= 85 ? 'bg-[var(--success)]' : (val >= 72 ? 'bg-[var(--primary)]' : 'bg-[var(--warning)]'));
        const card = document.createElement('div');
        card.className = 'p-2.5 rounded-xl bg-[var(--background)] border border-[var(--card-border)] space-y-1.5';
        card.dataset.pillar = key;
        card.innerHTML = `
          <div class="flex items-center justify-between gap-1 font-mono">
            <span class="font-semibold text-[var(--foreground)]">${meta.label}</span>
            <span class="font-bold ${hasVal ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}">${hasVal ? `${val}%` : '—'}</span>
          </div>
          <div class="w-full h-1.5 rounded-full bg-[var(--card)] overflow-hidden">
            <div class="h-full ${barColor} transition-all duration-300" style="width: ${val}%"></div>
          </div>
        `;
        grid.appendChild(card);
      });
    }

    if (transWrap && transChips) {
      const slowest = Object.entries(profile.transitions || {})
        .sort((a, b) => (b[1].avgDelayMs || 0) - (a[1].avgDelayMs || 0))
        .slice(0, 4);
      transChips.innerHTML = '';
      if (slowest.length) {
        transWrap.classList.remove('hidden');
        slowest.forEach(([pair, stats]) => {
          const chip = document.createElement('span');
          chip.className = 'px-2.5 py-1 rounded-lg bg-[var(--background)] border border-[var(--warning)] text-[var(--foreground)] font-mono';
          chip.textContent = `${pair.replace('->', ' → ')} · ${stats.avgDelayMs}ms`;
          transChips.appendChild(chip);
        });
      } else {
        transWrap.classList.add('hidden');
      }
    }
  }

  function renderMasteryBreakdown() {
    const grid = $('masteryLevelsGrid');
    if (!grid) return;
    const profile = getActiveSkillProfile(state.activeProfile);
    const doneDays = getProfileDoneDays(state.activeProfile);
    grid.innerHTML = '';

    COURSE_LEVELS.forEach(lvlObj => {
      const levelUnits = COURSE_UNITS.filter(u => u.level === lvlObj.level);
      const doneInLevel = levelUnits.filter(u => doneDays.has(u.day) || profile.unitMastery[u.id]?.status === 'done').length;
      const pct = Math.round((doneInLevel / Math.max(1, levelUnits.length)) * 100);
      const card = document.createElement('div');
      card.className = 'p-3.5 rounded-xl bg-[var(--background)] border border-[var(--card-border)] space-y-2 min-w-0';
      card.dataset.masteryLevel = String(lvlObj.level);
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="font-bold text-xs sm:text-sm text-[var(--foreground)] truncate">${escapeHtml(lvlObj.name)}</div>
          <span class="text-xs font-mono font-bold text-[var(--primary)] shrink-0">${doneInLevel} / ${levelUnits.length} Lessons</span>
        </div>
        <div class="w-full h-1.5 rounded-full bg-[var(--card)] overflow-hidden">
          <div class="h-full bg-[var(--success)] transition-all duration-300" style="width: ${pct}%"></div>
        </div>
        <div class="flex items-center justify-between gap-2 pt-0.5">
          <span class="text-[11px] text-[var(--muted-foreground)] truncate">${escapeHtml(lvlObj.badge)}</span>
          <button type="button" data-view-level="${lvlObj.level}" class="min-h-[44px] px-3 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-xs font-bold text-[var(--primary)] cursor-pointer active:scale-[0.98] transition-transform shrink-0">View Level →</button>
        </div>
      `;
      card.querySelector('button')?.addEventListener('click', () => {
        state.courseMapLevel = lvlObj.level;
        setCourseSubTab('lessons');
      });
      grid.appendChild(card);
    });
  }

  function renderTodaySessionCard() {
    const profile = getActiveSkillProfile(state.activeProfile);
    const session = buildOfflineTodaySession(profile, COURSE_UNITS, state.activeSong);
    const sub = $('todaySessionSubtitle');
    const grid = $('sessionBlocksGrid');

    if (sub) sub.textContent = session.subtitle;
    if (!grid) return;

    grid.innerHTML = '';
    session.blocks.forEach(block => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.sessionBlock = block.id;
      const isActive = state.activeSessionBlockId === block.id;
      btn.dataset.active = isActive ? 'true' : 'false';
      const borderCls = isActive
        ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]'
        : 'border-[var(--card-border)]';
      btn.className = `min-h-[44px] text-left p-3 rounded-xl border ${borderCls} bg-[var(--background)] space-y-1.5 cursor-pointer active:scale-[0.98] transition-transform flex flex-col justify-between min-w-0`;
      const partNames = {
        warmup: 'Warmup',
        core: 'Core Lesson',
        apply: 'Play in Music',
        retrieval: 'Memory Check',
      };
      const stepLabel = partNames[block.id] || block.duration;
      const displayTitle = String(block.title || '').replace(/^Cold Retrieval:/, 'Memory Check:');
      const displayDetail = String(block.detail || '').replace(/Memory \(no visual hints\)/g, 'Off (no key hints)');
      const actionTxt = block.actionLabel || 'Start →';
      btn.innerHTML = `
        <div class="space-y-1">
          <div class="flex items-center justify-between gap-1 font-mono text-[11px] text-[var(--muted-foreground)]">
            <span class="font-bold ${isActive ? 'text-[var(--primary)]' : 'text-[var(--foreground)]'}">${block.stepNum}. ${escapeHtml(stepLabel)}</span>
            ${isActive ? '<span class="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--primary)] text-[var(--primary)] font-bold">● Active</span>' : `<span>${escapeHtml(block.duration)}</span>`}
          </div>
          <div class="text-xs sm:text-sm font-bold text-[var(--foreground)] leading-snug break-words">${escapeHtml(displayTitle)}</div>
          <div class="text-xs text-[var(--muted-foreground)] leading-snug break-words">${escapeHtml(displayDetail)}</div>
        </div>
        <div class="pt-1 text-xs font-bold text-[var(--primary)]">${escapeHtml(actionTxt)} →</div>
      `;
      btn.addEventListener('click', () => {
        clearLessonDemoTimer(true);
        stopPiecePlayback(true);
        state.activeSessionBlockId = block.id;

        if (block.id === 'warmup' && block.drillId && getPracticeDrill(block.drillId)) {
          state.cueFadingMode = block.cueMode || 'full';
          persist();
          openDrillInStudio(block.drillId, {
            status: `▶ Warmup (${block.reps || 3} calm reps): ${block.detail}`,
          });
          return;
        }

        if (block.id === 'core') {
          state.cueFadingMode = block.cueMode || 'full';
          openLessonStudio(block.unitDay || 1, {
            phase: 'learn',
            keepSessionBlock: true,
          });
          return;
        }

        if (block.id === 'apply') {
          state.cueFadingMode = block.cueMode || 'ghost';
          persist();
          if (block.repertoireId && getRepertoirePiece(block.repertoireId)) {
            openPieceInStudio(block.repertoireId, {
              status: '▶ Musical Apply: play this piece with faint key guides.',
            });
            return;
          }
          if (block.songTitle) {
            const libSong = SONG_LIBRARY.find(s => s.title === block.songTitle);
            if (libSong) {
              const parsed = parseChordSheet(libSong.sheet, libSong.title);
              openGeneratedSongLesson(buildLessonFromSong({ ...parsed, bpm: libSong.bpm, source: 'library' }), { rawSheet: libSong.sheet });
              return;
            }
          }
        }

        if (block.id === 'retrieval' && block.drillId && getPracticeDrill(block.drillId)) {
          state.cueFadingMode = 'memory';
          persist();
          openDrillInStudio(block.drillId, {
            status: '🧠 Memory Check — Key Guides set to Off! Play cleanly from ear.',
          });
          return;
        }

        // Fallback when no drillId is linked
        state.cueFadingMode = block.id === 'retrieval' ? 'memory' : (block.cueMode || 'full');
        openLessonStudio(block.unitDay || 1, {
          phase: 'play',
          stepIdx: 0,
          keepSessionBlock: true,
          banner: block.id === 'retrieval'
            ? '🧠 Memory Check active — Key Guides set to Off! Play cleanly from ear.'
            : `▶ ${block.title}`,
        });
      });
      grid.appendChild(btn);
    });

    renderAiSessionPlanBox();
    renderSavedDrills();
  }

  function renderAiSessionPlanBox() {
    const box = $('aiSessionPlanBox');
    const textEl = $('aiSessionPlanText');
    if (!box || !textEl) return;
    const planText = state.aiSessionPlanByProfile[state.activeProfile] || '';
    if (!state.aiSessionPlanOpen || !planText) {
      box.classList.add('hidden');
      textEl.textContent = '';
      return;
    }
    box.classList.remove('hidden');
    setInteractiveMusicText(textEl, planText);
  }

  function renderSavedDrills() {
    const row = $('savedDrillsRow');
    const chips = $('savedDrillsChips');
    if (!row || !chips) return;
    const pid = state.activeProfile;
    const list = (state.savedDrills || []).filter(d => d && typeof d === 'object' && d.id && Array.isArray(d.notes) && d.notes.length > 0 && (d.profileId || 'adult') === pid);
    chips.innerHTML = '';
    if (!list.length) {
      row.classList.add('hidden');
      return;
    }
    row.classList.remove('hidden');
    list.forEach(drill => {
      const wrap = document.createElement('div');
      wrap.className = 'inline-flex items-center rounded-xl border border-[var(--card-border)] bg-[var(--background)] overflow-hidden max-w-full';
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.dataset.savedDrillId = drill.id;
      loadBtn.className = 'min-h-[44px] px-3 py-2 text-xs font-semibold text-[var(--foreground)] cursor-pointer truncate max-w-[220px]';
      loadBtn.textContent = `🎹 ${drill.title}`;
      loadBtn.addEventListener('click', () => {
        openDrillInStudio(
          { ...drill, isAiDrill: true, profileId: drill.profileId || pid },
          { status: `Loaded saved 4-bar drill: ${drill.goal || drill.title} — Tap ▶ Hear Demo or ▶ Practice!` }
        );
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.setAttribute('aria-label', `Delete ${drill.title}`);
      delBtn.className = 'min-h-[44px] px-3 py-2 text-xs text-[var(--muted-foreground)] border-l border-[var(--card-border)] cursor-pointer';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        state.savedDrills = (state.savedDrills || []).filter(
          d => d && typeof d === 'object' && !(d.id === drill.id && (d.profileId || 'adult') === pid)
        );
        persist();
        renderSavedDrills();
        if (isRepertoirePanelVisible()) renderRepertoirePanel();
      });

      wrap.appendChild(loadBtn);
      wrap.appendChild(delBtn);
      chips.appendChild(wrap);
    });
  }

  function renderDrillsLibrary() {
    const grid = $('drillsLibraryGrid');
    const countEl = $('drillsLibraryCount');
    const filter = state.drillsFilter || 'all';
    const catMeta = {
      reading: 'Reading',
      scales: 'Scales',
      rhythm: 'Rhythm',
      chords: 'Chords & Touch',
    };

    document.querySelectorAll('.drills-filter-btn').forEach(btn => {
      btn.dataset.active = btn.dataset.drillsFilter === filter ? 'true' : 'false';
    });

    const filtered = filter === 'all'
      ? PRACTICE_DRILLS
      : PRACTICE_DRILLS.filter(d => d.category === filter);

    if (countEl) {
      countEl.textContent = filter === 'all'
        ? `${filtered.length} Drills`
        : `${filtered.length} of ${PRACTICE_DRILLS.length} Drills`;
    }
    if (!grid) return;
    grid.innerHTML = '';

    filtered.forEach(drill => {
      const card = document.createElement('div');
      card.dataset.drillCard = drill.id;
      card.dataset.drillCategory = drill.category || 'chords';
      card.className = 'p-3.5 rounded-xl bg-[var(--background)] border border-[var(--card-border)] flex flex-col justify-between gap-2.5 min-w-0';
      const keyLabel = typeof drill.key === 'string' ? drill.key : (drill.key?.label || 'C Major');
      const meterLabel = drill.timeSig || `${drill.beatsPerMeasure || 4}/4`;
      card.innerHTML = `
        <div class="space-y-1.5 min-w-0">
          <div class="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
            <span class="px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] text-[var(--primary)] font-bold">Level ${drill.level || 1}</span>
            <span class="px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] text-[var(--muted-foreground)] font-semibold">${escapeHtml(catMeta[drill.category] || 'Practice')}</span>
          </div>
          <div class="text-sm font-bold text-[var(--foreground)] leading-snug break-words">${escapeHtml(drill.title)}</div>
          <div class="text-xs font-mono text-[var(--muted-foreground)]">${escapeHtml(keyLabel)} · ${escapeHtml(meterLabel)} · ${drill.bpm || 84} BPM · ${drill.totalBars || 4} bars</div>
        </div>
        <button type="button" data-open-drill="${escapeHtml(drill.id)}" class="min-h-[44px] w-full px-3 py-2 rounded-xl border border-[var(--primary)] bg-[var(--card)] text-[var(--primary)] text-xs sm:text-sm font-bold cursor-pointer active:scale-[0.98] transition-transform">Practice →</button>
      `;
      card.querySelector('button')?.addEventListener('click', () => openDrillInStudio(drill.id));
      grid.appendChild(card);
    });
  }

  function renderPiecesGallery() {
    const grid = $('piecesGalleryGrid');
    if (!grid) return;
    grid.innerHTML = '';

    REPERTOIRE_PIECES.forEach(piece => {
      const keyLabel = typeof piece.key === 'string' ? piece.key : (piece.key?.label || 'C Major');
      const meterLabel = piece.timeSig || `${piece.beatsPerMeasure || 4}/4`;
      const pid = state.activeProfile;
      const totalPasses = Object.entries(state.repPassCounts || {})
        .filter(([k]) => k.startsWith(`${pid}:${piece.id}:`))
        .reduce((acc, [, v]) => acc + (Number(v) || 0), 0);
      const masteryBadge = totalPasses >= 4
        ? '★ Memory Ready'
        : (totalPasses >= 2 ? '✨ Faint Guides' : (totalPasses >= 1 ? `${totalPasses} clean pass` : 'Full Guides'));

      const card = document.createElement('div');
      card.dataset.pieceCard = piece.id;
      card.className = 'p-3.5 sm:p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] flex flex-col justify-between gap-3 min-w-0';
      card.innerHTML = `
        <div class="space-y-1.5 min-w-0">
          <div class="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
            <span class="px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--primary)] text-[var(--primary)] font-bold">Level ${piece.level || 1}</span>
            <span class="px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--card-border)] text-[var(--muted-foreground)] font-semibold">${escapeHtml(masteryBadge)}</span>
          </div>
          <div class="text-sm sm:text-base font-extrabold text-[var(--foreground)] leading-snug break-words">${escapeHtml(piece.title)}</div>
          <div class="text-xs text-[var(--muted-foreground)] font-medium">${escapeHtml(piece.composer || 'Classical')}</div>
          <div class="text-xs font-mono text-[var(--muted-foreground)]">${escapeHtml(keyLabel)} · ${escapeHtml(meterLabel)} · ${piece.totalBars || 16} bars · ${piece.bpm || 96} BPM</div>
        </div>
        <button type="button" data-open-piece="${escapeHtml(piece.id)}" class="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs sm:text-sm font-bold cursor-pointer active:scale-[0.98] transition-transform">▶ Practice Piece →</button>
      `;
      card.querySelector('button')?.addEventListener('click', () => openPieceInStudio(piece.id));
      grid.appendChild(card);
    });
  }

  async function requestAiTodaySessionPlan() {
    if (state.aiSessionLoading) return;
    const pid = state.activeProfile;
    state.aiSessionPlanOpen = true;

    if (!state.aiKey) {
      state.aiSessionPlanByProfile[pid] = 'Add a free Google Gemini Helium key in Tools ▾ → AI Key to unlock personalized 15-minute AI session plans. Your 4-part offline practice above is always ready at $0!';
      renderAiSessionPlanBox();
      return;
    }

    const btn = $('aiSessionPlanBtn');
    const profile = getActiveSkillProfile(pid);
    const unit = COURSE_UNITS[state.currentDay - 1] || COURSE_UNITS[0];
    const songTitle = state.activeSong?.title || 'Let It Be';
    const summary = summarizeProfileForAi(profile);

    state.aiSessionLoading = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Thinking…';
    }
    state.aiSessionPlanByProfile[pid] = 'Crafting your custom 15-minute practice plan with Gemini Helium…';
    renderAiSessionPlanBox();

    try {
      const reply = await callOptionalAiTutor({
        provider: state.aiProvider,
        apiKey: state.aiKey,
        thinkingLevel: 'LOW',
        useSearch: false,
        responseMimeType: null,
        systemInstruction: 'You are a warm, master piano coach grounded in motor-learning science. Write exclusively in External Focus of Attention language (describe desired sound, bell-like top melody, velvet bass, breath, resonance, and phrase shape — never stiff finger anatomy). Give a crisp 15-minute 3-step practice plan (1. Warmup 3 min, 2. Core Skill 6 min, 3. Musical Apply & Memory Check 6 min). Include concrete chord symbols (e.g. F/C → C7, Dm7 → G7) and pitch voicings (e.g. E3–G3–Bb3–C4, C4) so the app turns them into 1-tap playable pills.',
        prompt: `Create Today's Custom 15-Minute Piano Practice Plan for this student:
${summary}
Current Course Lesson: ${unit.id} — ${unit.title} (${unit.tag})
Active Practice Song: ${songTitle}
Keep it under 150 words, warm, musical, and immediately playable at the piano.`,
      });
      state.aiSessionPlanByProfile[pid] = (reply || '').trim() || 'No plan returned — try tapping ✨ AI Custom Plan again.';
    } catch (err) {
      state.aiSessionPlanByProfile[pid] = `Could not generate AI plan: ${err?.message || 'network error'}. Your offline 4-part practice above is ready anytime!`;
    } finally {
      state.aiSessionLoading = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '✨ AI Custom Plan';
      }
      renderAiSessionPlanBox();
    }
  }

  async function requestAiCustomFourBarDrill() {
    if (state.aiDrillLoading) return;
    const pid = state.activeProfile;

    if (!state.aiKey) {
      state.aiSessionPlanOpen = true;
      state.aiSessionPlanByProfile[pid] = 'Add a free Google Gemini Helium key in Tools ▾ → AI Key to compose custom 4-bar playable drills for your exact weak spots.';
      renderAiSessionPlanBox();
      return;
    }

    const btn = $('aiCustomDrillBtn');
    const profile = getActiveSkillProfile(pid);
    const unit = COURSE_UNITS[state.currentDay - 1] || COURSE_UNITS[0];
    const summary = summarizeProfileForAi(profile);

    state.aiDrillLoading = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Composing…';
    }

    try {
      const rawJson = await callOptionalAiTutor({
        provider: state.aiProvider,
        apiKey: state.aiKey,
        thinkingLevel: 'MEDIUM',
        useSearch: false,
        responseMimeType: 'application/json',
        systemInstruction: 'You are a concert-level piano etude composer. Return ONLY valid JSON matching the exact schema requested, with zero markdown or prose outside the JSON object. Compose musical, idiomatic 4-bar two-hand piano micro-etudes in comfortable ranges (LH MIDI 40..59, RH MIDI 60..79) with External Focus musical goal copy.',
        prompt: `Compose a playable 4-bar two-hand piano micro-etude targeting this student's weakest skill or slowest transition:
${summary}
Current Course Lesson: ${unit.id} — ${unit.title}

Return ONLY a JSON object with this exact schema:
{
  "title": "Short musical drill title (max 60 chars)",
  "goal": "1-sentence External Focus sound goal (max 140 chars)",
  "key": "e.g. C Major or F Major",
  "bpm": 80,
  "beatsPerMeasure": 4,
  "notes": [
    { "midi": 48, "beat": 0, "dur": 2, "vel": 62, "hand": "lh" },
    { "midi": 64, "beat": 0, "dur": 1, "vel": 84, "hand": "rh" }
  ],
  "pedal": [
    { "beat": 0, "value": 127 },
    { "beat": 3.8, "value": 0 }
  ],
  "chordLabels": [
    { "beat": 0, "chord": "C" }
  ]
}
Include 16 to 48 musical notes across beats 0..15.5 (4 bars in 4/4), balanced across both "lh" and "rh".`,
      });

      const etude = parseAndValidateAiEtude(rawJson);
      etude.profileId = pid;
      if (state.activeProfile !== pid) return;
      openDrillInStudio(etude, {
        status: `✨ 4-Bar AI Drill ready: ${etude.goal} — Tap ▶ Hear Demo or ▶ Practice!`,
      });
    } catch (err) {
      state.aiSessionPlanByProfile[pid] = `Could not compose 4-bar drill: ${err?.message || 'invalid AI response'}. Try again or practice any drill in the library below.`;
      if (state.activeProfile === pid) {
        state.aiSessionPlanOpen = true;
        renderAiSessionPlanBox();
      }
    } finally {
      state.aiDrillLoading = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🎹 Generate 4-Bar Drill';
      }
    }
  }

  function saveActiveAiDrill() {
    const piece = getActiveRepertoirePiece();
    if (!piece || !piece.isAiDrill) return;
    const pid = state.activeProfile;
    const already = (state.savedDrills || []).some(d => d && typeof d === 'object' && d.id === piece.id && (d.profileId || 'adult') === pid);
    if (!already) {
      const compactDrill = {
        id: piece.id,
        isAiDrill: true,
        source: 'ai-drill',
        profileId: pid,
        title: piece.title,
        composer: piece.composer || 'Gemini Helium Coach',
        goal: piece.goal || piece.audiateCue || '',
        audiateCue: piece.audiateCue || piece.goal || '',
        key: piece.key || 'C Major',
        keyEstimate: piece.keyEstimate || { root: 0, mode: 'maj', label: 'C Major' },
        bpm: piece.bpm || 84,
        beatsPerMeasure: piece.beatsPerMeasure || 4,
        totalBars: piece.totalBars || 4,
        sections: piece.sections || [],
        notes: piece.notes || [],
        pedal: piece.pedal || piece.pedalEvents || [],
        pedalEvents: piece.pedalEvents || piece.pedal || [],
        chordLabels: piece.chordLabels || [],
      };
      state.savedDrills = sanitizeSavedDrills([compactDrill, ...(state.savedDrills || [])]);
      persist();
    }
    renderSavedDrills();
    renderRepertoirePanel();
  }

  function renderPlacementPanel() {
    $('placementStartBtn')?.classList.toggle('hidden', state.placementRecording);
    $('placementStopBtn')?.classList.toggle('hidden', !state.placementRecording);
    $('placementCancelBtn')?.classList.toggle('hidden', !state.placementRecording && !state.placementResult);
    $('placementTimerBadge')?.classList.toggle('hidden', !state.placementRecording);

    const resBox = $('placementResultBox');
    if (resBox && state.placementResult) {
      resBox.classList.remove('hidden');
      $('placementHeadline').textContent = state.placementResult.headline || '';
      $('placementReason').textContent = state.placementResult.reason || '';
      $('placementJumpBtn')?.classList.toggle('hidden', typeof state.placementResult.unitIndex !== 'number');
    } else if (resBox) {
      resBox.classList.add('hidden');
    }
  }

  function startPlacementCheck() {
    stopPiecePlayback();
    stopMidiPlayback();
    stopArrangedSong();
    if (recorder.recording) {
      clearInterval(state.recTickTimer);
      state.recTickTimer = null;
      recorder.stop();
    }
    state.placementRecording = true;
    state.placementStartMs = Date.now();
    state.placementResult = null;
    recorder.start();
    updateRecUI();
    renderPlacementPanel();

    clearInterval(state.placementTimer);
    state.placementTimer = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - state.placementStartMs) / 1000);
      const badge = $('placementTimerBadge');
      if (badge) {
        const clamped = Math.min(60, elapsedSec);
        badge.textContent = `0:${String(clamped).padStart(2, '0')} / 1:00`;
      }
      if (elapsedSec >= 60) {
        finishPlacementCheck();
      }
    }, 250);
  }

  function finishPlacementCheck() {
    stopPiecePlayback();
    clearInterval(state.placementTimer);
    state.placementTimer = null;
    state.placementRecording = false;
    const take = recorder.recording ? recorder.stop() : recorder.lastTake;
    updateRecUI();

    if (!take || take.noteCount < 2) {
      state.placementResult = {
        headline: 'Play a few notes or chords first!',
        reason: 'Start the 60s Skill Check, play any progression or melody for 15–60 seconds, then tap Stop & Place Me.',
        unitIndex: null,
      };
      renderPlacementPanel();
      return;
    }

    const pid = getEffectiveProfileId();
    take._profileId = pid;
    const review = analyzeMidiTake(take, { kidMode: pid === 'kid' });
    review._profileId = pid;
    recordTakeOnceIntoActiveProfile(take, review, { skipUnitMastery: true });
    const profile = getActiveSkillProfile(pid);
    const placement = evaluatePlacementTake(review, profile);

    profile.placedLevel = placement.level;
    profile.placedUnitId = placement.unitId;
    profile.placedReason = placement.reason;
    for (const lvl of placement.clearedLevels || []) {
      COURSE_UNITS.filter(u => u.level === lvl).forEach(u => {
        if (profile.unitMastery[u.id]?.status !== 'done') {
          profile.unitMastery[u.id] = {
            status: 'placed',
            bestScore: null,
            attempts: 0,
            lastSeenMs: Date.now(),
            nextReviewMs: 0,
          };
        }
      });
    }

    state.placementResult = placement;
    state.coachReview = review;
    state.coachOpen = false;
    state.coachDetailsOpen = false;
    state.activeGutFeel = null;
    state.gutFeedback = '';
    persist();
    renderPlacementPanel();
    renderCoachReview();
    renderCoachTab();
  }

  function cancelPlacementCheck() {
    clearInterval(state.placementTimer);
    state.placementTimer = null;
    if (state.placementRecording && recorder.recording) {
      recorder.stop();
    }
    state.placementRecording = false;
    state.placementResult = null;
    updateRecUI();
    renderPlacementPanel();
  }

  function clearLessonDemoTimer(cancelAudio = false) {
    clearLessonAdvanceTimer();
    if (state.lessonDemoTimer) {
      clearTimeout(state.lessonDemoTimer);
      state.lessonDemoTimer = null;
    }
    if (cancelAudio) sound.cancelSequences();
  }

  function restoreCurrentLessonStepHints() {
    if (state.tab !== 'coach') return;
    if (isRepertoirePanelVisible()) {
      if (!state.pieceActive) setHints([], []);
      return;
    }
    if (state.courseSubTab !== 'lessons' || state.courseLessonView !== 'studio') {
      setHints([], []);
      return;
    }
    const lesson = COURSE_UNITS[state.currentDay - 1] || COURSE_UNITS[0];
    if (state.courseLessonPhase === 'learn') {
      setHints([], []);
      applyCueFadingVisuals();
      return;
    }
    if (state.courseLessonPhase === 'apply') {
      const targets = lesson.transferChallenge?.targets || [];
      const curTarget = targets[state.transferStepIdx];
      if (state.transferShowKeys && curTarget?.suggestedNotes?.length) {
        setHints([], curTarget.suggestedNotes);
      } else {
        setHints([], []);
      }
      applyCueFadingVisuals();
      return;
    }
    const step = lesson.steps[state.lessonStepIdx] || lesson.steps[0];
    const prevStep = state.lessonStepIdx > 0 ? lesson.steps[state.lessonStepIdx - 1] : null;
    const prevSet = new Set(prevStep ? prevStep.suggestedNotes : []);
    const common = step.suggestedNotes.filter(n => prevSet.has(n));
    const moved = step.suggestedNotes.filter(n => !prevSet.has(n));
    setHints(common, moved);
    applyCueFadingVisuals();
  }

  function playCoachDemoAndRestoreHints(seq, stepMs = 780) {
    if (!Array.isArray(seq) || !seq.length) return;
    clearLessonDemoTimer(false);
    const leadIn = Math.max(0, sound.sequenceLeadInMs || 0);
    sound.playSequence(seq, stepMs, (notes) => setHints([], notes));
    state.lessonDemoTimer = setTimeout(() => {
      state.lessonDemoTimer = null;
      restoreCurrentLessonStepHints();
    }, leadIn + seq.length * stepMs + 180);
  }

  function jumpToCourseUnit(dayNum, stepIdx = 0, opts = {}) {
    openLessonStudio(dayNum, {
      phase: opts.phase || 'learn',
      stepIdx,
      banner: opts.banner || '',
      keepReturnToSource: !!opts.keepReturnToSource,
    });
  }

  function renderLessonsPane() {
    const totalUnits = COURSE_UNITS.length;
    const profile = getActiveSkillProfile(state.activeProfile);
    const doneDays = getProfileDoneDays(state.activeProfile);
    const doneCount = doneDays.size;

    const mapEl = $('courseLessonsMap');
    const studioEl = $('courseLessonStudio');
    const inStudio = state.courseLessonView === 'studio';
    if (mapEl) mapEl.classList.toggle('hidden', inStudio);
    if (studioEl) studioEl.classList.toggle('hidden', !inStudio);

    // Always update map Hero & progress counters so they stay fresh
    const curUnit = COURSE_UNITS[state.currentDay - 1] || COURSE_UNITS[0];
    const progressEl = $('coachProgressText');
    if (progressEl) progressEl.textContent = `${doneCount}/${totalUnits} Lessons`;
    const barEl = $('coachProgressBar');
    if (barEl) barEl.style.width = `${Math.round((doneCount / totalUnits) * 100)}%`;

    if ($('courseHeroBadge')) $('courseHeroBadge').textContent = `Level ${curUnit.level} · Lesson ${curUnit.unitInLevel}`;
    if ($('courseHeroTitle')) $('courseHeroTitle').textContent = curUnit.title;
    if ($('courseHeroGoal')) $('courseHeroGoal').textContent = curUnit.goal || curUnit.bigIdea || '';
    if ($('courseHeroStartBtn')) {
      $('courseHeroStartBtn').textContent = (doneCount === 0 && curUnit.day === 1)
        ? 'Start Lesson 1 →'
        : `Continue Lesson ${curUnit.day} →`;
    }

    if (!inStudio) {
      // Update Level 1-4 filter pills with per-level done count
      const activeLevel = Math.max(1, Math.min(4, Number(state.courseMapLevel) || curUnit.level || 1));
      state.courseMapLevel = activeLevel;
      const lvlMeta = COURSE_LEVELS.find(l => l.level === activeLevel) || COURSE_LEVELS[0];
      document.querySelectorAll('.course-level-btn').forEach(btn => {
        const lvl = Number(btn.dataset.courseLevel);
        const lvlUnits = COURSE_UNITS.filter(u => u.level === lvl);
        const lvlDone = lvlUnits.filter(u => doneDays.has(u.day) || profile.unitMastery[u.id]?.status === 'done').length;
        const lvlObj = COURSE_LEVELS.find(l => l.level === lvl);
        btn.dataset.active = lvl === activeLevel ? 'true' : 'false';
        btn.innerHTML = `<div class="font-bold">Level ${lvl} · ${lvlDone}/${lvlUnits.length}</div><div class="text-[11px] text-[var(--muted-foreground)] truncate">${escapeHtml(lvlObj?.badge || '')}</div>`;
      });
      if ($('courseLevelMeta')) {
        $('courseLevelMeta').textContent = `${lvlMeta.name} — ${lvlMeta.subtitle}`;
      }

      // Render ONLY the 6 lessons for activeLevel
      const listEl = $('courseUnitsList');
      if (listEl) {
        listEl.innerHTML = '';
        COURSE_UNITS.filter(u => u.level === activeLevel).forEach(lesson => {
          const isCurrent = lesson.day === state.currentDay;
          const isDone = doneDays.has(lesson.day) || profile.unitMastery[lesson.id]?.status === 'done';
          const isPlacedHere = profile.placedUnitId === lesson.id;
          const isClearedByPlacement = !isDone && profile.unitMastery[lesson.id]?.status === 'placed';

          const statusText = isDone
            ? 'Done ✓'
            : (isPlacedHere ? '🎯 Recommended' : (isCurrent ? 'Up Next' : (isClearedByPlacement ? 'Cleared' : 'Start')));
          const statusCls = isDone
            ? 'border-[var(--success)] text-[var(--success)]'
            : (isCurrent || isPlacedHere ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--card-border)] text-[var(--muted-foreground)]');
          const cardBorder = isCurrent
            ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]'
            : (isDone ? 'border-[var(--success)]' : 'border-[var(--border)]');

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.unitId = lesson.id;
          btn.className = `min-h-[44px] text-left p-3.5 rounded-2xl border ${cardBorder} bg-[var(--card)] flex flex-col justify-between gap-2 cursor-pointer active:scale-[0.98] transition-transform min-w-0`;
          btn.innerHTML = `
            <div class="space-y-1.5 min-w-0 w-full">
              <div class="flex items-center justify-between gap-1.5 text-[11px] font-mono">
                <span class="font-bold text-[var(--muted-foreground)]">Lesson ${lesson.day} · ${escapeHtml(lesson.duration)}</span>
                <span class="px-2 py-0.5 rounded-md bg-[var(--background)] border ${statusCls} font-bold shrink-0">${escapeHtml(statusText)}</span>
              </div>
              <div class="text-sm font-extrabold text-[var(--foreground)] leading-snug break-words">${escapeHtml(lesson.title)}</div>
              <p class="text-xs text-[var(--muted-foreground)] leading-relaxed break-words">${escapeHtml(lesson.goal || lesson.bigIdea || '')}</p>
            </div>
          `;
          btn.addEventListener('click', () => openLessonStudio(lesson.day, { phase: 'learn', stepIdx: 0 }));
          listEl.appendChild(btn);
        });
      }
      setHints([], []);
      return;
    }

    // STATE B: Distraction-Free Focused Lesson Studio
    const lesson = curUnit;
    const steps = lesson.steps || [];
    const step = steps[state.lessonStepIdx] || steps[0];
    const phase = state.courseLessonPhase || 'learn';
    const tc = lesson.transferChallenge || null;
    const targets = tc?.targets || [];

    $('lessonDayBadge').textContent = `Level ${lesson.level} · Lesson ${lesson.day}`;
    $('lessonTitle').textContent = lesson.title;

    // Progress indicator across Learn (0) -> Play Steps (1..N) -> Apply It (N+1)
    const totalStages = steps.length + 2;
    const currentStageIndex = phase === 'learn' ? 1 : (phase === 'apply' ? totalStages : (state.lessonStepIdx + 2));
    if ($('lessonStudioProgressBar')) {
      $('lessonStudioProgressBar').style.width = `${Math.round((currentStageIndex / totalStages) * 100)}%`;
    }
    if ($('lessonStepProgressText')) {
      $('lessonStepProgressText').textContent = phase === 'learn'
        ? `Learn · ${steps.length} Play Steps ahead`
        : (phase === 'apply'
          ? `★ Apply It · ${Math.min(state.transferStepIdx, targets.length)}/${targets.length} played`
          : `Step ${state.lessonStepIdx + 1} of ${steps.length}`);
    }

    // Linear phase & step pills ([Learn] -> [1]..[N] -> [★ Apply It])
    const dots = $('lessonStepDots');
    if (dots) {
      dots.innerHTML = '';
      const makePill = (label, isActive, isPast, attrs, onClick) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        Object.entries(attrs).forEach(([k, v]) => { pill.dataset[k] = v; });
        pill.className = `min-h-[44px] px-3 py-2 rounded-xl text-xs font-mono font-bold border cursor-pointer active:scale-[0.98] transition-transform ${
          isActive
            ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
            : isPast
            ? 'bg-[var(--background)] text-[var(--success)] border-[var(--success)]'
            : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--card-border)]'
        }`;
        pill.textContent = label;
        pill.addEventListener('click', onClick);
        dots.appendChild(pill);
      };

      makePill(phase !== 'learn' ? '✓ Learn' : 'Learn', phase === 'learn', phase !== 'learn', { phase: 'learn' }, () => {
        clearLessonAdvanceTimer();
        clearLessonDemoTimer(true);
        state.courseLessonPhase = 'learn';
        state.lessonBanner = '';
        state.activeNotes.clear();
        state.activeVelocities.clear();
        renderCoachTab();
      });

      steps.forEach((_, idx) => {
        const isCurrentStep = phase === 'play' && idx === state.lessonStepIdx;
        const isDoneStep = phase === 'apply' || (phase === 'play' && idx < state.lessonStepIdx);
        makePill(isDoneStep ? `✓ ${idx + 1}` : `${idx + 1}`, isCurrentStep, isDoneStep, { stepIdx: String(idx) }, () => {
          clearLessonAdvanceTimer();
          clearLessonDemoTimer(true);
          state.courseLessonPhase = 'play';
          state.lessonStepIdx = idx;
          resetLessonStepTiming();
          state.lessonBanner = '';
          state.activeNotes.clear();
          state.activeVelocities.clear();
          renderCoachTab();
        });
      });

      const applyDone = profile.unitMastery[lesson.id]?.status === 'done' || (targets.length > 0 && state.transferStepIdx >= targets.length);
      makePill(applyDone ? '★ Apply It ✓' : '★ Apply It', phase === 'apply', applyDone && phase !== 'apply', { phase: 'apply' }, () => {
        clearLessonAdvanceTimer();
        clearLessonDemoTimer(true);
        state.courseLessonPhase = 'apply';
        state.transferLastMatchMs = 0;
        state.transferWaitingRelease = false;
        state.transferLastMatchedTarget = null;
        state.transferLastMatchedNotes = null;
        state.transferStatusMsg = '';
        state.lessonBanner = '';
        resetLessonStepTiming();
        state.activeNotes.clear();
        state.activeVelocities.clear();
        renderCoachTab();
      });
    }

    // Show ONLY the active phase card!
    $('lessonConceptCard')?.classList.toggle('hidden', phase !== 'learn');
    $('coachInteractiveCard')?.classList.toggle('hidden', phase !== 'play');
    $('transferChallengeBox')?.classList.toggle('hidden', phase !== 'apply');

    // PHASE 1: LEARN
    if (phase === 'learn') {
      const ctxBanner = $('lessonContextBanner');
      if (ctxBanner) {
        if (state.lessonBanner) {
          ctxBanner.textContent = state.lessonBanner;
          ctxBanner.classList.remove('hidden');
        } else {
          ctxBanner.classList.add('hidden');
        }
      }
      if ($('lessonGoalText')) $('lessonGoalText').textContent = lesson.goal || '';
      if ($('lessonWhyMattersText')) $('lessonWhyMattersText').textContent = lesson.whyItMatters || '';
      if ($('lessonBigIdea')) $('lessonBigIdea').textContent = lesson.bigIdea || '';
      if ($('lessonHandSetup')) $('lessonHandSetup').textContent = lesson.handSetup || '';
      if ($('lessonAudiatePrompt')) $('lessonAudiatePrompt').textContent = lesson.audiatePrompt || '';

      const glossWrap = $('lessonGlossaryWrap');
      const glossList = $('lessonGlossaryList');
      if (glossWrap && glossList) {
        const items = Array.isArray(lesson.conceptGlossary) ? lesson.conceptGlossary : [];
        glossWrap.classList.toggle('hidden', items.length === 0);
        glossList.innerHTML = '';
        items.forEach(g => {
          const chip = document.createElement('div');
          chip.className = 'p-2.5 rounded-xl bg-[var(--background)] border border-[var(--card-border)] text-xs leading-relaxed';
          chip.innerHTML = `<span class="font-bold text-[var(--primary)]">${escapeHtml(g.term)}:</span> <span class="text-[var(--foreground)]">${escapeHtml(g.plain)}</span>`;
          glossList.appendChild(chip);
        });
      }

      const audBtn = $('lessonAudiateBtn');
      if (audBtn) {
        audBtn.textContent = state.audiatedUnits.has(lesson.id) ? '▶ Hear Again ✓' : '▶ Hear It First';
      }

      const compWrap = $('lessonCompareBox');
      if (compWrap && lesson.compare) {
        compWrap.classList.remove('hidden');
        $('compareBtnA').textContent = `▶ ${lesson.compare.labelA}`;
        $('compareBtnB').textContent = `▶ ${lesson.compare.labelB}`;
        $('compareTakeaway').textContent = lesson.compare.takeaway;
      } else if (compWrap) {
        compWrap.classList.add('hidden');
      }

      const openWheelBtn = $('coachOpenWheelBtn');
      if (openWheelBtn) {
        openWheelBtn.classList.toggle('hidden', !(lesson.id === 'L2U1' || lesson.id === 'L4U2'));
      }

      setHints([], []);
      applyCueFadingVisuals();
      syncReturnToSourceButton();
      return;
    }

    // PHASE 2: GUIDED PLAY STEPS
    if (phase === 'play' && step) {
      if ($('lessonHandFingerBadge')) {
        $('lessonHandFingerBadge').textContent = formatHandFingerLabel(step.hand, step.fingering);
      }

      const cueBtn = $('cueFadeBadge');
      if (cueBtn) {
        cueBtn.textContent = `Key Guides: ${getCueModePlainLabel(state.cueFadingMode)}`;
        cueBtn.classList.toggle('border-[var(--warning)]', state.cueFadingMode === 'memory');
        cueBtn.classList.toggle('text-[var(--warning)]', state.cueFadingMode === 'memory');
        cueBtn.classList.toggle('border-[var(--card-border)]', state.cueFadingMode !== 'memory');
        cueBtn.classList.toggle('text-[var(--primary)]', state.cueFadingMode !== 'memory');
      }

      const stageBadge = $('lessonStageBadge');
      if (stageBadge) {
        stageBadge.textContent = step.stageLabel || `Step ${state.lessonStepIdx + 1}`;
        stageBadge.classList.toggle('hidden', !stageBadge.textContent);
      }

      const magBadge = $('lessonMagnetBadge');
      if (magBadge) {
        magBadge.textContent = step.magnetNote || '';
        magBadge.classList.toggle('hidden', !step.magnetNote);
      }

      $('lessonStepPrompt').textContent = step.prompt || '';
      $('lessonStepWhy').textContent = step.why || '';

      const tipWrap = $('lessonCoachTipWrap');
      const tipEl = $('lessonCoachTip');
      if (tipWrap && tipEl) {
        tipEl.textContent = step.coachTip || '';
        tipWrap.classList.toggle('hidden', !step.coachTip);
      }

      const bannerEl = $('lessonBanner');
      if (bannerEl) {
        if (state.lessonBanner) {
          bannerEl.textContent = state.lessonBanner;
          bannerEl.classList.remove('hidden');
        } else {
          bannerEl.classList.add('hidden');
        }
      }

      const nextBtn = $('lessonNextStepBtn');
      if (nextBtn) {
        nextBtn.textContent = state.lessonStepIdx >= steps.length - 1 ? 'Go to ★ Apply It →' : 'Next →';
      }

      const prevStep = state.lessonStepIdx > 0 ? steps[state.lessonStepIdx - 1] : null;
      const prevSet = new Set(prevStep ? prevStep.suggestedNotes : []);
      const common = step.suggestedNotes.filter(n => prevSet.has(n));
      const moved = step.suggestedNotes.filter(n => !prevSet.has(n));
      setHints(common, moved);
      renderCoachStepSheet(lesson);
      applyCueFadingVisuals();
      syncReturnToSourceButton();
      return;
    }

    // PHASE 3: INTERACTIVE "APPLY IT"
    if (phase === 'apply' && tc) {
      const clampedIdx = Math.max(0, Math.min(targets.length, state.transferStepIdx));
      state.transferStepIdx = clampedIdx;
      const allPlayed = targets.length > 0 && clampedIdx >= targets.length;
      const curTarget = !allPlayed ? targets[clampedIdx] : null;

      if ($('transferBadge')) $('transferBadge').textContent = `★ ${tc.badge || 'Apply It'}`;
      if ($('transferProgressCount')) $('transferProgressCount').textContent = `${clampedIdx} of ${targets.length} played`;
      if ($('transferChallengeTitle')) $('transferChallengeTitle').textContent = tc.title || '';
      if ($('transferChallengeGoal')) $('transferChallengeGoal').textContent = tc.goal || tc.prompt || '';
      const tcPromptEl = $('transferChallengePrompt');
      if (tcPromptEl) {
        const showExtraPrompt = !tc.goal && !!tc.prompt;
        tcPromptEl.textContent = showExtraPrompt ? tc.prompt : '';
        tcPromptEl.classList.toggle('hidden', !showExtraPrompt);
      }

      // Render live target pills
      const pillsWrap = $('transferProgressPills');
      if (pillsWrap) {
        pillsWrap.innerHTML = '';
        targets.forEach((t, idx) => {
          const isDoneTarget = idx < clampedIdx;
          const isNextTarget = idx === clampedIdx;
          const pill = document.createElement('span');
          pill.dataset.transferTargetIdx = String(idx);
          pill.dataset.transferState = isDoneTarget ? 'done' : (isNextTarget ? 'active' : 'pending');
          pill.className = `px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-mono font-bold ${
            isDoneTarget
              ? 'bg-[var(--background)] border-[var(--success)] text-[var(--success)]'
              : isNextTarget
              ? 'bg-[var(--primary)] border-transparent text-[var(--primary-foreground)]'
              : 'bg-[var(--background)] border-[var(--card-border)] text-[var(--muted-foreground)]'
          }`;
          pill.textContent = isDoneTarget ? `${t.label} ✓` : (isNextTarget ? `${t.label} (next)` : t.label);
          pillsWrap.appendChild(pill);
        });
      }

      // Show Keys Hint button & Hint box
      const hintBtn = $('transferHintToggleBtn');
      if (hintBtn) {
        hintBtn.textContent = state.transferShowKeys ? '🎹 Hide Keys Hint' : '🎹 Show Keys Hint';
        hintBtn.classList.toggle('border-[var(--warning)]', state.transferShowKeys);
        hintBtn.classList.toggle('text-[var(--warning)]', state.transferShowKeys);
      }
      const hintBox = $('transferHintBox');
      if (hintBox) {
        hintBox.classList.toggle('hidden', !state.transferShowKeys);
        if (state.transferShowKeys) {
          if ($('transferTargetFinger')) {
            $('transferTargetFinger').textContent = curTarget
              ? `Next target: ${curTarget.label} · ${formatHandFingerLabel(curTarget.hand, curTarget.fingering)}`
              : 'All targets played!';
          }
          if ($('transferHintText')) $('transferHintText').textContent = tc.hintText || '';
        }
      }

      // Live status line
      const statusEl = $('transferStatusText');
      if (statusEl) {
        if (allPlayed) {
          statusEl.textContent = lesson.day >= COURSE_UNITS.length
            ? '★ Course Complete! You mastered all 24 lessons.'
            : '★ Lesson Mastered! Ready for the next lesson.';
          statusEl.className = 'px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--success)] text-xs sm:text-sm font-bold text-[var(--success)] leading-snug';
        } else if (state.transferStatusMsg) {
          statusEl.textContent = state.transferStatusMsg;
          statusEl.className = 'px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--warning)] text-xs sm:text-sm font-semibold text-[var(--foreground)] leading-snug';
        } else if (curTarget) {
          statusEl.textContent = `Play ${curTarget.label} (${formatHandFingerLabel(curTarget.hand, curTarget.fingering)}) on your piano — or tap 🎹 Show Keys Hint anytime.`;
          statusEl.className = 'px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--card-border)] text-xs sm:text-sm font-semibold text-[var(--foreground)] leading-snug';
        }
      }

      // Companion Piece / Drill Bridge
      const bridgeCard = $('lessonBridgeCard');
      const bridgeDesc = $('lessonBridgeDesc');
      const bridgeBtn = $('lessonBridgeBtn');
      if (bridgeCard && bridgeDesc && bridgeBtn) {
        const piece = lesson.repertoireId ? getRepertoirePiece(lesson.repertoireId) : null;
        const drill = !piece && lesson.drillId ? getPracticeDrill(lesson.drillId) : null;
        if (piece) {
          bridgeCard.classList.remove('hidden');
          bridgeDesc.textContent = `Ready for the full piece? Practice ${piece.title} note-by-note.`;
          bridgeBtn.textContent = `Open ${piece.title.split('(')[0].trim()} →`;
        } else if (drill) {
          bridgeCard.classList.remove('hidden');
          bridgeDesc.textContent = lesson.companionDrillSummary || `Want extra finger practice? Try ${drill.title}.`;
          bridgeBtn.textContent = `Open ${drill.title.split('—')[0].trim()} →`;
        } else {
          bridgeCard.classList.add('hidden');
        }
      }

      const doneBtn = $('transferDoneBtn');
      if (doneBtn) {
        doneBtn.textContent = lesson.day >= COURSE_UNITS.length
          ? 'Finish Course ★'
          : (allPlayed ? 'Next Lesson →' : 'Complete & Next Lesson →');
      }

      // Keyboard hints: lit ONLY when Show Keys Hint is ON and not finished
      if (state.transferShowKeys && curTarget?.suggestedNotes?.length) {
        setHints([], curTarget.suggestedNotes);
      } else {
        setHints([], []);
      }
      applyCueFadingVisuals();
      syncReturnToSourceButton();
    }
  }

  function renderCoachTab() {
    const subNav = $('courseSubNav');
    const inLessonStudio = state.courseSubTab === 'lessons' && state.courseLessonView === 'studio' && state.studioMode === 'none';
    const inMediaStudio = state.studioMode !== 'none' && !!getActiveRepertoirePiece();
    const hideChrome = inLessonStudio || inMediaStudio;

    if (subNav) subNav.classList.toggle('hidden', hideChrome);
    document.querySelectorAll('.course-sub-btn').forEach(btn => {
      btn.dataset.active = btn.dataset.courseSub === state.courseSubTab ? 'true' : 'false';
    });

    $('course-pane-lessons')?.classList.toggle('hidden', inMediaStudio || state.courseSubTab !== 'lessons');
    $('course-pane-drills')?.classList.toggle('hidden', inMediaStudio || state.courseSubTab !== 'drills');
    $('course-pane-repertoire')?.classList.toggle('hidden', inMediaStudio || state.courseSubTab !== 'repertoire');
    $('course-pane-progress')?.classList.toggle('hidden', inMediaStudio || state.courseSubTab !== 'progress');

    if (inMediaStudio) {
      renderRepertoirePanel();
      if (!state.pieceActive) setHints([], []);
    } else {
      $('repertoirePanel')?.classList.add('hidden');
      if (state.courseSubTab === 'lessons') {
        renderLessonsPane();
      } else if (state.courseSubTab === 'drills') {
        renderTodaySessionCard();
        renderDrillsLibrary();
        setHints([], []);
      } else if (state.courseSubTab === 'repertoire') {
        renderPiecesGallery();
        setHints([], []);
      } else if (state.courseSubTab === 'progress') {
        renderPlacementPanel();
        renderSkillProfileDrawer();
        renderMasteryBreakdown();
        setHints([], []);
      }
    }

    // Keep Progress counters fresh even when another sub-tab is active
    if (state.courseSubTab !== 'lessons') {
      const doneCount = getProfileDoneDays(state.activeProfile).size;
      if ($('coachProgressText')) $('coachProgressText').textContent = `${doneCount}/${COURSE_UNITS.length} Lessons`;
      if ($('coachProgressBar')) $('coachProgressBar').style.width = `${Math.round((doneCount / COURSE_UNITS.length) * 100)}%`;
    }
    if (state.courseSubTab !== 'progress') {
      renderSkillProfileDrawer();
    }
    if (state.courseSubTab !== 'drills') {
      renderSavedDrills();
    }

    applyCueFadingVisuals();
    syncReturnToSourceButton();
    updateTopBadges();
  }

  // ==========================================================================
  // PHASE 2: REPERTOIRE PIECE PLAYER (Wait-Mode, Flow-Mode, Auto-Accompaniment)
  // ==========================================================================
  function renderCoachStepSheet(unit) {
    const wrap = $('coachStepSheetWrap');
    const body = $('coachStepSheetBody');
    const metaEl = $('coachStepSheetMeta');
    const toggleBtn = $('coachStepSheetToggleBtn');
    if (toggleBtn) {
      toggleBtn.textContent = state.coachShowStepSheet ? '🎼 Staff: On' : '🎼 Staff: Off';
      toggleBtn.classList.toggle('text-[var(--primary)]', state.coachShowStepSheet);
      toggleBtn.classList.toggle('text-[var(--muted-foreground)]', !state.coachShowStepSheet);
    }
    if (!wrap || !body) return;
    if (!state.coachShowStepSheet || !unit || !Array.isArray(unit.steps) || !unit.steps.length) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    const score = buildSheetScoreFromCourseUnit(unit);
    const activeBar = Math.max(1, Math.min(score.totalBars, state.lessonStepIdx + 1));
    const activeBeat = (activeBar - 1) * score.beatsPerMeasure;
    if (metaEl) {
      metaEl.textContent = `Live Chord Sheet · ${score.key} · Step ${activeBar}/${score.totalBars}`;
    }
    const cacheKey = `${unit.id}|${state.cueFadingMode}|${state.showTheoryOverlay ? 1 : 0}|${score.totalBars}`;
    if (state.coachStepSheetCacheKey !== cacheKey || !body.innerHTML) {
      state.coachStepSheetCacheKey = cacheKey;
      body.innerHTML = renderGrandStaffSvg(score, {
        startBar: 1,
        endBar: score.totalBars,
        barsPerSystem: Math.min(6, Math.max(2, score.totalBars)),
        systemWidth: Math.min(1160, Math.max(820, score.totalBars * 225)),
        hand: 'both',
        cueMode: state.cueFadingMode,
        chordMarkers: score.chordMarkers,
        showTheory: state.showTheoryOverlay,
        activeBar,
        activeBeat,
      });
    }
    updateGrandStaffCursor(body, {
      activeBeat,
      activeBar,
      hand: 'both',
      cueMode: state.cueFadingMode,
      autoScroll: false,
    });
  }

  function getActiveRepertoirePiece() {
    if (state.studioMode === 'none') return null;
    if (state.repImportedPiece) return state.repImportedPiece;
    if (state.studioMode === 'drill') {
      if (state.repActiveDrillId) {
        const picked = getPracticeDrill(state.repActiveDrillId);
        if (picked) return picked;
      }
      return null;
    }
    if (state.studioMode === 'piece') {
      if (state.repActivePieceId) {
        const picked = getRepertoirePiece(state.repActivePieceId);
        if (picked) return picked;
      }
      return null;
    }
    return null;
  }

  function isRepertoirePanelVisible() {
    return state.tab === 'coach' && state.studioMode !== 'none' && !!getActiveRepertoirePiece();
  }

  function getRepPassKey(piece, profileIdOverride = null) {
    if (!piece) return '';
    const pid = profileIdOverride || state.activeProfile;
    return `${pid}:${piece.id}:${state.repSectionIdx}:${state.repHand}`;
  }

  function getActiveRepSectionBounds(piece) {
    if (!piece) return { startBar: 1, endBar: 16, label: 'Full Piece' };
    if (state.repSectionIdx >= 0 && piece.sections && piece.sections[state.repSectionIdx]) {
      const sec = piece.sections[state.repSectionIdx];
      return { startBar: sec.startBar, endBar: sec.endBar, label: sec.label };
    }
    return { startBar: 1, endBar: piece.totalBars || 16, label: 'Full Piece' };
  }

  function getCurrentKeyboardRange() {
    const layout = buildKeyboardLayout(state.keyRange, state.octaveShift);
    const maxOff = layout.whiteOffsets[layout.whiteOffsets.length - 1] || 28;
    return { minMidi: layout.baseMidi, maxMidi: layout.baseMidi + maxOff };
  }

  function stopPiecePlayback(silent = false) {
    state.repTimers.forEach(t => clearTimeout(t));
    state.repTimers = [];
    if (state.repSheetCursorTimer) {
      clearInterval(state.repSheetCursorTimer);
      state.repSheetCursorTimer = null;
    }
    const wasRunning = state.pieceActive || state.repDemoPlaying;
    state.pieceActive = false;
    state.repDemoPlaying = false;
    state.repSession = null;
    state.repFlowUserNotes = 0;
    if (wasRunning) {
      sound.stopMetronome();
      sound.cancelSequences();
      sound.allNotesOff();
      waterfall.setPlaybackCursorMs(null);
      waterfall.setWaitTargetMidis([]);
      waterfall.clearFalling();
      setHints([], []);
      applyCueFadingVisuals();
      updateGrandStaffCursor($('repSheetMusicBody'), {
        activeBeat: null,
        activeBar: null,
        hand: state.repHand,
        cueMode: state.cueFadingMode,
        autoScroll: false,
      });
    }
    if (!silent) {
      const startBtn = $('repStartBtn');
      const demoBtn = $('repDemoBtn');
      if (startBtn) startBtn.textContent = '▶ Practice';
      if (demoBtn) demoBtn.textContent = '▶ Hear Demo';
    }
  }

  function syncPracticeViewButtons() {
    const mode = state.practiceViewMode || 'both';
    document.querySelectorAll('.rep-view-btn').forEach(b => {
      b.dataset.active = b.dataset.view === mode ? 'true' : 'false';
    });
    const repSheetWrap = $('repSheetMusicWrap');
    if (repSheetWrap) repSheetWrap.classList.toggle('hidden', mode === 'waterfall');
  }

  function syncSongViewButtons() {
    const view = state.songPlayView === 'sheet' ? 'sheet' : 'chords';
    document.querySelectorAll('.song-view-btn').forEach(b => {
      b.dataset.active = b.dataset.songView === view ? 'true' : 'false';
    });
    const sheetWrap = $('songSheetMusicWrap');
    const barsWrap = $('songPlayBars');
    const cueBtn = $('songCueFadeBadge');
    if (sheetWrap) sheetWrap.classList.toggle('hidden', view !== 'sheet');
    if (barsWrap) barsWrap.classList.toggle('hidden', view !== 'chords');
    if (cueBtn) cueBtn.classList.toggle('hidden', view !== 'sheet');
  }

  function setSongPlayView(view) {
    if (!['chords', 'sheet'].includes(view)) return;
    state.songPlayView = view;
    syncSongViewButtons();
    persist();
    if (state.activeSong && state.songStage === 'play') {
      renderSongPlayThrough(state.activeSong);
    }
  }

  function syncTheoryToggleButtons() {
    const on = !!state.showTheoryOverlay;
    ['repTheoryToggleBtn', 'songTheoryToggleBtn'].forEach(id => {
      const btn = $(id);
      if (!btn) return;
      btn.textContent = on ? 'Theory: On' : 'Theory: Off';
      btn.classList.toggle('border-[var(--warning)]', on);
      btn.classList.toggle('text-[var(--warning)]', on);
      btn.classList.toggle('border-[var(--card-border)]', !on);
      btn.classList.toggle('text-[var(--muted-foreground)]', !on);
    });
    const repCard = $('repTheoryCard');
    if (repCard) repCard.classList.toggle('hidden', !on);
    const songPlayTheory = $('songPlayTheoryWrap');
    if (songPlayTheory) songPlayTheory.classList.toggle('hidden', !on);
  }

  function syncReturnToSourceButton() {
    const btn = $('returnToSourceBtn');
    if (!btn) return;
    const src = state.returnToSource;
    if (!src) {
      btn.classList.add('hidden');
      return;
    }
    btn.textContent = `← Back to ${src.label}`;
    btn.classList.remove('hidden');
  }

  function openTheoryUnitFromSource(unitId, dayNum, sourceInfo) {
    state.returnToSource = sourceInfo || null;
    if (state.tab !== 'coach') {
      switchTab('coach');
    }
    openLessonStudio(dayNum, {
      phase: 'learn',
      stepIdx: 0,
      keepReturnToSource: true,
      banner: sourceInfo?.why
        ? `🎓 From ${sourceInfo.label}: ${sourceInfo.why}`
        : `🎓 Reviewing ${unitId} from ${sourceInfo?.label || 'your music'}`,
    });
    syncReturnToSourceButton();
  }

  function returnToPreviousSource() {
    const src = state.returnToSource;
    if (!src) return;
    state.returnToSource = null;
    syncReturnToSourceButton();
    if (src.kind === 'song') {
      switchTab('sheet');
      state.songStage = src.stage || 'play';
      if (Number.isFinite(src.barIdx) && state.activeSong?.bars?.length) {
        state.songBarIdx = Math.max(0, Math.min(state.activeSong.bars.length - 1, src.barIdx));
      }
      renderSongTab();
      return;
    }
    if (src.kind === 'theory') {
      switchTab('theory');
      if (src.lessonId) {
        openTheoryLesson(src.lessonId);
      }
      return;
    }
    if (src.kind === 'piece') {
      if (state.tab !== 'coach') switchTab('coach');
      const secIdx = Number.isFinite(src.sectionIdx) ? src.sectionIdx : -1;
      if (src.studioMode === 'drill') {
        openDrillInStudio(src.importedPiece || src.drillId);
      } else {
        openPieceInStudio(src.importedPiece || src.pieceId);
      }
      state.repSectionIdx = secIdx;
      renderCoachTab();
    }
  }

  function toggleTheoryOverlay() {
    state.showTheoryOverlay = !state.showTheoryOverlay;
    persist();
    syncTheoryToggleButtons();
    if (isRepertoirePanelVisible()) {
      const piece = getActiveRepertoirePiece();
      if (piece) renderRepertoireSheetMusic(piece, getActiveRepSectionBounds(piece));
      if (state.pieceActive && state.repMode === 'wait') syncWaitModeVisuals();
    }
    if (state.tab === 'sheet' && state.activeSong) {
      renderSongTab();
    }
  }

  function updateRepTheorySpotlight(activeBar = null) {
    syncTheoryToggleButtons();
    const spotEl = $('repTheorySpotlight');
    const analysis = state.repTheoryAnalysis;
    if (!spotEl || !analysis || !state.showTheoryOverlay) return;

    const barInfo = Number.isFinite(activeBar) && activeBar >= 1 ? analysis.bars[activeBar - 1] : null;
    if (barInfo && (barInfo.tip || barInfo.symbol)) {
      const tag = barInfo.symbol
        ? `${barInfo.symbol}${barInfo.roman ? ` (${barInfo.roman})` : ''}${barInfo.role ? ` · ${barInfo.role}` : ''}`
        : `Bar ${activeBar}`;
      spotEl.innerHTML = `<span class="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-[var(--card)] border border-[var(--warning)] font-mono font-bold text-[11px] text-[var(--warning)]">Bar ${activeBar} · ${escapeHtml(tag)}</span><span>${escapeHtml(barInfo.tip)}</span>`;
      return;
    }

    const secIdx = state.repSectionIdx;
    if (secIdx >= 0 && analysis.sections?.[secIdx]) {
      const secObj = analysis.sections[secIdx];
      spotEl.innerHTML = `<span class="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-[var(--card)] border border-[var(--primary)] font-mono font-bold text-[11px] text-[var(--primary)]">${escapeHtml(secObj.title)}</span><span>${escapeHtml(secObj.summary)}</span>`;
      return;
    }

    spotEl.innerHTML = `<span class="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-[var(--card)] border border-[var(--primary)] font-mono font-bold text-[11px] text-[var(--primary)]">Harmony Map · ${escapeHtml(analysis.keyLabel)}</span><span>${escapeHtml(analysis.overview)}</span>`;
  }

  function renderTheoryUnitChips(containerEl, concepts, sourceFactory) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    (concepts || []).forEach(c => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.theoryUnit = c.unitId;
      btn.title = c.why || `Open ${c.unitId}`;
      btn.className = 'min-h-[44px] px-2.5 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-xs font-semibold text-[var(--foreground)] cursor-pointer text-left active:scale-[0.98] transition-transform';
      btn.innerHTML = `<span class="font-mono text-[var(--primary)]">${escapeHtml(c.unitId)}</span> · ${escapeHtml(c.label)}`;
      btn.addEventListener('click', () => {
        const src = typeof sourceFactory === 'function' ? sourceFactory(c) : null;
        openTheoryUnitFromSource(c.unitId, c.day, src);
      });
      containerEl.appendChild(btn);
    });
  }

  function setPracticeViewMode(mode) {
    if (!['sheet', 'waterfall', 'both'].includes(mode)) return;
    state.practiceViewMode = mode;
    syncPracticeViewButtons();
    if (mode === 'sheet') {
      if (state.waterfallOpen) {
        state.waterfallOpen = false;
        updateWaterfallUI();
      }
    } else if (mode === 'waterfall' || state.pieceActive || state.repDemoPlaying || state.songPlaying) {
      if (!state.waterfallOpen) {
        state.waterfallOpen = true;
        updateWaterfallUI();
      }
    }
    persist();
    if (isRepertoirePanelVisible()) {
      const piece = getActiveRepertoirePiece();
      if (piece) renderRepertoireSheetMusic(piece, getActiveRepSectionBounds(piece));
      if (state.pieceActive && state.repMode === 'wait') syncWaitModeVisuals();
    }
    if (state.tab === 'sheet' && state.songStage === 'play' && state.activeSong) {
      renderSongSheetMusic(state.activeSong);
    }
  }

  function startRepSheetCursorLoop(startPerfMs, startBeat, effectiveBpm, beatsPerMeasure, hand, cueMode) {
    if (state.repSheetCursorTimer) {
      clearInterval(state.repSheetCursorTimer);
      state.repSheetCursorTimer = null;
    }
    const msPerBeat = 60000 / Math.max(30, effectiveBpm || 90);
    let lastSpotlightBar = -1;
    const tick = () => {
      if (!state.pieceActive && !state.repDemoPlaying) {
        clearInterval(state.repSheetCursorTimer);
        state.repSheetCursorTimer = null;
        return;
      }
      const elapsedMs = performance.now() - startPerfMs;
      if (elapsedMs < -40) return;
      const curBeat = startBeat + Math.max(0, elapsedMs / msPerBeat);
      const curBar = Math.floor(curBeat / beatsPerMeasure) + 1;
      updateGrandStaffCursor($('repSheetMusicBody'), {
        activeBeat: curBeat,
        activeBar: curBar,
        hand,
        cueMode,
      });
      if (curBar !== lastSpotlightBar) {
        lastSpotlightBar = curBar;
        updateRepTheorySpotlight(curBar);
      }
    };
    tick();
    state.repSheetCursorTimer = setInterval(tick, 75);
  }

  function renderRepertoireSheetMusic(piece, sec) {
    syncPracticeViewButtons();
    syncTheoryToggleButtons();
    const wrap = $('repSheetMusicWrap');
    const body = $('repSheetMusicBody');
    if (!piece) return;

    const analysis = analyzePieceTheory(piece, COURSE_UNITS);
    state.repTheoryAnalysis = analysis;
    updateRepTheorySpotlight(state.pieceActive && state.repSession?.getCurrentSlice() ? state.repSession.getCurrentSlice().bar : null);
    renderTheoryUnitChips($('repTheoryUnits'), analysis.concepts, (c) => ({
      kind: 'piece',
      studioMode: state.studioMode,
      pieceId: state.repActivePieceId,
      drillId: state.repActiveDrillId,
      importedPiece: state.repImportedPiece,
      sectionIdx: state.repSectionIdx,
      label: piece.title,
      why: c.why,
    }));

    if (!wrap || !body || state.practiceViewMode === 'waterfall') return;

    const cueLabels = { full: 'Full (note letters)', ghost: 'Faint (ledger hints)', memory: 'Off (sight-read)' };
    const keyLabel = typeof piece.key === 'string' ? piece.key : (piece.key?.label || 'C Major');
    const metaEl = $('repSheetMeta');
    if (metaEl) {
      const meterTxt = piece.timeSig || `${piece.beatsPerMeasure || 4}/4`;
      metaEl.textContent = `${sec.label} · ${keyLabel} · ${meterTxt} · ${cueLabels[state.cueFadingMode] || 'Full'}`;
    }
    const hintEl = $('repSheetCueHint');
    if (hintEl) {
      hintEl.textContent = state.repSectionIdx === -1 && piece.sections?.length > 1
        ? 'Tap any bar to loop its 4-bar section'
        : 'Tap any bar to hear & inspect its harmony';
    }

    const cacheKey = `${piece.id}|${sec.startBar}|${sec.endBar}|${state.repHand}|${state.cueFadingMode}|${state.showTheoryOverlay ? 1 : 0}|${piece.notes?.length || 0}`;
    if (state.repSheetCacheKey !== cacheKey || !body.innerHTML) {
      state.repSheetCacheKey = cacheKey;
      delete body.dataset.lastScrolledSystem;
      body.innerHTML = renderGrandStaffSvg(piece, {
        startBar: sec.startBar,
        endBar: sec.endBar,
        barsPerSystem: 4,
        hand: state.repHand,
        cueMode: state.cueFadingMode,
        chordMarkers: analysis.chordMarkers,
        showTheory: state.showTheoryOverlay,
      });
    }
  }

  function renderRepertoirePanel() {
    const piece = getActiveRepertoirePiece();
    const repPanel = $('repertoirePanel');
    const showRep = state.studioMode !== 'none' && !!piece;

    if (repPanel) repPanel.classList.toggle('hidden', !showRep);
    if (!piece || !showRep) return false;

    const backBtn = $('repBackBtn');
    if (backBtn) {
      backBtn.textContent = state.studioMode === 'drill' ? '← Back to Drills' : '← Back to Pieces';
    }

    // Multi-drill switcher strip inside Drill Studio when practicing a drill that shares a unit with sibling drills
    const siblingDrills = piece.unitId ? getPracticeDrillsForUnit(piece.unitId) : [];
    const unitDrillsRow = $('repUnitDrillsRow');
    if (unitDrillsRow) {
      const showSwitcher = !!piece.isPracticeDrill && siblingDrills.length > 1;
      unitDrillsRow.classList.toggle('hidden', !showSwitcher);
      if (showSwitcher) {
        unitDrillsRow.innerHTML = '<span class="text-[11px] font-semibold text-[var(--muted-foreground)]">Related Drills:</span>';
        siblingDrills.forEach(d => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.switchDrillId = d.id;
          const isCur = d.id === piece.id;
          btn.className = `min-h-[44px] px-3 py-1.5 rounded-xl border cursor-pointer active:scale-[0.98] transition-transform ${
            isCur
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent font-bold'
              : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--card-border)] font-medium'
          }`;
          btn.textContent = d.title.split('—')[0].trim();
          btn.addEventListener('click', () => {
            if (d.id === piece.id) return;
            openDrillInStudio(d.id);
          });
          unitDrillsRow.appendChild(btn);
        });
      }
    }

    const kindBadge = $('repPieceKindBadge');
    if (kindBadge) {
      kindBadge.textContent = piece.isPracticeDrill
        ? '🎹 Practice Drill'
        : (piece.isAiDrill ? '✨ AI 4-Bar Drill' : '🎼 Classical / Blues Piece');
    }

    const sec = getActiveRepSectionBounds(piece);
    const meterLabel = piece.timeSig || `${piece.beatsPerMeasure || 4}/4`;
    const effectiveBpm = Math.round((piece.bpm || 100) * state.repSpeed);
    const keyLabel = typeof piece.key === 'string' ? piece.key : (piece.key?.label || 'Classical');
    $('repPieceTitle').textContent = piece.title;
    $('repPieceMeta').textContent = `${piece.composer} · ${keyLabel} · ${meterLabel} · ${effectiveBpm} BPM · ${piece.totalBars} bars`;
    const cueText = piece.audiateCue || piece.goal || '';
    $('repAudiateCue').textContent = cueText ? `🎧 ${cueText}` : '';

    const saveDrillBtn = $('repSaveDrillBtn');
    if (saveDrillBtn) {
      const showSave = !!piece.isAiDrill;
      saveDrillBtn.classList.toggle('hidden', !showSave);
      if (showSave) {
        const isSaved = (state.savedDrills || []).some(d => d && typeof d === 'object' && d.id === piece.id && (d.profileId || 'adult') === state.activeProfile);
        saveDrillBtn.textContent = isSaved ? '✓ Saved Drill' : '★ Save Drill';
      }
    }

    const errEl = $('repErrorMsg');
    if (errEl) {
      if (state.repError) {
        errEl.textContent = state.repError;
        errEl.classList.remove('hidden');
      } else {
        errEl.classList.add('hidden');
      }
    }

    // Cue Fade badge with clean-pass counter (Plain English: Full / Faint / Off)
    const passCount = Number(state.repPassCounts[getRepPassKey(piece)] || 0);
    const cueBadge = $('repCueFadeBadge');
    if (cueBadge) {
      const targetStr = state.cueFadingMode === 'full'
        ? `${Math.min(passCount, 2)}/2`
        : (state.cueFadingMode === 'ghost' ? `${Math.min(Math.max(0, passCount - 2), 2)}/2` : '★');
      cueBadge.textContent = `Key Guides: ${getCueModePlainLabel(state.cueFadingMode)} (${targetStr})`;
      cueBadge.classList.toggle('border-[var(--warning)]', state.cueFadingMode === 'memory');
      cueBadge.classList.toggle('text-[var(--warning)]', state.cueFadingMode === 'memory');
      cueBadge.classList.toggle('border-[var(--card-border)]', state.cueFadingMode !== 'memory');
      cueBadge.classList.toggle('text-[var(--primary)]', state.cueFadingMode !== 'memory');
    }

    // Sync segmented controls
    document.querySelectorAll('.rep-hand-btn').forEach(b => {
      b.dataset.active = b.dataset.hand === state.repHand ? 'true' : 'false';
    });
    document.querySelectorAll('.rep-mode-btn').forEach(b => {
      b.dataset.active = b.dataset.mode === state.repMode ? 'true' : 'false';
    });
    document.querySelectorAll('.rep-speed-btn').forEach(b => {
      b.dataset.active = Math.abs(Number(b.dataset.speed) - state.repSpeed) < 0.01 ? 'true' : 'false';
    });
    syncPracticeViewButtons();
    syncTheoryToggleButtons();

    $('repDemoBtn').textContent = state.repDemoPlaying ? '■ Stop Demo' : '▶ Hear Demo';
    $('repStartBtn').textContent = state.pieceActive ? '■ Stop' : '▶ Practice';

    // Render 4-bar Section Loop chips
    const chipsWrap = $('repLoopChips');
    if (chipsWrap) {
      chipsWrap.innerHTML = '';
      const allOptions = [{ idx: -1, label: 'Full Piece' }].concat(
        (Array.isArray(piece.sections) ? piece.sections : []).map((s, idx) => ({ idx, label: s?.label || `Section ${idx + 1}` }))
      );
      allOptions.forEach(opt => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.dataset.repSection = String(opt.idx);
        const isSel = state.repSectionIdx === opt.idx;
        chip.className = `min-h-[44px] px-3 py-1.5 rounded-xl border font-mono cursor-pointer active:scale-[0.98] transition-transform ${
          isSel
            ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent font-bold'
            : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--card-border)] font-medium'
        }`;
        chip.textContent = opt.label;
        chip.addEventListener('click', () => {
          stopPiecePlayback();
          state.repSectionIdx = opt.idx;
          state.repLiveStatus = '';
          renderRepertoirePanel();
        });
        chipsWrap.appendChild(chip);
      });
    }

    // Render interactive Grand Staff Sheet Music + Theory Connections for the active section
    renderRepertoireSheetMusic(piece, sec);

    // Live status strip
    const promptEl = $('repLivePrompt');
    if (promptEl && !state.pieceActive && !state.repDemoPlaying) {
      const handDesc = state.repHand === 'rh'
        ? 'RH melody (LH auto-accompanies on piano)'
        : (state.repHand === 'lh' ? 'LH bass (RH auto-accompanies on piano)' : 'Both Hands');
      const modeDesc = state.repMode === 'wait'
        ? 'Wait-Mode pauses at each slice until you play the target key(s).'
        : 'Flow-Mode scrolls steadily with metronome and updates your 5-Pillar Skill Profile.';
      promptEl.textContent = state.repLiveStatus || `${sec.label} · ${handDesc} · ${modeDesc}`;
    }

    return true;
  }

  function playSliceAccompaniment(session, sliceIdx) {
    if (!session || session.hand === 'both') return;
    const accomp = session.getAccompanimentForSlice(sliceIdx);
    if (!accomp || !accomp.length) return;
    // CRITICAL ISOLATION: auto-accompaniment uses sound.playNote ONLY — never mutates state.activeNotes or recorder!
    accomp.forEach(n => {
      const durSec = Math.max(0.18, (n.durMs || 350) / 1000);
      const vel01 = Math.max(0.18, Math.min(1, (n.vel || 66) / 127));
      if (!n.delayMs || n.delayMs <= 8) {
        sound.playNote(n.midi, vel01, 0, durSec);
      } else {
        const tid = setTimeout(() => {
          if (!state.pieceActive) return;
          sound.playNote(n.midi, vel01, 0, durSec);
        }, n.delayMs);
        state.repTimers.push(tid);
      }
    });
  }

  function syncWaitModeVisuals() {
    const session = state.repSession;
    if (!session) return;
    const slice = session.getCurrentSlice();
    applyCueFadingVisuals();
    if (!slice) {
      waterfall.setWaitTargetMidis([]);
      setHints([], []);
      updateGrandStaffCursor($('repSheetMusicBody'), {
        activeBeat: null,
        activeBar: null,
        hand: session.hand,
        cueMode: state.cueFadingMode,
        autoScroll: false,
      });
      updateRepTheorySpotlight(null);
      return;
    }
    waterfall.setPlaybackCursorMs(slice.startMs);
    waterfall.setWaitTargetMidis(slice.targetMidis);
    setHints(slice.lhMidis, slice.rhMidis);
    updateGrandStaffCursor($('repSheetMusicBody'), {
      activeBeat: slice.beat,
      activeBar: slice.bar,
      hand: session.hand,
      cueMode: state.cueFadingMode,
    });
    updateRepTheorySpotlight(slice.bar);

    const handLabel = session.hand === 'rh' ? 'RH' : (session.hand === 'lh' ? 'LH' : 'Both');
    const accompHint = session.hand === 'rh'
      ? ' · LH: auto-accompany'
      : (session.hand === 'lh' ? ' · RH: auto-accompany' : '');
    const promptEl = $('repLivePrompt');
    if (promptEl) {
      promptEl.textContent = `Bar ${slice.bar} · Slice ${slice.idx + 1}/${session.slices.length} · ${handLabel}: ${session.formatSliceNotes(slice)}${accompHint}`;
    }
  }

  function startPieceDemo() {
    const piece = getActiveRepertoirePiece();
    if (!piece) return;
    if (state.repDemoPlaying) {
      stopPiecePlayback();
      renderRepertoirePanel();
      return;
    }
    if (state.placementRecording) cancelPlacementCheck();
    if (recorder.recording) {
      clearInterval(state.recTickTimer);
      state.recTickTimer = null;
      recorder.stop();
      updateRecUI();
    }
    stopPiecePlayback(true);
    stopArrangedSong();
    stopMidiPlayback();
    sound.cancelSequences();

    const sec = getActiveRepSectionBounds(piece);
    const demoSession = createPieceSession(piece, {
      hand: 'both',
      mode: 'flow',
      speed: state.repSpeed,
      startBar: sec.startBar,
      endBar: sec.endBar,
      cueMode: 'full',
    });

    if (state.practiceViewMode !== 'sheet' && !state.waterfallOpen) {
      state.waterfallOpen = true;
      updateWaterfallUI();
    }
    const leadIn = state.practiceViewMode === 'sheet' ? 250 : 600;
    state.repDemoPlaying = true;
    waterfall.setCueMode('full');
    waterfall.setPlaybackCursorMs(null);
    if (state.waterfallOpen) {
      waterfall.scheduleFallingNotes(demoSession.demoBlocks, leadIn);
    }

    const startBeat = (sec.startBar - 1) * (piece.beatsPerMeasure || 4);
    startRepSheetCursorLoop(
      performance.now() + leadIn,
      startBeat,
      demoSession.effectiveBpm,
      piece.beatsPerMeasure || 4,
      'both',
      state.cueFadingMode,
    );

    // Schedule expressive two-hand audiation playback WITHOUT mutating state.activeNotes
    demoSession.sectionNotes.forEach(n => {
      const tid = setTimeout(() => {
        if (!state.repDemoPlaying) return;
        sound.playNote(n.midi, Math.max(0.18, Math.min(1, n.vel / 127)), 0, Math.max(0.18, n.durMs / 1000));
      }, leadIn + n.startMs);
      state.repTimers.push(tid);
    });

    const endTid = setTimeout(() => {
      if (!state.repDemoPlaying) return;
      stopPiecePlayback();
      state.repLiveStatus = `🎧 Finished audiating ${piece.title} (${sec.label}) — tap ▶ Practice when ready!`;
      renderRepertoirePanel();
    }, leadIn + demoSession.sectionDurationMs + 350);
    state.repTimers.push(endTid);

    $('repDemoBtn').textContent = '■ Stop Demo';
    $('repStartBtn').textContent = '▶ Practice';
    const promptEl = $('repLivePrompt');
    if (promptEl) {
      promptEl.textContent = `🎧 Audiating ${piece.title} (${sec.label}, ${Math.round(state.repSpeed * 100)}%) — hear the phrase shape before playing...`;
    }
  }

  function startPiecePractice() {
    const piece = getActiveRepertoirePiece();
    if (!piece) return;
    if (state.pieceActive) {
      if (state.repMode === 'flow' && state.repSession && state.repFlowUserNotes >= 2) {
        finishPieceFlowRun();
      } else {
        stopPiecePlayback();
        state.repLiveStatus = 'Practice stopped — adjust Hand, Mode, Speed, or 4-bar loop and tap ▶ Practice anytime.';
        renderRepertoirePanel();
      }
      return;
    }

    if (state.placementRecording) cancelPlacementCheck();
    if (recorder.recording) {
      clearInterval(state.recTickTimer);
      state.recTickTimer = null;
      recorder.stop();
      updateRecUI();
    }
    stopPiecePlayback(true);
    stopArrangedSong();
    stopMidiPlayback();
    sound.cancelSequences();

    const sec = getActiveRepSectionBounds(piece);
    const session = createPieceSession(piece, {
      hand: state.repHand,
      mode: state.repMode,
      speed: state.repSpeed,
      startBar: sec.startBar,
      endBar: sec.endBar,
      cueMode: state.cueFadingMode,
      keyboardRange: getCurrentKeyboardRange(),
    });
    session._profileId = getEffectiveProfileId();

    if (!session.practiceNotes.length) {
      state.repLiveStatus = `No ${state.repHand.toUpperCase()} notes in ${sec.label} — switch Hand to Both or choose another section.`;
      renderRepertoirePanel();
      return;
    }

    if (state.practiceViewMode !== 'sheet' && !state.waterfallOpen) {
      state.waterfallOpen = true;
      updateWaterfallUI();
    }
    if (state.practiceViewMode !== 'waterfall') {
      $('repSheetMusicWrap')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    state.repSession = session;
    state.pieceActive = true;
    state.repFlowUserNotes = 0;
    state.repLiveStatus = '';
    $('repStartBtn').textContent = '■ Stop';
    $('repDemoBtn').textContent = '▶ Hear Demo';

    if (state.repMode === 'wait') {
      if (state.waterfallOpen) {
        waterfall.scheduleFallingNotes(session.waterfallBlocks, 0);
      }
      syncWaitModeVisuals();
    } else {
      const leadIn = 1200;
      applyCueFadingVisuals();
      waterfall.setPlaybackCursorMs(null);
      if (state.waterfallOpen) {
        waterfall.scheduleFallingNotes(session.waterfallBlocks, leadIn);
      }
      state.repStartPerf = performance.now() + leadIn;
      sound.startMetronome(session.effectiveBpm, null, 'all', session.beatsPerMeasure);

      const startBeat = (sec.startBar - 1) * (session.beatsPerMeasure || 4);
      startRepSheetCursorLoop(
        state.repStartPerf,
        startBeat,
        session.effectiveBpm,
        session.beatsPerMeasure || 4,
        session.hand,
        state.cueFadingMode,
      );

      // Isolated auto-accompaniment in Flow-Mode
      if (session.accompanimentNotes.length) {
        session.accompanimentNotes.forEach(n => {
          const tid = setTimeout(() => {
            if (!state.pieceActive) return;
            sound.playNote(n.midi, Math.max(0.18, Math.min(1, n.vel / 127)), 0, Math.max(0.18, n.durMs / 1000));
          }, leadIn + n.startMs);
          state.repTimers.push(tid);
        });
      }

      const endTid = setTimeout(() => {
        if (state.pieceActive && state.repMode === 'flow') {
          finishPieceFlowRun();
        }
      }, leadIn + session.sectionDurationMs + 450);
      state.repTimers.push(endTid);

      const promptEl = $('repLivePrompt');
      if (promptEl) {
        const handLabel = state.repHand === 'rh' ? 'RH (LH auto-accompanies)' : (state.repHand === 'lh' ? 'LH (RH auto-accompanies)' : 'Both Hands');
        promptEl.textContent = `▶ Flow-Mode (${sec.label} · ${Math.round(state.repSpeed * 100)}% · ${session.beatsPerMeasure}/4 click) — Play ${handLabel} in time!`;
      }
    }
  }

  function handlePieceUserNoteOn(midi, vel = 88) {
    if (!state.pieceActive || !state.repSession) return;
    const session = state.repSession;

    if (state.repMode === 'wait') {
      const res = session.handleNoteOn(midi, vel);
      if (res.sliceCompleted) {
        playSliceAccompaniment(session, res.slice.idx);
        if (res.sessionCompleted) {
          onPiecePassCompleted(res.progress.accuracy >= 90, res.progress, null, session._profileId || getEffectiveProfileId());
        } else {
          syncWaitModeVisuals();
        }
      } else if (res.wrongNote) {
        const promptEl = $('repLivePrompt');
        if (promptEl && res.slice) {
          promptEl.textContent = `Bar ${res.slice.bar} · Slice ${res.slice.idx + 1}/${session.slices.length} · Almost — try ${session.formatSliceNotes(res.slice)}`;
        }
      } else if (res.matched && res.remainingMidis && res.remainingMidis.length) {
        const promptEl = $('repLivePrompt');
        if (promptEl && res.slice) {
          promptEl.textContent = `Bar ${res.slice.bar} · Slice ${res.slice.idx + 1}/${session.slices.length} · Nice! Add ${res.remainingMidis.map(m => midiName(m)).join(' + ')}`;
        }
      }
    } else {
      state.repFlowUserNotes += 1;
      const elapsedMs = Math.max(0, performance.now() - state.repStartPerf);
      const res = session.recordFlowNoteOn(midi, vel, elapsedMs);
      const promptEl = $('repLivePrompt');
      if (promptEl) {
        const statusWord = res.matched
          ? `✓ Locked in (${res.absErrMs}ms)`
          : 'Keep flowing with the beat';
        promptEl.textContent = `▶ Flow-Mode · ${state.repFlowUserNotes} notes played · ${statusWord}`;
      }
    }
  }

  function finishPieceFlowRun() {
    const session = state.repSession;
    if (!session) return;
    const userNotes = state.repFlowUserNotes;
    const pid = session._profileId || getEffectiveProfileId();
    const result = session.finishFlowTake();
    stopPiecePlayback(true);

    if (userNotes >= 2) {
      const linkedUnit = COURSE_UNITS.find(u => u.kind === 'repertoire' && u.repertoireId === session.pieceId) || null;
      const syntheticTake = { _profileId: pid, _profileRecorded: false, noteCount: userNotes };
      recordTakeOnceIntoActiveProfile(syntheticTake, result.review, {
        profileId: pid,
        source: 'repertoire',
        pieceId: session.pieceId,
        skipUnitMastery: !linkedUnit,
        unitId: linkedUnit ? linkedUnit.id : null,
      });
      onPiecePassCompleted(result.stats.cleanPass, result.stats, result.review, pid);
    } else {
      state.repLiveStatus = 'Flow pass ended — play at least 2 notes along with the Waterfall to log Groove & Smoothness into your Skill Profile.';
      renderRepertoirePanel();
    }
  }

  function onPiecePassCompleted(isClean, stats, flowReview, sessionProfileId = null) {
    const piece = getActiveRepertoirePiece();
    const pid = sessionProfileId || getEffectiveProfileId();
    const passKey = getRepPassKey(piece, pid);
    stopPiecePlayback(true);

    let fadeUpgradeNote = '';
    if (isClean && passKey) {
      const nextCount = Number(state.repPassCounts[passKey] || 0) + 1;
      state.repPassCounts[passKey] = nextCount;
      const nextCue = resolveNextCueMode(state.cueFadingMode, nextCount);
      if (nextCue !== state.cueFadingMode) {
        state.cueFadingMode = nextCue;
        fadeUpgradeNote = nextCue === 'ghost'
          ? ' ✨ Key Guides dimmed to Faint!'
          : (nextCue === 'memory' ? ' 🧠 Key Guides set to Off for a Memory Pass!' : '');
      }
      const linkedUnit = COURSE_UNITS.find(u => u.kind === 'repertoire' && u.repertoireId === piece?.id) || null;
      if (linkedUnit) {
        const prof = getActiveSkillProfile(pid);
        if (pid === 'adult') state.completedDays.add(linkedUnit.day);
        const existingMastery = prof.unitMastery[linkedUnit.id];
        const prevAttempts = existingMastery?.attempts || 0;
        prof.unitMastery[linkedUnit.id] = {
          status: 'done',
          bestScore: Math.max(existingMastery?.bestScore || 0, flowReview?.scores?.groove || stats?.accuracy || 92),
          attempts: flowReview ? Math.max(1, prevAttempts) : (prevAttempts + 1),
          lastSeenMs: Date.now(),
          nextReviewMs: Date.now() + 5 * 24 * 3600 * 1000,
        };
      }
      persist();
    }

    const acc = stats?.pitchAccuracy !== undefined ? stats.pitchAccuracy : (stats?.accuracy ?? 100);
    const grooveTxt = flowReview?.scores?.groove !== undefined ? ` · Groove ${flowReview.scores.groove}% (Skill Profile updated!)` : '';
    state.repLiveStatus = `🎉 Pass complete (${acc}% accuracy${grooveTxt})!${fadeUpgradeNote}`;
    applyCueFadingVisuals();
    renderCoachTab();
  }

  async function handleMidiFileUpload(file) {
    if (!file) return;
    state.repError = '';
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseStandardMidiFile(buf, file.name || 'Imported MIDI');
      openPieceInStudio(parsed, {
        status: `✓ Loaded "${parsed.title}" (${parsed.notes.length} notes, ${parsed.totalBars} bars, ${parsed.bpm} BPM). Tap ▶ Practice!`,
      });
    } catch (err) {
      state.repError = `Could not parse MIDI file: ${err?.message || 'Invalid .mid format'}`;
      renderRepertoirePanel();
    }
  }

  function checkLiveTechniqueValidators(spec) {
    // Gracefully pass through when playing via on-screen touch/QWERTY (no MIDI velocity/pedal hardware)
    if (state.midiCount === 0 || state.lastNoteSource !== 'midi') {
      return { ok: true, hint: '' };
    }

    if (spec.requirePedalLift) {
      const now = Date.now();
      const recentLift = state.lastPedalLiftMs >= state.lessonStepStartMs && (now - state.lastPedalLiftMs) <= 2200;
      if (!recentLift) {
        return {
          ok: false,
          hint: 'Nice chord! Now do a crisp sustain pedal lift-and-catch so the new harmony blooms with crystal-clear air.',
        };
      }
    }

    if (spec.requireLhSoft) {
      const active = [...state.activeNotes].sort((a, b) => a - b);
      const low = active.filter(m => m < 55).map(m => state.activeVelocities.get(m) || 80);
      const high = active.filter(m => m >= 55).map(m => state.activeVelocities.get(m) || 80);
      if (low.length === 0 || high.length === 0) {
        return {
          ok: false,
          hint: 'Add a soft left-hand bass note (below G3) under your singing right-hand chord!',
        };
      }
      const avgLow = low.reduce((a, b) => a + b, 0) / low.length;
      const avgHigh = high.reduce((a, b) => a + b, 0) / high.length;
      if (avgLow > avgHigh - 6) {
        return {
          ok: false,
          hint: 'Right notes! Now let the low bass whisper like velvet while the upper chord sings brighter above it.',
        };
      }
    }

    if (spec.requireTopVoiceLoud) {
      const active = [...state.activeNotes].sort((a, b) => a - b);
      if (active.length >= 3) {
        const topMidi = active[active.length - 1];
        const topVel = state.activeVelocities.get(topMidi) || 80;
        const upperInner = active.slice(0, -1).filter(m => m >= topMidi - 12);
        const innerNotes = upperInner.length ? upperInner : active.slice(0, -1);
        const innerVels = innerNotes.map(m => state.activeVelocities.get(m) || 80);
        const innerAvg = innerVels.reduce((a, b) => a + b, 0) / innerVels.length;
        if (topVel < innerAvg + 4) {
          return {
            ok: false,
            hint: 'Great voicing! Let the highest note ring brighter like a silver bell above the softer inner tones.',
          };
        }
      }
    }

    if (Number.isFinite(spec.maxVelocity) && spec.maxVelocity > 0) {
      const vels = [...state.activeNotes].map(m => state.activeVelocities.get(m) || 70);
      if (vels.length) {
        const avgVel = vels.reduce((a, b) => a + b, 0) / vels.length;
        if (avgVel > spec.maxVelocity) {
          return {
            ok: false,
            hint: 'Right chord! Now try landing a little softer and calmer so the notes bloom gently.',
          };
        }
      }
    }

    return { ok: true, hint: '' };
  }

  function formatBassMismatchHint(lesson, targetLabel, missingBassPc) {
    const flat = useFlats(lesson?.key?.root ?? 0, lesson?.key?.mode ?? 'maj');
    const bassName = pcName(missingBassPc, flat);
    return `Almost! Put ${bassName} in the bass (lowest note) for ${targetLabel}.`;
  }

  function markUnitMastered(lesson, bestScore = 96) {
    if (!lesson) return;
    if (state.activeProfile === 'adult') state.completedDays.add(lesson.day);
    const profile = getActiveSkillProfile(state.activeProfile);
    profile.unitMastery[lesson.id] = {
      status: 'done',
      bestScore: Math.max(profile.unitMastery[lesson.id]?.bestScore || 0, bestScore),
      attempts: (profile.unitMastery[lesson.id]?.attempts || 0) + 1,
      lastSeenMs: Date.now(),
      nextReviewMs: Date.now() + 7 * 24 * 3600 * 1000,
    };
    persist();
  }

  function checkTransferTargetMatch(lesson) {
    const tc = lesson?.transferChallenge;
    const targets = tc?.targets || [];
    if (!targets.length || state.transferStepIdx >= targets.length) return;
    if (!state.activeNotes.size) return;

    const target = targets[state.transferStepIdx];
    const now = Date.now();
    if (state.transferWaitingRelease) {
      if ((now - state.transferLastMatchMs) < 120) return;
      const prevT = state.transferLastMatchedTarget;
      const stillMatchesPrev = prevT
        ? matchTargetNotes(
            state.activeNotes,
            prevT.targetChord || null,
            prevT.targetNotes || null,
            {
              requireBassPc: prevT.requireBassPc,
              allowShell: prevT.allowShell,
            }
          ).matched
        : true;
      if (stillMatchesPrev) {
        const isDistinctTarget = !!prevT && (
          (target.targetChord || '') !== (prevT.targetChord || '')
          || (target.requireBassPc ?? null) !== (prevT.requireBassPc ?? null)
          || !!target.allowShell !== !!prevT.allowShell
          || (target.targetNotes || []).join(',') !== (prevT.targetNotes || []).join(',')
        );
        const hasNewNote = state.transferLastMatchedNotes
          ? [...state.activeNotes].some(n => !state.transferLastMatchedNotes.has(n))
          : false;
        const matchesNext = isDistinctTarget && hasNewNote && matchTargetNotes(
          state.activeNotes,
          target.targetChord || null,
          target.targetNotes || null,
          {
            requireBassPc: target.requireBassPc,
            allowShell: target.allowShell,
          }
        ).matched;
        if (!matchesNext) return;
      }
      state.transferWaitingRelease = false;
      state.transferLastMatchedTarget = null;
      state.transferLastMatchedNotes = null;
    }

    const matchRes = matchTargetNotes(
      state.activeNotes,
      target.targetChord || null,
      target.targetNotes || null,
      {
        requireBassPc: target.requireBassPc,
        allowShell: target.allowShell,
      }
    );

    if (!matchRes.matched) {
      if (matchRes.reason === 'bass_mismatch' && Number.isInteger(matchRes.missingBassPc)) {
        state.transferStatusMsg = formatBassMismatchHint(lesson, target.label || target.targetChord || 'this chord', matchRes.missingBassPc);
        renderLessonsPane();
      }
      return;
    }

    // CRITICAL: check requirePedalLift STRICTLY per-target (never OR tc.requirePedalLift onto targets[0])
    const techSpec = {
      requirePedalLift: !!target.requirePedalLift,
      requireLhSoft: !!(target.requireLhSoft || tc.requireLhSoft),
      requireTopVoiceLoud: !!(target.requireTopVoiceLoud || tc.requireTopVoiceLoud),
      maxVelocity: target.maxVelocity || tc.maxVelocity || null,
    };
    const tech = checkLiveTechniqueValidators(techSpec);
    if (!tech.ok) {
      state.transferStatusMsg = tech.hint;
      renderLessonsPane();
      return;
    }

    state.transferLastMatchMs = now;
    state.transferStepIdx += 1;
    state.transferStatusMsg = '';
    resetLessonStepTiming();

    if (state.latch) {
      state.activeNotes.clear();
      state.activeVelocities.clear();
      state.transferWaitingRelease = false;
      state.transferLastMatchedTarget = null;
      state.transferLastMatchedNotes = null;
    } else {
      state.transferWaitingRelease = true;
      state.transferLastMatchedTarget = target;
      state.transferLastMatchedNotes = new Set(state.activeNotes);
    }

    if (state.transferStepIdx >= targets.length) {
      markUnitMastered(lesson, 96);
      sound.playSequence([[60, 64, 67], [64, 67, 72]], 180);
      renderCoachTab();
      updatePianoVisuals();
      return;
    }

    renderLessonsPane();
    updatePianoVisuals();
  }

  function checkLessonStepMatch() {
    if (lessonAdvanceLock) return;
    const lesson = COURSE_UNITS[state.currentDay - 1];
    if (!lesson) return;

    if (state.courseLessonPhase === 'apply') {
      checkTransferTargetMatch(lesson);
      return;
    }
    if (state.courseLessonPhase !== 'play') return;

    const step = lesson.steps?.[state.lessonStepIdx];
    if (!step) return;

    const matchRes = matchTargetNotes(
      state.activeNotes,
      step.targetChord || null,
      step.targetNotes || null,
      {
        requireBassPc: step.requireBassPc,
        allowShell: step.allowShell,
      }
    );

    if (!matchRes.matched) {
      if (matchRes.reason === 'bass_mismatch' && Number.isInteger(matchRes.missingBassPc)) {
        const hint = formatBassMismatchHint(lesson, step.targetChord || 'this chord', matchRes.missingBassPc);
        state.lessonBanner = hint;
        const bannerEl = $('lessonBanner');
        if (bannerEl) {
          bannerEl.textContent = hint;
          bannerEl.classList.remove('hidden');
        }
      }
      return;
    }

    const tech = checkLiveTechniqueValidators(step);
    if (!tech.ok) {
      state.lessonBanner = tech.hint;
      const bannerEl = $('lessonBanner');
      if (bannerEl) {
        bannerEl.textContent = tech.hint;
        bannerEl.classList.remove('hidden');
      }
      return;
    }

    clearLessonAdvanceTimer();
    lessonAdvanceLock = true;
    const matchedStepIdx = state.lessonStepIdx;
    const isLast = matchedStepIdx >= lesson.steps.length - 1;
    if (isLast) {
      const profile = getActiveSkillProfile(state.activeProfile);
      if (profile.unitMastery[lesson.id]?.status !== 'done') {
        profile.unitMastery[lesson.id] = {
          status: 'in_progress',
          bestScore: profile.unitMastery[lesson.id]?.bestScore || null,
          attempts: (profile.unitMastery[lesson.id]?.attempts || 0) + 1,
          lastSeenMs: Date.now(),
          nextReviewMs: profile.unitMastery[lesson.id]?.nextReviewMs || 0,
        };
        persist();
      }
      state.lessonBanner = '✓ All guided steps complete! Opening ★ Apply It…';
      renderCoachTab();
      lessonAdvanceTimer = setTimeout(() => {
        lessonAdvanceTimer = null;
        if (
          state.tab !== 'coach'
          || state.courseSubTab !== 'lessons'
          || state.courseLessonView !== 'studio'
          || state.courseLessonPhase !== 'play'
          || state.currentDay !== lesson.day
          || state.lessonStepIdx !== matchedStepIdx
        ) {
          lessonAdvanceLock = false;
          return;
        }
        state.courseLessonPhase = 'apply';
        state.transferStepIdx = 0;
        state.transferShowKeys = !!lesson.transferChallenge?.defaultShowKeys;
        state.transferLastMatchMs = 0;
        state.transferWaitingRelease = false;
        state.transferLastMatchedTarget = null;
        state.transferLastMatchedNotes = null;
        state.transferStatusMsg = '';
        state.lessonBanner = '';
        resetLessonStepTiming();
        if (state.latch) {
          state.activeNotes.clear();
          state.activeVelocities.clear();
        }
        lessonAdvanceLock = false;
        renderCoachTab();
        updatePianoVisuals();
        window.scrollTo(0, 0);
      }, 620);
    } else {
      state.lessonBanner = `✓ Nailed it! Moving to Step ${matchedStepIdx + 2}…`;
      renderCoachTab();
      lessonAdvanceTimer = setTimeout(() => {
        lessonAdvanceTimer = null;
        if (
          state.tab !== 'coach'
          || state.courseSubTab !== 'lessons'
          || state.courseLessonView !== 'studio'
          || state.courseLessonPhase !== 'play'
          || state.currentDay !== lesson.day
          || state.lessonStepIdx !== matchedStepIdx
        ) {
          lessonAdvanceLock = false;
          return;
        }
        state.lessonStepIdx++;
        resetLessonStepTiming();
        state.lessonBanner = '';
        if (state.latch) {
          state.activeNotes.clear();
          state.activeVelocities.clear();
        }
        lessonAdvanceLock = false;
        renderCoachTab();
        updatePianoVisuals();
      }, 620);
    }
  }

  // ==========================================================================
  // TAB 2: CHORD SHEET UPLOADER & 4-STAGE SONG LESSON BUILDER
  // ==========================================================================
  function renderSongTab() {
    const editorPanel = $('songEditorPanel');
    editorPanel.classList.toggle('hidden', !state.songEditorOpen);
    $('toggleEditorBtn').textContent = state.songEditorOpen ? 'Close ▴' : 'Change Song / Paste ▾';

    // Populate Library dropdown & Saved Songs chips
    const savedWrap = $('savedSongsRow');
    savedWrap.innerHTML = '';
    if (state.savedSongs.length) {
      savedWrap.classList.remove('hidden');
      state.savedSongs.forEach(s => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'px-2.5 py-1 rounded-md text-xs border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] cursor-pointer';
        chip.textContent = `★ ${s.title}`;
        chip.addEventListener('click', () => {
          stopArrangedSong();
          stopPiecePlayback();
          state.activeSong = s;
          state.songOriginalChordPro = s.originalChordPro || simplifySongForLevel(s, 'original').chordPro;
          state.songOriginalMeta = {
            title: s.title,
            artist: s.artist || '',
            bpm: s.bpm || 96,
            beatsPerMeasure: s.beatsPerMeasure || 4,
            source: s.source || 'saved',
          };
          state.songSimplifyLevel = 'original';
          state.songSimplifyStatus = '';
          state.songStage = 'palette';
          state.songBarIdx = 0;
          state.songPaletteDone.clear();
          state.songEditorOpen = false;
          renderSongTab();
        });
        savedWrap.appendChild(chip);
      });
    } else {
      savedWrap.classList.add('hidden');
    }

    const song = state.activeSong;
    if (!song) return;

    $('songHeaderTitle').textContent = song.title;
    $('songHeaderMeta').textContent = `${song.artist ? song.artist + ' · ' : ''}Key: ${song.keyLabel} · ${song.palette.length} Chords · ${song.bars.length} Bars`;

    // Sync Level-Matched Song Simplifier controls
    const simplifySel = $('songLevelSimplifySelect');
    if (simplifySel) simplifySel.value = state.songSimplifyLevel || 'original';
    const restoreBtn = $('songRestoreOriginalBtn');
    const isSimplifiedActive = state.songSimplifyLevel !== 'original';
    if (restoreBtn) restoreBtn.classList.toggle('hidden', !isSimplifiedActive);
    const simplifyBadge = $('songSimplifyBadge');
    if (simplifyBadge) {
      if (state.songSimplifyStatus) {
        simplifyBadge.textContent = state.songSimplifyStatus;
        simplifyBadge.classList.remove('hidden');
      } else {
        simplifyBadge.textContent = '';
        simplifyBadge.classList.add('hidden');
      }
    }

    document.querySelectorAll('.song-stage-btn').forEach(b => {
      const active = b.dataset.stage === state.songStage;
      b.dataset.active = active ? 'true' : 'false';
    });

    ['palette', 'why', 'drills', 'play'].forEach(st => {
      $(`song-stage-${st}`).classList.toggle('hidden', st !== state.songStage);
    });

    if (state.songStage === 'palette') renderSongPalette(song);
    else if (state.songStage === 'why') renderSongWhy(song);
    else if (state.songStage === 'drills') renderSongDrills(song);
    else if (state.songStage === 'play') renderSongPlayThrough(song);
  }

  function renderSongPalette(song) {
    const grid = $('songPaletteGrid');
    grid.innerHTML = '';
    song.palette.forEach(ch => {
      const done = state.songPaletteDone.has(ch.baseSymbol);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `text-left p-3 rounded-lg border transition-colors cursor-pointer space-y-1 ${
        done
          ? 'bg-[var(--card)] border-[var(--success)]'
          : 'bg-[var(--card)] border-[var(--card-border)]'
      }`;
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-base font-bold text-[var(--foreground)]">${done ? '✓ ' : ''}${ch.baseSymbol}</span>
          <span class="text-xs font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--card-border)] text-[var(--primary)]">${state.plainOnly ? ch.job : `${ch.roman} · ${ch.job}`}</span>
        </div>
        <div class="text-xs text-[var(--muted-foreground)] leading-snug">${ch.plain}</div>
        <div class="text-xs font-mono text-[var(--foreground)] opacity-80">Keys: ${ch.notes.map(n => midiName(n, (ch.q.startsWith('m') && !ch.q.startsWith('maj')) ? [0, 2, 5, 7, 10, 3, 8, 1].includes(ch.root) : FLAT_MAJ_KEYS.has(ch.root))).join(' · ')}</div>
      `;
      card.addEventListener('click', () => {
        setHints([], ch.notes);
        sound.playChord(ch.notes);
      });
      grid.appendChild(card);
    });
    if (song.palette.length && !state.hintMove.size && !state.hintCommon.size) {
      setHints([], song.palette[0].notes);
    }
  }

  function renderSongWhy(song) {
    const links = analyzeSongTheoryLinks(song, COURSE_UNITS);
    renderTheoryUnitChips($('songWhyTheoryLinks'), links, (c) => ({
      kind: 'song',
      title: song.title,
      stage: 'why',
      barIdx: state.songBarIdx,
      label: song.title,
      why: c.why,
    }));
    const list = $('songInsightsList');
    list.innerHTML = '';
    song.insights.forEach(item => {
      const div = document.createElement('div');
      div.className = 'p-3 rounded-lg bg-[var(--card)] border border-[var(--card-border)] space-y-1';
      div.innerHTML = `
        <div class="text-sm font-semibold text-[var(--foreground)]">${item.title}</div>
        <p class="text-xs text-[var(--muted-foreground)] leading-relaxed">${item.text}</p>
      `;
      list.appendChild(div);
    });
    setHints([], []);
  }

  function renderSongDrills(song) {
    const wrap = $('songDrillsList');
    wrap.innerHTML = '';
    if (!song.drills.length) {
      wrap.innerHTML = '<p class="text-xs text-[var(--muted-foreground)]">No tricky transitions found — this song has super smooth chord moves!</p>';
      return;
    }

    song.drills.forEach((d, idx) => {
      const isCurrent = idx === state.activeDrillIdx;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `text-left p-3 rounded-lg border transition-colors cursor-pointer space-y-1 ${
        isCurrent
          ? 'bg-[var(--card)] border-[var(--primary)]'
          : 'bg-[var(--card)] border-[var(--card-border)]'
      }`;
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-bold text-[var(--foreground)]">${d.from.baseSymbol} → ${d.to.baseSymbol}</span>
          <span class="text-xs font-mono text-[var(--primary)]">${isCurrent ? `Active · ${state.drillReps} reps` : 'Drill'}</span>
        </div>
        <p class="text-xs text-[var(--muted-foreground)]">${d.why}</p>
        <div class="text-xs font-mono text-[var(--foreground)] opacity-85">${d.hint}</div>
      `;
      card.addEventListener('click', () => {
        state.activeDrillIdx = idx;
        state.drillPhase = 0;
        state.drillReps = 0;
        state.activeNotes.clear();
        renderSongDrills(song);
        sound.playSequence([d.from.voicing.notes, d.to.voicing.notes], 780);
      });
      wrap.appendChild(card);
    });

    const active = song.drills[state.activeDrillIdx];
    if (active) {
      const fromNotes = active.from.voicing.notes;
      const toNotes = active.to.voicing.notes;
      const target = state.drillPhase === 0 ? active.from : active.to;
      $('drillActivePrompt').textContent = `Now play: ${target.baseSymbol} (${state.drillPhase === 0 ? 'Chord A' : 'Chord B'} of ${active.from.baseSymbol} → ${active.to.baseSymbol}) · ${state.drillReps} smooth reps`;
      if (state.drillPhase === 0) {
        setHints([], fromNotes);
      } else {
        const prevSet = new Set(fromNotes);
        setHints(toNotes.filter(n => prevSet.has(n)), toNotes.filter(n => !prevSet.has(n)));
      }
    }
  }

  function renderSongSheetMusic(song) {
    syncSongViewButtons();
    syncTheoryToggleButtons();
    const cueBtn = $('songCueFadeBadge');
    if (cueBtn) {
      const cueLabels = { full: 'Guides: Full', ghost: 'Guides: Ghost', memory: 'Guides: Memory' };
      cueBtn.textContent = cueLabels[state.cueFadingMode] || 'Guides: Full';
      cueBtn.classList.toggle('border-[var(--warning)]', state.cueFadingMode === 'memory');
      cueBtn.classList.toggle('text-[var(--warning)]', state.cueFadingMode === 'memory');
      cueBtn.classList.toggle('border-[var(--card-border)]', state.cueFadingMode !== 'memory');
      cueBtn.classList.toggle('text-[var(--primary)]', state.cueFadingMode !== 'memory');
    }

    if (song) {
      const links = analyzeSongTheoryLinks(song, COURSE_UNITS);
      renderTheoryUnitChips($('songPlayTheoryLinks'), links, (c) => ({
        kind: 'song',
        title: song.title,
        stage: 'play',
        barIdx: state.songBarIdx,
        label: song.title,
        why: c.why,
      }));
    }

    const wrap = $('songSheetMusicWrap');
    const body = $('songSheetMusicBody');
    if (!wrap || !body || !song) return;
    if (state.songPlayView !== 'sheet') return;

    const barsSig = (song.bars || []).map(b => `${b.symbol}:${b.beats || ''}`).join(',');
    const cacheKey = `${song.title}|${song.bars?.length || 0}|${state.songStyle}|${state.cueFadingMode}|${state.showTheoryOverlay ? 1 : 0}|${barsSig}`;
    if (state.songSheetCacheKey !== cacheKey || !body.innerHTML || !state.songSheetScore) {
      const arr = arrangeSongForPiano(song, { startBar: 0, style: state.songStyle, speed: 1.0 });
      const score = buildSheetScoreFromSong(song, arr);
      state.songSheetScore = score;
      state.songSheetCacheKey = cacheKey;
      delete body.dataset.lastScrolledSystem;

      const metaEl = $('songSheetMeta');
      if (metaEl) {
        const styleLbl = arr.signature ? 'Signature Arrangement' : `${arr.style.charAt(0).toUpperCase()}${arr.style.slice(1)} Arrangement`;
        const keyLbl = typeof song.key === 'string' ? song.key : (song.key?.label || 'C Major');
        metaEl.textContent = `${styleLbl} · ${keyLbl} · ${score.beatsPerMeasure}/4 · ${score.totalBars} bars`;
      }
      body.innerHTML = renderGrandStaffSvg(score, {
        startBar: 1,
        endBar: score.totalBars,
        barsPerSystem: 4,
        hand: 'both',
        cueMode: state.cueFadingMode,
        showTheory: state.showTheoryOverlay,
      });
    }

    const marker = state.songSheetScore?.chordMarkers?.[state.songBarIdx] || null;
    updateGrandStaffCursor(body, {
      activeBeat: marker ? marker.beat : null,
      activeBar: marker ? marker.bar : null,
      hand: 'both',
      cueMode: state.cueFadingMode,
    });
  }

  function renderSongPlayThrough(song) {
    renderSongSheetMusic(song);
    const barsWrap = $('songPlayBars');
    barsWrap.innerHTML = '';

    let lastSection = '';
    song.bars.forEach((bar, idx) => {
      if (bar.section && bar.section !== lastSection) {
        lastSection = bar.section;
        const secLbl = document.createElement('div');
        secLbl.className = 'w-full text-xs font-semibold text-[var(--muted-foreground)] pt-1';
        secLbl.textContent = bar.section;
        barsWrap.appendChild(secLbl);
      }
      const isCur = idx === state.songBarIdx;
      const isDone = idx < state.songBarIdx;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `px-3 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
        isCur
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent font-bold'
          : isDone
          ? 'bg-[var(--card)] text-[var(--success)] border-[var(--success)]'
          : 'bg-[var(--card)] text-[var(--foreground)] border-[var(--card-border)]'
      }`;
      const bCount = bar.beats || song.beatsPerMeasure || 4;
      const beatBadge = bCount !== (song.beatsPerMeasure || 4)
        ? `<span class="ml-1 text-[10px] font-mono opacity-65">${bCount}b</span>`
        : '';
      const romanBadge = state.showTheoryOverlay && bar.roman
        ? `<span class="ml-1.5 text-[10px] font-mono ${isCur ? 'opacity-90' : 'text-[var(--warning)]'}">${escapeHtml(bar.roman)}</span>`
        : '';
      b.innerHTML = `
        <div class="text-sm font-mono leading-tight">${isDone ? '✓ ' : ''}${escapeHtml(bar.symbol)}${romanBadge}${beatBadge}</div>
        ${bar.lyric ? `<div class="text-xs opacity-75 truncate max-w-[140px]">${escapeHtml(bar.lyric)}</div>` : ''}
      `;
      b.addEventListener('click', () => {
        state.songBarIdx = idx;
        sound.playChord(bar.voicing.notes);
        renderSongPlayThrough(song);
      });
      barsWrap.appendChild(b);
    });

    const cur = song.bars[state.songBarIdx];
    if (cur) {
      const curBeats = cur.beats || song.beatsPerMeasure || 4;
      $('songBarWhy').textContent = `Chord ${state.songBarIdx + 1} (${cur.symbol} · ${curBeats} beat${curBeats === 1 ? '' : 's'} · ${state.plainOnly ? cur.job.job : cur.roman}): ${cur.explanation.plain}  [${cur.voicing.hint}]`;
      if (state.songShowHint) {
        setHints(cur.voicing.common, cur.voicing.moved);
      } else {
        setHints([], []);
      }
    }
  }

  let songAdvanceLock = false;
  function checkSongPracticeMatch() {
    const song = state.activeSong;
    if (!song || songAdvanceLock) return;

    if (state.songStage === 'palette') {
      for (const ch of song.palette) {
        if (notesMatchTarget(state.activeNotes, ch.baseSymbol)) {
          if (!state.songPaletteDone.has(ch.baseSymbol)) {
            state.songPaletteDone.add(ch.baseSymbol);
            renderSongPalette(song);
          }
        }
      }
    } else if (state.songStage === 'drills') {
      const active = song.drills[state.activeDrillIdx];
      if (!active) return;
      const target = state.drillPhase === 0 ? active.from : active.to;
      if (notesMatchTarget(state.activeNotes, target.baseSymbol)) {
        songAdvanceLock = true;
        setTimeout(() => {
          if (state.drillPhase === 1) state.drillReps++;
          state.drillPhase = state.drillPhase === 0 ? 1 : 0;
          if (state.latch) state.activeNotes.clear();
          songAdvanceLock = false;
          renderSongDrills(song);
          updatePianoVisuals();
        }, 420);
      }
    } else if (state.songStage === 'play') {
      const cur = song.bars[state.songBarIdx];
      if (!cur) return;
      if (notesMatchTarget(state.activeNotes, cur.baseSymbol)) {
        songAdvanceLock = true;
        setTimeout(() => {
          state.songBarIdx = (state.songBarIdx + 1) % song.bars.length;
          if (state.latch) state.activeNotes.clear();
          songAdvanceLock = false;
          renderSongPlayThrough(song);
          updatePianoVisuals();
        }, 420);
      }
    }
  }

  // ==========================================================================
  // TAB 3: MP3 / AUDIO ANALYZER & YOUTUBE / SPOTIFY LINK UNDERSTANDING
  // ==========================================================================
  async function analyzeAudioFile(fileOrBuffer, displayTitle) {
    const status = $('audioAnalyzeStatus');
    status.textContent = `Analyzing "${displayTitle}" (computing chromagram, key & chords)…`;
    status.classList.remove('hidden');

    try {
      const arrayBuf = fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer();
      // Create blob URL for playback
      if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
      const blob = fileOrBuffer instanceof Blob ? fileOrBuffer : new Blob([arrayBuf], { type: 'audio/wav' });
      state.audioUrl = URL.createObjectURL(blob);

      // Decode audio via OfflineAudioContext / AudioContext
      const AC = window.AudioContext || window.webkitAudioContext;
      const decodeCtx = new AC();
      const audioBuf = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
      // Mix down to mono
      const len = audioBuf.length;
      const mono = new Float32Array(len);
      const numCh = audioBuf.numberOfChannels;
      for (let c = 0; c < numCh; c++) {
        const chData = audioBuf.getChannelData(c);
        for (let i = 0; i < len; i++) mono[i] += chData[i] / numCh;
      }
      if (decodeCtx.close) decodeCtx.close().catch(() => {});

      const analysis = analyzePcmAudio(mono, audioBuf.sampleRate);
      state.audioAnalysis = { ...analysis, title: displayTitle };
      state.audioActiveSegIdx = -1;

      if (state.audioEl) {
        state.audioEl.pause();
      }
      state.audioEl = new Audio(state.audioUrl);
      state.audioEl.preservesPitch = true;
      state.audioEl.playbackRate = state.audioSpeed;
      state.audioEl.onended = () => {
        state.audioPlaying = false;
        $('audioPlayBtn').textContent = '▶ Play Track';
        cancelAnimationFrame(state.audioAnimId);
      };

      status.textContent = `Done! Detected Key: ${analysis.keyLabel} · ~${analysis.bpm} BPM · ${analysis.segments.length} chord sections.`;
      renderAudioResult();
    } catch (err) {
      status.textContent = `Could not decode audio: ${err.message}. Try an MP3, WAV, or M4A file.`;
    }
  }

  function renderAudioResult() {
    const box = $('audioResultBox');
    const a = state.audioAnalysis;
    if (!a) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    $('audioResultTitle').textContent = a.title;
    $('audioResultStats').textContent = `Key: ${a.keyLabel} · ~${a.bpm} BPM · ${a.duration}s · ${a.segments.length} detected chords`;

    drawWaveformCanvas();

    const chips = $('audioChordChips');
    chips.innerHTML = '';
    a.segments.forEach((seg, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.segIdx = idx;
      const active = idx === state.audioActiveSegIdx;
      btn.className = `px-2.5 py-1 rounded-md border font-mono text-xs transition-colors cursor-pointer ${
        active
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent font-bold'
          : 'bg-[var(--card)] text-[var(--foreground)] border-[var(--card-border)]'
      }`;
      btn.textContent = `${seg.symbol} (${seg.start.toFixed(1)}s)`;
      btn.title = 'Click to seek & hear, double-click to edit chord symbol';
      btn.addEventListener('click', () => {
        if (state.audioEl) {
          state.audioEl.currentTime = seg.start;
          state.audioActiveSegIdx = idx;
          highlightAudioSegment(idx);
          drawWaveformCanvas();
        }
        const vo = buildVoicing(seg.root, seg.q, 0);
        setHints([], vo);
        if (!state.audioPlaying) sound.playChord(vo);
      });
      btn.addEventListener('dblclick', () => {
        const edited = prompt(`Edit chord at ${seg.start.toFixed(1)}s (e.g. Cmaj7, Am7, Fm):`, seg.symbol);
        if (edited) {
          const parsed = parseChordSymbol(edited);
          if (parsed) {
            a.segments[idx] = { ...parsed, start: seg.start, end: seg.end };
            renderAudioResult();
          }
        }
      });
      chips.appendChild(btn);
    });
  }

  function highlightAudioSegment(idx) {
    document.querySelectorAll('#audioChordChips button').forEach(b => {
      const active = parseInt(b.dataset.segIdx, 10) === idx;
      b.classList.toggle('bg-[var(--primary)]', active);
      b.classList.toggle('text-[var(--primary-foreground)]', active);
      b.classList.toggle('font-bold', active);
      b.classList.toggle('bg-[var(--card)]', !active);
    });
    const seg = state.audioAnalysis?.segments[idx];
    if (seg) {
      const vo = buildVoicing(seg.root, seg.q, 0);
      setHints([], vo);
    }
  }

  function drawWaveformCanvas() {
    const canvas = $('waveformCanvas');
    const a = state.audioAnalysis;
    if (!canvas || !a) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(280, rect.width || 600);
    const h = 76;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const styles = getComputedStyle(document.documentElement);
    const primary = styles.getPropertyValue('--primary').trim() || '#2563eb';
    const muted = styles.getPropertyValue('--muted-foreground').trim() || '#71717a';
    const cardBg = styles.getPropertyValue('--card').trim() || '#18181b';

    ctx.fillStyle = cardBg;
    ctx.fillRect(0, 0, w, h);

    // Draw chord region dividers & labels
    a.segments.forEach((seg, idx) => {
      const x1 = (seg.start / a.duration) * w;
      const x2 = (seg.end / a.duration) * w;
      ctx.fillStyle = idx === state.audioActiveSegIdx ? primary + '33' : (idx % 2 === 0 ? 'rgba(128,128,128,0.06)' : 'transparent');
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
      ctx.fillStyle = idx === state.audioActiveSegIdx ? primary : muted;
      ctx.font = '600 11px ui-monospace, monospace';
      if (x2 - x1 > 22) ctx.fillText(seg.symbol, x1 + 4, 14);
    });

    // Draw waveform bars
    const peaks = a.peaks || [];
    const barW = w / Math.max(1, peaks.length);
    const curRatio = state.audioEl && a.duration ? state.audioEl.currentTime / a.duration : 0;
    peaks.forEach((p, i) => {
      const x = i * barW;
      const barH = Math.max(3, p * (h - 24));
      const y = 20 + ((h - 24) - barH) / 2;
      ctx.fillStyle = (i / peaks.length) <= curRatio ? primary : muted + '88';
      ctx.fillRect(x, y, Math.max(1.5, barW - 1), barH);
    });

    // Playhead
    if (curRatio > 0) {
      const px = curRatio * w;
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
  }

  function tickAudioPlayback() {
    if (!state.audioPlaying || !state.audioEl || !state.audioAnalysis) return;
    const t = state.audioEl.currentTime;
    const idx = state.audioAnalysis.segments.findIndex(s => t >= s.start && t <= s.end);
    if (idx !== -1 && idx !== state.audioActiveSegIdx) {
      state.audioActiveSegIdx = idx;
      highlightAudioSegment(idx);
    }
    drawWaveformCanvas();
    state.audioAnimId = requestAnimationFrame(tickAudioPlayback);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderAiSongResultCard(out, { lesson, sheetText, coachNote, badgeText, sources = [] }) {
    const chordsList = lesson.palette.slice(0, 8).map(c => c.baseSymbol).join(' · ');
    const sourcesHtml = sources.length
      ? `<div class="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-[var(--muted-foreground)]">
          <span>Sources:</span>
          ${sources.map(s => `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer" class="underline text-[var(--primary)]">${escapeHtml(s.title).slice(0, 38)}</a>`).join(' · ')}
        </div>`
      : '';
    out.classList.remove('hidden');
    out.innerHTML = `
      <div class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-sm font-bold text-[var(--foreground)]">${escapeHtml(lesson.title)}${lesson.artist ? ` — ${escapeHtml(lesson.artist)}` : ''}</span>
              ${badgeText ? `<span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] text-[var(--primary)]">${escapeHtml(badgeText)}</span>` : ''}
            </div>
            <div class="text-xs text-[var(--muted-foreground)]">${escapeHtml(lesson.keyLabel)} · ${lesson.bpm} BPM · ${lesson.bars.length} bars · ${escapeHtml(chordsList)}</div>
          </div>
          <button id="openAiSongBtn" type="button" class="px-3 py-1.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer">Open 4-Step Lesson →</button>
        </div>
        ${coachNote ? `<p class="text-xs text-[var(--muted-foreground)] leading-relaxed">${escapeHtml(coachNote.slice(0, 420))}</p>` : ''}
        ${sourcesHtml}
      </div>
    `;
    $('openAiSongBtn').addEventListener('click', () => {
      if (sheetText) $('sheetTextarea').value = sheetText;
      openGeneratedSongLesson(lesson, { rawSheet: sheetText || null });
    });
  }

  // Song Title Lookup (Offline Library first -> Gemini Helium + Google Search Grounding)
  async function analyzeLinkOrTitle() {
    const raw = $('mediaUrlInput').value.trim();
    const out = $('linkResultBox');
    if (!raw) return;

    out.classList.remove('hidden');
    out.innerHTML = `<div class="text-xs text-[var(--muted-foreground)]">Searching "${escapeHtml(raw)}"…</div>`;

    const parsed = parseMediaUrl(raw);
    let title = parsed.query || raw;
    let author = '';

    // Lightweight oEmbed metadata if someone still pastes a link
    if (parsed.oembedUrl) {
      try {
        const res = await fetch(parsed.oembedUrl);
        if (res.ok) {
          const meta = await res.json();
          title = meta.title || title;
          author = meta.author_name || '';
        }
      } catch (_) {
        // Offline or CORS blocked — continue with query text
      }
    }

    // 1. Check built-in offline Iconic Song Library first (instant, zero API cost)
    const match = matchSongInLibrary(`${title} ${author} ${raw}`);
    if (match) {
      const songParsed = parseChordSheet(match.sheet, match.title);
      const lesson = buildLessonFromSong({ ...songParsed, bpm: match.bpm, source: 'library' });
      out.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-sm font-bold text-[var(--foreground)]">Matched: ${escapeHtml(match.title)} — ${escapeHtml(match.artist)}</div>
            <div class="text-xs text-[var(--muted-foreground)]">Key: ${escapeHtml(lesson.keyLabel)} · ${lesson.bpm} BPM · Chords: ${escapeHtml(lesson.palette.map(c => c.baseSymbol).join(' · '))}</div>
          </div>
          <button id="openMatchedSongBtn" type="button" class="px-3 py-1.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer">Open 4-Step Lesson →</button>
        </div>
      `;
      $('openMatchedSongBtn').addEventListener('click', () => {
        $('sheetTextarea').value = match.sheet;
        openGeneratedSongLesson(lesson, { rawSheet: match.sheet });
      });
      return;
    }

    // 2. Gemini Helium (with Google Search Grounding) or OpenAI lookup
    let aiError = '';
    if (state.aiKey) {
      const isGemini = state.aiProvider !== 'openai';
      const label = isGemini ? 'Gemini Helium + Google Search' : 'OpenAI';
      try {
        out.innerHTML = `<div class="text-xs text-[var(--muted-foreground)]">Looking up chords for "${escapeHtml(title)}" with ${label}…</div>`;
        const meta = await callOptionalAiTutor({
          provider: state.aiProvider,
          apiKey: state.aiKey,
          useSearch: isGemini,
          thinkingLevel: 'LOW',
          returnMeta: true,
          prompt: `Look up the real original-key piano chord progression for "${title}"${author ? ` by ${author}` : ''}.
Return ONLY a clean ChordPro / bar-chart sheet in this exact format:
{title: Song Title}
{artist: Artist Name}
{key: Key e.g. F or Bb or Am}
{tempo: BPM integer}
{time: 4/4 or 3/4}
[Intro]
| Chord | Chord |
[Verse]
| Chord | Chord | Chord | Chord |
[Chorus]
| Chord | Chord | Chord | Chord |
IMPORTANT for timing: each | ... | box is ONE real measure! Put 2 chords inside one box like | C G | Am F | when each lasts 2 beats, or 1 chord like | F | when it lasts a full measure. Use accurate slash chords (like Dm/A, Bb/F) when iconic.

COACH_NOTE:
Write 2 short plain-English sentences explaining what makes this chord progression feel memorable on piano.`,
        });

        const { sheetText, coachNote } = extractChordSheetFromAiReply(meta.text);
        const aiParsed = parseChordSheet(sheetText || meta.text, title);
        if (aiParsed.bars.length >= 2) {
          const lesson = buildLessonFromSong({
            ...aiParsed,
            artist: aiParsed.artist || author,
            bpm: aiParsed.bpm || 96,
            source: meta.grounded ? 'gemini-search' : 'ai-lookup',
          });
          renderAiSongResultCard(out, {
            lesson,
            sheetText: sheetText || meta.text,
            coachNote,
            badgeText: meta.grounded ? 'Google Search Grounded' : meta.model,
            sources: meta.sources || [],
          });
          return;
        }
        aiError = 'AI responded, but no chord symbols could be parsed. Try adding the artist name (e.g. "Hey Jude Beatles").';
      } catch (err) {
        aiError = err?.message || 'Could not reach AI API.';
      }
    }

    // 3. Honest fallback / quick setup actions
    out.innerHTML = `
      <div class="space-y-2 text-xs">
        <div class="font-semibold text-[var(--foreground)]">
          ${aiError ? `Lookup hiccup: ${escapeHtml(aiError)}` : `"${escapeHtml(title)}" isn’t in the offline 17-song starter pack yet`}
        </div>
        <p class="text-[var(--muted-foreground)] leading-relaxed">
          ${state.aiKey
            ? 'Try adding the artist name, snap a photo of the chord sheet below, or listen live via mic.'
            : 'Add your Gemini Helium API key in Tools ▾ → AI Key to look up any song with Google Search grounding &amp; scan songbook photos — or use these 100% offline options:'}
        </p>
        <div class="flex flex-wrap gap-2">
          ${!state.aiKey ? '<button id="linkAddAiKeyBtn" type="button" class="px-2.5 py-1.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer">Add Gemini Key</button>' : ''}
          <button id="linkUseMicBtn" type="button" class="px-2.5 py-1.5 rounded-md border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] font-medium cursor-pointer">Listen Live via Mic</button>
          <button id="linkPasteSheetBtn" type="button" class="px-2.5 py-1.5 rounded-md border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] cursor-pointer">Paste Chords in Songs</button>
        </div>
      </div>
    `;
    const addKeyBtn = $('linkAddAiKeyBtn');
    if (addKeyBtn) addKeyBtn.addEventListener('click', () => toggleSettings(true));
    $('linkUseMicBtn').addEventListener('click', toggleMicCapture);
    $('linkPasteSheetBtn').addEventListener('click', () => {
      switchTab('sheet');
      state.songEditorOpen = true;
      renderSongTab();
      $('sheetTextarea').focus();
    });
  }

  // Photo / PDF Chord Sheet Scanner (Gemini Helium native Vision & PDF)
  async function scanChordSheetPhoto(file, { targetEl, autoOpen = false } = {}) {
    if (!file) return;
    const out = targetEl || $('linkResultBox');
    out.classList.remove('hidden');

    if (!state.aiKey) {
      out.innerHTML = `
        <div class="space-y-2 text-xs">
          <div class="font-semibold text-[var(--foreground)]">Photo &amp; PDF sheet scanning uses your Gemini Helium key</div>
          <p class="text-[var(--muted-foreground)]">Add your personal Gemini API key in <strong>Tools ▾ → AI Key</strong> (saved only in your browser) to scan piano books, lead sheets, and PDFs straight into a 4-step lesson.</p>
          <button id="photoAddKeyBtn" type="button" class="px-2.5 py-1.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer">Open AI Key Settings</button>
        </div>
      `;
      const btn = out.querySelector('#photoAddKeyBtn');
      if (btn) btn.addEventListener('click', () => toggleSettings(true));
      return;
    }

    const fallbackTitle = file.name.replace(/\.[^.]+$/, '') || 'Scanned Sheet';
    out.innerHTML = `<div class="text-xs text-[var(--muted-foreground)]">Reading "${escapeHtml(file.name)}" with Gemini Helium vision…</div>`;

    try {
      const att = await fileToInlineAttachment(file);
      const meta = await callOptionalAiTutor({
        provider: state.aiProvider,
        apiKey: state.aiKey,
        attachments: [att],
        useSearch: false,
        thinkingLevel: 'MEDIUM',
        returnMeta: true,
        prompt: `Transcribe the chord progression from this piano sheet / chord chart / PDF into clean ChordPro format so a piano student can play it bar-by-bar.
Rules:
1. Start with {title: ...}, {artist: ...} (if visible), {key: ...}, {tempo: BPM}, and {time: 4/4 or 3/4}.
2. Group into clear section headers like [Intro], [Verse], [Chorus], [Bridge].
3. Keep exact chord symbols including slash bass chords (like Dm/A, Bb/F, Ebm/Gb) and extensions (maj7, 7, sus4, dim, aug). Ignore finger numbers (1-5).
4. Preserve real measure timing! Use | C G | Am F | when 2 chords share one bar, | F | when 1 chord lasts a full bar, or [Chord:2]lyric with beat counts when lyrics are printed.

COACH_NOTE:
Write 2 short plain-English sentences highlighting the coolest chord color or hand-smoothness tip on this page.`,
      });

      const { sheetText, coachNote } = extractChordSheetFromAiReply(meta.text);
      const parsed = parseChordSheet(sheetText || meta.text, fallbackTitle);
      if (parsed.bars.length < 1) {
        out.innerHTML = `<div class="text-xs text-[var(--error)]">Could not find clear chord symbols in "${escapeHtml(file.name)}". Try a brighter, flat photo of the chord names or lead sheet.</div>`;
        return;
      }

      const finalSheet = sheetText || meta.text;
      $('sheetTextarea').value = finalSheet;
      const lesson = buildLessonFromSong({
        ...parsed,
        bpm: parsed.bpm || 96,
        source: 'photo-scan',
      });

      if (autoOpen) {
        out.classList.add('hidden');
        openGeneratedSongLesson(lesson, { rawSheet: finalSheet });
        return;
      }

      renderAiSongResultCard(out, {
        lesson,
        sheetText: finalSheet,
        coachNote,
        badgeText: 'Scanned via Vision',
      });
    } catch (err) {
      out.innerHTML = `<div class="text-xs text-[var(--error)]">Photo/PDF scan failed: ${escapeHtml(err?.message || 'network error')}</div>`;
    }
  }

  // ==========================================================================
  // GLOBAL ACOUSTIC PIANO MIC (Real Acoustic Piano Chord Listening — No MIDI!)
  // ==========================================================================
  function updateAcousticMicButtonUI() {
    const btn = $('acousticMicBtn');
    if (!btn) return;
    if (state.acousticMicRunning) {
      btn.textContent = '🎤 Live';
      btn.setAttribute('aria-pressed', 'true');
      btn.classList.add('border-[var(--success)]', 'text-[var(--success)]');
      btn.classList.remove('border-[var(--card-border)]', 'text-[var(--foreground)]');
    } else {
      btn.textContent = '🎤 Mic';
      btn.setAttribute('aria-pressed', 'false');
      btn.classList.remove('border-[var(--success)]', 'text-[var(--success)]');
      btn.classList.add('border-[var(--card-border)]', 'text-[var(--foreground)]');
    }
  }

  function stopAcousticPianoMic(clearDetectedNotes = true) {
    if (!state.acousticMicRunning && !state.acousticMicStream && !state.acousticMicCtx) return;
    state.acousticMicRunning = false;
    state.acousticLastChordSymbol = '';
    if (state.acousticMicTimer) {
      clearInterval(state.acousticMicTimer);
      state.acousticMicTimer = null;
    }
    if (state.acousticMicStream) {
      try { state.acousticMicStream.getTracks().forEach(t => t.stop()); } catch (_) {}
      state.acousticMicStream = null;
    }
    if (state.acousticMicCtx) {
      state.acousticMicCtx.close().catch(() => {});
      state.acousticMicCtx = null;
    }
    updateAcousticMicButtonUI();
    const statusEl = $('pianoStatus');
    const statusBar = $('pianoStatusBar');
    if (statusEl && statusBar && statusEl.textContent.includes('Acoustic Piano Mic')) {
      statusEl.textContent = '';
      statusBar.classList.add('hidden');
      statusBar.classList.remove('flex');
    }
    if (clearDetectedNotes && state.lastNoteSource === 'mic' && state.activeNotes.size > 0) {
      state.activeNotes.clear();
      onNotesChanged(false);
    } else if (!state.activeNotes.size) {
      const notesEl = $('liveNotesText');
      if (notesEl) notesEl.textContent = 'Tap keys or play your MIDI keyboard';
    }
  }

  async function toggleAcousticPianoMic() {
    if (state.acousticMicRunning) {
      stopAcousticPianoMic(true);
      return;
    }

    // Avoid microphone contention with MP3 tab listener, voice dictation, or Ask AI acoustic recorder
    if (state.micRunning) toggleMicCapture();
    stopVoiceDictation();
    if (state.askAiAcousticRecording) stopAskAiAcousticRecording(false);

    const statusEl = $('pianoStatus');
    const statusBar = $('pianoStatusBar');
    const notesEl = $('liveNotesText');
    const showAcousticMsg = (msg) => {
      if (notesEl) notesEl.textContent = msg;
      if (statusEl && statusBar) {
        statusEl.textContent = msg;
        statusBar.classList.remove('hidden');
        statusBar.classList.add('flex');
      }
    };

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showAcousticMsg('Microphone access is unavailable in this browser — open in Safari or Chrome.');
      return;
    }

    let stream = null;
    try {
      // Disable voice-call DSP so phones/tablets don't suppress sustained acoustic piano chords
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
      } catch (_) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
    } catch (err) {
      const name = err?.name || '';
      const msg = (name === 'NotAllowedError' || name === 'PermissionDeniedError')
        ? 'Microphone permission blocked — allow Microphone in browser settings to listen to your acoustic piano.'
        : `Could not open microphone (${name || err?.message || 'blocked'}).`;
      showAcousticMsg(msg);
      return;
    }

    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      if (ctx.state === 'suspended') await ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      try {
        analyser.fftSize = 16384;
      } catch (_) {
        analyser.fftSize = 8192;
      }
      src.connect(analyser);

      state.acousticMicStream = stream;
      state.acousticMicCtx = ctx;
      state.acousticMicRunning = true;
      state.acousticLastChordSymbol = '';
      updateAcousticMicButtonUI();
      showAcousticMsg('Acoustic Piano Mic active — play chords on your real piano! (Best with headphones or low speaker volume)');

      const timeBuf = new Float32Array(analyser.fftSize);
      const globalChroma = new Float32Array(12);
      let activeFrames = 0;
      let streakSymbol = '';
      let streakCount = 0;
      let quietFrames = 0;

      state.acousticMicTimer = setInterval(() => {
        if (!state.acousticMicRunning) return;
        // Guard against self-hearing when the app itself is playing a demo or backing loop
        const appPlayingAudio = !!(
          state.recPlaying ||
          state.songPlaying ||
          state.jamLoopPlaying ||
          state.repDemoPlaying ||
          state.audioPlaying ||
          state.askAiAcousticPlaying ||
          (state.aiDemoTimers && state.aiDemoTimers.length > 0)
        );
        if (appPlayingAudio) {
          streakSymbol = '';
          streakCount = 0;
          return;
        }

        analyser.getFloatTimeDomainData(timeBuf);
        const liveKey = activeFrames >= 6 ? estimateKeyFromChroma(globalChroma) : null;
        const res = detectChordFromPcmFrame(timeBuf, ctx.sampleRate, liveKey, 0.014);

        if (res.active) {
          quietFrames = 0;
          for (let c = 0; c < 12; c++) globalChroma[c] += res.chroma[c];
          activeFrames++;
        } else {
          quietFrames++;
          streakSymbol = '';
          streakCount = 0;
          if (quietFrames === 3 && state.lastNoteSource === 'mic' && state.activeNotes.size > 0) {
            state.acousticLastChordSymbol = '';
            state.activeNotes.clear();
            onNotesChanged(false);
          }
          return;
        }

        if (res.chord && res.chord.baseSymbol) {
          if (streakSymbol === res.chord.baseSymbol) {
            streakCount++;
          } else {
            streakSymbol = res.chord.baseSymbol;
            streakCount = 1;
          }
          if (streakCount === 2 && res.chord.baseSymbol !== state.acousticLastChordSymbol) {
            state.acousticLastChordSymbol = res.chord.baseSymbol;
            const voiced = buildVoicing(res.chord.root, res.chord.q, 0, 60);
            const bassMidi = res.chord.bass !== undefined && res.chord.bass !== res.chord.root
              ? (48 + ((res.chord.bass + 12) % 12))
              : null;
            const midis = bassMidi !== null && !voiced.includes(bassMidi)
              ? [bassMidi, ...voiced].sort((a, b) => a - b)
              : voiced;
            state.activeNotes = new Set(midis);
            state.lastNoteSource = 'mic';
            onNotesChanged(true);
            if (state.waterfallOpen) {
              midis.forEach(m => waterfall.pulseNote(m, 650, 0.85));
            }
          }
        }
      }, 140);
    } catch (err) {
      try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      stopAcousticPianoMic(false);
      showAcousticMsg(`Could not start acoustic piano listener (${err?.message || 'error'}).`);
    }
  }

  // Live Microphone Capture (linear-PCM Goertzel + bass tracking + post-stop Viterbi smoothing)
  async function toggleMicCapture() {
    if (!state.micRunning && state.acousticMicRunning) {
      stopAcousticPianoMic(true);
    }
    const btn = $('micListenBtn');
    const status = $('micStatusText');
    const liveBar = $('micLiveBar');
    const nowChordEl = $('micNowChord');
    const liveKeyEl = $('micLiveKey');
    const levelFillEl = $('micLevelFill');
    const HOP_MS = 240;

    if (state.micRunning) {
      state.micRunning = false;
      clearInterval(state.micTimer);
      state.micTimer = null;
      if (state.micStream) {
        state.micStream.getTracks().forEach(t => t.stop());
        state.micStream = null;
      }
      if (state.micCtx) {
        state.micCtx.close().catch(() => {});
        state.micCtx = null;
      }
      liveBar.classList.add('hidden');
      levelFillEl.style.width = '0%';
      btn.textContent = 'Start Mic Listener';

      if (state.micFrames.length >= 4) {
        const refined = analyzeChromaFrames(state.micFrames, HOP_MS / 1000, null, 0.01);
        if (refined.segments.length >= 2) {
          state.micCaptured = refined.segments;
          state.micKey = refined.key;
          renderMicCaptured();
        } else if (state.micCaptured.length && refined.key) {
          state.micKey = refined.key;
        }
        const keyTxt = state.micKey
          ? `Detected ${pcName(state.micKey.root, useFlats(state.micKey.root, state.micKey.mode))} ${state.micKey.mode === 'min' ? 'Minor' : 'Major'} · `
          : '';
        status.textContent = state.micCaptured.length
          ? `${keyTxt}${state.micCaptured.length} chords captured — click "Build Lesson From Mic" below!`
          : 'Mic stopped — no clear chords heard (try moving closer to the piano or speaker).';
      } else {
        status.textContent = state.micCaptured.length
          ? `Captured ${state.micCaptured.length} chords — click "Build Lesson From Mic" below!`
          : 'Mic stopped.';
      }
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status.textContent = 'Microphone access is not available in this frame — open standalone in Chrome/Safari.';
      return;
    }

    try {
      // Disable voice-call DSP filters so Android/iOS mics don't suppress sustained chords
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
      } catch (_) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      if (ctx.state === 'suspended') await ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      try {
        analyser.fftSize = 16384;
      } catch (_) {
        analyser.fftSize = 8192;
      }
      src.connect(analyser);

      state.micStream = stream;
      state.micCtx = ctx;
      state.micRunning = true;
      state.micFrames = [];
      state.micKey = null;
      state.micCaptured = [];
      renderMicCaptured();
      liveBar.classList.remove('hidden');
      nowChordEl.textContent = '…';
      liveKeyEl.textContent = 'Detecting key…';
      levelFillEl.style.width = '0%';
      btn.textContent = 'Stop Listening';
      status.textContent = 'Listening with Goertzel + bass tracking… play live music or a song out loud, then tap Stop to lock in the smoothed key & progression!';

      const timeBuf = new Float32Array(analyser.fftSize);
      const globalChroma = new Float32Array(12);
      let activeCount = 0;
      let streakChord = null;
      let streakCount = 0;
      const startTime = performance.now();

      state.micTimer = setInterval(() => {
        if (!state.micRunning) return;
        analyser.getFloatTimeDomainData(timeBuf);
        const liveKey = activeCount >= 8 ? estimateKeyFromChroma(globalChroma) : null;
        const res = detectChordFromPcmFrame(timeBuf, ctx.sampleRate, liveKey, 0.01);
        const elapsedSec = (performance.now() - startTime) / 1000;

        state.micFrames.push({
          time: elapsedSec,
          rms: res.rms,
          active: res.active,
          chroma: res.chroma,
          bassChroma: res.bassChroma,
        });

        // Update live input level meter & currently-heard readout
        const pct = Math.min(100, Math.round(res.rms * 380));
        levelFillEl.style.width = `${pct}%`;

        if (res.active) {
          for (let c = 0; c < 12; c++) globalChroma[c] += res.chroma[c];
          activeCount++;
        }

        if (liveKey) {
          state.micKey = liveKey;
          const flat = useFlats(liveKey.root, liveKey.mode);
          liveKeyEl.textContent = `Key: ${pcName(liveKey.root, flat)} ${liveKey.mode === 'min' ? 'Minor' : 'Major'}`;
        }

        if (res.chord) {
          nowChordEl.textContent = res.chord.baseSymbol;
          if (streakChord && streakChord.baseSymbol === res.chord.baseSymbol) {
            streakCount++;
          } else {
            streakChord = res.chord;
            streakCount = 1;
          }
          if (streakCount === 2) {
            const last = state.micCaptured[state.micCaptured.length - 1];
            if (!last || last.baseSymbol !== res.chord.baseSymbol) {
              state.micCaptured.push(res.chord);
              renderMicCaptured();
              const vo = buildVoicing(res.chord.root, res.chord.q, 0);
              setHints([], vo);
            }
          }
        } else {
          nowChordEl.textContent = res.active ? '…' : 'Quiet';
          if (!res.active) {
            streakChord = null;
            streakCount = 0;
          }
        }
      }, HOP_MS);
    } catch (_) {
      status.textContent = 'Mic permission was declined or blocked in this embedded frame.';
    }
  }

  function renderMicCaptured() {
    const wrap = $('micCapturedRow');
    const buildBtn = $('buildFromMicBtn');
    wrap.innerHTML = '';
    if (!state.micCaptured.length) {
      buildBtn.classList.add('hidden');
      return;
    }
    buildBtn.classList.remove('hidden');
    state.micCaptured.forEach(c => {
      const span = document.createElement('span');
      span.className = 'px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] font-mono text-xs text-[var(--foreground)]';
      span.textContent = c.baseSymbol;
      wrap.appendChild(span);
    });
  }

  function openGeneratedSongLesson(lesson, opts = {}) {
    stopArrangedSong();
    stopPiecePlayback();
    if (!opts.isSimplified) {
      const origSheet = opts.rawSheet
        || lesson.originalChordPro
        || simplifySongForLevel(lesson, 'original').chordPro;
      state.songOriginalChordPro = origSheet;
      state.songOriginalMeta = {
        title: lesson.title,
        artist: lesson.artist || '',
        bpm: lesson.bpm || 96,
        beatsPerMeasure: lesson.beatsPerMeasure || 4,
        source: lesson.source || 'sheet',
      };
      lesson.originalChordPro = origSheet;
      state.songSimplifyLevel = 'original';
      state.songSimplifyStatus = '';
    } else {
      lesson.originalChordPro = state.songOriginalChordPro;
      state.songSimplifyLevel = String(opts.simplifyLevel || '1');
      state.songSimplifyStatus = opts.simplifyBadge || '';
    }
    state.activeSong = lesson;
    state.songStage = 'palette';
    state.songBarIdx = 0;
    state.songPaletteDone.clear();
    state.activeDrillIdx = 0;
    state.drillPhase = 0;
    state.drillReps = 0;
    state.songEditorOpen = false;
    switchTab('sheet');
  }

  function restoreOriginalSongSheet() {
    if (!state.songOriginalChordPro || !state.activeSong) return;
    stopArrangedSong();
    stopPiecePlayback();
    const meta = state.songOriginalMeta || state.activeSong;
    const parsed = parseChordSheet(state.songOriginalChordPro, meta.title || 'Song');
    if (!parsed.bars.length) return;
    const restored = buildLessonFromSong({
      ...parsed,
      title: parsed.title || meta.title,
      artist: parsed.artist || meta.artist || '',
      bpm: parsed.bpm || meta.bpm || 96,
      beatsPerMeasure: parsed.beatsPerMeasure || meta.beatsPerMeasure || 4,
      source: meta.source || 'library',
    });
    if ($('sheetTextarea')) $('sheetTextarea').value = state.songOriginalChordPro;
    openGeneratedSongLesson(restored, { rawSheet: state.songOriginalChordPro, isSimplified: false });
  }

  function applyOfflineSongSimplification(levelVal) {
    if (!state.activeSong) return;
    stopArrangedSong();
    stopPiecePlayback();
    if (levelVal === 'original' || Number(levelVal) >= 4) {
      restoreOriginalSongSheet();
      return;
    }
    const baseSource = state.songOriginalChordPro || state.activeSong;
    const res = simplifySongForLevel(baseSource, Number(levelVal));
    const meta = state.songOriginalMeta || state.activeSong;
    const parsed = parseChordSheet(res.chordPro, meta.title || 'Song');
    if (!parsed.bars.length) {
      state.songSimplifyStatus = 'Could not simplify this chart — original kept.';
      renderSongTab();
      return;
    }
    const simplifiedLesson = buildLessonFromSong({
      ...parsed,
      title: parsed.title || meta.title,
      artist: parsed.artist || meta.artist || '',
      bpm: parsed.bpm || meta.bpm || 96,
      beatsPerMeasure: parsed.beatsPerMeasure || meta.beatsPerMeasure || 4,
      source: meta.source || 'library',
    });
    if ($('sheetTextarea')) $('sheetTextarea').value = res.chordPro;
    const badge = res.changesCount > 0
      ? `Level ${res.level} (${res.changesCount} simplified)`
      : `Level ${res.level} (already clean)`;
    openGeneratedSongLesson(simplifiedLesson, {
      isSimplified: true,
      simplifyLevel: String(res.level),
      simplifyBadge: badge,
    });
  }

  async function requestAiSongSimplification() {
    if (state.songAiSimplifying || !state.activeSong) return;
    stopArrangedSong();
    stopPiecePlayback();

    const selVal = $('songLevelSimplifySelect')?.value || state.songSimplifyLevel;
    const prof = getActiveSkillProfile(state.activeProfile);
    const targetLevel = ['1', '2', '3'].includes(selVal)
      ? Number(selVal)
      : Math.max(1, Math.min(3, prof.placedLevel || 1));

    if (!state.aiKey) {
      state.songSimplifyStatus = 'Add a Gemini Helium key in Tools ▾ → AI Key for AI re-harmonization (offline Level dropdown works at $0!).';
      renderSongTab();
      return;
    }

    const btn = $('songAiSimplifyBtn');
    const meta = state.songOriginalMeta || state.activeSong;
    const baseChart = state.songOriginalChordPro || simplifySongForLevel(state.activeSong, 'original').chordPro;
    const levelDescriptions = {
      1: 'Level 1 Beginner Triads (strip 7ths/9ths/extensions and slash bass; use clean major/minor/dim triads)',
      2: 'Level 2 Smooth Bass & Basic 7ths (preserve smooth slash bass and basic dom7/m7; simplify complex jazz extensions)',
      3: 'Level 3 Warm 7ths & Sus Colors (keep lush maj7, m7, 7, sus4, add9, and slash bass; simplify dense 9/11/13/alt tensions)',
    };

    state.songAiSimplifying = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Simplifying…';
    }
    state.songSimplifyStatus = `Re-harmonizing for Level ${targetLevel} with Gemini Helium…`;
    renderSongTab();

    try {
      const reply = await callOptionalAiTutor({
        provider: state.aiProvider,
        apiKey: state.aiKey,
        thinkingLevel: 'LOW',
        useSearch: false,
        responseMimeType: null,
        systemInstruction: 'You are a master piano arranger. Re-harmonize the provided ChordPro chart for the requested student level while preserving the song title, key, tempo, beat durations, section headers, and lyrics. Return ONLY the updated ChordPro chart inside a ```chordpro ... ``` fence, followed optionally by COACH_NOTE: with 1 short External Focus sentence.',
        prompt: `Simplify this piano chord chart to ${levelDescriptions[targetLevel]}:

${baseChart}`,
      });
      const { sheetText, coachNote } = extractChordSheetFromAiReply(reply);
      if (state.songOriginalChordPro !== baseChart) return;
      const parsed = parseChordSheet(sheetText || reply, meta.title || 'Song');
      if (!parsed.bars.length) {
        throw new Error('AI returned no parseable chords');
      }
      const simplifiedLesson = buildLessonFromSong({
        ...parsed,
        title: parsed.title || meta.title,
        artist: parsed.artist || meta.artist || '',
        bpm: parsed.bpm || meta.bpm || 96,
        beatsPerMeasure: parsed.beatsPerMeasure || meta.beatsPerMeasure || 4,
        source: meta.source || 'library',
      });
      if ($('sheetTextarea')) $('sheetTextarea').value = sheetText || reply;
      const badgeText = coachNote
        ? `✨ AI Level ${targetLevel} · ${coachNote.slice(0, 72)}`
        : `✨ AI Level ${targetLevel} re-harmonized`;
      openGeneratedSongLesson(simplifiedLesson, {
        isSimplified: true,
        simplifyLevel: String(targetLevel),
        simplifyBadge: badgeText,
      });
    } catch (err) {
      if (state.songOriginalChordPro !== baseChart) return;
      state.songSimplifyStatus = `AI simplify hiccup: ${err?.message || 'network error'} (offline Level dropdown still works!).`;
      renderSongTab();
    } finally {
      state.songAiSimplifying = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '✨ AI Simplify';
      }
    }
  }

  // ==========================================================================
  // TAB 4: FREE JAM & LIVE CHORD COMPASS + ASK COACH
  // ==========================================================================
  function resolveJamPracticingSong() {
    const name = (state.jamSongName || '').trim();
    if (!name) return null;
    const lower = name.toLowerCase();
    // 1. Check active loaded song or saved custom songs
    if (state.activeSong && (state.activeSong.title || '').toLowerCase() === lower) {
      return { ...state.activeSong, matched: true };
    }
    const savedMatch = (state.savedSongs || []).find(s => (s.title || '').toLowerCase() === lower);
    if (savedMatch) return { ...savedMatch, matched: true };
    // 2. Check built-in offline song library (exact/title match, never false artist-only!)
    const libMatch = matchSongInLibrary(name);
    if (libMatch) {
      const parsed = parseChordSheet(libMatch.sheet, libMatch.title);
      const built = buildLessonFromSong({ ...parsed, bpm: libMatch.bpm, source: 'library' });
      return { ...built, matched: true };
    }
    // 3. Any other song name (e.g. "Hey Jude") — AI Coach knows it directly!
    return { title: name, artist: '', bpm: null, keyLabel: null, bars: null, matched: false };
  }

  function getActiveCoachingSong() {
    if (state.tab === 'sheet' && state.activeSong) {
      return { ...state.activeSong, matched: true };
    }
    return resolveJamPracticingSong();
  }

  function updateJamSongUI() {
    const badge = $('jamSongContextBadge');
    const clearBtn = $('jamSongClearBtn');
    const name = (state.jamSongName || '').trim();
    if (clearBtn) clearBtn.classList.toggle('hidden', !name);
    if (!badge) return;
    if (!name) {
      badge.classList.add('hidden');
      return;
    }
    const resolved = resolveJamPracticingSong();
    badge.classList.remove('hidden');
    if (resolved && resolved.matched) {
      badge.textContent = `Chart linked: ${resolved.title} (${resolved.keyLabel} · ${resolved.bpm} BPM)`;
    } else {
      badge.textContent = `Coach knows: "${name}"`;
    }
  }

  function populateJamSongDatalist() {
    const dl = $('jamSongDatalist');
    if (!dl) return;
    dl.innerHTML = '';
    const seen = new Set();
    const all = [...(state.savedSongs || []), ...SONG_LIBRARY];
    for (const s of all) {
      const label = s.artist ? `${s.title} — ${s.artist}` : s.title;
      if (!s.title || seen.has(s.title.toLowerCase())) continue;
      seen.add(s.title.toLowerCase());
      const opt = document.createElement('option');
      opt.value = s.title;
      opt.label = label;
      dl.appendChild(opt);
    }
  }

  function renderJamSuggestions(chord, key) {
    const grid = $('jamSuggestionsGrid');
    const header = $('jamHeader');
    const keyPill = $('jamDetectedKeyPill');
    const currentNotes = [...state.activeNotes];
    const nexts = getNextChordSuggestions(chord, key, currentNotes, state.plainOnly);

    const flat = useFlats(key.root, key.mode);
    const keyName = `${pcName(key.root, flat)} ${key.mode === 'min' ? 'Minor' : 'Major'}`;
    state.lastJamKey = key;
    if (keyPill) {
      if (state.keySelect !== 'auto') {
        keyPill.textContent = `Locked: ${keyName}`;
      } else if (state.history.length || (chord && !chord.isSingle && !chord.unknown)) {
        keyPill.textContent = `Key: ${keyName}`;
      } else {
        keyPill.textContent = `Listening… (${keyName})`;
      }
    }

    if (chord && !chord.isSingle && !chord.unknown) {
      header.textContent = `What goes well after ${chord.baseSymbol} in ${keyName} (tap a chord to play, or tap Guide for finger moves):`;
    } else {
      header.textContent = 'Play keys below or tap a starter chord to explore progressions:';
    }

    grid.innerHTML = '';
    nexts.forEach(s => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'text-left p-3 rounded-lg bg-[var(--card)] border border-[var(--card-border)] transition-colors flex flex-col justify-between gap-1.5 cursor-pointer focus:outline-none active:border-[var(--primary)]';
      card.innerHTML = `
        <div class="flex items-center justify-between gap-1 w-full">
          <div class="flex items-baseline gap-1.5">
            <span class="text-base font-bold text-[var(--foreground)]">${s.symbol}</span>
            ${state.plainOnly ? '' : `<span class="text-xs font-mono text-[var(--primary)]">${s.roman}</span>`}
          </div>
          <div class="flex items-center gap-1">
            <span data-action="guide" class="text-xs px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--card-border)] text-[var(--primary)] font-medium">Guide</span>
            <span class="text-xs px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--card-border)] text-[var(--muted-foreground)]">${s.vibe}</span>
          </div>
        </div>
        <p class="text-xs text-[var(--muted-foreground)] leading-snug">${s.why}</p>
        <div class="text-xs font-mono text-[var(--foreground)] opacity-85 truncate">${s.vl.hint}</div>
      `;
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-action="guide"]')) {
          setHints(s.vl.common, s.vl.moved);
          return;
        }
        state.activeNotes = new Set(s.vl.notes);
        setHints([], []);
        sound.playChord(s.vl.notes);
        onNotesChanged(true);
      });
      grid.appendChild(card);
    });
  }

  async function askCoachQuestion() {
    const input = $('coachAskInput');
    const out = $('coachAskOutput');
    const q = input.value.trim();
    if (!q) return;

    const trailStr = state.history.length ? state.history.map(c => c.baseSymbol).join(' → ') : 'none yet';
    const key = estimateKey(state.history, state.keySelect);
    const keyName = `${pcName(key.root, useFlats(key.root, key.mode))} ${key.mode === 'min' ? 'Minor' : 'Major'}`;

    out.classList.remove('hidden');
    out.textContent = 'Thinking…';

    if (state.aiKey) {
      try {
        const jamSong = resolveJamPracticingSong();
        const songLine = jamSong ? `\nSong being practiced: ${jamSong.title}${jamSong.keyLabel ? ` (${jamSong.keyLabel})` : ''}` : '';
        const answer = await callOptionalAiTutor({
          provider: state.aiProvider,
          apiKey: state.aiKey,
          thinkingLevel: 'LOW',
          prompt: `Context: The student is in ${keyName} and recently played: ${trailStr}.${songLine}\nQuestion: ${q}\nExplain clearly in 3-4 plain-English sentences referencing actual piano keys, voicings (like E3–G3–Bb3–C4), and half-step magnets.`
        });
        setInteractiveMusicText(out, answer);
        return;
      } catch (err) {
        out.textContent = `AI API error (${err.message}). Falling back to built-in coach…`;
      }
    }

    // Built-in instant plain-English theory answerer (100% offline!)
    const ql = q.toLowerCase();
    const last = state.history[state.history.length - 1];
    if (ql.includes('jazz') || ql.includes('spicy') || ql.includes('upgrade')) {
      setInteractiveMusicText(out, `Quick jazz upgrade in ${keyName}: turn plain chords into 7ths (C → Cmaj7, Am → Am7, Dm → Dm7) and sneak a dominant 7th right before any target chord (like A7 before Dm7) so the added black key acts as a half-step magnet!`);
    } else if (ql.includes('sad') || ql.includes('nostalg') || ql.includes('minor') || ql.includes('fm')) {
      setInteractiveMusicText(out, `Instant bittersweet trick: play your Journey 4 chord as Major, then lower its middle note by 1 half-step to Minor (like F → Fm → C). That stolen black key (Ab) melts 1 key down into G for classic movie-score emotion.`);
    } else if (last) {
      const job = getChordJob(last, key);
      const nexts = getNextChordSuggestions(last, key, last.notes || [], true);
      setInteractiveMusicText(out, `You just played ${last.baseSymbol} (${job.badge} in ${keyName}): ${job.plain} Great next move: try ${nexts[0].symbol} (${nexts[0].plainWhy}) or ${nexts[2].symbol} (${nexts[2].plainWhy}).`);
    } else {
      out.textContent = `Play 2–3 chords on the piano first so I can hear your progression! Remember the 3 rules: Home (1) rests, Journey (4/2) moves away, and Tension (5) uses half-step magnets to pull you back Home.`;
    }
  }

  // ==========================================================================
  // QUICK CHORD FINDER DRAWER ("I FORGOT A CHORD")
  // ==========================================================================
  function initChordFinder() {
    const rWrap = $('finderRoots');
    const qWrap = $('finderQuals');

    LOOKUP_ROOTS.forEach((lbl, pc) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.pc = pc;
      b.textContent = lbl;
      b.className = 'finder-root px-2 py-1 rounded border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] font-mono text-xs cursor-pointer';
      b.addEventListener('click', () => { state.lookupRoot = pc; applyChordFinder(true); });
      rWrap.appendChild(b);
    });

    LOOKUP_QUALS.forEach(({ q, label }) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.q = q;
      b.textContent = label;
      b.className = 'finder-qual px-2 py-1 rounded border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] text-xs cursor-pointer';
      b.addEventListener('click', () => { state.lookupQ = q; applyChordFinder(true); });
      qWrap.appendChild(b);
    });

    document.querySelectorAll('.finder-voicing').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.voicing;
        state.lookupVoicing = v === 'shell' ? 'shell' : parseInt(v, 10);
        applyChordFinder(true);
      });
    });
  }

  function applyChordFinder(play = false) {
    document.querySelectorAll('.finder-root').forEach(b => {
      const a = parseInt(b.dataset.pc, 10) === state.lookupRoot;
      b.classList.toggle('bg-[var(--primary)]', a);
      b.classList.toggle('text-[var(--primary-foreground)]', a);
      b.classList.toggle('bg-[var(--card)]', !a);
    });
    document.querySelectorAll('.finder-qual').forEach(b => {
      const a = b.dataset.q === state.lookupQ;
      b.classList.toggle('bg-[var(--primary)]', a);
      b.classList.toggle('text-[var(--primary-foreground)]', a);
      b.classList.toggle('bg-[var(--card)]', !a);
    });
    document.querySelectorAll('.finder-voicing').forEach(b => {
      const v = b.dataset.voicing === 'shell' ? 'shell' : parseInt(b.dataset.voicing, 10);
      const a = v === state.lookupVoicing;
      b.classList.toggle('bg-[var(--primary)]', a);
      b.classList.toggle('text-[var(--primary-foreground)]', a);
      b.classList.toggle('text-[var(--muted-foreground)]', !a);
    });

    const flat = FLAT_MAJ_KEYS.has(state.lookupRoot) || state.lookupRoot === 1 || state.lookupRoot === 8;
    const notes = buildVoicing(state.lookupRoot, state.lookupQ, state.lookupVoicing);
    const tpl = CHORD_TEMPLATES.find(t => t.q === state.lookupQ && !t.shell) || CHORD_TEMPLATES[0];
    const sym = pcName(state.lookupRoot, flat) + state.lookupQ;
    $('finderFormula').textContent = `${sym} (${tpl.label}) · Formula: ${tpl.formula} · Keys: ${notes.map(n => midiName(n, flat)).join(' – ')}`;
    setHints([], notes);
    if (play) sound.playChord(notes);
  }

  // ==========================================================================
  // TAB 0: HANDEL STUDIO (KID-FRIENDLY COMPOSING LAB, AGE 7+)
  // ==========================================================================
  let handelAdvanceLock = false;

  function renderHandelTab() {
    $('handelFactText').textContent = HANDEL_FACTS[state.handelFactIdx % HANDEL_FACTS.length];
    updateTopBadges();

    document.querySelectorAll('.handel-sub-btn').forEach(b => {
      b.dataset.active = b.dataset.hsub === state.handelSub ? 'true' : 'false';
    });
    ['tricks', 'toys', 'compose', 'songs'].forEach(sub => {
      $(`handel-sub-${sub}`).classList.toggle('hidden', sub !== state.handelSub);
    });

    if (state.handelSub === 'tricks') renderHandelTricks();
    else if (state.handelSub === 'compose') renderHandelComposer();
    else if (state.handelSub === 'songs') renderHandelSongs();
  }

  function renderHandelTricks() {
    const grid = $('handelTricksGrid');
    grid.classList.toggle('hidden', !state.handelTricksOpen);
    $('handelTrickCaret').textContent = state.handelTricksOpen ? '▴ Close' : '▾ Switch';
    grid.innerHTML = '';
    HANDEL_SECRETS.forEach((tr, idx) => {
      const isCur = idx === state.handelTrickIdx;
      const isDone = state.handelDoneTricks.has(tr.id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
        isCur
          ? 'bg-[var(--background)] text-[var(--primary)] border-[var(--primary)] font-bold'
          : isDone
          ? 'bg-[var(--card)] text-[var(--foreground)] border-[var(--success)]'
          : 'bg-[var(--card)] text-[var(--foreground)] border-[var(--card-border)]'
      }`;
      b.innerHTML = `
        <div class="flex items-center justify-between text-xs font-mono">
          <span>Trick ${tr.num}</span>
          <span>${isDone ? '✓' : `${tr.steps.length} steps`}</span>
        </div>
        <div class="text-xs font-semibold mt-0.5">${tr.badge.replace(/^Trick #\d+\s*·\s*/, '')}</div>
      `;
      b.addEventListener('click', () => {
        state.handelTrickIdx = idx;
        state.handelStepIdx = 0;
        state.handelTricksOpen = false;
        state.handelBanner = '';
        state.activeNotes.clear();
        renderHandelTricks();
        updatePianoVisuals();
      });
      grid.appendChild(b);
    });

    const trick = HANDEL_SECRETS[state.handelTrickIdx] || HANDEL_SECRETS[0];
    const step = trick.steps[state.handelStepIdx] || trick.steps[0];
    const prevStep = state.handelStepIdx > 0 ? trick.steps[state.handelStepIdx - 1] : null;

    $('handelTrickBadge').textContent = trick.badge;
    $('handelTrickTitle').textContent = trick.title;
    $('handelTrickStory').textContent = trick.story;
    $('handelDemoBtnA').textContent = `▶ ${trick.demoA.label}`;
    $('handelDemoBtnB').textContent = `▶ ${trick.demoB.label}`;
    $('handelKidTip').textContent = trick.kidTip;

    const dots = $('handelStepDots');
    dots.innerHTML = '';
    trick.steps.forEach((_, idx) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `px-2 py-0.5 rounded text-xs font-mono border cursor-pointer ${
        idx === state.handelStepIdx
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent font-semibold'
          : idx < state.handelStepIdx
          ? 'bg-[var(--card)] text-[var(--success)] border-[var(--success)]'
          : 'bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--card-border)]'
      }`;
      pill.textContent = idx < state.handelStepIdx ? `✓ ${idx + 1}` : `${idx + 1}`;
      pill.addEventListener('click', () => {
        state.handelStepIdx = idx;
        state.handelBanner = '';
        state.activeNotes.clear();
        renderHandelTricks();
      });
      dots.appendChild(pill);
    });

    $('handelStepPrompt').textContent = step.prompt;
    $('handelStepWhy').textContent = step.why;
    $('handelMagnetBadge').textContent = step.magnetNote || '';

    const bannerEl = $('handelBanner');
    if (state.handelBanner) {
      bannerEl.textContent = state.handelBanner;
      bannerEl.classList.remove('hidden');
    } else {
      bannerEl.classList.add('hidden');
    }

    const prevSet = new Set(prevStep ? prevStep.suggestedNotes : []);
    const common = step.suggestedNotes.filter(n => prevSet.has(n));
    const moved = step.suggestedNotes.filter(n => !prevSet.has(n));
    setHints(common, moved);
  }

  function checkHandelStepMatch() {
    if (state.handelSub !== 'tricks' || handelAdvanceLock) return;
    const trick = HANDEL_SECRETS[state.handelTrickIdx];
    const step = trick?.steps[state.handelStepIdx];
    if (!step) return;

    if (notesMatchTarget(state.activeNotes, step.targetChord, step.targetNotes)) {
      handelAdvanceLock = true;
      const isLast = state.handelStepIdx >= trick.steps.length - 1;
      if (isLast) {
        state.handelDoneTricks.add(trick.id);
        state.handelBanner = `Awesome! You mastered Handel’s ${trick.badge}! Try the next trick or build your own piece!`;
        renderHandelTricks();
        setTimeout(() => { handelAdvanceLock = false; }, 620);
      } else {
        state.handelBanner = `Nice! Moving to Step ${state.handelStepIdx + 2}…`;
        renderHandelTricks();
        setTimeout(() => {
          state.handelStepIdx++;
          state.handelBanner = '';
          if (state.latch) state.activeNotes.clear();
          handelAdvanceLock = false;
          renderHandelTricks();
          updatePianoVisuals();
        }, 580);
      }
    }
  }

  function runHandelToyPlayback(events, statusElId = 'handelToyStatus') {
    const el = $(statusElId);
    if (el) el.classList.remove('hidden');
    sound.playTimedEvents(
      events,
      (ev) => {
        if (el && ev.label) el.textContent = ev.label;
        setHints(ev.voice1 || [], ev.voice2 || []);
      },
      () => {
        setHints([], []);
      }
    );
  }

  function renderHandelComposer() {
    const wrap = $('handelBrickSlots');
    wrap.innerHTML = '';
    state.handelBricks.forEach((brickId, slotIdx) => {
      const current = HANDEL_BRICKS.find(b => b.id === brickId) || HANDEL_BRICKS[0];
      const card = document.createElement('div');
      card.className = 'p-2.5 rounded-lg bg-[var(--background)] border border-[var(--card-border)] space-y-1.5';
      const opts = HANDEL_BRICKS.map(b => `<option value="${b.id}" ${b.id === brickId ? 'selected' : ''}>${b.label} (${b.chord})</option>`).join('');
      card.innerHTML = `
        <div class="flex items-center justify-between text-xs font-mono text-[var(--primary)]">
          <span>Brick ${slotIdx + 1}</span>
          <span class="font-bold">${current.chord}</span>
        </div>
        <select data-slot="${slotIdx}" aria-label="Brick ${slotIdx + 1}" class="handel-brick-sel w-full bg-[var(--card)] text-[var(--foreground)] border border-[var(--card-border)] rounded px-2 py-1 text-xs">${opts}</select>
        <div class="text-xs text-[var(--muted-foreground)]">${current.story}</div>
      `;
      const sel = card.querySelector('select');
      sel.addEventListener('change', (e) => {
        state.handelBricks[slotIdx] = e.target.value;
        const picked = HANDEL_BRICKS.find(b => b.id === e.target.value);
        if (picked) {
          setHints([], picked.notes);
          sound.playChord(picked.notes, 0.025, 0.9);
        }
        renderHandelComposer();
      });
      wrap.appendChild(card);
    });
  }

  function renderHandelSongs() {
    const grid = $('handelSongsGrid');
    grid.innerHTML = '';
    HANDEL_SONGS.forEach((s) => {
      const card = document.createElement('div');
      card.className = 'p-3.5 rounded-xl bg-[var(--card)] border border-[var(--border)] flex flex-col justify-between gap-2.5';
      card.innerHTML = `
        <div class="space-y-1">
          <div class="text-xs font-mono text-[var(--primary)]">George Frideric Handel · ${s.bpm} BPM</div>
          <h3 class="text-sm font-bold text-[var(--foreground)]">${s.title}</h3>
          <p class="text-xs text-[var(--muted-foreground)] leading-relaxed">${s.kidBlurb}</p>
        </div>
        <div class="flex items-center gap-2 text-xs">
          <button type="button" class="handel-play-song px-3 py-1.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer">Open 4-Step Lesson →</button>
        </div>
      `;
      card.querySelector('.handel-play-song').addEventListener('click', () => {
        const parsed = parseChordSheet(s.sheet, s.title);
        const lesson = buildLessonFromSong({ ...parsed, bpm: s.bpm, source: 'handel' });
        openGeneratedSongLesson(lesson, { rawSheet: s.sheet });
      });
      grid.appendChild(card);
    });
  }

  // ==========================================================================
  // JAM STUDIO: CHORD LOOPER, VOICING FLAVORS, SAFE NOTES & AI MELODY PARTNER
  // ==========================================================================
  function getJamStudioKey() {
    if (state.keySelect && state.keySelect !== 'auto') {
      const [rStr, mStr] = String(state.keySelect).split(':');
      const root = Number(rStr);
      if (Number.isFinite(root)) {
        const mode = mStr === 'min' ? 'min' : 'maj';
        const flat = useFlats(root, mode);
        return { root, mode, label: `${pcName(root, flat)} ${mode === 'min' ? 'Minor' : 'Major'}` };
      }
    }
    const est = state.lastJamKey || estimateKey(state.history, 'auto');
    const flat = useFlats(est.root, est.mode);
    return { root: est.root, mode: est.mode, label: `${pcName(est.root, flat)} ${est.mode === 'min' ? 'Minor' : 'Major'}` };
  }

  function ensureJamRawBars() {
    if (!Array.isArray(state.jamRawBars) || !state.jamRawBars.length) {
      state.jamRawBars = buildPresetBars(state.jamPresetId || 'pop_1564', getJamStudioKey());
    }
    return state.jamRawBars;
  }

  function getJamFlavoredBars() {
    return applyVoicingFlavor(ensureJamRawBars(), state.jamFlavor, getJamStudioKey());
  }

  function syncPianoHintLegend() {
    const gEl = $('hintLegendGreen');
    const aEl = $('hintLegendAmber');
    if (!gEl || !aEl) return;
    const isJamSafe = state.tab === 'jam' && state.jamSubTab === 'studio' && state.jamSafeNotes && state.jamRole !== 'play_chords';
    gEl.textContent = isJamSafe ? 'Chord Tone' : 'Keep';
    aEl.textContent = isJamSafe ? 'Safe Scale' : 'Move';
  }

  function syncJamKeyboardHints(barIdxOverride = null) {
    syncPianoHintLegend();
    if (state.tab !== 'jam' || state.jamSubTab !== 'studio') return;
    const bars = getJamFlavoredBars();
    const idx = Number.isFinite(barIdxOverride) ? barIdxOverride : state.jamActiveBarIdx;
    const curBar = bars[Math.max(0, Math.min(bars.length - 1, idx))];
    if (!curBar) {
      setHints([], []);
      return;
    }
    if (!state.jamSafeNotes) {
      setHints([], []);
      return;
    }
    if (state.jamRole === 'play_chords') {
      // Show target chord tones (green = shared with prev bar, amber = moving notes)
      const keep = curBar.sharedMidis?.length ? curBar.sharedMidis : [];
      const move = curBar.sharedMidis?.length ? (curBar.movedMidis || []) : [...(curBar.lhMidis || []), ...(curBar.rhMidis || [])];
      setHints(keep, move);
    } else {
      const range = getCurrentKeyboardRange();
      const safe = getSafeNotesForChordBar(curBar, getJamStudioKey(), state.jamGroove, range.minMidi, range.maxMidi);
      setHints(safe.chordToneMidis, safe.scaleMidis);
    }
  }

  function playJamGroovePulse(beatInBar, grooveId) {
    if (!sound.enabled) return;
    try {
      const ctx = sound.ensureContext();
      if (!ctx || ctx.state === 'suspended') return;
      const now = ctx.currentTime + 0.005;
      const isDownbeat = beatInBar === 0;
      const isBackbeat = (grooveId === 'ballad' || grooveId === 'blues') && (beatInBar === 1 || beatInBar === 3);
      const isWaltzPulse = grooveId === 'waltz' && beatInBar > 0;
      const isBossaRim = grooveId === 'bossa' && (beatInBar === 1 || beatInBar === 2);

      if (isDownbeat) {
        // Warm soft acoustic kick thump
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (isBackbeat || isWaltzPulse || isBossaRim) {
        // Subtle wood-rim / acoustic brush pulse
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isBossaRim ? 760 : 520, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.04);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.055, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.06);
      }
    } catch { /* ignore headless audio errors */ }
  }

  function stopJamLoop() {
    state.jamLoopTimers.forEach(t => clearTimeout(t));
    state.jamLoopTimers = [];
    if (state.jamLoopPlaying) {
      state.jamLoopPlaying = false;
      const btn = $('jamPlayLoopBtn');
      if (btn) btn.textContent = '▶ Start Loop';
      renderJamLoopBars();
    }
  }

  function scheduleJamCycle() {
    if (!state.jamLoopPlaying) return;
    const bars = getJamFlavoredBars();
    const grooveCfg = JAM_GROOVES[state.jamGroove] || JAM_GROOVES.ballad;
    const bpm = Math.max(50, Math.min(160, Number(state.jamBpm) || grooveCfg.defaultBpm));
    const beatsPerMeasure = grooveCfg.beatsPerMeasure;
    const msPerBeat = 60000 / bpm;
    const totalBeats = bars.length * beatsPerMeasure;
    const cycleMs = Math.round(totalBeats * msPerBeat);

    const playChords = state.jamRole === 'play_melody' || state.jamRole === 'listen_both';
    const playMelody = (state.jamRole === 'play_chords' || state.jamRole === 'listen_both') && !!(state.jamMelody?.notes?.length);
    const playBassAlways = true;

    bars.forEach((bar, barIdx) => {
      for (let b = 0; b < beatsPerMeasure; b++) {
        const delayMs = Math.round((barIdx * beatsPerMeasure + b) * msPerBeat);
        const tid = setTimeout(() => {
          if (!state.jamLoopPlaying) return;
          state.jamActiveBarIdx = barIdx;
          state.jamActiveBeatInBar = b;
          renderJamLoopBars();
          if (b === 0) syncJamKeyboardHints(barIdx);
          updateGrandStaffCursor($('jamSheetBody'), {
            activeBeat: barIdx * beatsPerMeasure + b,
            activeBar: barIdx + 1,
            hand: 'both',
            cueMode: state.cueFadingMode,
            autoScroll: false,
          });
          playJamGroovePulse(b, grooveCfg.id);

          // LH Bass foundation
          if (playBassAlways && bar.lhMidis?.length) {
            if (b === 0) {
              bar.lhMidis.forEach((m, i) => sound.playNote(m, i === 0 ? 0.62 : 0.48, i * 0.015, (msPerBeat * (beatsPerMeasure === 3 ? 2.4 : 1.85)) / 1000));
            } else if (grooveCfg.id === 'blues' && b === 2) {
              const fifth = bar.lhMidis[0] + 7;
              sound.playNote(fifth, 0.54, 0, (msPerBeat * 1.4) / 1000);
            } else if (grooveCfg.id === 'bossa' && b === 2) {
              sound.playNote(bar.lhMidis[0] + 7, 0.5, 0, (msPerBeat * 1.2) / 1000);
            }
          }

          // RH Chord comping when App plays chords
          if (playChords && bar.rhMidis?.length) {
            if (grooveCfg.id === 'waltz' && (b === 1 || b === 2)) {
              bar.rhMidis.forEach((m, i) => sound.playNote(m, 0.56, i * 0.01, (msPerBeat * 0.78) / 1000));
            } else if (grooveCfg.id === 'ballad' && (b === 0 || b === 2)) {
              const durSec = (msPerBeat * 1.85) / 1000;
              bar.rhMidis.forEach((m, i) => sound.playNote(m, b === 0 ? 0.62 : 0.5, i * 0.02, durSec));
            } else if (grooveCfg.id === 'blues' && (b === 0 || b === 2)) {
              bar.rhMidis.forEach((m, i) => sound.playNote(m, 0.58, i * 0.012, (msPerBeat * 0.9) / 1000));
            } else if (grooveCfg.id === 'bossa' && (b === 0 || b === 2)) {
              const offSec = b === 2 ? (msPerBeat * 0.5) / 1000 : 0;
              bar.rhMidis.forEach((m, i) => sound.playNote(m, 0.56, offSec + i * 0.012, (msPerBeat * 1.1) / 1000));
            }
          }
        }, delayMs);
        state.jamLoopTimers.push(tid);
      }
    });

    // Schedule Generated Melody partner notes cleanly on top!
    if (playMelody && state.jamMelody?.notes?.length) {
      state.jamMelody.notes.forEach(n => {
        const beatFrac = n.beat % 1;
        const swingExtra = (grooveCfg.swing && Math.abs(beatFrac - 0.5) < 0.05) ? grooveCfg.swing * msPerBeat : 0;
        const delayMs = Math.max(0, Math.round(n.beat * msPerBeat + swingExtra));
        const durSec = Math.max(0.18, (n.dur * msPerBeat * 0.92) / 1000);
        const tid = setTimeout(() => {
          if (!state.jamLoopPlaying) return;
          sound.playNote(n.midi, Math.max(0.5, Math.min(0.95, (n.vel || 88) / 115)), 0, durSec);
          waterfall.pulseNote(n.midi, Math.round(durSec * 1000), 0.9);
          updateGrandStaffCursor($('jamSheetBody'), {
            activeBeat: n.beat,
            activeBar: n.bar,
            hand: 'rh',
            cueMode: state.cueFadingMode,
            autoScroll: false,
          });
        }, delayMs);
        state.jamLoopTimers.push(tid);
      });
    }

    // Loop seamlessly
    const nextTid = setTimeout(() => {
      if (state.jamLoopPlaying) scheduleJamCycle();
    }, cycleMs);
    state.jamLoopTimers.push(nextTid);
  }

  function startJamLoop() {
    stopPiecePlayback();
    stopArrangedSong();
    stopMidiPlayback();
    stopJamLoop();
    state.jamLoopPlaying = true;
    state.jamActiveBarIdx = 0;
    state.jamActiveBeatInBar = 0;
    const btn = $('jamPlayLoopBtn');
    if (btn) btn.textContent = '■ Stop Loop';
    renderJamStudio();
    scheduleJamCycle();
  }

  function punchInJamBarChord(chord, activeKey) {
    if (state.jamEditingBarIdx < 0) return;
    const raw = ensureJamRawBars();
    const idx = Math.min(raw.length - 1, state.jamEditingBarIdx);
    raw[idx] = {
      root: chord.root,
      q: chord.q || 'maj',
      bassPc: Number.isFinite(chord.bassPc) ? chord.bassPc : chord.root,
      symbol: chord.symbol,
      roman: getRomanNumeral(chord, activeKey) || '',
    };
    state.jamMelody = null;
    state.jamStatusNote = `✓ Punched ${chord.symbol} into Bar ${idx + 1}!`;
    state.jamEditingBarIdx = idx + 1 < raw.length ? idx + 1 : -1;
    renderJamStudio();
  }

  function importRecordedChordsToJamStudio() {
    const key = getJamStudioKey();
    let imported = [];
    let srcLabel = '';
    if (recorder.lastTake?.events?.length) {
      imported = extractChordLoopFromMidiTake(recorder.lastTake.events, key, 4);
      srcLabel = 'your MIDI recording';
    } else if (state.history.length >= 1) {
      const recent = state.history.slice(-4);
      while (recent.length < 4) recent.push(recent[recent.length - 1]);
      imported = recent.map(c => ({
        root: c.root,
        q: c.q || 'maj',
        bassPc: Number.isFinite(c.bassPc) ? c.bassPc : c.root,
        symbol: c.symbol || c.baseSymbol,
        roman: getRomanNumeral(c, key) || '',
      }));
      srcLabel = 'your played chord trail';
    }
    if (!imported.length) {
      state.jamStatusNote = 'Play 2–4 chords (or tap ● Rec below) first, then tap ● Use My Chords — or tap any bar above to punch in a chord!';
      renderJamStudio();
      return;
    }
    stopJamLoop();
    state.jamRawBars = imported;
    state.jamMelody = null;
    state.jamEditingBarIdx = -1;
    state.jamStatusNote = `✓ Loaded 4-bar loop from ${srcLabel}: ${imported.map(b => b.symbol).join(' → ')}. Tap ✨ Generate Melody!`;
    renderJamStudio();
  }

  async function generateRecordingMelody({ autoPlay = false } = {}) {
    if (state.recMelodyLoading) return;
    const take = recorder.lastTake;
    if (!take || !take.events?.length) {
      state.jamStatusNote = 'Record a chord take with ● Rec first — then tap ✨ Generate Melody to play a melody alongside your exact recording!';
      renderJamStudio();
      return;
    }
    const key = getJamStudioKey();
    const timeline = extractChordTimelineFromRecording(take, key);
    if (!timeline.spans.length) {
      state.jamStatusNote = 'Play at least 2 notes/chords in your recording first!';
      renderJamStudio();
      return;
    }
    const nextVar = state.recMelodyVariation + 1;
    state.recMelodyVariation = nextVar;

    const jamBtn = $('jamGenMelodyBtn');
    const recBtn = $('recMelodyBtn');
    state.recMelodyLoading = true;
    if (jamBtn) jamBtn.textContent = '✨ Composing…';
    if (recBtn) recBtn.textContent = '✨ Composing…';

    const melodyPrompt = (state.jamMelodyPrompt || '').trim();
    const promptNote = melodyPrompt ? ` (${melodyPrompt.slice(0, 42)}${melodyPrompt.length > 42 ? '…' : ''})` : '';
    try {
      if (state.aiKey) {
        const payload = buildGeminiRecordingMelodyPromptPayload(timeline, {
          key,
          groove: state.jamGroove,
          variation: nextVar,
          melodyPrompt,
        });
        const rawReply = await callOptionalAiTutor({
          provider: state.aiProvider,
          apiKey: state.aiKey,
          prompt: payload.contents[0].parts[0].text,
          systemInstruction: payload.systemInstruction?.parts?.[0]?.text,
          thinkingLevel: 'LOW',
          responseMimeType: 'application/json',
          useSearch: false,
        });
        state.recMelody = parseAndValidateRecordingMelody(rawReply, timeline.durationMs);
        state.jamStatusNote = `✨ Gemini Helium composed "${state.recMelody.title}"${promptNote} (${state.recMelody.notes.length} notes) synced to your exact recording!`;
      } else {
        state.recMelody = generateOfflineRecordingMelody(timeline, {
          key,
          groove: state.jamGroove,
          variation: nextVar,
          melodyPrompt,
        });
        state.jamStatusNote = `✨ Composed "${state.recMelody.title}" (${state.recMelody.notes.length} notes) synced to your exact recording!`;
      }
    } catch (err) {
      state.recMelody = generateOfflineRecordingMelody(timeline, {
        key,
        groove: state.jamGroove,
        variation: nextVar,
        melodyPrompt,
      });
      state.jamStatusNote = `Composed offline melody for your recording (AI note: ${err.message}).`;
    } finally {
      state.recMelodyLoading = false;
      if (jamBtn) jamBtn.textContent = '✨ Generate Melody';
      if (recBtn) recBtn.textContent = '✨ + Melody';
    }

    updateRecUI();
    renderJamStudio();
    if (autoPlay && state.recMelody?.notes?.length) {
      playRecordedRange(0, null, 1.0, false, true);
    }
  }

  async function generateJamMelody() {
    if (state.jamSource === 'recording') {
      return generateRecordingMelody({ autoPlay: false });
    }
    if (state.jamMelodyLoading) return;
    const bars = getJamFlavoredBars();
    const key = getJamStudioKey();
    const nextVar = state.jamMelodyVariation + 1;
    state.jamMelodyVariation = nextVar;
    const melodyPrompt = (state.jamMelodyPrompt || '').trim();
    const promptNote = melodyPrompt ? ` (${melodyPrompt.slice(0, 42)}${melodyPrompt.length > 42 ? '…' : ''})` : '';

    const btn = $('jamGenMelodyBtn');
    const hasAiKey = !!state.aiKey;

    if (hasAiKey) {
      state.jamMelodyLoading = true;
      if (btn) btn.textContent = '✨ Composing…';
      try {
        const payload = buildGeminiMelodyPromptPayload(bars, {
          key,
          groove: state.jamGroove,
          bpm: state.jamBpm,
          variation: nextVar,
          melodyPrompt,
        });
        const rawReply = await callOptionalAiTutor({
          provider: state.aiProvider,
          apiKey: state.aiKey,
          prompt: payload.contents[0].parts[0].text,
          systemInstruction: payload.systemInstruction?.parts?.[0]?.text,
          thinkingLevel: 'LOW',
          responseMimeType: 'application/json',
          useSearch: false,
        });
        state.jamMelody = parseAndValidateAiMelody(rawReply, bars, state.jamGroove);
        state.jamStatusNote = `✨ Gemini Helium composed "${state.jamMelody.title}"${promptNote} — tap ▶ Start Loop to hear it with your chords!`;
      } catch (err) {
        state.jamMelody = generateOfflineMelodyForLoop(bars, {
          key,
          groove: state.jamGroove,
          variation: nextVar,
          melodyPrompt,
        });
        state.jamStatusNote = `Composed offline melody (AI unavailable: ${err.message}) — tap ▶ Start Loop!`;
      } finally {
        state.jamMelodyLoading = false;
        if (btn) btn.textContent = '✨ Generate Melody';
      }
    } else {
      state.jamMelody = generateOfflineMelodyForLoop(bars, {
        key,
        groove: state.jamGroove,
        variation: nextVar,
        melodyPrompt,
      });
      state.jamStatusNote = `✨ Composed "${state.jamMelody.title}" over ${bars.map(b => b.symbol).join(' → ')} — tap ▶ Start Loop or flip Role to 🎹 I Play Chords!`;
    }

    if (state.jamRole === 'play_melody' && !state.jamLoopPlaying) {
      state.jamRole = 'listen_both';
    }
    renderJamStudio();
    if (state.jamLoopPlaying) {
      stopJamLoop();
      startJamLoop();
    }
  }

  function renderJamLoopBars() {
    const grid = $('jamLoopBarsGrid');
    if (!grid) return;
    const bars = getJamFlavoredBars();
    const beatsPerMeasure = (JAM_GROOVES[state.jamGroove] || JAM_GROOVES.ballad).beatsPerMeasure;
    grid.innerHTML = '';

    bars.forEach((b, idx) => {
      const isPlaying = state.jamLoopPlaying && state.jamActiveBarIdx === idx;
      const isEditing = state.jamEditingBarIdx === idx;
      const card = document.createElement('button');
      card.type = 'button';
      card.dataset.jamBar = String(idx);
      card.className = `text-left p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
        isPlaying
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent font-bold'
          : isEditing
          ? 'bg-[var(--background)] text-[var(--foreground)] border-[var(--primary)] ring-1 ring-[var(--primary)]'
          : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--card-border)]'
      }`;

      const dots = Array.from({ length: beatsPerMeasure }, (_, beatIdx) => {
        const lit = isPlaying && beatIdx === state.jamActiveBeatInBar;
        return `<span class="inline-block w-1.5 h-1.5 rounded-full ${lit ? 'bg-current opacity-100 scale-125' : 'bg-current opacity-25'}"></span>`;
      }).join('');

      card.innerHTML =
        `<div class="flex items-center justify-between gap-1 text-[10px] font-mono ${isPlaying ? 'opacity-90' : 'text-[var(--muted-foreground)]'}">` +
          `<span>Bar ${idx + 1}</span><span>${b.roman || ''}</span>` +
        `</div>` +
        `<div class="text-base sm:text-lg font-extrabold tracking-tight leading-none">${b.symbol}</div>` +
        `<div class="flex items-center justify-between pt-0.5"><span class="inline-flex items-center gap-1">${dots}</span><span class="text-[10px] ${isPlaying ? 'opacity-90' : 'text-[var(--muted-foreground)]'}">${isEditing ? 'Editing…' : 'Tap to edit'}</span></div>`;

      card.addEventListener('click', () => {
        state.jamActiveBarIdx = idx;
        state.jamEditingBarIdx = state.jamEditingBarIdx === idx ? -1 : idx;
        // Audition the tapped chord voicing immediately
        const auditionNotes = [...(b.lhMidis || []), ...(b.rhMidis || [])];
        if (auditionNotes.length) sound.playChord(auditionNotes, 0.018, 0.9, 0.72, false);
        renderJamStudio();
      });
      grid.appendChild(card);
    });
  }

  function setJamWheelKey(root, mode) {
    const val = `${((root % 12) + 12) % 12}:${mode === 'min' ? 'min' : 'maj'}`;
    state.keySelect = val;
    const sel = $('keySelect');
    if (sel) {
      const hasOpt = Array.from(sel.options).some(o => o.value === val);
      if (hasOpt) sel.value = val;
      else sel.value = 'auto';
    }
    state.lastJamKey = { root: ((root % 12) + 12) % 12, mode: mode === 'min' ? 'min' : 'maj' };
    state.jamWheelActiveSlice = null;
    onNotesChanged(false);
    renderJamWheel();
  }

  function demoWheelProgression(kind) {
    const key = getJamStudioKey();
    const hood = getWheelKeyNeighborhood(key);
    const seq = kind === '251'
      ? [
          { ring: 'inner', idx: hood.leftIdx },
          { ring: 'outer', idx: hood.rightIdx },
          { ring: 'outer', idx: hood.centerIdx },
        ]
      : [
          { ring: 'outer', idx: hood.centerIdx },
          { ring: 'outer', idx: hood.rightIdx },
          { ring: 'inner', idx: hood.centerIdx },
          { ring: 'outer', idx: hood.leftIdx },
        ];
    const slices = seq.map(({ ring, idx }) => {
      const item = CIRCLE_OF_FIFTHS[idx];
      const isOuter = ring === 'outer';
      return {
        ring,
        idx,
        root: isOuter ? item.majRoot : item.minRoot,
        q: isOuter ? '' : 'm',
        symbol: isOuter ? item.majLabel : item.minLabel,
      };
    });
    state.jamWheelPath = slices;
    state.jamWheelActiveSlice = slices[0];
    renderJamWheel();
    sound.cancelSequences();
    const chordSeq = slices.map(s => buildVoicing(s.root, s.q, 0, 58, 74));
    sound.playSequence(chordSeq, 780, (notes, i) => {
      if (state.tab !== 'jam' || state.jamSubTab !== 'wheel') return;
      state.jamWheelActiveSlice = slices[i];
      setHints([], notes);
      renderJamWheel();
    });
  }

  function renderJamWheel() {
    const svgWrap = $('jamWheelSvgWrap');
    if (!svgWrap) return;
    const key = getJamStudioKey();
    const hood = getWheelKeyNeighborhood(key);
    const active = state.jamWheelActiveSlice || {
      ring: hood.mode === 'min' ? 'inner' : 'outer',
      idx: hood.centerIdx,
      root: hood.keyRoot,
      q: hood.mode === 'min' ? 'm' : '',
      symbol: hood.mode === 'min' ? CIRCLE_OF_FIFTHS[hood.centerIdx].minLabel : CIRCLE_OF_FIFTHS[hood.centerIdx].majLabel,
    };

    svgWrap.innerHTML = renderChordWheelSvg({
      key,
      activeSlice: active,
      pathSlices: state.jamWheelPath,
    });

    const sumTitle = $('wheelKeySummaryTitle');
    if (sumTitle) sumTitle.textContent = `${hood.keyLabel} Neighborhood`;
    const sigBadge = $('wheelKeySigBadge');
    if (sigBadge) sigBadge.textContent = `${hood.sigShort} · ${hood.sigDetail}`;
    const modeBtn = $('wheelModeToggleBtn');
    if (modeBtn) modeBtn.textContent = hood.mode === 'min' ? 'Relative Major' : 'Relative Minor';

    const info = explainWheelChordInKey(active, key);
    const cTitle = $('wheelChordTitle');
    const cBadge = $('wheelChordBadge');
    const cExp = $('wheelChordExplain');
    const cKeys = $('wheelChordKeys');
    const setKeyBtn = $('wheelSetKeyBtn');
    if (cTitle) cTitle.textContent = active.symbol;
    if (cBadge) cBadge.textContent = info.badge;
    if (cExp) cExp.textContent = info.text;
    if (cKeys) {
      const notes = buildVoicing(active.root, active.q, 0, 58, 74);
      const flat = useFlats(key.root, key.mode);
      cKeys.textContent = `Piano keys: ${notes.map(m => midiName(m, flat)).join(' · ')}`;
    }
    if (setKeyBtn) {
      const isAlreadyKey = active.root === hood.keyRoot && ((active.q === 'm') === (hood.mode === 'min'));
      setKeyBtn.classList.toggle('hidden', isAlreadyKey);
      setKeyBtn.textContent = `Set ${active.symbol} as Key Center`;
    }

    const pathWrap = $('wheelPathChips');
    if (pathWrap) {
      pathWrap.innerHTML = '';
      if (!state.jamWheelPath.length) {
        pathWrap.innerHTML = '<span class="text-[var(--muted-foreground)]">Tap slices on the wheel (or try 1–5–6–4 / ii–V–I) to trace a shape!</span>';
      } else {
        state.jamWheelPath.forEach((s, idx) => {
          if (idx > 0) {
            const sep = document.createElement('span');
            sep.className = 'text-[var(--muted-foreground)]';
            sep.textContent = '→';
            pathWrap.appendChild(sep);
          }
          const badge = document.createElement('span');
          badge.className = 'px-2 py-0.5 rounded-md bg-[var(--card)] border border-[var(--card-border)] font-mono font-bold text-[var(--foreground)]';
          badge.textContent = `${idx + 1}. ${s.symbol}`;
          pathWrap.appendChild(badge);
        });
      }
    }
  }

  function renderJamStudio() {
    const compassPane = $('jamCompassPane');
    const studioPane = $('jamStudioPane');
    const wheelPane = $('jamWheelPane');
    const isStudio = state.jamSubTab === 'studio';
    const isWheel = state.jamSubTab === 'wheel';

    document.querySelectorAll('.jam-sub-btn').forEach(b => {
      b.dataset.active = b.dataset.jamSub === state.jamSubTab ? 'true' : 'false';
    });
    if (compassPane) compassPane.classList.toggle('hidden', isStudio || isWheel);
    if (studioPane) studioPane.classList.toggle('hidden', !isStudio);
    if (wheelPane) wheelPane.classList.toggle('hidden', !isWheel);
    syncPianoHintLegend();
    if (isWheel) {
      renderJamWheel();
      return;
    }
    if (!isStudio) return;

    const key = getJamStudioKey();
    const isRecMode = state.jamSource === 'recording';
    const take = recorder.lastTake;
    const recTimeline = take?.events?.length ? extractChordTimelineFromRecording(take, key) : null;
    const bars = getJamFlavoredBars();
    const grooveCfg = JAM_GROOVES[state.jamGroove] || JAM_GROOVES.ballad;

    document.querySelectorAll('.jam-source-btn').forEach(b => {
      b.dataset.active = b.dataset.jamSource === state.jamSource ? 'true' : 'false';
    });
    $('jamLoopPresetsRow')?.classList.toggle('hidden', isRecMode);
    $('jamBpmWrap')?.classList.toggle('hidden', isRecMode);
    $('jamLoopBarsGrid')?.classList.toggle('hidden', isRecMode);
    $('jamFlavorControlWrap')?.classList.toggle('hidden', isRecMode);
    $('jamRoleControlWrap')?.classList.toggle('hidden', isRecMode);
    $('jamRecTimelineWrap')?.classList.toggle('hidden', !isRecMode);
    if (isRecMode) $('jamBarEditorRow')?.classList.add('hidden');

    if (isRecMode) {
      const sumEl = $('jamRecSummary');
      const durBadge = $('jamRecDurationBadge');
      const chipsWrap = $('jamRecSpansChips');
      if (recTimeline && recTimeline.spans.length) {
        if (sumEl) sumEl.textContent = `🎙️ Your Recorded Take (${take.noteCount} notes · ${recTimeline.spans.length} chord spans):`;
        if (durBadge) {
          durBadge.textContent = `${(recTimeline.durationMs / 1000).toFixed(1)}s`;
          durBadge.classList.remove('hidden');
        }
        if (chipsWrap) {
          chipsWrap.innerHTML = '';
          recTimeline.spans.forEach((sp, idx) => {
            if (idx > 0) {
              const sep = document.createElement('span');
              sep.className = 'text-[var(--muted-foreground)]';
              sep.textContent = '→';
              chipsWrap.appendChild(sep);
            }
            const chip = document.createElement('span');
            chip.className = 'px-2 py-1 rounded-lg bg-[var(--card)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--foreground)]';
            chip.innerHTML = `<span class="font-bold">${sp.symbol}</span> <span class="text-[var(--muted-foreground)]">${(sp.startMs / 1000).toFixed(1)}s</span>`;
            chipsWrap.appendChild(chip);
          });
        }
      } else {
        if (sumEl) sumEl.textContent = '🎙️ No recording yet — tap ● Rec below, play any chords at your own tempo, then tap ✨ Generate Melody!';
        if (durBadge) durBadge.classList.add('hidden');
        if (chipsWrap) chipsWrap.innerHTML = '';
      }
    }

    $('jamBpmVal').textContent = `${state.jamBpm} BPM`;
    $('jamPlayLoopBtn').textContent = isRecMode
      ? (state.recPlaying ? '■ Stop Playback' : (state.recMelody ? '▶ Play Take + Melody' : '▶ Play Recording'))
      : (state.jamLoopPlaying ? '■ Stop Loop' : '▶ Start Loop');
    $('jamClearMelodyBtn')?.classList.toggle('hidden', isRecMode ? !state.recMelody : !state.jamMelody);

    document.querySelectorAll('.jam-flavor-btn').forEach(b => {
      b.dataset.active = b.dataset.flavor === state.jamFlavor ? 'true' : 'false';
    });
    document.querySelectorAll('.jam-groove-btn').forEach(b => {
      b.dataset.active = b.dataset.groove === state.jamGroove ? 'true' : 'false';
    });
    document.querySelectorAll('.jam-role-btn').forEach(b => {
      b.dataset.active = b.dataset.role === state.jamRole ? 'true' : 'false';
    });
    syncJamMelodyPromptUI();

    const safeBtn = $('jamSafeNotesBtn');
    if (safeBtn) {
      safeBtn.textContent = state.jamSafeNotes ? '🎯 Safe Notes: On' : '🎯 Safe Notes: Off';
      safeBtn.classList.toggle('border-[var(--success)]', state.jamSafeNotes);
      safeBtn.classList.toggle('text-[var(--success)]', state.jamSafeNotes);
      safeBtn.classList.toggle('border-[var(--card-border)]', !state.jamSafeNotes);
      safeBtn.classList.toggle('text-[var(--muted-foreground)]', !state.jamSafeNotes);
    }
    const sheetBtn = $('jamSheetToggleBtn');
    if (sheetBtn) {
      sheetBtn.textContent = state.jamShowSheet ? '🎼 Staff: On' : '🎼 Staff: Off';
      sheetBtn.classList.toggle('text-[var(--primary)]', state.jamShowSheet);
      sheetBtn.classList.toggle('text-[var(--muted-foreground)]', !state.jamShowSheet);
    }

    renderJamLoopBars();

    // Inline Single-Bar Chord Editor
    const editorRow = $('jamBarEditorRow');
    const editorChips = $('jamBarPaletteChips');
    const editorLbl = $('jamBarEditorLabel');
    if (editorRow && editorChips) {
      const open = state.jamEditingBarIdx >= 0 && state.jamEditingBarIdx < bars.length;
      editorRow.classList.toggle('hidden', !open);
      if (open) {
        if (editorLbl) editorLbl.textContent = `Editing Bar ${state.jamEditingBarIdx + 1} (${key.label}) — tap a chord or play one on your piano:`;
        editorChips.innerHTML = '';
        getDiatonicPaletteForKey(key).forEach(ch => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.dataset.paletteChord = ch.symbol;
          chip.className = 'px-2.5 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] font-semibold cursor-pointer';
          chip.innerHTML = `<span>${ch.symbol}</span> <span class="text-[10px] font-mono text-[var(--muted-foreground)]">${ch.roman}</span>`;
          chip.addEventListener('click', () => {
            const raw = ensureJamRawBars();
            raw[state.jamEditingBarIdx] = { ...ch };
            state.jamMelody = null;
            state.jamStatusNote = `✓ Set Bar ${state.jamEditingBarIdx + 1} to ${ch.symbol} (${ch.roman}).`;
            state.jamEditingBarIdx = -1;
            renderJamStudio();
          });
          editorChips.appendChild(chip);
        });
      }
    }

    // Clear, helpful 1-line tip explaining active Flavor + Role + Safe Notes
    const tipEl = $('jamStudioTip');
    if (tipEl) {
      const flavorMeta = JAM_FLAVORS.find(f => f.id === state.jamFlavor) || JAM_FLAVORS[1];
      const roleTip = state.jamRole === 'play_chords'
        ? (state.jamMelody ? '🎹 You play Chords · App plays Bass + Melody.' : '🎹 You play Chords · App plays Bass + Groove (tap ✨ Generate Melody to add a partner!).')
        : state.jamRole === 'play_melody'
        ? `🎵 App loops Chords + Bass · You jam Melody! ${state.jamSafeNotes ? '(Green keys = Chord Tones · Amber keys = Safe Scale Notes)' : ''}`
        : '▶ Listening to Chords + Melody together — flip Role anytime to jump in!';
      tipEl.textContent = state.jamStatusNote || `${roleTip} · ${flavorMeta.label}: ${flavorMeta.desc}`;
    }

    // Compact Live Grand Staff Sheet Music for the Loop + Generated Melody
    const sheetWrap = $('jamSheetWrap');
    const sheetBody = $('jamSheetBody');
    const sheetMeta = $('jamSheetMeta');
    const melBadge = $('jamMelodyBadge');
    if (sheetWrap && sheetBody) {
      sheetWrap.classList.toggle('hidden', !state.jamShowSheet);
      if (state.jamShowSheet) {
        if (isRecMode) {
          if (recTimeline && recTimeline.spans.length) {
            const score = buildRecordingMelodySheetScore(recTimeline, state.recMelody, key);
            if (sheetMeta) {
              sheetMeta.textContent = `Your Recording · ${score.key} · ${(recTimeline.durationMs / 1000).toFixed(1)}s · ${score.totalBars} chord spans`;
            }
            if (melBadge) {
              melBadge.textContent = state.recMelody
                ? `${state.recMelody.source === 'ai' ? '✨ Gemini Recording Melody' : '🎵 Recording Melody'}: ${state.recMelody.tip}`
                : 'Tap ✨ Generate Melody to compose a singing melody aligned to your exact recording!';
            }
            const recSig = state.recMelody ? `${state.recMelody.title}|${state.recMelody.notes.length}|${state.recMelody.notes[0]?.midi}` : 'none';
            const cacheKey = `REC|${recTimeline.spans.map(s => s.symbol + s.startMs).join(',')}| ${recSig}|${state.cueFadingMode}|${state.showTheoryOverlay ? 1 : 0}`;
            if (state.jamSheetCacheKey !== cacheKey || !sheetBody.innerHTML) {
              state.jamSheetCacheKey = cacheKey;
              sheetBody.innerHTML = renderGrandStaffSvg(score, {
                startBar: 1,
                endBar: Math.min(8, score.totalBars),
                barsPerSystem: Math.min(4, Math.max(2, score.totalBars)),
                hand: 'both',
                cueMode: state.cueFadingMode,
                chordMarkers: score.chordMarkers,
                showTheory: state.showTheoryOverlay,
              });
            }
          } else {
            if (sheetMeta) sheetMeta.textContent = 'Your Recording · Grand Staff';
            if (melBadge) melBadge.textContent = 'Record chords with ● Rec below to generate a melody alongside your take.';
            sheetBody.innerHTML = '';
            state.jamSheetCacheKey = '';
          }
        } else {
          const score = buildJamSheetScore(bars, state.jamMelody, { key, groove: state.jamGroove, bpm: state.jamBpm });
          if (sheetMeta) {
            sheetMeta.textContent = `${score.key} · ${score.timeSig} · ${state.jamBpm} BPM · ${JAM_FLAVORS.find(f => f.id === state.jamFlavor)?.label || 'Smooth'}`;
          }
          if (melBadge) {
            melBadge.textContent = state.jamMelody
              ? `${state.jamMelody.source === 'ai' ? '✨ Gemini Melody' : '🎵 Theory Melody'}: ${state.jamMelody.tip}`
              : 'Showing your chord voicings — tap ✨ Generate Melody to add a right-hand melody!';
          }
          const melSig = state.jamMelody ? `${state.jamMelody.title}|${state.jamMelody.notes.length}|${state.jamMelody.notes[0]?.midi}` : 'none';
          const cacheKey = `${bars.map(b => b.symbol + ':' + b.rhMidis.join(',')).join('|')}|${grooveCfg.id}|${melSig}|${state.cueFadingMode}|${state.showTheoryOverlay ? 1 : 0}`;
          if (state.jamSheetCacheKey !== cacheKey || !sheetBody.innerHTML) {
            state.jamSheetCacheKey = cacheKey;
            sheetBody.innerHTML = renderGrandStaffSvg(score, {
              startBar: 1,
              endBar: score.totalBars,
              barsPerSystem: Math.min(4, Math.max(2, score.totalBars)),
              hand: 'both',
              cueMode: state.cueFadingMode,
              chordMarkers: score.chordMarkers,
              showTheory: state.showTheoryOverlay,
              activeBar: state.jamActiveBarIdx + 1,
              activeBeat: state.jamActiveBarIdx * grooveCfg.beatsPerMeasure + state.jamActiveBeatInBar,
            });
          }
        }
      }
    }

    syncJamKeyboardHints();
  }

  // ==========================================================================
  // DEDICATED MUSIC THEORY & ANKI SPACED REPETITION CONTROLLER
  // ==========================================================================
  const THEORY_WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

  function stopTheoryAudio() {
    if (Array.isArray(state.theoryAudioTimers)) {
      state.theoryAudioTimers.forEach(t => clearTimeout(t));
      state.theoryAudioTimers = [];
    }
    sound.cancelSequences();
  }

  function estimateTheoryPlanMs(plan) {
    if (!Array.isArray(plan) || !plan.length) return 600;
    let maxSec = 0;
    for (const ev of plan) {
      if (!ev || typeof ev !== 'object') continue;
      const t = (Number(ev.timeSec) || 0) + (Number(ev.dur) || 0.45);
      if (t > maxSec) maxSec = t;
    }
    return Math.max(450, Math.min(6000, Math.round(maxSec * 1000)));
  }

  function playTheoryPlan(plan) {
    if (!Array.isArray(plan) || !plan.length) return;
    stopTheoryAudio();
    sound.unlockFromGesture();
    sound.playTheoryAudio(plan);
  }

  function playTheoryCompareAB(pickPlan, correctPlan) {
    if (!Array.isArray(pickPlan) || !pickPlan.length) {
      playTheoryPlan(correctPlan);
      return;
    }
    if (!Array.isArray(correctPlan) || !correctPlan.length) {
      playTheoryPlan(pickPlan);
      return;
    }
    stopTheoryAudio();
    sound.unlockFromGesture();
    sound.playTheoryAudio(pickPlan);
    const delayMs = estimateTheoryPlanMs(pickPlan) + 420;
    const tid = setTimeout(() => {
      sound.playTheoryAudio(correctPlan);
    }, delayMs);
    state.theoryAudioTimers.push(tid);
  }

  function syncPianoDockVisibility() {
    const dock = $('pianoDock');
    if (!dock) return;
    const hideDock = state.tab === 'theory' && !state.theoryPeekPiano;
    if (hideDock && state.waterfallFull) setWaterfallFull(false);
    dock.classList.toggle('hidden', hideDock);

    const stage = $('pianoStage');
    const minimized = !!state.pianoKeysMinimized && !state.waterfallOpen;
    if (stage) stage.classList.toggle('hidden', minimized);
    ['waterfallBtn', 'keyRangeBtn', 'latchBtn', 'octGroup', 'clearBtn'].forEach(id => {
      $(id)?.classList.toggle('hidden', minimized);
    });

    const collapseBtn = $('pianoCollapseBtn');
    if (collapseBtn) {
      collapseBtn.textContent = minimized ? 'Show Keys ▴' : 'Hide Keys ▾';
      collapseBtn.setAttribute('aria-expanded', minimized ? 'false' : 'true');
      collapseBtn.classList.toggle('border-[var(--primary)]', minimized);
      collapseBtn.classList.toggle('text-[var(--primary)]', minimized);
      collapseBtn.classList.toggle('border-[var(--card-border)]', !minimized);
      collapseBtn.classList.toggle('text-[var(--foreground)]', !minimized);
    }
    const askKeysBtn = $('askAiToggleKeysBtn');
    if (askKeysBtn) {
      askKeysBtn.textContent = minimized ? 'Show Keys ▴' : 'Hide Keys ▾';
      askKeysBtn.classList.toggle('border-[var(--primary)]', minimized);
      askKeysBtn.classList.toggle('text-[var(--primary)]', minimized);
    }

    document.querySelectorAll('.theory-peek-btn').forEach(btn => {
      btn.dataset.active = state.theoryPeekPiano ? 'true' : 'false';
      btn.setAttribute('aria-pressed', state.theoryPeekPiano ? 'true' : 'false');
      btn.textContent = state.theoryPeekPiano ? '🎹 Hide Piano' : '🎹 Peek Piano';
    });
    if (!hideDock && !minimized && state.waterfallOpen) {
      requestAnimationFrame(() => waterfall.resize());
    }
  }

  function togglePianoKeysMinimized() {
    state.pianoKeysMinimized = !state.pianoKeysMinimized;
    if (state.pianoKeysMinimized && state.waterfallOpen) {
      state.waterfallOpen = false;
      state.waterfallFull = false;
      updateWaterfallUI();
    }
    syncPianoDockVisibility();
  }

  function toggleTheoryPeekPiano() {
    state.theoryPeekPiano = !state.theoryPeekPiano;
    if (!state.theoryPeekPiano) {
      state.activeNotes.clear();
      state.activeVelocities.clear();
      sound.allNotesOff();
      updatePianoVisuals();
    }
    syncPianoDockVisibility();
  }

  function shuffleTheoryChoices(choices) {
    if (!Array.isArray(choices) || choices.length <= 1) {
      return Array.isArray(choices) ? [...choices] : [];
    }
    const copy = [...choices];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function getActiveTheoryItem() {
    const sess = state.theorySession;
    if (!sess || sess.phase !== 'question') return null;

    if (sess.kind === 'anki') {
      const aSess = sess.ankiSession;
      if (!aSess || aSess.done || aSess.currentIndex >= aSess.queue.length) return null;
      const cardId = aSess.queue[aSess.currentIndex];
      const catalogCard = getTheoryCardById(cardId);
      if (!catalogCard || !catalogCard.question) return null;
      const cacheKey = `${aSess.currentIndex}:${cardId}`;
      if (!sess.choiceCache.has(cacheKey)) {
        sess.choiceCache.set(cacheKey, shuffleTheoryChoices(catalogCard.question.choices));
      }
      return {
        question: catalogCard.question,
        cardId,
        shuffledChoices: sess.choiceCache.get(cacheKey),
        itemKey: cardId,
      };
    }

    if (!Array.isArray(sess.queue) || sess.qIdx < 0 || sess.qIdx >= sess.queue.length) return null;
    const item = sess.queue[sess.qIdx];
    return {
      question: item.question,
      cardId: item.cardId || null,
      shuffledChoices: item.shuffledChoices || [],
      itemKey: item.cardId || item.question.id,
    };
  }

  function getCardForTheoryItem(item, nowMs = Date.now()) {
    if (!item) return createAnkiCard('temp', nowMs);
    const sess = state.theorySession;
    if (item.cardId) {
      if (sess?.kind === 'anki' && sess.ankiSession?.cardsById?.[item.cardId]) {
        return sess.ankiSession.cardsById[item.cardId];
      }
      if (Object.prototype.hasOwnProperty.call(state.theory.ankiCards || {}, item.cardId)) {
        return state.theory.ankiCards[item.cardId];
      }
      return createAnkiCard(item.cardId, nowMs);
    }
    const key = item.question?.id || 'gym_temp';
    if (sess?.tempCards?.[key]) return sess.tempCards[key];
    return createAnkiCard(key, nowMs);
  }

  function exitTheorySession(targetSubTab = null) {
    stopTheoryAudio();
    state.theoryMiniSelected.clear();
    if (targetSubTab) {
      state.theorySubTab = targetSubTab;
    } else if (state.theorySession) {
      state.theorySubTab = state.theorySession.kind === 'lesson' ? 'lessons' : 'gym';
    }
    state.theoryScreen = 'browse';
    state.theorySession = null;
    renderTheoryTab();
  }

  function openTheoryLesson(lessonId) {
    const lesson = getTheoryLessonById(lessonId) || THEORY_LESSONS[0];
    if (!lesson) return;
    stopTheoryAudio();
    state.theoryMiniSelected.clear();
    state.theorySubTab = 'lessons';
    state.theoryScreen = 'lesson';
    state.theorySession = {
      kind: 'lesson',
      lessonId: lesson.id,
      lesson,
      phase: Array.isArray(lesson.conceptCards) && lesson.conceptCards.length > 0 ? 'concept' : 'question',
      conceptIdx: 0,
      queue: lesson.questions.map(q => ({
        question: q,
        cardId: q.cardId || null,
        shuffledChoices: shuffleTheoryChoices(q.choices),
        retryCount: 0,
      })),
      qIdx: 0,
      requeuedCount: 0,
      totalInitial: lesson.questions.length,
      firstTryCorrect: 0,
      seenWrongIds: new Set(),
      newlyEnrolled: 0,
      answered: null,
      completionInfo: null,
    };
    renderTheoryTab();
  }

  function startTheoryAnkiReview(mode = 'due') {
    stopTheoryAudio();
    state.theoryMiniSelected.clear();
    const nowMs = Date.now();
    const ankiSession = createAnkiReviewSession(state.theory, {
      mode,
      limit: 12,
      fallbackToLowestEase: mode === 'weak',
      allowStarterFallback: true,
      nowMs,
    });
    state.theorySubTab = 'gym';
    state.theoryScreen = 'quiz';
    state.theorySession = {
      kind: 'anki',
      mode,
      badge: mode === 'weak' ? '🔥 Weak Spots Drill' : '🧠 Anki Due Review',
      title: mode === 'weak' ? 'Weak & Lapsed Flashcards' : 'Anki Spaced Repetition Review',
      ankiSession,
      phase: ankiSession.done ? 'complete' : 'question',
      choiceCache: new Map(),
      firstTryCorrect: 0,
      seenWrongIds: new Set(),
      cardsReviewed: 0,
      answered: null,
    };
    renderTheoryTab();
  }

  function startTheoryGymRound(categoryId = 'ear_all') {
    stopTheoryAudio();
    state.theoryMiniSelected.clear();
    const round = generateTheoryGymRound(categoryId, { count: 10 });
    state.theorySubTab = 'gym';
    state.theoryScreen = 'quiz';
    state.theorySession = {
      kind: 'gym',
      categoryId: round.categoryId,
      categoryMeta: round.categoryMeta,
      phase: round.questions.length ? 'question' : 'complete',
      queue: round.questions.map(q => ({
        question: q,
        cardId: q.cardId || null,
        shuffledChoices: shuffleTheoryChoices(q.choices),
        retryCount: 0,
      })),
      qIdx: 0,
      requeuedCount: 0,
      totalInitial: round.questions.length,
      firstTryCorrect: 0,
      seenWrongIds: new Set(),
      answered: null,
      tempCards: {},
    };
    renderTheoryTab();
  }

  function renderTheoryLessonsPane() {
    const nowMs = Date.now();
    const rec = getRecommendedTheoryLesson(state.theory);
    const recMod = THEORY_MODULES.find(m => m.id === rec?.moduleId) || THEORY_MODULES[0];
    const completedSet = new Set(state.theory.completedLessons || []);
    const doneCount = THEORY_LESSONS.filter(l => completedSet.has(l.id)).length;
    const totalLessons = THEORY_LESSONS.length;
    const counts = getAnkiDeckCounts(state.theory, nowMs);

    $('theoryHeroModuleBadge').textContent = `Module ${recMod.order} · Lesson ${rec.code}`;
    $('theoryProgressText').textContent = `${doneCount}/${totalLessons} Lessons · ${counts.enrolled} Anki Cards`;
    $('theoryHeroTitle').textContent = rec.title;
    $('theoryHeroSummary').textContent = rec.summary;
    $('theoryProgressBar').style.width = `${Math.round((doneCount / Math.max(1, totalLessons)) * 100)}%`;

    const startBtn = $('theoryHeroStartBtn');
    startBtn.dataset.lessonId = rec.id;
    startBtn.textContent = doneCount > 0 ? `Continue Lesson ${rec.code} →` : `Start Lesson ${rec.code} →`;

    const revBtn = $('theoryHeroReviewBtn');
    if (counts.due > 0) {
      revBtn.textContent = `🧠 Review Due (${counts.due})`;
      revBtn.classList.remove('hidden');
    } else {
      revBtn.classList.add('hidden');
    }

    const listEl = $('theoryModulesList');
    listEl.innerHTML = '';
    THEORY_MODULES.forEach(mod => {
      const modLessons = mod.lessonIds.map(id => getTheoryLessonById(id)).filter(Boolean);
      const modDone = modLessons.filter(l => completedSet.has(l.id)).length;
      const allModDone = modDone === modLessons.length && modLessons.length > 0;

      const card = document.createElement('div');
      card.className = 'p-3.5 sm:p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] space-y-2.5 min-w-0 max-w-full';
      card.dataset.theoryModule = mod.id;

      const badgeCls = allModDone
        ? 'border-[var(--success)] text-[var(--success)]'
        : 'border-[var(--card-border)] text-[var(--muted-foreground)]';

      const lessonsHtml = modLessons.map(lesson => {
        const isDone = completedSet.has(lesson.id);
        const isRec = rec && lesson.id === rec.id;
        const bestPct = state.theory.lessonScores?.[lesson.id]?.bestPct;
        const statusPill = isDone
          ? `<span class="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--success)] text-[var(--success)] shrink-0">✓ Done${Number.isFinite(bestPct) ? ` · ${bestPct}%` : ''}</span>`
          : (isRec
            ? '<span class="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--primary)] text-[var(--primary)] shrink-0">Next</span>'
            : `<span class="text-[11px] font-mono text-[var(--muted-foreground)] shrink-0">~${lesson.durationMin || 3}m · Open</span>`);
        const btnBorder = isRec ? 'border-[var(--primary)]' : 'border-[var(--card-border)]';
        return `
          <button type="button" data-theory-lesson="${escapeHtml(lesson.id)}" class="theory-lesson-open-btn min-h-[44px] w-full p-3 rounded-xl bg-[var(--background)] border ${btnBorder} text-left flex items-center justify-between gap-2.5 cursor-pointer active:scale-[0.99] transition-transform min-w-0">
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] font-mono font-bold text-[var(--primary)]">${escapeHtml(lesson.code)}</span>
                <span class="text-xs sm:text-sm font-bold text-[var(--foreground)] leading-snug break-words">${escapeHtml(lesson.title)}</span>
              </div>
              <div class="text-xs text-[var(--muted-foreground)] leading-snug break-words">${escapeHtml(lesson.summary)}</div>
            </div>
            ${statusPill}
          </button>
        `;
      }).join('');

      card.innerHTML = `
        <div class="flex items-start justify-between gap-2 min-w-0">
          <div class="min-w-0 space-y-0.5">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-base leading-none">${mod.icon}</span>
              <h3 class="text-sm sm:text-base font-extrabold text-[var(--foreground)] leading-snug break-words">Module ${mod.order}: ${escapeHtml(mod.title)}</h3>
            </div>
            <p class="text-xs text-[var(--muted-foreground)] leading-relaxed break-words">${escapeHtml(mod.subtitle)}</p>
          </div>
          <span class="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-[var(--background)] border ${badgeCls} shrink-0 whitespace-nowrap">${modDone}/${modLessons.length} Done</span>
        </div>
        <div class="grid grid-cols-1 gap-2 min-w-0">${lessonsHtml}</div>
      `;
      listEl.appendChild(card);
    });

    listEl.querySelectorAll('.theory-lesson-open-btn').forEach(btn => {
      btn.addEventListener('click', () => openTheoryLesson(btn.dataset.theoryLesson));
    });
  }

  function countTheoryLearningOrWeak(theoryState) {
    const cardsObj = theoryState && typeof theoryState.ankiCards === 'object' && theoryState.ankiCards
      ? theoryState.ankiCards
      : {};
    let count = 0;
    for (const c of Object.values(cardsObj)) {
      if (!c || typeof c !== 'object') continue;
      const lapses = Number(c.lapses) || 0;
      const ease = Number.isFinite(c.ease) ? c.ease : 2.5;
      const intervalDays = Number(c.intervalDays) || 0;
      const isLearning = c.state === 'learning' || c.state === 'relearning';
      const isRecoveredMastered = c.state === 'review' && intervalDays >= 14 && ease >= 2.0 && c.lastRating !== 'again';
      const isWeak = !isRecoveredMastered && (
        c.state === 'relearning'
        || ease < 2.2
        || c.lastRating === 'again'
        || (lapses > 0 && intervalDays < 6)
      );
      if (isLearning || isWeak) count++;
    }
    return count;
  }

  function renderTheoryGymPane() {
    const counts = getAnkiDeckCounts(state.theory, Date.now());
    const weakDisplay = countTheoryLearningOrWeak(state.theory);
    $('theoryAnkiDueCount').textContent = String(counts.due);
    $('theoryAnkiWeakCount').textContent = String(weakDisplay);
    $('theoryAnkiNewCount').textContent = String(counts.newCount);
    $('theoryAnkiMetaText').textContent = `Enrolled: ${counts.enrolled}/${counts.totalCatalog} · Mastered: ${counts.mastered} · Re-queues missed cards in-session`;
    $('theoryStartDueReviewBtn').textContent = counts.due > 0
      ? `▶ Start Due Review (${counts.due})`
      : '▶ Start Due Review';
    $('theoryStartWeakDrillBtn').textContent = weakDisplay > 0
      ? `🔥 Drill Weak Spots (${weakDisplay})`
      : '🔥 Drill Weak Spots';
  }

  function renderTheoryMiniChips(notice = null) {
    const chipsEl = $('theoryMiniSelectedChips');
    if (!chipsEl) return;
    const sorted = [...state.theoryMiniSelected].sort((a, b) => a - b);
    if (notice) {
      chipsEl.innerHTML = `<span class="text-xs font-semibold text-[var(--warning)]">${escapeHtml(notice)}</span>`;
      return;
    }
    if (!sorted.length) {
      chipsEl.innerHTML = '<span class="text-xs text-[var(--muted-foreground)]">Tap keys below to build your answer…</span>';
      return;
    }
    chipsEl.innerHTML = sorted.map(m => {
      const label = midiName(m, [1, 3, 8, 10].includes(((m % 12) + 12) % 12));
      return `<span class="px-2 py-0.5 rounded-lg bg-[var(--card)] border border-[var(--primary)] text-[var(--primary)] font-mono font-bold text-xs">${escapeHtml(label)}</span>`;
    }).join('');
  }

  function renderTheoryMiniKeyboard(spec, evalResult = null) {
    const track = $('theoryMiniKeysTrack');
    const scrollWrap = $('theoryMiniKeysScroll');
    if (!track || !spec) return;

    const minMidi = Number.isFinite(spec.minMidi) ? spec.minMidi : 60;
    const maxMidi = Number.isFinite(spec.maxMidi) ? spec.maxMidi : 72;
    const whiteMidis = [];
    const blackDefs = [];

    for (let m = minMidi; m <= maxMidi; m++) {
      const pc = ((m % 12) + 12) % 12;
      if (THEORY_WHITE_PCS.has(pc)) {
        whiteMidis.push(m);
      } else if (whiteMidis.length > 0) {
        blackDefs.push({ midi: m, afterWhite: whiteMidis.length - 1 });
      }
    }

    const isExtended = whiteMidis.length > 9;
    track.className = isExtended
      ? 'relative h-[120px] sm:h-[136px] min-w-[540px] sm:min-w-full no-select'
      : 'relative h-[120px] sm:h-[136px] w-full no-select';

    const whiteW = 100 / Math.max(1, whiteMidis.length);
    const blackW = whiteW * 0.64;

    // Respect rootMidi === null AND requireBassPc != null (never pre-highlight!)
    const showRootHint = !evalResult
      && typeof spec.rootMidi === 'number'
      && Number.isFinite(spec.rootMidi)
      && spec.requireBassPc == null;

    const matchedSet = new Set(evalResult?.matchedMidis || []);
    const wrongSet = new Set(evalResult?.wrongMidis || []);
    const missedSet = new Set(evalResult?.missedMidis || []);
    if (evalResult && evalResult.reason === 'bass_mismatch' && evalResult.selectedMidis?.length) {
      const lowestSelected = evalResult.selectedMidis[0];
      matchedSet.delete(lowestSelected);
      wrongSet.add(lowestSelected);
      if (spec.targetMidis?.length) {
        missedSet.add(spec.targetMidis[0]);
      }
    }

    const getStateClass = (m) => {
      if (evalResult) {
        if (wrongSet.has(m)) return ' is-wrong';
        if (matchedSet.has(m)) return ' is-correct';
        if (missedSet.has(m)) return ' is-missed';
        return '';
      }
      let cls = '';
      if (showRootHint && m === spec.rootMidi) cls += ' is-root';
      if (state.theoryMiniSelected.has(m)) cls += ' is-selected';
      return cls;
    };

    const locked = !!evalResult;
    track.innerHTML = '';

    whiteMidis.forEach((m, idx) => {
      const pc = ((m % 12) + 12) % 12;
      const letter = pcName(pc, false);
      const oct = Math.floor(m / 12) - 1;
      const showOct = pc === 0 || idx === 0 || idx === whiteMidis.length - 1;
      const label = showOct ? `${letter}${oct}` : letter;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.miniMidi = String(m);
      btn.setAttribute('aria-label', `${letter}${oct}`);
      btn.setAttribute('aria-pressed', state.theoryMiniSelected.has(m) ? 'true' : 'false');
      btn.className = `mini-key-white absolute top-0 bottom-0 rounded-b-lg flex items-end justify-center pb-2 text-[11px] font-mono font-bold cursor-pointer${getStateClass(m)}`;
      btn.style.left = `${(idx * whiteW).toFixed(4)}%`;
      btn.style.width = `${whiteW.toFixed(4)}%`;
      btn.textContent = label;
      if (!locked) {
        btn.addEventListener('click', () => handleMiniKeyTap(m, spec));
      } else {
        btn.addEventListener('click', () => {
          sound.unlockFromGesture();
          sound.playNote(m, 0.78, 0, 0.8);
        });
      }
      track.appendChild(btn);
    });

    blackDefs.forEach(({ midi: m, afterWhite }) => {
      const pc = ((m % 12) + 12) % 12;
      const sharpLabel = pcName(pc, false);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.miniMidi = String(m);
      btn.setAttribute('aria-label', midiName(m, false));
      btn.setAttribute('aria-pressed', state.theoryMiniSelected.has(m) ? 'true' : 'false');
      btn.className = `mini-key-black absolute top-0 h-[60%] z-10 rounded-b-md flex items-end justify-center pb-1.5 text-[10px] font-mono font-bold cursor-pointer${getStateClass(m)}`;
      btn.style.left = `${((afterWhite + 1) * whiteW - blackW / 2).toFixed(4)}%`;
      btn.style.width = `${blackW.toFixed(4)}%`;
      btn.textContent = isExtended ? '' : sharpLabel;
      if (!locked) {
        btn.addEventListener('click', () => handleMiniKeyTap(m, spec));
      } else {
        btn.addEventListener('click', () => {
          sound.unlockFromGesture();
          sound.playNote(m, 0.78, 0, 0.8);
        });
      }
      track.appendChild(btn);
    });

    if (isExtended && scrollWrap && showRootHint) {
      const rootIdx = Math.max(0, whiteMidis.findIndex(w => w >= spec.rootMidi));
      requestAnimationFrame(() => {
        const targetX = (rootIdx / Math.max(1, whiteMidis.length)) * track.scrollWidth - scrollWrap.clientWidth * 0.35;
        scrollWrap.scrollLeft = Math.max(0, targetX);
      });
    } else if (scrollWrap) {
      scrollWrap.scrollLeft = 0;
    }

    renderTheoryMiniChips();
  }

  function handleMiniKeyTap(midi, spec) {
    const sess = state.theorySession;
    if (!sess || sess.answered) return;
    if (state.theoryMiniSelected.has(midi)) {
      state.theoryMiniSelected.delete(midi);
    } else {
      state.theoryMiniSelected.add(midi);
      sound.unlockFromGesture();
      sound.playNote(midi, 0.85, 0, 0.9);
    }
    const track = $('theoryMiniKeysTrack');
    const btn = track?.querySelector(`button[data-mini-midi="${midi}"]`);
    if (btn) {
      const active = state.theoryMiniSelected.has(midi);
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    renderTheoryMiniChips();
  }

  function renderTheoryFeedbackPanel(item, answered) {
    const box = $('theoryFeedbackBox');
    if (!box) return;
    if (!answered) {
      box.classList.add('hidden');
      return;
    }

    const q = item.question;
    box.classList.remove('hidden');
    box.classList.toggle('border-[var(--success)]', answered.isCorrect);
    box.classList.toggle('border-[var(--error)]', !answered.isCorrect);
    box.classList.toggle('border-[var(--card-border)]', false);

    const headlineEl = $('theoryFeedbackHeadline');
    if (answered.isCorrect) {
      headlineEl.textContent = '✓ Spot on!';
      headlineEl.className = 'text-sm sm:text-base font-extrabold leading-snug text-[var(--success)]';
    } else if (answered.evalResult?.reason === 'bass_mismatch') {
      headlineEl.textContent = 'Not quite — check the lowest (bass) note';
      headlineEl.className = 'text-sm sm:text-base font-extrabold leading-snug text-[var(--error)]';
    } else {
      headlineEl.textContent = 'Not quite — listen & compare';
      headlineEl.className = 'text-sm sm:text-base font-extrabold leading-snug text-[var(--error)]';
    }

    const explainText = (!answered.isCorrect && q.type === 'keyboard' && q.keyboardSpec?.targetLabel)
      ? `Target: ${q.keyboardSpec.targetLabel}. ${q.explanation}`
      : (q.explanation || '');
    $('theoryFeedbackExplain').textContent = explainText;

    const hasPickAudio = Array.isArray(answered.pickAudio) && answered.pickAudio.length > 0;
    const hasCorrectAudio = Array.isArray(answered.correctAudio) && answered.correctAudio.length > 0;

    const pickBtn = $('theoryReplayPickBtn');
    const corrBtn = $('theoryReplayCorrectBtn');
    const cmpBtn = $('theoryReplayCompareBtn');

    if (!answered.isCorrect) {
      pickBtn.classList.toggle('hidden', !hasPickAudio);
      corrBtn.textContent = '▶ Correct Answer';
      corrBtn.classList.toggle('hidden', !hasCorrectAudio);
      cmpBtn.classList.toggle('hidden', !(hasPickAudio && hasCorrectAudio));
    } else {
      pickBtn.classList.add('hidden');
      cmpBtn.classList.add('hidden');
      corrBtn.textContent = '▶ Hear Again';
      corrBtn.classList.toggle('hidden', !hasCorrectAudio);
    }

    const card = getCardForTheoryItem(item, Date.now());
    const previews = previewAnkiIntervals(card, Date.now());

    if (!answered.isCorrect) {
      $('theoryAnkiAgainWrap').classList.remove('hidden');
      $('theoryAnkiRatingRow').classList.add('hidden');
      $('theoryRateAgainHint').textContent = `Re-queue now · ${previews.again}`;
    } else {
      $('theoryAnkiAgainWrap').classList.add('hidden');
      $('theoryAnkiRatingRow').classList.remove('hidden');
      $('theoryRateHardHint').textContent = previews.hard;
      $('theoryRateGoodHint').textContent = `${previews.good} · Rec`;
      $('theoryRateEasyHint').textContent = previews.easy;
    }
  }

  function submitTheoryChoiceAnswer(selectedValue) {
    const sess = state.theorySession;
    const item = getActiveTheoryItem();
    if (!sess || !item || sess.answered) return;
    const q = item.question;
    const isCorrect = selectedValue === q.answer;
    if (isCorrect) {
      if (!sess.seenWrongIds.has(item.itemKey)) sess.firstTryCorrect += 1;
    } else {
      sess.seenWrongIds.add(item.itemKey);
    }
    const pickAudio = getTheoryAudioPlanForPick(q, selectedValue);
    const correctAudio = Array.isArray(q.audio) && q.audio.length ? q.audio : null;

    sess.answered = {
      isCorrect,
      selectedValue,
      evalResult: null,
      pickAudio,
      correctAudio,
    };

    // Highlight choices visually without re-shuffling
    $('theoryChoiceGrid').querySelectorAll('.theory-choice-btn').forEach(btn => {
      const val = btn.dataset.choiceVal;
      btn.disabled = true;
      if (val === selectedValue) {
        btn.dataset.state = isCorrect ? 'correct' : 'wrong';
      } else if (!isCorrect && val === q.answer) {
        btn.dataset.state = 'reveal';
      }
    });

    if (isCorrect && correctAudio) {
      playTheoryPlan(correctAudio);
    }
    renderTheoryFeedbackPanel(item, sess.answered);
    $('theoryFeedbackBox')?.scrollIntoView({ block: 'nearest' });
  }

  function submitTheoryMiniKeyboardAnswer() {
    const sess = state.theorySession;
    const item = getActiveTheoryItem();
    if (!sess || !item || sess.answered) return;
    const q = item.question;
    if (q.type !== 'keyboard' || !q.keyboardSpec) return;

    const selected = [...state.theoryMiniSelected].sort((a, b) => a - b);
    if (!selected.length) {
      renderTheoryMiniChips('Tap at least one key before checking!');
      return;
    }

    const evalResult = validateMiniKeyboardAnswer(selected, q.keyboardSpec);
    const isCorrect = !!evalResult.correct;
    if (isCorrect) {
      if (!sess.seenWrongIds.has(item.itemKey)) sess.firstTryCorrect += 1;
    } else {
      sess.seenWrongIds.add(item.itemKey);
    }

    const pickAudio = getTheoryAudioPlanForPick(q, selected);
    const correctAudio = Array.isArray(q.audio) && q.audio.length ? q.audio : null;

    sess.answered = {
      isCorrect,
      selectedValue: selected,
      evalResult,
      pickAudio,
      correctAudio,
    };

    renderTheoryMiniKeyboard(q.keyboardSpec, evalResult);
    $('theoryMiniSubmitBtn').disabled = true;
    $('theoryMiniClearBtn').disabled = true;
    if (isCorrect && correctAudio) {
      playTheoryPlan(correctAudio);
    }
    renderTheoryFeedbackPanel(item, sess.answered);
    $('theoryFeedbackBox')?.scrollIntoView({ block: 'nearest' });
  }

  function rateAndAdvanceTheoryQuestion(rating) {
    const sess = state.theorySession;
    const item = getActiveTheoryItem();
    if (!sess || !item || !sess.answered) return;
    stopTheoryAudio();
    const nowMs = Date.now();
    const cleanRating = ['again', 'hard', 'good', 'easy'].includes(rating) ? rating : 'good';

    if (sess.kind === 'anki') {
      const res = advanceAnkiSession(sess.ankiSession, cleanRating, nowMs);
      sess.ankiSession = res.session;
      if (res.updatedCard && res.updatedCard.cardId) {
        state.theory.ankiCards[res.updatedCard.cardId] = res.updatedCard;
      }
      sess.cardsReviewed += 1;
      if (sess.ankiSession.done) {
        sess.phase = 'complete';
      }
    } else if (sess.kind === 'lesson') {
      if (item.cardId) {
        if (!Object.prototype.hasOwnProperty.call(state.theory.ankiCards || {}, item.cardId)) {
          sess.newlyEnrolled = (sess.newlyEnrolled || 0) + 1;
        }
        const prevCard = getCardForTheoryItem(item, nowMs);
        const updatedCard = scheduleAnkiReview(prevCard, cleanRating, nowMs);
        state.theory.ankiCards[item.cardId] = updatedCard;
      }

      if (cleanRating === 'again') {
        const insertAt = Math.min(sess.queue.length, sess.qIdx + 3);
        sess.queue.splice(insertAt, 0, {
          question: item.question,
          cardId: item.cardId,
          shuffledChoices: shuffleTheoryChoices(item.question.choices),
          retryCount: (sess.queue[sess.qIdx]?.retryCount || 0) + 1,
        });
        sess.requeuedCount += 1;
      }
      sess.qIdx += 1;

      if (sess.qIdx >= sess.queue.length) {
        const scorePct = Math.round((sess.firstTryCorrect / Math.max(1, sess.totalInitial)) * 100);
        const enrollRes = enrollLessonAnkiCards(state.theory, sess.lessonId, nowMs);
        const compRes = recordTheoryLessonCompletion(enrollRes.theoryState, sess.lessonId, scorePct, nowMs);
        state.theory = compRes.theoryState;
        sess.completionInfo = {
          scorePct,
          newlyEnrolled: (sess.newlyEnrolled || 0) + (enrollRes.newlyEnrolled || 0) + (compRes.newlyEnrolled || 0),
          lessonCardCount: sess.lesson.ankiCardIds.length,
        };
        sess.phase = 'complete';
      }
    } else if (sess.kind === 'gym') {
      const key = item.question.id;
      const prevCard = getCardForTheoryItem(item, nowMs);
      sess.tempCards[key] = scheduleAnkiReview(prevCard, cleanRating, nowMs);

      if (cleanRating === 'again') {
        const insertAt = Math.min(sess.queue.length, sess.qIdx + 3);
        sess.queue.splice(insertAt, 0, {
          question: item.question,
          cardId: item.cardId,
          shuffledChoices: shuffleTheoryChoices(item.question.choices),
          retryCount: (sess.queue[sess.qIdx]?.retryCount || 0) + 1,
        });
        sess.requeuedCount += 1;
      }
      sess.qIdx += 1;
      if (sess.qIdx >= sess.queue.length) {
        if (!state.theory.gymStats || typeof state.theory.gymStats !== 'object') {
          state.theory.gymStats = { roundsCompleted: 0, totalAnswered: 0, totalCorrect: 0, byCategory: {} };
        }
        if (!state.theory.gymStats.byCategory || typeof state.theory.gymStats.byCategory !== 'object') {
          state.theory.gymStats.byCategory = {};
        }
        const answeredCount = Math.max(0, sess.totalInitial || 0);
        const correctCount = Math.max(0, Math.min(answeredCount, sess.firstTryCorrect || 0));
        state.theory.gymStats.roundsCompleted = (Number(state.theory.gymStats.roundsCompleted) || 0) + 1;
        state.theory.gymStats.totalAnswered = (Number(state.theory.gymStats.totalAnswered) || 0) + answeredCount;
        state.theory.gymStats.totalCorrect = (Number(state.theory.gymStats.totalCorrect) || 0) + correctCount;
        const catId = sess.categoryId || 'ear_all';
        const prevCat = state.theory.gymStats.byCategory[catId] || { answered: 0, correct: 0 };
        state.theory.gymStats.byCategory[catId] = {
          answered: (Number(prevCat.answered) || 0) + answeredCount,
          correct: (Number(prevCat.correct) || 0) + correctCount,
        };
        sess.phase = 'complete';
      }
    }

    sess.answered = null;
    state.theoryMiniSelected.clear();
    persist();
    renderTheoryTab();
    $('theorySessionTopBar')?.scrollIntoView({ block: 'nearest' });
  }

  function renderTheorySessionStage() {
    const sess = state.theorySession;
    if (!sess) return;

    // Top bar
    const backBtn = $('theoryBackBtn');
    const badgeEl = $('theorySessionBadge');
    const titleEl = $('theorySessionTitle');
    const stepEl = $('theorySessionStepText');
    const reqBadge = $('theorySessionRequeueBadge');
    const progBar = $('theorySessionProgressBar');

    let requeuedCount = 0;
    let progressPct = 10;

    if (sess.kind === 'lesson') {
      const mod = THEORY_MODULES.find(m => m.id === sess.lesson.moduleId) || THEORY_MODULES[0];
      backBtn.textContent = '← All Theory Lessons';
      badgeEl.textContent = `Module ${mod.order} · ${sess.lesson.code}`;
      titleEl.textContent = sess.lesson.title;
      requeuedCount = sess.requeuedCount || 0;
      const cLen = sess.lesson.conceptCards.length;
      const qLen = sess.queue.length;
      if (sess.phase === 'concept') {
        stepEl.textContent = `Concept ${sess.conceptIdx + 1} / ${cLen}`;
        progressPct = Math.round(((sess.conceptIdx + 1) / (cLen + qLen)) * 100);
      } else if (sess.phase === 'question') {
        stepEl.textContent = `${Math.min(sess.qIdx + 1, qLen)} / ${qLen}`;
        progressPct = Math.round(((cLen + sess.qIdx + 1) / (cLen + qLen)) * 100);
      } else {
        stepEl.textContent = 'Complete ✓';
        progressPct = 100;
      }
    } else if (sess.kind === 'anki') {
      backBtn.textContent = '← Practice Gym';
      badgeEl.textContent = sess.badge;
      titleEl.textContent = sess.title;
      requeuedCount = sess.ankiSession?.requeuedCount || 0;
      const totalQ = Math.max(1, sess.ankiSession?.queue?.length || 1);
      const idx = sess.ankiSession?.currentIndex || 0;
      if (sess.phase === 'question') {
        stepEl.textContent = `${Math.min(idx + 1, totalQ)} / ${totalQ}`;
        progressPct = Math.round(((idx + 1) / totalQ) * 100);
      } else {
        stepEl.textContent = 'Complete ✓';
        progressPct = 100;
      }
    } else {
      backBtn.textContent = '← Practice Gym';
      badgeEl.textContent = `${sess.categoryMeta?.icon || '⚡'} Practice Gym`;
      titleEl.textContent = sess.categoryMeta?.label || 'Practice Drill';
      requeuedCount = sess.requeuedCount || 0;
      const totalQ = Math.max(1, sess.queue.length);
      if (sess.phase === 'question') {
        stepEl.textContent = `${Math.min(sess.qIdx + 1, totalQ)} / ${totalQ}`;
        progressPct = Math.round(((sess.qIdx + 1) / totalQ) * 100);
      } else {
        stepEl.textContent = 'Complete ✓';
        progressPct = 100;
      }
    }

    if (requeuedCount > 0 && sess.phase !== 'complete') {
      reqBadge.textContent = `↺ ${requeuedCount} re-queued`;
      reqBadge.classList.remove('hidden');
    } else {
      reqBadge.classList.add('hidden');
    }
    progBar.style.width = `${Math.max(6, Math.min(100, progressPct))}%`;

    // Stage card visibility
    $('theoryConceptCard').classList.toggle('hidden', sess.phase !== 'concept');
    $('theoryQuestionCard').classList.toggle('hidden', sess.phase !== 'question');
    $('theoryCompleteCard').classList.toggle('hidden', sess.phase !== 'complete');

    // Phase 1: Concept Card
    if (sess.phase === 'concept' && sess.kind === 'lesson') {
      const cards = sess.lesson.conceptCards || [];
      const card = cards[sess.conceptIdx] || cards[0];
      $('theoryConceptKicker').textContent = `Concept ${sess.conceptIdx + 1} of ${cards.length} · Listen & See`;
      $('theoryConceptHeading').textContent = card.heading || card.title || '';

      const bodyHtml = [
        `<p>${escapeHtml(card.body || '')}</p>`,
        card.formula
          ? `<div class="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--primary)] font-mono text-xs font-bold text-[var(--primary)] break-words">${escapeHtml(card.formula)}</div>`
          : '',
      ].join('');
      $('theoryConceptBody').innerHTML = bodyHtml;

      const visEl = $('theoryConceptVisual');
      const svg = card.visual ? renderTheoryVisualSvg(card.visual) : '';
      if (svg) {
        visEl.innerHTML = svg;
        visEl.classList.remove('hidden');
      } else {
        visEl.innerHTML = '';
        visEl.classList.add('hidden');
      }

      const hearBtn = $('theoryConceptHearBtn');
      const hasAudio = Array.isArray(card.audio) && card.audio.length > 0;
      hearBtn.classList.toggle('hidden', !hasAudio);

      const cmpA = $('theoryConceptCompareBtnA');
      if (card.compareA && Array.isArray(card.compareA.audio)) {
        cmpA.textContent = card.compareA.label || '▶ Sound A';
        cmpA.classList.remove('hidden');
      } else {
        cmpA.classList.add('hidden');
      }

      const cmpB = $('theoryConceptCompareBtnB');
      if (card.compareB && Array.isArray(card.compareB.audio)) {
        cmpB.textContent = card.compareB.label || '▶ Sound B';
        cmpB.classList.remove('hidden');
      } else {
        cmpB.classList.add('hidden');
      }

      $('theoryConceptPrevBtn').classList.toggle('hidden', sess.conceptIdx <= 0);
      $('theoryConceptNextBtn').textContent = sess.conceptIdx < cards.length - 1
        ? 'Next Concept →'
        : 'Start Quick Check →';
      return;
    }

    // Phase 2: Question Card
    if (sess.phase === 'question') {
      const item = getActiveTheoryItem();
      if (!item) return;
      const q = item.question;

      $('theoryQuestionTypeBadge').textContent = q.badge || '🎧 Music Theory';
      $('theoryQuestionPrompt').textContent = q.prompt || '';

      const subEl = $('theoryQuestionSubprompt');
      const subText = q.subprompt || '';
      if (subText) {
        subEl.textContent = subText;
        subEl.classList.remove('hidden');
      } else {
        subEl.textContent = '';
        subEl.classList.add('hidden');
      }

      const visEl = $('theoryQuestionVisual');
      const svg = q.visual ? renderTheoryVisualSvg(q.visual) : '';
      if (svg) {
        visEl.innerHTML = svg;
        visEl.classList.remove('hidden');
      } else {
        visEl.innerHTML = '';
        visEl.classList.add('hidden');
      }

      const isKeyboard = q.type === 'keyboard' && q.keyboardSpec;
      const hasAudio = Array.isArray(q.audio) && q.audio.length > 0;
      const hasSlow = Array.isArray(q.slowAudio) && q.slowAudio.length > 0;

      const audioWrap = $('theoryQuestionAudioWrap');
      if (!isKeyboard && hasAudio) {
        audioWrap.classList.remove('hidden');
        $('theoryQuestionPlayBtn').textContent = q.type === 'rhythm_choice' ? '▶ Play Rhythm' : '▶ Play Sound';
        const slowBtn = $('theoryQuestionSlowBtn');
        if (hasSlow) {
          slowBtn.textContent = q.type === 'rhythm_choice' ? '▶ Slower Pulse' : '▶ Slow / Broken';
          slowBtn.classList.remove('hidden');
        } else {
          slowBtn.classList.add('hidden');
        }
      } else {
        audioWrap.classList.add('hidden');
      }

      const choiceGrid = $('theoryChoiceGrid');
      const miniWrap = $('theoryMiniKeyboardWrap');

      if (isKeyboard) {
        choiceGrid.classList.add('hidden');
        choiceGrid.innerHTML = '';
        miniWrap.classList.remove('hidden');
        $('theoryMiniReplayBtn').classList.toggle('hidden', !hasAudio);
        $('theoryMiniSubmitBtn').disabled = !!sess.answered;
        $('theoryMiniClearBtn').disabled = !!sess.answered;
        renderTheoryMiniKeyboard(q.keyboardSpec, sess.answered?.evalResult || null);
      } else {
        miniWrap.classList.add('hidden');
        choiceGrid.classList.remove('hidden');
        choiceGrid.innerHTML = '';
        item.shuffledChoices.forEach(ch => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.choiceVal = ch.value;
          btn.className = 'theory-choice-btn min-h-[44px] w-full p-2.5 sm:p-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] text-left flex flex-col justify-center gap-0.5 cursor-pointer active:scale-[0.98] transition-transform min-w-0';
          if (sess.answered) {
            btn.disabled = true;
            if (ch.value === sess.answered.selectedValue) {
              btn.dataset.state = sess.answered.isCorrect ? 'correct' : 'wrong';
            } else if (!sess.answered.isCorrect && ch.value === q.answer) {
              btn.dataset.state = 'reveal';
            }
          }
          const subHtml = ch.sub
            ? `<span class="text-[11px] text-[var(--muted-foreground)] leading-snug break-words">${escapeHtml(ch.sub)}</span>`
            : '';
          btn.innerHTML = `
            <span class="text-xs sm:text-sm font-bold text-[var(--foreground)] leading-snug break-words">${escapeHtml(ch.label)}</span>
            ${subHtml}
          `;
          btn.addEventListener('click', () => submitTheoryChoiceAnswer(ch.value));
          choiceGrid.appendChild(btn);
        });
      }

      renderTheoryFeedbackPanel(item, sess.answered);
      return;
    }

    // Phase 3: Completion Card
    if (sess.phase === 'complete') {
      const counts = getAnkiDeckCounts(state.theory, Date.now());
      const weakDisplay = countTheoryLearningOrWeak(state.theory);
      const tryBtn = $('theoryTryOnPianoBtn');
      const primBtn = $('theoryCompletePrimaryBtn');
      const backDoneBtn = $('theoryCompleteBackBtn');

      if (sess.kind === 'lesson') {
        const info = sess.completionInfo || { scorePct: 100, newlyEnrolled: 0, lessonCardCount: sess.lesson.ankiCardIds.length };
        $('theoryCompleteBadge').textContent = `✓ Lesson ${sess.lesson.code} Complete`;
        $('theoryCompleteTitle').textContent = sess.lesson.title;
        $('theoryCompleteStats').textContent = `${sess.firstTryCorrect}/${sess.totalInitial} first-try (${info.scorePct}%)${sess.requeuedCount > 0 ? ` · ${sess.requeuedCount} re-queued & mastered` : ''}`;
        $('theoryCompleteAnkiNote').textContent = info.newlyEnrolled > 0
          ? `🧠 Enrolled ${info.newlyEnrolled} new flashcards into your Anki Review Deck (${counts.enrolled}/${counts.totalCatalog} enrolled).`
          : `🧠 ${info.lessonCardCount} lesson flashcards synced & scheduled in your Anki Review Deck (${counts.enrolled}/${counts.totalCatalog} enrolled).`;

        if (sess.lesson.pianoLink) {
          tryBtn.textContent = `🎹 Try on Piano → ${sess.lesson.pianoLink.label || 'Open Linked Practice'}`;
          tryBtn.classList.remove('hidden');
        } else {
          tryBtn.classList.add('hidden');
        }

        const idx = THEORY_LESSONS.findIndex(l => l.id === sess.lesson.id);
        const nextLesson = idx >= 0 && idx + 1 < THEORY_LESSONS.length ? THEORY_LESSONS[idx + 1] : null;
        primBtn.textContent = nextLesson ? `Next Lesson (${nextLesson.code}) →` : '⚡ Go to Practice Gym →';
        backDoneBtn.textContent = '← All Theory Lessons';
      } else if (sess.kind === 'anki') {
        const gradCount = sess.ankiSession?.completedIds?.length || 0;
        const reqCount = sess.ankiSession?.requeuedCount || 0;
        $('theoryCompleteBadge').textContent = '🧠 Anki Review Complete';
        $('theoryCompleteTitle').textContent = sess.title;
        $('theoryCompleteStats').textContent = `${sess.cardsReviewed} ratings · ${gradCount} cards scheduled${reqCount > 0 ? ` · ${reqCount} re-queued & mastered` : ''}`;
        $('theoryCompleteAnkiNote').textContent = `Updated Deck — Due: ${counts.due} · Learning/Weak: ${weakDisplay} · Mastered: ${counts.mastered} (${counts.enrolled}/${counts.totalCatalog} enrolled).`;
        tryBtn.classList.add('hidden');
        primBtn.textContent = counts.due > 0 ? `▶ Review Next Due (${counts.due})` : '🔁 Practice 10-Q Ear Mix';
        backDoneBtn.textContent = '← Practice Gym';
      } else {
        const scorePct = Math.round((sess.firstTryCorrect / Math.max(1, sess.totalInitial)) * 100);
        $('theoryCompleteBadge').textContent = '⚡ Practice Round Complete';
        $('theoryCompleteTitle').textContent = sess.categoryMeta?.label || 'Practice Drill';
        $('theoryCompleteStats').textContent = `${sess.firstTryCorrect}/${sess.totalInitial} first-try (${scorePct}%)${sess.requeuedCount > 0 ? ` · ${sess.requeuedCount} re-queued & mastered` : ''}`;
        $('theoryCompleteAnkiNote').textContent = 'Fresh randomized questions every round — run another 10-question drill or review your Anki deck anytime.';
        tryBtn.classList.add('hidden');
        primBtn.textContent = '🔁 Another 10-Q Round';
        backDoneBtn.textContent = '← Practice Gym';
      }
    }
  }

  function renderTheoryTab() {
    const isBrowse = state.theoryScreen === 'browse';
    $('theoryBrowseBar').classList.toggle('hidden', !isBrowse);
    $('theory-pane-lessons').classList.toggle('hidden', !isBrowse || state.theorySubTab !== 'lessons');
    $('theory-pane-gym').classList.toggle('hidden', !isBrowse || state.theorySubTab !== 'gym');
    $('theorySessionStage').classList.toggle('hidden', isBrowse);

    document.querySelectorAll('.theory-sub-btn').forEach(b => {
      b.dataset.active = b.dataset.theorySub === state.theorySubTab ? 'true' : 'false';
    });

    if (isBrowse) {
      renderTheoryLessonsPane();
      renderTheoryGymPane();
    } else {
      renderTheorySessionStage();
    }
    syncPianoDockVisibility();
  }

  function jumpFromTheoryToPiano(pianoLink, fromLessonId = null) {
    if (!pianoLink) return;
    stopTheoryAudio();
    state.theoryPeekPiano = false;

    if (pianoLink.kind === 'course') {
      const idx = COURSE_UNITS.findIndex(u => u.id === pianoLink.unitId);
      const dayNum = idx >= 0 ? (idx + 1) : 1;
      const unitId = idx >= 0 ? COURSE_UNITS[idx].id : COURSE_UNITS[0].id;
      openTheoryUnitFromSource(unitId, dayNum, {
        kind: 'theory',
        label: 'Theory',
        lessonId: fromLessonId,
        why: pianoLink.why || `Try "${pianoLink.label || unitId}" right on your piano!`,
      });
      return;
    }

    if (pianoLink.kind === 'jam_wheel') {
      if (pianoLink.key) {
        const val = `${pianoLink.key.root}:${pianoLink.key.mode === 'min' ? 'min' : 'maj'}`;
        state.keySelect = val;
        if ($('keySelect')) {
          $('keySelect').value = Array.from($('keySelect').options).some(o => o.value === val) ? val : 'auto';
        }
        state.lastJamKey = { root: pianoLink.key.root, mode: pianoLink.key.mode === 'min' ? 'min' : 'maj' };
      }
      state.jamSubTab = 'wheel';
      state.jamWheelActiveSlice = null;
      switchTab('jam');
      return;
    }

    if (pianoLink.kind === 'jam_preset') {
      const preset = JAM_PRESETS.find(p => p.id === pianoLink.presetId) || JAM_PRESETS[0];
      stopJamLoop();
      state.jamSubTab = 'studio';
      state.jamSource = 'loop';
      state.jamPresetId = preset.id;
      state.jamGroove = preset.groove;
      state.jamBpm = (JAM_GROOVES[preset.groove] || JAM_GROOVES.ballad).defaultBpm;
      if (pianoLink.flavor && JAM_FLAVORS.some(f => f.id === pianoLink.flavor)) {
        state.jamFlavor = pianoLink.flavor;
      }
      state.jamRawBars = buildPresetBars(preset.id, getJamStudioKey());
      state.jamMelody = null;
      state.jamEditingBarIdx = -1;
      state.jamStatusNote = pianoLink.why || `🎹 Loaded "${preset.label}" from Music Theory — tap ▶ Start Loop or play along!`;
      switchTab('jam');
    }
  }

  // ==========================================================================
  // NAVIGATION & GLOBAL CONTROLS
  // ==========================================================================
  function switchTab(tabName) {
    if (tabName !== 'coach' && state.placementRecording) {
      cancelPlacementCheck();
    }
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback();
    stopArrangedSong();
    stopMidiPlayback();
    stopJamLoop();
    stopTheoryAudio();
    stopVoiceDictation();
    stopAiDemoPlayback();
    state.tab = tabName;
    sound.stopMetronome();
    sound.cancelSequences();
    state.songMetronomeOn = false;
    if ($('songMetronomeBtn')) $('songMetronomeBtn').textContent = 'Metronome: Off';

    if (tabName === 'theory') {
      state.theoryPeekPiano = false;
    }

    document.querySelectorAll('.main-tab-btn').forEach(b => {
      b.dataset.active = b.dataset.tab === tabName ? 'true' : 'false';
    });
    ['handel', 'coach', 'theory', 'sheet', 'audio', 'jam', 'ask'].forEach(t => {
      $(`view-${t}`).classList.toggle('hidden', t !== tabName);
    });

    setHints([], []);
    applyCueFadingVisuals();
    if (tabName === 'handel') renderHandelTab();
    if (tabName === 'coach') {
      resetLessonStepTiming();
      renderCoachTab();
    }
    if (tabName === 'theory') renderTheoryTab();
    if (tabName === 'sheet') renderSongTab();
    if (tabName === 'audio') drawWaveformCanvas();
    if (tabName === 'ask') {
      if (state.coachOpen) {
        state.coachOpen = false;
        renderCoachReview();
      }
      renderAskAiTab();
    }
    if (tabName === 'jam') {
      onNotesChanged(false);
      renderJamStudio();
    } else {
      syncPianoHintLegend();
    }
    syncPianoDockVisibility();
  }

  function updateLatchUI() {
    const btn = $('latchBtn');
    btn.textContent = `Hold: ${state.latch ? 'On' : 'Off'}`;
    btn.classList.toggle('border-[var(--primary)]', state.latch);
    btn.classList.toggle('text-[var(--primary)]', state.latch);
    btn.classList.toggle('border-[var(--card-border)]', !state.latch);
    btn.classList.toggle('text-[var(--muted-foreground)]', !state.latch);
  }

  // ==========================================================================
  // MIDI RECORDER: RECORD, PLAY BACK, COPY MIDI & DOWNLOAD .MID
  // ==========================================================================
  function stopMidiPlayback() {
    if (state.recPlayInterval) {
      clearInterval(state.recPlayInterval);
      state.recPlayInterval = null;
    }
    state.recPlayTimers.forEach(t => clearTimeout(t));
    state.recPlayTimers = [];
    waterfall.clearFalling();
    if (state.recPlaying) {
      state.recPlaying = false;
      sound.setSustain(false);
      sound.stopScheduledVoices(0.025);
      sound.allNotesOff();
      waterfall.setSustain(0);
      waterfall.releaseAllLive();
      state.activeNotes.clear();
      state.sustainedNotes.clear();
      state.sustainPedal = false;
      $('pedalBadge')?.classList.add('hidden');
      onNotesChanged(false);
      updateRecUI();
    }
  }

  function stopArrangedSong() {
    state.songPlayTimers.forEach(t => clearTimeout(t));
    state.songPlayTimers = [];
    if (state.songPlaying) {
      state.songPlaying = false;
      sound.setSustain(false);
      sound.allNotesOff();
      waterfall.clearFalling();
      waterfall.setSustain(0);
      state.activeNotes.clear();
      state.sustainedNotes.clear();
      state.sustainPedal = false;
      $('pedalBadge')?.classList.add('hidden');
      onNotesChanged(false);
      const btn = $('songPreviewBtn');
      if (btn) btn.textContent = '▶ Play Song';
    }
  }

  function toggleArrangedSongPlayback() {
    if (state.songPlaying) {
      stopArrangedSong();
      return;
    }
    const song = state.activeSong;
    if (!song || !song.bars.length) return;
    stopPiecePlayback();
    stopMidiPlayback();
    sound.cancelSequences();

    const arr = arrangeSongForPiano(song, {
      startBar: state.songBarIdx,
      style: state.songStyle,
      speed: state.songSpeed,
    });
    if (!arr.events.length) return;

    state.songPlaying = true;
    state.activeNotes.clear();
    state.sustainedNotes.clear();
    sound.allNotesOff();
    const btn = $('songPreviewBtn');
    if (btn) btn.textContent = '■ Stop Song';

    const leadIn = (state.waterfallOpen && state.waterfallFull) ? 1400 : (state.waterfallOpen ? 900 : 0);
    if (state.waterfallOpen) {
      waterfall.scheduleFallingNotes(arr.noteBlocks, leadIn);
    }

    const toYamaha = !!(sound.midiOut && sound.useMidiOut);
    arr.events.forEach(ev => {
      const tid = setTimeout(() => {
        if (!state.songPlaying) return;
        if (ev.type === 'bar') {
          state.songBarIdx = Math.min(song.bars.length - 1, ev.barIdx);
          renderSongPlayThrough(song);
        } else if (ev.type === 'noteOn') {
          state.sustainedNotes.delete(ev.midi);
          state.activeNotes.add(ev.midi);
          if (toYamaha) sound.sendMidiNoteOn(ev.midi, ev.vel || 88);
          else sound.noteOn(ev.midi, Math.max(0.22, (ev.vel || 88) / 127));
          updatePianoVisuals();
        } else if (ev.type === 'noteOff') {
          if (toYamaha) sound.sendMidiNoteOff(ev.midi);
          else sound.noteOff(ev.midi);
          if (state.sustainPedal) {
            state.sustainedNotes.add(ev.midi);
          } else {
            state.activeNotes.delete(ev.midi);
            updatePianoVisuals();
          }
        } else if (ev.type === 'cc' && ev.controller === 64) {
          const prevDown = state.sustainPedal;
          if (toYamaha) {
            sound.sendMidiSustainCC(ev.value);
            state.sustainPedal = prevDown ? ev.value >= 26 : ev.value >= 38;
          } else {
            state.sustainPedal = sound.setSustainCC(ev.value);
          }
          waterfall.setSustain(ev.value / 127);
          updatePedalBadge(ev.value, state.sustainPedal);
          if (prevDown && !state.sustainPedal && state.sustainedNotes.size) {
            state.sustainedNotes.forEach(n => state.activeNotes.delete(n));
            state.sustainedNotes.clear();
            updatePianoVisuals();
          }
        }
      }, leadIn + ev.t);
      state.songPlayTimers.push(tid);
    });

    const endTid = setTimeout(() => {
      stopArrangedSong();
    }, leadIn + arr.durationMs + 500);
    state.songPlayTimers.push(endTid);
  }

  function previewMusicPill(token) {
    if (!token) return;
    if (token.type === 'time') {
      const take = recorder.lastTake;
      if (take && take.events && take.events.length) {
        const start = Math.max(0, token.ms - 1500);
        const end = Math.min(take.durationMs || (token.ms + 2500), token.ms + 2500);
        playRecordedRange(start, end, 0.85, true);
      }
      return;
    }
    const notes = token.notes || [];
    if (!notes.length) return;
    stopPiecePlayback();
    stopArrangedSong();
    stopMidiPlayback();
    // Highlight keys on piano keyboard & waterfall landing beams
    if (token.type === 'note' && notes.length === 1) {
      setHints([notes[0]], []);
      sound.playNote(notes[0], 0.88);
      waterfall.pulseNote(notes[0], 700, 0.88);
    } else {
      setHints([], notes);
      sound.playChord(notes, 0.014, 1.35);
      notes.forEach(m => waterfall.pulseNote(m, 900, 0.84));
    }
    const bar = $('pianoStatusBar');
    const status = $('pianoStatus');
    if (bar && status) {
      bar.classList.remove('hidden');
      const preferFlat = /b|♭/.test(token.text) || /7|sus|m/.test(token.text);
      const spelled = notes.map(m => midiName(m, preferFlat)).join(' · ');
      status.textContent = `Showing ${token.text}: ${spelled} (highlighted on piano)`;
    }
  }

  function appendInteractiveMusicText(container, rawText) {
    if (!container) return;
    const tokens = tokenizeMusicText(rawText);
    for (const tok of tokens) {
      if (tok.type === 'text') {
        container.appendChild(document.createTextNode(tok.text));
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.pillType = tok.type;
      btn.dataset.pillText = tok.text;
      if (tok.type === 'time') {
        btn.className = 'inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md border border-[var(--warning)] bg-[var(--background)] text-[var(--warning)] font-mono text-[11px] font-semibold cursor-pointer align-baseline active:opacity-75';
        btn.textContent = `⏱ ${tok.text}`;
        btn.title = `Replay around ${tok.text} on piano & Waterfall`;
      } else if (tok.type === 'voicing') {
        btn.className = 'inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md border border-[var(--primary)] bg-[var(--background)] text-[var(--primary)] font-mono text-[11px] font-semibold cursor-pointer align-baseline active:opacity-75';
        btn.textContent = `▶ ${tok.text}`;
        btn.title = `Play & highlight ${tok.text} on piano`;
      } else if (tok.type === 'chord') {
        btn.className = 'inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md border border-[var(--primary)] bg-[var(--card)] text-[var(--primary)] font-mono text-[11px] font-semibold cursor-pointer align-baseline active:opacity-75';
        btn.textContent = `▶ ${tok.text}`;
        btn.title = `Play & highlight ${tok.text} on piano`;
      } else {
        btn.className = 'inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md border border-[var(--accent)] bg-[var(--background)] text-[var(--accent)] font-mono text-[11px] font-semibold cursor-pointer align-baseline active:opacity-75';
        btn.textContent = `♪ ${tok.text}`;
        btn.title = `Play & highlight ${tok.text} on piano`;
      }
      btn.addEventListener('click', () => previewMusicPill(tok));
      container.appendChild(btn);
    }
  }

  function setInteractiveMusicText(el, rawText) {
    if (!el) return;
    el.innerHTML = '';
    appendInteractiveMusicText(el, rawText);
  }

  function recordTakeOnceIntoActiveProfile(take, review, opts = {}) {
    if (!take || take._profileRecorded || !review || !review.ready) return;
    take._profileRecorded = true;
    const pid = take._profileId || opts.profileId || getEffectiveProfileId();
    take._profileId = pid;
    if (review && typeof review === 'object') review._profileId = pid;
    const skipUnitMastery = !!opts.skipUnitMastery;
    const unitId = skipUnitMastery
      ? null
      : (opts.unitId || (state.tab === 'coach' ? COURSE_UNITS[state.currentDay - 1]?.id : null));
    const existingStatus = unitId ? state.skillProfiles[pid]?.unitMastery?.[unitId]?.status : null;
    const unitStatus = skipUnitMastery
      ? undefined
      : (opts.unitStatus || (unitId ? (existingStatus || 'in_progress') : undefined));
    state.skillProfiles[pid] = recordTakeIntoProfile(state.skillProfiles[pid], review, {
      ...opts,
      profileId: pid,
      skipUnitMastery,
      unitId,
      unitStatus,
    });
    persist();
    if (state.tab === 'coach') {
      renderSkillProfileDrawer();
      renderTodaySessionCard();
    }
  }

  function renderCoachReview() {
    const card = $('coachReviewCard');
    if (!card) return;
    const rev = state.coachReview;
    if (!rev || !rev.ready || !state.coachOpen) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    const songPrefix = rev.songTitle ? `${rev.songTitle} · ` : '';
    $('coachMetaPill').textContent = `${songPrefix}~${rev.bpm} BPM · Groove ${rev.scores.groove}% · Smooth ${rev.scores.smooth}%`;
    const deltaEl = $('coachDeltaPill');
    if (rev.deltaVsPrev) {
      deltaEl.textContent = rev.deltaVsPrev;
      deltaEl.classList.remove('hidden');
    } else {
      deltaEl.classList.add('hidden');
    }

    // Optional 1-Tap Gut-Check row (strictly non-blocking: Win & Focus remain visible!)
    document.querySelectorAll('.gut-check-btn').forEach(btn => {
      const active = state.activeGutFeel === btn.dataset.feel;
      btn.classList.toggle('border-[var(--primary)]', active);
      btn.classList.toggle('text-[var(--primary)]', active);
      btn.classList.toggle('font-bold', active);
      btn.classList.toggle('border-[var(--card-border)]', !active);
    });
    const gutFb = $('coachGutFeedback');
    if (gutFb) {
      if (state.gutFeedback) {
        gutFb.textContent = state.gutFeedback;
        gutFb.classList.remove('hidden');
      } else {
        gutFb.textContent = '';
        gutFb.classList.add('hidden');
      }
    }

    setInteractiveMusicText($('coachWinText'), rev.win);
    const focus = rev.primaryFocus;
    setInteractiveMusicText($('coachFocusTitle'), focus ? `🎯 ${focus.title}` : '');
    setInteractiveMusicText($('coachFocusDetail'), focus ? focus.detail : '');

    const hasVoicingCompare = !!(focus && focus.yoursNotes && focus.smoothNotes);
    $('coachHearYoursBtn').classList.toggle('hidden', !hasVoicingCompare);
    $('coachHearSmoothBtn').classList.toggle('hidden', !hasVoicingCompare);
    $('coachSpotSlowBtn').classList.toggle('hidden', !(focus && focus.loopEndMs > focus.loopStartMs));

    const secRow = $('coachSectionRow');
    const secChips = $('coachSectionChips');
    secChips.innerHTML = '';
    if (rev.sections && rev.sections.length > 1) {
      secRow.classList.remove('hidden');
      rev.sections.forEach(sec => {
        const b = document.createElement('button');
        b.type = 'button';
        const colCls = sec.kind === 'good'
          ? 'border-[var(--success)] text-[var(--success)]'
          : (sec.kind === 'pedal' ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-[var(--warning)] text-[var(--warning)]');
        b.className = `px-2 py-0.5 rounded-md border bg-[var(--card)] font-mono font-semibold cursor-pointer ${colCls}`;
        b.textContent = `${sec.badge} ${sec.label}`;
        b.title = sec.caption;
        b.addEventListener('click', () => playRecordedRange(sec.startMs, sec.endMs, 0.85, true));
        secChips.appendChild(b);
      });
    } else {
      secRow.classList.add('hidden');
    }

    const secBox = $('coachSecondaryBox');
    if (state.coachDetailsOpen) {
      secBox.innerHTML = '';
      (rev.secondaryTips || []).forEach(t => {
        const row = document.createElement('div');
        row.className = 'leading-relaxed';
        row.appendChild(document.createTextNode('• '));
        const strong = document.createElement('strong');
        strong.className = 'text-[var(--foreground)]';
        appendInteractiveMusicText(strong, `${t.title}:`);
        row.appendChild(strong);
        row.appendChild(document.createTextNode(' '));
        appendInteractiveMusicText(row, t.detail);
        secBox.appendChild(row);
      });
      const scoreRow = document.createElement('div');
      scoreRow.innerHTML = `• <strong>Scorecard:</strong> Groove ${rev.scores.groove}% · Smooth Hands ${rev.scores.smooth}% · Balance ${rev.scores.balance}% · Pedal ${rev.scores.pedal}%`;
      secBox.appendChild(scoreRow);
      const bodyRow = document.createElement('div');
      bodyRow.innerHTML = '• <strong>Physical check-in:</strong> Shoulders dropped &amp; wrists loose? (MIDI hears timing &amp; touch, not posture!)';
      secBox.appendChild(bodyRow);
      secBox.classList.remove('hidden');
    } else {
      secBox.classList.add('hidden');
    }
  }

  // ==========================================================================
  // VOICE CAPTURE (iOS MIDI Browser MediaRecorder / WAV → Gemini + Web Speech Fallback)
  // ==========================================================================
  function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function blobToBase64(blob) {
    if (blob && typeof blob.arrayBuffer === 'function') {
      return blob.arrayBuffer().then(arrayBufferToBase64);
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error('Could not read audio blob'));
      reader.readAsDataURL(blob);
    });
  }

  function downsampleFloatChunks(chunks, srcRate, targetRate = 16000) {
    const totalLen = chunks.reduce((s, c) => s + c.length, 0);
    if (!totalLen) return new Float32Array(0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    if (!srcRate || srcRate <= targetRate) return merged;
    const ratio = srcRate / targetRate;
    const outLen = Math.max(1, Math.floor(totalLen / ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      out[i] = merged[Math.min(totalLen - 1, Math.floor(i * ratio))];
    }
    return out;
  }

  function resetVoiceButtonUI(keepStatusText = false) {
    if (state.voiceActiveBtn) {
      state.voiceActiveBtn.textContent = '🎤 Speak';
      state.voiceActiveBtn.classList.remove('border-[var(--error)]', 'text-[var(--error)]');
      state.voiceActiveBtn.classList.add('border-[var(--primary)]', 'text-[var(--primary)]');
      state.voiceActiveBtn = null;
    }
    if (state.voiceActiveStatusEl) {
      if (!keepStatusText) {
        state.voiceActiveStatusEl.classList.add('hidden');
        state.voiceActiveStatusEl.textContent = '';
      }
      state.voiceActiveStatusEl = null;
    }
  }

  function stopVoiceDictation(keepStatusText = false) {
    if (state.voiceMediaSession) {
      const sess = state.voiceMediaSession;
      state.voiceMediaSession = null;
      try { sess.abort(); } catch (_) {}
    }
    if (state.voiceRecognition) {
      const rec = state.voiceRecognition;
      state.voiceRecognition = null;
      try { rec.abort(); } catch (_) {}
    }
    resetVoiceButtonUI(keepStatusText);
  }

  function showVoiceStatus(statusEl, msg) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.remove('hidden');
  }

  async function toggleVoiceDictation({ buttonEl, inputEl, statusEl, onFinalTranscript, onAudioCaptured }) {
    if (!buttonEl || !inputEl) return;

    // Second tap while actively recording -> stop & send!
    if (state.voiceMediaSession && state.voiceActiveBtn === buttonEl) {
      const sess = state.voiceMediaSession;
      state.voiceMediaSession = null;
      sess.stopAndSend();
      return;
    }
    if (state.voiceRecognition && state.voiceActiveBtn === buttonEl) {
      try { state.voiceRecognition.stop(); } catch (_) { stopVoiceDictation(); }
      return;
    }
    stopVoiceDictation();
    if (state.acousticMicRunning) stopAcousticPianoMic(true);
    if (state.askAiAcousticRecording) stopAskAiAcousticRecording(false);

    const canSendAudioToGemini = !!(
      state.aiKey &&
      state.aiProvider !== 'openai' &&
      typeof onAudioCaptured === 'function' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    );

    // Tier 1: Direct Mic Audio (MediaRecorder or 16kHz PCM WAV fallback) -> Gemini Helium
    // Works reliably inside iOS MIDI Browser (WKWebView), iOS Safari, Android Chrome & Desktop!
    if (canSendAudioToGemini) {
      let stream = null;
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
        } catch (_) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      } catch (err) {
        const name = err?.name || '';
        const msg = (name === 'NotAllowedError' || name === 'PermissionDeniedError')
          ? 'Microphone permission blocked — allow Microphone for your MIDI browser in iOS Settings, or tap the 🎙️ mic on your iOS keyboard.'
          : `Microphone unavailable (${name || err?.message || 'blocked'}) — tap the 🎙️ mic on your iOS keyboard to dictate right into this box.`;
        showVoiceStatus(statusEl, msg);
        inputEl.focus();
        return;
      }

      if (stream) {
        const startMs = Date.now();
        let stopped = false;
        let tickTimer = null;
        let maxTimer = null;

        const updateRecLabel = () => {
          const sec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
          const rem = String(sec % 60).padStart(2, '0');
          buttonEl.textContent = `■ Send 0:${rem}`;
        };
        const cleanupStream = () => {
          clearInterval(tickTimer);
          clearTimeout(maxTimer);
          try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        };

        state.voiceActiveBtn = buttonEl;
        state.voiceActiveStatusEl = statusEl || null;
        buttonEl.classList.remove('border-[var(--primary)]', 'text-[var(--primary)]');
        buttonEl.classList.add('border-[var(--error)]', 'text-[var(--error)]');
        updateRecLabel();
        showVoiceStatus(statusEl, '🎙️ Recording your voice — tap ■ Send when finished speaking.');

        // Prefer native MediaRecorder (audio/mp4 on iOS Safari/WKWebView, audio/webm on Chrome)
        let startedMediaRecorder = false;
        if (typeof window.MediaRecorder === 'function') {
          try {
            const preferred = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac'];
            const chosenMime = typeof window.MediaRecorder.isTypeSupported === 'function'
              ? (preferred.find(m => window.MediaRecorder.isTypeSupported(m)) || '')
              : '';
            const rec = chosenMime
              ? new window.MediaRecorder(stream, { mimeType: chosenMime })
              : new window.MediaRecorder(stream);
            const chunks = [];
            rec.ondataavailable = (ev) => {
              if (ev && ev.data && ev.data.size > 0) chunks.push(ev.data);
            };
            let shouldSend = false;
            rec.onstop = async () => {
              cleanupStream();
              if (!shouldSend) return;
              const durationSec = Math.max(0.3, (Date.now() - startMs) / 1000);
              const rawMime = (rec.mimeType || chosenMime || chunks[0]?.type || 'audio/mp4').split(';')[0].trim() || 'audio/mp4';
              const blob = new Blob(chunks, { type: rawMime });
              if (!blob.size) {
                resetVoiceButtonUI(true);
                showVoiceStatus(statusEl, 'No voice audio captured — tap 🎤 Speak and try again.');
                return;
              }
              try {
                const data = await blobToBase64(blob);
                resetVoiceButtonUI(false);
                onAudioCaptured({ mimeType: rawMime, data, durationSec });
              } catch (readErr) {
                resetVoiceButtonUI(true);
                showVoiceStatus(statusEl, `Could not encode voice (${readErr?.message || 'error'}) — try typing instead.`);
              }
            };
            rec.start();
            startedMediaRecorder = true;

            const stopAndSend = () => {
              if (stopped) return;
              stopped = true;
              shouldSend = true;
              buttonEl.textContent = 'Sending…';
              try { rec.stop(); } catch (_) { cleanupStream(); resetVoiceButtonUI(false); }
            };
            const abort = () => {
              if (stopped) return;
              stopped = true;
              shouldSend = false;
              try { if (rec.state !== 'inactive') rec.stop(); } catch (_) {}
              cleanupStream();
            };

            state.voiceMediaSession = { stopAndSend, abort };
            tickTimer = setInterval(updateRecLabel, 500);
            maxTimer = setTimeout(() => {
              if (state.voiceMediaSession?.stopAndSend === stopAndSend) {
                state.voiceMediaSession = null;
                stopAndSend();
              }
            }, 30000);
            return;
          } catch (_) {
            startedMediaRecorder = false;
          }
        }

        // Sub-fallback inside getUserMedia (for older iOS WKWebView without MediaRecorder): 16kHz Mono WAV!
        if (!startedMediaRecorder) {
          try {
            const AC = window.AudioContext || window.webkitAudioContext;
            const ctx = new AC();
            const src = ctx.createMediaStreamSource(stream);
            const proc = ctx.createScriptProcessor(4096, 1, 1);
            const pcmChunks = [];
            proc.onaudioprocess = (ev) => {
              if (stopped) return;
              const ch = ev.inputBuffer.getChannelData(0);
              pcmChunks.push(new Float32Array(ch));
            };
            src.connect(proc);
            proc.connect(ctx.destination);

            const cleanupPcm = () => {
              try { proc.disconnect(); } catch (_) {}
              try { src.disconnect(); } catch (_) {}
              try { ctx.close(); } catch (_) {}
              cleanupStream();
            };
            const stopAndSend = () => {
              if (stopped) return;
              stopped = true;
              const sampleRate = ctx.sampleRate || 44100;
              cleanupPcm();
              const durationSec = Math.max(0.3, (Date.now() - startMs) / 1000);
              const down = downsampleFloatChunks(pcmChunks, sampleRate, 16000);
              if (down.length < 400) {
                resetVoiceButtonUI(true);
                showVoiceStatus(statusEl, 'No voice audio captured — tap 🎤 Speak and try again.');
                return;
              }
              const wavBuf = encodePcmToWavBuffer(down, 16000);
              const data = arrayBufferToBase64(wavBuf);
              resetVoiceButtonUI(false);
              onAudioCaptured({ mimeType: 'audio/wav', data, durationSec });
            };
            const abort = () => {
              if (stopped) return;
              stopped = true;
              cleanupPcm();
            };

            state.voiceMediaSession = { stopAndSend, abort };
            tickTimer = setInterval(updateRecLabel, 500);
            maxTimer = setTimeout(() => {
              if (state.voiceMediaSession?.stopAndSend === stopAndSend) {
                state.voiceMediaSession = null;
                stopAndSend();
              }
            }, 30000);
            return;
          } catch (err) {
            cleanupStream();
            resetVoiceButtonUI(true);
            showVoiceStatus(statusEl, `Could not start voice recorder (${err?.message || 'error'}) — type your question or tap the iOS keyboard 🎙️ key.`);
            inputEl.focus();
            return;
          }
        }
      }
    }

    // If no Gemini key yet on iOS or getUserMedia is absent on iOS WKWebView, don't hit broken webkitSpeechRecognition
    const isIosDevice = /iPad|iPhone|iPod/i.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
    const hasGetUserMedia = !!(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
    if (isIosDevice && (!hasGetUserMedia || !state.aiKey)) {
      const msg = !state.aiKey
        ? 'Add your Gemini API key in Tools ▾ → AI Key to record voice directly, or tap the 🎙️ mic button on your iOS keyboard!'
        : 'This iOS MIDI browser does not expose web microphone access — tap the 🎙️ mic button on your iOS keyboard to speak directly into this box!';
      showVoiceStatus(statusEl, msg);
      inputEl.focus();
      return;
    }

    // Tier 2: Browser Web Speech API fallback (desktop/Android when no Gemini key yet or OpenAI provider)
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      const msg = !state.aiKey
        ? 'Add your Gemini API key in Tools ▾ → AI Key to record voice questions directly (or use your keyboard 🎙️ dictation key!).'
        : 'Voice capture is unavailable in this browser — type your question or tap your keyboard 🎙️ dictation key.';
      showVoiceStatus(statusEl, msg);
      inputEl.focus();
      return;
    }

    let finalText = '';
    let hadError = false;
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    state.voiceRecognition = rec;
    state.voiceActiveBtn = buttonEl;
    state.voiceActiveStatusEl = statusEl || null;
    buttonEl.textContent = '🎙️ Listening…';
    buttonEl.classList.remove('border-[var(--primary)]', 'text-[var(--primary)]');
    buttonEl.classList.add('border-[var(--error)]', 'text-[var(--error)]');
    showVoiceStatus(statusEl, 'Listening — speak your question clearly, then pause to send…');

    rec.onresult = (ev) => {
      let interim = '';
      let finals = '';
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) finals += txt;
        else interim += txt;
      }
      finalText = (finals || interim).trim();
      if (finalText) inputEl.value = finalText;
    };

    rec.onerror = (ev) => {
      hadError = true;
      const code = ev?.error || 'unknown';
      stopVoiceDictation(true);
      if (code !== 'aborted') {
        const errMsg = code === 'service-not-allowed'
          ? 'This browser blocks web speech recognition — tap the 🎙️ mic button on your keyboard to dictate directly into this box!'
          : code === 'not-allowed'
          ? 'Microphone permission denied — allow mic access or tap the 🎙️ mic button on your keyboard.'
          : `Could not hear voice (${code}) — try again or use your keyboard 🎙️ dictation key.`;
        showVoiceStatus(statusEl, errMsg);
        if (code === 'service-not-allowed' || code === 'not-allowed') inputEl.focus();
      }
    };

    rec.onend = () => {
      const wasThis = state.voiceRecognition === rec;
      const captured = !hadError ? finalText.trim() : '';
      if (wasThis) stopVoiceDictation(hadError);
      if (captured && typeof onFinalTranscript === 'function') {
        onFinalTranscript(captured);
      }
    };

    try {
      rec.start();
    } catch (err) {
      hadError = true;
      stopVoiceDictation(true);
      showVoiceStatus(statusEl, `Could not start microphone (${err.message || 'error'}) — type your question instead.`);
    }
  }

  function stopAiDemoPlayback() {
    (state.aiDemoTimers || []).forEach(tid => clearTimeout(tid));
    state.aiDemoTimers = [];
    if (state.aiDemoActiveBtn) {
      state.aiDemoActiveBtn.textContent = state.aiDemoActiveDefaultLabel || '▶ Play Section';
      state.aiDemoActiveBtn = null;
      state.aiDemoActiveDefaultLabel = '';
    }
    sound.allNotesOff();
    setHints([], []);
  }

  function playAiDemoSection(demo, speed = 1.0, triggerBtn = null) {
    if (!demo || !Array.isArray(demo.events) || !demo.events.length) return;
    const isSameBtn = triggerBtn && state.aiDemoActiveBtn === triggerBtn;
    stopAiDemoPlayback();
    if (isSameBtn) return;

    stopPiecePlayback();
    stopArrangedSong();
    stopMidiPlayback();
    stopJamLoop();

    const safeSpeed = Math.max(0.5, Math.min(1.25, Number(speed) || 1.0));
    const beatMs = (60000 / (demo.bpm || 86)) / safeSpeed;
    if (triggerBtn) {
      state.aiDemoActiveDefaultLabel = triggerBtn.dataset.defaultLabel || triggerBtn.textContent || '▶ Play Section';
      state.aiDemoActiveBtn = triggerBtn;
      triggerBtn.textContent = '■ Stop';
    }

    demo.events.forEach(ev => {
      const delayMs = Math.max(0, Math.round((ev.beat || 0) * beatMs));
      const durSec = Math.max(0.18, ((ev.dur || 1) * beatMs * 0.92) / 1000);
      const tid = setTimeout(() => {
        const midis = ev.midis || [];
        if (ev.hand === 'lh') {
          sound.playChord(midis, 0.015, durSec, 0.64);
          setHints(midis, state.hintMove || []);
        } else if (midis.length > 1) {
          sound.playChord(midis, 0.012, durSec, 0.88);
          setHints(state.hintCommon || [], midis);
        } else if (midis.length === 1) {
          sound.playNote(midis[0], 0.9, 0, durSec);
          setHints(state.hintCommon || [], midis);
        }
        midis.forEach(m => waterfall.pulseNote(m, Math.max(220, Math.round(durSec * 1000)), ev.hand === 'lh' ? 0.65 : 0.9));
      }, delayMs);
      state.aiDemoTimers.push(tid);
    });

    const totalMs = Math.round((demo.totalBeats || 4) * beatMs) + 380;
    const endTid = setTimeout(() => stopAiDemoPlayback(), totalMs);
    state.aiDemoTimers.push(endTid);
  }

  function renderAiRichReply(container, rawText) {
    if (!container) return;
    const segments = parseAiPlayableDemos(rawText);
    container.innerHTML = '';
    if (!segments.length) return;

    segments.forEach(seg => {
      if (seg.type === 'text') {
        const p = document.createElement('div');
        p.className = 'leading-relaxed whitespace-pre-line';
        appendInteractiveMusicText(p, seg.text);
        container.appendChild(p);
        return;
      }

      if (seg.type === 'demo') {
        const card = document.createElement('div');
        card.className = 'ai-demo-card my-2 p-2.5 rounded-xl bg-[var(--card)] border border-[var(--primary)] space-y-2';

        const header = document.createElement('div');
        header.className = 'flex flex-wrap items-center justify-between gap-1.5';
        const titleEl = document.createElement('div');
        titleEl.className = 'font-bold text-[var(--foreground)] text-xs';
        titleEl.textContent = `🎵 ${seg.title}`;
        const bpmEl = document.createElement('span');
        bpmEl.className = 'px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--card-border)] font-mono text-[10px] text-[var(--muted-foreground)]';
        bpmEl.textContent = `${seg.bpm} BPM`;
        header.appendChild(titleEl);
        header.appendChild(bpmEl);
        card.appendChild(header);

        if (seg.notesLabel || seg.chordsLabel) {
          const meta = document.createElement('div');
          meta.className = 'text-[11px] font-mono text-[var(--muted-foreground)] space-y-0.5 break-words';
          if (seg.notesLabel) {
            const nRow = document.createElement('div');
            nRow.textContent = `Melody: ${seg.notesLabel}`;
            meta.appendChild(nRow);
          }
          if (seg.chordsLabel) {
            const cRow = document.createElement('div');
            cRow.textContent = `Chords: ${seg.chordsLabel}`;
            meta.appendChild(cRow);
          }
          card.appendChild(meta);
        }

        const btnRow = document.createElement('div');
        btnRow.className = 'flex flex-wrap items-center gap-1.5';

        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.dataset.aiDemoPlay = '1';
        playBtn.dataset.defaultLabel = '▶ Play Section';
        playBtn.className = 'min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-bold text-xs cursor-pointer';
        playBtn.textContent = '▶ Play Section';
        playBtn.addEventListener('click', () => playAiDemoSection(seg, 1.0, playBtn));

        const slowBtn = document.createElement('button');
        slowBtn.type = 'button';
        slowBtn.dataset.aiDemoSlow = '1';
        slowBtn.dataset.defaultLabel = '🐢 Slow (75%)';
        slowBtn.className = 'min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--primary)] bg-[var(--background)] text-[var(--primary)] font-semibold text-xs cursor-pointer';
        slowBtn.textContent = '🐢 Slow (75%)';
        slowBtn.addEventListener('click', () => playAiDemoSection(seg, 0.75, slowBtn));

        btnRow.appendChild(playBtn);
        btnRow.appendChild(slowBtn);
        card.appendChild(btnRow);
        container.appendChild(card);
      }
    });
  }

  // ==========================================================================
  // ASK AI REAL ACOUSTIC PIANO RECORDER (Direct Audio -> Gemini Helium!)
  // ==========================================================================
  function showAskAiAcousticStatus(msg) {
    const el = $('askAiAcousticStatus');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function stopAskAiAcousticPlayback() {
    if (state.askAiAcousticAudioEl) {
      try {
        state.askAiAcousticAudioEl.pause();
        state.askAiAcousticAudioEl.currentTime = 0;
      } catch (_) {}
      state.askAiAcousticAudioEl = null;
    }
    if (state.askAiAcousticPlaying) {
      state.askAiAcousticPlaying = false;
      if (state.tab === 'ask') renderAskAiTab();
    }
  }

  function playAskAiAcousticTake() {
    if (state.askAiAcousticPlaying) {
      stopAskAiAcousticPlayback();
      return;
    }
    const at = state.askAiAcousticTake;
    if (!at || !at.blobUrl) return;
    stopMidiPlayback();
    stopAiDemoPlayback();
    stopPiecePlayback();
    stopArrangedSong();
    stopJamLoop();

    try {
      const audio = new Audio(at.blobUrl);
      state.askAiAcousticAudioEl = audio;
      state.askAiAcousticPlaying = true;
      renderAskAiTab();
      audio.onended = () => stopAskAiAcousticPlayback();
      audio.onerror = () => stopAskAiAcousticPlayback();
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => stopAskAiAcousticPlayback());
      }
    } catch (_) {
      stopAskAiAcousticPlayback();
    }
  }

  function clearAskAiAcousticTake() {
    stopAskAiAcousticPlayback();
    if (state.askAiAcousticRecording && state.askAiAcousticSession) {
      try { state.askAiAcousticSession.abort(); } catch (_) {}
      state.askAiAcousticSession = null;
      state.askAiAcousticRecording = false;
    }
    if (state.askAiAcousticTake?.blobUrl) {
      try { URL.revokeObjectURL(state.askAiAcousticTake.blobUrl); } catch (_) {}
    }
    state.askAiAcousticTake = null;
    state.askAiActiveTakeSource = 'midi';
    showAskAiAcousticStatus('');
    if (state.tab === 'ask') renderAskAiTab();
  }

  async function stopAskAiAcousticRecording(save = true) {
    if (!state.askAiAcousticSession) {
      state.askAiAcousticRecording = false;
      if (state.tab === 'ask') renderAskAiTab();
      return null;
    }
    const sess = state.askAiAcousticSession;
    state.askAiAcousticSession = null;
    if (save) {
      return await sess.stopAndSave();
    }
    sess.abort();
    state.askAiAcousticRecording = false;
    if (state.tab === 'ask') renderAskAiTab();
    return null;
  }

  async function toggleAskAiAcousticRecording() {
    if (state.askAiAcousticRecording && state.askAiAcousticSession) {
      await stopAskAiAcousticRecording(true);
      return;
    }

    stopAskAiAcousticPlayback();
    stopVoiceDictation();
    stopAiDemoPlayback();
    stopMidiPlayback();
    stopPiecePlayback();
    stopArrangedSong();
    if (recorder.recording) toggleMidiRecording();
    if (state.acousticMicRunning) stopAcousticPianoMic(true);
    if (state.micRunning) toggleMicCapture();

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showAskAiAcousticStatus('Microphone access is unavailable in this browser — open KeySense Coach in Safari or Chrome to record your acoustic piano.');
      return;
    }

    let stream = null;
    try {
      // Disable voice-call DSP so phones/tablets capture rich, sustained acoustic piano resonance!
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
      } catch (_) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
    } catch (err) {
      const name = err?.name || '';
      const msg = (name === 'NotAllowedError' || name === 'PermissionDeniedError')
        ? 'Microphone permission blocked — allow Microphone in browser settings to record your acoustic piano.'
        : `Could not open microphone (${name || err?.message || 'blocked'}).`;
      showAskAiAcousticStatus(msg);
      return;
    }

    const startMs = Date.now();
    let stopped = false;
    let tickTimer = null;
    let maxTimer = null;
    const btn = $('askAiAcousticRecBtn');

    const updateRecLabel = () => {
      if (!btn || !state.askAiAcousticRecording) return;
      const sec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      const mins = Math.floor(sec / 60);
      const rem = String(sec % 60).padStart(2, '0');
      btn.textContent = `■ Stop Acoustic ${mins}:${rem}`;
    };

    const cleanupStream = () => {
      clearInterval(tickTimer);
      clearTimeout(maxTimer);
      try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    };

    const commitAcousticTake = ({ mimeType, data, durationSec, blob }) => {
      if (state.askAiAcousticTake?.blobUrl) {
        try { URL.revokeObjectURL(state.askAiAcousticTake.blobUrl); } catch (_) {}
      }
      let blobUrl = '';
      try {
        if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          blobUrl = URL.createObjectURL(blob);
        }
      } catch (_) {}
      state.askAiAcousticTake = { mimeType, data, durationSec, blobUrl };
      state.askAiActiveTakeSource = 'acoustic';
      state.askAiAcousticRecording = false;
      showAskAiAcousticStatus('');
      renderAskAiTab();
      return state.askAiAcousticTake;
    };

    state.askAiAcousticRecording = true;
    showAskAiAcousticStatus('🎙️ Recording your acoustic piano — play your melody or chords, then tap ■ Stop Acoustic.');
    renderAskAiTab();
    updateRecLabel();

    // Prefer native MediaRecorder (audio/mp4 on iOS Safari, audio/webm on Chrome/Android)
    let startedMediaRecorder = false;
    if (typeof window.MediaRecorder === 'function') {
      try {
        const preferred = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac'];
        const chosenMime = typeof window.MediaRecorder.isTypeSupported === 'function'
          ? (preferred.find(m => window.MediaRecorder.isTypeSupported(m)) || '')
          : '';
        const rec = chosenMime
          ? new window.MediaRecorder(stream, { mimeType: chosenMime })
          : new window.MediaRecorder(stream);
        const chunks = [];
        rec.ondataavailable = (ev) => {
          if (ev && ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        let shouldSave = false;
        let resolveSave = null;
        rec.onstop = async () => {
          cleanupStream();
          if (!shouldSave) {
            state.askAiAcousticRecording = false;
            renderAskAiTab();
            if (resolveSave) resolveSave(null);
            return;
          }
          const durationSec = Math.max(0.4, (Date.now() - startMs) / 1000);
          const rawMime = (rec.mimeType || chosenMime || chunks[0]?.type || 'audio/mp4').split(';')[0].trim() || 'audio/mp4';
          const blob = new Blob(chunks, { type: rawMime });
          if (!blob.size) {
            state.askAiAcousticRecording = false;
            showAskAiAcousticStatus('No acoustic audio captured — tap 🎙️ Record Acoustic and try again.');
            renderAskAiTab();
            if (resolveSave) resolveSave(null);
            return;
          }
          try {
            const data = await blobToBase64(blob);
            const savedTake = commitAcousticTake({ mimeType: rawMime, data, durationSec, blob });
            if (resolveSave) resolveSave(savedTake);
          } catch (readErr) {
            state.askAiAcousticRecording = false;
            showAskAiAcousticStatus(`Could not encode piano audio (${readErr?.message || 'error'}).`);
            renderAskAiTab();
            if (resolveSave) resolveSave(null);
          }
        };

        rec.start();
        startedMediaRecorder = true;

        const stopAndSave = () => new Promise((resolve) => {
          if (stopped) {
            resolve(state.askAiAcousticTake || null);
            return;
          }
          stopped = true;
          shouldSave = true;
          resolveSave = resolve;
          if (btn) btn.textContent = 'Saving…';
          try {
            rec.stop();
          } catch (_) {
            cleanupStream();
            state.askAiAcousticRecording = false;
            renderAskAiTab();
            resolve(null);
          }
        });
        const abort = () => {
          if (stopped) return;
          stopped = true;
          shouldSave = false;
          try { if (rec.state !== 'inactive') rec.stop(); } catch (_) {}
          cleanupStream();
          state.askAiAcousticRecording = false;
          showAskAiAcousticStatus('');
        };

        state.askAiAcousticSession = { stopAndSave, abort };
        tickTimer = setInterval(updateRecLabel, 500);
        maxTimer = setTimeout(() => {
          if (state.askAiAcousticSession?.stopAndSave === stopAndSave) {
            stopAskAiAcousticRecording(true);
          }
        }, 90000);
        return;
      } catch (_) {
        startedMediaRecorder = false;
      }
    }

    // Fallback for browsers without MediaRecorder: 16kHz Mono PCM WAV capture!
    if (!startedMediaRecorder) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        const ctx = new AC();
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        const pcmChunks = [];
        proc.onaudioprocess = (ev) => {
          if (stopped) return;
          const ch = ev.inputBuffer.getChannelData(0);
          pcmChunks.push(new Float32Array(ch));
        };
        src.connect(proc);
        proc.connect(ctx.destination);

        const cleanupPcm = () => {
          try { proc.disconnect(); } catch (_) {}
          try { src.disconnect(); } catch (_) {}
          try { ctx.close(); } catch (_) {}
          cleanupStream();
        };

        const stopAndSave = async () => {
          if (stopped) return state.askAiAcousticTake || null;
          stopped = true;
          const sampleRate = ctx.sampleRate || 44100;
          cleanupPcm();
          const durationSec = Math.max(0.4, (Date.now() - startMs) / 1000);
          const down = downsampleFloatChunks(pcmChunks, sampleRate, 16000);
          if (down.length < 400) {
            state.askAiAcousticRecording = false;
            showAskAiAcousticStatus('No acoustic audio captured — tap 🎙️ Record Acoustic and try again.');
            renderAskAiTab();
            return null;
          }
          const wavBuf = encodePcmToWavBuffer(down, 16000);
          const data = arrayBufferToBase64(wavBuf);
          const blob = new Blob([wavBuf], { type: 'audio/wav' });
          return commitAcousticTake({ mimeType: 'audio/wav', data, durationSec, blob });
        };

        const abort = () => {
          if (stopped) return;
          stopped = true;
          cleanupPcm();
          state.askAiAcousticRecording = false;
          showAskAiAcousticStatus('');
        };

        state.askAiAcousticSession = { stopAndSave, abort };
        tickTimer = setInterval(updateRecLabel, 500);
        maxTimer = setTimeout(() => {
          if (state.askAiAcousticSession?.stopAndSave === stopAndSave) {
            stopAskAiAcousticRecording(true);
          }
        }, 90000);
      } catch (err) {
        cleanupStream();
        state.askAiAcousticRecording = false;
        showAskAiAcousticStatus(`Could not start acoustic recorder (${err?.message || 'error'}).`);
        renderAskAiTab();
      }
    }
  }

  function renderAskAiTab() {
    const badge = $('askAiTakeBadge');
    const recBtn = $('askAiRecBtn');
    const acousticBtn = $('askAiAcousticRecBtn');
    const playBtn = $('askAiPlayBtn');
    const clearTakeBtn = $('askAiClearTakeBtn');
    const previewBox = $('askAiTakeNotesPreview');
    const melodyLine = $('askAiTakeMelodyLine');
    const metaLine = $('askAiTakeMetaLine');
    const thread = $('askAiThread');
    const clearChatBtn = $('askAiClearChatBtn');

    const take = recorder.lastTake;
    const rev = state.coachReview;
    const acousticTake = state.askAiAcousticTake;
    const hasMidiTake = !!(take && take.noteCount > 0 && !recorder.recording);
    const hasAcousticTake = !!(acousticTake && acousticTake.data && !state.askAiAcousticRecording);
    const usingAcoustic = hasAcousticTake && (state.askAiActiveTakeSource === 'acoustic' || !hasMidiTake);

    if (recBtn) {
      if (recorder.recording) {
        const sec = Math.max(0, Math.floor((performance.now() - recorder.startMs) / 1000));
        const mins = Math.floor(sec / 60);
        const rem = String(sec % 60).padStart(2, '0');
        const count = recorder.events.filter(e => e.type === 'noteOn').length;
        recBtn.textContent = `■ Stop MIDI ${mins}:${rem}${count ? ` (${count})` : ''}`;
        recBtn.classList.remove('bg-[var(--primary)]', 'text-[var(--primary-foreground)]');
        recBtn.classList.add('bg-[var(--error)]', 'text-white');
      } else {
        recBtn.textContent = hasMidiTake ? '● New MIDI Take' : '● Record MIDI';
        recBtn.classList.remove('bg-[var(--error)]', 'text-white');
        recBtn.classList.add('bg-[var(--primary)]', 'text-[var(--primary-foreground)]');
      }
    }

    if (acousticBtn) {
      if (state.askAiAcousticRecording) {
        acousticBtn.classList.remove('border-[var(--primary)]', 'bg-[var(--background)]', 'text-[var(--primary)]');
        acousticBtn.classList.add('border-[var(--error)]', 'bg-[var(--error)]', 'text-white');
      } else {
        acousticBtn.textContent = hasAcousticTake ? '🎙️ New Acoustic' : '🎙️ Record Acoustic';
        acousticBtn.classList.remove('border-[var(--error)]', 'bg-[var(--error)]', 'text-white');
        acousticBtn.classList.add('border-[var(--primary)]', 'bg-[var(--background)]', 'text-[var(--primary)]');
      }
    }

    const hasAnyTake = usingAcoustic || hasMidiTake;
    if (playBtn) {
      playBtn.classList.toggle('hidden', !hasAnyTake);
      if (usingAcoustic) {
        const secStr = (acousticTake.durationSec || 1).toFixed(1);
        playBtn.textContent = state.askAiAcousticPlaying ? '■ Stop' : `▶ Play Acoustic (${secStr}s)`;
      } else if (hasMidiTake) {
        playBtn.textContent = state.recPlaying ? '■ Stop' : `▶ Play Take (${take.noteCount})`;
      }
    }
    if (clearTakeBtn) clearTakeBtn.classList.toggle('hidden', !hasAnyTake);

    if (usingAcoustic) {
      const secStr = (acousticTake.durationSec || 1).toFixed(1);
      if (badge) {
        badge.textContent = `🎙️ Acoustic piano · ${secStr}s`;
        badge.classList.add('border-[var(--primary)]', 'text-[var(--primary)]');
        badge.classList.remove('border-[var(--card-border)]', 'text-[var(--muted-foreground)]');
      }
      if (previewBox && melodyLine && metaLine) {
        previewBox.classList.remove('hidden');
        melodyLine.textContent = `🎙️ Real acoustic piano recording (${secStr}s · ${acousticTake.mimeType})`;
        metaLine.textContent = 'Ready for Gemini Helium — tap a quick question below, type, or tap 🎤 Speak!';
      }
    } else if (hasMidiTake) {
      const summary = summarizeTakeForAiPrompt(take, rev);
      const durSec = ((take.durationMs || 0) / 1000).toFixed(1);
      if (badge) {
        badge.textContent = `${take.noteCount} notes · ${summary.playingStyle} · ${durSec}s`;
        badge.classList.add('border-[var(--primary)]', 'text-[var(--primary)]');
        badge.classList.remove('border-[var(--card-border)]', 'text-[var(--muted-foreground)]');
      }
      if (previewBox && melodyLine && metaLine) {
        previewBox.classList.remove('hidden');
        melodyLine.textContent = summary.melodyNotesText
          ? `Notes: ${summary.melodyNotesText}`
          : `Captured ${take.noteCount} notes`;
        const parts = [];
        if (summary.melodyIntervalsText) parts.push(`Contour: ${summary.melodyIntervalsText}`);
        if (rev?.chordTimelineText) parts.push(`Chords: ${rev.chordTimelineText}`);
        else if (rev?.telemetry?.keyEstimate?.label) parts.push(`Est. Key: ${rev.telemetry.keyEstimate.label}`);
        metaLine.textContent = parts.join('  ·  ') || `Range: ${summary.pitchRange}`;
      }
    } else {
      if (badge) {
        badge.textContent = state.askAiAcousticRecording
          ? 'Recording acoustic piano…'
          : (recorder.recording ? 'Recording MIDI piano…' : 'No take recorded yet');
        badge.classList.remove('border-[var(--primary)]', 'text-[var(--primary)]');
        badge.classList.add('border-[var(--card-border)]', 'text-[var(--muted-foreground)]');
      }
      if (previewBox) previewBox.classList.add('hidden');
    }

    if (clearChatBtn) clearChatBtn.classList.toggle('hidden', state.askAiMessages.length === 0);

    if (thread) {
      const emptyEl = $('askAiEmptyState');
      if (!state.askAiMessages.length) {
        thread.innerHTML = '';
        if (emptyEl) {
          emptyEl.classList.remove('hidden');
          thread.appendChild(emptyEl);
        } else {
          const box = document.createElement('div');
          box.id = 'askAiEmptyState';
          box.className = 'p-3.5 rounded-xl bg-[var(--background)] border border-dashed border-[var(--card-border)] text-[var(--muted-foreground)] leading-relaxed space-y-1.5';
          box.innerHTML = '<div class="font-semibold text-[var(--foreground)]">Play on a MIDI keyboard or tap 🎙️ Record Acoustic on a real piano, then ask:</div><div>• “What song is this melody from and what key is it in?”</div><div>• “Play the corrected melody section and explain what I missed.”</div><div>• “What left-hand chords go along with what I just played?”</div><div class="text-[11px] pt-0.5">Gemini Helium listens directly to acoustic piano audio or MIDI takes and replies with playable section cards &amp; tap-to-hear pills.</div>';
          thread.appendChild(box);
        }
      } else {
        thread.innerHTML = '';
        state.askAiMessages.forEach(msg => {
          const wrap = document.createElement('div');
          wrap.className = msg.role === 'user'
            ? 'ml-6 p-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] font-medium leading-relaxed'
            : 'mr-2 p-3 rounded-xl bg-[var(--background)] border border-[var(--card-border)] text-[var(--foreground)] leading-relaxed space-y-1.5';
          if (msg.role === 'user') {
            wrap.textContent = msg.text;
          } else if (msg.pending) {
            wrap.textContent = msg.text;
            wrap.classList.add('text-[var(--muted-foreground)]', 'italic');
          } else {
            renderAiRichReply(wrap, msg.text);
          }
          thread.appendChild(wrap);
        });
        thread.scrollTop = thread.scrollHeight;
      }
    }
  }

  async function sendAskAiTabQuestion(questionOverride = '', voiceAttachment = null) {
    if (state.askAiLoading) return;
    const input = $('askAiInput');
    const q = String(questionOverride || input?.value || '').trim();
    const hasVoiceAudio = !!(voiceAttachment && voiceAttachment.data && voiceAttachment.mimeType);
    if (!q && !hasVoiceAudio) return;
    if (input) input.value = '';
    stopVoiceDictation();
    stopAiDemoPlayback();
    stopAskAiAcousticPlayback();

    if (state.askAiAcousticRecording) {
      await stopAskAiAcousticRecording(true);
    }
    if (recorder.recording) toggleMidiRecording();

    const acousticTake = state.askAiAcousticTake;
    const take = recorder.lastTake;
    const hasMidiTake = !!(take && take.noteCount > 0);
    const useAcoustic = !!(acousticTake && acousticTake.data && (state.askAiActiveTakeSource === 'acoustic' || !hasMidiTake));

    let rev = state.coachReview;
    if (!useAcoustic && take && take.noteCount >= 2 && (!rev || !rev.ready)) {
      const pid = take._profileId || getEffectiveProfileId();
      rev = analyzeMidiTake(take, { kidMode: pid === 'kid', expectedSong: getActiveCoachingSong() });
      rev._profileId = pid;
      state.coachReview = rev;
    }

    const userBubbleText = q || `🎙️ Voice question (${(voiceAttachment.durationSec || 1).toFixed(1)}s)`;
    state.askAiMessages.push({ role: 'user', text: userBubbleText });
    const pendingMsg = {
      role: 'ai',
      text: useAcoustic
        ? (hasVoiceAudio
          ? 'Listening to your acoustic piano audio & voice question with Gemini Helium…'
          : 'Listening directly to your acoustic piano recording with Gemini Helium…')
        : (hasVoiceAudio
          ? 'Listening to your voice question & MIDI take with Gemini Helium…'
          : 'Listening to your recording and asking Gemini Helium…'),
      pending: true,
    };
    state.askAiMessages.push(pendingMsg);
    state.askAiLoading = true;
    renderAskAiTab();

    const finishReply = (text) => {
      pendingMsg.text = text;
      pendingMsg.pending = false;
      state.askAiLoading = false;
      renderAskAiTab();
    };

    if (!state.aiKey) {
      const takeInfo = useAcoustic
        ? `Captured ${(acousticTake.durationSec || 1).toFixed(1)}s of acoustic piano audio. `
        : (hasMidiTake
          ? (() => {
              const summary = summarizeTakeForAiPrompt(take, rev);
              return summary?.melodyNotesText
                ? `Captured notes: ${summary.melodyNotesText}${summary.melodyIntervalsText ? ` (intervals: ${summary.melodyIntervalsText})` : ''}. `
                : `Captured ${take.noteCount} MIDI notes. `;
            })()
          : 'No recording captured yet — tap 🎙️ Record Acoustic on a real piano or ● Record MIDI. ');
      finishReply(`${takeInfo}Add your Gemini Helium API key in Tools ▾ → AI Key (tap Hide Keys ▾ to clear the piano while pasting!) so Gemini Helium can listen and answer.`);
      return;
    }

    if (useAcoustic && state.aiProvider === 'openai') {
      finishReply('Direct acoustic piano audio listening uses Google Gemini Helium — switch AI provider to Gemini Helium in Tools ▾ → AI Key.');
      return;
    }

    const priorTurns = state.askAiMessages
      .slice(0, -2)
      .slice(-6)
      .map(m => `${m.role === 'user' ? 'Student' : 'Gemini'}: ${m.text}`)
      .join('\n');

    const basePrompt = useAcoustic
      ? buildAcousticTakeAiPrompt({
          durationSec: acousticTake.durationSec,
          question: q,
          hasVoiceAudio,
          coachingSong: getActiveCoachingSong(),
          kidMode: getEffectiveProfileId() === 'kid',
        })
      : buildTakeAiQuestionPrompt({
          take,
          rev,
          question: q,
          hasVoiceAudio,
          coachingSong: getActiveCoachingSong(),
          kidMode: getEffectiveProfileId() === 'kid',
        });

    const fullPrompt = priorTurns
      ? `${basePrompt}\n\nRecent Conversation About This Take:\n${priorTurns}`
      : basePrompt;

    const attachments = [];
    if (useAcoustic) {
      attachments.push({ mimeType: acousticTake.mimeType, data: acousticTake.data });
    }
    if (hasVoiceAudio) {
      attachments.push({ mimeType: voiceAttachment.mimeType, data: voiceAttachment.data });
    }

    try {
      const reply = await callOptionalAiTutor({
        provider: state.aiProvider,
        apiKey: state.aiKey,
        thinkingLevel: 'LOW',
        prompt: fullPrompt,
        attachments,
      });
      finishReply(reply || 'Gemini Helium returned an empty response — try asking again!');
    } catch (err) {
      finishReply(`Could not reach Gemini Helium (${err.message || 'network error'}). Check your API key in Tools ▾ → AI Key and try again.`);
    }
  }

  async function askAiAboutTake(customQuestion = '', voiceAttachment = null) {
    const out = $('coachAiOutput');
    const rev = state.coachReview;
    if (!out || !rev || !rev.ready) return;
    const cleanQ = typeof customQuestion === 'string' ? customQuestion.trim() : '';
    const hasAudio = !!(voiceAttachment && voiceAttachment.data && voiceAttachment.mimeType);
    if (!state.aiKey) {
      out.textContent = 'Tip: Local Coach already works 100% offline above! To ask Gemini custom questions or get AI coaching on your takes, add your Gemini Helium (or OpenAI) key in Tools ▾ → AI Key (tap Hide Keys ▾ to clear the piano while pasting!).';
      out.classList.remove('hidden');
      return;
    }
    out.textContent = hasAudio
      ? `Listening to your voice question (${(voiceAttachment.durationSec || 1).toFixed(1)}s) & take…`
      : (cleanQ ? `Asking Gemini: “${cleanQ}”…` : 'Listening to your take and thinking like a piano teacher…');
    out.classList.remove('hidden');

    const takePid = rev._profileId || recorder.lastTake?._profileId || getEffectiveProfileId();
    const fullPrompt = buildTakeAiQuestionPrompt({
      take: recorder.lastTake,
      rev,
      question: cleanQ,
      hasVoiceAudio: hasAudio,
      coachingSong: getActiveCoachingSong(),
      kidMode: takePid === 'kid',
    });
    try {
      const reply = await callOptionalAiTutor({
        provider: state.aiProvider,
        apiKey: state.aiKey,
        thinkingLevel: 'LOW',
        prompt: fullPrompt,
        attachments: hasAudio ? [{ mimeType: voiceAttachment.mimeType, data: voiceAttachment.data }] : [],
      });
      renderAiRichReply(out, reply || 'Coach had nothing extra to add right now — keep playing!');
    } catch (err) {
      out.textContent = `Could not reach AI Coach (${err.message || 'network error'}). Local Coach analysis above is always ready offline.`;
    }
  }

  function updateRecUI() {
    const recBtn = $('recBtn');
    const actions = $('recActions');
    const playBtn = $('recPlayBtn');
    if (recorder.recording) {
      const sec = Math.max(0, Math.floor((performance.now() - recorder.startMs) / 1000));
      const mins = Math.floor(sec / 60);
      const rem = String(sec % 60).padStart(2, '0');
      const count = recorder.events.filter(e => e.type === 'noteOn').length;
      recBtn.textContent = `■ Stop ${mins}:${rem}${count ? ` (${count})` : ''}`;
      recBtn.classList.add('border-[var(--error)]', 'text-[var(--error)]');
      recBtn.classList.remove('border-[var(--card-border)]', 'text-[var(--foreground)]');
      actions.classList.add('hidden');
      if (state.tab === 'ask') renderAskAiTab();
      return;
    }

    recBtn.textContent = '● Rec';
    recBtn.classList.remove('border-[var(--error)]', 'text-[var(--error)]');
    recBtn.classList.add('border-[var(--card-border)]', 'text-[var(--foreground)]');

    const take = recorder.lastTake;
    const playMelBtn = $('recPlayWithMelodyBtn');
    if (take && take.noteCount > 0) {
      actions.classList.remove('hidden');
      playBtn.textContent = state.recPlaying ? '■ Stop' : `▶ Play (${take.noteCount})`;
      if (playMelBtn) {
        const hasRecMel = !!(state.recMelody?.notes?.length);
        playMelBtn.classList.toggle('hidden', !hasRecMel);
        playMelBtn.textContent = state.recPlaying ? '■ Stop' : '▶ Take + Melody';
      }
    } else {
      actions.classList.add('hidden');
      if (playMelBtn) playMelBtn.classList.add('hidden');
    }
    if (state.tab === 'ask') renderAskAiTab();
  }

  function toggleMidiRecording() {
    if (state.placementRecording) {
      finishPlacementCheck();
      return;
    }
    stopVoiceDictation();
    stopAskAiAcousticPlayback();
    if (state.askAiAcousticRecording) stopAskAiAcousticRecording(false);
    stopAiDemoPlayback();
    stopPiecePlayback();
    stopMidiPlayback();
    stopArrangedSong();
    if (recorder.recording) {
      clearInterval(state.recTickTimer);
      state.recTickTimer = null;
      const take = recorder.stop();
      if (take && take.noteCount > 0) state.askAiActiveTakeSource = 'midi';
      updateRecUI();
      if (take && take.noteCount >= 2) {
        const pid = getEffectiveProfileId();
        take._profileId = pid;
        const prev = state.latestReviewByProfile[pid] || null;
        const coachingSong = getActiveCoachingSong();
        const review = analyzeMidiTake(take, {
          kidMode: pid === 'kid',
          prevAnalysis: prev,
          expectedSong: coachingSong,
          targetBpm: coachingSong?.bpm || null,
        });
        review._profileId = pid;
        state.prevCoachReviewByProfile[pid] = prev;
        state.latestReviewByProfile[pid] = review;
        state.coachReview = review;
        state.coachOpen = state.tab !== 'ask';
        state.coachDetailsOpen = false;
        state.activeGutFeel = null;
        state.gutFeedback = '';
        $('coachAiOutput')?.classList.add('hidden');
        recordTakeOnceIntoActiveProfile(take, review);
        renderCoachReview();
      } else {
        state.coachReview = null;
        state.coachOpen = false;
        state.activeGutFeel = null;
        state.gutFeedback = '';
        renderCoachReview();
      }
      if (state.tab === 'ask') renderAskAiTab();
      return;
    }
    state.askAiActiveTakeSource = 'midi';
    state.coachReview = null;
    state.coachOpen = false;
    state.activeGutFeel = null;
    state.gutFeedback = '';
    renderCoachReview();
    recorder.start();
    updateRecUI();
    state.recTickTimer = setInterval(updateRecUI, 400);
  }

  function playRecordedRange(rangeStartMs = 0, rangeEndMs = null, speed = 1.0, forceWaterfall = false, withMelody = false) {
    const take = recorder.lastTake;
    if (!take || !take.events.length) return;
    if (recorder.recording) toggleMidiRecording();
    stopPiecePlayback();
    stopArrangedSong();
    stopMidiPlayback();

    if (forceWaterfall && !state.waterfallOpen) {
      state.waterfallOpen = true;
      updateWaterfallUI();
    }

    const start = Math.max(0, Math.round(rangeStartMs || 0));
    const end = rangeEndMs !== null ? Math.max(start + 250, Math.round(rangeEndMs)) : (take.durationMs + 100);
    const spd = Math.max(0.5, Math.min(1.5, speed || 1.0));

    // Slice events within [start, end] and re-zero timestamps scaled by speed
    const sliced = [];
    const opened = new Set();
    take.events.forEach(ev => {
      if (ev.t < start || ev.t > end) return;
      const tScaled = Math.round((ev.t - start) / spd);
      if (ev.type === 'noteOn') opened.add(ev.midi);
      else if (ev.type === 'noteOff') {
        if (!opened.has(ev.midi)) return;
        opened.delete(ev.midi);
      }
      sliced.push({ ...ev, t: tScaled });
    });
    const sliceDurMs = Math.max(300, Math.round((end - start) / spd));
    // Close any hanging notes cleanly at end of slice
    opened.forEach(m => sliced.push({ t: sliceDurMs, type: 'noteOff', midi: m, vel: 0 }));

    state.recPlaying = true;
    state.activeNotes.clear();
    state.sustainedNotes.clear();
    sound.stopScheduledVoices(0.02);
    sound.allNotesOff();
    updateRecUI();

    const melNotes = (withMelody && state.recMelody?.notes?.length)
      ? state.recMelody.notes
          .filter(n => n.tMs >= start - 40 && n.tMs <= end + 40)
          .map(n => ({
            ...n,
            tScaled: Math.max(0, Math.round((n.tMs - start) / spd)),
            durScaled: Math.max(160, Math.round((n.durMs || 450) / spd)),
          }))
      : [];

    const leadIn = (state.waterfallOpen && state.waterfallFull) ? 1400 : (state.waterfallOpen ? 900 : 0);
    // Small 45ms hardware-clock pre-roll guarantees the very first LH+RH chord fires on the exact same audio sample!
    const audioPreRollMs = 45;
    const totalLeadInMs = leadIn + audioPreRollMs;

    if (state.waterfallOpen) {
      const blocks = pairMidiEventsToNotes(sliced, sliceDurMs);
      melNotes.forEach(n => {
        blocks.push({ midi: n.midi, startMs: n.tScaled, durMs: n.durScaled, vel: n.vel || 90, hand: 'rh' });
      });
      const markers = (state.coachReview?.waterfallMarkers || [])
        .filter(mk => mk.tMs >= start - 100 && mk.tMs <= end + 100)
        .map(mk => ({
          ...mk,
          tMs: Math.max(0, Math.round((mk.tMs - start) / spd)),
          endMs: Math.max(200, Math.round((mk.endMs - start) / spd)),
        }));
      waterfall.scheduleFallingNotes(blocks, totalLeadInMs, performance.now(), markers);
    }

    const toYamaha = !!(sound.midiOut && sound.useMidiOut);
    const ctx = !toYamaha ? sound.ensureContext() : null;
    if (ctx && ctx.state === 'suspended') {
      try { ctx.resume(); } catch (_) {}
    }

    // Build exact sustain-aware audio schedule for sample-accurate Web Audio playback (0.0ms inter-hand jitter!)
    const audioQueue = [];
    if (!toYamaha) {
      resolveRecordedTakeNotes(sliced, sliceDurMs).forEach(n => {
        audioQueue.push({ startMs: n.startMs, durMs: n.durMs, midi: n.midi, velNorm: n.velNorm, isMelody: false });
      });
    }
    melNotes.forEach(n => {
      audioQueue.push({
        startMs: n.tScaled,
        durMs: n.durScaled,
        midi: n.midi,
        velNorm: Math.max(0.55, Math.min(0.95, (n.vel || 90) / 115)),
        isMelody: true,
      });
    });
    audioQueue.sort((a, b) => (a.startMs - b.startMs) || (a.midi - b.midi));

    const LOOKAHEAD_MS = 160;
    const perfOriginMs = performance.now() + totalLeadInMs;
    const audioOriginSec = ctx ? (ctx.currentTime + totalLeadInMs / 1000) : null;
    let nextAudioIdx = 0;
    let nextMidiOutIdx = 0;
    let nextUiIdx = 0;
    let nextMelUiIdx = 0;

    const pumpPlayback = () => {
      if (!state.recPlaying) return;
      const nowPerf = performance.now();
      const elapsedPerfMs = nowPerf - perfOriginMs;

      // 1) Sample-accurate Web Audio scheduling anchored to AudioContext.currentTime (immune to UI/DOM jitter!)
      if (ctx && audioOriginSec !== null) {
        const nowAudio = ctx.currentTime;
        const elapsedAudioMs = (nowAudio - audioOriginSec) * 1000;
        while (nextAudioIdx < audioQueue.length && audioQueue[nextAudioIdx].startMs <= elapsedAudioMs + LOOKAHEAD_MS) {
          const item = audioQueue[nextAudioIdx++];
          const delaySec = Math.max(0, audioOriginSec + item.startMs / 1000 - nowAudio);
          sound.playNote(item.midi, item.velNorm, delaySec, Math.max(0.06, item.durMs / 1000));
        }
      } else if (!toYamaha) {
        while (nextAudioIdx < audioQueue.length && audioQueue[nextAudioIdx].startMs <= elapsedPerfMs + 15) {
          const item = audioQueue[nextAudioIdx++];
          sound.playNote(item.midi, item.velNorm, 0, Math.max(0.06, item.durMs / 1000));
        }
      }

      // 2) Hardware-timestamped Web MIDI Out scheduling (toYamaha)
      if (toYamaha) {
        while (nextMidiOutIdx < sliced.length && sliced[nextMidiOutIdx].t <= elapsedPerfMs + LOOKAHEAD_MS) {
          const ev = sliced[nextMidiOutIdx++];
          const ts = Math.max(nowPerf, perfOriginMs + ev.t);
          if (ev.type === 'noteOn') {
            sound.sendMidiNoteOn(ev.midi, ev.vel || 96, ts);
          } else if (ev.type === 'noteOff') {
            sound.sendMidiNoteOff(ev.midi, null, ts);
          } else if (ev.type === 'cc' && ev.controller === 64) {
            sound.sendMidiSustainCC(ev.value, ts);
          }
        }
      }

      // 3) Lightweight, rAF-batched visual piano highlights & pedal indicator (NEVER blocks audio!)
      let uiDirty = false;
      while (nextUiIdx < sliced.length && sliced[nextUiIdx].t <= elapsedPerfMs + 12) {
        const ev = sliced[nextUiIdx++];
        if (ev.type === 'noteOn') {
          state.sustainedNotes.delete(ev.midi);
          state.activeNotes.add(ev.midi);
          uiDirty = true;
        } else if (ev.type === 'noteOff') {
          if (state.sustainPedal) {
            state.sustainedNotes.add(ev.midi);
          } else {
            state.activeNotes.delete(ev.midi);
            uiDirty = true;
          }
        } else if (ev.type === 'cc' && ev.controller === 64) {
          const prevDown = state.sustainPedal;
          state.sustainPedal = prevDown ? ev.value >= 26 : ev.value >= 38;
          waterfall.setSustain(ev.value / 127);
          updatePedalBadge(ev.value, state.sustainPedal);
          if (prevDown && !state.sustainPedal && state.sustainedNotes.size) {
            state.sustainedNotes.forEach(n => state.activeNotes.delete(n));
            state.sustainedNotes.clear();
            uiDirty = true;
          }
        }
      }
      while (nextMelUiIdx < melNotes.length && melNotes[nextMelUiIdx].tScaled <= elapsedPerfMs + 12) {
        const mn = melNotes[nextMelUiIdx++];
        waterfall.pulseNote(mn.midi, mn.durScaled, 0.92);
      }
      if (uiDirty) scheduleMidiUiUpdate(false);
    };

    pumpPlayback();
    state.recPlayInterval = setInterval(pumpPlayback, 25);

    const endTid = setTimeout(() => {
      stopMidiPlayback();
      if (state.tab === 'jam' && state.jamSubTab === 'studio') renderJamStudio();
    }, totalLeadInMs + sliceDurMs + 500);
    state.recPlayTimers.push(endTid);
  }

  function toggleMidiPlayback() {
    if (state.recPlaying) {
      stopMidiPlayback();
      return;
    }
    playRecordedRange(0, null, 1.0, false);
  }

  async function copyRecordedMidi() {
    const take = recorder.lastTake;
    if (!take || !take.noteCount) return;
    const text = formatMidiTakeForCopy(take, false);
    const btn = $('recCopyBtn');
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (_) {}
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (_) {}
    }
    btn.textContent = ok ? 'Copied ✓' : 'Copy Failed';
    setTimeout(() => { btn.textContent = 'Copy MIDI'; }, 1800);
  }

  function downloadRecordedMidi() {
    const take = recorder.lastTake;
    if (!take || !take.noteCount) return;
    const bytes = encodeStandardMidiFile(take.events, 120);
    const blob = new Blob([bytes], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `keysense-take-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.mid`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function clearRecordedMidi() {
    stopVoiceDictation();
    stopMidiPlayback();
    clearInterval(state.recTickTimer);
    state.recTickTimer = null;
    recorder.clear();
    state.recMelody = null;
    state.coachReview = null;
    state.coachOpen = false;
    renderCoachReview();
    updateRecUI();
    if (state.tab === 'jam' && state.jamSubTab === 'studio') renderJamStudio();
    if (state.tab === 'ask') renderAskAiTab();
  }

  function updateTopBadges() {
    const s = sound.getStatus();
    $('soundBtn').textContent = s === 'off' ? 'Sound: Off' : (s === 'on' ? 'Sound: On' : 'Sound: Ready');
    $('plainToggleBtn').textContent = state.plainOnly ? 'Mode: Plain English' : 'Mode: Plain + Theory';
    const doneCount = getProfileDoneDays(state.activeProfile).size;
    $('topStreakPill').textContent = `${doneCount}/${COURSE_UNITS.length} Units`;
    $('timbreSelect').value = sound.timbre;
    const profBtn = $('profileToggleBtn');
    if (profBtn) {
      profBtn.textContent = state.activeProfile === 'kid' ? 'Profile: Kid' : 'Profile: Adult';
      profBtn.classList.toggle('border-[var(--warning)]', state.activeProfile === 'kid');
      profBtn.classList.toggle('text-[var(--warning)]', state.activeProfile === 'kid');
      profBtn.classList.toggle('border-[var(--primary)]', state.activeProfile !== 'kid');
      profBtn.classList.toggle('text-[var(--primary)]', state.activeProfile !== 'kid');
    }
    if ($('handelHarpsichordBtn')) {
      const grandLbl = sound.grandStatus === 'loading'
        ? 'Sound: Grand (Loading…)'
        : (sound.grandStatus === 'ready' ? 'Sound: Yamaha C5 Grand' : 'Sound: Grand Piano');
      const labels = {
        grand: grandLbl,
        harpsichord: 'Sound: Harpsichord',
        rhodes: 'Sound: Warm Rhodes',
        piano: 'Sound: Soft Piano',
        pad: 'Sound: Lo-Fi Pad',
      };
      $('handelHarpsichordBtn').textContent = labels[sound.timbre] || 'Sound: Grand Piano';
    }
  }

  function toggleSettings(force) {
    state.settingsOpen = typeof force === 'boolean' ? force : !state.settingsOpen;
    $('settingsDrawer').classList.toggle('hidden', !state.settingsOpen);
    if (state.settingsOpen) {
      $('aiProviderSelect').value = state.aiProvider;
      $('aiKeyInput').value = state.aiKey;
    }
  }

  // Populate Song Library Dropdown (Handel Classics + Iconic Songs)
  const ALL_LIBRARY_SONGS = [...HANDEL_SONGS, ...SONG_LIBRARY];
  const libSel = $('librarySelect');
  ALL_LIBRARY_SONGS.forEach((s, idx) => {
    const opt = document.createElement('option');
    opt.value = idx;
    opt.textContent = `${s.title} — ${s.artist}`;
    libSel.appendChild(opt);
  });

  // Event Listeners
  $('toggleToolsBarBtn').addEventListener('click', () => {
    state.toolsBarOpen = !state.toolsBarOpen;
    $('toolsBar').classList.toggle('hidden', !state.toolsBarOpen);
    $('toggleToolsBarBtn').textContent = state.toolsBarOpen ? 'Tools ▴' : 'Tools ▾';
  });
  $('profileToggleBtn').addEventListener('click', () => {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback();
    stopMidiPlayback();
    state.activeProfile = state.activeProfile === 'adult' ? 'kid' : 'adult';
    if (state.repImportedPiece?.profileId && state.repImportedPiece.profileId !== state.activeProfile) {
      state.repImportedPiece = null;
      state.repActiveDrillId = null;
      state.repActivePieceId = null;
      state.studioMode = 'none';
      state.repSectionIdx = -1;
      state.repLiveStatus = '';
    }
    state.aiSessionPlanOpen = !!(state.aiSessionPlanByProfile[state.activeProfile]);
    persist();
    updateTopBadges();
    if (state.tab === 'coach') renderCoachTab();
  });
  $('showQwertyChk').addEventListener('change', (e) => {
    state.showQwerty = !!e.target.checked;
    buildPiano();
  });

  // MIDI Recorder, Collapsible Piano Keys, Ask AI Tab & Positive Coach Buttons
  $('pianoCollapseBtn').addEventListener('click', togglePianoKeysMinimized);
  $('askAiToggleKeysBtn').addEventListener('click', togglePianoKeysMinimized);
  $('askAiRecBtn').addEventListener('click', toggleMidiRecording);
  $('askAiAcousticRecBtn').addEventListener('click', toggleAskAiAcousticRecording);
  $('askAiPlayBtn').addEventListener('click', () => {
    const hasMidiTake = !!(recorder.lastTake && recorder.lastTake.noteCount > 0);
    const useAcoustic = !!(state.askAiAcousticTake?.data && (state.askAiActiveTakeSource === 'acoustic' || !hasMidiTake));
    if (useAcoustic) playAskAiAcousticTake();
    else toggleMidiPlayback();
  });
  $('askAiClearTakeBtn').addEventListener('click', () => {
    const hasMidiTake = !!(recorder.lastTake && recorder.lastTake.noteCount > 0);
    const useAcoustic = !!(state.askAiAcousticTake?.data && (state.askAiActiveTakeSource === 'acoustic' || !hasMidiTake));
    if (useAcoustic) clearAskAiAcousticTake();
    else clearRecordedMidi();
  });
  $('askAiClearChatBtn').addEventListener('click', () => {
    stopVoiceDictation();
    state.askAiMessages = [];
    renderAskAiTab();
  });
  $('askAiSendBtn').addEventListener('click', () => sendAskAiTabQuestion());
  $('askAiInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendAskAiTabQuestion();
    }
  });
  $('askAiMicBtn').addEventListener('click', () => {
    toggleVoiceDictation({
      buttonEl: $('askAiMicBtn'),
      inputEl: $('askAiInput'),
      statusEl: $('askAiMicStatus'),
      onFinalTranscript: (transcript) => sendAskAiTabQuestion(transcript),
      onAudioCaptured: (att) => sendAskAiTabQuestion('', att),
    });
  });
  document.querySelectorAll('.ask-ai-quick-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.q || '';
      if (q) sendAskAiTabQuestion(q);
    });
  });

  $('recBtn').addEventListener('click', toggleMidiRecording);
  $('recPlayBtn').addEventListener('click', toggleMidiPlayback);
  $('recMelodyBtn').addEventListener('click', () => generateRecordingMelody({ autoPlay: true }));
  $('recPlayWithMelodyBtn').addEventListener('click', () => {
    if (state.recPlaying) {
      stopMidiPlayback();
    } else {
      playRecordedRange(0, null, 1.0, false, true);
    }
  });
  $('recCoachBtn').addEventListener('click', () => {
    if (!state.coachReview && recorder.lastTake?.noteCount >= 2) {
      const pid = recorder.lastTake._profileId || getEffectiveProfileId();
      recorder.lastTake._profileId = pid;
      const prev = state.prevCoachReviewByProfile[pid] || null;
      const coachingSong = getActiveCoachingSong();
      state.coachReview = analyzeMidiTake(recorder.lastTake, {
        kidMode: pid === 'kid',
        prevAnalysis: prev,
        expectedSong: coachingSong,
        targetBpm: coachingSong?.bpm || null,
      });
      state.coachReview._profileId = pid;
      recordTakeOnceIntoActiveProfile(recorder.lastTake, state.coachReview);
    }
    state.coachOpen = !state.coachOpen;
    renderCoachReview();
  });
  $('recCopyBtn').addEventListener('click', copyRecordedMidi);
  $('recDownloadBtn').addEventListener('click', downloadRecordedMidi);
  $('recClearBtn').addEventListener('click', clearRecordedMidi);

  document.querySelectorAll('.gut-check-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const rev = state.coachReview;
      if (!rev || !rev.ready) return;
      const take = recorder.lastTake || null;
      const feel = btn.dataset.feel;
      const res = evaluateGutCheckMatch(feel, rev);
      state.activeGutFeel = feel;
      state.gutFeedback = res.message;
      const alreadyChecked = !!(take?._gutChecked || rev._gutChecked);
      if (!alreadyChecked) {
        if (take) take._gutChecked = true;
        rev._gutChecked = true;
        const pid = take?._profileId || rev._profileId || getEffectiveProfileId();
        const prof = getActiveSkillProfile(pid);
        prof.gutChecks = prof.gutChecks || { total: 0, matched: 0 };
        prof.gutChecks.total += 1;
        if (res.matched) prof.gutChecks.matched += 1;
        persist();
        if (state.tab === 'coach') renderSkillProfileDrawer();
      }
      renderCoachReview();
    });
  });

  $('coachCloseBtn').addEventListener('click', () => {
    stopVoiceDictation();
    state.coachOpen = false;
    renderCoachReview();
  });
  $('coachDetailsBtn').addEventListener('click', () => {
    state.coachDetailsOpen = !state.coachDetailsOpen;
    renderCoachReview();
  });
  $('coachWatchBtn').addEventListener('click', () => {
    playRecordedRange(0, null, 1.0, true);
  });
  $('coachAiBtn').addEventListener('click', () => askAiAboutTake(''));
  $('coachOpenAskTabBtn').addEventListener('click', () => {
    state.coachOpen = false;
    renderCoachReview();
    switchTab('ask');
  });
  $('coachAiAskBtn').addEventListener('click', () => {
    const inp = $('coachAiQuestionInput');
    const q = (inp?.value || '').trim();
    askAiAboutTake(q);
  });
  $('coachAiQuestionInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      askAiAboutTake((e.target.value || '').trim());
    }
  });
  $('coachAiMicBtn').addEventListener('click', () => {
    toggleVoiceDictation({
      buttonEl: $('coachAiMicBtn'),
      inputEl: $('coachAiQuestionInput'),
      statusEl: $('coachAiMicStatus'),
      onFinalTranscript: (transcript) => askAiAboutTake(transcript),
      onAudioCaptured: (att) => askAiAboutTake('', att),
    });
  });
  $('coachHearYoursBtn').addEventListener('click', () => {
    const f = state.coachReview?.primaryFocus;
    if (!f || !f.yoursNotes) return;
    stopPiecePlayback();
    sound.playSequence(f.yoursNotes, 820, (notes) => setHints([], notes));
  });
  $('coachHearSmoothBtn').addEventListener('click', () => {
    const f = state.coachReview?.primaryFocus;
    if (!f || !f.smoothNotes) return;
    stopPiecePlayback();
    sound.playSequence(f.smoothNotes, 820, (notes, idx) => {
      if (idx === 1 && f.smoothNotes[0]) {
        const common = notes.filter(n => f.smoothNotes[0].includes(n));
        const moved = notes.filter(n => !f.smoothNotes[0].includes(n));
        setHints(common, moved);
      } else {
        setHints([], notes);
      }
    });
  });
  $('coachSpotSlowBtn').addEventListener('click', () => {
    const f = state.coachReview?.primaryFocus;
    if (!f) return;
    playRecordedRange(f.loopStartMs || 0, f.loopEndMs || null, 0.75, true);
  });

  document.querySelectorAll('.main-tab-btn').forEach(b => b.addEventListener('click', () => {
    stopArrangedSong();
    switchTab(b.dataset.tab);
  }));
  document.querySelectorAll('.song-stage-btn').forEach(b => b.addEventListener('click', () => {
    state.songStage = b.dataset.stage;
    renderSongTab();
  }));
  document.querySelectorAll('.handel-sub-btn').forEach(b => b.addEventListener('click', () => {
    sound.cancelSequences();
    state.handelSub = b.dataset.hsub;
    setHints([], []);
    renderHandelTab();
  }));

  // Handel Studio Controls
  $('toggleHandelTricksBtn').addEventListener('click', () => {
    state.handelTricksOpen = !state.handelTricksOpen;
    renderHandelTricks();
  });
  $('toggleHandelWhyBtn').addEventListener('click', () => {
    state.handelWhyOpen = !state.handelWhyOpen;
    $('handelDetailsPanel').classList.toggle('hidden', !state.handelWhyOpen);
    $('toggleHandelWhyBtn').textContent = state.handelWhyOpen ? 'Hide Story ▴' : 'Story & Demos ▾';
  });
  $('handelHarpsichordBtn').addEventListener('click', () => {
    sound.timbre = sound.timbre === 'harpsichord' ? 'grand' : 'harpsichord';
    if (sound.timbre === 'grand') sound.loadGrandSamples();
    updateTopBadges();
    sound.playChord([60, 64, 67, 72], 0.03, 1.2);
  });
  $('handelFactBtn').addEventListener('click', () => {
    state.handelFactIdx = (state.handelFactIdx + 1) % HANDEL_FACTS.length;
    $('handelFactText').textContent = HANDEL_FACTS[state.handelFactIdx];
    $('handelFactText').classList.remove('hidden');
  });
  $('handelDemoBtnA').addEventListener('click', () => {
    const tr = HANDEL_SECRETS[state.handelTrickIdx];
    if (tr) sound.playSequence(tr.demoA.seq, 650, (notes) => setHints([], notes));
  });
  $('handelDemoBtnB').addEventListener('click', () => {
    const tr = HANDEL_SECRETS[state.handelTrickIdx];
    if (tr) sound.playSequence(tr.demoB.seq, 650, (notes) => setHints([], notes));
  });
  $('handelHearStepBtn').addEventListener('click', () => {
    const step = HANDEL_SECRETS[state.handelTrickIdx]?.steps[state.handelStepIdx];
    if (step) sound.playChord(step.suggestedNotes);
  });
  $('handelNextStepBtn').addEventListener('click', () => {
    const tr = HANDEL_SECRETS[state.handelTrickIdx];
    if (state.handelStepIdx < tr.steps.length - 1) {
      state.handelStepIdx++;
      state.handelBanner = '';
      state.activeNotes.clear();
      renderHandelTricks();
    } else {
      state.handelDoneTricks.add(tr.id);
      state.handelTrickIdx = (state.handelTrickIdx + 1) % HANDEL_SECRETS.length;
      state.handelStepIdx = 0;
      state.handelBanner = '';
      state.activeNotes.clear();
      renderHandelTricks();
    }
  });

  // Handel Composing Toys
  $('stairsDownBtn').addEventListener('click', () => {
    runHandelToyPlayback(buildStaircaseEvents($('stairShapeSelect').value, 'down'));
  });
  $('stairsUpBtn').addEventListener('click', () => {
    runHandelToyPlayback(buildStaircaseEvents($('stairShapeSelect').value, 'up'));
  });
  $('copycatSoloBtn').addEventListener('click', () => {
    runHandelToyPlayback(buildCopycatEvents($('copycatThemeSelect').value, false));
  });
  $('copycatDuoBtn').addEventListener('click', () => {
    runHandelToyPlayback(buildCopycatEvents($('copycatThemeSelect').value, true));
  });
  $('loudWhisperBtn').addEventListener('click', () => {
    runHandelToyPlayback(buildLoudWhisperEvents());
  });

  // Handel 4-Brick Composer
  $('handelRandomizeBtn').addEventListener('click', () => {
    const pool = HANDEL_BRICKS.map(b => b.id);
    state.handelBricks = [
      'palace',
      pool[1 + Math.floor(Math.random() * (pool.length - 1))],
      pool[1 + Math.floor(Math.random() * (pool.length - 1))],
      Math.random() > 0.4 ? 'magnet' : 'trumpet'
    ];
    renderHandelComposer();
  });
  $('playHandelCompBtn').addEventListener('click', () => {
    const comp = buildHandelComposition(state.handelBricks, {
      addWhisperEcho: $('composeEchoChk').checked,
      addSparkle: $('composeSparkleChk').checked,
    });
    runHandelToyPlayback(comp.events, 'handelCompStatus');
  });
  $('practiceHandelCompBtn').addEventListener('click', () => {
    const comp = buildHandelComposition(state.handelBricks, {
      addWhisperEcho: false,
      addSparkle: false,
    });
    const parsed = parseChordSheet(comp.sheetText, 'My Handel Composition');
    openGeneratedSongLesson(buildLessonFromSong({ ...parsed, bpm: 88, source: 'handel-composer' }), { rawSheet: comp.sheetText });
  });

  // Course 4-Sub-Tab Navigation & Map Controls
  document.querySelectorAll('.course-sub-btn').forEach(btn => {
    btn.addEventListener('click', () => setCourseSubTab(btn.dataset.courseSub));
  });
  document.querySelectorAll('.course-level-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const lvl = Number(btn.dataset.courseLevel);
      if (lvl >= 1 && lvl <= 4) {
        state.courseMapLevel = lvl;
        renderLessonsPane();
      }
    });
  });
  document.querySelectorAll('.drills-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.drillsFilter = btn.dataset.drillsFilter || 'all';
      renderDrillsLibrary();
    });
  });
  $('courseHeroStartBtn').addEventListener('click', () => {
    openLessonStudio(state.currentDay, { phase: 'learn', stepIdx: 0 });
  });
  $('courseGoSkillCheckBtn').addEventListener('click', () => {
    setCourseSubTab('progress');
  });

  // Focused Lesson Studio Controls (Learn -> Play -> Apply It)
  $('lessonBackToMapBtn').addEventListener('click', exitLessonStudio);
  $('lessonStartPlayingBtn').addEventListener('click', () => {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    state.courseLessonPhase = 'play';
    state.lessonStepIdx = 0;
    resetLessonStepTiming();
    state.lessonBanner = '';
    state.activeNotes.clear();
    state.activeVelocities.clear();
    renderCoachTab();
    updatePianoVisuals();
    window.scrollTo(0, 0);
  });
  $('compareBtnA').addEventListener('click', () => {
    const l = COURSE_UNITS[state.currentDay - 1];
    if (l?.compare) playCoachDemoAndRestoreHints(l.compare.seqA, 780);
  });
  $('compareBtnB').addEventListener('click', () => {
    const l = COURSE_UNITS[state.currentDay - 1];
    if (l?.compare) playCoachDemoAndRestoreHints(l.compare.seqB, 780);
  });
  $('lessonAudiateBtn').addEventListener('click', () => {
    const l = COURSE_UNITS[state.currentDay - 1];
    if (!l) return;
    const seq = (l.audiateSeq && l.audiateSeq.length)
      ? l.audiateSeq
      : l.steps.map(s => s.suggestedNotes);
    state.audiatedUnits.add(l.id);
    renderCoachTab();
    playCoachDemoAndRestoreHints(seq, 820);
  });
  $('lessonHearStepBtn').addEventListener('click', () => {
    const step = COURSE_UNITS[state.currentDay - 1]?.steps[state.lessonStepIdx];
    if (!step) return;
    clearLessonDemoTimer(true);
    if (Array.isArray(step.demoSeq) && step.demoSeq.length > 1) {
      playCoachDemoAndRestoreHints(step.demoSeq, 650);
    } else {
      restoreCurrentLessonStepHints();
      const notes = (Array.isArray(step.demoSeq) && step.demoSeq[0]?.length)
        ? step.demoSeq[0]
        : step.suggestedNotes;
      if (notes?.length) sound.playChord(notes, 0.028, 1.15);
    }
  });
  $('lessonPrevStepBtn').addEventListener('click', () => {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    state.lessonBanner = '';
    state.activeNotes.clear();
    state.activeVelocities.clear();
    if (state.lessonStepIdx > 0) {
      state.lessonStepIdx--;
      resetLessonStepTiming();
      renderCoachTab();
    } else {
      state.courseLessonPhase = 'learn';
      renderCoachTab();
    }
  });
  $('lessonNextStepBtn').addEventListener('click', () => {
    const l = COURSE_UNITS[state.currentDay - 1];
    if (!l) return;
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    state.lessonBanner = '';
    state.activeNotes.clear();
    state.activeVelocities.clear();
    if (state.lessonStepIdx < l.steps.length - 1) {
      state.lessonStepIdx++;
      resetLessonStepTiming();
      renderCoachTab();
    } else {
      state.courseLessonPhase = 'apply';
      state.transferStepIdx = 0;
      state.transferShowKeys = !!l.transferChallenge?.defaultShowKeys;
      state.transferLastMatchMs = 0;
      state.transferWaitingRelease = false;
      state.transferLastMatchedTarget = null;
      state.transferLastMatchedNotes = null;
      state.transferStatusMsg = '';
      resetLessonStepTiming();
      renderCoachTab();
      window.scrollTo(0, 0);
    }
  });
  $('cueFadeBadge').addEventListener('click', () => {
    const order = ['full', 'ghost', 'memory'];
    const idx = (order.indexOf(state.cueFadingMode) + 1) % order.length;
    state.cueFadingMode = order[idx];
    persist();
    applyCueFadingVisuals();
    renderCoachTab();
  });

  // Phase 3: Interactive "Apply It" Controls
  $('transferHearBtn').addEventListener('click', () => {
    const l = COURSE_UNITS[state.currentDay - 1];
    const seq = l?.transferChallenge?.demoSeq;
    if (Array.isArray(seq) && seq.length) {
      playCoachDemoAndRestoreHints(seq, 800);
    }
  });
  $('transferHintToggleBtn').addEventListener('click', () => {
    state.transferShowKeys = !state.transferShowKeys;
    renderLessonsPane();
    updatePianoVisuals();
  });
  $('transferRestartBtn').addEventListener('click', () => {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    state.transferStepIdx = 0;
    state.transferLastMatchMs = 0;
    state.transferWaitingRelease = false;
    state.transferLastMatchedTarget = null;
    state.transferLastMatchedNotes = null;
    state.transferStatusMsg = '';
    resetLessonStepTiming();
    state.activeNotes.clear();
    state.activeVelocities.clear();
    renderLessonsPane();
    updatePianoVisuals();
  });
  $('lessonBridgeBtn').addEventListener('click', () => {
    const l = COURSE_UNITS[state.currentDay - 1];
    if (!l) return;
    if (l.repertoireId && getRepertoirePiece(l.repertoireId)) {
      openPieceInStudio(l.repertoireId);
    } else if (l.drillId && getPracticeDrill(l.drillId)) {
      openDrillInStudio(l.drillId);
    }
  });
  $('lessonRepeatBtn').addEventListener('click', () => {
    openLessonStudio(state.currentDay, { phase: 'learn', stepIdx: 0 });
  });
  $('transferDoneBtn').addEventListener('click', () => {
    const l = COURSE_UNITS[state.currentDay - 1];
    if (!l) return;
    markUnitMastered(l, 96);
    if (l.day < COURSE_UNITS.length) {
      openLessonStudio(l.day + 1, { phase: 'learn', stepIdx: 0 });
    } else {
      exitLessonStudio();
    }
  });

  // Phase 2: Focused Drill & Piece Studio Controls
  $('repBackBtn').addEventListener('click', exitRepertoireStudio);
  $('repStudioUploadMidBtn').addEventListener('click', () => {
    $('repUploadMidInput')?.click();
  });
  $('repCueFadeBadge').addEventListener('click', () => {
    const order = ['full', 'ghost', 'memory'];
    const idx = (order.indexOf(state.cueFadingMode) + 1) % order.length;
    state.cueFadingMode = order[idx];
    persist();
    applyCueFadingVisuals();
    renderRepertoirePanel();
    if (state.pieceActive && state.repMode === 'wait') syncWaitModeVisuals();
  });
  document.querySelectorAll('.rep-hand-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const h = btn.dataset.hand;
      if (!['lh', 'rh', 'both'].includes(h)) return;
      stopPiecePlayback();
      state.repHand = h;
      state.repLiveStatus = '';
      renderRepertoirePanel();
    });
  });
  document.querySelectorAll('.rep-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.mode;
      if (!['wait', 'flow'].includes(m)) return;
      stopPiecePlayback();
      state.repMode = m;
      state.repLiveStatus = '';
      renderRepertoirePanel();
    });
  });
  document.querySelectorAll('.rep-speed-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const spd = Number(btn.dataset.speed);
      if (!Number.isFinite(spd) || spd <= 0) return;
      stopPiecePlayback();
      state.repSpeed = spd;
      state.repLiveStatus = '';
      renderRepertoirePanel();
    });
  });
  $('returnToSourceBtn').addEventListener('click', returnToPreviousSource);
  $('repTheoryToggleBtn').addEventListener('click', toggleTheoryOverlay);
  $('songTheoryToggleBtn').addEventListener('click', toggleTheoryOverlay);
  document.querySelectorAll('.rep-view-btn').forEach(btn => {
    btn.addEventListener('click', () => setPracticeViewMode(btn.dataset.view));
  });
  document.querySelectorAll('.song-view-btn').forEach(btn => {
    btn.addEventListener('click', () => setSongPlayView(btn.dataset.songView));
  });
  $('repSheetMusicBody').addEventListener('click', (e) => {
    const hit = e.target.closest?.('[data-sheet-bar-hit]');
    if (!hit) return;
    const barNum = Number(hit.getAttribute('data-sheet-bar-hit'));
    const piece = getActiveRepertoirePiece();
    if (!piece || !Number.isFinite(barNum)) return;
    if (state.repSectionIdx === -1 && Array.isArray(piece.sections) && piece.sections.length > 1) {
      const secIdx = piece.sections.findIndex(s => barNum >= s.startBar && barNum <= s.endBar);
      if (secIdx >= 0) {
        stopPiecePlayback();
        state.repSectionIdx = secIdx;
        state.repLiveStatus = `Looping ${piece.sections[secIdx].label} — tap ▶ Practice or ▶ Hear Demo!`;
        renderRepertoirePanel();
        updateRepTheorySpotlight(barNum);
        return;
      }
    }
    // Otherwise audiate a crisp preview of the tapped measure and spotlight its theory
    if (state.repDemoPlaying) {
      stopPiecePlayback();
    } else if (!state.pieceActive) {
      state.repTimers.forEach(t => clearTimeout(t));
      state.repTimers = [];
      sound.cancelSequences();
    }
    const bpm = Math.round((piece.bpm || 100) * state.repSpeed);
    const msPerBeat = 60000 / Math.max(40, bpm);
    const barStartBeat = (barNum - 1) * (piece.beatsPerMeasure || 4);
    const barNotes = (piece.notes || []).filter(n => n.bar === barNum);
    if (barNotes.length) {
      barNotes.forEach(n => {
        const delayMs = Math.max(0, Math.round((n.beat - barStartBeat) * msPerBeat));
        const durSec = Math.max(0.18, (n.dur * msPerBeat) / 1000);
        const tid = setTimeout(() => {
          sound.playNote(n.midi, Math.max(0.2, Math.min(1, (n.vel || 80) / 127)), 0, durSec);
        }, delayMs);
        state.repTimers.push(tid);
      });
      updateGrandStaffCursor($('repSheetMusicBody'), {
        activeBeat: barStartBeat,
        activeBar: barNum,
        hand: state.repHand,
        cueMode: state.cueFadingMode,
        autoScroll: false,
      });
      updateRepTheorySpotlight(barNum);
    }
  });
  $('repSaveDrillBtn').addEventListener('click', saveActiveAiDrill);
  $('repDemoBtn').addEventListener('click', startPieceDemo);
  $('repStartBtn').addEventListener('click', startPiecePractice);
  $('repUploadMidInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleMidiFileUpload(file);
    e.target.value = '';
  });
  $('coachStepSheetToggleBtn').addEventListener('click', () => {
    state.coachShowStepSheet = !state.coachShowStepSheet;
    renderCoachStepSheet(COURSE_UNITS[state.currentDay - 1]);
  });
  $('coachStepSheetBody').addEventListener('click', (e) => {
    const hit = e.target?.closest?.('[data-sheet-bar-hit]');
    if (!hit) return;
    const barNum = Number(hit.getAttribute('data-sheet-bar-hit'));
    const unit = COURSE_UNITS[state.currentDay - 1];
    if (!unit || !Number.isFinite(barNum)) return;
    const targetIdx = Math.max(0, Math.min((unit.steps?.length || 1) - 1, barNum - 1));
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    state.courseLessonPhase = 'play';
    state.lessonStepIdx = targetIdx;
    resetLessonStepTiming();
    state.lessonBanner = '';
    state.activeNotes.clear();
    state.activeVelocities.clear();
    renderCoachTab();
    const step = unit.steps?.[targetIdx];
    if (step?.suggestedNotes?.length) {
      sound.playChord(step.suggestedNotes, 0.028, 0.9);
    }
  });

  // Progress & 60s Skill Check + AI Drills Controls
  $('placementStartBtn').addEventListener('click', startPlacementCheck);
  $('placementStopBtn').addEventListener('click', finishPlacementCheck);
  $('placementCancelBtn').addEventListener('click', cancelPlacementCheck);
  $('placementJumpBtn').addEventListener('click', () => {
    if (!state.placementResult || typeof state.placementResult.unitIndex !== 'number') return;
    const recDay = Math.max(1, Math.min(COURSE_UNITS.length, state.placementResult.unitIndex + 1));
    openLessonStudio(recDay, {
      phase: 'learn',
      stepIdx: 0,
      banner: `🎯 ${state.placementResult.headline} — welcome to your recommended lesson!`,
    });
  });
  $('aiSessionPlanBtn').addEventListener('click', requestAiTodaySessionPlan);
  $('aiSessionPlanCloseBtn').addEventListener('click', () => {
    state.aiSessionPlanOpen = false;
    renderAiSessionPlanBox();
  });
  $('aiCustomDrillBtn').addEventListener('click', requestAiCustomFourBarDrill);

  // Song Builder Buttons
  $('toggleEditorBtn').addEventListener('click', () => {
    state.songEditorOpen = !state.songEditorOpen;
    renderSongTab();
  });
  $('songLevelSimplifySelect').addEventListener('change', (e) => {
    applyOfflineSongSimplification(e.target.value);
  });
  $('songAiSimplifyBtn').addEventListener('click', requestAiSongSimplification);
  $('songRestoreOriginalBtn').addEventListener('click', restoreOriginalSongSheet);
  libSel.addEventListener('change', () => {
    const idx = parseInt(libSel.value, 10);
    if (!isNaN(idx) && ALL_LIBRARY_SONGS[idx]) {
      const s = ALL_LIBRARY_SONGS[idx];
      $('sheetTextarea').value = s.sheet;
      const lesson = buildLessonFromSong({
        ...parseChordSheet(s.sheet, s.title),
        bpm: s.bpm,
        source: idx < HANDEL_SONGS.length ? 'handel' : 'library',
      });
      openGeneratedSongLesson(lesson, { rawSheet: s.sheet });
    }
  });
  $('sheetFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    $('sheetTextarea').value = text;
    const title = file.name.replace(/\.[^.]+$/, '');
    const parsed = parseChordSheet(text, title);
    if (parsed.bars.length) {
      openGeneratedSongLesson(buildLessonFromSong({ ...parsed, source: 'file' }), { rawSheet: text });
    }
    e.target.value = '';
  });
  $('songPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await scanChordSheetPhoto(file, { targetEl: $('sheetErrorMsg'), autoOpen: true });
    e.target.value = '';
  });
  $('buildSheetLessonBtn').addEventListener('click', () => {
    const text = $('sheetTextarea').value.trim();
    if (!text) return;
    const parsed = parseChordSheet(text, 'My Uploaded Song');
    if (!parsed.bars.length) {
      $('sheetErrorMsg').textContent = 'No chord symbols found — try chords like C, G, Am, F, Dm7, G7 or ChordPro [C]lyrics.';
      $('sheetErrorMsg').classList.remove('hidden');
      return;
    }
    $('sheetErrorMsg').classList.add('hidden');
    openGeneratedSongLesson(buildLessonFromSong({ ...parsed, source: 'paste' }), { rawSheet: text });
  });
  $('saveSongBtn').addEventListener('click', () => {
    if (!state.activeSong) return;
    if (!state.savedSongs.some(s => s.title === state.activeSong.title)) {
      state.savedSongs.unshift(state.activeSong);
      persist();
      renderSongTab();
    }
  });
  $('shuffleDrillsBtn').addEventListener('click', () => {
    const song = state.activeSong;
    if (!song || !song.drills || song.drills.length < 2) return;
    let next = state.activeDrillIdx;
    while (next === state.activeDrillIdx) {
      next = Math.floor(Math.random() * song.drills.length);
    }
    state.activeDrillIdx = next;
    state.drillPhase = 0;
    state.drillReps = 0;
    renderSongDrills(song);
    const d = song.drills[next];
    if (d) sound.playSequence([d.from.voicing.notes, d.to.voicing.notes], 780);
  });
  $('songCueFadeBadge').addEventListener('click', () => {
    const order = ['full', 'ghost', 'memory'];
    const idx = (order.indexOf(state.cueFadingMode) + 1) % order.length;
    state.cueFadingMode = order[idx];
    persist();
    applyCueFadingVisuals();
    if (state.activeSong) renderSongSheetMusic(state.activeSong);
  });
  $('songSheetMusicBody').addEventListener('click', (e) => {
    const hit = e.target.closest?.('[data-sheet-bar-hit]');
    const song = state.activeSong;
    if (!hit || !song || !song.bars?.length) return;
    let targetIdx = Number(hit.getAttribute('data-song-bar-idx'));
    if (!Number.isFinite(targetIdx) || targetIdx < 0) {
      const barNum = Number(hit.getAttribute('data-sheet-bar-hit'));
      const found = (state.songSheetScore?.chordMarkers || []).find(m => m.bar >= barNum);
      targetIdx = found ? found.songBarIdx : 0;
    }
    targetIdx = Math.max(0, Math.min(song.bars.length - 1, targetIdx));
    state.songBarIdx = targetIdx;
    if (!state.songPlaying && song.bars[targetIdx]?.voicing?.notes) {
      sound.playChord(song.bars[targetIdx].voicing.notes);
    }
    renderSongPlayThrough(song);
  });
  $('songHintBtn').addEventListener('click', () => {
    state.songShowHint = !state.songShowHint;
    $('songHintBtn').textContent = `Show Keys: ${state.songShowHint ? 'On' : 'Off'}`;
    renderSongTab();
  });
  $('songStyleSelect').addEventListener('change', (e) => {
    state.songStyle = e.target.value || 'auto';
    if (state.activeSong && state.songStage === 'play') {
      renderSongSheetMusic(state.activeSong);
    }
    if (state.songPlaying) {
      stopArrangedSong();
      toggleArrangedSongPlayback();
    }
  });
  $('songSpeedBtn').addEventListener('click', () => {
    state.songSpeed = state.songSpeed === 1.0 ? 0.75 : 1.0;
    $('songSpeedBtn').textContent = `${Math.round(state.songSpeed * 100)}%`;
    if (state.songPlaying) {
      stopArrangedSong();
      toggleArrangedSongPlayback();
    }
  });
  $('songPreviewBtn').addEventListener('click', toggleArrangedSongPlayback);
  $('songMetronomeBtn').addEventListener('click', () => {
    const bpm = Math.round((state.activeSong?.bpm || 90) * state.songSpeed);
    const order = ['off', 'all', 'backbeat', 'bar1'];
    const labels = {
      off: 'Click: Off',
      all: `Click: All (${bpm})`,
      backbeat: `Click: 2 & 4 (${bpm})`,
      bar1: `Click: Bar 1 (${bpm})`,
    };
    const next = order[(order.indexOf(state.songMetronomeMode) + 1) % order.length];
    state.songMetronomeMode = next;
    if (next === 'off') {
      sound.stopMetronome();
      state.songMetronomeOn = false;
    } else {
      state.songMetronomeOn = sound.startMetronome(bpm, null, next);
    }
    $('songMetronomeBtn').textContent = labels[next];
  });

  // Audio / MP3 & Link Buttons
  $('audioFileInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) analyzeAudioFile(file, file.name.replace(/\.[^.]+$/, ''));
  });
  $('demoPopAudioBtn').addEventListener('click', () => {
    const { samples, sampleRate } = synthesizeProgressionPcm([
      [48, 60, 64, 67], [43, 55, 59, 62], [45, 57, 60, 64], [41, 53, 57, 60],
      [48, 60, 64, 67], [43, 55, 59, 62], [41, 53, 56, 60], [48, 60, 64, 67]
    ], 1.7, 22050);
    analyzeAudioFile(encodePcmToWavBuffer(samples, sampleRate), 'Demo Track — Pop + Borrowed Fm');
  });
  $('demoJazzAudioBtn').addEventListener('click', () => {
    const { samples, sampleRate } = synthesizeProgressionPcm([
      [50, 57, 60, 65], [43, 55, 59, 62, 65], [48, 60, 64, 67, 71], [45, 57, 61, 64, 67],
      [50, 57, 60, 65], [43, 55, 59, 62, 65], [48, 60, 64, 67, 71]
    ], 1.9, 22050);
    analyzeAudioFile(encodePcmToWavBuffer(samples, sampleRate), 'Demo Track — Jazz ii–V–I Turnaround');
  });
  function syncAudioTrackToWaterfall() {
    if (!state.waterfallOpen || !state.audioAnalysis || !state.audioEl) return;
    const curSec = state.audioEl.currentTime || 0;
    const spd = state.audioSpeed || 1.0;
    const blocks = [];
    const markers = [];
    (state.audioAnalysis.segments || []).forEach(seg => {
      if (seg.end <= curSec) return;
      const startMs = Math.max(0, Math.round(((seg.start - curSec) * 1000) / spd));
      const endMs = Math.max(startMs + 220, Math.round(((seg.end - curSec) * 1000) / spd));
      const notes = buildVoicing(seg.root, seg.q, 0);
      notes.forEach(m => blocks.push({ midi: m, startMs, endMs: endMs - 40, vel: 96 }));
      markers.push({ tMs: startMs, endMs, kind: 'good', badge: seg.symbol, caption: `Track chord: ${seg.symbol}` });
    });
    if (blocks.length) waterfall.scheduleFallingNotes(blocks, 0, performance.now(), markers);
  }
  $('audioPlayBtn').addEventListener('click', () => {
    if (!state.audioEl) return;
    if (state.audioPlaying) {
      state.audioEl.pause();
      state.audioPlaying = false;
      $('audioPlayBtn').textContent = '▶ Play Track';
      cancelAnimationFrame(state.audioAnimId);
      waterfall.clearFalling();
    } else {
      state.audioEl.playbackRate = state.audioSpeed;
      state.audioEl.play().catch(() => {});
      state.audioPlaying = true;
      $('audioPlayBtn').textContent = '⏸ Pause';
      syncAudioTrackToWaterfall();
      tickAudioPlayback();
    }
  });
  $('audioSpeedSelect').addEventListener('change', (e) => {
    state.audioSpeed = parseFloat(e.target.value) || 1.0;
    if (state.audioEl) state.audioEl.playbackRate = state.audioSpeed;
    if (state.audioPlaying) syncAudioTrackToWaterfall();
  });
  $('waveformCanvas').addEventListener('click', (e) => {
    if (!state.audioEl || !state.audioAnalysis) return;
    const rect = e.target.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    state.audioEl.currentTime = ratio * state.audioAnalysis.duration;
    drawWaveformCanvas();
  });
  $('audioToLessonBtn').addEventListener('click', () => {
    const a = state.audioAnalysis;
    if (!a || !a.segments.length) return;
    const lesson = buildLessonFromSong({
      title: a.title,
      artist: 'Audio Analysis',
      bars: a.segments,
      bpm: a.bpm,
      keyOverride: `${a.key.root}:${a.key.mode}`,
      source: 'audio'
    });
    openGeneratedSongLesson(lesson);
  });

  $('analyzeLinkBtn').addEventListener('click', analyzeLinkOrTitle);
  $('mediaUrlInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') analyzeLinkOrTitle(); });
  $('sheetPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await scanChordSheetPhoto(file, { targetEl: $('linkResultBox'), autoOpen: false });
    e.target.value = '';
  });
  $('micListenBtn').addEventListener('click', toggleMicCapture);
  $('buildFromMicBtn').addEventListener('click', () => {
    if (!state.micCaptured.length) return;
    const lesson = buildLessonFromSong({
      title: 'Captured Song (Mic)',
      bars: state.micCaptured,
      keyOverride: state.micKey ? `${state.micKey.root}:${state.micKey.mode}` : 'auto',
      source: 'mic'
    });
    openGeneratedSongLesson(lesson);
  });

  // Free Jam, Jam Studio, Finder, Settings & Piano Bar Buttons
  $('keySelect').addEventListener('change', (e) => {
    state.keySelect = e.target.value;
    onNotesChanged(false);
    if (state.tab === 'jam' && state.jamSubTab === 'studio') {
      state.jamRawBars = buildPresetBars(state.jamPresetId || 'pop_1564', getJamStudioKey());
      state.jamMelody = null;
      state.jamStatusNote = '';
      renderJamStudio();
    } else if (state.tab === 'jam' && state.jamSubTab === 'wheel') {
      state.jamWheelActiveSlice = null;
      renderJamWheel();
    }
  });
  document.querySelectorAll('.jam-sub-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const rawSub = btn.dataset.jamSub;
      const next = rawSub === 'studio' ? 'studio' : (rawSub === 'wheel' ? 'wheel' : 'compass');
      if (next !== 'studio') stopJamLoop();
      state.jamSubTab = next;
      state.jamStatusNote = '';
      renderJamStudio();
      if (next === 'compass') setHints([], []);
    });
  });
  $('coachOpenWheelBtn').addEventListener('click', () => {
    const unit = COURSE_UNITS[state.currentDay - 1];
    if (unit?.key) {
      const val = `${unit.key.root}:${unit.key.mode === 'min' ? 'min' : 'maj'}`;
      state.keySelect = val;
      if ($('keySelect')) $('keySelect').value = Array.from($('keySelect').options).some(o => o.value === val) ? val : 'auto';
      state.lastJamKey = { root: unit.key.root, mode: unit.key.mode === 'min' ? 'min' : 'maj' };
    }
    state.jamSubTab = 'wheel';
    state.jamWheelActiveSlice = null;
    switchTab('jam');
  });
  $('jamWheelSvgWrap').addEventListener('click', (e) => {
    const g = e.target?.closest?.('[data-wheel-slice]');
    if (!g) return;
    const slice = {
      ring: g.getAttribute('data-wheel-ring') || 'outer',
      idx: Number(g.getAttribute('data-wheel-idx') || 0),
      root: Number(g.getAttribute('data-wheel-root') || 0),
      q: g.getAttribute('data-wheel-q') || '',
      symbol: g.getAttribute('data-wheel-symbol') || 'C',
    };
    state.jamWheelActiveSlice = slice;
    state.jamWheelPath = [...state.jamWheelPath.slice(-3), slice];
    const notes = buildVoicing(slice.root, slice.q, 0, 58, 74);
    sound.playChord(notes, 0.018, 1.0, 0.78, false);
    notes.forEach(m => waterfall.pulseNote(m, 650, 0.8));
    setHints([], notes);
    renderJamWheel();
  });
  $('wheelRotCcwBtn').addEventListener('click', () => {
    const hood = getWheelKeyNeighborhood(getJamStudioKey());
    const nextItem = CIRCLE_OF_FIFTHS[(hood.centerIdx + 11) % 12];
    setJamWheelKey(hood.mode === 'min' ? nextItem.minRoot : nextItem.majRoot, hood.mode);
  });
  $('wheelRotCwBtn').addEventListener('click', () => {
    const hood = getWheelKeyNeighborhood(getJamStudioKey());
    const nextItem = CIRCLE_OF_FIFTHS[(hood.centerIdx + 1) % 12];
    setJamWheelKey(hood.mode === 'min' ? nextItem.minRoot : nextItem.majRoot, hood.mode);
  });
  $('wheelModeToggleBtn').addEventListener('click', () => {
    const hood = getWheelKeyNeighborhood(getJamStudioKey());
    const item = CIRCLE_OF_FIFTHS[hood.centerIdx];
    const nextMode = hood.mode === 'min' ? 'maj' : 'min';
    setJamWheelKey(nextMode === 'min' ? item.minRoot : item.majRoot, nextMode);
  });
  $('wheelSetKeyBtn').addEventListener('click', () => {
    const active = state.jamWheelActiveSlice;
    if (!active) return;
    setJamWheelKey(active.root, active.q === 'm' ? 'min' : 'maj');
  });
  $('wheelDemo1564Btn').addEventListener('click', () => demoWheelProgression('1564'));
  $('wheelDemo251Btn').addEventListener('click', () => demoWheelProgression('251'));
  $('wheelClearPathBtn').addEventListener('click', () => {
    state.jamWheelPath = [];
    renderJamWheel();
  });
  $('wheelSendToStudioBtn').addEventListener('click', () => {
    const key = getJamStudioKey();
    let bars = [];
    if (state.jamWheelPath.length >= 1) {
      const srcPath = state.jamWheelPath.slice(-4);
      while (srcPath.length < 4) srcPath.push(srcPath[srcPath.length - 1]);
      bars = srcPath.map(s => ({
        root: s.root,
        q: s.q,
        bassPc: s.root,
        symbol: s.symbol,
        roman: getRomanNumeral({ root: s.root, q: s.q }, key) || '',
      }));
    } else {
      bars = buildPresetBars('pop_1564', key);
    }
    stopJamLoop();
    state.jamRawBars = bars;
    state.jamMelody = null;
    state.jamSubTab = 'studio';
    state.jamStatusNote = `✓ Sent from Chord Wheel: ${bars.map(b => b.symbol).join(' → ')} — tap ▶ Start Loop or ✨ Generate Melody!`;
    renderJamStudio();
  });
  $('jamSendToStudioBtn').addEventListener('click', () => {
    state.jamSubTab = 'studio';
    if (recorder.lastTake?.events?.length || state.history.length >= 2) {
      importRecordedChordsToJamStudio();
    } else {
      renderJamStudio();
    }
  });
  document.querySelectorAll('.jam-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.jamPreset || 'pop_1564';
      const preset = JAM_PRESETS.find(p => p.id === pid) || JAM_PRESETS[0];
      stopJamLoop();
      state.jamPresetId = preset.id;
      state.jamGroove = preset.groove;
      state.jamBpm = (JAM_GROOVES[preset.groove] || JAM_GROOVES.ballad).defaultBpm;
      state.jamRawBars = buildPresetBars(preset.id, getJamStudioKey());
      state.jamMelody = null;
      state.jamEditingBarIdx = -1;
      state.jamStatusNote = '';
      renderJamStudio();
    });
  });
  $('jamImportRecBtn').addEventListener('click', importRecordedChordsToJamStudio);
  $('jamBpmDownBtn').addEventListener('click', () => {
    state.jamBpm = Math.max(54, (Number(state.jamBpm) || 82) - 4);
    renderJamStudio();
    if (state.jamLoopPlaying) { stopJamLoop(); startJamLoop(); }
  });
  $('jamBpmUpBtn').addEventListener('click', () => {
    state.jamBpm = Math.min(152, (Number(state.jamBpm) || 82) + 4);
    renderJamStudio();
    if (state.jamLoopPlaying) { stopJamLoop(); startJamLoop(); }
  });
  $('jamBarEditorCloseBtn').addEventListener('click', () => {
    state.jamEditingBarIdx = -1;
    renderJamStudio();
  });
  document.querySelectorAll('.jam-flavor-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.jamFlavor = btn.dataset.flavor || 'smooth';
      state.jamStatusNote = '';
      renderJamStudio();
    });
  });
  document.querySelectorAll('.jam-groove-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = btn.dataset.groove || 'ballad';
      const prevBeats = (JAM_GROOVES[state.jamGroove] || JAM_GROOVES.ballad).beatsPerMeasure;
      const nextBeats = (JAM_GROOVES[g] || JAM_GROOVES.ballad).beatsPerMeasure;
      state.jamGroove = g;
      state.jamBpm = (JAM_GROOVES[g] || JAM_GROOVES.ballad).defaultBpm;
      if (prevBeats !== nextBeats) state.jamMelody = null;
      state.jamStatusNote = '';
      renderJamStudio();
      if (state.jamLoopPlaying) { stopJamLoop(); startJamLoop(); }
    });
  });
  document.querySelectorAll('.jam-role-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.jamRole = btn.dataset.role || 'play_melody';
      state.jamStatusNote = '';
      renderJamStudio();
      if (state.jamLoopPlaying) { stopJamLoop(); startJamLoop(); }
    });
  });
  document.querySelectorAll('.jam-source-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextSrc = btn.dataset.jamSource === 'recording' ? 'recording' : 'loop';
      stopJamLoop();
      stopMidiPlayback();
      if (nextSrc === 'recording' && state.coachOpen) {
        state.coachOpen = false;
        renderCoachReview();
      }
      state.jamSource = nextSrc;
      state.jamStatusNote = '';
      renderJamStudio();
    });
  });
  $('jamPlayLoopBtn').addEventListener('click', () => {
    if (state.jamSource === 'recording') {
      if (state.recPlaying) {
        stopMidiPlayback();
      } else if (recorder.lastTake?.events?.length) {
        playRecordedRange(0, null, 1.0, false, !!(state.recMelody?.notes?.length));
      } else {
        state.jamStatusNote = 'Tap ● Rec on the piano bar below to record chords first!';
      }
      renderJamStudio();
      return;
    }
    if (state.jamLoopPlaying) stopJamLoop();
    else startJamLoop();
  });
  function syncJamMelodyPromptUI() {
    const inp = $('jamMelodyPromptInput');
    const clearBtn = $('jamMelodyPromptClearBtn');
    const val = state.jamMelodyPrompt || '';
    if (inp && inp.value !== val) inp.value = val;
    if (clearBtn) clearBtn.classList.toggle('hidden', !val.trim());
    const trimmedLower = val.trim().toLowerCase();
    document.querySelectorAll('.jam-vibe-chip').forEach(btn => {
      const vibe = (btn.dataset.vibe || '').trim().toLowerCase();
      btn.dataset.active = (trimmedLower && trimmedLower === vibe) ? 'true' : 'false';
    });
  }
  const jamMelodyPromptInputEl = $('jamMelodyPromptInput');
  if (jamMelodyPromptInputEl) {
    jamMelodyPromptInputEl.addEventListener('input', (e) => {
      state.jamMelodyPrompt = e.target.value;
      syncJamMelodyPromptUI();
    });
    jamMelodyPromptInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        generateJamMelody();
      }
    });
  }
  const jamMelodyPromptClearBtnEl = $('jamMelodyPromptClearBtn');
  if (jamMelodyPromptClearBtnEl) {
    jamMelodyPromptClearBtnEl.addEventListener('click', () => {
      state.jamMelodyPrompt = '';
      syncJamMelodyPromptUI();
      jamMelodyPromptInputEl?.focus();
    });
  }
  document.querySelectorAll('.jam-vibe-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const vibe = btn.dataset.vibe || '';
      const isAlready = (state.jamMelodyPrompt || '').trim().toLowerCase() === vibe.trim().toLowerCase();
      state.jamMelodyPrompt = isAlready ? '' : vibe;
      syncJamMelodyPromptUI();
    });
  });
  $('jamGenMelodyBtn').addEventListener('click', generateJamMelody);
  $('jamClearMelodyBtn').addEventListener('click', () => {
    if (state.jamSource === 'recording') {
      state.recMelody = null;
      state.jamStatusNote = 'Recording melody cleared.';
      updateRecUI();
    } else {
      state.jamMelody = null;
      state.jamStatusNote = 'Melody cleared — back to chords only.';
    }
    renderJamStudio();
  });
  $('jamSafeNotesBtn').addEventListener('click', () => {
    state.jamSafeNotes = !state.jamSafeNotes;
    renderJamStudio();
  });
  $('jamSheetToggleBtn').addEventListener('click', () => {
    state.jamShowSheet = !state.jamShowSheet;
    renderJamStudio();
  });
  $('jamDetectedKeyPill').addEventListener('click', () => {
    const k = state.lastJamKey || estimateKey(state.history, state.keySelect);
    const homeNotes = buildVoicing(k.root, k.mode === 'min' ? 'm' : '', 0, 60);
    const flat = useFlats(k.root, k.mode);
    const label = `${pcName(k.root, flat)} ${k.mode === 'min' ? 'Minor' : 'Major'}`;
    setHints([], homeNotes);
    sound.playChord(homeNotes, 0.015, 1.3);
    homeNotes.forEach(m => waterfall.pulseNote(m, 850, 0.85));
    const bar = $('pianoStatusBar');
    const status = $('pianoStatus');
    if (bar && status) {
      bar.classList.remove('hidden');
      status.textContent = `Home chord (${label}): ${homeNotes.map(m => midiName(m, flat)).join(' · ')}`;
    }
  });
  $('jamSongInput').addEventListener('input', (e) => {
    state.jamSongName = e.target.value;
    updateJamSongUI();
    if (recorder.lastTake?.noteCount >= 2 && state.coachOpen) {
      const pid = recorder.lastTake._profileId || state.coachReview?._profileId || getEffectiveProfileId();
      const coachingSong = getActiveCoachingSong();
      const reRev = analyzeMidiTake(recorder.lastTake, {
        kidMode: pid === 'kid',
        prevAnalysis: state.prevCoachReviewByProfile[pid] || null,
        expectedSong: coachingSong,
        targetBpm: coachingSong?.bpm || null,
      });
      reRev._profileId = pid;
      state.coachReview = reRev;
      renderCoachReview();
    }
  });
  $('jamSongClearBtn').addEventListener('click', () => {
    state.jamSongName = '';
    $('jamSongInput').value = '';
    updateJamSongUI();
    if (recorder.lastTake?.noteCount >= 2 && state.coachOpen) {
      const pid = recorder.lastTake._profileId || state.coachReview?._profileId || getEffectiveProfileId();
      const reRev = analyzeMidiTake(recorder.lastTake, {
        kidMode: pid === 'kid',
        prevAnalysis: state.prevCoachReviewByProfile[pid] || null,
      });
      reRev._profileId = pid;
      state.coachReview = reRev;
      renderCoachReview();
    }
  });
  $('coachAskBtn').addEventListener('click', askCoachQuestion);
  $('coachAskInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') askCoachQuestion(); });

  $('finderToggleBtn').addEventListener('click', () => {
    state.lookupOpen = !state.lookupOpen;
    $('chordFinderDrawer').classList.toggle('hidden', !state.lookupOpen);
    if (state.lookupOpen) applyChordFinder(false);
    else setHints([], []);
  });
  $('finderCloseBtn').addEventListener('click', () => {
    state.lookupOpen = false;
    $('chordFinderDrawer').classList.add('hidden');
    setHints([], []);
  });

  $('plainToggleBtn').addEventListener('click', () => {
    state.plainOnly = !state.plainOnly;
    persist();
    updateTopBadges();
    onNotesChanged(false);
    if (state.tab === 'sheet') renderSongTab();
  });

  $('soundBtn').addEventListener('click', () => {
    if (sound.enabled && sound.getStatus() === 'on') {
      sound.enabled = false;
      stopTheoryAudio();
    } else {
      sound.enabled = true;
      sound.playNote(60, 0.85, 0, 0.7);
    }
    updateTopBadges();
  });
  $('timbreSelect').addEventListener('change', (e) => {
    sound.timbre = e.target.value;
    if (sound.timbre === 'grand') sound.loadGrandSamples();
    updateTopBadges();
    sound.playChord([60, 64, 67], 0.03, 1.0);
  });
  $('midiBtn').addEventListener('click', () => connectMIDI(false));
  $('acousticMicBtn').addEventListener('click', toggleAcousticPianoMic);
  $('midiOutBtn').addEventListener('click', () => {
    if (!sound.midiOut) return;
    if (sound.useMidiOut) sound.panicMidiOut();
    sound.useMidiOut = !sound.useMidiOut;
    updateMidiOutUI();
    sound.playChord([60, 64, 67], 0.03, 0.9);
  });

  $('waterfallBtn').addEventListener('click', () => {
    state.waterfallOpen = !state.waterfallOpen;
    if (!state.waterfallOpen && state.waterfallFull) setWaterfallFull(false);
    else updateWaterfallUI();
  });
  $('waterfallCloseBtn').addEventListener('click', () => {
    state.waterfallOpen = false;
    if (state.waterfallFull) setWaterfallFull(false);
    else updateWaterfallUI();
  });
  $('waterfallSizeBtn').addEventListener('click', () => {
    state.waterfallTall = !state.waterfallTall;
    updateWaterfallUI();
  });
  $('waterfallFullBtn').addEventListener('click', () => {
    setWaterfallFull(!state.waterfallFull);
  });
  $('keyRangeBtn').addEventListener('click', () => {
    const order = ['compact', '61', '88'];
    const nextIdx = (order.indexOf(state.keyRange) + 1) % order.length;
    state.keyRange = order[nextIdx];
    buildPiano();
    if (state.waterfallOpen) requestAnimationFrame(() => waterfall.resize());
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && state.waterfallFull) {
      state.waterfallFull = false;
      updateWaterfallUI();
    }
  });

  $('latchBtn').addEventListener('click', () => {
    state.latch = !state.latch;
    if (!state.latch) state.activeNotes.clear();
    updateLatchUI();
    onNotesChanged(false);
  });
  $('octDownBtn').addEventListener('click', () => {
    state.octaveShift = Math.max(-12, state.octaveShift - 12);
    $('octLabel').textContent = state.octaveShift === 0 ? 'Oct 0' : (state.octaveShift > 0 ? 'Oct +1' : 'Oct -1');
    buildPiano();
  });
  $('octUpBtn').addEventListener('click', () => {
    state.octaveShift = Math.min(12, state.octaveShift + 12);
    $('octLabel').textContent = state.octaveShift === 0 ? 'Oct 0' : (state.octaveShift > 0 ? 'Oct +1' : 'Oct -1');
    buildPiano();
  });
  $('clearBtn').addEventListener('click', () => {
    stopPiecePlayback();
    stopArrangedSong();
    stopMidiPlayback();
    state.activeNotes.clear();
    state.activeVelocities.clear();
    state.sustainedNotes.clear();
    state.sustainPedal = false;
    $('pedalBadge')?.classList.add('hidden');
    sound.allNotesOff();
    waterfall.setSustain(0);
    waterfall.releaseAllLive();
    waterfall.clearFalling();
    onNotesChanged(false);
  });
  $('playTrailBtn').addEventListener('click', () => {
    stopPiecePlayback();
    sound.playSequence(state.history.map(h => h.notes), 820, (notes) => {
      state.activeNotes = new Set(notes);
      updatePianoVisuals();
    });
  });

  // Dedicated Music Theory & Anki Spaced Repetition Event Listeners
  document.querySelectorAll('.theory-sub-btn').forEach(b => b.addEventListener('click', () => {
    stopTheoryAudio();
    state.theorySubTab = b.dataset.theorySub === 'gym' ? 'gym' : 'lessons';
    state.theoryScreen = 'browse';
    state.theorySession = null;
    state.theoryMiniSelected.clear();
    renderTheoryTab();
  }));
  $('theoryPeekPianoBtn').addEventListener('click', () => toggleTheoryPeekPiano());
  $('theorySessionPeekBtn').addEventListener('click', () => toggleTheoryPeekPiano());
  $('theoryHeroStartBtn').addEventListener('click', (e) => {
    const id = e.currentTarget?.dataset?.lessonId || getRecommendedTheoryLesson(state.theory)?.id || 'M1L1';
    openTheoryLesson(id);
  });
  $('theoryHeroReviewBtn').addEventListener('click', () => startTheoryAnkiReview('due'));
  $('theoryStartDueReviewBtn').addEventListener('click', () => startTheoryAnkiReview('due'));
  $('theoryStartWeakDrillBtn').addEventListener('click', () => startTheoryAnkiReview('weak'));
  document.querySelectorAll('.theory-gym-launch-btn').forEach(b => b.addEventListener('click', () => {
    startTheoryGymRound(b.dataset.gymCat || 'ear_all');
  }));
  $('theoryBackBtn').addEventListener('click', () => exitTheorySession());

  $('theoryConceptHearBtn').addEventListener('click', () => {
    const sess = state.theorySession;
    const card = sess?.kind === 'lesson' ? sess.lesson?.conceptCards?.[sess.conceptIdx] : null;
    if (card?.audio) playTheoryPlan(card.audio);
  });
  $('theoryConceptCompareBtnA').addEventListener('click', () => {
    const sess = state.theorySession;
    const card = sess?.kind === 'lesson' ? sess.lesson?.conceptCards?.[sess.conceptIdx] : null;
    if (card?.compareA?.audio) playTheoryPlan(card.compareA.audio);
  });
  $('theoryConceptCompareBtnB').addEventListener('click', () => {
    const sess = state.theorySession;
    const card = sess?.kind === 'lesson' ? sess.lesson?.conceptCards?.[sess.conceptIdx] : null;
    if (card?.compareB?.audio) playTheoryPlan(card.compareB.audio);
  });
  $('theoryConceptPrevBtn').addEventListener('click', () => {
    const sess = state.theorySession;
    if (!sess || sess.kind !== 'lesson' || sess.phase !== 'concept') return;
    stopTheoryAudio();
    sess.conceptIdx = Math.max(0, sess.conceptIdx - 1);
    renderTheoryTab();
  });
  $('theoryConceptNextBtn').addEventListener('click', () => {
    const sess = state.theorySession;
    if (!sess || sess.kind !== 'lesson' || sess.phase !== 'concept') return;
    stopTheoryAudio();
    const cards = sess.lesson?.conceptCards || [];
    if (sess.conceptIdx < cards.length - 1) {
      sess.conceptIdx += 1;
    } else {
      sess.phase = 'question';
    }
    renderTheoryTab();
  });

  $('theoryQuestionPlayBtn').addEventListener('click', () => {
    const item = getActiveTheoryItem();
    if (item?.question?.audio) playTheoryPlan(item.question.audio);
  });
  $('theoryQuestionSlowBtn').addEventListener('click', () => {
    const item = getActiveTheoryItem();
    if (item?.question?.slowAudio) playTheoryPlan(item.question.slowAudio);
  });
  $('theoryMiniReplayBtn').addEventListener('click', () => {
    const item = getActiveTheoryItem();
    if (item?.question?.audio) playTheoryPlan(item.question.audio);
  });
  $('theoryMiniPlayMineBtn').addEventListener('click', () => {
    const item = getActiveTheoryItem();
    const selected = [...state.theoryMiniSelected].sort((a, b) => a - b);
    if (!selected.length) {
      renderTheoryMiniChips('Tap one or more keys first to hear them.');
      return;
    }
    const plan = item ? getTheoryAudioPlanForPick(item.question, selected) : null;
    if (plan) playTheoryPlan(plan);
  });
  $('theoryMiniClearBtn').addEventListener('click', () => {
    const sess = state.theorySession;
    if (!sess || sess.answered) return;
    state.theoryMiniSelected.clear();
    $('theoryMiniKeysTrack')?.querySelectorAll('button[data-mini-midi]').forEach(btn => {
      btn.classList.remove('is-selected');
      btn.setAttribute('aria-pressed', 'false');
    });
    renderTheoryMiniChips();
  });
  $('theoryMiniSubmitBtn').addEventListener('click', () => submitTheoryMiniKeyboardAnswer());

  $('theoryReplayPickBtn').addEventListener('click', () => {
    const ans = state.theorySession?.answered;
    if (ans?.pickAudio) playTheoryPlan(ans.pickAudio);
  });
  $('theoryReplayCorrectBtn').addEventListener('click', () => {
    const ans = state.theorySession?.answered;
    if (ans?.correctAudio) playTheoryPlan(ans.correctAudio);
  });
  $('theoryReplayCompareBtn').addEventListener('click', () => {
    const ans = state.theorySession?.answered;
    if (ans) playTheoryCompareAB(ans.pickAudio, ans.correctAudio);
  });

  $('theoryRateAgainBtn').addEventListener('click', () => rateAndAdvanceTheoryQuestion('again'));
  $('theoryRateHardBtn').addEventListener('click', () => rateAndAdvanceTheoryQuestion('hard'));
  $('theoryRateGoodBtn').addEventListener('click', () => rateAndAdvanceTheoryQuestion('good'));
  $('theoryRateEasyBtn').addEventListener('click', () => rateAndAdvanceTheoryQuestion('easy'));

  $('theoryTryOnPianoBtn').addEventListener('click', () => {
    const sess = state.theorySession;
    if (sess?.kind === 'lesson' && sess.lesson?.pianoLink) {
      jumpFromTheoryToPiano(sess.lesson.pianoLink, sess.lesson.id);
    }
  });
  $('theoryCompletePrimaryBtn').addEventListener('click', () => {
    const sess = state.theorySession;
    if (!sess) return;
    if (sess.kind === 'lesson') {
      const idx = THEORY_LESSONS.findIndex(l => l.id === sess.lesson.id);
      if (idx >= 0 && idx + 1 < THEORY_LESSONS.length) {
        openTheoryLesson(THEORY_LESSONS[idx + 1].id);
      } else {
        exitTheorySession('gym');
      }
      return;
    }
    if (sess.kind === 'anki') {
      const counts = getAnkiDeckCounts(state.theory, Date.now());
      if (counts.due > 0) {
        startTheoryAnkiReview('due');
      } else {
        startTheoryGymRound('ear_all');
      }
      return;
    }
    startTheoryGymRound(sess.categoryId || 'ear_all');
  });
  $('theoryCompleteBackBtn').addEventListener('click', () => exitTheorySession());

  $('settingsBtn').addEventListener('click', () => toggleSettings());
  $('saveSettingsBtn').addEventListener('click', () => {
    state.aiProvider = $('aiProviderSelect').value;
    state.aiKey = $('aiKeyInput').value.trim();
    persist();
    toggleSettings(false);
  });
  $('resetProgressBtn').addEventListener('click', () => {
    clearLessonAdvanceTimer();
    clearLessonDemoTimer(true);
    stopPiecePlayback();
    stopArrangedSong();
    stopMidiPlayback();
    stopTheoryAudio();
    if (state.activeProfile === 'adult') {
      state.completedDays.clear();
      state.theory = createEmptyTheoryState();
      state.theoryScreen = 'browse';
      state.theorySession = null;
      state.theoryMiniSelected.clear();
    }
    Object.keys(state.repPassCounts || {}).forEach(k => {
      if (k.startsWith(`${state.activeProfile}:`)) delete state.repPassCounts[k];
    });
    state.savedDrills = (state.savedDrills || []).filter(d => d && typeof d === 'object' && (d.profileId || 'adult') !== state.activeProfile);
    state.aiSessionPlanByProfile[state.activeProfile] = '';
    state.aiSessionPlanOpen = false;
    state.cueFadingMode = 'full';
    state.studioMode = 'none';
    state.courseSubTab = 'lessons';
    state.courseLessonView = 'map';
    state.courseLessonPhase = 'learn';
    state.courseMapLevel = 1;
    state.repImportedPiece = null;
    state.repActiveDrillId = null;
    state.repActivePieceId = null;
    state.repSectionIdx = -1;
    state.repLiveStatus = '';
    state.repError = '';
    state.currentDay = 1;
    state.lessonStepIdx = 0;
    state.transferStepIdx = 0;
    state.transferShowKeys = false;
    state.transferLastMatchMs = 0;
    state.transferWaitingRelease = false;
    state.transferLastMatchedTarget = null;
    state.transferLastMatchedNotes = null;
    state.transferStatusMsg = '';
    resetLessonStepTiming();
    state.skillProfiles[state.activeProfile] = createEmptySkillProfile(state.activeProfile);
    state.prevCoachReviewByProfile[state.activeProfile] = null;
    state.latestReviewByProfile[state.activeProfile] = null;
    state.placementResult = null;
    persist();
    applyCueFadingVisuals();
    renderCoachTab();
    if (state.tab === 'theory') renderTheoryTab();
    toggleSettings(false);
  });

  // Computer Keyboard Support
  const heldKb = new Set();
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && state.waterfallFull) {
      e.preventDefault();
      setWaterfallFull(false);
      return;
    }
    if (state.tab === 'theory' && !state.theoryPeekPiano) {
      if (k === 'escape') stopTheoryAudio();
      return;
    }
    if (k === ' ' || k === 'escape') {
      e.preventDefault();
      stopPiecePlayback();
      stopTheoryAudio();
      state.activeNotes.clear();
      state.activeVelocities.clear();
      state.sustainedNotes.clear();
      state.sustainPedal = false;
      $('pedalBadge')?.classList.add('hidden');
      sound.allNotesOff();
      waterfall.setSustain(0);
      waterfall.releaseAllLive();
      waterfall.clearFalling();
      onNotesChanged(false);
      return;
    }
    if (KB_MAP[k] !== undefined && !heldKb.has(k)) {
      heldKb.add(k);
      state.lastNoteSource = 'touch';
      const midi = getBaseMidi() + KB_MAP[k];
      if (state.pieceActive && state.tab === 'coach') {
        state.activeNotes.clear();
        state.activeNotes.add(midi);
        state.activeVelocities.set(midi, 88);
        recorder.recordNoteOn(midi, 0.85);
        waterfall.pulseNote(midi, 380, 0.85);
        sound.playNote(midi, 0.85);
        handlePieceUserNoteOn(midi, 88);
        onNotesChanged(false);
        return;
      }
      if (state.latch) {
        if (state.activeNotes.has(midi)) {
          state.activeNotes.delete(midi);
          state.activeVelocities.delete(midi);
          recorder.recordNoteOff(midi);
          waterfall.noteOff(midi);
        } else {
          state.activeNotes.add(midi);
          state.activeVelocities.set(midi, 88);
          recorder.recordNoteOn(midi, 0.85);
          waterfall.pulseNote(midi, 480, 0.85);
          sound.playNote(midi, 0.85);
        }
      } else {
        state.activeNotes.add(midi);
        state.activeVelocities.set(midi, 88);
        recorder.recordNoteOn(midi, 0.85);
        waterfall.noteOn(midi, 0.85);
        sound.noteOn(midi, 0.85);
      }
      onNotesChanged(true);
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (heldKb.has(k)) {
      heldKb.delete(k);
      if (!state.latch) {
        const midi = getBaseMidi() + KB_MAP[k];
        recorder.recordNoteOff(midi);
        waterfall.noteOff(midi);
        sound.noteOff(midi);
        if (!state.sustainPedal) {
          state.activeNotes.delete(midi);
          state.activeVelocities.delete(midi);
          onNotesChanged(false);
        }
      }
    }
  });

  window.addEventListener('themechange', drawWaveformCanvas);
  window.addEventListener('resize', () => {
    drawWaveformCanvas();
    if (state.waterfallOpen) waterfall.resize();
  });

  // Boot!
  buildPiano();
  initChordFinder();
  populateJamSongDatalist();
  updateJamSongUI();
  updateLatchUI();
  updateWaterfallUI();
  updateTopBadges();
  $('sheetTextarea').value = HANDEL_SONGS[0].sheet;
  switchTab('handel');
  connectMIDI(true);
}
