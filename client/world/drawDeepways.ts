import type { DeepwaysChestView, WispCircleView } from '@shared/combat';
import { COMBAT_TUNING } from '@shared/combatTuning';
import { serverNow } from '../serverClock';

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

/** Deepways chests (#385): slate crypt chest with iron bands; teal trim, gold on the Idol chest. Arming shakes red. No allocation. */
export function drawDeepwaysChests(ctx: CanvasRenderingContext2D, time: number, chests: readonly DeepwaysChestView[]): void {
  for (let i = 0; i < chests.length; i++) {
    const c = chests[i]!;
    const idol = c.kind === 'idol';
    if (idol) drawLanternIdol(ctx, time, c.x, c.y - 44, c.beatAt === undefined ? 0 : Math.min(1, Math.max(0, (serverNow() - c.beatAt) / Math.max(1, COMBAT_TUNING.deepways.idolBeatMs))));
    const trim = idol ? '#fbbf24' : '#38bdf8';
    const open = c.state === 'open';
    const arming = c.state === 'arming';
    ctx.save();
    ctx.translate(c.x + (arming ? Math.sin(time * 0.09) * 2 : 0), c.y);
    const scale = idol ? 1.8 : 1.4;
    ctx.scale(scale, scale);
    if (arming) {
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 0.03);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 17, 26, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    if (open) {
      // Lid thrown back, behind the body
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(-22, -8);
      ctx.lineTo(22, -8);
      ctx.lineTo(18, -30);
      ctx.lineTo(-18, -30);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = trim;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // Body
    ctx.fillStyle = '#334155';
    ctx.fillRect(-22, -6, 44, 22);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(-22, -6, 44, 22);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-15, -6, 5, 22);
    ctx.fillRect(10, -6, 5, 22);
    if (open) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-20, -10, 40, 6);
      const glow = 0.5 + 0.2 * Math.sin(time * 0.005);
      ctx.globalAlpha = glow;
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.moveTo(-18, -8);
      ctx.lineTo(18, -8);
      ctx.lineTo(26, -40);
      ctx.lineTo(-26, -40);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      // Lid
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-22, -6);
      ctx.lineTo(-22, -14);
      ctx.quadraticCurveTo(0, -24, 22, -14);
      ctx.lineTo(22, -6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.stroke();
      ctx.strokeStyle = trim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-22, -6);
      ctx.lineTo(22, -6);
      ctx.stroke();
      // Lock
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(time * 0.006 + c.x);
      ctx.fillStyle = arming ? '#fca5a5' : trim;
      ctx.fillRect(-4, -9, 8, 8);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}

/** Lantern Idol (#386) standing on the floor at (x, baseY). Beat `p` 0..1: the light ring fades and the idol sinks into the floor. */
function drawLanternIdol(ctx: CanvasRenderingContext2D, time: number, x: number, baseY: number, p: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
  // Light ring on the floor
  ctx.globalAlpha = (1 - p) * (0.18 + 0.1 * pulse);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.ellipse(x, baseY, 70, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = (1 - p) * (0.6 + 0.3 * pulse);
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Statue, clipped at the floor line so it sinks out of sight
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 60, baseY - 160, 120, 160);
  ctx.clip();
  ctx.translate(x, baseY + p * 110);
  ctx.fillStyle = '#334155';
  ctx.fillRect(-24, -16, 48, 16);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.strokeRect(-24, -16, 48, 16);
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(-18, -16);
  ctx.lineTo(18, -16);
  ctx.lineTo(10, -74);
  ctx.lineTo(-10, -74);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -84, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Raised lantern
  ctx.strokeStyle = '#64748b';
  ctx.beginPath();
  ctx.moveTo(10, -60);
  ctx.lineTo(24, -88);
  ctx.stroke();
  ctx.globalAlpha = (1 - p) * (0.3 + 0.2 * pulse);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(26, -96, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = p < 1 ? '#fde68a' : '#78716c';
  ctx.fillRect(21, -102, 10, 12);
  ctx.restore();
  // Dust while it sinks
  if (p > 0 && p < 1) {
    ctx.globalAlpha = 0.5 * Math.sin(p * Math.PI);
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.ellipse(x, baseY, 36 + 20 * p, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
