import type { DecorDraw } from './types';

function drawUrn(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  // Drop shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.arc(cx + 2, cy + 3, r, 0, Math.PI * 2);
  ctx.fill();

  // Clay terracotta body
  ctx.fillStyle = '#b45309';
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dark rim opening
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
  ctx.fill();

  // Subtle top-left ceramic highlight
  ctx.fillStyle = 'rgba(253, 230, 138, 0.35)';
  ctx.beginPath();
  ctx.arc(cx - r * 0.36, cy - r * 0.36, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

/** Breakable wooden crate and two clay terracotta urns (top-left placed). */
export const cryptUrnCluster: DecorDraw<'crypt-urn-cluster'> = {
  kind: 'crypt-urn-cluster',
  label: 'Urn cluster',
  bounds: () => ({ x: 0, y: 0, width: 40, height: 40 }),
  draw(ctx, x, y) {
    // Crate drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.fillRect(x + 6, y + 9, 18, 18);

    // Wooden crate
    ctx.fillStyle = '#5c3a21';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x + 3, y + 5, 18, 18);
    ctx.strokeRect(x + 3, y + 5, 18, 18);
    ctx.beginPath();
    ctx.moveTo(x + 3, y + 5);
    ctx.lineTo(x + 21, y + 23);
    ctx.moveTo(x + 21, y + 5);
    ctx.lineTo(x + 3, y + 23);
    ctx.stroke();

    // Two terracotta urns
    drawUrn(ctx, x + 29, y + 14, 7);
    drawUrn(ctx, x + 22, y + 29, 8);
  },
};
