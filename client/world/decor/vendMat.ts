import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

const DASH = [6, 5];
const NO_DASH: number[] = [];

/** Dashed pop-up vending mat (96x72, top-left placed). */
export const vendMat: DecorDraw<'vend-mat'> = {
  kind: 'vend-mat',
  label: 'Vending mat',
  bounds: () => ({ x: 0, y: 0, width: 96, height: 72 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
    ctx.strokeStyle = 'rgba(154, 52, 18, 0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash(DASH);
    roundRectPath(ctx, x, y, 96, 72, 12);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
  },
};
