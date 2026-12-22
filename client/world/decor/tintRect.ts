import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Tinted rounded area, e.g. a park clearing (top-left placed). */
export const tintRect: DecorDraw<'tint-rect'> = {
  kind: 'tint-rect',
  label: 'Tint area',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    roundRectPath(ctx, x, y, p.width, p.height, p.radius);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};
