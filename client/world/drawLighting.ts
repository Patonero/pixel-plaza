import { COMBAT_TUNING } from '@shared/combatTuning';
import { LIGHTING_TINTS, SANCTUM_LIGHTING_TINTS } from '@shared/dungeons';
import { computeVisibilityPolygon, getSightSegments, hasSightLine } from '@shared/los';
import { DUNGEON_ROOM_DEFINITIONS, getDungeonArena } from '@shared/world';
import { getFogStrength } from './fogSetting';

/**
 * Dungeon darkness overlay (#125). Drawn after the floor and before telegraphs and avatars,
 * so combat reads stay crisp. Lights cut holes in an offscreen darkness layer.
 */
let layer: HTMLCanvasElement | null = null;
let lctx: CanvasRenderingContext2D | null = null;
// Unit-radius falloff; scaled per light with setTransform, so one gradient serves every radius
let falloff: CanvasGradient | null = null;

function ensureLayer(width: number, height: number): CanvasRenderingContext2D | null {
  if (!layer) {
    layer = document.createElement('canvas');
    lctx = layer.getContext('2d');
    if (!lctx) return null;
    falloff = lctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    falloff.addColorStop(0, 'rgba(0,0,0,1)');
    falloff.addColorStop(0.55, 'rgba(0,0,0,0.75)');
    falloff.addColorStop(1, 'rgba(0,0,0,0)');
  }
  // Grow only: the visible rect jitters by 1 px at zoom != 1, and each resize reallocates (#311)
  if (layer.width < width || layer.height < height) {
    layer.width = Math.max(layer.width, width);
    layer.height = Math.max(layer.height, height);
  }
  return lctx;
}

// World-to-layer shift for the current frame
let ox = 0;
let oy = 0;

function cutLight(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.setTransform(r, 0, 0, r, x - ox, y - oy);
  c.fillRect(-1, -1, 2, 2);
}

/** Fog of war is on in this room (#315): dungeon rooms with the tuning flag, never boss rooms. */
export function isFogActive(roomId: string): boolean {
  const slot = getDungeonArena(roomId);
  return slot !== null && slot.kind !== 'boss' && COMBAT_TUNING.dungeonRun.visibility.enabledInDungeons >= 1;
}

/** Vision radius for living party members, after the Blackout mutator. */
export function visionRadius(roomId: string): number {
  const vis = COMBAT_TUNING.dungeonRun.visibility;
  return getDungeonArena(roomId)?.blackout ? vis.playerVisionRadiusPx * COMBAT_TUNING.dungeonRun.mutators.blackoutVisionMult : vis.playerVisionRadiusPx;
}

/** Light radius for a map light, after Blackout. */
function lightRadius(roomId: string, radiusPx: number | undefined): number {
  const slot = getDungeonArena(roomId);
  if (!slot) return 0;
  const r = radiusPx ?? COMBAT_TUNING.dungeonRun.lighting[slot.lighting].propRadiusPx;
  return slot.blackout ? r * COMBAT_TUNING.dungeonRun.mutators.blackoutLightMult : r;
}

/**
 * Can the party see world point (x, y)? `viewers` is flat [x, y, downed, ...]. Living viewers see within the vision
 * radius along clear sight lines; downed ones light a small circle; map lights that reveal fog light their radius
 * along clear sight lines (#316 uses this for enemies).
 */
export function isPointVisible(roomId: string, x: number, y: number, viewers: readonly number[]): boolean {
  const segs = getSightSegments(roomId);
  const r = visionRadius(roomId);
  const downR = COMBAT_TUNING.dungeonRun.visibility.downedRevealRadiusPx;
  for (let i = 0; i + 2 < viewers.length; i += 3) {
    const vx = viewers[i]!;
    const vy = viewers[i + 1]!;
    const dx = x - vx;
    const dy = y - vy;
    const d2 = dx * dx + dy * dy;
    if (viewers[i + 2]) {
      if (d2 <= downR * downR) return true;
    } else if (d2 <= r * r && hasSightLine(segs, vx, vy, x, y)) return true;
  }
  const slot = getDungeonArena(roomId);
  const fixed = slot ? DUNGEON_ROOM_DEFINITIONS[slot.arenaId].arena?.lights : undefined;
  for (let i = 0; fixed && i < fixed.length; i++) {
    const l = fixed[i]!;
    if (l.revealsFog === false) continue;
    const lr = lightRadius(roomId, l.radiusPx);
    const dx = x - l.x;
    const dy = y - l.y;
    if (dx * dx + dy * dy <= lr * lr && hasSightLine(segs, l.x, l.y, x, y)) return true;
  }
  return false;
}

// Polygon caches (#315): one per viewer slot, recomputed when the viewer moves > 2 px or the walls change
const MOVE_EPS = 2;
const viewerPolys: Float64Array[] = [];
const viewerCounts: number[] = [];
const viewerAt: number[] = []; // x, y, radius per slot
const viewerSegs: (Float64Array | null)[] = [];
const lightPolys: Float64Array[] = [];
const lightCounts: number[] = [];
let lightSegs: Float64Array | null = null;
let lightRoom = '';

function polygonInto(polys: Float64Array[], counts: number[], i: number, segs: Float64Array, x: number, y: number, r: number): void {
  let out = polys[i] ?? (polys[i] = new Float64Array(1024));
  let n = computeVisibilityPolygon(segs, x, y, r, out);
  if (n * 2 > out.length) {
    out = polys[i] = new Float64Array(n * 4);
    n = computeVisibilityPolygon(segs, x, y, r, out);
  }
  counts[i] = n;
}

