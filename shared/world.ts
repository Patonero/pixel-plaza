import { loadMap, type NpcErrand, type PROP_KINDS } from './mapSchema.js';
import { ROOM_MAPS } from './maps/index.js';
import type { DecorKind } from './decor.js';
import type { DungeonRunState, EnemyArchetype, RoomEventMarker, RunDoor, WispCircleView, DeepwaysChestView } from './combat.js';
import type { LightingPreset, RoomKind } from './dungeons.js';
import type { Direction } from './protocol.js';
import type { ElementId } from './keywords.js';
import type { AvatarId } from './avatars.js';
import type { EmoteId } from './emotes.js';
import { HOME_LOFT_ROOM_DEFINITION, compileLoftRoom, type GridLayoutItem } from './lofts.js';

export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 800;
export const WORLD_PADDING = 36;
/** Talk range to an NPC (AGENTS.md walk-to-interact); the client and map lint share it */
export const NPC_INTERACT_RANGE = 76;
export const PLAYER_RADIUS = 16;
export const PLAYER_SPEED = 195; // pixels per second
export const AUTO_SPRINT_DELAY_MS = 2500; // continuous walk time before auto-sprint kicks in (#345)
export const AUTO_SPRINT_RAMP_MS = 600; // smooth ease-in to full auto-sprint speed
export const AUTO_SPRINT_MULT = 1.28; // +28% OOC travel speed (safely under server moveRateMult 1.45)
export const AUTO_SPRINT_OOC_MS = 4000; // out-of-combat time required in combat rooms
export const PROXIMITY_CHAT_RADIUS = 260; // pixels for Nearby chat mode

/** Smooth auto-sprint multiplier (#345): 1 until AUTO_SPRINT_DELAY_MS, then eases up to AUTO_SPRINT_MULT. */
export function computeAutoSprintMult(movingMs: number, eligible: boolean): number {
  if (!eligible || movingMs <= AUTO_SPRINT_DELAY_MS) return 1;
  const t = Math.min(1, (movingMs - AUTO_SPRINT_DELAY_MS) / AUTO_SPRINT_RAMP_MS);
  return 1 + (AUTO_SPRINT_MULT - 1) * t;
}

/** Plaza room id: any map that is not a dungeon arena or the club lounge (#251). The list is data: see ROOM_IDS. */
export type RoomId = string;
/** The hub: default room, and the fallback for unknown keys */
export const HUB_ROOM_ID = 'sunbeam-plaza';
// Dungeon arena registry: one entry per DUNGEON_ROOM_DEFINITIONS layout (#122)
export const DUNGEON_ARENA_IDS = [
  'sunken-crypt',
  'eclipse-sanctum',
  'crypt-intro',
  'crypt-hall-a',
  'crypt-hall-b',
  'crypt-hall-c',
  'crypt-twist',
  'crypt-rest',
  'crypt-elite',
  'crypt-expanse',
  'sanctum-intro',
  'sanctum-hall-a',
  'sanctum-hall-b',
  'sanctum-hall-c',
  'sanctum-twist',
  'sanctum-rest',
  'sanctum-elite',
  'sanctum-expanse',
] as const;
export type DungeonArenaId = (typeof DUNGEON_ARENA_IDS)[number];
/** Run-time arena templates (Deepways, #378) carry this prefix; they live in a registry, not in shared/maps */
export const RUNTIME_ROOM_PREFIX = 'dw-';
export type RuntimeRoomId = `dw-${string}`;
/** Any template an arena slot can play: a fixed dungeon layout or a registered run-time one */
export type ArenaTemplateId = DungeonArenaId | RuntimeRoomId;
export type RoomTemplateId = RoomId | DungeonArenaId | 'club-lounge' | 'home-loft';

