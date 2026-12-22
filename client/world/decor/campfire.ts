import type { DecorDraw } from './types';

let glow: CanvasGradient | null = null;
function makeGlow(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 95);
  g.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
  g.addColorStop(1, 'rgba(251, 146, 60, 0)');
  return g;
}

/** Campfire clearing: ground circles, stone ring, crossed wood; glow and flames per frame. Blocks the pit. */
export const campfire: DecorDraw<'campfire'> = {
  kind: 'campfire',
  label: 'Campfire',
  bounds: () => ({ x: -98, y: -98, width: 196, height: 196 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#c4b59b';
    ctx.beginPath();
    ctx.arc(x, y, 98, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d6c8b0';
    ctx.beginPath();
    ctx.arc(x, y, 86, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#64748b' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(x + Math.cos(angle) * 26, y + Math.sin(angle) * 26, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 14, y - 10);
    ctx.lineTo(x + 14, y + 10);
    ctx.moveTo(x + 14, y - 10);
    ctx.lineTo(x - 14, y + 10);
    ctx.stroke();
    ctx.lineCap = 'butt';
  },
  animate(ctx, x, y, _p, time) {
    // One gradient at the origin, made once; flicker scales it through globalAlpha
    glow ??= makeGlow(ctx);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 0.85 + Math.sin(time * 0.015) * 0.15;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 95, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const flameH = 22 + Math.sin(time * 0.018) * 4;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(x, y - 4, 13, flameH * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 7.5, flameH * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  },
};
