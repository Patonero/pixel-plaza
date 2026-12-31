/** Deepways floor generator (#381). Pure: the same triple always yields the same floors. No Math.random. */
import { COMBAT_TUNING } from './combatTuning.js';
import type { DungeonSeedSpec, GeneratedRoomNode } from './dungeonGenerator.js';
import type { LightingPreset, RoomKind } from './dungeons.js';
import { DEEPWAYS_GEN_VERSION, FAMILIES, deepwaysSeed, resolveTraits, type DeepwaysTraits, type FamilyId, type KeywordTriple } from './keywords.js';
import { createStream, pickDistinct, pickOne } from './prng.js';
import type { RuntimeRoomId } from './world.js';

export const DEEPWAYS_ROLES = ['start', 'combat', 'ambush', 'treasure', 'rest', 'stairs', 'idol'] as const;
export type DeepwaysRole = (typeof DEEPWAYS_ROLES)[number];

/** Door bits of a room's mask */
export const DOOR_N = 1;
export const DOOR_E = 2;
export const DOOR_S = 4;
export const DOOR_W = 8;
const DIRS = [
  { bit: DOOR_N, dx: 0, dy: -1 },
  { bit: DOOR_E, dx: 1, dy: 0 },
  { bit: DOOR_S, dx: 0, dy: 1 },
  { bit: DOOR_W, dx: -1, dy: 0 },
] as const;

/** Runner room kind per role, so a node still reads as a GeneratedRoomNode */
export const DEEPWAYS_ROLE_KIND: Record<DeepwaysRole, RoomKind> = {
  start: 'intro',
  combat: 'combat',
  ambush: 'twist',
  treasure: 'treasure',
  rest: 'rest',
  stairs: 'stairs',
  idol: 'boss',
};

// shortcut: current-mode archetype waves (roster comes from the family), #384/#387 add Deepways encounters
const ENCOUNTERS_BY_ROLE: Partial<Record<DeepwaysRole, readonly string[]>> = {
  combat: ['crypt-shade-pack', 'crypt-mixed-pack', 'sanctum-wisp-pack', 'sanctum-mixed-pack'],
  ambush: ['crypt-hazard-pack', 'sanctum-hazard-pack'],
  idol: ['crypt-elite-pack', 'sanctum-elite-pack'],
};

/** A room template the generator may place. The real pool comes from #383. */
export interface DeepwaysTemplate {
  id: string;
  /** Doors the layout has (DOOR_* bits). A room uses it when the mask holds every door the room needs; extra doors stay shut. */
  doors: number;
  roles: readonly DeepwaysRole[];
  /** Families it suits; empty means generic (fallback for any family) */
  families: readonly FamilyId[];
}

export interface DeepwaysRoomNode extends GeneratedRoomNode {
  /** A pool template id; the runner registers it before the room plays (#378) */
  templateId: RuntimeRoomId;
  role: DeepwaysRole;
  /** Same as row */
  floor: number;
  /** Grid cell on the floor */
  x: number;
  y: number;
  /** DOOR_* bits towards neighbour rooms on the same floor */
  doors: number;
}

export interface DeepwaysFloor {
  index: number;
  rooms: DeepwaysRoomNode[];
  startId: string;
  /** Stairs room, or the idol room on the last floor */
  exitId: string;
}

/** GeneratedDungeon-shaped (rows = floors, `next` = neighbour rooms plus the stairs' link down) */
export interface DeepwaysDungeon {
  spec: DungeonSeedSpec;
  triple: KeywordTriple;
  traits: DeepwaysTraits;
  floors: DeepwaysFloor[];
  nodes: DeepwaysRoomNode[];
  entryId: string;
  bossId: string;
}

const roomId = (floor: number, index: number): string => `${floor}.${index}`;
const MAX_LAYOUT_TRIES = 200;

interface Layout {
  cells: { x: number; y: number }[];
  parent: number[];
  exit: number;
}

