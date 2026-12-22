import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Bar counter with neon glasses (165x48, top-left placed). Blocks movement. */
export const neonBar: DecorDraw<'neon-bar'> = {
  kind: 'neon-bar',
  label: 'Neon bar',
  bounds: () => ({ x: 0, y: 0, width: 165, height: 48 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#500724';
    roundRectPath(ctx, x, y, 165, 48, 10);
    ctx.fill();
    ctx.strokeStyle = '#f472b6';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#fb7185';
      ctx.beginPath();
      ctx.arc(x + 28 + i * 36, y + 23, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};
