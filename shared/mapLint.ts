import { ENEMY_DEFS } from './combat.js';
import { COMBAT_TUNING } from './combatTuning.js';
import { buildSightSegments, hasSightLine } from './los.js';
import { isValidPocketItemId } from './economy.js';
import { hasBlockedTerm } from './names.js';
import { DOOR_SIDES, toRoomDefinition, type MapFile } from './mapSchema.js';
import { doorInsidePoint } from './deepwaysDoors.js';
import { NPC_INTERACT_RANGE, PLAYER_RADIUS, ROOM_IDS, baselineRoom, WORLD_HEIGHT, WORLD_PADDING, WORLD_WIDTH, obstacleBlocks, type ArenaRect, type Obstacle, type RectObstacle, type RoomDefinition, type WorldPoint } from './world.js';

/**
 * Map lint (#246): layout rules every room must meet, so a designer can move anything to any legal spot.
 * Works on a RoomDefinition, not a room id, so the editor can lint unsaved edits.
 */
export interface MapIssue {
  roomId: string;
  objectId: string;
  message: string;
  severity?: 'error' | 'warning';
}

/** Fog lights per room (#314): each is a visibility polygon in the fog pass */
export const MAX_FOG_LIGHTS = 8;
/** A walked waypoint (#362) must have reachable floor within one body radius */
const WAYPOINT_REACH_PX = PLAYER_RADIUS;

// Same grid and clearance as the server's walk grid (shared/world.ts getWalkGrid)
const CELL = 20;
const CLEARANCE = PLAYER_RADIUS + 2;

interface Grid {
  cols: number;
  rows: number;
  blocked: Uint8Array;
}

function sizeOf(def: RoomDefinition) {
  return { width: def.width ?? WORLD_WIDTH, height: def.height ?? WORLD_HEIGHT };
}

function pointBlocked(def: RoomDefinition, extra: readonly Obstacle[], x: number, y: number): boolean {
  const { width, height } = sizeOf(def);
  if (x < WORLD_PADDING || x > width - WORLD_PADDING || y < WORLD_PADDING || y > height - WORLD_PADDING) return true;
  for (const o of def.obstacles) if (obstacleBlocks(o, x, y, CLEARANCE)) return true;
  for (const o of extra) if (obstacleBlocks(o, x, y, CLEARANCE)) return true;
  return false;
}

function grid(def: RoomDefinition, extra: readonly Obstacle[]): Grid {
  const { width, height } = sizeOf(def);
  const cols = Math.floor(width / CELL);
  const rows = Math.floor(height / CELL);
  const blocked = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) blocked[r * cols + c] = pointBlocked(def, extra, c * CELL + CELL / 2, r * CELL + CELL / 2) ? 1 : 0;
  return { cols, rows, blocked };
}

