import type { Direction } from '@shared/protocol';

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

/** Run arena template ids (#167): their static layers are large and only one is on screen at a time. */
export const isArenaTemplate = (tpl: string): boolean => tpl.startsWith('crypt-') || tpl.startsWith('sanctum-');

/** Drop cached static layers of every other run arena before caching `keep`, so the cache holds one arena layer at most. */
export function evictOtherArenaLayers<V>(cache: Map<string, V>, keep: string): void {
  if (!isArenaTemplate(keep)) return;
  for (const key of cache.keys()) if (key !== keep && isArenaTemplate(key)) cache.delete(key);
}
