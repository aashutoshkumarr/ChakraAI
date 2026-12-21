import { analyzePcmFrame } from './dsp-math.js';

/**
 * AudioWorkletProcessor running on the dedicated Web Audio rendering thread.
 * Accumulates 128-sample render quanta into ~16ms frames and posts RMS/dBFS/ZCR
 * telemetry plus the PCM frame to the main thread for ultra-low-latency VAD & capture.
 */
class VadAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(768); // ~16ms @ 48kHz
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) {
      return true;
    }

    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.offset++] = channel[i];
      if (this.offset >= this.buffer.length) {
        const metrics = analyzePcmFrame(this.buffer);
        const pcmCopy = new Float32Array(this.buffer);
        this.port.postMessage(
          {
            rms: metrics.rms,
            peak: metrics.peak,
            dbfs: metrics.dbfs,
            zcr: metrics.zcr,
            frameMs: (this.buffer.length / sampleRate) * 1000,
            samples: pcmCopy,
          },
          [pcmCopy.buffer]
        );
        this.offset = 0;
      }
    }

    return true;
  }
}

registerProcessor('vad-audio-processor', VadAudioProcessor);