/** Cells reachable from `from` (4-way flood fill); empty when `from` is blocked. */
function reach(g: Grid, from: WorldPoint): Uint8Array {
  const seen = new Uint8Array(g.cols * g.rows);
  const c0 = Math.floor(from.x / CELL);
  const r0 = Math.floor(from.y / CELL);
  if (c0 < 0 || r0 < 0 || c0 >= g.cols || r0 >= g.rows || g.blocked[r0 * g.cols + c0]) return seen;
  const queue = [r0 * g.cols + c0];
  seen[queue[0]!] = 1;
  for (let i = 0; i < queue.length; i++) {
    const idx = queue[i]!;
    const c = idx % g.cols;
    const r = (idx - c) / g.cols;
    const next = [c > 0 ? idx - 1 : -1, c < g.cols - 1 ? idx + 1 : -1, r > 0 ? idx - g.cols : -1, r < g.rows - 1 ? idx + g.cols : -1];
    for (const n of next) {
      if (n >= 0 && !seen[n] && !g.blocked[n]) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return seen;
}

/** Some reached cell centre lies within `pad` of the rect. */
function reachesRect(g: Grid, seen: Uint8Array, r: ArenaRect, pad: number): boolean {
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    const x = (i % g.cols) * CELL + CELL / 2;
    const y = Math.floor(i / g.cols) * CELL + CELL / 2;
    if (x >= r.x - pad && x <= r.x + r.width + pad && y >= r.y - pad && y <= r.y + r.height + pad) return true;
  }
  return false;
}

function reachesPoint(g: Grid, seen: Uint8Array, p: WorldPoint, dist: number): boolean {
  return reachesRect(g, seen, { x: p.x, y: p.y, width: 0, height: 0 }, dist);
}

function inBounds(def: RoomDefinition, r: ArenaRect): boolean {
  const { width, height } = sizeOf(def);
  return r.x >= 0 && r.y >= 0 && r.x + r.width <= width && r.y + r.height <= height;
}

export function lintRoom(def: RoomDefinition, getRoom: (id: string) => RoomDefinition | undefined): MapIssue[] {
  const issues: MapIssue[] = [];
  const add = (objectId: string, message: string) => issues.push({ roomId: def.id, objectId, message });
  const arena = def.arena;
  const pt = (p: WorldPoint): ArenaRect => ({ x: p.x, y: p.y, width: 0, height: 0 });

  // Bounds
  for (const z of def.zones) if (!inBounds(def, z)) add(z.id, 'zone outside the room');
  for (const o of def.obstacles) {
    const r = o.kind === 'circle' ? { x: o.x - o.radius, y: o.y - o.radius, width: o.radius * 2, height: o.radius * 2 } : o;
    if (!inBounds(def, r)) add(o.id, 'obstacle outside the room');
  }
  for (const p of def.portals) if (!inBounds(def, p)) add(p.id, 'portal outside the room');
  for (const p of def.props) if (!inBounds(def, pt(p))) add(p.id, 'prop outside the room');

  // Standing spots: never inside a collider or the edge padding
  const open = grid(def, []);
  const standing: [string, WorldPoint][] = [['spawn', def.defaultSpawn]];
  arena?.playerSpawns.forEach((p, i) => standing.push([`player-spawn-${i}`, p]));
  if (arena?.merchantSpot) standing.push(['merchant', arena.merchantSpot]);
  if (arena?.crackedWall) standing.push([arena.crackedWall.wall.id, arena.crackedWall.loot]);
  for (const [oid, p] of standing) if (pointBlocked(def, [], p.x, p.y)) add(oid, 'spot is inside a collider or the edge');

  // Portals: target exists, landing spot is open there, portal reachable here
  const seen = reach(open, def.defaultSpawn);
  // A blocked spawn reaches nothing: report it once (above), not once per object
  const spawnOk = !pointBlocked(def, [], def.defaultSpawn.x, def.defaultSpawn.y);
  for (const p of def.portals) {
    const target = getRoom(p.targetRoomId);
    if (!target) add(p.id, `target room ${p.targetRoomId} missing`);
    else if (pointBlocked(target, [], p.spawnX, p.spawnY)) add(p.id, `landing spot blocked in ${p.targetRoomId}`);
    if (spawnOk && !reachesRect(open, seen, p, CLEARANCE)) add(p.id, 'portal unreachable from spawn');
  }

  // Props: some reachable spot within interact reach
  const reachPx = COMBAT_TUNING.world.propReachPx;
  for (const p of def.props) if (spawnOk && !reachesPoint(open, seen, p, p.radius + reachPx)) add(p.id, 'prop unreachable from spawn');

  // NPCs (#267): post and patrol nodes on open floor; talk range reachable from spawn
  // NPC dialogue and quests live in code (server/room.ts) and look their posts up by id: the repo map's NPCs must stay
  for (const n of baselineRoom(def.id)?.npcs ?? []) if (!def.npcs?.some((m) => m.id === n.id)) add(n.id, 'npc is used by the game and cannot be removed');
  for (const n of def.npcs ?? []) {
    if (pointBlocked(def, [], n.x, n.y)) add(n.id, 'npc post is inside a collider or the edge');
    if (n.waypoints.length === 1) add(n.id, 'route needs at least 2 nodes');
    n.waypoints.forEach((w, i) => {
      if (pointBlocked(def, [], w.x, w.y)) add(n.id, `waypoint ${i} is inside a collider or the edge`);
      // NPCs walk the route (#362): every node on floor reachable from spawn, so each reaches the next
      else if (spawnOk && !reachesPoint(open, seen, w, WAYPOINT_REACH_PX)) add(n.id, `waypoint ${i} unreachable from spawn`);
    });
    if (spawnOk && !reachesPoint(open, seen, n, NPC_INTERACT_RANGE)) add(n.id, 'npc unreachable from spawn');
    // Players read all NPC text (#364): same filter as player names
    if ([n.name, n.statusText, n.welcomeLine ?? '', ...n.lines].some(hasBlockedTerm)) add(n.id, 'npc text has a blocked term');
    const e = n.errand;
    if (e) {
      if (!isValidPocketItemId(e.rewardItemId)) add(n.id, `errand reward item ${e.rewardItemId} is unknown`);
      if (e.rewardSunbeams > COMBAT_TUNING.world.errandRewardMaxSunbeams) add(n.id, `errand reward is over ${COMBAT_TUNING.world.errandRewardMaxSunbeams} Sunbeams`);
      if (e.objective.kind === 'visit_room' && (!ROOM_IDS.includes(e.objective.targetRoomId) || e.objective.targetRoomId === def.id)) add(n.id, 'errand target room must be another plaza room');
      if ([e.title, e.chipLabel, e.promptLine].some(hasBlockedTerm)) add(n.id, 'errand text has a blocked term');
      // Errand ids are global (the database keeps them): unique across every room
      const clash = ROOM_IDS.some((r) => r !== def.id && getRoom(r)?.npcs?.some((m) => m.errand?.id === e.id));
      if (clash || def.npcs!.filter((m) => m.errand?.id === e.id).length > 1) add(n.id, `errand id ${e.id} is already used`);
    }
  }
  // Errands (#365): the database keeps accepted and completed errand ids, so a repo errand stays, under its id
  for (const n of baselineRoom(def.id)?.npcs ?? []) {
    if (n.errand && !def.npcs?.some((m) => m.errand?.id === n.errand!.id)) add(n.id, `errand ${n.errand.id} is used by the game and cannot be removed or renamed`);
  }
  // Mob posts: known enemy on open floor
  for (const m of def.mobSpawns ?? []) {
    if (!ENEMY_DEFS[m.enemyId]) add(m.id, `unknown enemy ${m.enemyId}`);
    if (pointBlocked(def, [], m.x, m.y)) add(m.id, 'mob post is inside a collider or the edge');
  }

  // Line of sight (#314): a sight-only blocker that is also low cover does nothing
  for (const o of def.sightBlockers ?? []) if (o.blocksLoS === false) add(o.id, 'blocks neither sight nor movement');

  if (!arena) return issues;

  // Fog lights (#314): a light inside a sight blocker lights nothing; too many make fog pointless and cost frame time
  const sightBlocks = (o: Obstacle, x: number, y: number) => o.blocksLoS !== false && obstacleBlocks(o, x, y, 0);
  let fogLights = 0;
  for (const l of arena.lights ?? []) {
    if (l.revealsFog === false) continue;
    fogLights++;
    if (def.obstacles.some((o) => sightBlocks(o, l.x, l.y)) || def.sightBlockers?.some((o) => sightBlocks(o, l.x, l.y))) add(l.id, 'light is inside a sight blocker');
  }
  if (fogLights > MAX_FOG_LIGHTS) add(arena.lights!.find((l) => l.revealsFog !== false)!.id, `more than ${MAX_FOG_LIGHTS} fog lights`);

  // Arena: from every player spawn, with the cracked wall closed, every exit gate and pack trigger is reachable
  const closed = grid(def, arena.crackedWall ? [arena.crackedWall.wall] : []);
  arena.playerSpawns.forEach((sp, i) => {
    const s = reach(closed, sp);
    for (const g of arena.exitGates) if (!reachesRect(closed, s, g, CLEARANCE)) add(g.id, `exit unreachable from player-spawn-${i}`);
    arena.packs?.forEach((p, k) => {
      if (p.trigger && !reachesRect(closed, s, p.trigger, 0)) add(`pack-${k}`, `trigger unreachable from player-spawn-${i}`);
      // A placed pack (#351) must not stand on the party's arrival
      if (!p.trigger && sp.x >= p.zone.x && sp.x <= p.zone.x + p.zone.width && sp.y >= p.zone.y && sp.y <= p.zone.y + p.zone.height) {
        add(`pack-${k}`, `placed pack covers player-spawn-${i}`);
      }
    });
  });
  // Deepways doors (#379): with every door shut (any mask), each door is reachable from inside every other
  const slots = arena.doorSlots ?? [];
  const shutExtra = [...(arena.crackedWall ? [arena.crackedWall.wall] : []), ...slots.filter((d): d is RectObstacle => d !== undefined)];
  const shut = slots.length ? grid(def, shutExtra) : closed;
  slots.forEach((d, i) => {
    if (!d) return;
    const p = doorInsidePoint(def, i)!;
    if (pointBlocked(def, shutExtra, p.x, p.y)) return add(d.id, 'door arrival spot is blocked');
    const s = reach(shut, p);
    // A shut door is a collider: the nearest open cell centre is up to one cell past its clearance
    slots.forEach((o, k) => {
      if (o && k > i && !reachesRect(shut, s, o, CLEARANCE + CELL)) add(o.id, `door unreachable from the ${DOOR_SIDES[i]} door`);
    });
  });
  // Enemy zones need open floor to spawn on
  arena.enemyZones.forEach((z, i) => {
    if (!inBounds(def, z)) add(`enemy-zone-${i}`, 'enemy zone outside the room');
    for (const enemyId of Object.keys(z.table ?? {})) if (!ENEMY_DEFS[enemyId]) add(`enemy-zone-${i}`, `unknown enemy ${enemyId}`);
    if (!reachesRect(open, reach(open, arena.playerSpawns[0] ?? def.defaultSpawn), z, 0)) add(`enemy-zone-${i}`, 'enemy zone has no reachable floor');
  });
  return issues;
}

/**
 * Line-of-sight warning (#318): flags any pack whose trigger rect has no sample point (center or 4 inset corners)
 * visible within vision/light radius from any player spawn or fog-revealing light.
 */
export function lintPackVisibility(map: MapFile, def: RoomDefinition = toRoomDefinition(map)): MapIssue[] {
  // Only ambushes have a trigger to see (#351)
  const packs = map.objects.filter((o) => o.kind === 'pack').flatMap((o) => (o.trigger ? [{ ...o, trigger: o.trigger }] : []));
  if (!packs.length) return [];
  const { width, height } = sizeOf(def);
  const extra = [...(def.arena?.exitGates ?? []), ...(def.arena?.doorSlots?.filter((d) => d !== undefined) ?? []), ...(def.arena?.crackedWall ? [def.arena.crackedWall.wall] : [])];
  const segs = buildSightSegments(def, width, height, extra);

  const playerR = COMBAT_TUNING.dungeonRun.visibility.playerVisionRadiusPx;
  const lightDefaultR = COMBAT_TUNING.dungeonRun.lighting.act1.propRadiusPx;
  const viewers: { x: number; y: number; r2: number }[] = [];
  const playerSpawns = map.objects.filter((o) => o.kind === 'player-spawn');
  if (playerSpawns.length) {
    for (const s of playerSpawns) viewers.push({ x: s.x, y: s.y, r2: playerR * playerR });
  } else {
    viewers.push({ x: def.defaultSpawn.x, y: def.defaultSpawn.y, r2: playerR * playerR });
  }
  const lights = def.arena?.lights ?? map.objects.filter((o) => o.kind === 'light');
  for (const l of lights) {
    if (l.revealsFog === false) continue;
    const r = l.radiusPx ?? lightDefaultR;
    viewers.push({ x: l.x, y: l.y, r2: r * r });
  }

  const issues: MapIssue[] = [];
  for (const pack of packs) {
    const { x, y, width: w, height: h } = pack.trigger;
    const ix = Math.min(16, w / 4);
    const iy = Math.min(16, h / 4);
    const samples: [number, number][] = [
      [x + w / 2, y + h / 2],
      [x + ix, y + iy],
      [x + w - ix, y + iy],
      [x + ix, y + h - iy],
      [x + w - ix, y + h - iy],
    ];
    let visible = false;
    for (const [px, py] of samples) {
      for (const v of viewers) {
        const dx = px - v.x;
        const dy = py - v.y;
        if (dx * dx + dy * dy <= v.r2 && hasSightLine(segs, v.x, v.y, px, py)) {
          visible = true;
          break;
        }
      }
      if (visible) break;
    }
    if (!visible) {
      issues.push({
        roomId: map.id,
        objectId: pack.id,
        message: 'pack trigger is never visible from spawn or lights',
        severity: 'warning',
      });
    }
  }
  return issues;
}

/** Full map lint including non-blocking editor warnings (e.g. pack trigger visibility, #318). */
export function lintMap(map: MapFile, getRoom: (id: string) => RoomDefinition | undefined = () => undefined): MapIssue[] {
  const def = toRoomDefinition(map);
  return [...lintRoom(def, getRoom), ...lintPackVisibility(map, def)];
}
