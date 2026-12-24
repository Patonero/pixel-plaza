import type { WorldPing } from '@shared/protocol';
import { roundRectPath } from './canvasUtils';

const COLOR_ENEMY = '#f43f5e';
const COLOR_ALERT = '#38bdf8';
const COLOR_STROKE_DARK = '#020617';
const COLOR_PILL_BG = '#0f172a';
const COLOR_TEXT = '#f8fafc';

const EDGE_INSET = 26;
const PULSE_PERIOD_MS = 1000;
const FADE_OUT_MS = 500;
const DIAMOND_R = 8;
const CHEVRON_SIZE = 10;

export function drawWorldPings(
  ctx: CanvasRenderingContext2D,
  pings: readonly WorldPing[],
  enemies: readonly { id: string; x: number; y: number; alive: boolean }[] | undefined,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  now: number
): void {
  if (pings.length === 0) return;

  const prevAlpha = ctx.globalAlpha;
  const viewRight = vx + vw;
  const viewBottom = vy + vh;
  const cx = vx + vw * 0.5;
  const cy = vy + vh * 0.5;
  const hx = Math.max(1, vw * 0.5 - EDGE_INSET);
  const hy = Math.max(1, vh * 0.5 - EDGE_INSET);

  for (let i = 0; i < pings.length; i++) {
    const ping = pings[i]!;
    if (now >= ping.expiresAt) continue;

    let px = ping.x;
    let py = ping.y;
    if (ping.kind === 'enemy' && ping.targetId && enemies) {
      for (let j = 0; j < enemies.length; j++) {
        const enemy = enemies[j]!;
        if (enemy.id === ping.targetId && enemy.alive) {
          px = enemy.x;
          py = enemy.y;
          break;
        }
      }
    }

    const age = Math.max(0, now - ping.createdAt);
    const remaining = ping.expiresAt - now;
    const fade = remaining < FADE_OUT_MS ? Math.max(0, remaining / FADE_OUT_MS) : 1;
    const color = ping.kind === 'enemy' ? COLOR_ENEMY : COLOR_ALERT;

    if (px >= vx && px <= viewRight && py >= vy && py <= viewBottom) {
      // Two staggered concentric expanding pulse rings
      for (let ring = 0; ring < 2; ring++) {
        const t = ((age + ring * (PULSE_PERIOD_MS * 0.5)) % PULSE_PERIOD_MS) / PULSE_PERIOD_MS;
        const radius = 10 + t * 34;
        ctx.globalAlpha = prevAlpha * fade * (1 - t) * 0.85;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5 - t * 1.2;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Bobbing crisp diamond beacon
      const bob = Math.sin(age * 0.008) * 2.5;
      const by = py - 14 + bob;
      ctx.globalAlpha = prevAlpha * fade;
      ctx.beginPath();
      ctx.moveTo(px, by - DIAMOND_R);
      ctx.lineTo(px + DIAMOND_R * 0.82, by);
      ctx.lineTo(px, by + DIAMOND_R);
      ctx.lineTo(px - DIAMOND_R * 0.82, by);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.strokeStyle = COLOR_STROKE_DARK;
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();

      // Inner white glint
      ctx.beginPath();
      ctx.moveTo(px, by - DIAMOND_R * 0.4);
      ctx.lineTo(px + DIAMOND_R * 0.32, by);
      ctx.lineTo(px, by + DIAMOND_R * 0.4);
      ctx.lineTo(px - DIAMOND_R * 0.32, by);
      ctx.closePath();
      ctx.fillStyle = COLOR_TEXT;
      ctx.fill();

      // Sender name pill
      ctx.font = '600 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textW = ctx.measureText(ping.fromName).width;
      const pillW = textW + 12;
      const pillH = 16;
      const pillX = px - pillW * 0.5;
      const pillY = by - DIAMOND_R - pillH - 4;

      ctx.globalAlpha = prevAlpha * fade * 0.85;
      ctx.fillStyle = COLOR_PILL_BG;
      roundRectPath(ctx, pillX, pillY, pillW, pillH, 8);
      ctx.fill();

      ctx.globalAlpha = prevAlpha * fade * 0.9;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.globalAlpha = prevAlpha * fade;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText(ping.fromName, px, pillY + pillH * 0.5 + 0.5);
    } else {
      // Off-screen directional edge chevron 26px inside clamped viewport edge
      const dx = px - cx;
      const dy = py - cy;
      const angle = Math.atan2(dy, dx);
      const k = Math.min(hx / Math.max(1e-6, Math.abs(dx)), hy / Math.max(1e-6, Math.abs(dy)));
      const ex = cx + dx * k;
      const ey = cy + dy * k;
      const pulseScale = 1 + Math.sin(age * 0.012) * 0.12;

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(angle);
      ctx.scale(pulseScale, pulseScale);
      ctx.globalAlpha = prevAlpha * fade;

      ctx.beginPath();
      ctx.moveTo(CHEVRON_SIZE, 0);
      ctx.lineTo(-CHEVRON_SIZE * 0.65, -CHEVRON_SIZE * 0.78);
      ctx.lineTo(-CHEVRON_SIZE * 0.2, 0);
      ctx.lineTo(-CHEVRON_SIZE * 0.65, CHEVRON_SIZE * 0.78);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.strokeStyle = COLOR_STROKE_DARK;
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  ctx.globalAlpha = prevAlpha;
}
