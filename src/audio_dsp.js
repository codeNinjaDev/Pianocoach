// ============================================================================
// KeySense Real Client-Side Audio / MP3 DSP Analyzer
// Chromagram + Krumhansl-Schmuckler Key + Onset BPM + Viterbi Chord Timeline
// ============================================================================

import { pcName, useFlats, parseChordSymbol } from './theory.js';

const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function pearson(a, b) {
  let sumA = 0, sumB = 0;
  for (let i = 0; i < a.length; i++) { sumA += a[i]; sumB += b[i]; }
  const meanA = sumA / a.length;
  const meanB = sumB / b.length;
  let num = 0, denA = 0, denB = 0;
  for (let i = 0; i < a.length; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den > 1e-9 ? num / den : 0;
}

function goertzelPower(samples, offset, len, targetFreq, sampleRate, hann) {
  const k = (len * targetFreq) / sampleRate;
  const omega = (2 * Math.PI * k) / len;
  const coeff = 2 * Math.cos(omega);
  let s0 = 0, s1 = 0, s2 = 0;
  for (let i = 0; i < len; i++) {
    const x = samples[offset + i] * hann[i];
    s0 = x + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2);
}

export function downsampleMono(channelData, origRate, targetRate = 11025) {
  if (origRate <= targetRate) return { samples: channelData, sampleRate: origRate };
  const ratio = origRate / targetRate;
  const outLen = Math.floor(channelData.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(channelData.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += channelData[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return { samples: out, sampleRate: origRate / ratio };
}

export function estimateKeyFromChroma(avgChroma) {
  let best = { root: 0, mode: 'maj', score: -Infinity };
  for (let root = 0; root < 12; root++) {
    const rot = new Float32Array(12);
    for (let i = 0; i < 12; i++) rot[i] = avgChroma[(i + root) % 12];
    const majScore = pearson(rot, KS_MAJOR);
    const minScore = pearson(rot, KS_MINOR);
    if (majScore > best.score) best = { root, mode: 'maj', score: majScore };
    if (minScore > best.score) best = { root, mode: 'min', score: minScore };
  }
  return { root: best.root, mode: best.mode, confidence: Math.max(0, Math.min(1, best.score)) };
}

export function estimateBpmFromSamples(samples, sampleRate) {
  const maxSamples = Math.min(samples.length, Math.floor(sampleRate * 45));
  const win = 512;
  const hop = 256;
  const numFrames = Math.floor((maxSamples - win) / hop);
  if (numFrames < 32) return 100;

  const energies = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    let sum = 0;
    for (let i = 0; i < win; i++) {
      const s = samples[start + i];
      sum += s * s;
    }
    energies[f] = Math.sqrt(sum / win);
  }

  // Positive onset flux
  const flux = new Float32Array(numFrames);
  for (let f = 1; f < numFrames; f++) {
    flux[f] = Math.max(0, energies[f] - energies[f - 1]);
  }

  const fps = sampleRate / hop;
  const minLag = Math.max(4, Math.floor((60 / 165) * fps));
  const maxLag = Math.min(Math.floor(numFrames / 2), Math.ceil((60 / 65) * fps));

  let bestLag = Math.round((60 / 100) * fps);
  let bestCorr = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < numFrames - lag; i++) {
      corr += flux[i] * flux[i + lag];
    }
    // Slight preference for mid tempos (85-130 BPM)
    const bpm = (60 * fps) / lag;
    const weight = bpm >= 80 && bpm <= 135 ? 1.12 : 1.0;
    if (corr * weight > bestCorr) {
      bestCorr = corr * weight;
      bestLag = lag;
    }
  }
  return Math.round((60 * fps) / bestLag);
}

// Build 60 templates: Major, Minor, Dom7, Min7, Maj7 for accurate pop & jazz audio detection
function buildAudioChordTemplates() {
  const list = [];
  for (let r = 0; r < 12; r++) {
    const add = (q, pairs, bias = 0) => {
      const vec = new Float32Array(12);
      for (const [iv, w] of pairs) vec[(r + iv) % 12] = w;
      list.push({ root: r, q, vec, norm: Math.hypot(...vec), bias });
    };
    add('',     [[0, 1.0], [4, 0.88], [7, 0.90]], 0.015);
    add('m',    [[0, 1.0], [3, 0.88], [7, 0.90]], 0.015);
    add('7',    [[0, 1.0], [4, 0.85], [7, 0.82], [10, 0.80]], 0.0);
    add('m7',   [[0, 1.0], [3, 0.85], [7, 0.82], [10, 0.80]], 0.0);
    add('maj7', [[0, 1.0], [4, 0.85], [7, 0.82], [11, 0.80]], 0.0);
  }
  return list;
}

const AUDIO_TEMPLATES = buildAudioChordTemplates();

function diatonicBonus(tpl, key) {
  const deg = (tpl.root - key.root + 12) % 12;
  const isMin = tpl.q === 'm' || tpl.q === 'm7';
  const isMaj = tpl.q === '' || tpl.q === 'maj7';
  if (key.mode === 'maj') {
    if (isMaj && (deg === 0 || deg === 5)) return 0.055;
    if ((tpl.q === '' || tpl.q === '7') && deg === 7) return 0.055;
    if (isMin && (deg === 2 || deg === 4 || deg === 9)) return 0.05;
  } else {
    if (isMin && (deg === 0 || deg === 5)) return 0.055;
    if ((isMin || tpl.q === '' || tpl.q === '7') && deg === 7) return 0.05;
    if (isMaj && (deg === 3 || deg === 8 || deg === 10)) return 0.05;
  }
  return 0;
}

// Musical note frequencies from MIDI 40 (E2) to 83 (B5), tracking bass register separately
const NOTE_BANK = [];
for (let m = 40; m <= 83; m++) {
  const weight = m >= 48 && m <= 76 ? 1.0 : 0.72;
  NOTE_BANK.push({ pc: m % 12, isBass: m <= 55, freq: 440 * Math.pow(2, (m - 69) / 12), weight });
}

const HANN_CACHE = new Map();
function getHannWindow(len) {
  let hann = HANN_CACHE.get(len);
  if (!hann) {
    hann = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (len - 1)));
    }
    HANN_CACHE.set(len, hann);
  }
  return hann;
}