export function isDungeonArenaId(value: string): value is DungeonArenaId {
  return (DUNGEON_ARENA_IDS as readonly string[]).includes(value);
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export function getActiveSeason(date: Date = new Date()): SeasonId {
  const m = date.getMonth(); // 0-11
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}

export interface ZoneDefinition {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  accent: string;
}

export interface CircleObstacle {
  kind: 'circle';
  id: string;
  x: number;
  y: number;
  radius: number;
  /** false = low cover: blocks movement, not sight (#312). Absent = blocks sight. */
  blocksLoS?: false;
}

export interface RectObstacle {
  kind: 'rect';
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** false = low cover: blocks movement, not sight (#312). Absent = blocks sight. */
  blocksLoS?: false;
}

export type Obstacle = CircleObstacle | RectObstacle;

export interface PortalDefinition {
  id: string;
  label: string;
  targetRoomId: RoomId;
  x: number;
  y: number;
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  accent: string;
  edge: 'top' | 'bottom' | 'left' | 'right';
}

export type PropKind = (typeof PROP_KINDS)[number];

export interface InteractiveProp {
  id: string;
  kind: PropKind;
  label: string;
  x: number;
  y: number;
  radius: number;
  seatX?: number;
  seatY?: number;
  seatFacing?: 'up' | 'down' | 'left' | 'right';
  /** Extra seats: offsets from seatX/seatY across the facing axis (benches, #190) */
  seatOffsets?: readonly number[];
  loreLine?: string;
  arcadeGameId?: 'star-catch' | 'meteor-dodge' | 'synth-tap';
  tabletopGame?: 'connect4' | 'card-duel';
}

export interface ArenaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Spawn region (#256): weight (default 1) and an optional weighted enemy table. */
export interface EnemyZone extends ArenaRect {
  weight?: number;
  table?: Readonly<Record<string, number>>;
}

/** Anchors a dungeon run uses when it swaps this layout in (#122). */
export interface ArenaLayout {
  playerSpawns: readonly WorldPoint[];
  enemyZones: readonly EnemyZone[];
  /**
   * East exit doors (#164): door i leads to column i of the next map row. Colliders while the room is locked,
   * and always for a door with no node behind it; walking into an open door votes for it.
   */
  exitGates: readonly RectObstacle[];
  /** Deepways door slots (#379), indexed like DOOR_SIDES; absent side = no door there */
  doorSlots?: readonly (RectObstacle | undefined)[];
  /** Rest-room merchant stand (#128). */
  merchantSpot?: WorldPoint;
  /** Breakable wall closing a west alcove; loot spawns at `loot` when it breaks (#162). */
  crackedWall?: { wall: RectObstacle; loot: WorldPoint };
  /**
   * Packs (#168, #351): pack i spawns in packs[i].zone at room load (placed, no trigger) or when a player enters
   * packs[i].trigger (ambush). The room clears once every pack is out and dead. A reached trigger is a bleedout checkpoint.
   */
  packs?: readonly ArenaPack[];
  /** Lit landmarks: fixed light sources in dark rooms (#168). */
  lights?: readonly ArenaLight[];
}

/** Map light (#312): `radiusPx` absent = the lighting preset's prop radius; `revealsFog: false` = decorative only. */
export interface ArenaLight extends WorldPoint {
  id: string;
  radiusPx?: number;
  revealsFog?: false;
  color?: string;
  intensity?: number;
  flicker?: boolean;
}

export interface ArenaPack {
  zone: ArenaRect;
  /** Absent = placed: spawns at room load and idles at its post (#351) */
  trigger?: ArenaRect;
  /** Archetype x count (#351); absent = cycle the encounter's waves */
  roster?: readonly { archetype: EnemyArchetype; count: number }[];
}

export interface RoomDefinition {
  id: RoomTemplateId;
  name: string;
  tagline: string;
  backdropColor: string;
  accentColor: string;
  mapPos: { col: number; row: number };
  outdoor?: boolean;
  combatEnabled?: boolean;
  instancedOnly?: boolean;
  /** World size in px; defaults to WORLD_WIDTH x WORLD_HEIGHT */
  width?: number;
  height?: number;
  defaultSpawn: { x: number; y: number };
  zones: readonly ZoneDefinition[];
  obstacles: readonly Obstacle[];
  /** Invisible sight blockers that do not block movement (#312): obstacle objects with `blocksMove: false` */
  sightBlockers?: readonly Obstacle[];
  portals: readonly PortalDefinition[];
  props: readonly InteractiveProp[];
  /** NPC posts and patrol routes (#267); behaviour stays in server/room.ts keyed by id */
  npcs?: readonly NpcPost[];
  /** Overworld mob posts (#267) */
  mobSpawns?: readonly MobSpawnPost[];
  /** Placed decor (#253): drawn from client/world/decor; colliders are already in `obstacles` */
  decor?: readonly DecorPlacement[];
  arena?: ArenaLayout;
}

export interface NpcPost {
  id: string;
  x: number;
  y: number;
  facing: Direction;
  /** waitMs (#362): pause after arriving here; absent = pauseMs */
  waypoints: readonly (WorldPoint & { waitMs?: number })[];
  /** Patrol (#361): absent = loop; pause absent = tuning.world.npcPatrolPauseMs; idle turns while standing */
  patrol?: 'loop' | 'pingpong' | 'once';
  pauseMs?: number;
  idleFacings?: readonly Direction[];
  /** Identity and chatter (#364) */
  name: string;
  avatarId: AvatarId;
  statusText: string;
  lines: readonly string[];
  emotes: readonly EmoteId[];
  welcomeLine?: string;
  /** Errand (#365); listErrands in shared/economy.ts gathers them from all rooms */
  errand?: NpcErrand;
}

export interface DecorPlacement {
  id: string;
  kind: DecorKind;
  x: number;
  y: number;
  /** Checked against the kind's schema when the map loads */
  params: Readonly<Record<string, unknown>>;
}

export interface MobSpawnPost {
  id: string;
  enemyId: string;
  x: number;
  y: number;
}

// Room maps (#245): authored in shared/maps/*.json, built once at load
const BUILT_ROOMS = new Map<string, RoomDefinition>(
  ROOM_MAPS.map((raw) => {
    const def = loadMap(raw);
    return [def.id, def];
  })
);
/** The room as the repo map file builds it, before any live publish; undefined for rooms made in the editor. */
export const baselineRoom = (id: string): RoomDefinition | undefined => BUILT_ROOMS.get(id);

function builtRoom(id: string): RoomDefinition {
  const def = BUILT_ROOMS.get(id);
  if (!def) throw new Error(`missing map shared/maps/${id}.json`);
  return def;
}

const NOT_PLAZA = new Set<string>([...DUNGEON_ARENA_IDS, 'club-lounge']);
const byMapPos = (a: string, b: string) => {
  const pa = ROOM_DEFINITIONS[a]!.mapPos;
  const pb = ROOM_DEFINITIONS[b]!.mapPos;
  return pa.row - pb.row || pa.col - pb.col || a.localeCompare(b);
};
export const ROOM_DEFINITIONS: Record<RoomId, RoomDefinition> = Object.fromEntries(
  [...BUILT_ROOMS.keys()].filter((id) => !NOT_PLAZA.has(id)).map((id) => [id, builtRoom(id)])
);
/**
 * Plaza rooms (#251), top map row first: the map files decide, not code. Live: a room created in the
 * editor joins this list (applyRoomDefinition), so loops over rooms pick it up.
 */
export const ROOM_IDS: string[] = Object.keys(ROOM_DEFINITIONS).sort(byMapPos);


/** Where players land after a dungeon: beside the Grove gate. */
export function getDungeonExitSpawn(): WorldPoint {
  const gate = ROOM_DEFINITIONS['lantern-grove']!.props.find((p) => p.kind === 'dungeon_gate')!;
  return { x: gate.x + 70, y: gate.y };
}

export const DUNGEON_ROOM_DEFINITIONS = Object.fromEntries(DUNGEON_ARENA_IDS.map((id) => [id, builtRoom(id)])) as Record<
  DungeonArenaId,
  RoomDefinition
>;

const runtimeRooms = new Map<string, RoomDefinition>();

export const isRuntimeRoomId = (id: string): id is RuntimeRoomId => id.startsWith(RUNTIME_ROOM_PREFIX);

/** A fixed dungeon layout or a registered run-time template. */
export function isArenaTemplateId(id: string): id is ArenaTemplateId {
  return isDungeonArenaId(id) || runtimeRooms.has(id);
}

/** The one read of an arena template's definition (#378). Throws for an unregistered run-time id. */
export function getArenaDefinition(id: ArenaTemplateId): RoomDefinition {
  const def = isRuntimeRoomId(id) ? runtimeRooms.get(id) : DUNGEON_ROOM_DEFINITIONS[id];
  if (!def) throw new Error(`arena template ${id} is not registered`);
  return def;
}

/**
 * Adds or replaces a run-time template (#378). Register it before a slot plays it; the registry drops it,
 * with its walk grids, when the last slot that plays it changes template or clears.
 */
export function registerRoomTemplate(def: RoomDefinition): void {
  if (!isRuntimeRoomId(def.id)) throw new Error(`run-time template ids start with ${RUNTIME_ROOM_PREFIX}: ${def.id}`);
  runtimeRooms.set(def.id, def);
  evictWalkGrids(def.id);
}

function evictWalkGrids(id: string): void {
  for (const key of [...walkGridCache.keys()]) if (key === id || key.startsWith(`${id}|`)) walkGridCache.delete(key);
}

/** Drops a template's caches when no slot plays it; a run-time template also leaves the registry. LoS caches key on the def object, so they go with it. */
function releaseArenaTemplate(id: ArenaTemplateId): void {
  for (const slot of dungeonArenas.values()) if (slot.arenaId === id) return;
  evictWalkGrids(id);
  runtimeRooms.delete(id);
}

export let CLUB_LOUNGE_ROOM_DEFINITION: RoomDefinition = builtRoom('club-lounge');

/** Live map publish (#247): swap a room's definition in place and drop the walk grids built from the old one. */
export function applyRoomDefinition(def: RoomDefinition): void {
  const id = def.id;
  if (isDungeonArenaId(id)) DUNGEON_ROOM_DEFINITIONS[id] = def;
  else if (isRuntimeRoomId(id)) runtimeRooms.set(id, def);
  else if (id === 'club-lounge') CLUB_LOUNGE_ROOM_DEFINITION = def;
  else if (id === 'home-loft') throw new Error('applyRoomDefinition: lofts are per player');
  else {
    // A plaza room, maybe new (#251)
    ROOM_DEFINITIONS[id] = def;
    if (!ROOM_IDS.includes(id)) {
      ROOM_IDS.push(id);
      ROOM_IDS.sort(byMapPos);
    }
  }
  evictWalkGrids(id);
}

/** Drops a plaza room made in the editor (#251); tests start a second server from the repo maps. */
export function forgetRoomDefinition(id: string): void {
  delete ROOM_DEFINITIONS[id];
  const i = ROOM_IDS.indexOf(id);
  if (i >= 0) ROOM_IDS.splice(i, 1);
}

export function resolveRoomTemplateId(roomKey: string): RoomTemplateId {
  if (roomKey.startsWith('home:') || roomKey === 'home-loft') {
    return 'home-loft';
  }
  if (roomKey.startsWith('club:') || roomKey === 'club-lounge') {
    return 'club-lounge';
  }
  if (roomKey.startsWith('dungeon:')) {
    const arena = dungeonArenas.get(roomKey);
    if (arena) return arena.arenaId;
    const tpl = roomKey.split(':')[1];
    if (isArenaTemplateId(tpl)) return tpl;
  }
  if (isArenaTemplateId(roomKey)) return roomKey;
  return isValidRoomId(roomKey) ? roomKey : HUB_ROOM_ID;
}

export function isValidRoomId(value: string): boolean {
  return Object.hasOwn(ROOM_DEFINITIONS, value);
}

// Current arena per dungeon run key; server and client both fill this (#122)
interface DungeonArenaSlot {
  arenaId: ArenaTemplateId;
  gateLocked: boolean;
  /** Node kind (ready pad on rest/shop) and lighting preset (#125, #163) */
  kind: RoomKind;
  lighting: LightingPreset;
  /** Room event plates and braziers, and the brazier flash cycle start (#159) */
  markers: readonly RoomEventMarker[];
  markerCycleAt: number | null;
  /** Blackout mutator: the client darkens the room (#161) */
  blackout: boolean;
  /** Cracked Wall hits left; 0 = broken or none (#162) */
  wallHitsLeft: number;
  /** Open doors (#164): the next node behind door i and how many players stand in it */
  doors: readonly RunDoor[];
  /** Living players the door vote needs, and the plurality deadline */
  doorNeed: number;
  doorVoteEndsAt: number | null;
  /** Deepways door mask (#379): bit i = door slot i (DOOR_SIDES order) leads somewhere; other slots are wall */
  doorMask: number;
  /** Deepways element (#387): tints enemies and the light; null in route runs */
  element: ElementId | null;
  /** Deepways Wisp Circles (#384) */
  circles: readonly WispCircleView[];
  /** Deepways chests (#385) */
  chests: readonly DeepwaysChestView[];
}
const dungeonArenas = new Map<string, DungeonArenaSlot>();
const NO_MARKERS: readonly RoomEventMarker[] = [];
const NO_DOORS: readonly RunDoor[] = [];
const NO_CIRCLES: readonly WispCircleView[] = [];
const NO_CHESTS: readonly DeepwaysChestView[] = [];

export function setDungeonArena(
  roomKey: string,
  arenaId: ArenaTemplateId,
  gateLocked: boolean,
  kind: RoomKind = 'intro',
  lighting: LightingPreset = 'act1',
  markers: readonly RoomEventMarker[] = NO_MARKERS,
  markerCycleAt: number | null = null,
  blackout = false,
  wallHitsLeft = 0,
  doors: readonly RunDoor[] = NO_DOORS,
  doorNeed = 0,
  doorVoteEndsAt: number | null = null,
  doorMask = 0,
  element: ElementId | null = null,
  circles: readonly WispCircleView[] = NO_CIRCLES,
  chests: readonly DeepwaysChestView[] = NO_CHESTS
): void {
  const prev = dungeonArenas.get(roomKey)?.arenaId;
  // A room with broken decor caches its walk grid by room key alone, so a door or gate change must drop it
  const maskBefore = brokenDecor.has(roomKey) ? dynamicMask(roomKey) : -1;
  dungeonArenas.set(roomKey, { arenaId, gateLocked, kind, lighting, markers, markerCycleAt, blackout, wallHitsLeft, doors, doorNeed, doorVoteEndsAt, doorMask, element, circles, chests });
  if (maskBefore >= 0 && (prev !== arenaId || dynamicMask(roomKey) !== maskBefore)) walkGridCache.delete(roomKey);
  if (prev && prev !== arenaId) releaseArenaTemplate(prev);
}

export function clearDungeonArena(roomKey: string): void {
  const prev = dungeonArenas.get(roomKey)?.arenaId;
  dungeonArenas.delete(roomKey);
  clearBrokenDecor(roomKey);
  if (prev) releaseArenaTemplate(prev);
}

export function getDungeonArena(roomKey: string): Readonly<DungeonArenaSlot> | null {
  return dungeonArenas.get(roomKey) ?? null;
}

/** A run's campfire burns only in a cleared room, and never in a shop. One rule for healing, prompt and art. */
export function isCampfireLit(roomKey: string): boolean {
  const slot = dungeonArenas.get(roomKey);
  return slot !== undefined && !slot.gateLocked && slot.kind !== 'shop';
}

/** Applies a run's arena and gate state; one rule for server and client. */
export function syncDungeonArena(
  state: Pick<DungeonRunState, 'instanceId' | 'arenaId' | 'lifecycle' | 'roomState' | 'roomKind' | 'lightingPreset'> &
    Partial<Pick<DungeonRunState, 'eventMarkers' | 'eventCycleAt' | 'mutator' | 'wallHitsLeft' | 'doors' | 'doorNeed' | 'doorVoteEndsAt' | 'doorMask' | 'element' | 'circles' | 'chests'>>
): void {
  setDungeonArena(
    state.instanceId,
    state.arenaId,
    state.lifecycle !== 'ACTIVE' || state.roomState !== 'CLEARED',
    state.roomKind,
    state.lightingPreset,
    state.lifecycle === 'ACTIVE' && state.roomState === 'LOCKED_COMBAT' ? (state.eventMarkers ?? NO_MARKERS) : NO_MARKERS,
    state.eventCycleAt ?? null,
    state.lifecycle === 'ACTIVE' && state.roomState === 'LOCKED_COMBAT' && state.mutator === 'blackout',
    state.wallHitsLeft ?? 0,
    state.lifecycle === 'ACTIVE' && state.roomState === 'CLEARED' ? (state.doors ?? NO_DOORS) : NO_DOORS,
    state.doorNeed ?? 0,
    state.doorVoteEndsAt ?? null,
    state.doorMask ?? 0,
    state.element ?? null,
    state.lifecycle === 'ACTIVE' ? (state.circles ?? NO_CIRCLES) : NO_CIRCLES,
    state.lifecycle === 'ACTIVE' ? (state.chests ?? NO_CHESTS) : NO_CHESTS
  );
}

/** Dynamic colliders per arena: exit doors 0..1 (#164), the Cracked Wall (#162), then Deepways doors N/E/S/W (#379). */
const CRACKED_WALL_SLOT = 2;
export const DOOR_SLOT_BASE = 3;
export const DYNAMIC_SLOTS = 7;

export function dynamicObstacle(roomKey: string, i: number): RectObstacle | null {
  const slot = dungeonArenas.get(roomKey);
  if (!slot) return null;
  const arena = getArenaDefinition(slot.arenaId).arena;
  if (!arena) return null;
  if (i < CRACKED_WALL_SLOT) {
    const gate = arena.exitGates[i];
    return gate && (slot.gateLocked || i >= slot.doors.length) ? gate : null;
  }
  if (i === CRACKED_WALL_SLOT) return slot.wallHitsLeft > 0 ? (arena.crackedWall?.wall ?? null) : null;
  // A door slot is wall unless the mask opens it, and shut while the room fights
  const door = arena.doorSlots?.[i - DOOR_SLOT_BASE];
  return door && (slot.gateLocked || !(slot.doorMask & (1 << (i - DOOR_SLOT_BASE)))) ? door : null;
}

// Per-instance decor (home:<userId> lofts, club:<clubId> lounges), compiled onto the
// template and recompiled when a live map edit swaps it; server and client both fill this
const instanceDecor = new Map<
  string,
  { layout: readonly GridLayoutItem[]; base: RoomDefinition | null; def: RoomDefinition | null }
>();

export function setInstanceDecor(roomId: string, layout: readonly GridLayoutItem[]): void {
  instanceDecor.set(roomId, { layout, base: null, def: null });
  walkGridCache.delete(roomId);
}

export function clearInstanceDecor(roomId: string): void {
  instanceDecor.delete(roomId);
  walkGridCache.delete(roomId);
}

export function getRoomDefinition(roomId: string): RoomDefinition {
  const tpl = resolveRoomTemplateId(roomId);
  if (tpl === 'home-loft' || tpl === 'club-lounge') {
    const base = tpl === 'home-loft' ? HOME_LOFT_ROOM_DEFINITION : CLUB_LOUNGE_ROOM_DEFINITION;
    const entry = instanceDecor.get(roomId);
    if (!entry) return base;
    if (entry.base !== base || !entry.def) {
      entry.def = compileLoftRoom(entry.layout, base);
      entry.base = base;
      walkGridCache.delete(roomId);
    }
    return entry.def;
  }
  if (isArenaTemplateId(tpl)) return getArenaDefinition(tpl);
  return ROOM_DEFINITIONS[tpl] ?? ROOM_DEFINITIONS[HUB_ROOM_ID]!;
}

export interface RoomSize {
  readonly width: number;
  readonly height: number;
}

// One size object per definition, so per-frame callers do not allocate
const roomSizeCache = new WeakMap<RoomDefinition, RoomSize>();

export function getRoomSize(roomId: string): RoomSize {
  const def = getRoomDefinition(roomId);
  let size = roomSizeCache.get(def);
  if (!size) {
    size = { width: def.width ?? WORLD_WIDTH, height: def.height ?? WORLD_HEIGHT };
    roomSizeCache.set(def, size);
  }
  return size;
}

export function clampToWorld(
  x: number,
  y: number,
  roomId: string = 'sunbeam-plaza'
): { x: number; y: number } {
  const { width, height } = getRoomSize(roomId);
  return {
    x: Math.max(WORLD_PADDING, Math.min(width - WORLD_PADDING, x)),
    y: Math.max(WORLD_PADDING, Math.min(height - WORLD_PADDING, y)),
  };
}

const brokenDecor = new Map<string, Set<string>>();

export function getBrokenDecor(roomKey: string): ReadonlySet<string> | undefined {
  return brokenDecor.get(roomKey);
}

export function setBrokenDecor(
  roomKey: string,
  ids: readonly string[] | ReadonlySet<string> | undefined
): void {
  const prev = brokenDecor.get(roomKey);
  const size = ids ? (Array.isArray(ids) ? ids.length : (ids as ReadonlySet<string>).size) : 0;
  if (size === 0) {
    if (prev) {
      brokenDecor.delete(roomKey);
      walkGridCache.delete(roomKey);
    }
    return;
  }
  let set = prev;
  if (!set) {
    set = new Set<string>();
    brokenDecor.set(roomKey, set);
  }
  let changed = set.size !== size;
  if (!changed) {
    for (const id of ids!) {
      if (!set.has(id)) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) return;
  set.clear();
  for (const id of ids!) set.add(id);
  walkGridCache.delete(roomKey);
}

export function clearBrokenDecor(roomKey: string): void {
  if (brokenDecor.delete(roomKey)) {
    walkGridCache.delete(roomKey);
  }
}

export function resolveCollisions(
  targetX: number,
  targetY: number,
  radius: number = PLAYER_RADIUS,
  roomId: string = 'sunbeam-plaza'
): { x: number; y: number } {
  const obstacles = getRoomDefinition(roomId).obstacles;
  const broken = brokenDecor.get(roomId);
  // Dynamic colliders (locked gate, Cracked Wall) also feed the walk grid and line of sight (#162)
  const obstacleCount = obstacles.length + DYNAMIC_SLOTS;
  let { x, y } = clampToWorld(targetX, targetY, roomId);

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacleCount; i++) {
      const obs = i < obstacles.length ? obstacles[i]! : dynamicObstacle(roomId, i - obstacles.length);
      if (!obs) continue;
      if (broken && i < obstacles.length && broken.has(obs.id)) continue;
      if (obs.kind === 'circle') {
        const dx = x - obs.x;
        const dy = y - obs.y;
        const minDist = obs.radius + radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          x = obs.x + (dx / dist) * minDist;
          y = obs.y + (dy / dist) * minDist;
        }
      } else {
        const closestX = Math.max(obs.x, Math.min(x, obs.x + obs.width));
        const closestY = Math.max(obs.y, Math.min(y, obs.y + obs.height));
        const dx = x - closestX;
        const dy = y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < radius * radius) {
          if (distSq === 0) {
            const leftDist = x - obs.x;
            const rightDist = obs.x + obs.width - x;
            const topDist = y - obs.y;
            const bottomDist = obs.y + obs.height - y;
            const minEdge = Math.min(leftDist, rightDist, topDist, bottomDist);
            if (minEdge === leftDist) x = obs.x - radius;
            else if (minEdge === rightDist) x = obs.x + obs.width + radius;
            else if (minEdge === topDist) y = obs.y - radius;
            else y = obs.y + obs.height + radius;
          } else {
            const dist = Math.sqrt(distSq);
            const overlap = radius - dist;
            x += (dx / dist) * overlap;
            y += (dy / dist) * overlap;
          }
        }
      }
    }
    const clamped = clampToWorld(x, y, roomId);
    x = clamped.x;
    y = clamped.y;
  }

  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

export function getSpawnPoint(
  seed?: number,
  roomId: string = 'sunbeam-plaza'
): { x: number; y: number } {
  const def = getRoomDefinition(roomId);
  if (roomId === 'sunbeam-plaza') {
    const angle = (seed ?? Math.random()) * Math.PI * 2;
    const dist = 110 + (seed ?? Math.random()) * 35;
    return resolveCollisions(
      600 + Math.cos(angle) * dist,
      400 + Math.sin(angle) * dist,
      PLAYER_RADIUS,
      roomId
    );
  }
  const jitterX = ((seed ?? Math.random()) - 0.5) * 60;
  const jitterY = ((seed ?? Math.random()) - 0.5) * 40;
  return resolveCollisions(
    def.defaultSpawn.x + jitterX,
    def.defaultSpawn.y + jitterY,
    PLAYER_RADIUS,
    roomId
  );
}

export function findTriggeredPortal(
  roomId: string,
  x: number,
  y: number
): PortalDefinition | null {
  const portals = getRoomDefinition(roomId).portals;
  for (const portal of portals) {
    const halfW = portal.width / 2;
    const halfH = portal.height / 2;
    if (
      x >= portal.x - halfW &&
      x <= portal.x + halfW &&
      y >= portal.y - halfH &&
      y <= portal.y + halfH
    ) {
      return portal;
    }
  }
  return null;
}

export function findNearestProp(
  roomId: string,
  x: number,
  y: number
): InteractiveProp | null {
  const props = getRoomDefinition(roomId).props;
  let nearest: InteractiveProp | null = null;
  let bestDistSq = Infinity;
  for (const prop of props) {
    const dx = x - prop.x;
    const dy = y - prop.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= prop.radius * prop.radius && distSq < bestDistSq) {
      bestDistSq = distSq;
      nearest = prop;
    }
  }
  return nearest;
}

