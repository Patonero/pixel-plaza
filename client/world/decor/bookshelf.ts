import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

const BOOK_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316'];

/** Bookshelf seen from above (top-left placed); spine colours follow world position. Blocks movement. */
export const bookshelf: DecorDraw<'bookshelf'> = {
  kind: 'bookshelf',
  label: 'Bookshelf',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#3b2112';
    roundRectPath(ctx, x, y, p.width, p.height, 6);
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let bx = x + 8; bx < x + p.width - 12; bx += 11) {
      ctx.fillStyle = BOOK_COLORS[(((Math.round(bx + y)) % 6) + 6) % 6]!;
      ctx.fillRect(bx, y + 8, 8, p.height - 16);
    }
  },
};
