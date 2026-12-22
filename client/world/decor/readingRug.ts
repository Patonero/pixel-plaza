import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Crimson rug with a double gold border (top-left placed). */
export const readingRug: DecorDraw<'reading-rug'> = {
  kind: 'reading-rug',
  label: 'Rug',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#881337';
    roundRectPath(ctx, x, y, p.width, p.height, 16);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    roundRectPath(ctx, x + 14, y + 14, p.width - 28, p.height - 28, 10);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.4)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, x + 28, y + 28, p.width - 56, p.height - 56, 8);
    ctx.stroke();
  },
};
