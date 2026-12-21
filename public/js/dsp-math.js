/**
 * Pure DSP & Adaptive Voice Activity Detection (VAD) helpers.
 * Shared across the AudioWorklet thread, main thread fallback, and unit tests.
 */

export const MIN_DBFS = -90;
export const MAX_DBFS = 0;

/**
 * Clamp a numeric value between min and max.
 */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Convert linear RMS amplitude (0..1+) to dBFS in [-90, 0].
 */
export function linearToDbfs(rms) {
  if (!Number.isFinite(rms) || rms <= 1e-5) {
    return MIN_DBFS;
  }
  const db = 20 * Math.log10(rms);
  return clamp(db, MIN_DBFS, MAX_DBFS);
}

/**
 * Compute RMS and zero-crossing rate from a Float32Array PCM frame.
 */
export function analyzePcmFrame(samples) {
  const len = samples.length;
  if (!len) {
    return { rms: 0, peak: 0, dbfs: MIN_DBFS, zcr: 0 };
  }

  let sumSq = 0;
  let peak = 0;
  let crossings = 0;
  let prev = samples[0];

  for (let i = 0; i < len; i++) {
    const s = samples[i];
    const abs = s < 0 ? -s : s;
    if (abs > peak) peak = abs;
    sumSq += s * s;
    if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) {
      crossings++;
    }
    prev = s;
  }

  const rms = Math.sqrt(sumSq / len);
  const zcr = len > 1 ? crossings / (len - 1) : 0;
  return {
    rms,
    peak,
    dbfs: linearToDbfs(rms),
    zcr,
  };
}

/**
 * Map UI sensitivity (0..100) to SNR margin (dB above adaptive noise floor)
 * and absolute minimum speech floor (dBFS).
 * Higher sensitivity => smaller margin => picks up softer speech faster.
 */
export function sensitivityToThresholds(sensitivity) {
  const s = clamp(Number.isFinite(sensitivity) ? sensitivity : 78, 0, 100);
  // 100 => +3.5 dB SNR margin; 78 => +7.2 dB; 50 => +12.0 dB; 0 => +22.0 dB
  const snrMarginDb = 22 - (s / 100) * 18.5;
  // Absolute minimum trigger dBFS even in dead-silent rooms
  const minAbsoluteDb = -38 - (s / 100) * 24; // 100 => -62 dBFS, 0 => -38 dBFS
  return { snrMarginDb, minAbsoluteDb };
}

/**
 * Downsample mono Float32 PCM samples to targetRate (default 16000 Hz) and encode as 16-bit PCM WAV.
 * Returns a Uint8Array containing the complete RIFF/WAVE file.
 */
export function encodeWavPcm16(samples, inputSampleRate = 48000, targetSampleRate = 16000) {
  const ratio = inputSampleRate > targetSampleRate ? inputSampleRate / targetSampleRate : 1;
  const outRate = ratio > 1 ? targetSampleRate : inputSampleRate;
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  const buffer = new ArrayBuffer(44 + outLen * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + outLen * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, outLen * 2, true);

  let offset = 44;
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += samples[j];
      count++;
    }
    const sample = clamp(count > 0 ? sum / count : samples[start] || 0, -1, 1);
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Adaptive Voice Activity Detector with hysteresis, hangover timer, and barge-in awareness.
 */
export class AdaptiveVad {
  constructor(options = {}) {
    this.sensitivity = options.sensitivity ?? 78; // 0..100
    this.silenceTimeoutMs = options.silenceTimeoutMs ?? 850;
    this.onsetHoldMs = options.onsetHoldMs ?? 45;
    this.bargeInHoldMs = options.bargeInHoldMs ?? 120;
    this.bargeInExtraMarginDb = options.bargeInExtraMarginDb ?? 3.5;

    this.noiseFloorDb = options.initialNoiseFloorDb ?? -58;
    this.isSpeaking = false;
    this.speechStartTimeMs = 0;
    this.lastSpeechTimeMs = 0;
    this.onsetAccumMs = 0;
    this.bargeInAccumMs = 0;
    this.maxUtteranceMs = options.maxUtteranceMs ?? 15000;
    this._recentMinDb = 0;
    this._recentMinWindowStartMs = 0;
    this.calibrating = false;
    this.calibrationSamples = [];
  }

  setConfig({ sensitivity, silenceTimeoutMs, onsetHoldMs, bargeInHoldMs, bargeInExtraMarginDb } = {}) {
    if (sensitivity !== undefined) this.sensitivity = clamp(sensitivity, 0, 100);
    if (silenceTimeoutMs !== undefined) this.silenceTimeoutMs = clamp(silenceTimeoutMs, 250, 3000);
    if (onsetHoldMs !== undefined) this.onsetHoldMs = clamp(onsetHoldMs, 15, 300);
    if (bargeInHoldMs !== undefined) this.bargeInHoldMs = clamp(bargeInHoldMs, 40, 600);
    if (bargeInExtraMarginDb !== undefined) this.bargeInExtraMarginDb = clamp(bargeInExtraMarginDb, 0, 15);
  }

  startCalibration() {
    this.calibrating = true;
    this.calibrationSamples = [];
  }