export function extractChromaFrame(samples, offset, len, sampleRate, rmsThreshold = 0.008) {
  let energy = 0;
  let count = 0;
  for (let i = 0; i < len; i += 4) {
    const s = samples[offset + i];
    energy += s * s;
    count++;
  }
  const rms = Math.sqrt(energy / Math.max(1, count));
  const chroma = new Float32Array(12);
  const bassChroma = new Float32Array(12);
  let active = false;

  if (rms > rmsThreshold) {
    const hann = getHannWindow(len);
    for (const n of NOTE_BANK) {
      const mag = Math.sqrt(goertzelPower(samples, offset, len, n.freq, sampleRate, hann));
      chroma[n.pc] += mag * n.weight;
      if (n.isBass) bassChroma[n.pc] += mag;
    }
    const norm = Math.hypot(...chroma);
    if (norm > 1e-6) {
      for (let c = 0; c < 12; c++) chroma[c] /= norm;
      active = true;
    }
    const bNorm = Math.hypot(...bassChroma);
    if (bNorm > 1e-6) {
      for (let c = 0; c < 12; c++) bassChroma[c] /= bNorm;
    }
  }

  return { rms, active, chroma, bassChroma };
}

// Viterbi chord sequence decoding + Krumhansl-Schmuckler key estimation over chroma frames
export function analyzeChromaFrames(frames, hopSec = 0.25, duration = null, rmsThreshold = 0.008) {
  const globalChroma = new Float32Array(12);
  let activeFrames = 0;
  for (const fr of frames) {
    if (fr.active || fr.rms > rmsThreshold) {
      for (let c = 0; c < 12; c++) globalChroma[c] += fr.chroma[c];
      activeFrames++;
    }
  }
  if (activeFrames > 0) {
    for (let c = 0; c < 12; c++) globalChroma[c] /= activeFrames;
  }

  const key = estimateKeyFromChroma(globalChroma);
  const flat = useFlats(key.root, key.mode);
  const keyLabel = `${pcName(key.root, flat)} ${key.mode === 'min' ? 'Minor' : 'Major'}`;

  const numTemplates = AUDIO_TEMPLATES.length;
  const T = frames.length;
  if (!T || activeFrames === 0) {
    return { key, keyLabel, segments: [] };
  }

  const totalDur = duration != null ? duration : (frames[T - 1].time + hopSec / 2);
  const dp = Array.from({ length: T }, () => new Float32Array(numTemplates));
  const back = Array.from({ length: T }, () => new Int16Array(numTemplates));
  const switchPenalty = 0.22;

  for (let t = 0; t < T; t++) {
    const fr = frames[t];
    const isActive = fr.active || fr.rms > rmsThreshold;
    for (let k = 0; k < numTemplates; k++) {
      const tpl = AUDIO_TEMPLATES[k];
      let sim = 0;
      if (isActive) {
        for (let c = 0; c < 12; c++) sim += fr.chroma[c] * tpl.vec[c];
        sim = (sim / tpl.norm) + tpl.bias + diatonicBonus(tpl, key) + (fr.bassChroma[tpl.root] * 0.14);
      }

      if (t === 0) {
        dp[t][k] = sim;
        back[t][k] = k;
      } else {
        let bestPrev = 0;
        let bestVal = -Infinity;
        for (let p = 0; p < numTemplates; p++) {
          const val = dp[t - 1][p] - (p === k ? 0 : switchPenalty);
          if (val > bestVal) { bestVal = val; bestPrev = p; }
        }
        dp[t][k] = bestVal + sim;
        back[t][k] = bestPrev;
      }
    }
  }

  // Backtrack best chord sequence
  const path = new Int16Array(T);
  let bestLast = 0;
  for (let k = 1; k < numTemplates; k++) {
    if (dp[T - 1][k] > dp[T - 1][bestLast]) bestLast = k;
  }
  path[T - 1] = bestLast;
  for (let t = T - 2; t >= 0; t--) {
    path[t] = back[t + 1][path[t + 1]];
  }

  // Merge consecutive identical chord frames into clean timed segments
  const rawSegments = [];
  for (let t = 0; t < T; t++) {
    if (!(frames[t].active || frames[t].rms > rmsThreshold)) continue;
    const tpl = AUDIO_TEMPLATES[path[t]];
    const start = Math.max(0, frames[t].time - hopSec / 2);
    const end = Math.min(totalDur, frames[t].time + hopSec / 2);
    const last = rawSegments[rawSegments.length - 1];
    if (last && last.root === tpl.root && last.q === tpl.q && start - last.end <= hopSec * 1.6) {
      last.end = end;
    } else {
      rawSegments.push({ root: tpl.root, q: tpl.q, start, end });
    }
  }

  const segments = rawSegments
    .filter(seg => (seg.end - seg.start) >= 0.45 || rawSegments.length <= 4)
    .map(seg => {
      const symbol = pcName(seg.root, flat) + seg.q;
      const parsed = parseChordSymbol(symbol);
      return {
        ...parsed,
        start: Number(seg.start.toFixed(2)),
        end: Number(seg.end.toFixed(2)),
      };
    });

  return { key, keyLabel, segments };
}

