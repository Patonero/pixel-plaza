import type { DecorDraw } from './types';

/** Night reflection pool with a moon glint; one ripple per frame. Blocks movement. */
export const reflectionPool: DecorDraw<'reflection-pool'> = {
  kind: 'reflection-pool',
  label: 'Reflection pool',
  bounds: () => ({ x: -56, y: -56, width: 112, height: 112 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(x, y, 56, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(x - 8, y - 8, 6, x, y, 48);
    g.addColorStop(0, '#818cf8');
    g.addColorStop(0.7, '#312e81');
    g.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(254, 249, 195, 0.78)';
    ctx.beginPath();
    ctx.arc(x - 12, y - 10, 9, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    const r = ((time * 0.022) % 32) + 8;
    ctx.strokeStyle = '#c7d2fe';
    ctx.globalAlpha = Math.max(0, 1 - r / 40) * 0.65;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  },
};
