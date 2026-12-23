import type { DecorDraw } from './types';

/** See-through iron grate with frame rails and spaced bars (top-left placed). Blocks movement, not sight. */
export const cryptIronGrate: DecorDraw<'crypt-iron-grate'> = {
  kind: 'crypt-iron-grate',
  label: 'Iron grate',
  bounds: (p) =>
    p.vertical ? { x: 0, y: 0, width: 20, height: p.length } : { x: 0, y: 0, width: p.length, height: 20 },
  draw(ctx, x, y, p) {
    const len = p.length;

    if (p.vertical) {
      // Subtle bar shadows (leave gaps transparent so players read it as see-through)
      ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
      ctx.fillRect(x + 4, y + 3, 4, len - 2);
      ctx.fillRect(x + 16, y + 3, 4, len - 2);
      for (let by = y + 12; by < y + len - 6; by += 12) {
        ctx.fillRect(x + 5, by + 2, 12, 3);
      }

      // Horizontal iron bars spanning the gap
      for (let by = y + 12; by < y + len - 6; by += 12) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(x + 3, by, 14, 3.5);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x + 3, by, 14, 1);
      }

      // Outer vertical iron rails
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 1, y + 1, 4, len - 2);
      ctx.fillRect(x + 15, y + 1, 4, len - 2);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(x + 2, y + 1, 1.2, len - 2);
      ctx.fillRect(x + 16, y + 1, 1.2, len - 2);

      // End mounting caps
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.2;
      ctx.fillRect(x + 1, y + 1, 18, 5);
      ctx.strokeRect(x + 1, y + 1, 18, 5);
      ctx.fillRect(x + 1, y + len - 6, 18, 5);
      ctx.strokeRect(x + 1, y + len - 6, 18, 5);
    } else {
      // Subtle bar shadows (transparent interior gaps)
      ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
      ctx.fillRect(x + 3, y + 4, len - 2, 4);
      ctx.fillRect(x + 3, y + 16, len - 2, 4);
      for (let bx = x + 12; bx < x + len - 6; bx += 12) {
        ctx.fillRect(bx + 2, y + 5, 3, 12);
      }

      // Vertical iron bars spanning the gap
      for (let bx = x + 12; bx < x + len - 6; bx += 12) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(bx, y + 3, 3.5, 14);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(bx, y + 3, 1, 14);
      }

      // Outer horizontal iron rails
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 1, y + 1, len - 2, 4);
      ctx.fillRect(x + 1, y + 15, len - 2, 4);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(x + 1, y + 2, len - 2, 1.2);
      ctx.fillRect(x + 1, y + 16, len - 2, 1.2);

      // End mounting caps
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.2;
      ctx.fillRect(x + 1, y + 1, 5, 18);
      ctx.strokeRect(x + 1, y + 1, 5, 18);
      ctx.fillRect(x + len - 6, y + 1, 5, 18);
      ctx.strokeRect(x + len - 6, y + 1, 5, 18);
    }
  },
};
