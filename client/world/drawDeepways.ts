import type { WispCircleView } from '@shared/combat';

/** Deepways Wisp Circles (#384), per frame over the carved decor ring. Idle: a wisp hovers; glow: the ring flares. No allocation. */
export function drawWispCircles(ctx: CanvasRenderingContext2D, time: number, circles: readonly WispCircleView[]): void {
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i]!;
    if (c.state === 'open') continue;
    if (c.state === 'idle') {
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.004 + c.x * 0.01);
      ctx.globalAlpha = 0.35 + 0.3 * pulse;
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.stroke();
      const wy = c.y - 14 + Math.sin(time * 0.003 + c.y * 0.01) * 5;
      ctx.globalAlpha = 0.25 + 0.15 * pulse;
      ctx.fillStyle = '#99f6e4';
      ctx.beginPath();
      ctx.arc(c.x, wy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#f0fdfa';
      ctx.beginPath();
      ctx.arc(c.x, wy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      continue;
    }
    // Glow: fast flare wider than an avatar, readable before the release
    const flare = 0.5 + 0.5 * Math.sin(time * 0.03);
    ctx.globalAlpha = 0.35 + 0.3 * flare;
    ctx.fillStyle = '#5eead4';
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r + 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.7 + 0.3 * flare;
    ctx.strokeStyle = '#f0fdfa';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.globalAlpha = 0.7 * (1 - flare);
    ctx.strokeStyle = '#99f6e4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r + 18 + 18 * flare, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
