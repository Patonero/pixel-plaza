import type { DecorDraw } from './types';

/** Flagstone path from (x, y) to (x + dx, y + dy): edge stroke, then a narrower fill, round caps. */
export const pathSegment: DecorDraw<'path-segment'> = {
  kind: 'path-segment',
  label: 'Path',
  bounds: (p) => {
    const h = p.width / 2;
    return { x: Math.min(0, p.dx) - h, y: Math.min(0, p.dy) - h, width: Math.abs(p.dx) + p.width, height: Math.abs(p.dy) + p.width };
  },
  draw(ctx, x, y, p) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = p.edge;
    ctx.lineWidth = p.width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + p.dx, y + p.dy);
    ctx.stroke();
    ctx.strokeStyle = p.fill;
    ctx.lineWidth = p.width - 12;
    ctx.stroke();
    ctx.restore();
  },
};
