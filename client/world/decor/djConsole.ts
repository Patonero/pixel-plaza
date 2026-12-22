import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** DJ console (175x50, top-left placed) with a bouncing equaliser. Blocks movement. */
export const djConsole: DecorDraw<'dj-console'> = {
  kind: 'dj-console',
  label: 'DJ console',
  bounds: () => ({ x: 0, y: 0, width: 175, height: 50 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#1e1b4b';
    roundRectPath(ctx, x, y, 175, 50, 10);
    ctx.fill();
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  },
  animate(ctx, x, y, _p, time) {
    for (let i = 0; i < 8; i++) {
      const h = 8 + Math.abs(Math.sin(time * 0.008 + i * 0.9)) * 20;
      ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#e879f9';
      ctx.fillRect(x + 18 + i * 18, y + 37 - h, 10, h);
    }
  },
};
