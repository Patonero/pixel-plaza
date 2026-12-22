import type { DecorDraw } from './types';

const DASH = [10, 10];
const NO_DASH: number[] = [];

/** Cobblestone plaza circle with a dashed inner ring. */
export const cobbleCircle: DecorDraw<'cobble-circle'> = {
  kind: 'cobble-circle',
  label: 'Cobble circle',
  bounds: (p) => ({ x: -p.radius, y: -p.radius, width: p.radius * 2, height: p.radius * 2 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#ddd3ba';
    ctx.beginPath();
    ctx.arc(x, y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#efe7d2';
    ctx.beginPath();
    ctx.arc(x, y, p.radius - 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 127, 94, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash(DASH);
    ctx.beginPath();
    ctx.arc(x, y, p.radius - 43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
  },
};
