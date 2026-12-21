export function splitIntoSpeakableChunks(text: string): string[] {
  const cleaned = String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted for voice. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const rawSentences = cleaned.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [cleaned];
  const chunks: string[] = [];
  let current = '';
  for (const s of rawSentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (current && current.length + trimmed.length + 1 > 180) {
      chunks.push(current);
      current = trimmed;
    } else {
      current = current ? `${current} ${trimmed}` : trimmed;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export class SpeechRecognitionEngine extends EventTarget {
  private lang: string;
  private RecognitionClass: any;
  private recognition: any = null;
  private shouldRun = false;
  private pausedForAi = false;
  private finalBuffer = '';
  private interimBuffer = '';
  private restartTimer: number | null = null;
  private lastError: string | null = null;

  constructor(lang = 'en-US') {
    super();
    this.lang = lang;
    const w = window as unknown as Record<string, any>;
    this.RecognitionClass = w.SpeechRecognition || w.webkitSpeechRecognition || null;
  }

  get isSupported() {
    return Boolean(this.RecognitionClass);
  }

  setLanguage(lang: string) {
    this.lang = lang || 'en-US';
    if (this.recognition) this.recognition.lang = this.lang;
  }

  setPausedForAi(paused: boolean) {
    this.pausedForAi = paused;
  }

  start() {
    if (!this.isSupported) {
      this.dispatchEvent(new CustomEvent('unsupported'));
      return false;
    }
    this.shouldRun = true;
    this._launch();
    return true;
  }

  stop() {
    this.shouldRun = false;
    this.clearBuffers();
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
  }

  clearBuffers() {
    this.finalBuffer = '';
    this.interimBuffer = '';
  }

  flushTranscript(): string {
    const combined = `${this.finalBuffer} ${this.interimBuffer}`.trim();
    this.clearBuffers();
    if (combined && this.shouldRun && this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // Ignore
      }
    }
    return combined;
  }

  private _launch() {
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
      this.lastError = null;
    };

    rec.onresult = (event: any) => {
      if (this.pausedForAi) return;
      let newlyFinal = '';
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) newlyFinal += `${txt} `;
        else interim += txt;
      }
      if (newlyFinal.trim()) this.finalBuffer = `${this.finalBuffer} ${newlyFinal}`.trim();
      this.interimBuffer = interim.trim();
      const combined = `${this.finalBuffer} ${this.interimBuffer}`.trim();
      if (combined) {
        this.dispatchEvent(
          new CustomEvent('transcript', {
            detail: { text: combined, hasFinal: Boolean(newlyFinal.trim()) },
          })
        );
      }
    };

    rec.onerror = (event: any) => {
      this.lastError = event.error;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.shouldRun = false;
        this.dispatchEvent(new CustomEvent('error', { detail: { error: event.error, fatal: true } }));
        return;
      }
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        this.dispatchEvent(new CustomEvent('error', { detail: { error: event.error, fatal: false } }));
      }
    };

    rec.onend = () => {
      if (this.shouldRun) {
        const delay = this.lastError === 'network' || this.lastError === 'audio-capture' ? 1200 : 90;
        this.restartTimer = window.setTimeout(() => this._launch(), delay);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.restartTimer = window.setTimeout(() => this._launch(), 200);
    }
  }
}

export class SpeechOutputEngine extends EventTarget {
  private synth = window.speechSynthesis || null;
  voices: SpeechSynthesisVoice[] = [];
  selectedVoiceURI = '';
  rate = 1.05;
  pitch = 1.0;
  muted = false;
  isSpeaking = false;
  private queue: string[] = [];
  private activeRunId = 0;
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private watchdogTimer: number | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private audioUrl: string | null = null;
  private ttsAbort: AbortController | null = null;
  private serverTtsBlocked = false;

  constructor() {
    super();
    if (this.synth) {
      this._loadVoices();
      if (typeof this.synth.onvoiceschanged !== 'undefined') {
        this.synth.onvoiceschanged = () => this._loadVoices();
      }
    }
  }

  private _loadVoices() {
    if (!this.synth) return;
    const all = this.synth.getVoices() || [];
    this.voices = [...all].sort((a, b) => {
      const score = (v: SpeechSynthesisVoice) =>
        (v.lang.startsWith('en') ? 20 : 0) +
        (/natural|neural|online|google|aria|guy|jenny/i.test(v.name) ? 15 : 0);
      return score(b) - score(a);
    });
    if (!this.selectedVoiceURI && this.voices.length > 0) {
      this.selectedVoiceURI = this.voices[0].voiceURI;
    }
    this.dispatchEvent(new CustomEvent('voicesloaded', { detail: this.voices }));
  }

  prime() {
    try {
      if (this.synth?.paused) this.synth.resume();
    } catch {
      // Ignore
    }
  }

  setConfig(opts: { voiceURI?: string; rate?: number; pitch?: number; muted?: boolean }) {
    if (opts.voiceURI !== undefined) this.selectedVoiceURI = opts.voiceURI;
    if (opts.rate !== undefined) this.rate = opts.rate;
    if (opts.pitch !== undefined) this.pitch = opts.pitch;
    if (opts.muted !== undefined) {
      this.muted = opts.muted;
      if (this.muted) this.stop(false);
    }
  }

