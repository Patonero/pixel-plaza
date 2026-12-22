import type { DecorDraw } from './types';

/** Lamp post with a flickering glow. */
export const lantern: DecorDraw<'lantern'> = {
  kind: 'lantern',
  label: 'Lantern',
  bounds: () => ({ x: -16, y: -54, width: 32, height: 60 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.fillRect(x - 2, y - 34, 4, 36);
  },
  animate(ctx, x, y, p, time) {
    const flicker = 0.75 + 0.25 * Math.sin(time / 180 + x * 0.05);
    ctx.globalAlpha = 0.28 * flicker;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y - 38, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - 6, y - 45, 12, 3);
    ctx.fillStyle = p.color;
    ctx.fillRect(x - 5, y - 42, 10, 9);
  },
};
