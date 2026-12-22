import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Plank deck (top-left placed). */
export const woodDeck: DecorDraw<'wood-deck'> = {
  kind: 'wood-deck',
  label: 'Wood deck',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#c89d72';
    roundRectPath(ctx, x, y, p.width, p.height, 18);
    ctx.fill();
    ctx.strokeStyle = '#9a6f47';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 76, 36, 0.2)';
    ctx.lineWidth = 1.2;
    for (let py = y + 20; py < y + p.height - 5; py += 18) {
      ctx.beginPath();
      ctx.moveTo(x + 6, py);
      ctx.lineTo(x + p.width - 6, py);
      ctx.stroke();
    }
  },
};
