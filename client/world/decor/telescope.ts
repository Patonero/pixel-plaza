import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Telescope on a round stand. Blocks movement. */
export const telescope: DecorDraw<'telescope'> = {
  kind: 'telescope',
  label: 'Telescope',
  bounds: () => ({ x: -28, y: -28, width: 56, height: 56 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.55);
    ctx.fillStyle = '#eab308';
    roundRectPath(ctx, -18, -5, 38, 10, 4);
    ctx.fill();
    ctx.restore();
  },
};