function cutPolygon(c: CanvasRenderingContext2D, poly: Float64Array, n: number, x: number, y: number, r: number): void {
  if (n < 3) return;
  // Unit space around the viewer, so the shared unit falloff fades the polygon at radius r
  c.setTransform(r, 0, 0, r, x - ox, y - oy);
  const inv = 1 / r;
  c.beginPath();
  c.moveTo((poly[0]! - x) * inv, (poly[1]! - y) * inv);
  for (let i = 1; i < n; i++) c.lineTo((poly[2 * i]! - x) * inv, (poly[2 * i + 1]! - y) * inv);
  c.closePath();
  c.fill();
}

/**
 * Viewers come from `lights` as flat [x0, y0, downed0, x1, y1, downed1, ...] party positions.
 * The layer covers only the visible world rect (vx, vy, width, height), not the whole room (#167).
 * With fog of war on (#315), living viewers carve wall-blocked vision polygons instead of small circles.
 */
export function drawDungeonLighting(
  ctx: CanvasRenderingContext2D,
  roomId: string,
  vx: number,
  vy: number,
  width: number,
  height: number,
  lights: readonly number[]
): void {
  const slot = getDungeonArena(roomId);
  if (!slot) return;
  const preset = slot.lighting;
  const tune = COMBAT_TUNING.dungeonRun.lighting[preset];
  const mut = COMBAT_TUNING.dungeonRun.mutators;
  const vis = COMBAT_TUNING.dungeonRun.visibility;
  const fog = isFogActive(roomId);
  // Blackout mutator (#161): darker, smaller lights; capped so telegraphs stay readable
  const baseAlpha = fog ? vis.fogAlpha * (vis.fogSettingFloor + (1 - vis.fogSettingFloor) * getFogStrength()) : tune.alpha;
  const alpha = slot.blackout ? Math.min(0.95, Math.max(baseAlpha, mut.blackoutAlpha)) : baseAlpha;
  const playerRadius = slot.blackout ? tune.playerRadiusPx * mut.blackoutLightMult : tune.playerRadiusPx;
  if (alpha <= 0) return;
  if (width <= 0 || height <= 0) return;
  const c = ensureLayer(width, height);
  if (!c || !falloff) return;

  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, width, height);
  c.globalAlpha = alpha;
  c.fillStyle = (roomId.startsWith('dungeon:eclipse-sanctum:') ? SANCTUM_LIGHTING_TINTS : LIGHTING_TINTS)[preset];
  c.fillRect(0, 0, width, height);

  c.globalAlpha = 1;
  c.globalCompositeOperation = 'destination-out';
  ox = vx;
  oy = vy;
  c.fillStyle = falloff;
  const def = DUNGEON_ROOM_DEFINITIONS[slot.arenaId];
  const fixed = def.arena?.lights;
  if (fog) {
    const segs = getSightSegments(roomId);
    const r = visionRadius(roomId);
    const downR = vis.downedRevealRadiusPx;
    for (let i = 0, k = 0; i + 2 < lights.length; i += 3, k++) {
      const x = lights[i]!;
      const y = lights[i + 1]!;
      if (lights[i + 2]) {
        cutLight(c, x, y, downR);
        continue;
      }
      const at = k * 3;
      if (viewerSegs[k] !== segs || Math.abs(viewerAt[at]! - x) > MOVE_EPS || Math.abs(viewerAt[at + 1]! - y) > MOVE_EPS || viewerAt[at + 2] !== r) {
        polygonInto(viewerPolys, viewerCounts, k, segs, x, y, r);
        viewerAt[at] = x;
        viewerAt[at + 1] = y;
        viewerAt[at + 2] = r;
        viewerSegs[k] = segs;
      }
      cutPolygon(c, viewerPolys[k]!, viewerCounts[k]!, viewerAt[at]!, viewerAt[at + 1]!, r);
    }
    // Map lights are static: polygons only when the walls or room change
    if (lightSegs !== segs || lightRoom !== roomId) {
      for (let i = 0; fixed && i < fixed.length; i++) polygonInto(lightPolys, lightCounts, i, segs, fixed[i]!.x, fixed[i]!.y, lightRadius(roomId, fixed[i]!.radiusPx));
      lightSegs = segs;
      lightRoom = roomId;
    }
    for (let i = 0; fixed && i < fixed.length; i++) {
      const l = fixed[i]!;
      if (l.revealsFog !== false) cutPolygon(c, lightPolys[i]!, lightCounts[i]!, l.x, l.y, lightRadius(roomId, l.radiusPx));
    }
  } else {
    for (let i = 0; i + 2 < lights.length; i += 3) cutLight(c, lights[i]!, lights[i + 1]!, playerRadius);
    // Lit landmarks (#168) keep big rooms navigable in the dark
    for (let i = 0; fixed && i < fixed.length; i++) {
      const l = fixed[i]!;
      if (l.revealsFog !== false) cutLight(c, l.x, l.y, lightRadius(roomId, l.radiusPx));
    }
  }
  for (let i = 0; i < def.props.length; i++) cutLight(c, def.props[i]!.x, def.props[i]!.y, tune.propRadiusPx);
  // Event plates and braziers glow, so the objective never hides in the dark (#159)
  for (let i = 0; i < slot.markers.length; i++) {
    const m = slot.markers[i]!;
    cutLight(c, m.x, m.y, m.lit ? tune.propRadiusPx * 0.8 : m.r * 2);
  }
  const gates = def.arena?.exitGates;
  for (let i = 0; i < slot.doors.length && gates && i < gates.length; i++) {
    cutLight(c, gates[i]!.x + gates[i]!.width / 2, gates[i]!.y + gates[i]!.height / 2, tune.gateRadiusPx);
  }

  ctx.drawImage(layer!, 0, 0, width, height, vx, vy, width, height);
}
