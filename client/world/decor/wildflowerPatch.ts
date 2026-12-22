import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

const PATCH_COLORS = ['#fef08a', '#fbcfe8', '#7dd3fc', '#fde047', '#c084fc', '#fed7aa'];

/** Glowing wildflower patch with a dewdrop shroom; soft glow and two fireflies per frame. */
export const wildflowerPatch: DecorDraw<'wildflower-patch'> = {
  kind: 'wildflower-patch',
  label: 'Wildflower patch',
  bounds: () => ({ x: -30, y: -20, width: 60, height: 40 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(190, 242, 100, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y + 1, 28, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f6212';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * 12, y + 1 + Math.sin(a) * 7, 7.5, 4.2, a, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < PATCH_COLORS.length; i++) {
      const a = i * 1.05 + 0.3;
      const r = i === 0 ? 3 : 11 + (i % 2) * 5;
      const fx = x + Math.cos(a) * r;
      const fy = y - 1 + Math.sin(a) * r * 0.62;
      ctx.fillStyle = PATCH_COLORS[i]!;
      ctx.beginPath();
      ctx.arc(fx, fy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fef3c7';
    roundRectPath(ctx, x + 12, y + 3, 4, 6, 1.5);
    ctx.fill();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(x + 14, y + 3, 5, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#fff1f2';
    ctx.beginPath();
    ctx.arc(x + 12.5, y + 1, 1.1, 0, Math.PI * 2);
    ctx.arc(x + 16, y + 1.5, 1, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    ctx.fillStyle = '#fef08a';
    ctx.globalAlpha = 0.14 * (0.55 + 0.45 * Math.sin(time * 0.004));
    ctx.beginPath();
    ctx.ellipse(x, y, 30, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 2; i++) {
      const fx = x - 8 + i * 16 + Math.sin(time * 0.0028 + i * 2.4) * 6;
      const fy = y - 9 + i * 8 + Math.cos(time * 0.0032 + i * 1.9) * 4;
      const alpha = 0.45 + 0.55 * Math.abs(Math.sin(time * 0.005 + i * 2.2));
      ctx.fillStyle = '#fef08a';
      ctx.globalAlpha = 0.35 * alpha;
      ctx.beginPath();
      ctx.arc(fx, fy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
};
