import type { DecorDraw } from './types';

/** Wisp Circle spot (#384): a carved rune ring in the floor. The wisp and its glow draw from dungeon state. */
export const wispCircle: DecorDraw<'wisp-circle'> = {
  kind: 'wisp-circle',
  label: 'Wisp circle',
  bounds: (p) => ({ x: -p.radius - 4, y: -p.radius - 4, width: p.radius * 2 + 8, height: p.radius * 2 + 8 }),
  draw(ctx, x, y, p) {
    const r = p.radius;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    // Six rune ticks between the rings
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(x + c * r * 0.74, y + s * r * 0.74);
      ctx.lineTo(x + c * r * 0.92, y + s * r * 0.92);
      ctx.stroke();
    }
  },
};
