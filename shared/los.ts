import { COMBAT_TUNING } from './combatTuning.js';
import { DUNGEON_ROOM_DEFINITIONS, DYNAMIC_SLOTS, dynamicMask, dynamicObstacle, getDungeonArena, getRoomDefinition, getRoomSize, type Obstacle, type RoomDefinition } from './world.js';

/**
 * Line of sight (#313): one geometry for the client fog, the editor preview and the server AI.
 * Segments are flat [x1, y1, x2, y2, ...] in a Float64Array, so hot loops do not allocate.
 */

/** Circles become 12-gons: under 1 px error at r 24, and the sprite covers it */
const CIRCLE_SIDES = 12;
/** Rects grow by this much, so rays cannot slip between two rects that touch */
const RECT_PAD = 0.5;
const EPS_DEN = 1e-9;
/** Side rays per endpoint see past corners; 1e-4 rad is 0.04 px at 400 px */
const EPS_ANGLE = 1e-4;

const segmentCache = new Map<string, Float64Array>();
const cachedDefs = new Map<string, object>();

function pushObstacle(out: number[], o: Obstacle): void {
  if (o.kind === 'circle') {
    for (let i = 0; i < CIRCLE_SIDES; i++) {
      const a0 = (i / CIRCLE_SIDES) * Math.PI * 2;
      const a1 = ((i + 1) / CIRCLE_SIDES) * Math.PI * 2;
      out.push(o.x + Math.cos(a0) * o.radius, o.y + Math.sin(a0) * o.radius, o.x + Math.cos(a1) * o.radius, o.y + Math.sin(a1) * o.radius);
    }
    return;
  }
  pushRect(out, o.x - RECT_PAD, o.y - RECT_PAD, o.width + RECT_PAD * 2, o.height + RECT_PAD * 2);
}

function pushRect(out: number[], x: number, y: number, w: number, h: number): void {
  out.push(x, y, x + w, y, x + w, y, x + w, y + h, x + w, y + h, x, y + h, x, y + h, x, y);
}

/** Sight segments for a room definition plus extra blockers (dynamic colliders, or the editor's locked-room preview). */
export function buildSightSegments(def: RoomDefinition, width: number, height: number, extra: readonly Obstacle[] = []): Float64Array {
  const out: number[] = [];
  pushRect(out, 0, 0, width, height);
  for (const o of def.obstacles) if (o.blocksLoS !== false) pushObstacle(out, o);
  for (const o of def.sightBlockers ?? []) if (o.blocksLoS !== false) pushObstacle(out, o);
  for (const o of extra) pushObstacle(out, o);
  return Float64Array.from(out);
}

/** Room edges, sight-blocking obstacles and active dynamic colliders (locked gates, intact cracked wall). Cached per room state. */
export function getSightSegments(roomId: string): Float64Array {
  const slot = getDungeonArena(roomId);
  const def = getRoomDefinition(roomId);
  // The def object changes on live map edits and instance decor changes, so it is part of the key
  const key = slot ? `${slot.arenaId}|${dynamicMask(roomId)}` : roomId;
  const cached = segmentCache.get(key);
  if (cached && cachedDefs.get(key) === def) return cached;
  const dyn: Obstacle[] = [];
  for (let i = 0; i < DYNAMIC_SLOTS; i++) {
    const o = dynamicObstacle(roomId, i);
    if (o) dyn.push(o);
  }
  const { width, height } = getRoomSize(roomId);
  const segs = buildSightSegments(def, width, height, dyn);
  segmentCache.set(key, segs);
  cachedDefs.set(key, def);
  return segs;
}

/** True when no segment crosses a -> b. */
export function hasSightLine(segs: Float64Array, ax: number, ay: number, bx: number, by: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  for (let i = 0; i < segs.length; i += 4) {
    const sx = segs[i]!;
    const sy = segs[i + 1]!;
    const sdx = segs[i + 2]! - sx;
    const sdy = segs[i + 3]! - sy;
    const den = dx * sdy - dy * sdx;
    if (den > -EPS_DEN && den < EPS_DEN) continue;
    const ex = sx - ax;
    const ey = sy - ay;
    const t = (ex * sdy - ey * sdx) / den;
    const u = (ex * dy - ey * dx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) return false;
  }
  return true;
}

