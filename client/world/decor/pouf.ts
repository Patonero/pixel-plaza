import type { DecorDraw } from './types';

/** Tufted velvet pouf. Decor only: sitting is a `seat` prop. */
export const pouf: DecorDraw<'pouf'> = {
  kind: 'pouf',
  label: 'Pouf',
  bounds: () => ({ x: -23, y: -21, width: 46, height: 44 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 9, 6, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 23, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.arc(x, y, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#a13d1a';
    ctx.beginPath();
    ctx.arc(x, y - 1, 16, 0, Math.PI * 2);
    ctx.fill();

    // Tufted radial stitching lines
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.35)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 3, y - 1 + Math.sin(a) * 3);
      ctx.lineTo(x + Math.cos(a) * 15, y - 1 + Math.sin(a) * 15);
      ctx.stroke();
    }

    // Center velvet button
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(x, y - 1, 3.2, 0, Math.PI * 2);
    ctx.fill();
  },
};
