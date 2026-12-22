import type { DecorDraw } from './types';

/** Mossy stone arena ring (Stag Clearing): warm wash, dashed stone circle, inner rune ring. */
export const stoneRing: DecorDraw<'stone-ring'> = {
  kind: 'stone-ring',
  label: 'Stone ring',
  bounds: (p) => ({ x: -p.radius, y: -p.radius, width: p.radius * 2, height: p.radius * 2 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.06)';
    ctx.beginPath();
    ctx.arc(x, y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 3;
    ctx.setLineDash(RING_DASH);
    ctx.beginPath();
    ctx.arc(x, y, p.radius * (146 / 165), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.16)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, p.radius * (76 / 165), 0, Math.PI * 2);
    ctx.stroke();
  },
};
const RING_DASH = [12, 10];
const NO_DASH: number[] = [];
