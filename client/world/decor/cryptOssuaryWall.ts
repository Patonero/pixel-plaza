import type { DecorDraw } from './types';

function drawSkull(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx - r * 0.48, cy - r * 0.15, r * 0.34, r * 0.34);
  ctx.fillRect(cx + r * 0.14, cy - r * 0.15, r * 0.34, r * 0.34);
}

/** Tall dark catacomb wall with recessed bone/skull niches along the longer axis (top-left placed). */
export const cryptOssuaryWall: DecorDraw<'crypt-ossuary-wall'> = {
  kind: 'crypt-ossuary-wall',
  label: 'Ossuary wall',
  bounds: (p) => ({ x: 0, y: 0, width: p.width, height: p.height }),
  draw(ctx, x, y, p) {
    const w = p.width;
    const h = p.height;

    // Ground shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.fillRect(x + 4, y + 5, w - 2, h - 2);

    // Tall dark masonry body
    ctx.fillStyle = '#1e2638';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.5;
    ctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
    ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

    // Subtle top-face trim
    ctx.fillStyle = '#252f45';
    ctx.fillRect(x + 4, y + 4, w - 8, h - 8);

    const horizontal = w >= h;
    if (horizontal) {
      const count = Math.max(1, Math.floor((w - 16) / 48));
      const padX = 12;
      const gap = 10;
      const nicheW = Math.max(16, Math.min(36, Math.floor((w - padX * 2 - gap * (count - 1)) / count)));
      const totalW = count * nicheW + (count - 1) * gap;
      const startX = x + Math.floor((w - totalW) / 2);
      const nicheH = Math.max(16, Math.min(32, h - 24));
      const nicheY = y + Math.floor((h - nicheH) / 2);

      for (let i = 0; i < count; i++) {
        const nx = startX + i * (nicheW + gap);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(nx, nicheY, nicheW, nicheH);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(nx, nicheY, nicheW, nicheH);

        // Pale bone/skull highlights inside alcove
        const r = Math.min(4.8, nicheW * 0.16, nicheH * 0.22);
        if (nicheW >= 26) {
          drawSkull(ctx, nx + nicheW * 0.34, nicheY + nicheH * 0.56, r);
          drawSkull(ctx, nx + nicheW * 0.68, nicheY + nicheH * 0.48, r);
        } else {
          drawSkull(ctx, nx + nicheW * 0.5, nicheY + nicheH * 0.52, r);
        }
      }
    } else {
      const count = Math.max(1, Math.floor((h - 16) / 48));
      const padY = 12;
      const gap = 10;
      const nicheH = Math.max(16, Math.min(36, Math.floor((h - padY * 2 - gap * (count - 1)) / count)));
      const totalH = count * nicheH + (count - 1) * gap;
      const startY = y + Math.floor((h - totalH) / 2);
      const nicheW = Math.max(16, Math.min(32, w - 24));
      const nicheX = x + Math.floor((w - nicheW) / 2);

      for (let i = 0; i < count; i++) {
        const ny = startY + i * (nicheH + gap);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(nicheX, ny, nicheW, nicheH);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(nicheX, ny, nicheW, nicheH);

        const r = Math.min(4.8, nicheW * 0.22, nicheH * 0.16);
        if (nicheH >= 26) {
          drawSkull(ctx, nicheX + nicheW * 0.48, ny + nicheH * 0.34, r);
          drawSkull(ctx, nicheX + nicheW * 0.54, ny + nicheH * 0.68, r);
        } else {
          drawSkull(ctx, nicheX + nicheW * 0.5, ny + nicheH * 0.5, r);
        }
      }
    }
  },
};
