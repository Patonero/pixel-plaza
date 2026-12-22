import { drawOctagonPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Floating amethyst obelisk: octagonal pedestal in the cached layer; aura, shadow and hovering crystal per frame. Blocks movement. */
export const obelisk: DecorDraw<'obelisk'> = {
  kind: 'obelisk',
  label: 'Obelisk',
  bounds: (p) => ({ x: -p.radius - 16, y: -Math.max(p.radius + 16, 34), width: p.radius * 2 + 32, height: Math.max(p.radius + 16, 34) + p.radius + 16 }),
  draw(ctx, x, y, p) {
    drawOctagonPath(ctx, x, y, p.radius + 3);
    ctx.fillStyle = 'rgba(15, 7, 32, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  },
  animate(ctx, x, y, p, time) {
    const r = p.radius;
    // Phase from position: neighbouring obelisks bob out of step
    const ph = (x + y) * 0.013;
    const hover = Math.sin(time * 0.0032 + ph) * 3.8;
    const obPulse = 0.74 + 0.26 * Math.sin(time * 0.005 + ph);

    ctx.fillStyle = '#a855f7';
    ctx.globalAlpha = 0.18 * obPulse;
    ctx.beginPath();
    ctx.arc(x, y, r + 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(5, 2, 14, 0.56)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, r * 0.76, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    const oy = y - 6 + hover;
    ctx.fillStyle = '#581c87';
    crystalPath(ctx, x, oy);
    ctx.fill();
    ctx.fillStyle = '#9333ea';
    ctx.beginPath();
    ctx.moveTo(x, oy - 24);
    ctx.lineTo(x, oy + 18);
    ctx.lineTo(x - 10, oy + 14);
    ctx.lineTo(x - 15, oy - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(233, 213, 255, 0.48)';
    ctx.beginPath();
    ctx.moveTo(x, oy - 22);
    ctx.lineTo(x - 8, oy - 3);
    ctx.lineTo(x, oy - 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 12, oy + 2);
    ctx.lineTo(x, oy + 6);
    ctx.lineTo(x + 12, oy + 2);
    ctx.stroke();
    ctx.strokeStyle = '#d8b4fe';
    ctx.globalAlpha = 0.75 * obPulse;
    ctx.lineWidth = 1.4;
    crystalPath(ctx, x, oy);
    ctx.stroke();
    ctx.globalAlpha = 1;
  },
};

function crystalPath(ctx: CanvasRenderingContext2D, x: number, oy: number): void {
  ctx.beginPath();
  ctx.moveTo(x, oy - 24);
  ctx.lineTo(x + 15, oy - 2);
  ctx.lineTo(x + 10, oy + 14);
  ctx.lineTo(x, oy + 18);
  ctx.lineTo(x - 10, oy + 14);
  ctx.lineTo(x - 15, oy - 2);
  ctx.closePath();
}
