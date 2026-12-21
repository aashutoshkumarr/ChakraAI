/**
 * Speech-to-Text (STT) and chunked Text-to-Speech (TTS) engines.
 * Coordinates with AudioEngine's high-sensitivity VAD for instant barge-in and snappy turn-taking.
 */

export function splitIntoSpeakableChunks(text) {
  const cleaned = String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted for voice. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  // Split on sentence boundaries while keeping chunks reasonable for smooth TTS streaming
  const rawSentences = cleaned.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [cleaned];
  const chunks = [];
  let current = '';

  for (const sentence of rawSentences) {
    const s = sentence.trim();
    if (!s) continue;
    if (current && current.length + s.length + 1 > 180) {
      chunks.push(current);
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current) {
    chunks.push(current);
  }
  return chunks;
}

export class SpeechRecognitionEngine extends EventTarget {
  constructor({ lang = 'en-US' } = {}) {
    super();
    this.lang = lang;
    this.RecognitionClass = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    this.recognition = null;
    this.shouldRun = false;
    this.isListening = false;
    this.pausedForAi = false;

    this.finalBuffer = '';
    this.interimBuffer = '';
    this.restartTimer = null;
    this.lastError = null;
  }

  get isSupported() {
    return Boolean(this.RecognitionClass);
  }

  setLanguage(lang) {
    this.lang = lang || 'en-US';
    if (this.recognition) {
      this.recognition.lang = this.lang;
    }
  }

  setPausedForAi(paused) {
    this.pausedForAi = Boolean(paused);
  }

  start() {
    if (!this.isSupported) {
      this.dispatchEvent(
        new CustomEvent('unsupported', {
          detail: { message: 'SpeechRecognition API not supported in this browser. Use Chrome or Edge, or type below.' },
        })
      );
      return false;
    }

    this.shouldRun = true;
    this._launchInstance();
    return true;
  }

  stop() {
    this.shouldRun = false;
    this.finalBuffer = '';
    this.interimBuffer = '';
    if (this.restartTimer) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
    this.isListening = false;
  }

  /**
   * Consume accumulated transcript (used when VAD fires fast speech_end).
   */
  flushTranscript() {
    const combined = `${this.finalBuffer} ${this.interimBuffer}`.trim();
    this.finalBuffer = '';
    this.interimBuffer = '';
    if (combined) {
      // Restart STT cleanly so the interim phrase doesn't get re-emitted
      if (this.shouldRun && this.recognition) {
        try {
          this.recognition.abort();
        } catch {
          // Ignore
        }
      }
    }
    return combined;
  }

  clearBuffers() {
    this.finalBuffer = '';
    this.interimBuffer = '';
  }

  _launchInstance() {
    if (!this.shouldRun || !this.RecognitionClass) return;
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {
        // Ignore
      }
    }

    const rec = new this.RecognitionClass();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.isListening = true;
      this.lastError = null;
      this.dispatchEvent(new CustomEvent('listening'));
    };

    rec.onresult = (event) => {
      if (this.pausedForAi) {
        return;
      }

      let newlyFinal = '';
      let interim = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) {
          newlyFinal += `${transcript} `;
        } else {
          interim += transcript;
        }
      }

      if (newlyFinal.trim()) {
        this.finalBuffer = `${this.finalBuffer} ${newlyFinal}`.trim();
      }
      this.interimBuffer = interim.trim();

      const combined = `${this.finalBuffer} ${this.interimBuffer}`.trim();
      if (combined) {
        this.dispatchEvent(
          new CustomEvent('transcript', {
            detail: {
              text: combined,
              finalText: this.finalBuffer,
              interimText: this.interimBuffer,
              hasFinal: Boolean(newlyFinal.trim()),
            },
          })
        );
      }
    };

    rec.onerror = (event) => {
      this.lastError = event.error;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.shouldRun = false;
        this.dispatchEvent(
          new CustomEvent('error', { detail: { error: event.error, fatal: true } })
        );
        return;
      }
      // Transient errors ('no-speech', 'aborted', 'network', 'audio-capture')
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        this.dispatchEvent(
          new CustomEvent('error', { detail: { error: event.error, fatal: false } })
        );
      }
    };

    rec.onend = () => {
      this.isListening = false;
      if (this.shouldRun) {
        const delayMs = this.lastError === 'network' || this.lastError === 'audio-capture' ? 1200 : 90;
        this.restartTimer = window.setTimeout(() => this._launchInstance(), delayMs);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.restartTimer = window.setTimeout(() => this._launchInstance(), 200);
    }
  }
}