/** Seat spots of a prop; multi-seat props spread across their facing axis */
export function getPropSeats(prop: InteractiveProp): WorldPoint[] {
  const { seatX, seatY } = prop;
  if (seatX === undefined || seatY === undefined) return [];
  const alongY = prop.seatFacing === 'left' || prop.seatFacing === 'right';
  return (prop.seatOffsets ?? [0]).map((o) => (alongY ? { x: seatX, y: seatY + o } : { x: seatX + o, y: seatY }));
}

/** A seated occupant within 2px holds the spot */
export function isSeatTaken(
  x: number,
  y: number,
  occupants: Iterable<{ x: number; y: number; seated?: boolean }>
): boolean {
  for (const o of occupants) {
    if (o.seated && Math.abs(o.x - x) <= 2 && Math.abs(o.y - y) <= 2) return true;
  }
  return false;
}

/** Nearest free seat of a prop, or null when every seat is held */
export function findFreeSeat(
  prop: InteractiveProp,
  fromX: number,
  fromY: number,
  occupants: readonly { x: number; y: number; seated?: boolean }[]
): WorldPoint | null {
  let best: WorldPoint | null = null;
  let bestDist = Infinity;
  for (const seat of getPropSeats(prop)) {
    const d = Math.hypot(seat.x - fromX, seat.y - fromY);
    if (d < bestDist && !isSeatTaken(seat.x, seat.y, occupants)) {
      best = seat;
      bestDist = d;
    }
  }
  return best;
}