/** Sight test for a room by id; same segments the fog draws. */
export function canSee(roomId: string, ax: number, ay: number, bx: number, by: number): boolean {
  return hasSightLine(getSightSegments(roomId), ax, ay, bx, by);
}

// Scratch buffers, grown on demand and reused across calls
let cand = new Float64Array(256);
let angles = new Float64Array(512);

/**
 * Visibility polygon around (ox, oy), clipped to a square of half-size `radius` (the radial falloff draws the circle).
 * Writes x, y pairs sorted by angle into `out` and returns the vertex count. Grow `out` to 2 * the return value
 * if it comes back larger than out.length / 2 (nothing is written past the end).
 */
export function computeVisibilityPolygon(segs: Float64Array, ox: number, oy: number, radius: number, out: Float64Array): number {
  const x0 = ox - radius;
  const y0 = oy - radius;
  const x1 = ox + radius;
  const y1 = oy + radius;
  // Candidate segments: inside the square, plus the square itself, so every ray hits something
  let n = 0;
  const need = segs.length + 16;
  if (cand.length < need) cand = new Float64Array(need * 2);
  for (let i = 0; i < segs.length; i += 4) {
    const ax = segs[i]!;
    const ay = segs[i + 1]!;
    const bx = segs[i + 2]!;
    const by = segs[i + 3]!;
    if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
    cand[n++] = ax;
    cand[n++] = ay;
    cand[n++] = bx;
    cand[n++] = by;
  }
  cand[n++] = x0; cand[n++] = y0; cand[n++] = x1; cand[n++] = y0;
  cand[n++] = x1; cand[n++] = y0; cand[n++] = x1; cand[n++] = y1;
  cand[n++] = x1; cand[n++] = y1; cand[n++] = x0; cand[n++] = y1;
  cand[n++] = x0; cand[n++] = y1; cand[n++] = x0; cand[n++] = y0;

  // Three rays per endpoint, after clipping each segment to the square: a wall crossing the square edge
  // has no endpoint inside it, and its crossing point is a polygon corner
  const maxRays = (n / 4) * 6;
  if (angles.length < maxRays) angles = new Float64Array(maxRays * 2);
  let r = 0;
  for (let i = 0; i < n; i += 4) {
    const ax = cand[i]!;
    const ay = cand[i + 1]!;
    const dx = cand[i + 2]! - ax;
    const dy = cand[i + 3]! - ay;
    // Liang-Barsky clip of a + t*d, t in [0, 1], to the square
    let t0 = 0;
    let t1 = 1;
    if (dx === 0) { if (ax < x0 || ax > x1) continue; } else {
      let ta = (x0 - ax) / dx;
      let tb = (x1 - ax) / dx;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
    }
    if (dy === 0) { if (ay < y0 || ay > y1) continue; } else {
      let ta = (y0 - ay) / dy;
      let tb = (y1 - ay) / dy;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
    }
    if (t0 > t1) continue;
    let a = Math.atan2(ay + dy * t0 - oy, ax + dx * t0 - ox);
    angles[r++] = a - EPS_ANGLE;
    angles[r++] = a;
    angles[r++] = a + EPS_ANGLE;
    a = Math.atan2(ay + dy * t1 - oy, ax + dx * t1 - ox);
    angles[r++] = a - EPS_ANGLE;
    angles[r++] = a;
    angles[r++] = a + EPS_ANGLE;
  }
  // shortcut: subarray() makes one small view per call; callers cache polygons per viewer move
  const sorted = angles.subarray(0, r).sort();

  let count = 0;
  for (let k = 0; k < r; k++) {
    const a = sorted[k]!;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let best = Infinity;
    for (let i = 0; i < n; i += 4) {
      const sx = cand[i]!;
      const sy = cand[i + 1]!;
      const sdx = cand[i + 2]! - sx;
      const sdy = cand[i + 3]! - sy;
      const den = dx * sdy - dy * sdx;
      if (den > -EPS_DEN && den < EPS_DEN) continue;
      const ex = sx - ox;
      const ey = sy - oy;
      const t = (ex * sdy - ey * sdx) / den;
      if (t <= 0 || t >= best) continue;
      const u = (ex * dy - ey * dx) / den;
      if (u >= 0 && u <= 1) best = t;
    }
    if (best === Infinity) continue;
    if (2 * count + 1 < out.length) {
      out[2 * count] = ox + dx * best;
      out[2 * count + 1] = oy + dy * best;
    }
    count++;
  }
  return count;
}

