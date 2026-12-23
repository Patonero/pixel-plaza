import type { DecorDraw } from './types';

/** Square dark masonry buttress / corner cap with beveled top face so 90° wall corners join cleanly (top-left placed). */
export const cryptWallPost: DecorDraw<'crypt-wall-post'> = {
  kind: 'crypt-wall-post',
  label: 'Wall post',
  bounds: () => ({ x: 0, y: 0, width: 40, height: 40 }),
  draw(ctx, x, y) {
    // Drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.fillRect(x + 4, y + 5, 38, 38);

    // Tall dark masonry outer pillar
    ctx.fillStyle = '#1e2638';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.5;
    ctx.fillRect(x + 1.5, y + 1.5, 37, 37);
    ctx.strokeRect(x + 1.5, y + 1.5, 37, 37);

    // Beveled mid step
    ctx.fillStyle = '#252f45';
    ctx.fillRect(x + 5, y + 5, 30, 30);

    // Corner miter seams
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 2);
    ctx.lineTo(x + 9, y + 9);
    ctx.moveTo(x + 38, y + 2);
    ctx.lineTo(x + 31, y + 9);
    ctx.moveTo(x + 2, y + 38);
    ctx.lineTo(x + 9, y + 31);
    ctx.moveTo(x + 38, y + 38);
    ctx.lineTo(x + 31, y + 31);
    ctx.stroke();

    // Raised top-face cap
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x + 9, y + 9, 22, 22);
    ctx.strokeRect(x + 9, y + 9, 22, 22);

    // Subtle top-left bevel highlight
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(x + 10, y + 10, 20, 4);
  },
};
