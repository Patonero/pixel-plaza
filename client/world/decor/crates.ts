import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Cargo crate stack (top-left placed). Blocks movement. */
export const crates: DecorDraw<'crates'> = {
  kind: 'crates',
  label: 'Crates',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#92400e';
    roundRectPath(ctx, x, y, p.width, p.height, 8);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.stroke();
  },
};
