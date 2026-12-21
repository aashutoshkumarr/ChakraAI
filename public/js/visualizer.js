/**
 * 60fps Chakra AI Voice Orb & Frequency Spectrum Visualizer.
 * Reacts smoothly to live microphone spectrum, VAD speech state, thinking orbital, and AI TTS output.
 */
export class ChakraVisualizer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = 'idle'; // 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking'
    this.micLevel = 0;
    this.smoothLevel = 0;
    this.aiEnergy = 0;
    this.spectrum = null;
    this.rafId = null;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    this.getSpectrumFn = null;
    this.getAiEnergyFn = null;

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(this.canvas);
    this.resize();
  }

  bindSources({ getSpectrum, getAiEnergy }) {
    this.getSpectrumFn = getSpectrum;
    this.getAiEnergyFn = getAiEnergy;
  }

  setState(state) {
    this.state = state;
  }

  setMicLevel(level) {
    this.micLevel = Math.max(0, Math.min(1, level || 0));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.max(220, Math.round(Math.min(rect.width || 320, rect.height || 320)));
    this.canvas.width = size * dpr;
    this.canvas.height = size * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.size = size;
  }

  start() {
    if (this.rafId) return;
    const render = (now) => {
      this._draw(now * 0.001);
      this.rafId = window.requestAnimationFrame(render);
    };
    this.rafId = window.requestAnimationFrame(render);
  }

  stop() {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this._resizeObserver.disconnect();
  }

  _paletteForState() {
    switch (this.state) {
      case 'hearing':
        return {
          coreA: '#10b981',
          coreB: '#22d3ee',
          glow: 'rgba(16, 185, 129, 0.45)',
          ring: 'rgba(52, 211, 153, 0.85)',
        };
      case 'listening':
        return {
          coreA: '#06b6d4',
          coreB: '#10b981',
          glow: 'rgba(6, 182, 212, 0.28)',
          ring: 'rgba(34, 211, 238, 0.6)',
        };
      case 'thinking':
        return {
          coreA: '#8b5cf6',
          coreB: '#06b6d4',
          glow: 'rgba(139, 92, 246, 0.36)',
          ring: 'rgba(167, 139, 250, 0.85)',
        };
      case 'speaking':
        return {
          coreA: '#3b82f6',
          coreB: '#2dd4bf',
          glow: 'rgba(59, 130, 246, 0.4)',
          ring: 'rgba(96, 165, 250, 0.88)',
        };
      default:
        return {
          coreA: '#1e293b',
          coreB: '#0f766e',
          glow: 'rgba(20, 184, 166, 0.16)',
          ring: 'rgba(148, 163, 184, 0.35)',
        };
    }
  }

  _draw(t) {
    const ctx = this.ctx;
    const size = this.size || 320;
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    const spectrum = this.getSpectrumFn ? this.getSpectrumFn() : null;
    const aiEnergy = this.getAiEnergyFn ? this.getAiEnergyFn(t) : 0;

    const targetEnergy =
      this.state === 'speaking'
        ? Math.max(aiEnergy, this.micLevel * 0.4)
        : this.state === 'hearing'
          ? Math.max(0.28, this.micLevel)
          : this.state === 'listening'
            ? this.micLevel * 0.85
            : this.state === 'thinking'
              ? 0.32
              : 0.08;

    this.smoothLevel += (targetEnergy - this.smoothLevel) * (this.reducedMotion ? 0.12 : 0.24);
    const energy = this.smoothLevel;
    const palette = this._paletteForState();

    const baseRadius = size * 0.24;
    const breathe = this.reducedMotion ? 0 : Math.sin(t * 2.1) * 3.5;
    const radius = baseRadius + energy * (size * 0.075) + breathe;

    // Ambient outer halo
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.3, cx, cy, radius * 1.9);
    halo.addColorStop(0, palette.glow);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Outer Chakra radial spectrum bars
    const barCount = 56;
    const innerRingR = radius + 12;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < barCount; i++) {
      const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
      let mag = 0.08;
      if (spectrum && (this.state === 'hearing' || this.state === 'listening')) {
        const bin = Math.min(spectrum.length - 1, Math.floor((i / barCount) * (spectrum.length * 0.55)));
        mag = Math.max(0.06, spectrum[bin] / 255);
      } else if (this.state === 'speaking') {
        mag = 0.15 + Math.abs(Math.sin(t * 8 + i * 0.45)) * energy * 0.85;
      } else if (this.state === 'thinking') {
        const wave = Math.sin(t * 4.5 - i * 0.34) * 0.5 + 0.5;
        mag = 0.1 + wave * 0.45;
      } else {
        mag = 0.06 + Math.sin(t * 1.5 + i * 0.25) * 0.03;
      }

      const barLen = 4 + mag * (size * 0.11);
      const x1 = Math.cos(angle) * innerRingR;
      const y1 = Math.sin(angle) * innerRingR;
      const x2 = Math.cos(angle) * (innerRingR + barLen);
      const y2 = Math.sin(angle) * (innerRingR + barLen);

      ctx.strokeStyle = palette.ring;
      ctx.globalAlpha = 0.28 + mag * 0.65;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // Organic deformable core orb
    const orbGrad = ctx.createRadialGradient(
      cx - radius * 0.28,
      cy - radius * 0.28,
      radius * 0.1,
      cx,
      cy,
      radius
    );
    orbGrad.addColorStop(0, '#ffffff');
    orbGrad.addColorStop(0.22, palette.coreB);
    orbGrad.addColorStop(0.85, palette.coreA);
    orbGrad.addColorStop(1, 'rgba(15, 23, 42, 0.9)');

    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    const lobes = 72;
    for (let i = 0; i <= lobes; i++) {
      const a = (i / lobes) * Math.PI * 2;
      const wobbleAmp = this.reducedMotion ? 0 : (0.015 + energy * 0.085) * radius;
      const wobble =
        Math.sin(a * 3 + t * 3.4) * wobbleAmp * 0.6 +
        Math.cos(a * 5 - t * 4.8) * wobbleAmp * 0.4;
      const r = radius + wobble;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Inner specular highlight ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.86, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();

    // Thinking spinner arc
    if (this.state === 'thinking') {
      ctx.save();
      ctx.strokeStyle = '#c4b5fd';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      const startA = t * 4.2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 24, startA, startA + Math.PI * 0.75);
      ctx.stroke();
      ctx.restore();
    }
  }
}
