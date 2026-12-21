import { AdaptiveVad, analyzePcmFrame, encodeWavPcm16 } from '../utils/dspMath';
import type { VoiceSettings, VoiceTelemetry } from '../types/interview';

export class AudioEngine extends EventTarget {
  private config: VoiceSettings;
  private vad: AdaptiveVad;
  private audioContext: AudioContext | null = null;
  stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private highpassNode: BiquadFilterNode | null = null;
  private lowpassNode: BiquadFilterNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private fallbackTimer: number | null = null;

  isRunning = false;
  isMuted = false;
  aiSpeaking = false;
  lastMetrics: VoiceTelemetry = {
    dbfs: -90,
    noiseFloorDb: -58,
    triggerDb: -50,
    normalizedLevel: 0,
    isSpeaking: false,
  };

  private freqData: Uint8Array | null = null;
  private preRollFrames: Float32Array[] = [];
  private recordedFrames: Float32Array[] = [];
  private isCapturingSpeech = false;

  constructor(initialConfig: VoiceSettings) {
    super();
    this.config = { ...initialConfig };
    this.vad = new AdaptiveVad({
      sensitivity: initialConfig.sensitivity,
      silenceTimeoutMs: initialConfig.silenceTimeoutMs,
    });
  }

  async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  updateConfig(partial: Partial<VoiceSettings>) {
    Object.assign(this.config, partial);
    this.vad.setConfig({
      sensitivity: this.config.sensitivity,
      silenceTimeoutMs: this.config.silenceTimeoutMs,
    });
    if (this.gainNode && this.audioContext) {
      const target = this.isMuted ? 0 : this.config.micGain;
      this.gainNode.gain.setTargetAtTime(target, this.audioContext.currentTime, 0.02);
    }
    if (partial.voiceBandpass !== undefined && this.isRunning) {
      this._rewireFilterChain();
    }
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted) {
      this.vad.resetSpeech();
      this.isCapturingSpeech = false;
      this.preRollFrames = [];
    }
    if (this.gainNode && this.audioContext) {
      this.gainNode.gain.setTargetAtTime(muted ? 0 : this.config.micGain, this.audioContext.currentTime, 0.015);
    }
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  setAiSpeaking(speaking: boolean) {
    this.aiSpeaking = speaking;
    if (!speaking) this.vad.bargeInAccumMs = 0;
  }

  async start() {
    if (this.isRunning) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires HTTPS or localhost.');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: this.config.echoCancellation,
      noiseSuppression: this.config.noiseSuppression,
      autoGainControl: this.config.autoGainControl,
      channelCount: 1,
    };
    if (this.config.deviceId && this.config.deviceId !== 'default') {
      audioConstraints.deviceId = { exact: this.config.deviceId };
    }

