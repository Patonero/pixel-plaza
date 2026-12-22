import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Tea counter (165x50, top-left placed) with a teapot and two cups. Blocks movement. */
export const teaCounter: DecorDraw<'tea-counter'> = {
  kind: 'tea-counter',
  label: 'Tea counter',
  bounds: () => ({ x: 0, y: 0, width: 165, height: 50 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#7c2d12';
    roundRectPath(ctx, x, y, 165, 50, 10);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(x + 50, y + 24, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(x + 100, y + 24, 6, 0, Math.PI * 2);
    ctx.arc(x + 127, y + 24, 6, 0, Math.PI * 2);
    ctx.fill();
  },
};
