import { z } from 'zod';
import { AVATAR_IDS } from './avatars.js';
import type { EnemyArchetype } from './combat.js';
import { EMOTE_IDS } from './emotes.js';
import { decorBlocksLoS, decorCollider, decorLight, decorParams, decorParamsIssue, isDecorKind } from './decor.js';
import type { ArenaLayout, ArenaLight, DecorPlacement, InteractiveProp, MobSpawnPost, NpcPost, Obstacle, PortalDefinition, RectObstacle, RoomDefinition, RoomId, RoomTemplateId, WorldPoint, ZoneDefinition } from './world.js';

/** Room map files (#245): one JSON per room in shared/maps, edited by the map editor (#243). */
export const MAP_FORMAT_VERSION = 1;
/** New room ids (#251): lower-case slug; never a prefix the room keys use for instances */
export const NEW_ROOM_ID = /^(?!(?:home|club|dungeon|dw)(?:-|$))[a-z][a-z0-9-]{1,39}$/;

export const PROP_KINDS = [
  'seat', 'jukebox', 'arcade', 'landmark', 'guestbook', 'wish_fountain', 'market_mat', 'fishing_spot', 'forage_spot',
  'planter_box', 'museum_case', 'brew_station', 'jam_circle', 'tabletop', 'sketch_easel', 'tile_flip', 'dungeon_gate',
  'dungeon_campfire', 'dungeon_merchant', 'dungeon_shrine', 'club_decor_slot', 'club_hearth', 'armory', 'deepway_gate',
] as const;

const facing = z.enum(['up', 'down', 'left', 'right']);
/** Deepways door sides (#379); the index is the door mask bit and opposite = (i + 2) % 4 */
export const DOOR_SIDES = ['n', 'e', 's', 'w'] as const;
export type DoorSide = (typeof DOOR_SIDES)[number];
export const NPC_PATROL_MODES = ['loop', 'pingpong', 'once'] as const;
/** NPC text caps (#364): name and status fit the nameplate and dialogue header; lines fit a chat bubble */
export const NPC_TEXT = { name: 24, status: 40, line: 160, lines: 8 } as const;
/** Errand text caps (#365): title and chip fit the journal and quest chip; prompt fits the dialogue card */
export const ERRAND_TEXT = { title: 40, chip: 32, prompt: 320 } as const;
export const ERRAND_ID = /^errand-[a-z0-9-]{1,40}$/;
const errandText = (max: number) => z.string().trim().min(1).max(max);
/** What the player does (#365); progress is counted in server/db.ts by kind */
export const ErrandObjectiveSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('visit_room'), targetRoomId: z.string().min(1), targetCount: z.literal(1) }).strict(),
  z.object({ kind: z.literal('emote_count'), targetCount: z.number().int().min(1).max(20) }).strict(),
  z.object({ kind: z.literal('use_jukebox'), targetCount: z.literal(1) }).strict(),
  z.object({ kind: z.literal('sign_guestbook'), targetCount: z.literal(1) }).strict(),
]);
/** An NPC's errand (#365); the database keeps its id, so map lint refuses dropping or renaming a repo one */
export const NpcErrandSchema = z.object({
  id: z.string().regex(ERRAND_ID),
  title: errandText(ERRAND_TEXT.title),
  chipLabel: errandText(ERRAND_TEXT.chip),
  promptLine: errandText(ERRAND_TEXT.prompt),
  // Cap: map lint against tuning.world.errandRewardMaxSunbeams
  rewardSunbeams: z.number().int().min(0),
  // Checked against the pocket items by map lint
  rewardItemId: z.string().min(1),
  objective: ErrandObjectiveSchema,
}).strict();
export type NpcErrand = z.infer<typeof NpcErrandSchema>;
const id = z.string().min(1).max(64);
const n = z.number().finite();
const rect = { x: n, y: n, width: n.nonnegative(), height: n.nonnegative() };
const rectObj = z.object(rect).strict();
// Same list as ENEMY_ARCHETYPES (shared/combat.ts); importing it here would cycle through world.ts
const archetype = z.enum(['swarmer', 'bruiser', 'ranged', 'disruptor', 'elite']);
type ArchetypeMatches = z.infer<typeof archetype> extends EnemyArchetype ? (EnemyArchetype extends z.infer<typeof archetype> ? true : never) : never;
const archetypeMatches: ArchetypeMatches = true;
void archetypeMatches;
/** Pack roster row (#351): archetype x count, resolved through the dungeon's seeded roster */
const rosterRow = z.object({ archetype, count: z.number().int().min(1).max(12) }).strict();
// Line of sight (#312): absent = default (obstacles block sight and movement; decor follows its kind)
const blocksLoS = z.boolean().optional();
const blocksMove = z.boolean().optional();

