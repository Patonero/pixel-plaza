import type { DecorDraw } from './types';

/** Golden tide bell seen from above. Blocks movement. */
export const tideBell: DecorDraw<'tide-bell'> = {
  kind: 'tide-bell',
  label: 'Tide bell',
  bounds: () => ({ x: -22, y: -22, width: 44, height: 44 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  },
};
