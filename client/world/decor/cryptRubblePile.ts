import type { DecorDraw } from './types';

function drawHorizontalPile(ctx: CanvasRenderingContext2D): void {
  // Ground shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.ellipse(32, 24, 27, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Large back-left angular slate slab
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(4, 24);
  ctx.lineTo(12, 8);
  ctx.lineTo(30, 6);
  ctx.lineTo(35, 22);
  ctx.lineTo(22, 33);
  ctx.lineTo(6, 31);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top-left facet highlight on large slab
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(12, 9);
  ctx.lineTo(29, 7);
  ctx.lineTo(25, 19);
  ctx.lineTo(10, 18);
  ctx.closePath();
  ctx.fill();

  // Right fallen block
  ctx.fillStyle = '#2b384e';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(31, 14);
  ctx.lineTo(48, 9);
  ctx.lineTo(56, 20);
  ctx.lineTo(51, 33);
  ctx.lineTo(34, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center-front chipped keystone
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(21, 20);
  ctx.lineTo(36, 17);
  ctx.lineTo(41, 28);
  ctx.lineTo(27, 36);
  ctx.lineTo(17, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dark fracture line & scattered masonry chips
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(24, 24);
  ctx.lineTo(35, 28);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.fillRect(6, 11, 5, 4);
  ctx.fillRect(48, 32, 6, 4);
  ctx.fillRect(14, 33, 5, 3);
}

/** Clustered angular fallen slate stones and chipped masonry debris (top-left placed). Low cover. */
export const cryptRubblePile: DecorDraw<'crypt-rubble-pile'> = {
  kind: 'crypt-rubble-pile',
  label: 'Rubble pile',
  bounds: (p) =>
    p.vertical ? { x: 0, y: 0, width: 40, height: 60 } : { x: 0, y: 0, width: 60, height: 40 },
  draw(ctx, x, y, p) {
    ctx.save();
    if (p.vertical) {
      ctx.translate(x + 40, y);
      ctx.rotate(Math.PI / 2);
    } else {
      ctx.translate(x, y);
    }
    drawHorizontalPile(ctx);
    ctx.restore();
  },
};