/** Exported for the editor inspector (#250), which builds its fields from these shapes */
export const MapObjectSchema = z.discriminatedUnion('kind', [
  z.object({ id, kind: z.literal('spawn'), x: n, y: n }).strict(),
  z.object({ id, kind: z.literal('zone'), label: z.string(), ...rect, accent: z.string() }).strict(),
  z.object({ id, kind: z.literal('obstacle-circle'), x: n, y: n, radius: n.positive(), blocksLoS, blocksMove }).strict(),
  z.object({ id, kind: z.literal('obstacle-rect'), ...rect, blocksLoS, blocksMove }).strict(),
  z.object({
    id, kind: z.literal('portal'), label: z.string(), targetRoomId: z.string(), ...rect,
    spawnX: n, spawnY: n, accent: z.string(), edge: z.enum(['top', 'bottom', 'left', 'right']),
  }).strict(),
  z.object({
    id, kind: z.literal('prop'), propKind: z.enum(PROP_KINDS), label: z.string(), x: n, y: n, radius: n.nonnegative(),
    seatX: n.optional(), seatY: n.optional(), seatFacing: facing.optional(), seatOffsets: z.array(n).optional(),
    loreLine: z.string().optional(), arcadeGameId: z.enum(['star-catch', 'meteor-dodge', 'synth-tap']).optional(),
    tabletopGame: z.enum(['connect4', 'card-duel']).optional(),
  }).strict(),
  z.object({ id, kind: z.literal('player-spawn'), x: n, y: n }).strict(),
  /** Spawn region (#256): `weight` = share of spawns placed here (default 1); `table` = weighted enemy ids that replace the roster pick for matching archetypes */
  z.object({
    id, kind: z.literal('enemy-zone'), ...rect,
    weight: n.min(0.01).max(1000).optional(),
    table: z.record(z.string().min(1).max(64), n.min(0.01).max(1000)).optional(),
  }).strict(),
  /** `side` (#379): a Deepways door slot on that wall, not a current-mode exit gate */
  z.object({ id, kind: z.literal('exit-gate'), ...rect, side: z.enum(DOOR_SIDES).optional() }).strict(),
  /** Pack (#168, #351): no `trigger` = placed at room load; `roster` absent = cycle the encounter's waves */
  z.object({ id, kind: z.literal('pack'), zone: rectObj, trigger: rectObj.optional(), roster: z.array(rosterRow).min(1).max(8).optional() }).strict(),
  /** `radiusPx` absent = the lighting preset's prop radius; `revealsFog: false` = decorative, no fog cut (#312) */
  z.object({
    id, kind: z.literal('light'), x: n, y: n,
    radiusPx: n.min(20).max(1200).optional(),
    revealsFog: z.boolean().optional(),
    color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
    intensity: n.min(0.2).max(2).optional(),
    flicker: z.boolean().optional(),
  }).strict(),
  z.object({ id, kind: z.literal('merchant'), x: n, y: n }).strict(),
  z.object({ id, kind: z.literal('cracked-wall'), ...rect, lootX: n, lootY: n }).strict(),
  /** Id is the NPC id (npc-milo); quests stay in code keyed by it (#267). Identity and chatter from the map (#364) */
  // Patrol (#361): 2+ waypoints walk the route; mode defaults to loop, pause to tuning.world.npcPatrolPauseMs
  z.object({
    // waitMs (#362): pause after arriving at this node; absent = the NPC's pauseMs
    id, kind: z.literal('npc'), x: n, y: n, facing, waypoints: z.array(z.object({ x: n, y: n, waitMs: n.min(0).max(600_000).optional() }).strict()),
    patrol: z.enum(NPC_PATROL_MODES).optional(),
    pauseMs: n.min(1_000).max(600_000).optional(),
    idleFacings: z.array(facing).max(4).optional(),
    name: z.string().trim().min(1).max(NPC_TEXT.name),
    avatarId: z.enum(AVATAR_IDS),
    statusText: z.string().trim().max(NPC_TEXT.status),
    lines: z.array(z.string().trim().min(1).max(NPC_TEXT.line)).max(NPC_TEXT.lines),
    emotes: z.array(z.enum(EMOTE_IDS)).max(EMOTE_IDS.length),
    /** Room welcome chat on boot; the first NPC that has one speaks it */
    welcomeLine: z.string().trim().min(1).max(NPC_TEXT.line).optional(),
    errand: NpcErrandSchema.optional(),
  }).strict(),
  /** Overworld mob post; id is the spawn id, enemyId keys ENEMY_DEFS (checked by map lint) */
  z.object({ id, kind: z.literal('mob-spawn'), enemyId: z.string().min(1), x: n, y: n }).strict(),
  // Decor (#253): params hold overrides of the kind's defaults (#256), checked merged in MapFile (shared/decor.ts)
  z.object({ id, kind: z.literal('decor'), decorKind: z.string().min(1), x: n, y: n, params: z.record(z.union([n, z.string().max(64), z.boolean()])), blocksLoS }).strict(),
]);
export type MapObject = z.infer<typeof MapObjectSchema>;