// === LIGHTWEIGHT A* CLICK-TO-MOVE PATHFINDING ===

export interface WorldPoint {
  x: number;
  y: number;
}

export const NAV_CELL = 20;
const NAV_DIRS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/** Per cell: distance from the cell centre to the nearest collider (0 outside the walk bounds). */
interface WalkGrid {
  clearance: Float64Array;
  cols: number;
  rows: number;
}

/** Player walk grid clearance; a cell is walkable for radius r when clearance >= r + 2 (#331). */
const PLAYER_CLEARANCE = PLAYER_RADIUS + 2;

const walkGridCache = new Map<string, WalkGrid>();
/** Cached walk grid keys; tests check eviction (#378). */
export const walkGridKeys = (): string[] => [...walkGridCache.keys()];

function isPointBlocked(
  x: number,
  y: number,
  roomId: string,
  radius: number = PLAYER_RADIUS + 2
): boolean {
  const { width, height } = getRoomSize(roomId);
  if (
    x < WORLD_PADDING ||
    x > width - WORLD_PADDING ||
    y < WORLD_PADDING ||
    y > height - WORLD_PADDING
  ) {
    return true;
  }
  const broken = brokenDecor.get(roomId);
  for (const obs of getRoomDefinition(roomId).obstacles) {
    if (broken?.has(obs.id)) continue;
    if (obstacleBlocks(obs, x, y, radius)) return true;
  }
  for (let i = 0; i < DYNAMIC_SLOTS; i++) {
    const obs = dynamicObstacle(roomId, i);
    if (obs && obstacleBlocks(obs, x, y, radius)) return true;
  }
  return false;
}

