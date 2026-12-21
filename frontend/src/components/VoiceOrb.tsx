import React, { useEffect, useRef } from 'react';
import { ChakraLogo } from './ChakraLogo';

interface VoiceOrbProps {
  visualState: 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking';
  micLevel: number;
  getSpectrum: () => Uint8Array | null;
  getAiEnergy: (t: number) => number;
  compact?: boolean;
  canvasRefOut?: (el: HTMLCanvasElement | null) => void;
}

const STATE_META: Record<
  VoiceOrbProps['visualState'],
  { label: string; glow: string; barA: string; barB: string; dot: string }
> = {
  idle: {
    label: 'Standby',
    glow: 'rgba(96, 165, 250, 0.16)',
    barA: '#93C5FD',
    barB: '#E0F2FE',
    dot: 'bg-slate-400',
  },
  listening: {
    label: 'Listening',
    glow: 'rgba(56, 189, 248, 0.28)',
    barA: '#38BDF8',
    barB: '#E0F2FE',
    dot: 'bg-sky-400 animate-pulse',
  },
  hearing: {
    label: 'Capturing Voice',
    glow: 'rgba(34, 197, 94, 0.34)',
    barA: '#34D399',
    barB: '#ECFDF5',
    dot: 'bg-emerald-400 animate-ping',
  },
  thinking: {
    label: 'Thinking',
    glow: 'rgba(129, 140, 248, 0.32)',
    barA: '#818CF8',
    barB: '#E0E7FF',
    dot: 'bg-indigo-400 animate-pulse',
  },
  speaking: {
    label: 'Speaking',
    glow: 'rgba(59, 130, 246, 0.38)',
    barA: '#60A5FA',
    barB: '#FFFFFF',
    dot: 'bg-blue-400 animate-pulse',
  },
};

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  visualState,
  micLevel,
  getSpectrum,
  getAiEnergy,
  compact = false,
  canvasRefOut,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(visualState);
  stateRef.current = visualState;
  const levelRef = useRef(micLevel);
  levelRef.current = micLevel;
  const getSpectrumRef = useRef(getSpectrum);
  getSpectrumRef.current = getSpectrum;
  const getAiEnergyRef = useRef(getAiEnergy);
  getAiEnergyRef.current = getAiEnergy;
  const canvasRefOutRef = useRef(canvasRefOut);
  canvasRefOutRef.current = canvasRefOut;
  const smoothRef = useRef(0);
  const barMemoryRef = useRef<number[]>(new Array(35).fill(0.08));

  useEffect(() => {
    const canvas = canvasRef.current;
    canvasRefOutRef.current?.(canvas);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(220, Math.round(rect.width || 320));
      const h = Math.max(120, Math.round(rect.height || 180));
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now: number) => {
      const t = now * 0.001;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(220, Math.round(rect.width || 320));
      const h = Math.max(120, Math.round(rect.height || 180));
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);

      const st = stateRef.current;
      const meta = STATE_META[st];
      const spectrum = getSpectrumRef.current();
      const aiEnergy = getAiEnergyRef.current(t);

      const target =
        st === 'speaking'
          ? Math.max(0.28, aiEnergy, levelRef.current * 0.3)
          : st === 'hearing'
            ? Math.max(0.36, levelRef.current)
            : st === 'listening'
              ? Math.max(0.14, levelRef.current * 0.9)
              : st === 'thinking'
                ? 0.34
                : 0.1;

      smoothRef.current += (target - smoothRef.current) * 0.2;
      const energy = smoothRef.current;

      // Soft ambient glow behind waveform
      const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.45);
      glow.addColorStop(0, meta.glow);
      glow.addColorStop(1, 'rgba(7, 11, 20, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Subtle flowing harmonic wave ribbon
      ctx.save();
      ctx.strokeStyle = meta.barA;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = 16; x <= w - 16; x += 4) {
        const nx = (x - cx) / (w * 0.45);
        const envelope = Math.exp(-nx * nx * 2.1);
        const wave =
          Math.sin(nx * 5.5 + t * (st === 'speaking' ? 7 : 3.2)) *
          (4 + energy * h * 0.24) *
          envelope;
        if (x === 16) ctx.moveTo(x, cy + wave);
        else ctx.lineTo(x, cy + wave);
      }
      ctx.stroke();
      ctx.restore();

      // Symmetric HackerRank Chakra vertical frequency bars
      const barCount = 35;
      const mem = barMemoryRef.current;
      const usableW = w * 0.78;
      const step = usableW / barCount;
      const barW = Math.max(2.4, Math.min(4.2, step * 0.46));
      const startX = cx - ((barCount - 1) * step) / 2;

      const grad = ctx.createLinearGradient(0, cy - h * 0.4, 0, cy + h * 0.4);
      grad.addColorStop(0, meta.barA);
      grad.addColorStop(0.5, meta.barB);
      grad.addColorStop(1, meta.barA);
      ctx.fillStyle = grad;

      for (let i = 0; i < barCount; i++) {
        const distFromCenter = (i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const bell = Math.exp(-distFromCenter * distFromCenter * 2.2);

        let raw = 0.08 + Math.sin(t * 2.2 + i * 0.4) * 0.03;
        if (spectrum && (st === 'hearing' || st === 'listening')) {
          const idx = Math.min(
            spectrum.length - 1,
            Math.floor(Math.abs(distFromCenter) * (spectrum.length * 0.45))
          );
          raw = Math.max(0.08, (spectrum[idx] / 255) * 0.95);
        } else if (st === 'speaking') {
          raw =
            0.16 +
            (Math.abs(Math.sin(t * 8.5 + i * 0.55)) * 0.55 +
              Math.abs(Math.cos(t * 5.2 - i * 0.35)) * 0.45) *
              energy;
        } else if (st === 'thinking') {
          const sweep = Math.sin(t * 5.2 - i * 0.35) * 0.5 + 0.5;
          raw = 0.14 + sweep * 0.52;
        }

        const shaped = Math.max(0.07, raw * (0.35 + 0.85 * bell));
        mem[i] += (shaped - mem[i]) * 0.28;

        const barH = Math.max(6, mem[i] * (h * 0.72));
        const x = startX + i * step - barW / 2;
        const y = cy - barH / 2;

        ctx.globalAlpha = 0.42 + 0.58 * bell;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const meta = STATE_META[visualState];

  return (
    <div
      className={`relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-b from-[#0C1222] to-[#060911] shadow-[0_22px_55px_-16px_rgba(20,43,82,0.42)] ring-4 ring-[#DCE8FF]/80 dark:ring-slate-800/60 ${
        compact ? 'h-44 w-72 shrink-0' : 'h-56 w-[340px] sm:w-[390px] shrink-0'
      }`}
    >
      <div className="pointer-events-none absolute inset-x-4 top-3 z-10 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <ChakraLogo size={15} />
          <span className="text-[11px] font-semibold tracking-tight text-slate-200">
            Chakra Voice
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] font-medium text-slate-300 backdrop-blur">
          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
          {meta.label}
        </span>
      </div>
      <canvas ref={canvasRef} className="block h-full w-full pt-4" />
    </div>
  );
};
