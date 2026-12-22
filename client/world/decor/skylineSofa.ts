import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Three-seat sofa seen from above (210x46, top-left placed). Blocks movement. */
export const skylineSofa: DecorDraw<'skyline-sofa'> = {
  kind: 'skyline-sofa',
  label: 'Sofa',
  bounds: () => ({ x: 0, y: 0, width: 210, height: 46 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#3b82f6';
    roundRectPath(ctx, x, y, 210, 46, 14);
    ctx.fill();
    ctx.fillStyle = '#60a5fa';
    for (let i = 0; i < 3; i++) {
      roundRectPath(ctx, x + 10 + i * 67, y + 8, i === 2 ? 56 : 60, 28, 8);
      ctx.fill();
    }
  },
};
