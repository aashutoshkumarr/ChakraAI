import React, { useEffect, useRef } from 'react';

interface AmbientBackdropProps {
  variant?: 'default' | 'stage' | 'analytics';
}

interface NodeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
}

interface PulseRing {
  xRatio: number;
  yRatio: number;
  progress: number;
  speed: number;
  maxRadius: number;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({ variant = 'default' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const parent = canvas.parentElement;
    let width = parent?.clientWidth || window.innerWidth;
    let height = parent?.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const mouse = { x: -9999, y: -9999, active: false };

    const getPaletteRgb = () => {
      const root = document.documentElement;
      const isDark = root.classList.contains('dark');
      const pal = root.dataset.palette || 'arctic';
      if (pal === 'teal') {
        return {
          primary: isDark ? '45, 212, 191' : '13, 148, 136',
          accent: isDark ? '94, 234, 212' : '20, 184, 166',
          highlight: isDark ? '56, 189, 248' : '37, 99, 235',
          isDark,
        };
      }
      if (pal === 'violet') {
        return {
          primary: isDark ? '167, 139, 250' : '109, 40, 217',
          accent: isDark ? '196, 181, 253' : '139, 92, 246',
          highlight: isDark ? '96, 165, 250' : '59, 130, 246',
          isDark,
        };
      }
      if (pal === 'corporate') {
        return {
          primary: isDark ? '96, 165, 250' : '30, 64, 175',
          accent: isDark ? '147, 197, 253' : '59, 130, 246',
          highlight: isDark ? '56, 189, 248' : '37, 99, 235',
          isDark,
        };
      }
      return {
        primary: isDark ? '96, 165, 250' : '36, 91, 219',
        accent: isDark ? '56, 189, 248' : '59, 130, 246',
        highlight: isDark ? '129, 140, 248' : '14, 165, 233',
        isDark,
      };
    };

    const resize = () => {
      const rect = (parent || canvas).getBoundingClientRect();
      width = Math.max(320, Math.round(rect.width || window.innerWidth));
      height = Math.max(320, Math.round(rect.height || window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    if (parent) ro.observe(parent);

    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.active =
        mouse.x >= 0 && mouse.x <= rect.width && mouse.y >= 0 && mouse.y <= rect.height;
    };
    const onMouseLeave = () => {
      mouse.active = false;
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseleave', onMouseLeave);

    const count = Math.min(54, Math.max(28, Math.floor((width * height) / 26000)));
    const nodes: NodeParticle[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.65,
      vy: (Math.random() - 0.5) * 0.65,
      radius: 1.6 + (i % 3) * 0.9,
      phase: Math.random() * Math.PI * 2,
    }));

    const rings: PulseRing[] =
      variant === 'stage'
        ? [
            { xRatio: 0.5, yRatio: 0.42, progress: 0, speed: 0.0028, maxRadius: 280 },
            { xRatio: 0.5, yRatio: 0.42, progress: 0.5, speed: 0.0028, maxRadius: 280 },
            { xRatio: 0.14, yRatio: 0.25, progress: 0.2, speed: 0.002, maxRadius: 150 },
            { xRatio: 0.86, yRatio: 0.72, progress: 0.65, speed: 0.002, maxRadius: 165 },
          ]
        : [
            { xRatio: 0.12, yRatio: 0.28, progress: 0, speed: 0.0022, maxRadius: 185 },
            { xRatio: 0.88, yRatio: 0.34, progress: 0.38, speed: 0.002, maxRadius: 210 },
            { xRatio: 0.82, yRatio: 0.82, progress: 0.7, speed: 0.0024, maxRadius: 170 },
          ];

    let rafId = 0;

    const render = (now: number) => {
      const t = now * 0.001;
      const colors = getPaletteRgb();
      ctx.clearRect(0, 0, width, height);

      // 1. Live cursor / ambient spotlight
      const spotX = mouse.active ? mouse.x : width * (0.5 + Math.sin(t * 0.35) * 0.22);
      const spotY = mouse.active ? mouse.y : height * (0.4 + Math.cos(t * 0.28) * 0.18);
      const spot = ctx.createRadialGradient(spotX, spotY, 8, spotX, spotY, 260);
      spot.addColorStop(0, `rgba(${colors.accent}, ${colors.isDark ? 0.18 : 0.16})`);
      spot.addColorStop(0.55, `rgba(${colors.primary}, ${colors.isDark ? 0.08 : 0.06})`);
      spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, width, height);

      // 2. Smooth live harmonic wave ribbons across bottom & mid canvas
      for (let wIdx = 0; wIdx < 2; wIdx += 1) {
        ctx.beginPath();
        const baseY = height * (wIdx === 0 ? 0.76 : 0.84);
        const amp = wIdx === 0 ? 28 : 20;
        const speed = wIdx === 0 ? 0.9 : -0.7;
        for (let x = 0; x <= width; x += 18) {
          const y =
            baseY +
            Math.sin(x * 0.0055 + t * speed) * amp +
            Math.cos(x * 0.011 - t * 0.65) * (amp * 0.45);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${wIdx === 0 ? colors.primary : colors.highlight}, ${
          colors.isDark ? 0.22 : 0.18
        })`;
        ctx.lineWidth = wIdx === 0 ? 1.8 : 1.3;
        ctx.stroke();

        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        const fillGrad = ctx.createLinearGradient(0, baseY - amp, 0, height);
        fillGrad.addColorStop(0, `rgba(${colors.accent}, ${colors.isDark ? 0.08 : 0.07})`);
        fillGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = fillGrad;
        ctx.fill();
      }

      // 3. Expanding live sonar / acoustic rings
      for (const ring of rings) {
        ring.progress = (ring.progress + ring.speed) % 1;
        const r = 18 + ring.progress * ring.maxRadius;
        const alpha = (1 - ring.progress) * (colors.isDark ? 0.24 : 0.2);
        ctx.beginPath();
        ctx.arc(width * ring.xRatio, height * ring.yRatio, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${colors.primary}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // 4. Live connected neural particle mesh
      const connectDist = 155;
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;

        if (n.x < 0 || n.x > width) n.vx *= -1;
        if (n.y < 0 || n.y > height) n.vy *= -1;
        n.x = Math.max(0, Math.min(width, n.x));
        n.y = Math.max(0, Math.min(height, n.y));

        // Gentle magnetic repulsion / attraction near mouse
        if (mouse.active) {
          const dxm = n.x - mouse.x;
          const dym = n.y - mouse.y;
          const dm = Math.hypot(dxm, dym);
          if (dm > 12 && dm < 140) {
            n.x += (dxm / dm) * 0.45;
            n.y += (dym / dm) * 0.45;
          }
        }

        const pulse = 0.55 + 0.45 * Math.sin(t * 2.4 + n.phase);
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius * (0.9 + pulse * 0.35), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${colors.primary}, ${(colors.isDark ? 0.52 : 0.42) * pulse + 0.12})`;
        ctx.fill();

        for (let j = i + 1; j < nodes.length; j += 1) {
          const m = nodes[j];
          const dx = n.x - m.x;
          const dy = n.y - m.y;
          const dist = Math.hypot(dx, dy);
          if (dist < connectDist) {
            const lineAlpha = (1 - dist / connectDist) * (colors.isDark ? 0.28 : 0.24);
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(m.x, m.y);
            ctx.strokeStyle = `rgba(${colors.accent}, ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        if (mouse.active) {
          const dMouse = Math.hypot(n.x - mouse.x, n.y - mouse.y);
          if (dMouse < 180) {
            const mAlpha = (1 - dMouse / 180) * (colors.isDark ? 0.45 : 0.38);
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(${colors.highlight}, ${mAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [variant]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Drifting ambient color blobs */}
      <div
        className="chakra-aura-drift absolute -right-24 -top-24 h-[440px] w-[440px] rounded-full opacity-40 blur-3xl dark:opacity-25"
        style={{
          background:
            'radial-gradient(circle, var(--accent) 0%, var(--primary-soft) 50%, transparent 74%)',
        }}
      />
      <div
        className="chakra-aura-drift-reverse absolute -bottom-28 -left-24 h-[420px] w-[420px] rounded-full opacity-35 blur-3xl dark:opacity-25"
        style={{
          background:
            variant === 'analytics'
              ? 'radial-gradient(circle, var(--success-soft) 0%, var(--accent) 42%, transparent 72%)'
              : 'radial-gradient(circle, var(--primary) 0%, var(--primary-soft) 45%, transparent 72%)',
        }}
      />

      {/* Live neural particle mesh, cursor spotlight, acoustic rings & harmonic waves */}
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
    </div>
  );
};
