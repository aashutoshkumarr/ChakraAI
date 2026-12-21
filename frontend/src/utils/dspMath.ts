export const MIN_DBFS = -90;
export const MAX_DBFS = 0;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function linearToDbfs(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 1e-5) return MIN_DBFS;
  return clamp(20 * Math.log10(rms), MIN_DBFS, MAX_DBFS);
}

export function analyzePcmFrame(samples: Float32Array) {
  const len = samples.length;
  if (!len) return { rms: 0, peak: 0, dbfs: MIN_DBFS, zcr: 0 };

  let sumSq = 0;
  let peak = 0;
  let crossings = 0;
  let prev = samples[0];

  for (let i = 0; i < len; i++) {
    const s = samples[i];
    const abs = s < 0 ? -s : s;
    if (abs > peak) peak = abs;
    sumSq += s * s;
    if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) crossings++;
    prev = s;
  }

  const rms = Math.sqrt(sumSq / len);
  return {
    rms,
    peak,
    dbfs: linearToDbfs(rms),
    zcr: len > 1 ? crossings / (len - 1) : 0,
  };
}

export function sensitivityToThresholds(sensitivity: number) {
  const s = clamp(Number.isFinite(sensitivity) ? sensitivity : 78, 0, 100);
  const snrMarginDb = 22 - (s / 100) * 18.5;
  const minAbsoluteDb = -38 - (s / 100) * 24;
  return { snrMarginDb, minAbsoluteDb };
}

export function encodeWavPcm16(
  samples: Float32Array,
  inputSampleRate = 48000,
  targetSampleRate = 16000
): Uint8Array {
  const ratio = inputSampleRate > targetSampleRate ? inputSampleRate / targetSampleRate : 1;
  const outRate = ratio > 1 ? targetSampleRate : inputSampleRate;
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  const buffer = new ArrayBuffer(44 + outLen * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + outLen * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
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

export class AdaptiveVad {
  sensitivity: number;
  silenceTimeoutMs: number;
  onsetHoldMs: number;
  bargeInHoldMs: number;
  bargeInExtraMarginDb: number;
  maxUtteranceMs: number;
  noiseFloorDb: number;
  isSpeaking = false;
  speechStartTimeMs = 0;
  lastSpeechTimeMs = 0;
  onsetAccumMs = 0;
  bargeInAccumMs = 0;
  private _recentMinDb = 0;
  private _recentMinWindowStartMs = 0;
  calibrating = false;
  calibrationSamples: number[] = [];

  constructor(options: Partial<AdaptiveVad> = {}) {
    this.sensitivity = options.sensitivity ?? 78;
    this.silenceTimeoutMs = options.silenceTimeoutMs ?? 850;
    this.onsetHoldMs = options.onsetHoldMs ?? 45;
    this.bargeInHoldMs = options.bargeInHoldMs ?? 120;
    this.bargeInExtraMarginDb = options.bargeInExtraMarginDb ?? 3.5;
    this.maxUtteranceMs = options.maxUtteranceMs ?? 15000;
    this.noiseFloorDb = options.noiseFloorDb ?? -58;
  }

  setConfig(opts: { sensitivity?: number; silenceTimeoutMs?: number }) {
    if (opts.sensitivity !== undefined) this.sensitivity = clamp(opts.sensitivity, 0, 100);
    if (opts.silenceTimeoutMs !== undefined) this.silenceTimeoutMs = clamp(opts.silenceTimeoutMs, 250, 3000);
  }

  startCalibration() {
    this.calibrating = true;
    this.calibrationSamples = [];
  }

  finishCalibration(): number {
    this.calibrating = false;
    if (this.calibrationSamples.length > 0) {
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
    this._recentMinWindowStartMs = 0;
  }

  getThresholds(aiSpeaking = false) {
    const { snrMarginDb, minAbsoluteDb } = sensitivityToThresholds(this.sensitivity);
    const baseTriggerDb = Math.max(this.noiseFloorDb + snrMarginDb, minAbsoluteDb);
    const triggerDb = aiSpeaking ? baseTriggerDb + this.bargeInExtraMarginDb : baseTriggerDb;
    return { triggerDb, releaseDb: triggerDb - 3.5 };
  }

  processFrame({
    dbfs,
    zcr = 0.1,
    nowMs,
    frameMs = 20,
    aiSpeaking = false,
  }: {
    dbfs: number;
    zcr?: number;
    nowMs: number;
    frameMs?: number;
    aiSpeaking?: boolean;
  }) {
    if (this.calibrating) this.calibrationSamples.push(dbfs);

    const { triggerDb, releaseDb } = this.getThresholds(aiSpeaking);
    const speechLikeZcr = zcr >= 0.002 && zcr <= 0.78;
    const aboveTrigger = dbfs >= triggerDb && speechLikeZcr;
    const aboveRelease = dbfs >= releaseDb && speechLikeZcr;

    let event: 'speech_start' | 'speech_end' | 'barge_in' | null = null;

    if (!this.isSpeaking && !aiSpeaking && !aboveTrigger) {
      const alpha = dbfs < this.noiseFloorDb ? 0.08 : 0.015;
      this.noiseFloorDb = clamp(this.noiseFloorDb * (1 - alpha) + dbfs * alpha, -82, -24);
    } else if (this.isSpeaking && !aiSpeaking) {
      if (!this._recentMinWindowStartMs || dbfs < this._recentMinDb) {
        this._recentMinDb = dbfs;
      }
      if (!this._recentMinWindowStartMs) {
        this._recentMinWindowStartMs = nowMs;
      } else if (nowMs - this._recentMinWindowStartMs >= 2200) {
        if (this._recentMinDb > this.noiseFloorDb + 2) {
          this.noiseFloorDb = clamp(this.noiseFloorDb * 0.7 + this._recentMinDb * 0.3, -82, -24);
        }
        this._recentMinDb = dbfs;
        this._recentMinWindowStartMs = nowMs;
      }
    }

    if (aiSpeaking) {
      if (aboveTrigger) {
        const weight = dbfs >= triggerDb + 5 ? 1.6 : 1.0;
        this.bargeInAccumMs += frameMs * weight;
        if (this.bargeInAccumMs >= this.bargeInHoldMs) {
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

    return {
      event,
      isSpeaking: this.isSpeaking,
      dbfs,
      noiseFloorDb: this.noiseFloorDb,
      triggerDb,
      normalizedLevel: clamp((dbfs - this.noiseFloorDb) / 38, 0, 1),
    };
  }
}
