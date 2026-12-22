import { drawFourPointStarPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Stone fountain: basin, water and spout; ripples, spout bubble and a wish-coin glint on the south rim per frame. */
export const fountain: DecorDraw<'fountain'> = {
  kind: 'fountain',
  label: 'Fountain',
  bounds: () => ({ x: -62, y: -62, width: 124, height: 136 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y + 5, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(x, y, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const waterGrad = ctx.createRadialGradient(x - 10, y - 10, 8, x, y, 48);
    waterGrad.addColorStop(0, '#7dd3fc');
    waterGrad.addColorStop(1, '#0284c7');
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.arc(x, y, 47, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2;
    for (let k = 0; k < 2; k++) {
      const r = ((time * 0.028 + k * 17) % 34) + 10;
      ctx.globalAlpha = Math.max(0, 1 - (r - 10) / 34) * 0.55;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(x, y, 5 + Math.sin(time * 0.009) * 2, 0, Math.PI * 2);
    ctx.fill();

    // Wish-coin glint on the south rim
    const cy = y + 64;
    const wishCycle = (time * 0.00055) % 1;
    const wishRadius = 5 + wishCycle * 15;
    ctx.strokeStyle = '#facc15';
    ctx.globalAlpha = (1 - wishCycle) * 0.65;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, cy, wishRadius, wishRadius * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();
    const coinGlint = 0.55 + 0.45 * Math.sin(time * 0.006);
    ctx.save();
    ctx.translate(x, cy);
    ctx.fillStyle = '#fef08a';
    ctx.globalAlpha = 0.42 * coinGlint;
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.globalAlpha = 0.7 + 0.3 * coinGlint;
    drawFourPointStarPath(ctx, 4.8 * (0.8 + 0.25 * coinGlint));
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  },
};
