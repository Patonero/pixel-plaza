import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Obsidian slab with a faint gold edge (top-left placed). Blocks movement. */
export const obsidianSlab: DecorDraw<'obsidian-slab'> = {
  kind: 'obsidian-slab',
  label: 'Obsidian slab',
  bounds: (p) => ({ x: 0, y: 0, width: p.width + 3, height: p.height + 7 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = 'rgba(5, 2, 12, 0.55)';
    roundRectPath(ctx, x + 3, y + 7, p.width, p.height, 6);
    ctx.fill();
    ctx.fillStyle = '#1e1033';
    roundRectPath(ctx, x, y, p.width, p.height, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  },
};