/** Room count of a floor */
export function deepwaysRoomCount(floor: number): number {
  const t = COMBAT_TUNING.deepways;
  return Math.max(2, Math.round(t.roomsBase + floor * t.roomsPerFloor));
}

/**
 * Grid growth from the centre: a free cell joins only with at most one filled neighbour, so rooms form a tree and
 * adjacency equals doors. The exit is the farthest dead end; too close or too small reruns from the same stream.
 */
function growLayout(rng: () => number, target: number): Layout {
  const t = COMBAT_TUNING.deepways;
  const size = Math.max(3, Math.round(t.gridSize));
  let last: Layout | null = null;
  for (let attempt = 0; attempt < MAX_LAYOUT_TRIES; attempt++) {
    const grid = new Int16Array(size * size).fill(-1);
    const c = Math.floor(size / 2);
    const cells = [{ x: c, y: c }];
    const parent = [-1];
    const depth = [0];
    grid[c * size + c] = 0;
    const filledAround = (x: number, y: number): number => {
      let n = 0;
      for (const d of DIRS) {
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (nx >= 0 && ny >= 0 && nx < size && ny < size && grid[ny * size + nx]! >= 0) n++;
      }
      return n;
    };
    for (let q = 0; q < cells.length && cells.length < target; q++) {
      const cur = cells[q]!;
      for (const d of DIRS) {
        if (cells.length >= target) break;
        const nx = cur.x + d.dx;
        const ny = cur.y + d.dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size || grid[ny * size + nx]! >= 0) continue;
        if (filledAround(nx, ny) > 1 || rng() >= t.growChance) continue;
        grid[ny * size + nx] = cells.length;
        cells.push({ x: nx, y: ny });
        parent.push(q);
        depth.push(depth[q]! + 1);
      }
    }
    let exit = -1;
    for (let i = 1; i < cells.length; i++) {
      const isDeadEnd = filledAround(cells[i]!.x, cells[i]!.y) === 1;
      if (isDeadEnd && (exit < 0 || depth[i]! > depth[exit]!)) exit = i;
    }
    if (exit < 0) continue;
    last = { cells, parent, exit };
    if (cells.length === target && depth[exit]! >= Math.min(t.exitMinDoors, target - 1)) return last;
  }
  // shortcut: knobs that make the target unreachable keep the last try, the tuning bench shows it
  if (last) return last;
  // No dead end at all (grow chance 0): two rooms, so a run still builds
  const c = Math.floor(size / 2);
  return { cells: [{ x: c, y: c }, { x: c + 1, y: c }], parent: [-1, 0], exit: 1 };
}

/** Template for a role and door mask: family then generic, unused on this floor first. */
function pickTemplate(rng: () => number, pool: readonly DeepwaysTemplate[], role: DeepwaysRole, doors: number, family: FamilyId, used: Set<string>): RuntimeRoomId {
  const fits = pool.filter((tpl) => tpl.roles.includes(role) && (tpl.doors & doors) === doors);
  const tiers = [
    fits.filter((tpl) => tpl.families.includes(family) && !used.has(tpl.id)),
    fits.filter((tpl) => tpl.families.length === 0 && !used.has(tpl.id)),
    fits.filter((tpl) => tpl.families.includes(family)),
    fits.filter((tpl) => tpl.families.length === 0),
  ];
  const tier = tiers.find((list) => list.length > 0);
  if (!tier) throw new Error(`deepways: no template for ${role} doors ${doors}`);
  const id = pickOne(rng, tier).id;
  used.add(id);
  // Pool ids start with dw- (shared/deepwaysTemplates.ts checks); test pools may use any id
  return id as RuntimeRoomId;
}

