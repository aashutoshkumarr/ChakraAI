import { AdaptiveVad, analyzePcmFrame, encodeWavPcm16 } from './dsp-math.js';

/**
 * High-sensitivity Web Audio capture & DSP pipeline.
 * Routes mic -> preamp GainNode -> optional voice bandpass (250Hz-3600Hz) -> Analyser & AudioWorklet VAD.
 */
export class AudioEngine extends EventTarget {
  constructor(initialConfig = {}) {
    super();
    this.config = {
      deviceId: initialConfig.deviceId || 'default',
      micGain: initialConfig.micGain ?? 1.4,
      sensitivity: initialConfig.sensitivity ?? 78,
      silenceTimeoutMs: initialConfig.silenceTimeoutMs ?? 850,
      voiceBandpass: initialConfig.voiceBandpass ?? true,
      echoCancellation: initialConfig.echoCancellation ?? true,
      noiseSuppression: initialConfig.noiseSuppression ?? true,
      autoGainControl: initialConfig.autoGainControl ?? true,
      bargeInEnabled: initialConfig.bargeInEnabled ?? true,
    };

    this.vad = new AdaptiveVad({
      sensitivity: this.config.sensitivity,
      silenceTimeoutMs: this.config.silenceTimeoutMs,
    });

    this.audioContext = null;
    this.stream = null;
    this.sourceNode = null;
    this.gainNode = null;
    this.highpassNode = null;
    this.lowpassNode = null;
    this.analyserNode = null;
    this.workletNode = null;
    this.fallbackTimer = null;

    this.isRunning = false;
    this.isMuted = false;
    this.aiSpeaking = false;
    this.lastMetrics = {
      dbfs: -90,
      noiseFloorDb: -62,
      triggerDb: -54,
      normalizedLevel: 0,
      isSpeaking: false,
    };

    this.freqData = null;
    this.timeData = null;

    // Pre-roll ring buffer (~400ms) + active speech PCM recording for zero-clipping STT
    this.preRollFrames = [];
    this.maxPreRollFrames = 26;
    this.recordedFrames = [];
    this.maxRecordedFrames = 1875; // ~30s @ 16ms/frame
    this.isCapturingSpeech = false;
  }

  async listInputDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  updateConfig(partial) {
    Object.assign(this.config, partial);
    this.vad.setConfig({
      sensitivity: this.config.sensitivity,
      silenceTimeoutMs: this.config.silenceTimeoutMs,
    });

    if (this.gainNode && this.audioContext) {
      const targetGain = this.isMuted ? 0 : this.config.micGain;
      this.gainNode.gain.setTargetAtTime(targetGain, this.audioContext.currentTime, 0.02);
    }

    if (partial.voiceBandpass !== undefined && this.isRunning) {
      this._rewireFilterChain();
    }
  }

