import { DECOR_KINDS, decorCollider, decorOverrides, decorParams, isDecorKind } from '@shared/decor';
import type { MapFile, MapObject } from '@shared/mapSchema';
import { objectBounds, type Box } from './mapGeometry';

/**
 * Map edits (#249). Every change is a diff of whole objects by id, so undo, redo, and later publish (#250)
 * and add/delete (null before or after) share one path.
 */
export interface ObjectChange {
  /** Id before the change (after it, for an add) */
  id: string;
  before: MapObject | null;
  after: MapObject | null;
}
export type Diff = ObjectChange[];

export function applyDiff(map: MapFile, diff: Diff, reverse = false): MapFile {
  let objects = map.objects.slice();
  for (const c of reverse ? [...diff].reverse() : diff) {
    const to = reverse ? c.before : c.after;
    // A rename keeps the object's slot: authored order is runtime order (exit gate i is door i)
    const from = (reverse ? c.after : c.before)?.id ?? c.id;
    const i = objects.findIndex((o) => o.id === from);
    if (to && i >= 0) objects[i] = to;
    else if (to) objects.push(to);
    else if (i >= 0) objects = objects.filter((o) => o.id !== c.id);
  }
  return { ...map, objects };
}

/** Undo stack. A gesture marks the objects it touches, edits live, then squashes into one entry or rolls back. */
export interface History {
  past: Diff[];
  future: Diff[];
}
export const emptyHistory = (): History => ({ past: [], future: [] });

/** Diff from the objects marked at gesture start to their state now; unchanged objects drop out. */
export function diffFrom(marked: ReadonlyMap<string, MapObject>, map: MapFile): Diff {
  const diff: Diff = [];
  for (const [id, before] of marked) {
    const after = map.objects.find((o) => o.id === id) ?? null;
    if (JSON.stringify(before) !== JSON.stringify(after)) diff.push({ id, before, after });
  }
  return diff;
}

export const commit = (h: History, diff: Diff): History => (diff.length ? { past: [...h.past, diff], future: [] } : h);

export function undo(h: History, map: MapFile): { history: History; map: MapFile } | null {
  const diff = h.past.at(-1);
  if (!diff) return null;
  return { history: { past: h.past.slice(0, -1), future: [...h.future, diff] }, map: applyDiff(map, diff, true) };
}

export function redo(h: History, map: MapFile): { history: History; map: MapFile } | null {
  const diff = h.future.at(-1);
  if (!diff) return null;
  return { history: { past: [...h.past, diff], future: h.future.slice(0, -1) }, map: applyDiff(map, diff) };
}

const round = (v: number) => Math.round(v);

/** Moves everything that belongs to the object: seats, loot spot, pack trigger. Portal landing spots are in the target room and stay. */
export function translate(o: MapObject, dx: number, dy: number): MapObject {
  switch (o.kind) {
    case 'pack':
      return {
        ...o,
        zone: { ...o.zone, x: round(o.zone.x + dx), y: round(o.zone.y + dy) },
        ...(o.trigger ? { trigger: { ...o.trigger, x: round(o.trigger.x + dx), y: round(o.trigger.y + dy) } } : {}),
      };
    case 'prop':
      return {
        ...o,
        x: round(o.x + dx),
        y: round(o.y + dy),
        ...(o.seatX !== undefined ? { seatX: round(o.seatX + dx) } : {}),
        ...(o.seatY !== undefined ? { seatY: round(o.seatY + dy) } : {}),
      };
    case 'cracked-wall':
      return { ...o, x: round(o.x + dx), y: round(o.y + dy), lootX: round(o.lootX + dx), lootY: round(o.lootY + dy) };
    case 'npc':
      return { ...o, x: round(o.x + dx), y: round(o.y + dy), waypoints: o.waypoints.map((w) => ({ ...w, x: round(w.x + dx), y: round(w.y + dy) })) };
    default:
      return { ...o, x: round(o.x + dx), y: round(o.y + dy) };
  }
}

type NpcObject = Extract<MapObject, { kind: 'npc' }>;

/** The route's segments as node index pairs; a loop route (the default) closes back to node 0 (#363). */
function routeSegments(o: NpcObject): Array<[number, number]> {
  const n = o.waypoints.length;
  const segs: Array<[number, number]> = [];
  for (let i = 0; i + 1 < n; i++) segs.push([i, i + 1]);
  if (n > 2 && (o.patrol ?? 'loop') === 'loop') segs.push([n - 1, 0]);
  return segs;
}