export function dynamicMask(roomKey: string): number {
  let mask = 0;
  for (let i = 0; i < DYNAMIC_SLOTS; i++) if (dynamicObstacle(roomKey, i)) mask |= 1 << i;
  return mask;
}

export function obstacleBlocks(obs: Obstacle, x: number, y: number, radius: number): boolean {
  if (obs.kind === 'circle') {
    const dx = x - obs.x;
    const dy = y - obs.y;
    const minDist = obs.radius + radius;
    return dx * dx + dy * dy < minDist * minDist;
  }
  const cx = Math.max(obs.x, Math.min(x, obs.x + obs.width));
  const cy = Math.max(obs.y, Math.min(y, obs.y + obs.height));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < radius * radius;
}

function obstacleDistance(obs: Obstacle, x: number, y: number): number {
  if (obs.kind === 'circle') return Math.hypot(x - obs.x, y - obs.y) - obs.radius;
  const cx = Math.max(obs.x, Math.min(x, obs.x + obs.width));
  const cy = Math.max(obs.y, Math.min(y, obs.y + obs.height));
  return Math.hypot(x - cx, y - cy);
}

/** Walkable straight line at a body radius (default: the player's). Sight is shared/los.ts (#313). */
export function hasWalkLine(
  roomId: string,
  from: WorldPoint,
  to: WorldPoint,
  radius: number = PLAYER_RADIUS
): boolean {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 10));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (
      isPointBlocked(
        from.x + (to.x - from.x) * t,
        from.y + (to.y - from.y) * t,
        roomId,
        radius + 1
      )
    ) {
      return false;
    }
  }
  return true;
}

