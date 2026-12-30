/** Seeded route-map generator (#120, #163). Pure: the same spec always yields the same dungeon. */
import type { DifficultyId, DungeonId } from './combat.js';
import { COMBAT_TUNING } from './combatTuning.js';
import {
  ACT_NODE_KINDS,
  DUNGEON_ZONES,
  MAP_ACT_COLUMNS,
  MAP_ROWS,
  RUN_BUFF_IDS,
  isMerchantKind,
  lightingFor,
  type ActNodeKind,
  type LightingPreset,
  type RoomEventId,
  type RoomKind,
  type RunBuffId,
  type TwistMutatorId,
} from './dungeons.js';
import { getArenaDefinition, type ArenaTemplateId, type DungeonArenaId } from './world.js';
import { createStream, pickDistinct, pickOne } from './prng.js';

/** Bump when room pools, weights or draw order change. Older seeds then regenerate differently. */
export const GENERATOR_VERSION = 2;

const SEED_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O/1/I/L
const SEED_BODY_LENGTH = 6;

export interface DungeonSeedSpec {
  seed: string;
  generatorVersion: number;
  dungeonId: DungeonId;
  difficulty: DifficultyId;
}

export interface GeneratedRoomNode {
  /** `<row>.<col>`; also names the node's own draw streams */
  id: string;
  row: number;
  col: number;
  kind: RoomKind;
  templateId: ArenaTemplateId;
  lightingPreset: LightingPreset;
  encounterId: string | null;
  mutatorId: TwistMutatorId | null;
  roomEventId: RoomEventId | null;
  /** Merchant offers (rest, shop) or the shrine's buff (event, first entry) */
  merchantOfferIds?: RunBuffId[];
  /** Node ids of the next row this node links to */
  next: string[];
}

export interface GeneratedDungeon {
  spec: DungeonSeedSpec;
  nodes: GeneratedRoomNode[];
  entryId: string;
  bossId: string;
}

/** A fresh human-readable seed, e.g. CRYPT-7K4M9P. `rng` is injectable for tests. */
export function createDungeonSeed(dungeonId: DungeonId, rng: () => number = Math.random): string {
  let body = '';
  for (let i = 0; i < SEED_BODY_LENGTH; i++) body += SEED_ALPHABET[Math.floor(rng() * SEED_ALPHABET.length)];
  return `${DUNGEON_ZONES[dungeonId].seedPrefix}-${body}`;
}

export function isValidDungeonSeed(seed: string): boolean {
  return new RegExp(`^[A-Z]{2,8}-[${SEED_ALPHABET}]{${SEED_BODY_LENGTH}}$`).test(seed);
}

const nodeId = (row: number, col: number): string => `${row}.${col}`;

function weightedKind(rng: () => number, exclude: ReadonlySet<ActNodeKind>): ActNodeKind {
  const weights = COMBAT_TUNING.dungeonRun.map.weights;
  let total = 0;
  for (const k of ACT_NODE_KINDS) if (!exclude.has(k)) total += Math.max(0, weights[k]);
  let roll = rng() * total;
  for (const k of ACT_NODE_KINDS) {
    if (exclude.has(k)) continue;
    roll -= Math.max(0, weights[k]);
    if (roll < 0) return k;
  }
  return 'combat';
}

/**
 * Act-row kinds from the `graph` stream. Rules: the nodes of a row differ, every row has a combat node,
 * at most one elite in Act 1, and no treasure in two consecutive rows (every node links to both next nodes).
 */
function rollActKinds(rng: () => number): Map<number, ActNodeKind[]> {
  const out = new Map<number, ActNodeKind[]>();
  let act1Elites = 0;
  let prevHadTreasure = false;
  MAP_ROWS.forEach((row, r) => {
    if (!('act' in row)) {
      prevHadTreasure = false;
      return;
    }
    const kinds: ActNodeKind[] = [];
    for (let c = 0; c < MAP_ACT_COLUMNS; c++) {
      const exclude = new Set<ActNodeKind>(kinds);
      if (prevHadTreasure || kinds.includes('treasure')) exclude.add('treasure');
      if (row.act === 1 && act1Elites >= 1) exclude.add('elite');
      kinds.push(weightedKind(rng, exclude));
    }
    if (!kinds.includes('combat')) kinds[Math.floor(rng() * kinds.length)] = 'combat';
    if (row.act === 1) act1Elites += kinds.filter((k) => k === 'elite').length;
    prevHadTreasure = kinds.includes('treasure');
    out.set(r, kinds);
  });
  return out;
}

