'use client';

import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  speedX: number;
  opacity: number;
  isGold: boolean;
  phase: number;
}

/**
 * Multi-layered festive winter snowfall + subtle golden stardust.
 * Automatically disabled on prefers-reduced-motion: reduce.
 */
export function SnowfallLayer() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    };
    resize();

    const count = width < 768 ? 28 : 56;
    const flakes: Flake[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 2.8,
      speedY: 0.35 + Math.random() * 0.75,
      speedX: (Math.random() - 0.5) * 0.38,
      opacity: 0.3 + Math.random() * 0.5,
      isGold: idx % 3 === 0,
      phase: Math.random() * Math.PI * 2,
    }));

    let frameCount = 0;
    const tick = () => {
      frameCount += 0.015;
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speedY;
        f.x += f.speedX + Math.sin(f.y * 0.012 + f.phase) * 0.25;

        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x > width + 8) f.x = -8;
        if (f.x < -8) f.x = width + 8;

        const twinkle = 0.75 + 0.25 * Math.sin(frameCount * 2 + f.phase);
        const alpha = f.opacity * twinkle;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.isGold
          ? `rgba(218, 178, 102, ${alpha * 0.75})`
          : `rgba(255, 253, 248, ${alpha * 0.85})`;
        ctx.fill();
      }
      animId = window.requestAnimationFrame(tick);
    };

    animId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 30,
      }}
    />
  );
}
