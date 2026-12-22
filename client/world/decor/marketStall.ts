import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Artisan stall (150x48, top-left placed) with an orange striped awning. Blocks movement. */
export const marketStall: DecorDraw<'market-stall'> = {
  kind: 'market-stall',
  label: 'Market stall',
  bounds: () => ({ x: 0, y: 0, width: 150, height: 48 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, x, y, 150, 48, 8);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#ea580c' : '#ffedd5';
      ctx.fillRect(x + i * 25, y, 25, 22);
    }
  },
};
