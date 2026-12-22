import { drawFourPointStarPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Fallen sakura petals with two twinkling glints. */
export const petalCluster: DecorDraw<'petal-cluster'> = {
  kind: 'petal-cluster',
  label: 'Petal cluster',
  bounds: () => ({ x: -22, y: -13, width: 44, height: 26 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(244, 114, 182, 0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y + 1, 21, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.ellipse(x - 11, y + 3, 5.5, 2.8, -0.45, 0, Math.PI * 2);
    ctx.ellipse(x + 11, y + 2, 5.2, 2.6, 0.5, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 7; i++) {
      const a = i * 0.92;
      const r = i === 0 ? 0 : 7 + (i % 3) * 3.2;
      ctx.fillStyle = i % 2 === 0 ? '#fbcfe8' : '#f472b6';
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.58, 4.2, 2.5, a, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  animate(ctx, x, y, _p, time) {
    ctx.fillStyle = '#fff1f2';
    for (let i = 0; i < 2; i++) {
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.0042 + i * 2.1));
      ctx.save();
      ctx.translate(x - 6 + i * 13, y - 4 + i * 7);
      ctx.globalAlpha = 0.75 * twinkle;
      drawFourPointStarPath(ctx, 3.6 * (0.7 + 0.35 * twinkle));
      ctx.fill();
      ctx.restore();
    }
  },
};
