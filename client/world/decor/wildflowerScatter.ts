import type { DecorDraw } from './types';

const COLORS = ['#fef08a', '#fbcfe8', '#e0f2fe', '#fed7aa'];

/** Wildflower dots spread over an area (top-left placed) in a fixed pseudo-random pattern. */
export const wildflowerScatter: DecorDraw<'wildflower-scatter'> = {
  kind: 'wildflower-scatter',
  label: 'Wildflowers',
  bounds: (p) => ({ x: -4, y: -4, width: p.width + 8, height: p.height + 8 }),
  draw(ctx, x, y, p) {
    for (let i = 0; i < p.count; i++) {
      ctx.fillStyle = COLORS[i % COLORS.length]!;
      ctx.beginPath();
      ctx.arc(x + ((i * 97) % p.width), y + ((i * 67) % p.height), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};
