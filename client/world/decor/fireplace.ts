import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

let glow: CanvasGradient | null = null;
function makeGlow(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 155);
  g.addColorStop(0, 'rgba(251, 146, 60, 0.35)');
  g.addColorStop(1, 'rgba(251, 146, 60, 0)');
  return g;
}

/** Stone fireplace (160x48, top-left placed); hearth glow and flames per frame. Blocks movement. */
export const fireplace: DecorDraw<'fireplace'> = {
  kind: 'fireplace',
  label: 'Fireplace',
  bounds: () => ({ x: 0, y: 0, width: 160, height: 48 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#475569';
    roundRectPath(ctx, x, y, 160, 48, 8);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, x + 35, y + 26, 90, 22, 6);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    const flicker = 0.85 + Math.sin(time * 0.015) * 0.15;
    // One gradient at the origin, made once; flicker scales it through globalAlpha
    glow ??= makeGlow(ctx);
    ctx.save();
    ctx.translate(x + 80, y + 57);
    ctx.globalAlpha = flicker;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 155, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(x + 80, y + 40, 26, 9 + flicker * 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(x + 80, y + 41, 14, 5 + flicker * 2, 0, 0, Math.PI * 2);
    ctx.fill();
  },
};
