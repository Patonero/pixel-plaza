import type { DecorDraw } from './types';

/** Low ruined slate masonry wall with chipped edges, seams, and moss (top-left placed). Low cover. */
export const cryptRuinedWall: DecorDraw<'crypt-ruined-wall'> = {
  kind: 'crypt-ruined-wall',
  label: 'Ruined wall',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    const w = p.width;
    const h = p.height;

    // 4px bottom-right drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.fillRect(x + 4, y + 5, w - 2, h - 2);

    // Base slate masonry (lighter than tall walls so low cover reads at a glance)
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

    // Top-face stone course bevels & seams along the longer axis
    const horizontal = w >= h;
    ctx.fillStyle = '#475569';
    if (horizontal) {
      const courseH = Math.max(6, Math.min(14, Math.floor((h - 8) * 0.48)));
      const segW = 38;
      for (let bx = x + 4; bx < x + w - 8; bx += segW + 4) {
        const bw = Math.min(segW, x + w - 4 - bx);
        if (bw > 6) ctx.fillRect(bx, y + 4, bw, courseH);
      }
      // Stone seams & diagonal fracture
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let sx = x + 40; sx < x + w - 12; sx += 42) {
        ctx.moveTo(sx, y + 2);
        ctx.lineTo(sx, y + h - 2);
      }
      if (w >= 60 && h >= 24) {
        const cx = x + Math.floor(w * 0.5);
        ctx.moveTo(cx - 2, y + Math.floor(h * 0.45));
        ctx.lineTo(cx + 5, y + h - 6);
      }
      ctx.stroke();
    } else {
      const courseW = Math.max(6, Math.min(14, Math.floor((w - 8) * 0.48)));
      const segH = 38;
      for (let by = y + 4; by < y + h - 8; by += segH + 4) {
        const bh = Math.min(segH, y + h - 4 - by);
        if (bh > 6) ctx.fillRect(x + 4, by, courseW, bh);
      }
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let sy = y + 40; sy < y + h - 12; sy += 42) {
        ctx.moveTo(x + 2, sy);
        ctx.lineTo(x + w - 2, sy);
      }
      if (h >= 60 && w >= 24) {
        const cy = y + Math.floor(h * 0.5);
        ctx.moveTo(x + Math.floor(w * 0.45), cy - 2);
        ctx.lineTo(x + w - 6, cy + 5);
      }
      ctx.stroke();
    }

    // Chipped corner notches
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x + 1, y + 1, 5, 5);
    ctx.fillRect(x + w - 6, y + h - 6, 5, 5);

    // Subtle moss patch
    ctx.fillStyle = 'rgba(52, 211, 153, 0.35)';
    ctx.beginPath();
    ctx.arc(x + Math.min(22, w * 0.3), y + Math.min(12, h * 0.35), 5, 0, Math.PI * 2);
    ctx.fill();
  },
};