  async speak(
    text: string,
    opts: { useServerTts?: boolean; apiKey?: string; baseUrl?: string; generationId?: number } = {}
  ) {
    if (this.muted) {
      this.dispatchEvent(new CustomEvent('end', { detail: { generationId: opts.generationId } }));
      return;
    }

    const chunks = splitIntoSpeakableChunks(text);
    if (chunks.length === 0) {
      this.dispatchEvent(new CustomEvent('end', { detail: { generationId: opts.generationId } }));
      return;
    }

    this.stop(false);
    this.activeRunId += 1;
    const runId = this.activeRunId;
    this.isSpeaking = true;
    this.dispatchEvent(new CustomEvent('start'));

    if (opts.useServerTts && !this.serverTtsBlocked) {
      const ok = await this._speakViaServer(chunks.join(' '), runId, opts);
      if (ok || runId !== this.activeRunId) return;
    }

    if (!this.synth) {
      this.isSpeaking = false;
      this.dispatchEvent(new CustomEvent('end', { detail: { generationId: opts.generationId } }));
      return;
    }

    this.queue = chunks;
    this._speakNext(runId, opts.generationId);
  }

  private async _speakViaServer(
    text: string,
    runId: number,
    opts: { apiKey?: string; baseUrl?: string; generationId?: number }
  ): Promise<boolean> {
    try {
      this.ttsAbort = new AbortController();
      const res = await fetch('/api/v1/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: this.ttsAbort.signal,
        body: JSON.stringify({
          text,
          voice: 'alloy',
          speed: this.rate,
          apiKey: opts.apiKey || undefined,
          baseUrl: opts.baseUrl || undefined,
        }),
      });
      if (res.status === 204 || !res.ok || runId !== this.activeRunId) {
        if (res.status === 204 || res.status === 400 || res.status === 401 || res.status === 429) {
          this.serverTtsBlocked = true;
        }
        return false;
      }
      const blob = await res.blob();
      if (runId !== this.activeRunId) return true;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this.audioUrl = url;
      this.audioEl = audio;

      return await new Promise<boolean>((resolve) => {
        const cleanup = () => {
          if (this.audioUrl === url) {
            URL.revokeObjectURL(url);
            this.audioUrl = null;
          }
          if (this.audioEl === audio) this.audioEl = null;
        };
        audio.onended = () => {
          cleanup();
          if (runId === this.activeRunId) {
            this.isSpeaking = false;
            this.dispatchEvent(new CustomEvent('end', { detail: { generationId: opts.generationId } }));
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

  private _speakNext(runId: number, generationId?: number) {
    if (runId !== this.activeRunId || !this.synth) return;
    if (this.queue.length === 0) {
      this.isSpeaking = false;
      this.dispatchEvent(new CustomEvent('end', { detail: { generationId } }));
      return;
    }

    const chunk = this.queue.shift()!;
    const utt = new SpeechSynthesisUtterance(chunk);
    this.currentUtterance = utt;
    const voice = this.voices.find((v) => v.voiceURI === this.selectedVoiceURI);
    if (voice) utt.voice = voice;
    utt.rate = this.rate;
    utt.pitch = this.pitch;

    const clearWd = () => {
      if (this.watchdogTimer) {
        window.clearTimeout(this.watchdogTimer);
        this.watchdogTimer = null;
      }
    };

    utt.onend = () => {
      clearWd();
      if (runId === this.activeRunId) {
        this.currentUtterance = null;
        this._speakNext(runId, generationId);
      }
    };

    utt.onerror = () => {
      clearWd();
      if (runId === this.activeRunId) {
        this.currentUtterance = null;
        this.isSpeaking = false;
        this.queue = [];
        this.dispatchEvent(new CustomEvent('end', { detail: { generationId } }));
      }
    };

    clearWd();
    this.watchdogTimer = window.setTimeout(() => {
      if (runId === this.activeRunId && this.isSpeaking) {
        this.currentUtterance = null;
        this._speakNext(runId, generationId);
      }
    }, Math.max(6000, Math.round((chunk.length / (8 * this.rate)) * 1000) + 4000));

    try {
      if (this.synth.paused) this.synth.resume();
      this.synth.speak(utt);
    } catch {
      clearWd();
      this.currentUtterance = null;
      this.isSpeaking = false;
      this.dispatchEvent(new CustomEvent('end', { detail: { generationId } }));
    }
  }

  stop(emitEvent = true) {
    this.activeRunId += 1;
    this.queue = [];
    this.currentUtterance = null;
    if (this.ttsAbort) {
      try {
        this.ttsAbort.abort();
      } catch {
        // Ignore
      }
      this.ttsAbort = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.src = '';
      } catch {
        // Ignore
      }
      this.audioEl = null;
    }
    if (this.audioUrl) {
      URL.revokeObjectURL(this.audioUrl);
      this.audioUrl = null;
    }
    if (this.watchdogTimer) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    const wasSpeaking = this.isSpeaking;
    this.isSpeaking = false;
    try {
      this.synth?.cancel();
    } catch {
      // Ignore
    }
    if (emitEvent && wasSpeaking) {
      this.dispatchEvent(new CustomEvent('interrupted'));
    }
  }

  getSpeakingEnergy(timeSec: number): number {
    if (!this.isSpeaking) return 0;
    const w = Math.sin(timeSec * 11.5) * 0.25 + 0.5 + Math.sin(timeSec * 23 + 1.3) * 0.2;
    return Math.min(1, Math.max(0.18, w));
  }
}
