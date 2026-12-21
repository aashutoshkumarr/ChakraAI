class VadAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(768);
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) return true;

    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.offset++] = channel[i];
      if (this.offset >= this.buffer.length) {
        let sumSq = 0;
        let peak = 0;
        let crossings = 0;
        let prev = this.buffer[0];
        const len = this.buffer.length;
        for (let j = 0; j < len; j++) {
          const s = this.buffer[j];
          const abs = s < 0 ? -s : s;
          if (abs > peak) peak = abs;
          sumSq += s * s;
          if (j > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) crossings++;
          prev = s;
        }
        const rms = Math.sqrt(sumSq / len);
        const dbfs = rms <= 1e-5 ? -90 : Math.max(-90, Math.min(0, 20 * Math.log10(rms)));
        const zcr = crossings / (len - 1);
        const pcmCopy = new Float32Array(this.buffer);
        this.port.postMessage(
          { rms, peak, dbfs, zcr, frameMs: (len / sampleRate) * 1000, samples: pcmCopy },
          [pcmCopy.buffer]
        );
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('vad-audio-processor', VadAudioProcessor);
