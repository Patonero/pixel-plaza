import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Arcade cabinet seen from above (56x46, top-left placed); the screen glows per frame. */
export const arcadeCabinet: DecorDraw<'arcade-cabinet'> = {
  kind: 'arcade-cabinet',
  label: 'Arcade cabinet',
  bounds: () => ({ x: 0, y: 0, width: 56, height: 46 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#1e1b4b';
    roundRectPath(ctx, x, y, 56, 46, 7);
    ctx.fill();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(x + 19, y + 38, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(x + 36, y + 38, 2.4, 0, Math.PI * 2);
    ctx.arc(x + 43, y + 36, 2.4, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, p, time) {
    // Phase from position: neighbouring cabinets flicker out of step
    ctx.globalAlpha = 0.72 + 0.28 * Math.sin(time * 0.006 + x * 0.0274);
    ctx.fillStyle = p.screen;
    roundRectPath(ctx, x + 8, y + 8, 40, 22, 4);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};
