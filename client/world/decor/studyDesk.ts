import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Study desk (130x52, top-left placed) with paper and a green banker's lamp. Blocks movement. */
export const studyDesk: DecorDraw<'study-desk'> = {
  kind: 'study-desk',
  label: 'Study desk',
  bounds: () => ({ x: 0, y: -14, width: 136, height: 72 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, x, y, 130, 52, 8);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    roundRectPath(ctx, x + 20, y + 14, 38, 24, 3);
    ctx.fill();
    const lampGlow = ctx.createRadialGradient(x + 98, y + 22, 3, x + 98, y + 22, 36);
    lampGlow.addColorStop(0, 'rgba(74, 222, 128, 0.35)');
    lampGlow.addColorStop(1, 'rgba(74, 222, 128, 0)');
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(x + 98, y + 22, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#15803d';
    roundRectPath(ctx, x + 86, y + 14, 24, 14, 5);
    ctx.fill();
  },
};