    this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioContext = new AudioCtx({ latencyHint: 'interactive' });
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }

    this.sourceNode = this.audioContext.createMediaStreamSource(this.stream);
    this.gainNode = this.audioContext.createGain();
    this.gainNode.gain.value = this.isMuted ? 0 : this.config.micGain;

    this.highpassNode = this.audioContext.createBiquadFilter();
    this.highpassNode.type = 'highpass';
    this.highpassNode.frequency.value = 240;

    this.lowpassNode = this.audioContext.createBiquadFilter();
    this.lowpassNode.type = 'lowpass';
    this.lowpassNode.frequency.value = 3600;

    this.analyserNode = this.audioContext.createAnalyser();
    this.analyserNode.fftSize = 256;
    this.analyserNode.smoothingTimeConstant = 0.72;
    this.freqData = new Uint8Array(this.analyserNode.frequencyBinCount);

    this._rewireFilterChain();

    let workletLoaded = false;
    if (this.audioContext.audioWorklet) {
      try {
        await this.audioContext.audioWorklet.addModule('/vad-processor.js');
        this.workletNode = new AudioWorkletNode(this.audioContext, 'vad-audio-processor');
        this.workletNode.port.onmessage = (e) => this._handleAudioMetrics(e.data);
        this.analyserNode.connect(this.workletNode);
        workletLoaded = true;
      } catch {
        // Fallback below
      }
    }

    if (!workletLoaded) {
      const buf = new Float32Array(1024);
      this.fallbackTimer = window.setInterval(() => {
        if (!this.isRunning || !this.analyserNode) return;
        this.analyserNode.getFloatTimeDomainData(buf);
        const m = analyzePcmFrame(buf);
        this._handleAudioMetrics({ dbfs: m.dbfs, zcr: m.zcr, frameMs: 25 });
      }, 25);
    }

    this.isRunning = true;
    this.calibrateNoiseFloor(450).catch(() => {});
  }

  private _rewireFilterChain() {
    if (!this.sourceNode || !this.gainNode || !this.analyserNode || !this.highpassNode || !this.lowpassNode) return;
    try {
      this.sourceNode.disconnect();
      this.gainNode.disconnect();
      this.highpassNode.disconnect();
      this.lowpassNode.disconnect();
    } catch {
      // Ignore
    }
    this.sourceNode.connect(this.gainNode);
    if (this.config.voiceBandpass) {
      this.gainNode.connect(this.highpassNode);
      this.highpassNode.connect(this.lowpassNode);
      this.lowpassNode.connect(this.analyserNode);
    } else {
      this.gainNode.connect(this.analyserNode);
    }
    if (this.workletNode) {
      try {
        this.analyserNode.disconnect(this.workletNode);
      } catch {
        // Ignore
      }
      this.analyserNode.connect(this.workletNode);
    }
  }

  private _handleAudioMetrics({
    dbfs,
    zcr,
    frameMs,
    samples,
  }: {
    dbfs: number;
    zcr: number;
    frameMs: number;
    samples?: Float32Array;
  }) {
    if (this.isMuted) {
      this.lastMetrics = { ...this.lastMetrics, dbfs: -90, normalizedLevel: 0, isSpeaking: false };
      this.dispatchEvent(new CustomEvent('metrics', { detail: this.lastMetrics }));
      return;
    }

    const result = this.vad.processFrame({
      dbfs,
      zcr,
      nowMs: performance.now(),
      frameMs,
      aiSpeaking: this.aiSpeaking && this.config.bargeInEnabled,
    });

    if (samples && samples.length > 0) {
      if (result.event === 'speech_start' || result.event === 'barge_in') {
        this.isCapturingSpeech = true;
        this.recordedFrames = [...this.preRollFrames, samples];
        this.preRollFrames = [];
      } else if (this.isCapturingSpeech) {
        if (this.recordedFrames.length < 1875) this.recordedFrames.push(samples);
        if (result.event === 'speech_end') this.isCapturingSpeech = false;
      } else {
        this.preRollFrames.push(samples);
        if (this.preRollFrames.length > 26) this.preRollFrames.shift();
      }
    }

    this.lastMetrics = result;
    this.dispatchEvent(new CustomEvent('metrics', { detail: result }));

    if (result.event === 'barge_in') this.dispatchEvent(new CustomEvent('bargein'));
    else if (result.event === 'speech_start') this.dispatchEvent(new CustomEvent('speechstart'));
    else if (result.event === 'speech_end') this.dispatchEvent(new CustomEvent('speechend'));
  }

  consumeCapturedWav(): Uint8Array | null {
    this.isCapturingSpeech = false;
    const frames = this.recordedFrames;
    this.recordedFrames = [];
    if (!frames || frames.length < 6) return null;
    let total = 0;
    for (const f of frames) total += f.length;
    const merged = new Float32Array(total);
    let offset = 0;
    for (const f of frames) {
      merged.set(f, offset);
      offset += f.length;
    }
    return encodeWavPcm16(merged, this.audioContext?.sampleRate || 48000, 16000);
  }

  clearCapturedAudio() {
    this.isCapturingSpeech = false;
    this.recordedFrames = [];
  }

  async calibrateNoiseFloor(durationMs = 1200): Promise<number | null> {
    if (!this.isRunning) return null;
    this.vad.startCalibration();
    await new Promise((r) => window.setTimeout(r, durationMs));
    return this.vad.finishCalibration();
  }

  getVisualizerSpectrum(): Uint8Array | null {
    if (!this.analyserNode || !this.freqData || !this.isRunning || this.isMuted) return null;
    this.analyserNode.getByteFrequencyData(this.freqData as Uint8Array<ArrayBuffer>);
    return this.freqData;
  }

  async stop() {
    this.isRunning = false;
    this.vad.resetSpeech();
    if (this.fallbackTimer) {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // Ignore
      }
      this.workletNode = null;
    }
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
    }
    if (this.audioContext) {
      await this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }
}
