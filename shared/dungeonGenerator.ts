/** Seeded 6-room run generator (#120). Pure: the same spec always yields the same dungeon. */
import type { DifficultyId, DungeonId } from './combat.js';
import { COMBAT_TUNING } from './combatTuning.js';
import {
  DUNGEON_ZONES,
  LIGHTING_BY_ROOM,
  RUN_BUFF_IDS,
  RUN_CADENCE,
  type LightingPreset,
  type RoomEventId,
  type RoomKind,
  type RunBuffId,
  type TwistMutatorId,
} from './dungeons.js';
import type { DungeonArenaId } from './world.js';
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
  index: number;
  kind: RoomKind;
  templateId: DungeonArenaId;
  lightingPreset: LightingPreset;
  encounterId: string | null;
  mutatorId: TwistMutatorId | null;
  roomEventId: RoomEventId | null;
  merchantOfferIds?: RunBuffId[];
}

export interface GeneratedDungeon {
  spec: DungeonSeedSpec;
  rooms: GeneratedRoomNode[];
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

export function generateDungeon(spec: DungeonSeedSpec): GeneratedDungeon {
  const zone = DUNGEON_ZONES[spec.dungeonId];
  const key = `${spec.seed}|v${spec.generatorVersion}|${spec.dungeonId}|${spec.difficulty}`;
  const layoutRng = createStream(key, 'layout');
  const encounterRng = createStream(key, 'encounter');
  const merchantRng = createStream(key, 'merchant');
  const eventRng = createStream(key, 'event');

  const rooms = RUN_CADENCE.map((kind, index): GeneratedRoomNode => {
    const room: GeneratedRoomNode = {
      index,
      kind,
      templateId: pickOne(layoutRng, zone.templates[kind]),
      lightingPreset: LIGHTING_BY_ROOM[index]!,
      encounterId: kind === 'rest' ? null : pickOne(encounterRng, zone.encounters[kind]),
      mutatorId: kind === 'twist' ? pickOne(encounterRng, zone.twistMutators) : null,
      roomEventId: zone.roomEvents[kind]?.length ? pickOne(eventRng, zone.roomEvents[kind]!) : null,
    };
    if (kind === 'rest') {
      room.merchantOfferIds = pickDistinct(merchantRng, RUN_BUFF_IDS, COMBAT_TUNING.dungeonRun.merchantOfferCount);
    }
    return room;
  });

  return { spec: { ...spec }, rooms };
}
