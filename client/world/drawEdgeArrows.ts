import { getEdgeArrowsEnabled } from './fogSetting';

export interface EdgeArrow {
  x: number;
  y: number;
  angle: number;
  dist: number;
}

export interface OffscreenArrowEnemy {
  id: string;
  x: number;
  y: number;
  alive: boolean;
  revealUntil?: number;
}

/**
 * Projects an off-screen world point `(ex, ey)` onto the inset edge of the viewport
 * `(vx, vy, vw, vh)`. Returns `null` if the point is already inside the viewport.
 */
export function computeEdgeArrow(
  ex: number,
  ey: number,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  margin = 28
): EdgeArrow | null {
  if (vw <= 0 || vh <= 0) return null;
  if (ex >= vx && ex <= vx + vw && ey >= vy && ey <= vy + vh) return null;
  const cx = vx + vw * 0.5;
  const cy = vy + vh * 0.5;
  const dx = ex - cx;
  const dy = ey - cy;
  const m = Math.min(margin, vw * 0.45, vh * 0.45);
  const hx = Math.max(1, vw * 0.5 - m);
  const hy = Math.max(1, vh * 0.5 - m);
  const tx = dx !== 0 ? hx / Math.abs(dx) : Infinity;
  const ty = dy !== 0 ? hy / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return {
    x: cx + dx * t,
    y: cy + dy * t,
    angle: Math.atan2(dy, dx),
    dist: Math.hypot(dx, dy),
  };
}

/**
 * Allocation-free off-screen attacker chevron renderer (#318, Xbox Accessibility Guideline 104).
 * Draws pulsing crimson chevrons along the viewport edge for live visible enemies outside the view,
 * with a crisp amber/rose highlight when the enemy is actively attack-revealed (`revealUntil > wallNow`).
 */
export function drawOffscreenAttackerArrows(
  ctx: CanvasRenderingContext2D,
  enemies: readonly OffscreenArrowEnemy[],
  hiddenSet: ReadonlySet<string>,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  wallNow: number
): void {
  if (!getEdgeArrowsEnabled() || enemies.length === 0 || vw <= 0 || vh <= 0) return;

  const cx = vx + vw * 0.5;
  const cy = vy + vh * 0.5;
  const m = Math.min(28, vw * 0.45, vh * 0.45);
  const hx = Math.max(1, vw * 0.5 - m);
  const hy = Math.max(1, vh * 0.5 - m);
  const vr = vx + vw;
  const vb = vy + vh;
  let saved = false;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]!;
    if (!e.alive || hiddenSet.has(e.id)) continue;
    if (e.x >= vx && e.x <= vr && e.y >= vy && e.y <= vb) continue;

    const dx = e.x - cx;
    const dy = e.y - cy;
    const tx = dx !== 0 ? hx / Math.abs(dx) : Infinity;
    const ty = dy !== 0 ? hy / Math.abs(dy) : Infinity;
    const t = tx < ty ? tx : ty;
    const ax = cx + dx * t;
    const ay = cy + dy * t;
    const angle = Math.atan2(dy, dx);
    const revealed = e.revealUntil !== undefined && e.revealUntil > wallNow;
    const pulse = 0.5 + 0.5 * Math.sin(wallNow * (revealed ? 0.014 : 0.008));
    const scale = revealed ? 1.05 + 0.14 * pulse : 0.96 + 0.08 * pulse;

    if (!saved) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      saved = true;
    }

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    if (revealed) {
      // Crisp amber/rose outer glow for active off-screen attackers
      ctx.globalAlpha = 0.28 + 0.22 * pulse;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-1, 0, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = revealed ? 0.96 : 0.72 + 0.22 * pulse;
    ctx.fillStyle = revealed ? '#fb7185' : '#ef4444';
    ctx.strokeStyle = revealed ? '#fde68a' : '#fecaca';
    ctx.lineWidth = revealed ? 2 : 1.5;

    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -8);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  if (saved) ctx.restore();
}