export function analyzePcmAudio(rawMonoSamples, origSampleRate) {
  const { samples, sampleRate } = downsampleMono(rawMonoSamples, origSampleRate, 11025);
  const duration = samples.length / sampleRate;
  const bpm = estimateBpmFromSamples(samples, sampleRate);

  // Waveform peaks for Canvas visualization (180 buckets)
  const peakCount = 180;
  const peaks = new Float32Array(peakCount);
  const bucketSize = Math.max(1, Math.floor(samples.length / peakCount));
  for (let b = 0; b < peakCount; b++) {
    let maxVal = 0;
    const start = b * bucketSize;
    const end = Math.min(samples.length, start + bucketSize);
    for (let i = start; i < end; i++) {
      const v = Math.abs(samples[i]);
      if (v > maxVal) maxVal = v;
    }
    peaks[b] = maxVal;
  }

  // Sliding-window Chromagram (adaptive hop so even 4-min songs run in < 1s)
  const frameLen = 4096;
  const hopSec = duration > 120 ? 0.5 : (duration > 45 ? 0.35 : 0.25);
  const hop = Math.max(1024, Math.floor(sampleRate * hopSec));

  const frames = [];
  for (let offset = 0; offset + frameLen <= samples.length; offset += hop) {
    const time = (offset + frameLen / 2) / sampleRate;
    const fr = extractChromaFrame(samples, offset, frameLen, sampleRate, 0.008);
    frames.push({ time, ...fr });
  }

  const { key, keyLabel, segments } = analyzeChromaFrames(frames, hopSec, duration, 0.008);

  return {
    duration: Number(duration.toFixed(2)),
    bpm,
    key,
    keyLabel,
    peaks: [...peaks],
    segments
  };
}