  finishCalibration() {
    this.calibrating = false;
    if (this.calibrationSamples.length > 0) {
      // Use 65th percentile of ambient samples as stable noise floor
      const sorted = [...this.calibrationSamples].sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.65));
      this.noiseFloorDb = clamp(sorted[idx], -82, -24);
    }
    this.calibrationSamples = [];
    return this.noiseFloorDb;
  }

  resetSpeech() {
    this.isSpeaking = false;
    this.onsetAccumMs = 0;
    this.bargeInAccumMs = 0;
    this.speechStartTimeMs = 0;
    this.lastSpeechTimeMs = 0;
  }

  getThresholds(aiSpeaking = false) {
    const { snrMarginDb, minAbsoluteDb } = sensitivityToThresholds(this.sensitivity);
    const adaptiveTrigger = this.noiseFloorDb + snrMarginDb;
    const baseTriggerDb = Math.max(adaptiveTrigger, minAbsoluteDb);
    const triggerDb = aiSpeaking ? baseTriggerDb + this.bargeInExtraMarginDb : baseTriggerDb;
    const releaseDb = triggerDb - 3.5; // Hysteresis keeps trailing syllables intact
    return { triggerDb, releaseDb, snrMarginDb, minAbsoluteDb };
  }

  /**
   * Process one audio frame.
   * @param {object} frame - { dbfs, zcr, nowMs, frameMs, aiSpeaking }
   * @returns {object} state & transition events
   */
  processFrame({ dbfs, zcr = 0.1, nowMs, frameMs = 20, aiSpeaking = false }) {
    if (this.calibrating) {
      this.calibrationSamples.push(dbfs);
    }

    const { triggerDb, releaseDb } = this.getThresholds(aiSpeaking);
    const speechLikeZcr = zcr >= 0.002 && zcr <= 0.78;
    const aboveTrigger = dbfs >= triggerDb && speechLikeZcr;
    const aboveRelease = dbfs >= releaseDb && speechLikeZcr;

    let event = null;
    let bargeInTriggered = false;

    // Adapt noise floor when idle, and also guard against steady background noise latching speech open
    if (!this.isSpeaking && !aiSpeaking && !aboveTrigger) {
      const alpha = dbfs < this.noiseFloorDb ? 0.08 : 0.015;
      this.noiseFloorDb = clamp(
        this.noiseFloorDb * (1 - alpha) + dbfs * alpha,
        -82,
        -24
      );
    } else if (this.isSpeaking && !aiSpeaking) {
      if (!this._recentMinWindowStartMs || dbfs < this._recentMinDb) {
        this._recentMinDb = dbfs;
      }
      if (!this._recentMinWindowStartMs) {
        this._recentMinWindowStartMs = nowMs;
      } else if (nowMs - this._recentMinWindowStartMs >= 2200) {
        // If even the quietest moment over 2.2s is elevated, steady ambient noise rose
        if (this._recentMinDb > this.noiseFloorDb + 2) {
          this.noiseFloorDb = clamp(
            this.noiseFloorDb * 0.7 + this._recentMinDb * 0.3,
            -82,
            -24
          );
        }
        this._recentMinDb = dbfs;
        this._recentMinWindowStartMs = nowMs;
      }
    }

    if (aiSpeaking) {
      // Barge-in detector: catches deliberate speech interrupting the AI
      if (aboveTrigger) {
        const weight = dbfs >= triggerDb + 5 ? 1.6 : 1.0;
        this.bargeInAccumMs += frameMs * weight;
        if (this.bargeInAccumMs >= this.bargeInHoldMs) {
          bargeInTriggered = true;
          this.isSpeaking = true;
          this.speechStartTimeMs = nowMs;
          this.lastSpeechTimeMs = nowMs;
          this.onsetAccumMs = 0;
          this.bargeInAccumMs = 0;
          event = 'barge_in';
        }
      } else {
        this.bargeInAccumMs = Math.max(0, this.bargeInAccumMs - frameMs * 0.75);
      }
    } else if (!this.isSpeaking) {
      if (aboveTrigger) {
        // Strong speech triggers faster
        const weight = dbfs >= triggerDb + 6 ? 2.0 : 1.0;
        this.onsetAccumMs += frameMs * weight;
        if (this.onsetAccumMs >= this.onsetHoldMs) {
          this.isSpeaking = true;
          this.speechStartTimeMs = nowMs;
          this.lastSpeechTimeMs = nowMs;
          this.onsetAccumMs = 0;
          event = 'speech_start';
        }
      } else {
        this.onsetAccumMs = Math.max(0, this.onsetAccumMs - frameMs * 0.8);
      }
    } else {
      // Currently speaking: hold through short pauses (hangover), with max utterance safety cap
      if (aboveRelease && nowMs - this.speechStartTimeMs < this.maxUtteranceMs) {
        this.lastSpeechTimeMs = nowMs;
      } else if (
        nowMs - this.lastSpeechTimeMs >= this.silenceTimeoutMs ||
        nowMs - this.speechStartTimeMs >= this.maxUtteranceMs
      ) {
        this.isSpeaking = false;
        this.onsetAccumMs = 0;
        this._recentMinWindowStartMs = 0;
        event = 'speech_end';
      }
    }

    // Normalized energy level [0..1] relative to noise floor -> active speech range
    const dynamicSpan = 38;
    const normalizedLevel = clamp((dbfs - this.noiseFloorDb) / dynamicSpan, 0, 1);

    return {
      event,
      bargeInTriggered,
      isSpeaking: this.isSpeaking,
      dbfs,
      noiseFloorDb: this.noiseFloorDb,
      triggerDb,
      releaseDb,
      normalizedLevel,
      aboveTrigger,
    };
  }
}
