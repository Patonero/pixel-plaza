import type { Direction } from '@shared/protocol';
import { isRuntimeRoomId } from '@shared/world';

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2)); // animated sizes can dip below 0; arcTo throws on a negative radius
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function vectorToDirection(dx: number, dy: number): Direction {
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}

/** Run arena template ids (#167, run-time #378): their static layers are large and only one is on screen at a time. */
export const isArenaTemplate = (tpl: string): boolean => tpl.startsWith('crypt-') || tpl.startsWith('sanctum-') || isRuntimeRoomId(tpl);

/** Drop cached static layers of every other run arena before caching `keep`, so the cache holds one arena layer at most. */
export function evictOtherArenaLayers<V>(cache: Map<string, V>, keep: string): void {
  if (!isArenaTemplate(keep)) return;
  for (const key of cache.keys()) if (key !== keep && isArenaTemplate(key)) cache.delete(key);
}

const luminanceCache = new Map<string, number>();

/** WCAG relative luminance (0..1) of a #rrggbb colour. Cached: avatar palettes are small and drawn every frame. */
export function hexLuminance(hex: string): number {
  const cached = luminanceCache.get(hex);
  if (cached !== undefined) return cached;
  const n = parseInt(hex.slice(1), 16);
  const linear = (byte: number): number => {
    const v = byte / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * linear((n >> 16) & 255) + 0.7152 * linear((n >> 8) & 255) + 0.0722 * linear(n & 255);
  luminanceCache.set(hex, lum);
  return lum;
}

/** Four-point sparkle centred on the origin (translate first). */
export function drawFourPointStarPath(ctx: CanvasRenderingContext2D, r: number): void {
  const inner = r * 0.24;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(inner, -inner, r, 0);
  ctx.quadraticCurveTo(inner, inner, 0, r);
  ctx.quadraticCurveTo(-inner, inner, -r, 0);
  ctx.quadraticCurveTo(-inner, -inner, 0, -r);
  ctx.closePath();
}

/** Raised cedar planter box (54x28) centred on (cx, cy). */
export function drawCedarPlanterBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  blossomColors: readonly string[]
): void {
  const left = cx - 27;
  const top = cy - 14;

  // Soft ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  roundRectPath(ctx, left + 1, top + 4, 54, 28, 6);
  ctx.fill();

  // Warm cedar raised box (54x28)
  ctx.fillStyle = '#9a5b2d';
  roundRectPath(ctx, left, top, 54, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#c2783e';
  roundRectPath(ctx, left + 2, top + 2, 50, 7, 3);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  roundRectPath(ctx, left, top, 54, 28, 6);
  ctx.stroke();

  // Soil bed
  ctx.fillStyle = '#451a03';
  roundRectPath(ctx, left + 5, top + 5, 44, 16, 4);
  ctx.fill();

  // Lush leafy sprouts
  for (let i = 0; i < 4; i++) {
    const lx = left + 12 + i * 10;
    const ly = top + 12 + (i % 2) * 2;
    ctx.fillStyle = i % 2 === 0 ? '#16a34a' : '#22c55e';
    ctx.beginPath();
    ctx.arc(lx, ly, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(lx - 2, ly - 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blossoms perched on foliage
  for (let i = 0; i < blossomColors.length; i++) {
    const bx = left + 11 + i * 8.2;
    const by = top + 9 + (i % 2) * 5;
    ctx.fillStyle = blossomColors[i]!;
    ctx.beginPath();
    ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(bx, by, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

const OCTAGON_UNIT_POINTS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4 + Math.PI / 8;
  return { cx: Math.cos(angle), cy: Math.sin(angle) };
});

/** Octagon of circumradius r centred on (cx, cy), flat sides on the axes. */
export function drawOctagonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
): void {
  ctx.beginPath();
  for (let i = 0; i < OCTAGON_UNIT_POINTS.length; i++) {
    const pt = OCTAGON_UNIT_POINTS[i]!;
    const px = cx + pt.cx * r;
    const py = cy + pt.cy * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}