function getWalkGrid(roomId: string): WalkGrid {
  // Lofts and lounges differ per instance, so they cache per room id; dungeon arenas per template and collider state (#162)
  const slot = dungeonArenas.get(roomId);
  const broken = brokenDecor.get(roomId);
  const key =
    roomId.startsWith('home:') || roomId.startsWith('club:') || (broken && broken.size > 0)
      ? roomId
      : slot
        ? `${slot.arenaId}|${dynamicMask(roomId)}`
        : resolveRoomTemplateId(roomId);
  const cached = walkGridCache.get(key);
  if (cached) return cached;
  const { width, height } = getRoomSize(roomId);
  const cols = Math.floor(width / NAV_CELL);
  const rows = Math.floor(height / NAV_CELL);
  const clearance = new Float64Array(cols * rows);
  const obstacles = getRoomDefinition(roomId).obstacles;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * NAV_CELL + NAV_CELL / 2;
      const y = r * NAV_CELL + NAV_CELL / 2;
      let d = Infinity;
      if (x < WORLD_PADDING || x > width - WORLD_PADDING || y < WORLD_PADDING || y > height - WORLD_PADDING) d = 0;
      else {
        for (const obs of obstacles) if (!broken?.has(obs.id)) d = Math.min(d, obstacleDistance(obs, x, y));
        for (let i = 0; i < DYNAMIC_SLOTS; i++) {
          const obs = dynamicObstacle(roomId, i);
          if (obs) d = Math.min(d, obstacleDistance(obs, x, y));
        }
      }
      clearance[r * cols + c] = Math.max(0, d);
    }
  }
  const grid = { clearance, cols, rows };
  walkGridCache.set(key, grid);
  return grid;
}

