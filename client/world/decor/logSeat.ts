import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Sitting log (52x16), rotated about its centre. */
export const logSeat: DecorDraw<'log-seat'> = {
  kind: 'log-seat',
  label: 'Log seat',
  bounds: () => ({ x: -27, y: -27, width: 54, height: 54 }),
  draw(ctx, x, y, p) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.rotation);
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, -26, -8, 52, 16, 7);
    ctx.fill();
    ctx.fillStyle = '#a16207';
    roundRectPath(ctx, -23, -5, 46, 5, 3);
    ctx.fill();
    ctx.restore();
  },
};
