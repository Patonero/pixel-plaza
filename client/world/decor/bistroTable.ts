import type { DecorDraw } from './types';

/** Round café table with a flower; blocks movement. */
export const bistroTable: DecorDraw<'bistro-table'> = {
  kind: 'bistro-table',
  label: 'Bistro table',
  bounds: () => ({ x: -22, y: -22, width: 44, height: 48 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y + 4, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.beginPath();
    ctx.arc(x, y, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(x - 5, y - 3, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(x - 5, y - 3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  },
};