// Reused A* scratch (#331): enemies path every few hundred ms, so the search allocates nothing per call.
// A cell's g/f/cameFrom are valid only when its stamp equals the current generation.
let navCap = 0;
let navGen = 0;
let navStamp = new Uint32Array(0);
let navClosed = new Uint32Array(0);
let navG = new Float32Array(0);
let navF = new Float32Array(0);
let navFrom = new Int32Array(0);
let navHeap = new Int32Array(0);

function navScratch(total: number): void {
  if (total > navCap) {
    navCap = total;
    navStamp = new Uint32Array(total);
    navClosed = new Uint32Array(total);
    navG = new Float32Array(total);
    navF = new Float32Array(total);
    navFrom = new Int32Array(total);
    navHeap = new Int32Array(total * 8);
    navGen = 0;
  }
  navGen++;
  if (navGen === 0xffffffff) {
    navStamp.fill(0);
    navClosed.fill(0);
    navGen = 1;
  }
}

/** Nearest cell (within 5 rings) whose clearance fits; -1 if none. */
function snapWalkable(walk: WalkGrid, col: number, row: number, need: number): number {
  const { clearance, cols, rows } = walk;
  const cc = Math.max(0, Math.min(cols - 1, col));
  const cr = Math.max(0, Math.min(rows - 1, row));
  if (clearance[cr * cols + cc]! >= need) return cr * cols + cc;
  for (let rad = 1; rad <= 5; rad++) {
    let best = -1;
    let bestD = Infinity;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        if (clearance[nr * cols + nc]! >= need) {
          const d = dc * dc + dr * dr;
          if (d < bestD) {
            bestD = d;
            best = nr * cols + nc;
          }
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** Centre of the nearest walk-grid cell a body of this radius fits in, or null (stuck recovery, #331). */
export function nearestFreePoint(roomId: string, x: number, y: number, radius: number): WorldPoint | null {
  const walk = getWalkGrid(roomId);
  const idx = snapWalkable(walk, Math.floor(x / NAV_CELL), Math.floor(y / NAV_CELL), radius + 2);
  if (idx < 0) return null;
  const c = idx % walk.cols;
  return { x: c * NAV_CELL + NAV_CELL / 2, y: ((idx - c) / walk.cols) * NAV_CELL + NAV_CELL / 2 };
}

function smoothWaypoints(
  roomId: string,
  start: WorldPoint,
  points: WorldPoint[],
  radius: number
): WorldPoint[] {
  if (points.length <= 1) return points;
  const out: WorldPoint[] = [];
  let anchor = start;
  let i = 0;
  while (i < points.length) {
    let furthest = i;
    for (let j = points.length - 1; j > i; j--) {
      if (hasWalkLine(roomId, anchor, points[j]!, radius)) {
        furthest = j;
        break;
      }
    }
    const chosen = points[furthest]!;
    out.push(chosen);
    anchor = chosen;
    i = furthest + 1;
  }
  return out;
}

/** True when the nav grid connects the two points (flood fill); used by arena layout tests. */
export function navReachable(roomId: string, from: WorldPoint, to: WorldPoint): boolean {
  const walk = getWalkGrid(roomId);
  const start = snapWalkable(walk, Math.floor(from.x / NAV_CELL), Math.floor(from.y / NAV_CELL), PLAYER_CLEARANCE);
  const goalIdx = snapWalkable(walk, Math.floor(to.x / NAV_CELL), Math.floor(to.y / NAV_CELL), PLAYER_CLEARANCE);
  if (start < 0 || goalIdx < 0) return false;
  const { clearance, cols, rows } = walk;
  const seen = new Uint8Array(cols * rows);
  const queue = [start];
  seen[start] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const idx = queue[qi]!;
    if (idx === goalIdx) return true;
    const c = idx % cols;
    const r = (idx - c) / cols;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const n = nr * cols + nc;
      if (!seen[n] && clearance[n]! >= PLAYER_CLEARANCE) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return false;
}

/** Player click-to-walk path. Unreachable goals fall back to the bare goal. */
export function findPath(
  roomId: string,
  from: WorldPoint,
  to: WorldPoint
): WorldPoint[] {
  const goal = resolveCollisions(to.x, to.y, PLAYER_RADIUS, roomId);
  return searchPath(roomId, from, goal, PLAYER_RADIUS) ?? [goal];
}

/** Path for a body of this radius (enemies, #331), or null when no route fits. */
export function findBodyPath(roomId: string, from: WorldPoint, to: WorldPoint, radius: number): WorldPoint[] | null {
  return searchPath(roomId, from, resolveCollisions(to.x, to.y, radius, roomId), radius);
}

function searchPath(roomId: string, from: WorldPoint, goal: WorldPoint, radius: number): WorldPoint[] | null {
  if (Math.hypot(goal.x - from.x, goal.y - from.y) < 4) return [];
  if (hasWalkLine(roomId, from, goal, radius)) return [goal];

  const walk = getWalkGrid(roomId);
  const { clearance, cols, rows } = walk;
  const need = radius + 2;
  const startIdx = snapWalkable(walk, Math.floor(from.x / NAV_CELL), Math.floor(from.y / NAV_CELL), need);
  const goalIdx = snapWalkable(walk, Math.floor(goal.x / NAV_CELL), Math.floor(goal.y / NAV_CELL), need);
  if (startIdx < 0 || goalIdx < 0) return null;
  if (startIdx === goalIdx) return [goal];

  navScratch(cols * rows);
  const gen = navGen;
  const gc = goalIdx % cols;
  const gr = (goalIdx - gc) / cols;
  const sc = startIdx % cols;
  let heapLen = 0;
  const heapPush = (idx: number) => {
    let i = heapLen++;
    navHeap[i] = idx;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (navF[navHeap[p]!]! <= navF[navHeap[i]!]!) break;
      const tmp = navHeap[p]!;
      navHeap[p] = navHeap[i]!;
      navHeap[i] = tmp;
      i = p;
    }
  };
  const heapPop = (): number => {
    const top = navHeap[0]!;
    const last = navHeap[--heapLen]!;
    if (heapLen > 0) {
      navHeap[0] = last;
      let i = 0;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < heapLen && navF[navHeap[l]!]! < navF[navHeap[best]!]!) best = l;
        if (r < heapLen && navF[navHeap[r]!]! < navF[navHeap[best]!]!) best = r;
        if (best === i) break;
        const tmp = navHeap[i]!;
        navHeap[i] = navHeap[best]!;
        navHeap[best] = tmp;
        i = best;
      }
    }
    return top;
  };

  navStamp[startIdx] = gen;
  navG[startIdx] = 0;
  navF[startIdx] = Math.hypot(gc - sc, gr - (startIdx - sc) / cols);
  navFrom[startIdx] = -1;
  heapPush(startIdx);

  let found = false;
  while (heapLen > 0) {
    const cur = heapPop();
    if (navClosed[cur] === gen) continue;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    navClosed[cur] = gen;
    const cc = cur % cols;
    const cr = (cur - cc) / cols;
    const curG = navG[cur]!;
    for (const [dc, dr, cost] of NAV_DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (navClosed[nIdx] === gen || clearance[nIdx]! < need) continue;
      // Prevent corner-cutting diagonally past blocked orthogonal cells
      if (dc !== 0 && dr !== 0 && (clearance[cr * cols + nc]! < need || clearance[nr * cols + cc]! < need)) continue;
      const nextG = curG + cost;
      if (navStamp[nIdx] !== gen || nextG < navG[nIdx]!) {
        navStamp[nIdx] = gen;
        navFrom[nIdx] = cur;
        navG[nIdx] = nextG;
        navF[nIdx] = nextG + Math.hypot(gc - nc, gr - nr);
        if (heapLen < navHeap.length) heapPush(nIdx);
      }
    }
  }

  if (!found) return null;

  const rawPoints: WorldPoint[] = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const c = trace % cols;
    const r = (trace - c) / cols;
    rawPoints.push({ x: c * NAV_CELL + NAV_CELL / 2, y: r * NAV_CELL + NAV_CELL / 2 });
    trace = navFrom[trace]!;
  }
  rawPoints.reverse();
  rawPoints[rawPoints.length - 1] = goal;

  return smoothWaypoints(roomId, from, rawPoints, radius);
}
