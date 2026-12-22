import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Broken stone block with seams and moss (top-left placed). Blocks movement. */
export const rubbleBlock: DecorDraw<'rubble-block'> = {
  kind: 'rubble-block',
  label: 'Rubble block',
  bounds: (p) => ({ x: 0, y: 0, width: p.width + 3, height: p.height + 7 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
    roundRectPath(ctx, x + 3, y + 7, p.width, p.height, 6);
    ctx.fill();
    ctx.fillStyle = '#334155';
    roundRectPath(ctx, x, y, p.width, p.height, 6);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let bx = x + 34; bx < x + p.width - 10; bx += 46) {
      ctx.moveTo(bx, y + 3);
      ctx.lineTo(bx - 6, y + p.height - 3);
    }
    ctx.stroke();
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(x + 14, y + p.height - 8, 5, 0, Math.PI * 2);
    ctx.fill();
  },
};
