import type { DecorDraw } from './types';

/** Round oak side table. Blocks movement. */
export const clubSideTable: DecorDraw<'club-side-table'> = {
  kind: 'club-side-table',
  label: 'Side table',
  bounds: () => ({ x: -25, y: -24, width: 50, height: 51 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 9, 6, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y + 5, 25, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5c3824';
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#382014';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#784b31';
    ctx.beginPath();
    ctx.arc(x, y - 1, 19.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  },
};
