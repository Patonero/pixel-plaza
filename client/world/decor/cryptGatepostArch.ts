import type { DecorDraw } from './types';

let sconceGlow: CanvasGradient | null = null;
function makeSconceGlow(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
  g.addColorStop(0, 'rgba(251, 191, 36, 0.58)');
  g.addColorStop(0.55, 'rgba(251, 191, 36, 0.16)');
  g.addColorStop(1, 'rgba(251, 191, 36, 0)');
  return g;
}

/** Tall dark slate choke pier with rusted iron portcullis bars and optional amber sconce (top-left placed). */
export const cryptGatepostArch: DecorDraw<'crypt-gatepost-arch'> = {
  kind: 'crypt-gatepost-arch',
  label: 'Gatepost arch',
  bounds: (p) =>
    p.vertical ? { x: 0, y: 0, width: 40, height: 100 } : { x: 0, y: 0, width: 100, height: 40 },
  draw(ctx, x, y, p) {
    const w = p.vertical ? 40 : 100;
    const h = p.vertical ? 100 : 40;

    // Ground shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.fillRect(x + 4, y + 4, w - 2, h - 2);

    if (p.vertical) {
      const pierY = p.flip ? y + 22 : y + 2;
      const capY = p.flip ? y + 70 : y + 6;
      const barsY = p.flip ? y + 2 : y + 78;
      const braceY = p.flip ? y + 14 : y + 83;

      // Rusted iron portcullis bars
      ctx.fillStyle = '#475569';
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(x + 8 + i * 10, barsY, 4, 20);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x + 9 + i * 10, barsY, 1.5, 20);
        ctx.fillStyle = '#475569';
      }
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 6, braceY, 28, 3);

      // Main dark stone pier
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.5;
      ctx.fillRect(x + 2, pierY, 36, 76);
      ctx.strokeRect(x + 2, pierY, 36, 76);

      // Carved top-face cap
      ctx.fillStyle = '#252f45';
      ctx.fillRect(x + 6, pierY + 4, 28, 68);
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 6, capY, 28, 24);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x + 6, capY, 28, 24);
    } else {
      const pierX = p.flip ? x + 22 : x + 2;
      const capX = p.flip ? x + 70 : x + 6;
      const barsX = p.flip ? x + 2 : x + 78;
      const braceX = p.flip ? x + 14 : x + 83;

      // Rusted iron portcullis bars
      ctx.fillStyle = '#475569';
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(barsX, y + 8 + i * 10, 20, 4);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(barsX, y + 9 + i * 10, 20, 1.5);
        ctx.fillStyle = '#475569';
      }
      ctx.fillStyle = '#334155';
      ctx.fillRect(braceX, y + 6, 3, 28);

      // Main dark stone pier
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.5;
      ctx.fillRect(pierX, y + 2, 76, 36);
      ctx.strokeRect(pierX, y + 2, 76, 36);

      // Carved top-face cap
      ctx.fillStyle = '#252f45';
      ctx.fillRect(pierX + 4, y + 6, 68, 28);
      ctx.fillStyle = '#334155';
      ctx.fillRect(capX, y + 6, 24, 28);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(capX, y + 6, 24, 28);
    }

    if (p.sconce) {
      const sx = x + (p.vertical ? 20 : p.flip ? 22 : 78);
      const sy = y + (p.vertical ? (p.flip ? 22 : 78) : 20);
      // Iron bracket & lantern housing
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Static warm core for editor thumbnails
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  animate(ctx, x, y, p, time) {
    if (!p.sconce) return;
    const sx = x + (p.vertical ? 20 : p.flip ? 22 : 78);
    const sy = y + (p.vertical ? (p.flip ? 22 : 78) : 20);
    const flicker = 0.84 + 0.16 * Math.sin(time * 0.011 + sx * 0.03 + sy * 0.02);

    sconceGlow ??= makeSconceGlow(ctx);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.globalAlpha = flicker;
    ctx.fillStyle = sconceGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(sx, sy, 2.8 + 0.7 * flicker, 0, Math.PI * 2);
    ctx.fill();
  },
};
