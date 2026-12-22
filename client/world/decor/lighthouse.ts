import type { DecorDraw } from './types';

let beam: CanvasGradient | null = null;
function makeBeam(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 16, 0, 0, 210);
  g.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
  g.addColorStop(1, 'rgba(254, 240, 138, 0)');
  return g;
}

/** Lighthouse seen from above with a rotating beam. Blocks movement. */
export const lighthouse: DecorDraw<'lighthouse'> = {
  kind: 'lighthouse',
  label: 'Lighthouse',
  bounds: () => ({ x: -56, y: -56, width: 112, height: 118 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
    ctx.beginPath();
    ctx.arc(x, y + 6, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(x, y, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(x, y, 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    beam ??= makeBeam(ctx);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.0008);
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 210, -0.26, 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },
};