export const MapFile = z.object({
  formatVersion: z.literal(MAP_FORMAT_VERSION),
  id: z.string().min(1),
  name: z.string(),
  tagline: z.string(),
  backdropColor: z.string(),
  accentColor: z.string(),
  mapPos: z.object({ col: z.number().int(), row: z.number().int() }).strict(),
  outdoor: z.boolean().optional(),
  combatEnabled: z.boolean().optional(),
  instancedOnly: z.boolean().optional(),
  width: n.positive().optional(),
  height: n.positive().optional(),
  /** Authored order is runtime order: exit gate i is door i, packs are waves, enemy zones feed seeded picks */
  objects: z.array(MapObjectSchema),
}).strict().superRefine((m, ctx) => {
  const seen = new Set<string>();
  for (const o of m.objects) {
    if (seen.has(o.id)) ctx.addIssue({ code: 'custom', message: `duplicate object id ${o.id}` });
    seen.add(o.id);
  }
  for (const side of DOOR_SIDES) if (m.objects.filter((o) => o.kind === 'exit-gate' && o.side === side).length > 1) ctx.addIssue({ code: 'custom', message: `more than one ${side} door` });
  if (m.objects.filter((o) => o.kind === 'spawn').length !== 1) ctx.addIssue({ code: 'custom', message: 'needs exactly one spawn' });
  m.objects.forEach((o, i) => {
    const bad = o.kind === 'decor' ? decorParamsIssue(o.decorKind, o.params) : null;
    if (bad) ctx.addIssue({ code: 'custom', path: ['objects', i], message: `${o.id}: ${bad}` });
  });
});
export type MapFile = z.infer<typeof MapFile>;

/** Fixed key order, one object per line: small, mergeable diffs. */
export function stringifyMap(map: MapFile): string {
  const { objects, ...head } = map;
  const lines = Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
  const objs = objects.map((o, i) => `    ${JSON.stringify(o)}${i < objects.length - 1 ? ',' : ''}`);
  return `{\n${lines.join('\n')}\n  "objects": [\n${objs.join('\n')}\n  ]\n}\n`;
}

