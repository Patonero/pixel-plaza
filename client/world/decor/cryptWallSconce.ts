import type { DecorDraw } from './types';

let lanternGlow: CanvasGradient | null = null;
function makeLanternGlow(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 38);
  g.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
  g.addColorStop(0.5, 'rgba(251, 191, 36, 0.16)');
  g.addColorStop(1, 'rgba(251, 191, 36, 0)');
  return g;
}

/** Non-colliding wall-mounted iron lantern sconce with flickering warm amber glow (top-left placed). */
export const cryptWallSconce: DecorDraw<'crypt-wall-sconce'> = {
  kind: 'crypt-wall-sconce',
  label: 'Wall sconce',
  bounds: () => ({ x: 0, y: 0, width: 20, height: 20 }),
  draw(ctx, x, y) {
    const cx = x + 10;
    const cy = y + 10;

    // Iron mounting bracket arms
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 8, cy - 2, 16, 4);
    ctx.fillRect(cx - 2, cy - 8, 4, 16);

    // Circular iron lantern housing
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Warm amber core (visible in static thumbnails too)
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    const cx = x + 10;
    const cy = y + 10;
    const flicker = 0.82 + 0.18 * Math.sin(time * 0.012 + cx * 0.04 + cy * 0.03);

    lanternGlow ??= makeLanternGlow(ctx);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = flicker;
    ctx.fillStyle = lanternGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.8 + 0.9 * flicker, 0, Math.PI * 2);
    ctx.fill();
  },
};
