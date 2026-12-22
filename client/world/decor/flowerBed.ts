import type { DecorDraw } from './types';

/** Soil bed with a grid of blooms; walkable. */
export const flowerBed: DecorDraw<'flower-bed'> = {
  kind: 'flower-bed',
  label: 'Flower bed',
  animated: false,
  bounds: (p) => ({ x: -p.width / 2, y: -p.height / 2, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    const left = x - p.width / 2;
    const top = y - p.height / 2;
    ctx.fillStyle = '#5b3a1e';
    ctx.fillRect(left, top, p.width, p.height);
    ctx.fillStyle = '#3f6212';
    ctx.fillRect(left + 2, top + 2, p.width - 4, p.height - 4);
    ctx.fillStyle = p.color;
    for (let fx = left + 8; fx < left + p.width - 4; fx += 12) {
      for (let fy = top + 8; fy < top + p.height - 4; fy += 10) {
        ctx.beginPath();
        ctx.arc(fx + ((fy - top) % 20 === 8 ? 0 : 5), fy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },
};