/** One floor. Floors draw only from their own streams, so they can be generated in any order. */
export function generateDeepwaysFloor(seed: string, traits: DeepwaysTraits, floor: number, pool: readonly DeepwaysTemplate[]): DeepwaysFloor {
  const t = COMBAT_TUNING.deepways;
  const last = floor === traits.floors - 1;
  const { cells, parent, exit } = growLayout(createStream(seed, `floor|${floor}|layout`), deepwaysRoomCount(floor));
  const n = cells.length;

  const neighbours: number[][] = cells.map(() => []);
  for (let i = 1; i < n; i++) {
    neighbours[i]!.push(parent[i]!);
    neighbours[parent[i]!]!.push(i);
  }
  const onPath = new Set<number>();
  for (let i = exit; i >= 0; i = parent[i]!) onPath.add(i);

  // Roles: start and exit fixed; off-path dead ends get treasure then maybe rest; the rest fight
  const rng = createStream(seed, `floor|${floor}|roles`);
  const roles: DeepwaysRole[] = cells.map(() => 'combat');
  roles[0] = 'start';
  roles[exit] = last ? 'idol' : 'stairs';
  const offPathEnds = cells.map((_, i) => i).filter((i) => i !== 0 && !onPath.has(i) && neighbours[i]!.length === 1);
  const ends = pickDistinct(rng, offPathEnds, offPathEnds.length);
  let k = 0;
  for (; k < Math.min(ends.length, t.treasurePerFloor); k++) roles[ends[k]!] = 'treasure';
  if (k < ends.length && rng() < t.restChance) roles[ends[k]!] = 'rest';
  // Walk the path from the start: a fight streak at the cap turns the next room into a rest
  const path = [...onPath].reverse();
  let streak = 0;
  for (const i of path) {
    if (roles[i] !== 'combat') {
      streak = 0;
      continue;
    }
    if (streak >= t.maxFightStreak) {
      roles[i] = 'rest';
      streak = 0;
    } else streak++;
  }
  for (let i = 0; i < n; i++) if (roles[i] === 'combat' && rng() < t.ambushChance) roles[i] = 'ambush';

  const index = new Map(cells.map((c, i) => [`${c.x},${c.y}`, i]));
  const tplRng = createStream(seed, `floor|${floor}|tpl`);
  const used = new Set<string>();
  const lighting: LightingPreset = last ? 'act2' : 'act1';
  const rooms = cells.map((cell, i): DeepwaysRoomNode => {
    const id = roomId(floor, i);
    let doors = 0;
    for (const d of DIRS) if (index.has(`${cell.x + d.dx},${cell.y + d.dy}`)) doors |= d.bit;
    const role = roles[i]!;
    const encounters = ENCOUNTERS_BY_ROLE[role];
    const next = neighbours[i]!.map((j) => roomId(floor, j));
    if (role === 'stairs') next.push(roomId(floor + 1, 0));
    return {
      id,
      row: floor,
      col: i,
      kind: DEEPWAYS_ROLE_KIND[role],
      templateId: pickTemplate(tplRng, pool, role, doors, traits.family, used),
      lightingPreset: role === 'idol' ? 'boss' : lighting,
      encounterId: encounters ? pickOne(createStream(seed, `room|${id}|enc`), encounters) : null,
      mutatorId: null,
      roomEventId: null,
      next,
      role,
      floor,
      x: cell.x,
      y: cell.y,
      doors,
    };
  });
  return { index: floor, rooms, startId: roomId(floor, 0), exitId: roomId(floor, exit) };
}

/** The whole dungeon for a triple; null when the triple is invalid. */
export function generateDeepway(triple: KeywordTriple, pool: readonly DeepwaysTemplate[]): DeepwaysDungeon | null {
  const traits = resolveTraits(triple);
  if (!traits) return null;
  const seed = deepwaysSeed(triple);
  const floors = Array.from({ length: traits.floors }, (_, f) => generateDeepwaysFloor(seed, traits, f, pool));
  return {
    spec: { seed, generatorVersion: DEEPWAYS_GEN_VERSION, dungeonId: FAMILIES[traits.family].dungeonId, difficulty: 'normal' },
    triple,
    traits,
    floors,
    nodes: floors.flatMap((f) => f.rooms),
    entryId: floors[0]!.startId,
    bossId: floors[floors.length - 1]!.exitId,
  };
}
