import type { DecorDraw } from './types';

/** Round canopy over a trunk; only the trunk collides. */
export const tree: DecorDraw<'tree'> = {
  kind: 'tree',
  label: 'Tree',
  animated: false,
  bounds: (p) => ({ x: -p.radius, y: -p.radius * 1.6, width: p.radius * 2, height: p.radius * 1.6 + p.radius * 0.35 }),
  draw(ctx, x, y, p) {
    const r = p.radius;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.15, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(x - r * 0.15, y - r * 0.6, r * 0.3, r * 0.7);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y - r * 0.75, r * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 1.05, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};
