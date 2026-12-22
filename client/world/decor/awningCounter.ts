import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Café counter with a striped awning (top-left placed, 52 tall); fairy lights twinkle along it. */
export const awningCounter: DecorDraw<'awning-counter'> = {
  kind: 'awning-counter',
  label: 'Awning counter',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: 52 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, x, y, p.width, 52, 8);
    ctx.fill();
    const stripeW = p.width / p.stripes;
    for (let i = 0; i < p.stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#fb7185' : '#fff1f2';
      ctx.fillRect(x + i * stripeW, y, stripeW, 24);
    }
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, x, y, p.width, 52, 8);
    ctx.stroke();
  },
  animate(ctx, x, y, p, time) {
    ctx.fillStyle = '#fef08a';
    for (let i = 0; x + 14 + i * 24 <= x + p.width - 14; i++) {
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 0.005 + i);
      ctx.beginPath();
      ctx.arc(x + 14 + i * 24, y + 26, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
};
