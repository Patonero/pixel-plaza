import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Park bench seen from above (top-left of the seat). Decor only: sitting is a `seat` prop. */
export const gardenBench: DecorDraw<'garden-bench'> = {
  kind: 'garden-bench',
  label: 'Garden bench',
  bounds: (p) => ({ x: 0, y: -5, width: p.width, height: 23 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#92400e';
    roundRectPath(ctx, x, y, p.width, 18, 5);
    ctx.fill();
    ctx.fillStyle = '#b45309';
    roundRectPath(ctx, x + 2, y - 5, p.width - 4, 7, 3);
    ctx.fill();
  },
};
