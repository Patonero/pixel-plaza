import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Arcade carpet with a neon diamond pattern (top-left placed). */
export const arcadeCarpet: DecorDraw<'arcade-carpet'> = {
  kind: 'arcade-carpet',
  label: 'Arcade carpet',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#312e81';
    roundRectPath(ctx, x, y, p.width, p.height, 18);
    ctx.fill();
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.lineWidth = 1.5;
    for (let dx = x + 35; dx <= x + p.width - 35; dx += 48) {
      for (let dy = y + 90; dy <= y + p.height - 35; dy += 38) {
        ctx.beginPath();
        ctx.moveTo(dx, dy - 10);
        ctx.lineTo(dx + 12, dy);
        ctx.lineTo(dx, dy + 10);
        ctx.lineTo(dx - 12, dy);
        ctx.closePath();
        ctx.stroke();
      }
    }
  },
};
