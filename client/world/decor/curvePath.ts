import type { DecorDraw } from './types';

/** Curved dirt path from (x, y) through control (x + cx, y + cy) to (x + dx, y + dy), round caps. */
export const curvePath: DecorDraw<'curve-path'> = {
  kind: 'curve-path',
  label: 'Curved path',
  bounds: (p) => {
    const h = p.width / 2;
    const minX = Math.min(0, p.cx, p.dx);
    const minY = Math.min(0, p.cy, p.dy);
    return { x: minX - h, y: minY - h, width: Math.max(0, p.cx, p.dx) - minX + p.width, height: Math.max(0, p.cy, p.dy) - minY + p.width };
  },
  draw(ctx, x, y, p) {
    ctx.save();
    ctx.strokeStyle = p.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = p.width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + p.cx, y + p.cy, x + p.dx, y + p.dy);
    ctx.stroke();
    ctx.restore();
  },
};