  setMuted(muted) {
    this.isMuted = Boolean(muted);
    if (this.isMuted) {
      this.vad.resetSpeech();
      this.isCapturingSpeech = false;
      this.preRollFrames = [];
    }
    if (this.gainNode && this.audioContext) {
      const targetGain = this.isMuted ? 0 : this.config.micGain;
      this.gainNode.gain.setTargetAtTime(targetGain, this.audioContext.currentTime, 0.015);
    }
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !this.isMuted;
      }
    }
  }

  setAiSpeaking(speaking) {
    this.aiSpeaking = Boolean(speaking);
    if (!this.aiSpeaking) {
      this.vad.bargeInAccumMs = 0;
    }
  }

  async start() {
    if (this.isRunning) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires a modern browser over HTTPS or localhost.');
    }

    const audioConstraints = {
      echoCancellation: this.config.echoCancellation,
      noiseSuppression: this.config.noiseSuppression,
      autoGainControl: this.config.autoGainControl,
      channelCount: 1,
    };
    if (this.config.deviceId && this.config.deviceId !== 'default') {
      audioConstraints.deviceId = { exact: this.config.deviceId };
    }

    this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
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
    this.highpassNode.Q.value = 0.7;

    this.lowpassNode = this.audioContext.createBiquadFilter();
    this.lowpassNode.type = 'lowpass';
    this.lowpassNode.frequency.value = 3600;
    this.lowpassNode.Q.value = 0.7;

    this.analyserNode = this.audioContext.createAnalyser();
    this.analyserNode.fftSize = 256;
    this.analyserNode.smoothingTimeConstant = 0.72;
    this.freqData = new Uint8Array(this.analyserNode.frequencyBinCount);
    this.timeData = new Float32Array(this.analyserNode.fftSize);

    this._rewireFilterChain();

    let workletLoaded = false;
    if (this.audioContext.audioWorklet) {
      try {
        await this.audioContext.audioWorklet.addModule('/js/vad-processor.js');
        this.workletNode = new AudioWorkletNode(this.audioContext, 'vad-audio-processor');
        this.workletNode.port.onmessage = (e) => {
          this._handleAudioMetrics(e.data);
        };
        this.analyserNode.connect(this.workletNode);
        workletLoaded = true;
      } catch (err) {
        console.warn('AudioWorklet unavailable, falling back to AnalyserNode VAD:', err);
      }
    }

    if (!workletLoaded) {
      this._startFallbackLoop();
    }

    this.isRunning = true;
    // Quick 450ms ambient calibration on startup so steady laptop-mic noise doesn't latch VAD open
    this.calibrateNoiseFloor(450).catch(() => {});
    this.dispatchEvent(new CustomEvent('started'));
  }

  _rewireFilterChain() {
    if (!this.sourceNode || !this.gainNode || !this.analyserNode) return;
    try {
      this.sourceNode.disconnect();
      this.gainNode.disconnect();
      this.highpassNode.disconnect();
      this.lowpassNode.disconnect();
    } catch {
      // Ignore disconnect errors on initial wire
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

  _startFallbackLoop() {
    const buf = new Float32Array(1024);
    this.fallbackTimer = window.setInterval(() => {
      if (!this.isRunning || !this.analyserNode) return;
      this.analyserNode.getFloatTimeDomainData(buf);
      const metrics = analyzePcmFrame(buf);
      this._handleAudioMetrics({ ...metrics, frameMs: 25 });
    }, 25);
  }

  _handleAudioMetrics({ dbfs, zcr, frameMs, samples }) {
    if (this.isMuted) {
      this.lastMetrics = {
        ...this.lastMetrics,
        dbfs: -90,
        normalizedLevel: 0,
        isSpeaking: false,
      };
      this.dispatchEvent(new CustomEvent('metrics', { detail: this.lastMetrics }));
      return;
    }

    const aiBlocking = this.aiSpeaking && this.config.bargeInEnabled;
    const result = this.vad.processFrame({
      dbfs,
      zcr,
      nowMs: performance.now(),
      frameMs,
      aiSpeaking: aiBlocking,
    });

    if (samples && samples.length > 0) {
      if (result.event === 'speech_start' || result.event === 'barge_in') {
        this.isCapturingSpeech = true;
        this.recordedFrames = [...this.preRollFrames, samples];
        this.preRollFrames = [];
      } else if (this.isCapturingSpeech) {
        if (this.recordedFrames.length < this.maxRecordedFrames) {
          this.recordedFrames.push(samples);
        }
        if (result.event === 'speech_end') {
          this.isCapturingSpeech = false;
        }
      } else {
        this.preRollFrames.push(samples);
        if (this.preRollFrames.length > this.maxPreRollFrames) {
          this.preRollFrames.shift();
        }
      }
    }

    this.lastMetrics = result;
    this.dispatchEvent(new CustomEvent('metrics', { detail: result }));

    if (result.event === 'barge_in') {
      this.dispatchEvent(new CustomEvent('bargein', { detail: result }));
    } else if (result.event === 'speech_start') {
      this.dispatchEvent(new CustomEvent('speechstart', { detail: result }));
    } else if (result.event === 'speech_end') {
      this.dispatchEvent(new CustomEvent('speechend', { detail: result }));
    }
  }

  /**
   * Concatenates captured speech frames into a 16kHz 16-bit PCM WAV buffer and clears recording state.
   */
  consumeCapturedWav() {
    this.isCapturingSpeech = false;
    const frames = this.recordedFrames;
    this.recordedFrames = [];
    if (!frames || frames.length < 6) {
      return null; // Too short (< ~100ms)
    }

    let totalLen = 0;
    for (const f of frames) totalLen += f.length;
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const f of frames) {
      merged.set(f, offset);
      offset += f.length;
    }

    const inputRate = this.audioContext?.sampleRate || 48000;
    return encodeWavPcm16(merged, inputRate, 16000);
  }

  clearCapturedAudio() {
    this.isCapturingSpeech = false;
    this.recordedFrames = [];
  }

  async calibrateNoiseFloor(durationMs = 1200) {
    if (!this.isRunning) return null;
    this.vad.startCalibration();
    await new Promise((resolve) => window.setTimeout(resolve, durationMs));
    const floor = this.vad.finishCalibration();
    this.dispatchEvent(new CustomEvent('calibrated', { detail: { noiseFloorDb: floor } }));
    return floor;
  }

  getVisualizerSpectrum() {
    if (!this.analyserNode || !this.freqData || !this.isRunning || this.isMuted) {
      return null;
    }
    this.analyserNode.getByteFrequencyData(this.freqData);
    return this.freqData;
  }

  async restart() {
    await this.stop();
    await this.start();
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
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioContext) {
      try {
        await this.audioContext.close();
      } catch {
        // Ignore
      }
      this.audioContext = null;
    }
    this.sourceNode = null;
    this.gainNode = null;
    this.highpassNode = null;
    this.lowpassNode = null;
    this.analyserNode = null;
    this.dispatchEvent(new CustomEvent('stopped'));
  }
}
