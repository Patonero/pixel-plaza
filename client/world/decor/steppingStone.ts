import type { DecorDraw } from './types';

/** Flat trail stone with a drop shadow; `light` alternates the shade along a trail. */
export const steppingStone: DecorDraw<'stepping-stone'> = {
  kind: 'stepping-stone',
  label: 'Stepping stone',
  bounds: (p) => ({ x: -p.rx, y: -p.ry, width: p.rx * 2, height: p.ry * 2 + 3 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = 'rgba(6, 26, 20, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2.5, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.light ? '#577368' : '#4b665c';
    ctx.beginPath();
    ctx.ellipse(x, y, p.rx, p.ry, p.rotation, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  },
};
