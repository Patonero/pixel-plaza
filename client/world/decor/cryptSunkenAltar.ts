import type { DecorDraw } from './types';

let runeGlow: CanvasGradient | null = null;
function makeRuneGlow(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
  g.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
  g.addColorStop(0.6, 'rgba(56, 189, 248, 0.16)');
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  return g;
}

/** Tiered carved dark stone altar with pulsing spectral cyan diamond rune inlay (top-left placed). */
export const cryptSunkenAltar: DecorDraw<'crypt-sunken-altar'> = {
  kind: 'crypt-sunken-altar',
  label: 'Sunken altar',
  bounds: (p) =>
    p.vertical ? { x: 0, y: 0, width: 80, height: 100 } : { x: 0, y: 0, width: 100, height: 80 },
  draw(ctx, x, y, p) {
    const w = p.vertical ? 80 : 100;
    const h = p.vertical ? 100 : 80;
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;

    // Drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
    ctx.fillRect(x + 5, y + 6, w - 4, h - 4);

    // Stepped outer dark stone base
    ctx.fillStyle = '#252f45';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.5;
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

    // Inner raised altar slab
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x + 13, y + 12, w - 26, h - 24);
    ctx.strokeRect(x + 13, y + 12, w - 26, h - 24);

    // Corner carvings on outer step
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x + 6, y + 6, 4, 4);
    ctx.fillRect(x + w - 10, y + 6, 4, 4);
    ctx.fillRect(x + 6, y + h - 10, 4, 4);
    ctx.fillRect(x + w - 10, y + h - 10, 4, 4);

    // Static spectral cyan diamond rune (so editor thumbnails display the inlay)
    const rx = p.vertical ? 14 : 16;
    const ry = p.vertical ? 18 : 15;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, p, time) {
    const cx = x + (p.vertical ? 40 : 50);
    const cy = y + (p.vertical ? 50 : 40);
    const pulse = 0.65 + 0.35 * Math.sin(time * 0.0038 + cx * 0.015 + cy * 0.015);

    runeGlow ??= makeRuneGlow(ctx);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = runeGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const rx = p.vertical ? 14 : 16;
    const ry = p.vertical ? 18 : 15;
    ctx.globalAlpha = 0.45 + 0.55 * pulse;
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;
  },
};