export class SpeechOutputEngine extends EventTarget {
  constructor() {
    super();
    this.synth = window.speechSynthesis || null;
    this.voices = [];
    this.selectedVoiceURI = '';
    this.rate = 1.05;
    this.pitch = 1.0;
    this.muted = false;
    this.isSpeaking = false;
    this.queue = [];
    this.activeRunId = 0;
    this.currentUtterance = null;
    this._watchdogTimer = null;
    this._audioEl = null;
    this._audioUrl = null;
    this._ttsAbort = null;
    this._serverTtsBlocked = false;
    this._pulsePhase = 0;

    if (this.synth) {
      this._loadVoices();
      if (typeof this.synth.onvoiceschanged !== 'undefined') {
        this.synth.onvoiceschanged = () => this._loadVoices();
      }
    }
  }

  get isSupported() {
    return Boolean(this.synth || typeof Audio !== 'undefined');
  }

  _loadVoices() {
    if (!this.synth) return;
    const all = this.synth.getVoices() || [];
    // Rank natural-sounding English voices higher
    this.voices = [...all].sort((a, b) => {
      const score = (v) => {
        let s = 0;
        if (v.lang.startsWith('en')) s += 20;
        if (/natural|neural|online|google|aria|guy|jenny|samantha/i.test(v.name)) s += 15;
        if (!v.localService) s += 5;
        return s;
      };
      return score(b) - score(a);
    });
    if (!this.selectedVoiceURI && this.voices.length > 0) {
      this.selectedVoiceURI = this.voices[0].voiceURI;
    }
    this.dispatchEvent(new CustomEvent('voicesloaded', { detail: { voices: this.voices } }));
  }

  getVoices() {
    return this.voices;
  }

  setConfig({ voiceURI, rate, pitch, muted } = {}) {
    if (voiceURI !== undefined) this.selectedVoiceURI = voiceURI;
    if (rate !== undefined) this.rate = rate;
    if (pitch !== undefined) this.pitch = pitch;
    if (muted !== undefined) {
      this.muted = muted;
      if (this.muted) this.stop();
    }
  }

  /**
   * Call synchronously inside a user click/keydown gesture to unlock SpeechSynthesis.
   */
  prime() {
    if (!this.synth) return;
    try {
      if (this.synth.paused) {
        this.synth.resume();
      }
    } catch {
      // Ignore
    }
  }

  async speak(text, options = {}) {
    if (this.muted) {
      this.dispatchEvent(new CustomEvent('end'));
      return;
    }

    const cleaned = splitIntoSpeakableChunks(text).join(' ');
    if (!cleaned) {
      this.dispatchEvent(new CustomEvent('end'));
      return;
    }

    this.stop(false);
    this.activeRunId += 1;
    const runId = this.activeRunId;
    this.isSpeaking = true;
    this.dispatchEvent(new CustomEvent('start'));

    if (options.useServerTts && !this._serverTtsBlocked) {
      const ok = await this._speakViaServer(cleaned, runId, options);
      if (ok || runId !== this.activeRunId) return;
    }

    if (!this.synth) {
      this.isSpeaking = false;
      this.dispatchEvent(new CustomEvent('end'));
      return;
    }

    const chunks = splitIntoSpeakableChunks(text);
    this.queue = chunks;
    this._speakNext(runId);
  }

  async _speakViaServer(text, runId, { apiKey = '', baseUrl = '', voice = 'alloy' } = {}) {
    try {
      this._ttsAbort = new AbortController();
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: this._ttsAbort.signal,
        body: JSON.stringify({
          text,
          voice,
          speed: this.rate,
          apiKey,
          baseUrl,
        }),
      });
      if (!res.ok || runId !== this.activeRunId) {
        if (res.status === 401 || res.status === 429) {
          this._serverTtsBlocked = true;
        }
        return false;
      }
      const blob = await res.blob();
      if (runId !== this.activeRunId) return true;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this._audioUrl = url;
      this._audioEl = audio;