// Live Microphone Linear-PCM Goertzel + Bass-Weighted Instant Chord Detection
export function detectChordFromPcmFrame(rawSamples, sampleRate, key = null, rmsThreshold = 0.01) {
  const ds = sampleRate > 16000 ? downsampleMono(rawSamples, sampleRate, 11025) : { samples: rawSamples, sampleRate };
  const fr = extractChromaFrame(ds.samples, 0, ds.samples.length, ds.sampleRate, rmsThreshold);
  if (!fr.active) {
    return { chord: null, confidence: 0, rms: fr.rms, active: false, chroma: fr.chroma, bassChroma: fr.bassChroma };
  }

  let best = null;
  let bestScore = -1;
  for (const tpl of AUDIO_TEMPLATES) {
    let sim = 0;
    for (let c = 0; c < 12; c++) sim += fr.chroma[c] * tpl.vec[c];
    sim = (sim / tpl.norm) + tpl.bias + (key ? diatonicBonus(tpl, key) * 0.55 : 0) + (fr.bassChroma[tpl.root] * 0.14);
    if (sim > bestScore) { bestScore = sim; best = tpl; }
  }

  if (!best || bestScore < 0.58) {
    return { chord: null, confidence: Math.max(0, bestScore), rms: fr.rms, active: true, chroma: fr.chroma, bassChroma: fr.bassChroma };
  }

  const flat = key ? useFlats(key.root, key.mode) : [1, 3, 5, 6, 8, 10].includes(best.root);
  const chord = parseChordSymbol(pcName(best.root, flat) + best.q);
  return { chord, confidence: bestScore, rms: fr.rms, active: true, chroma: fr.chroma, bassChroma: fr.bassChroma };
}

// Live Microphone Spectrum → Instant Chord Detection
export function detectChordFromFFT(byteFreqData, sampleRate, fftSize, key = { root: 0, mode: 'maj' }) {
  const chroma = new Float32Array(12);
  const binHz = sampleRate / fftSize;
  let totalEnergy = 0;

  for (let i = 1; i < byteFreqData.length; i++) {
    const freq = i * binHz;
    if (freq < 80 || freq > 1600) continue;
    const mag = byteFreqData[i] / 255;
    if (mag < 0.14) continue;
    const midi = Math.round(69 + 12 * Math.log2(freq / 440));
    const pc = ((midi % 12) + 12) % 12;
    const p = mag * mag;
    chroma[pc] += p;
    totalEnergy += p;
  }

  if (totalEnergy < 0.25) return null;
  const norm = Math.hypot(...chroma);
  if (norm < 1e-6) return null;
  for (let c = 0; c < 12; c++) chroma[c] /= norm;

  let best = null;
  let bestScore = -1;
  for (const tpl of AUDIO_TEMPLATES) {
    let sim = 0;
    for (let c = 0; c < 12; c++) sim += chroma[c] * tpl.vec[c];
    sim = sim / tpl.norm + diatonicBonus(tpl, key) * 0.6;
    if (sim > bestScore) { bestScore = sim; best = tpl; }
  }
  if (!best || bestScore < 0.62) return null;
  const flat = useFlats(key.root, key.mode);
  return parseChordSymbol(pcName(best.root, flat) + best.q);
}

// ============================================================================
// Demo Audio Track Generator (Synthesizes a real multi-chord WAV in memory!)
// Lets users test the real DSP analyzer in 1 click without needing an MP3
// ============================================================================
export function synthesizeProgressionPcm(chordSequence, secondsPerChord = 2.0, sampleRate = 22050) {
  const totalSamples = Math.floor(chordSequence.length * secondsPerChord * sampleRate);
  const samples = new Float32Array(totalSamples);

  chordSequence.forEach((notes, chordIdx) => {
    const startSample = Math.floor(chordIdx * secondsPerChord * sampleRate);
    const segSamples = Math.floor(secondsPerChord * sampleRate);

    for (let i = 0; i < segSamples; i++) {
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.02);
      const decay = Math.exp(-t * 0.85);
      const release = i > segSamples - 1000 ? (segSamples - i) / 1000 : 1;
      const env = attack * decay * release;

      let val = 0;
      for (const midi of notes) {
        const f = 440 * Math.pow(2, (midi - 69) / 12);
        val += Math.sin(2 * Math.PI * f * t) * 0.65;
        val += Math.sin(4 * Math.PI * f * t) * 0.22 * Math.exp(-t * 2.5);
        val += Math.sin(6 * Math.PI * f * t) * 0.08 * Math.exp(-t * 4.0);
      }
      samples[startSample + i] = (val / Math.max(1, notes.length)) * env * 0.75;
    }
  });

  return { samples, sampleRate };
}

export function encodePcmToWavBuffer(samples, sampleRate = 22050) {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  }
  return buffer;
}