export function generateDungeon(spec: DungeonSeedSpec): GeneratedDungeon {
  const zone = DUNGEON_ZONES[spec.dungeonId];
  const key = `${spec.seed}|v${spec.generatorVersion}|${spec.dungeonId}|${spec.difficulty}`;
  const actKinds = rollActKinds(createStream(key, 'graph'));
  const nodes: GeneratedRoomNode[] = [];
  const rowIds: string[][] = [];

  MAP_ROWS.forEach((rowDef, row) => {
    const kinds: RoomKind[] = 'act' in rowDef ? actKinds.get(row)! : [rowDef.kind];
    rowIds.push(kinds.map((_, col) => nodeId(row, col)));
    kinds.forEach((kind, col) => {
      // Each node draws from its own stream, so the path taken never shifts another node's content
      const rng = createStream(key, `node|${nodeId(row, col)}`);
      const encounters = zone.encounters[kind];
      const templateId = pickOne(rng, zone.templates[kind]);
      // Trigger-pack rooms (#168) drive their own spawns: no room event on top
      const events = getArenaDefinition(templateId).arena?.packs ? undefined : zone.roomEvents[kind];
      const node: GeneratedRoomNode = {
        id: nodeId(row, col),
        row,
        col,
        kind,
        templateId,
        lightingPreset: lightingFor(rowDef, kind),
        encounterId: encounters?.length ? pickOne(rng, encounters) : null,
        mutatorId: kind === 'twist' ? pickOne(rng, zone.twistMutators) : null,
        roomEventId: events?.length ? pickOne(rng, events) : null,
        next: [],
      };
      if (isMerchantKind(kind)) node.merchantOfferIds = pickDistinct(rng, RUN_BUFF_IDS, COMBAT_TUNING.dungeonRun.merchantOfferCount);
      else if (kind === 'event') node.merchantOfferIds = [pickOne(rng, RUN_BUFF_IDS)];
      nodes.push(node);
    });
  });
  for (const node of nodes) node.next = rowIds[node.row + 1] ?? [];

  return { spec: { ...spec }, nodes, entryId: rowIds[0]![0]!, bossId: rowIds[rowIds.length - 1]![0]! };
}

/** The node with this id; throws on an unknown id (a generator bug). */
export function getNode(g: GeneratedDungeon, id: string): GeneratedRoomNode {
  const node = g.nodes.find((n) => n.id === id);
  if (!node) throw new Error(`unknown node ${id}`);
  return node;
}

/** The dungeon whose zone uses this arena, and the node kinds it serves (first is the main one). */
export function arenaUse(templateId: DungeonArenaId): { dungeonId: DungeonId; kinds: RoomKind[] } | null {
  for (const [dungeonId, zone] of Object.entries(DUNGEON_ZONES) as Array<[DungeonId, (typeof DUNGEON_ZONES)[DungeonId]]>) {
    const kinds = (Object.keys(zone.templates) as RoomKind[]).filter((k) => zone.templates[k].includes(templateId));
    if (kinds.length) return { dungeonId, kinds };
  }
  return null;
}

/**
 * Play room (#252): the run is one node on this arena. Clearing it ends the run. Takes the generated node of a kind
 * that uses the arena; when the seed rolled none (elite rows are optional), a combat node takes that kind.
 */
export function pinToTemplate(g: GeneratedDungeon, templateId: DungeonArenaId): GeneratedDungeon {
  const use = arenaUse(templateId);
  if (!use) throw new Error(`arena ${templateId} is in no dungeon`);
  const found = g.nodes.find((n) => use.kinds.includes(n.kind));
  const base = found ?? g.nodes.find((n) => n.kind === 'combat')!;
  const kind = found?.kind ?? use.kinds[0]!;
  const encounters = DUNGEON_ZONES[g.spec.dungeonId].encounters[kind];
  const node: GeneratedRoomNode = {
    ...base,
    kind,
    templateId,
    encounterId: found ? base.encounterId : (encounters?.[0] ?? null),
    roomEventId: getArenaDefinition(templateId).arena?.packs ? null : base.roomEventId,
    next: [],
  };
  return { ...g, nodes: [node], entryId: node.id, bossId: node.id };
}