      return await new Promise((resolve) => {
        const cleanup = () => {
          if (this._audioUrl === url) {
            URL.revokeObjectURL(url);
            this._audioUrl = null;
          }
          if (this._audioEl === audio) {
            this._audioEl = null;
          }
        };
        audio.onended = () => {
          cleanup();
          if (runId === this.activeRunId) {
            this.isSpeaking = false;
            this.dispatchEvent(new CustomEvent('end'));
          }
          resolve(true);
        };
        audio.onerror = () => {
          cleanup();
          resolve(false);
        };
        audio.play().catch(() => {
          cleanup();
          resolve(false);
        });
      });
    } catch {
      return false;
    }
  }

  _speakNext(runId) {
    if (runId !== this.activeRunId) return;
    if (this.queue.length === 0) {
      this.isSpeaking = false;
      this.dispatchEvent(new CustomEvent('end'));
      return;
    }

    const chunk = this.queue.shift();
    const utterance = new SpeechSynthesisUtterance(chunk);
    // Keep strong reference so Chromium does not GC the utterance before onend fires
    this.currentUtterance = utterance;
    const voice = this.voices.find((v) => v.voiceURI === this.selectedVoiceURI);
    if (voice) {
      utterance.voice = voice;
    }
    utterance.rate = this.rate;
    utterance.pitch = this.pitch;

    const clearWatchdog = () => {
      if (this._watchdogTimer) {
        window.clearTimeout(this._watchdogTimer);
        this._watchdogTimer = null;
      }
    };

    utterance.onend = () => {
      clearWatchdog();
      if (runId === this.activeRunId) {
        this.currentUtterance = null;
        this._speakNext(runId);
      }
    };

    utterance.onerror = () => {
      clearWatchdog();
      if (runId === this.activeRunId) {
        this.currentUtterance = null;
        this.isSpeaking = false;
        this.queue = [];
        this.dispatchEvent(new CustomEvent('end'));
      }
    };

    // Watchdog in case OS TTS fails to fire onend
    clearWatchdog();
    const maxChunkMs = Math.max(6000, Math.round((chunk.length / (8 * this.rate)) * 1000) + 4000);
    this._watchdogTimer = window.setTimeout(() => {
      if (runId === this.activeRunId && this.isSpeaking) {
        this.currentUtterance = null;
        this._speakNext(runId);
      }
    }, maxChunkMs);

    try {
      if (this.synth.paused) {
        this.synth.resume();
      }
      this.synth.speak(utterance);
    } catch {
      clearWatchdog();
      this.currentUtterance = null;
      this.isSpeaking = false;
      this.dispatchEvent(new CustomEvent('end'));
    }
  }

  stop(emitEvent = true) {
    this.activeRunId += 1;
    this.queue = [];
    this.currentUtterance = null;
    if (this._ttsAbort) {
      try {
        this._ttsAbort.abort();
      } catch {
        // Ignore
      }
      this._ttsAbort = null;
    }
    if (this._audioEl) {
      try {
        this._audioEl.pause();
        this._audioEl.src = '';
      } catch {
        // Ignore
      }
      this._audioEl = null;
    }
    if (this._audioUrl) {
      URL.revokeObjectURL(this._audioUrl);
      this._audioUrl = null;
    }
    if (this._watchdogTimer) {
      window.clearTimeout(this._watchdogTimer);
      this._watchdogTimer = null;
    }
    const wasSpeaking = this.isSpeaking;
    this.isSpeaking = false;
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch {
        // Ignore
      }
    }
    if (emitEvent && wasSpeaking) {
      this.dispatchEvent(new CustomEvent('interrupted'));
    }
  }

  /**
   * Produces smooth organic energy [0..1] for visualizer animation while AI speaks.
   */
  getSpeakingEnergy(timeSec) {
    if (!this.isSpeaking) return 0;
    const wave1 = Math.sin(timeSec * 11.5) * 0.25 + 0.5;
    const wave2 = Math.sin(timeSec * 23.0 + 1.3) * 0.2;
    const wave3 = Math.cos(timeSec * 6.2) * 0.15;
    return Math.min(1, Math.max(0.18, wave1 + wave2 + wave3));
  }
}
