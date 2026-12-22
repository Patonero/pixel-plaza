import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

const SPECIMEN_COLORS = ['#7dd3fc', '#fde047', '#f9a8d4'];

/** Museum display case (124x44, top-left placed): mahogany base and a lit vitrine with three specimens. Blocks movement. */
export const museumCase: DecorDraw<'museum-case'> = {
  kind: 'museum-case',
  label: 'Display case',
  bounds: () => ({ x: -2, y: 0, width: 128, height: 48 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    roundRectPath(ctx, x - 2, y + 4, 128, 44, 9);
    ctx.fill();
    ctx.fillStyle = '#4a2511';
    roundRectPath(ctx, x, y, 124, 44, 8);
    ctx.fill();
    ctx.fillStyle = '#633219';
    roundRectPath(ctx, x + 2, y + 2, 120, 38, 7);
    ctx.fill();
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 2;
    roundRectPath(ctx, x, y, 124, 44, 8);
    ctx.stroke();

    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, x + 8, y + 6, 108, 30, 5);
    ctx.fill();
    const glass = ctx.createLinearGradient(x + 8, y + 6, x + 116, y + 36);
    glass.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
    glass.addColorStop(0.5, 'rgba(224, 242, 254, 0.16)');
    glass.addColorStop(1, 'rgba(251, 191, 36, 0.3)');
    ctx.fillStyle = glass;
    roundRectPath(ctx, x + 8, y + 6, 108, 30, 5);
    ctx.fill();

    for (let i = 0; i < 3; i++) {
      const px = x + 30 + i * 32;
      ctx.fillStyle = '#78350f';
      roundRectPath(ctx, px - 9, y + 25, 18, 7, 2);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = SPECIMEN_COLORS[i]!;
      ctx.beginPath();
      if (i === 0) ctx.ellipse(px, y + 18, 6, 3.4, -0.15, 0, Math.PI * 2);
      else if (i === 1) ctx.arc(px, y + 18, 4.5, 0, Math.PI * 2);
      else ctx.ellipse(px, y + 18, 4.8, 3.8, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 15, y + 31);
    ctx.lineTo(x + 26, y + 9);
    ctx.moveTo(x + 66, y + 31);
    ctx.lineTo(x + 77, y + 9);
    ctx.stroke();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, x + 8, y + 6, 108, 30, 5);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(x + 4, y + 4, 1.8, 0, Math.PI * 2);
    ctx.arc(x + 120, y + 4, 1.8, 0, Math.PI * 2);
    ctx.arc(x + 4, y + 40, 1.8, 0, Math.PI * 2);
    ctx.arc(x + 120, y + 40, 1.8, 0, Math.PI * 2);
    ctx.fill();
  },
};