const pt = (o: { x: number; y: number }): WorldPoint => ({ x: o.x, y: o.y });
const box = (o: { x: number; y: number; width: number; height: number }) => ({ x: o.x, y: o.y, width: o.width, height: o.height });

/** Builds the runtime room from a parsed map file. */
export function toRoomDefinition(map: MapFile): RoomDefinition {
  const zones: ZoneDefinition[] = [];
  const obstacles: Obstacle[] = [];
  const portals: PortalDefinition[] = [];
  const props: InteractiveProp[] = [];
  const playerSpawns: WorldPoint[] = [];
  const enemyZones: ArenaLayout['enemyZones'][number][] = [];
  const exitGates: ArenaLayout['exitGates'][number][] = [];
  const doorSlots: (RectObstacle | undefined)[] = [];
  const packs: NonNullable<ArenaLayout['packs']>[number][] = [];
  const lights: ArenaLight[] = [];
  const sightBlockers: Obstacle[] = [];
  let spawn: WorldPoint = { x: 0, y: 0 };
  let merchantSpot: WorldPoint | undefined;
  let crackedWall: ArenaLayout['crackedWall'];
  const npcs: NpcPost[] = [];
  const mobSpawns: MobSpawnPost[] = [];
  const decor: DecorPlacement[] = [];
  for (const o of map.objects) {
    switch (o.kind) {
      case 'spawn': spawn = pt(o); break;
      case 'zone': zones.push({ id: o.id, label: o.label, ...box(o), accent: o.accent }); break;
      case 'obstacle-circle': {
        const ob: Obstacle = { kind: 'circle', id: o.id, x: o.x, y: o.y, radius: o.radius, ...(o.blocksLoS === false ? { blocksLoS: false as const } : {}) };
        (o.blocksMove === false ? sightBlockers : obstacles).push(ob);
        break;
      }
      case 'obstacle-rect': {
        const ob: Obstacle = { kind: 'rect', id: o.id, ...box(o), ...(o.blocksLoS === false ? { blocksLoS: false as const } : {}) };
        (o.blocksMove === false ? sightBlockers : obstacles).push(ob);
        break;
      }
      case 'portal': {
        const { kind: _k, targetRoomId, ...rest } = o;
        portals.push({ ...rest, targetRoomId: targetRoomId as RoomId });
        break;
      }
      case 'prop': {
        const { kind: _k, propKind, ...rest } = o;
        props.push({ ...rest, kind: propKind });
        break;
      }
      case 'player-spawn': playerSpawns.push(pt(o)); break;
      case 'enemy-zone': enemyZones.push({ ...box(o), ...(o.weight !== undefined ? { weight: o.weight } : {}), ...(o.table ? { table: o.table } : {}) }); break;
      case 'exit-gate':
        if (o.side) doorSlots[DOOR_SIDES.indexOf(o.side)] = { kind: 'rect', id: o.id, ...box(o) };
        else exitGates.push({ kind: 'rect', id: o.id, ...box(o) });
        break;
      case 'pack': packs.push({ zone: box(o.zone), ...(o.trigger ? { trigger: box(o.trigger) } : {}), ...(o.roster ? { roster: o.roster } : {}) }); break;
      case 'light':
        lights.push({
          id: o.id,
          ...pt(o),
          ...(o.radiusPx !== undefined ? { radiusPx: o.radiusPx } : {}),
          ...(o.revealsFog === false ? { revealsFog: false as const } : {}),
          ...(o.color !== undefined ? { color: o.color } : {}),
          ...(o.intensity !== undefined ? { intensity: o.intensity } : {}),
          ...(o.flicker !== undefined ? { flicker: o.flicker } : {}),
        });
        break;
      case 'merchant': merchantSpot = pt(o); break;
      case 'cracked-wall': crackedWall = { wall: { kind: 'rect', id: o.id, ...box(o) }, loot: { x: o.lootX, y: o.lootY } }; break;
      case 'npc':
        npcs.push({
          id: o.id, x: o.x, y: o.y, facing: o.facing, waypoints: o.waypoints.map((w) => (w.waitMs !== undefined ? { x: w.x, y: w.y, waitMs: w.waitMs } : pt(w))),
          ...(o.patrol ? { patrol: o.patrol } : {}),
          ...(o.pauseMs !== undefined ? { pauseMs: o.pauseMs } : {}),
          ...(o.idleFacings ? { idleFacings: o.idleFacings } : {}),
          name: o.name, avatarId: o.avatarId, statusText: o.statusText, lines: o.lines, emotes: o.emotes,
          ...(o.welcomeLine ? { welcomeLine: o.welcomeLine } : {}),
          ...(o.errand ? { errand: o.errand } : {}),
        });
        break;
      case 'mob-spawn': mobSpawns.push({ id: o.id, enemyId: o.enemyId, x: o.x, y: o.y }); break;
      case 'decor': {
        if (!isDecorKind(o.decorKind)) break;
        // Runtime decor carries full params: draws never merge defaults per frame
        decor.push({ id: o.id, kind: o.decorKind, x: o.x, y: o.y, params: decorParams(o.decorKind, o.params) as typeof o.params });
        const c = decorCollider(o.decorKind, o.params);
        const low = decorBlocksLoS(o.decorKind, o.blocksLoS) ? {} : { blocksLoS: false as const };
        if (c?.kind === 'circle') obstacles.push({ kind: 'circle', id: o.id, x: o.x + c.dx, y: o.y + c.dy, radius: c.radius, ...low });
        else if (c) obstacles.push({ kind: 'rect', id: o.id, x: o.x + c.dx, y: o.y + c.dy, width: c.width, height: c.height, ...low });
        const l = decorLight(o.decorKind, o.params);
        if (l) {
          lights.push({
            id: `${o.id}-light`,
            x: o.x + l.dx,
            y: o.y + l.dy,
            radiusPx: l.radiusPx,
            ...(l.revealsFog === false ? { revealsFog: false as const } : {}),
          });
        }
        break;
      }
    }
  }
  const isArena = playerSpawns.length > 0 || enemyZones.length > 0 || exitGates.length > 0 || doorSlots.length > 0;
  return {
    id: map.id as RoomTemplateId,
    name: map.name,
    tagline: map.tagline,
    backdropColor: map.backdropColor,
    accentColor: map.accentColor,
    mapPos: map.mapPos,
    ...(map.outdoor !== undefined ? { outdoor: map.outdoor } : {}),
    ...(map.combatEnabled !== undefined ? { combatEnabled: map.combatEnabled } : {}),
    ...(map.instancedOnly !== undefined ? { instancedOnly: map.instancedOnly } : {}),
    ...(map.width !== undefined ? { width: map.width } : {}),
    ...(map.height !== undefined ? { height: map.height } : {}),
    defaultSpawn: spawn,
    zones,
    obstacles,
    ...(sightBlockers.length ? { sightBlockers } : {}),
    portals,
    props,
    ...(npcs.length ? { npcs } : {}),
    ...(mobSpawns.length ? { mobSpawns } : {}),
    ...(decor.length ? { decor } : {}),
    ...(isArena
      ? {
          arena: {
            playerSpawns,
            enemyZones,
            exitGates,
            ...(doorSlots.length ? { doorSlots } : {}),
            ...(merchantSpot ? { merchantSpot } : {}),
            ...(crackedWall ? { crackedWall } : {}),
            ...(packs.length ? { packs } : {}),
            ...(lights.length ? { lights } : {}),
          },
        }
      : {}),
  };
}

/** Parses and builds one room; throws with the room id on a bad file. */
export function loadMap(raw: unknown): RoomDefinition {
  const parsed = MapFile.safeParse(raw);
  if (!parsed.success) throw new Error(`map ${(raw as { id?: string })?.id ?? '?'}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return toRoomDefinition(parsed.data);
}
