import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Plush armchair facing down. Decor only: sitting is a `seat` prop. */
export const armchair: DecorDraw<'armchair'> = {
  kind: 'armchair',
  label: 'Armchair',
  bounds: () => ({ x: -28, y: -22, width: 56, height: 47 }),
  draw(ctx, x, y) {
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 9, 6, 0.32)';
    roundRectPath(ctx, x - 28, y - 17, 56, 42, 14);
    ctx.fill();

    // Walnut wooden outer frame
    ctx.fillStyle = '#4a2f22';
    roundRectPath(ctx, x - 26, y - 22, 52, 42, 13);
    ctx.fill();
    ctx.strokeStyle = '#261a16';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Plush backrest cushion
    ctx.fillStyle = '#9a3412';
    roundRectPath(ctx, x - 22, y - 20, 44, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#c2410c';
    roundRectPath(ctx, x - 18, y - 18, 36, 9, 5);
    ctx.fill();

    // Plush seat cushion
    ctx.fillStyle = '#b45309';
    roundRectPath(ctx, x - 18, y - 6, 36, 22, 7);
    ctx.fill();
    ctx.fillStyle = '#d97706';
    roundRectPath(ctx, x - 14, y - 3, 28, 14, 5);
    ctx.fill();

    // Rolled armrests
    ctx.fillStyle = '#7c2d12';
    roundRectPath(ctx, x - 26, y - 12, 9, 28, 4.5);
    ctx.fill();
    roundRectPath(ctx, x + 17, y - 12, 9, 28, 4.5);
    ctx.fill();

    // Subtle golden tuft buttons on backrest
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(x - 7, y - 13, 1.5, 0, Math.PI * 2);
    ctx.arc(x + 7, y - 13, 1.5, 0, Math.PI * 2);
    ctx.fill();
  },
};
