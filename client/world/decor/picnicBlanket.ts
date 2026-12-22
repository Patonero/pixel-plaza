import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Checkered picnic blanket (128x92, top-left placed). */
export const picnicBlanket: DecorDraw<'picnic-blanket'> = {
  kind: 'picnic-blanket',
  label: 'Picnic blanket',
  bounds: () => ({ x: 0, y: 0, width: 128, height: 92 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#fff1f2';
    roundRectPath(ctx, x, y, 128, 92, 10);
    ctx.fill();
    ctx.fillStyle = '#fb7185';
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        if ((r + c) % 2 === 0) ctx.fillRect(x + 4 + c * 20, y + 4 + r * 21, 20, 21);
      }
    }
  },
};
