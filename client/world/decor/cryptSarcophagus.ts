import type { DecorDraw } from './types';

/** Carved stone sarcophagus with stepped lid, bevel ridge, and rune cross (top-left placed). Low cover. */
export const cryptSarcophagus: DecorDraw<'crypt-sarcophagus'> = {
  kind: 'crypt-sarcophagus',
  label: 'Sarcophagus',
  bounds: (p) =>
    p.vertical ? { x: 0, y: 0, width: 60, height: 100 } : { x: 0, y: 0, width: 100, height: 60 },
  draw(ctx, x, y, p) {
    const w = p.vertical ? 60 : 100;
    const h = p.vertical ? 100 : 60;
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;

    // Ground drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.44)';
    ctx.fillRect(x + 4, y + 5, w - 2, h - 2);

    // Stepped stone tomb base
    ctx.fillStyle = '#2a364b';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

    // Raised stepped lid
    ctx.fillStyle = '#3b4a62';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x + 9, y + 9, w - 18, h - 18);
    ctx.strokeRect(x + 9, y + 9, w - 18, h - 18);

    // Inner beveled ridge panel
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 15, y + 15, w - 30, h - 30);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 15, y + 15, w - 30, h - 30);

    // Carved cross / funerary rune relief
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (p.vertical) {
      ctx.moveTo(cx, y + 22);
      ctx.lineTo(cx, y + h - 22);
      ctx.moveTo(cx - 10, y + 36);
      ctx.lineTo(cx + 10, y + 36);
    } else {
      ctx.moveTo(x + 22, cy);
      ctx.lineTo(x + w - 22, cy);
      ctx.moveTo(x + 36, cy - 10);
      ctx.lineTo(x + 36, cy + 10);
    }
    ctx.stroke();

    // Subtle ridge highlight next to the carving
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (p.vertical) {
      ctx.moveTo(cx + 2, y + 22);
      ctx.lineTo(cx + 2, y + h - 22);
    } else {
      ctx.moveTo(x + 22, cy + 2);
      ctx.lineTo(x + w - 22, cy + 2);
    }
    ctx.stroke();
  },
};
