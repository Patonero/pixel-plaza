import type { DecorDraw } from './types';

/** Wooden bench, horizontal or vertical. Decor only: a sittable bench is a `seat` prop. */
export const bench: DecorDraw<'bench'> = {
  kind: 'bench',
  label: 'Bench',
  animated: false,
  bounds: (p) => (p.vertical ? { x: -12, y: -p.width / 2 - 2, width: 24, height: p.width + 6 } : { x: -p.width / 2 - 2, y: -14, width: p.width + 4, height: 24 }),
  draw(ctx, x, y, p) {
    const w = p.vertical ? 18 : p.width;
    const h = p.vertical ? p.width : 18;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(x - w / 2 + 2, y - h / 2 + 4, w, h);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = '#b45309';
    if (p.vertical) for (let i = 0; i < 3; i++) ctx.fillRect(x - w / 2 + 1 + i * 6, y - h / 2 + 1, 4, h - 2);
    else for (let i = 0; i < 3; i++) ctx.fillRect(x - w / 2 + 1, y - h / 2 + 1 + i * 6, w - 2, 4);
  },
};