function segmentDistance(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Click on empty floor with an NPC selected (#363): appends a node; an empty route starts at the post. */
export function appendWaypoint(o: NpcObject, x: number, y: number): { npc: NpcObject; index: number } {
  const pts = o.waypoints.length ? o.waypoints : [{ x: o.x, y: o.y }];
  return { npc: { ...o, waypoints: [...pts, { x: round(x), y: round(y) }] }, index: pts.length };
}

/** Alt+click within tol of a route segment (#363): inserts a node into the nearest one, or null when none is that close. */
export function insertWaypointAt(o: NpcObject, x: number, y: number, tol: number): { npc: NpcObject; index: number } | null {
  const node = { x: round(x), y: round(y) };
  let best: { at: number; d: number } | null = null;
  for (const [i, j] of routeSegments(o)) {
    const d = segmentDistance(node, o.waypoints[i]!, o.waypoints[j]!);
    if (d <= tol && (!best || d < best.d)) best = { at: j === 0 ? o.waypoints.length : j, d };
  }
  if (!best) return null;
  return { npc: { ...o, waypoints: [...o.waypoints.slice(0, best.at), node, ...o.waypoints.slice(best.at)] }, index: best.at };
}

/** Removes node i (Delete with a node grabbed, #363). */
export function removeWaypoint(o: NpcObject, i: number): NpcObject {
  return { ...o, waypoints: o.waypoints.filter((_, j) => j !== i) };
}

/** Rect edges and corners, circle radius, or an NPC patrol waypoint by index (Ogmo-style nodes). */
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | 'r' | `wp${number}`;
export const RECT_HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MIN_SIZE = 4;

/** Which handles an object offers: rects get eight, circles one radius handle, NPCs one per waypoint, other points and packs none. */
export function handlesFor(o: MapObject): readonly Handle[] {
  if (o.kind === 'npc') return o.waypoints.map((_, i) => `wp${i}` as Handle);
  if (o.kind === 'obstacle-circle' || o.kind === 'prop') return ['r'];
  if ('width' in o) return RECT_HANDLES;
  return [];
}

export function handlePoint(o: MapObject, h: Handle): { x: number; y: number } {
  if (h.startsWith('wp') && o.kind === 'npc') return o.waypoints[Number(h.slice(2))] ?? { x: o.x, y: o.y };
  if (h === 'r' && 'radius' in o) return { x: o.x + o.radius, y: o.y };
  const b = objectBounds(o);
  const x = h.includes('w') ? b.x : h.includes('e') ? b.x + b.width : b.x + b.width / 2;
  const y = h.includes('n') ? b.y : h.includes('s') ? b.y + b.height : b.y + b.height / 2;
  return { x, y };
}

/** Drags handle h of the object as it was at gesture start to world point (wx, wy). */
export function resize(o: MapObject, h: Handle, wx: number, wy: number): MapObject {
  if (h.startsWith('wp')) {
    if (o.kind !== 'npc') return o;
    const i = Number(h.slice(2));
    return { ...o, waypoints: o.waypoints.map((w, j) => (j === i ? { ...w, x: round(wx), y: round(wy) } : w)) };
  }
  if (h === 'r') {
    if (!('radius' in o)) return o;
    return { ...o, radius: Math.max(o.kind === 'prop' ? 0 : MIN_SIZE, round(Math.hypot(wx - o.x, wy - o.y))) };
  }
  if (!('width' in o)) return o;
  let x0 = o.x;
  let y0 = o.y;
  let x1 = o.x + o.width;
  let y1 = o.y + o.height;
  if (h.includes('w') && !h.startsWith('wp')) x0 = Math.min(round(wx), x1 - MIN_SIZE);
  if (h.includes('e')) x1 = Math.max(round(wx), x0 + MIN_SIZE);
  if (h.includes('n')) y0 = Math.min(round(wy), y1 - MIN_SIZE);
  if (h.includes('s')) y1 = Math.max(round(wy), y0 + MIN_SIZE);
  return { ...o, x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export interface Grid {
  step: number;
  offset: number;
}
export const snapValue = (v: number, g: Grid) => Math.round((v - g.offset) / g.step) * g.step + g.offset;

export interface Guide {
  axis: 'x' | 'y';
  at: number;
}

/**
 * Snaps a moving box: smart guides to other objects' edges and centres win when within tolerance;
 * otherwise the box's top-left snaps to the grid (grid null = free placement).
 */
export function snapMove(moving: Box, others: readonly Box[], grid: Grid | null, tolerance: number): { dx: number; dy: number; guides: Guide[] } {
  const axis = (a: 'x' | 'y') => {
    const pos = a === 'x' ? moving.x : moving.y;
    const size = a === 'x' ? moving.width : moving.height;
    const mine = [pos, pos + size / 2, pos + size];
    let best: { d: number; at: number } | null = null;
    for (const b of others) {
      const bp = a === 'x' ? b.x : b.y;
      const bs = a === 'x' ? b.width : b.height;
      for (const t of [bp, bp + bs / 2, bp + bs]) {
        for (const m of mine) {
          const d = t - m;
          if (Math.abs(d) <= tolerance && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: t };
        }
      }
    }
    if (best) return { d: best.d, guide: { axis: a, at: best.at } as Guide };
    return { d: grid ? snapValue(pos, grid) - pos : 0, guide: null };
  };
  const x = axis('x');
  const y = axis('y');
  return { dx: x.d, dy: y.d, guides: [x.guide, y.guide].filter((g): g is Guide => g !== null) };
}

export function unionBounds(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}

export const intersects = (a: Box, b: Box) => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

const NPC_FACING_NEXT = { up: 'right', right: 'down', down: 'left', left: 'up' } as const;
const snapTo = (v: number, grid?: number) => (grid && grid > 0 ? Math.round(v / grid) * grid : round(v));

/** True when the object supports rotation (R key / Rotate button). */
export function canRotate(o: MapObject): boolean {
  switch (o.kind) {
    case 'obstacle-rect':
    case 'zone':
    case 'enemy-zone':
    case 'exit-gate':
    case 'cracked-wall':
    case 'npc':
      return true;
    case 'decor': {
      if (!isDecorKind(o.decorKind)) return false;
      if (o.decorKind === 'crypt-gatepost-arch') return true;
      const p = decorParams(o.decorKind, o.params);
      if (typeof p.vertical === 'boolean') return true;
      if (typeof p.width === 'number' && typeof p.height === 'number') {
        return DECOR_KINDS[o.decorKind].schema.safeParse({ ...p, width: p.height, height: p.width }).success;
      }
      return typeof p.rotation === 'number';
    }
    default:
      return false;
  }
}

/** Rotates an object 90° (or 45° for continuous rotation decor), keeping its center stable and optionally snapping to grid. */
export function rotateObject(o: MapObject, grid?: number): MapObject {
  switch (o.kind) {
    case 'obstacle-rect':
    case 'zone':
    case 'enemy-zone':
    case 'exit-gate':
    case 'cracked-wall': {
      const cx = o.x + o.width / 2;
      const cy = o.y + o.height / 2;
      return {
        ...o,
        x: snapTo(cx - o.height / 2, grid),
        y: snapTo(cy - o.width / 2, grid),
        width: o.height,
        height: o.width,
      };
    }
    case 'npc':
      return { ...o, facing: NPC_FACING_NEXT[o.facing] };
    case 'decor': {
      if (!isDecorKind(o.decorKind)) return o;
      const kind = o.decorKind;
      const p = decorParams(kind, o.params);
      if (kind === 'crypt-gatepost-arch') {
        const vertical = Boolean(p.vertical);
        const flip = Boolean(p.flip);
        const nextParams = { ...p, vertical: !vertical, flip: vertical ? flip : !flip };
        const cBefore = decorCollider(kind, o.params);
        const cAfter = decorCollider(kind, nextParams);
        let x = o.x;
        let y = o.y;
        if (cBefore?.kind === 'rect' && cAfter?.kind === 'rect') {
          const cx = o.x + cBefore.dx + cBefore.width / 2;
          const cy = o.y + cBefore.dy + cBefore.height / 2;
          x = snapTo(cx - cAfter.dx - cAfter.width / 2, grid);
          y = snapTo(cy - cAfter.dy - cAfter.height / 2, grid);
        }
        return { ...o, x, y, params: decorOverrides(kind, nextParams) as typeof o.params };
      }
      if (typeof p.vertical === 'boolean') {
        const nextParams = { ...p, vertical: !p.vertical };
        const cBefore = decorCollider(kind, o.params);
        const cAfter = decorCollider(kind, nextParams);
        let x = o.x;
        let y = o.y;
        if (cBefore?.kind === 'rect' && cAfter?.kind === 'rect') {
          const cx = o.x + cBefore.dx + cBefore.width / 2;
          const cy = o.y + cBefore.dy + cBefore.height / 2;
          x = snapTo(cx - cAfter.dx - cAfter.width / 2, grid);
          y = snapTo(cy - cAfter.dy - cAfter.height / 2, grid);
        }
        return { ...o, x, y, params: decorOverrides(kind, nextParams) as typeof o.params };
      }
      if (typeof p.width === 'number' && typeof p.height === 'number') {
        const nextParams = { ...p, width: p.height, height: p.width };
        if (!DECOR_KINDS[kind].schema.safeParse(nextParams).success) return o;
        const cx = o.x + p.width / 2;
        const cy = o.y + p.height / 2;
        return {
          ...o,
          x: snapTo(cx - p.height / 2, grid),
          y: snapTo(cy - p.width / 2, grid),
          params: decorOverrides(kind, nextParams) as typeof o.params,
        };
      }
      if (typeof p.rotation === 'number') {
        let rot = p.rotation + Math.PI / 4;
        if (rot > Math.PI) rot -= Math.PI * 2;
        rot = Math.round(rot * 100) / 100;
        if (rot === 0) rot = 0;
        const nextParams = { ...p, rotation: rot };
        return { ...o, params: decorOverrides(kind, nextParams) as typeof o.params };
      }
      return o;
    }
    default:
      return o;
  }
}
