import React, { useEffect, useRef } from 'react';

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  tilt: number;
  tiltSpeed: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  drag: number;
  gravity: number;
  opacity: number;
  shape: 'ribbon' | 'rect' | 'circle';
}

const COLORS = [
  '#facc15', // gold
  '#fb7185', // rose
  '#38bdf8', // sky
  '#34d399', // emerald
  '#a78bfa', // violet
  '#fb923c', // orange
  '#f43f5e', // crimson
  '#ffffff', // crisp white
];

interface ConfettiBurstProps {
  active: boolean;
}

export const ConfettiBurst: React.FC<ConfettiBurstProps> = ({ active }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const particles: ConfettiParticle[] = [];

    const spawnBurst = (
      originX: number,
      originY: number,
      count: number,
      minAngleDeg: number,
      maxAngleDeg: number,
      minSpeed: number,
      maxSpeed: number
    ) => {
      for (let i = 0; i < count; i++) {
        const angle =
          ((minAngleDeg + Math.random() * (maxAngleDeg - minAngleDeg)) * Math.PI) / 180;
        const speed = minSpeed + Math.random() * (maxSpeed - minSpeed);
        const roll = Math.random();
        const shape: ConfettiParticle['shape'] =
          roll < 0.55 ? 'ribbon' : roll < 0.88 ? 'rect' : 'circle';

        const pieceW =
          shape === 'ribbon'
            ? 5 + Math.random() * 4
            : shape === 'rect'
            ? 7 + Math.random() * 5
            : 5 + Math.random() * 4;
        const pieceH =
          shape === 'ribbon'
            ? 14 + Math.random() * 12
            : shape === 'rect'
            ? 7 + Math.random() * 6
            : pieceW;

        particles.push({
          x: originX + (Math.random() - 0.5) * 18,
          y: originY + (Math.random() - 0.5) * 18,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          width: pieceW,
          height: pieceH,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          rotationSpeed: (Math.random() - 0.5) * 0.22,
          tilt: Math.random() * Math.PI * 2,
          tiltSpeed: 0.08 + Math.random() * 0.14,
          swayAmp: 0.35 + Math.random() * 0.85,
          swayFreq: 0.03 + Math.random() * 0.04,
          phase: Math.random() * Math.PI * 2,
          drag: 0.972 + Math.random() * 0.015,
          gravity: 0.22 + Math.random() * 0.14,
          opacity: 1,
          shape,
        });
      }
    };

    // Main center-top celebratory boom + dual side cannons for a realistic party pop
    const cx = width * 0.5;
    const cy = Math.max(140, height * 0.34);
    spawnBurst(cx, cy, 70, -165, -15, 7, 17);
    spawnBurst(width * 0.22, height * 0.52, 38, -82, -32, 10, 19);
    spawnBurst(width * 0.78, height * 0.52, 38, -148, -98, 10, 19);

    let frameId = 0;
    let tick = 0;

    const animate = () => {
      tick += 1;
      ctx.clearRect(0, 0, width, height);

      let aliveCount = 0;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Air resistance + gravity + realistic flutter sway
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx + Math.sin(tick * p.swayFreq + p.phase) * p.swayAmp;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.tilt += p.tiltSpeed;

        // Smooth fade-out after initial fall
        if (tick > 125) {
          p.opacity = Math.max(0, p.opacity - 0.014);
        }

        if (p.opacity <= 0.01 || p.y > height + 40) {
          continue;
        }

        aliveCount += 1;
        const flipScale = Math.cos(p.tilt);

        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.scale(1, Math.max(0.18, Math.abs(flipScale)));
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.width * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.width * 0.5, -p.height * 0.5, p.width, p.height);
        }

        ctx.restore();
      }

      if (aliveCount > 0 && tick < 260) {
        frameId = window.requestAnimationFrame(animate);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    frameId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
    };
  }, [active]);

  if (!active) return null;

  return <canvas ref={canvasRef} className="confetti-canvas" aria-hidden="true" />;
};