/** Fog of war and the sight gate apply here (#315, #317): dungeon rooms with the tuning flag, never boss rooms. */
export function isFogRoom(roomId: string): boolean {
  const slot = getDungeonArena(roomId);
  return slot !== null && slot.kind !== 'boss' && COMBAT_TUNING.dungeonRun.visibility.enabledInDungeons >= 1;
}

/** Vision radius for living party members, after the Blackout mutator. */
function partyVisionRadius(roomId: string): number {
  const vis = COMBAT_TUNING.dungeonRun.visibility;
  return getDungeonArena(roomId)?.blackout
    ? vis.playerVisionRadiusPx * COMBAT_TUNING.dungeonRun.mutators.blackoutVisionMult
    : vis.playerVisionRadiusPx;
}

/** Light radius for a map light, after Blackout. */
function mapLightRadius(roomId: string, radiusPx: number | undefined): number {
  const slot = getDungeonArena(roomId);
  if (!slot) return 0;
  const r = radiusPx ?? COMBAT_TUNING.dungeonRun.lighting[slot.lighting].propRadiusPx;
  return slot.blackout ? r * COMBAT_TUNING.dungeonRun.mutators.blackoutLightMult : r;
}

/**
 * Can the party see world point (x, y)? Shared by server-side vision culling (#318).
 * `viewers` is a flat stride-4 array `[x, y, downed, bonusRadiusPx, ...]`:
 * - Living viewers (`downed === 0`) see within `visionRadius(roomId) + bonusRadiusPx + padPx` along clear sight lines.
 * - Downed viewers (`downed !== 0`) see within `downedRevealRadiusPx + padPx` (through walls, matching client fog).
 * - Map lights with `revealsFog !== false` see within `lightRadius + padPx` along clear sight lines.
 */
export function isPointInPartyVision(
  roomId: string,
  x: number,
  y: number,
  viewers: readonly number[],
  padPx = 0
): boolean {
  const segs = getSightSegments(roomId);
  const baseR = partyVisionRadius(roomId) + padPx;
  const downR = COMBAT_TUNING.dungeonRun.visibility.downedRevealRadiusPx + padPx;
  const downR2 = downR * downR;
  for (let i = 0; i + 3 < viewers.length; i += 4) {
    const vx = viewers[i]!;
    const vy = viewers[i + 1]!;
    const dx = x - vx;
    const dy = y - vy;
    const d2 = dx * dx + dy * dy;
    if (viewers[i + 2]) {
      if (downR > 0 && d2 <= downR2) return true;
    } else {
      const r = baseR + viewers[i + 3]!;
      if (r > 0 && d2 <= r * r && hasSightLine(segs, vx, vy, x, y)) return true;
    }
  }
  const slot = getDungeonArena(roomId);
  const fixed = slot ? DUNGEON_ROOM_DEFINITIONS[slot.arenaId].arena?.lights : undefined;
  for (let i = 0; fixed && i < fixed.length; i++) {
    const l = fixed[i]!;
    if (l.revealsFog === false) continue;
    const lr = mapLightRadius(roomId, l.radiusPx) + padPx;
    if (lr <= 0) continue;
    const dx = x - l.x;
    const dy = y - l.y;
    if (dx * dx + dy * dy <= lr * lr && hasSightLine(segs, l.x, l.y, x, y)) return true;
  }
  return false;
}
