import { COMBAT_TUNING } from '@shared/combatTuning';
import { buildSightSegments, computeVisibilityPolygon } from '@shared/los';
import type { MapFile } from '@shared/mapSchema';
import { getRoomSize, type RoomDefinition } from '@shared/world';

/**
 * Map editor line-of-sight tools (#314): wall chains, the Fog preview and the Probe. Geometry is shared/los.ts,
 * the same code the game runs.
 */

/** Wall thickness for the chain tool, px */
export const WALL_THICKNESS = 16;

/**
 * One wall rect from chain point a toward b, locked to the dominant axis (walls collide as rects). Returns the rect
 * and the locked end point, where the chain continues. Null when the segment is too short.
 */
export function wallSegment(ax: number, ay: number, bx: number, by: number, t = WALL_THICKNESS): { rect: { x: number; y: number; width: number; height: number }; end: { x: number; y: number } } | null {
  const horizontal = Math.abs(bx - ax) >= Math.abs(by - ay);
  const end = horizontal ? { x: bx, y: ay } : { x: ax, y: by };
  const len = horizontal ? Math.abs(bx - ax) : Math.abs(by - ay);
  if (len < t / 2) return null;
  // Extend by half the thickness at both ends so consecutive walls meet at the corners
  const rect = horizontal
    ? { x: Math.min(ax, bx) - t / 2, y: ay - t / 2, width: len + t, height: t }
    : { x: ax - t / 2, y: Math.min(ay, by) - t / 2, width: t, height: len + t };
  return { rect, end };
}

/** Segments for a locked room: exit gates and the cracked wall block, as in a fight. */
export function editorSightSegments(map: MapFile, def: RoomDefinition): Float64Array {
  const extra = [...(def.arena?.exitGates ?? []), ...(def.arena?.crackedWall ? [def.arena.crackedWall.wall] : [])];
  const { width, height } = getRoomSize(map.id);
  return buildSightSegments(def, width, height, extra);
}

const polyBuf = { out: new Float64Array(2048) };

function polygon(segs: Float64Array, x: number, y: number, r: number): number {
  let n = computeVisibilityPolygon(segs, x, y, r, polyBuf.out);
  if (n * 2 > polyBuf.out.length) {
    polyBuf.out = new Float64Array(n * 4);
    n = computeVisibilityPolygon(segs, x, y, r, polyBuf.out);
  }
  return n;
}

function tracePolygon(ctx: CanvasRenderingContext2D, n: number): void {
  const p = polyBuf.out;
  ctx.beginPath();
  for (let i = 0; i < n; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, p[2 * i]!, p[2 * i + 1]!);
  ctx.closePath();
}

let fogCanvas: HTMLCanvasElement | null = null;

/**
 * Fog as players see it in a locked room, from every player spawn (party vision) and every fog light. Drawn in
 * world space over the room at half resolution (editor only).
 */
export function drawFogPreview(ctx: CanvasRenderingContext2D, map: MapFile, def: RoomDefinition, segs: Float64Array): void {
  const { width: w, height: h } = getRoomSize(map.id);
  const scale = 0.5;
  fogCanvas ??= document.createElement('canvas');
  const fw = Math.ceil(w * scale);
  const fh = Math.ceil(h * scale);
  if (fogCanvas.width !== fw || fogCanvas.height !== fh) {
    fogCanvas.width = fw;
    fogCanvas.height = fh;
  }
  const f = fogCanvas.getContext('2d');
  if (!f) return;
  const vis = COMBAT_TUNING.dungeonRun.visibility;
  f.setTransform(1, 0, 0, 1, 0, 0);
  f.globalCompositeOperation = 'source-over';
  f.clearRect(0, 0, fw, fh);
  f.fillStyle = `rgba(7, 11, 20, ${vis.fogAlpha})`;
  f.fillRect(0, 0, fw, fh);
  f.globalCompositeOperation = 'destination-out';
  f.setTransform(scale, 0, 0, scale, 0, 0);
  f.fillStyle = '#000';
  const viewers = def.arena?.playerSpawns.length ? def.arena.playerSpawns : [def.defaultSpawn];
  for (const v of viewers) {
    const n = polygon(segs, v.x, v.y, vis.playerVisionRadiusPx);
    tracePolygon(f, n);
    f.save();
    f.clip();
    f.beginPath();
    f.arc(v.x, v.y, vis.playerVisionRadiusPx, 0, Math.PI * 2);
    f.fill();
    f.restore();
  }
  const preset = COMBAT_TUNING.dungeonRun.lighting.act1.propRadiusPx;
  for (const l of def.arena?.lights ?? []) {
    if (l.revealsFog === false) continue;
    const r = l.radiusPx ?? preset;
    const n = polygon(segs, l.x, l.y, r);
    tracePolygon(f, n);
    f.save();
    f.clip();
    f.beginPath();
    f.arc(l.x, l.y, r, 0, Math.PI * 2);
    f.fill();
    f.restore();
  }
  ctx.drawImage(fogCanvas, 0, 0, w, h);
}

/** Probe: the visibility polygon from one point, outlined, with the vision radius ring. */
export function drawProbe(ctx: CanvasRenderingContext2D, segs: Float64Array, x: number, y: number, px: number): void {
  const r = COMBAT_TUNING.dungeonRun.visibility.playerVisionRadiusPx;
  const n = polygon(segs, x, y, r);
  ctx.save();
  tracePolygon(ctx, n);
  ctx.clip();
  ctx.fillStyle = 'rgba(253, 230, 138, 0.18)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.8)';
  ctx.lineWidth = px;
  ctx.setLineDash([4 * px, 4 * px]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(x, y, 4 * px, 0, Math.PI * 2);
  ctx.fill();
}
