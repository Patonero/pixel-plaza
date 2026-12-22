import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Town notice board (140x38, top-left placed) with pinned notes. Blocks movement. */
export const noticeBoard: DecorDraw<'notice-board'> = {
  kind: 'notice-board',
  label: 'Notice board',
  bounds: () => ({ x: 0, y: 0, width: 140, height: 38 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, x, y, 140, 38, 6);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(x + 14, y + 7, 26, 20);
    ctx.fillRect(x + 50, y + 9, 30, 18);
    ctx.fillRect(x + 90, y + 6, 28, 22);
  },
};
