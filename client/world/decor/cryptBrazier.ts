import { drawOctagonPath } from '../canvasUtils';
import type { DecorDraw } from './types';

let brazierGlow: CanvasGradient | null = null;
function makeBrazierGlow(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 3, 0, 0, 44);
  g.addColorStop(0, 'rgba(251, 191, 36, 0.52)');
  g.addColorStop(0.5, 'rgba(249, 115, 22, 0.2)');
  g.addColorStop(1, 'rgba(249, 115, 22, 0)');
  return g;
}

/** Octagonal iron fire bowl on a stone plinth with embers and animated amber flame (top-left placed). */
export const cryptBrazier: DecorDraw<'crypt-brazier'> = {
  kind: 'crypt-brazier',
  label: 'Crypt brazier',
  bounds: () => ({ x: 0, y: 0, width: 40, height: 40 }),
  draw(ctx, x, y) {
    const cx = x + 20;
    const cy = y + 20;

    // Ground drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.fillRect(x + 4, y + 5, 36, 36);

    // Stone plinth base
    ctx.fillStyle = '#252f45';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.fillRect(x + 2, y + 2, 36, 36);
    ctx.strokeRect(x + 2, y + 2, 36, 36);

    // Octagonal dark iron fire bowl
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    drawOctagonPath(ctx, cx, cy, 14);
    ctx.fill();
    ctx.stroke();

    // Glowing coal & ember bed
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(cx - 2, cy + 1, 5.5, 0, Math.PI * 2);
    ctx.arc(cx + 3, cy - 1, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Static amber center for thumbnails
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    const cx = x + 20;
    const cy = y + 20;
    const wave = Math.sin(time * 0.014 + cx * 0.03 + cy * 0.02);
    const wave2 = Math.cos(time * 0.019 + cx * 0.05);
    const flicker = 0.84 + 0.16 * wave;

    brazierGlow ??= makeBrazierGlow(ctx);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = flicker;
    ctx.fillStyle = brazierGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Flickering outer orange flame
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(cx + wave2 * 1.2, cy - 1.5, 7 + wave * 0.9, 8.5 + wave * 1.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner warm amber flame
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.ellipse(cx - wave2 * 0.7, cy - 1, 4.6 + wave * 0.6, 5.6 + wave * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bright core
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2 + 0.5 * flicker, 0, Math.PI * 2);
    ctx.fill();
  },
};
