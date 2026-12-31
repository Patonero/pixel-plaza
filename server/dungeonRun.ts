/**
 * 6-room dungeon run state machine (#124, TDD 3.2).
 * The run decides progression; the CombatEngine (host) spawns, swaps arenas and broadcasts.
 */
import { decorCollider } from '../shared/decor.js';
import { rollAffixes, type AffixId } from '../shared/affixes.js';
import {
  DIFFICULTY_MODIFIERS,
  DUNGEON_DEFS,
  ENEMY_DEFS,
  type DifficultyId,
  type DungeonId,
  type DungeonLifecycle,
  type RunOutcome,
  type DungeonRoomState,
  type DungeonRunState,
  type DungeonRunSummary,
  type EnemyArchetype,
  type EnemyDef,
  type RoomEventMarker,
  type RunDoor,
  type RunMapNode,
  type StanceId,
  type WispCircleView,
  COMBAT_ABILITIES,
  minWindupMs,
  type DeepwaysChestView,
  type DeepwaysLoot,
} from '../shared/combat.js';
import { COMBAT_TUNING, type RunBuffStacks } from '../shared/combatTuning.js';
import { generateDungeon, getNode, pinToTemplate, type DungeonSeedSpec, type GeneratedDungeon, type GeneratedRoomNode } from '../shared/dungeonGenerator.js';
import { deepwaysDungeon } from '../shared/deepwaysTemplates.js';
import type { DeepwaysDungeon, DeepwaysRoomNode } from '../shared/deepwaysGenerator.js';
import { FAMILIES, elementAffixWeights, type KeywordTriple } from '../shared/keywords.js';
import { DUNGEON_ZONES, ENCOUNTERS, MAP_ROWS, PRIORITY_TARGET_ENEMY_ID, RUN_BUFFS, RUN_BUFF_IDS, actOfRow, isMerchantKind, type AwardCardId, type RoomKind, type RunBuffId } from '../shared/dungeons.js';

const NO_DOORS: readonly RunDoor[] = [];
/** Grid step per door side, DOOR_SIDES order (n, e, s, w) */
const SIDE_DX = [0, 1, 0, -1];
const SIDE_DY = [-1, 0, 1, 0];
const NO_OFFERS: RunBuffId[] = [];
const NO_IDS: string[] = [];
const NO_CIRCLES: WispCircle[] = [];
/** Ranks that earn the end-of-run keyword (#386) */
const RANK_KEYWORD_RANKS: readonly string[] = ['S', 'A', 'B'];
const MARKER_MAX_Y = 610;
import { oppositeDoor } from '../shared/deepwaysDoors.js';
import { createStream, pickDistinct, pickOne, pickWeighted } from '../shared/prng.js';
import { getArenaDefinition, resolveCollisions, type ArenaRect, type ArenaTemplateId, type DungeonArenaId, type WorldPoint } from '../shared/world.js';
import type { CombatCarry } from './combatEngine.js';
import { publicId } from './publicIds.js';
import { allocateAwards, pathParMs, rankForScore, scoreRun } from './dungeonScoring.js';
import { planCircleMobs, rollCircles, type WispCircle } from './deepwaysCircles.js';
import { addLoot, type DeepwaysLootGain, type LootSource } from './deepwaysLoot.js';
import { randomUUID } from 'node:crypto';

export interface PlannedSpawn {
  enemyId: string;
  x: number;
  y: number;
  /** Pack index (#351): a pack alerts as one */
  pack?: number;
}

export interface PlayerRunStats {
  damageDealt: number;
  kills: number;
  deaths: number;
  revives: number;
  poiseBreaks: number;
  damageTaken: number;
  /** Lowest HP share reached this run, 0..1 (#225) */
  lowestHpPct: number;
}

/** What a walked node held (#225): encounter, room event, twist mutator, elite affixes rolled */
export interface RunNodeContents {
  encounterId: string | null;
  eventId: string | null;
  mutatorId: string | null;
  affixes: string[];
}

export interface PlayerRunSnapshot {
  accountId: string;
  displayName: string;
  /** Path step when the player first joined. */
  joinedAtStep: number;
  /** Filled by #130 scoring. */
  stats: PlayerRunStats;
  /** Combat state at the last leave or disconnect; restored on rejoin (#123). */
  carry: CombatCarry | null;
  /** Run buff stacks bought at the merchant (#128); gone with the run. */
  buffs: RunBuffStacks;
  /** Both build weapons at the last leave, for the run record of a player who left (#204). */
  weapons: [StanceId, StanceId] | null;
  /** Path step, node kind and killing-hit source (enemy def id or 'hazard') per death (#204). */
  deathLog: RunDeath[];
  /** Deepways chest loot this run (#385) */
  loot: DeepwaysLoot;
}

/** A Deepways chest (#385); the view goes on the wire as is */
interface RunChest {
  view: DeepwaysChestView;
  source: Exclude<LootSource, 'rank'>;
  /** Loot stream key: the run's random salt, room and chest index */
  key: string;
  /** False while a player stood in reach at spawn: a chest opens when someone walks up to it */
  ready: boolean;
  /** Trapped: when the loot pays, after the burst */
  payAt: number;
}

export interface RunDeath {
  room: number;
  kind: RoomKind;
  source: string;
}

/** Active-time ms at node enter, clear and exit, parallel to pathNodeIds (#204); null until it happens. */
export interface RunNodeTimes {
  enterMs: number;
  clearMs: number | null;
  exitMs: number | null;
}

const TIME_KEY = /(At|Until)$/;

function shiftNested(v: unknown, dt: number): unknown {
  if (typeof v === 'number') return v > 0 && Number.isFinite(v) ? v + dt : v;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = shiftNested(v[i], dt);
  } else if (v && typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    for (const k of Object.keys(rec)) rec[k] = shiftNested(rec[k], dt);
  }
  return v;
}

/** Moves every absolute timestamp field (name ends in At or Until) forward by dt, so a pause freezes time. */
export function shiftTimestamps(obj: object, dt: number): void {
  const rec = obj as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (TIME_KEY.test(key)) rec[key] = shiftNested(rec[key], dt);
  }
}

export interface DungeonRunHost {
  /** Returns the spawned enemy's id, or null if the enemy id is unknown. */
  spawnEnemy(spawn: PlannedSpawn, speedMult: number, now: number): string | null;
  aliveEnemyCount(): number;
  isEnemyAlive(id: string): boolean;
  /** Removes every enemy without rewards (an event ended the room). */
  despawnEnemies(): void;
  spawnEnvTelegraph(abilityId: string, x: number, y: number, aimAngleRad: number, now: number): void;
  /** Elite affixes (#222) on a spawned enemy */
  applyAffixes(enemyId: string, affixes: readonly AffixId[], now: number): void;
  /** `enterSide` (Deepways door move): the party lands inside that door slot, no free stand-up; absent = player spawns */
  /** `firstVisit`: a Deepways room not entered before this run; it stands downed players up like a new floor */
  swapArena(arenaId: ArenaTemplateId, now: number, enterSide?: number, firstVisit?: boolean): void;
  /** Heart pickups scattered around a point (treasure chest, Cracked Wall). */
  spawnHearts(at: WorldPoint, count: number, now: number): void;
  /** Shrine trade (#163): every living player loses this share of max HP, never below 1; floats the cost and the buff gained (#201). */
  /** Shrine price for one living player; false when they are absent or down. */
  chargeHpPct(accountId: string, pct: number, buffLabel: string, now: number): boolean;
  /** Living (not fainted) players in the instance, by account. */
  livingPlayers(): ReadonlyArray<{ accountId: string; x: number; y: number }>;
  presentAccountIds(): ReadonlySet<string>;
  broadcastState(): void;
  onRunCleared(): void;
  onRunWiped(): void;
  /** Every ending, once: the host writes the run record and pays out (#130). */
  onRunEnded(outcome: RunEndOutcome): void;
  /** Deepways (#385): rolls and pays one loot source to every present account; empty when nothing pays */
  payLoot(source: LootSource, key: string): ReadonlyMap<string, DeepwaysLootGain>;
}

export type RunEndOutcome = RunOutcome | 'ABANDONED';

/** Wipe payout (TDD 4.3): floor(clear base x rooms cleared x ratio); same base as a full clear. */
export function wipePayoutSunbeams(dungeonId: DungeonId, difficulty: DifficultyId, roomsCleared: number): number {
  const base = Math.round(DUNGEON_DEFS[dungeonId].clearSunbeams * DIFFICULTY_MODIFIERS[difficulty].rewardSunbeamsMult);
  return Math.floor(base * roomsCleared * COMBAT_TUNING.dungeonRun.wipePayoutRatioPerRoom);
}

function inRect(p: WorldPoint, r: ArenaRect, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;
}

/** Enemy pools of a run: a Deepway draws from its family (#387), a route run from its zone. */
export function runRoster(generated: GeneratedDungeon): Record<EnemyArchetype, readonly string[]> {
  return 'traits' in generated ? FAMILIES[(generated as DeepwaysDungeon).traits.family].roster : DUNGEON_ZONES[generated.spec.dungeonId].roster;
}

/** Every wave of one room, drawn from its own encounter stream so rooms never shift each other. */
export function planRoomWaves(generated: GeneratedDungeon, room: GeneratedRoomNode): PlannedSpawn[][] {
  if (!room.encounterId) return [];
  const encounter = ENCOUNTERS[room.encounterId];
  if (!encounter) return [];
  const { spec } = generated;
  const roster = runRoster(generated);
  const arena = getArenaDefinition(room.templateId).arena;
  const rng = createStream(`${spec.seed}|v${spec.generatorVersion}|${spec.dungeonId}|${spec.difficulty}`, `waves|${room.id}`);
  // Packs (#168): one wave per pack, its own roster (#351) or the encounter's waves in turn, placed in its zone
  const packs = arena?.packs;
  const waveSlots = packs ? packs.map((p, i) => p.roster ?? encounter.waves[i % encounter.waves.length] ?? []) : encounter.waves;
  const waves = waveSlots.map((slots, w) => {
    const wave: PlannedSpawn[] = [];
    for (const slot of slots) {
      const pool = roster[slot.archetype];
      for (let i = 0; i < slot.count && pool.length > 0; i++) {
        let enemyId = pickOne(rng, pool);
        const zoneArea = packs ? null : arena ? pickWeighted(rng, arena.enemyZones, (z) => z.weight ?? 1) : null;
        const area = packs ? packs[w]!.zone : zoneArea;
        // A zone's table replaces the roster pick for its archetype; no table, no extra draw
        const table = zoneArea?.table ? Object.entries(zoneArea.table).filter(([id]) => ENEMY_DEFS[id]?.archetype === slot.archetype) : [];
        if (table.length) enemyId = pickWeighted(rng, table, ([, wt]) => wt)[0];
        wave.push(
          area
            ? { enemyId, x: Math.round(area.x + rng() * area.width), y: Math.round(area.y + rng() * area.height), ...(packs ? { pack: w } : {}) }
            : { enemyId, x: DUNGEON_DEFS[spec.dungeonId].bossSpawn.x, y: DUNGEON_DEFS[spec.dungeonId].bossSpawn.y }
        );
      }
    }
    return wave;
  });
  if (encounter.boss) {
    const { enemyId, x, y } = DUNGEON_DEFS[spec.dungeonId].bossSpawn;
    waves.push([{ enemyId, x, y }]);
  }
  return waves;
}

/**
 * Every elite's affixes (#241), rolled once from one stream over all elite nodes in map order,
 * so the path walked never changes them. Per elite room: wave index, then spawn index; null for non-elites.
 */
export function planRunAffixes(generated: GeneratedDungeon): Map<string, (AffixId[] | null)[][]> {
  const { spec } = generated;
  const a = COMBAT_TUNING.dungeonRun.affixes;
  const count = spec.difficulty === 'starlit-hard' ? a.countHard : a.countNormal;
  const rng = createStream(`${spec.seed}|v${spec.generatorVersion}|${spec.dungeonId}|${spec.difficulty}`, 'affixes');
  const used = new Set<AffixId>();
  const plan = new Map<string, (AffixId[] | null)[][]>();
  const weights = 'traits' in generated ? elementAffixWeights((generated as DeepwaysDungeon).traits.element, a.weights) : a.weights;
  for (const node of generated.nodes) {
    if (node.kind !== 'elite') continue;
    plan.set(
      node.id,
      planRoomWaves(generated, node).map((wave) =>
        wave.map((s) => {
          const def = ENEMY_DEFS[s.enemyId];
          return def?.affixes && def.kind === 'miniboss' ? rollAffixes(rng, def.affixes, count, used, weights) : null;
        })
      )
    );
  }
  return plan;
}

export class DungeonRun {
  readonly generated: GeneratedDungeon;
  /** Deepways crawl (#382): the keyword dungeon; null in route mode */
  readonly deepway: DeepwaysDungeon | null;
  /** Rooms already cleared: a revisit opens at once and keeps them empty (#382) */
  private readonly clearedIds = new Set<string>();
  /** Wisp Circles per room (#384), rolled on first entry and kept for revisits */
  private readonly circlesByNode = new Map<string, WispCircle[]>();
  private circles: WispCircle[] = NO_CIRCLES;
  private circleViews: WispCircleView[] = [];
  /** Ambush (#384): a circle sealed the doors of a cleared room until its mobs are dead */
  private sealed = false;
  /** Chests per room (#385), kept for revisits */
  private readonly chestsByNode = new Map<string, RunChest[]>();
  private chests: RunChest[] = [];
  private chestViews: DeepwaysChestView[] = [];
  /** Server-only loot salt (#385): the keyword seed alone never predicts a chest */
  private readonly lootSalt = randomUUID();
  /** Lantern Idol beat (#386): the run wins when it ends; null until the Idol chest opens */
  private beatEndsAt: number | null = null;
  lifecycle: DungeonLifecycle = 'INTRO';
  /** Set on the first tick, so the intro clock starts with the room loop. */
  introEndsAt: number | null = null;
  /** Path step (= map row) of the current node. */
  currentRoomIndex = 0;
  /** Node ids walked so far, entry first (#163). */
  readonly pathNodeIds: string[] = [];
  roomState: DungeonRoomState = 'LOCKED_COMBAT';
  activeElapsedMs = 0;
  readonly roomClearTimesMs: number[] = [];
  readonly nodeTimesMs: RunNodeTimes[] = [];
  /** Parallel to nodeTimesMs (#225) */
  readonly nodeContents: RunNodeContents[] = [];
  partySizePeak = 0;
  readonly players = new Map<string, PlayerRunSnapshot>();
  clearedAt: number | null = null;
  /** When the last player left; set only in PAUSED_GRACE. */
  emptySinceMs: number | null = null;
  /** Shared revive pool, fixed from the party size when ACTIVE starts (#129). */
  livesRemaining = 0;
  outcome: RunOutcome | null = null;
  summary: DungeonRunSummary | null = null;
  /** Score from cleared node kinds and secrets found (#165). */
  objectivePoints = 0;
  /** Affixes rolled this run: each adds par time (#222) */
  affixCount = 0;
  private readonly affixPlan: Map<string, (AffixId[] | null)[][]>;
  /** Party Ember Shard pool (#128); never persisted. */
  emberShards = 0;
  /** Any admin god-mode command used (#132): the run is recorded unranked and pays nothing. */
  godModeUsed = false;
  /** Award per account, set at the end (the wire summary carries names only). */
  awards = new Map<string, AwardCardId>();
  private ended = false;
  private livesSet = false;

  private resumeLifecycle: DungeonLifecycle = 'ACTIVE';
  private wallHitsLeft = 0;
  private waves: PlannedSpawn[][] = [];
  private waveIndex = -1;
  /** Trigger packs already woken in this room (#168); empty in rooms without packs. */
  private packSpawned: boolean[] = [];
  private nextWaveAt: number | null = null;
  private roomStartElapsedMs = 0;
  // Door vote (#164); reset on every room entry
  private doorCounts: number[] = [];
  private doorHoldGate = -1;
  private doorHoldSince: number | null = null;
  private doorVoteEndsAt: number | null = null;
  private readonly skipVotes = new Set<string>();
  private lastTickAt: number | null = null;
  // Room event runtime (#158); reset on every room entry
  /** Survive: when the room opens. */
  eventEndsAt: number | null = null;
  private nextPulseAt: number | null = null;
  private thiefId: string | null = null;
  private nextSummonAt: number | null = null;
  private eventRng: () => number = Math.random;
  /** Shrine (#201): this node's offers, and the players who already took one */
  private shrineOffers: RunBuffId[] = [];
  private readonly shrineTaken = new Set<string>();
  /** Plates (paused countdown) and Braziers (lit count) (#159). */
  private eventRemainingMs: number | null = null;
  private eventProgress: { done: number; need: number } | null = null;
  private markers: RoomEventMarker[] = [];
  private eventCycleAt: number | null = null;
  /** Braziers a player stood in last tick, so lighting fires on entry only. */
  private occupiedMask = 0;

  constructor(
    spec: DungeonSeedSpec,
    private readonly host: DungeonRunHost,
    /** Play room (#252): a one-node run on this arena */
    playTemplate?: DungeonArenaId,
    /** Deepways mode (#382): the keyword triple replaces the route generator and `spec` */
    keywords?: KeywordTriple
  ) {
    this.deepway = keywords ? deepwaysDungeon(keywords) : null;
    if (keywords && !this.deepway) throw new Error('deepways: invalid keyword triple');
    this.generated = this.deepway ?? (playTemplate ? pinToTemplate(generateDungeon(spec), playTemplate) : generateDungeon(spec));
    this.affixPlan = planRunAffixes(this.generated);
    this.node = getNode(this.generated, this.generated.entryId);
    this.pathNodeIds.push(this.node.id);
    this.mapView = this.deepway ? this.floorMapView(0) : this.generated.nodes.map(({ id, row, col, kind, next }) => ({ id, row, col, kind, next }));
  }

  /** Map rows: route rows, or Deepways floors */
  get rowCount(): number {
    return this.deepway ? this.deepway.floors.length : MAP_ROWS.length;
  }

  private mapView: readonly RunMapNode[];

  /**
   * Deepways floor map (#390): visited rooms of the current floor, plus the rooms behind their doors.
   * row/col = grid x/y. A room not yet visited shows as `combat` with no doors, so the map hides its role.
   */
  private floorMapView(floor: number): RunMapNode[] {
    const rooms = this.deepway!.floors[floor]!.rooms;
    const visited = new Set(this.pathNodeIds);
    const known = new Map<string, RunMapNode>();
    for (const r of rooms) {
      if (!visited.has(r.id)) continue;
      const next: string[] = [];
      for (let side = 0; side < SIDE_DX.length; side++) {
        const n = r.doors & (1 << side) ? rooms.find((o) => o.x === r.x + SIDE_DX[side]! && o.y === r.y + SIDE_DY[side]!) : undefined;
        if (!n) continue;
        next.push(n.id);
        if (!visited.has(n.id) && !known.has(n.id)) known.set(n.id, { id: n.id, row: n.x, col: n.y, kind: 'combat', next: [] });
      }
      known.set(r.id, { id: r.id, row: r.x, col: r.y, kind: r.kind, next });
    }
    return [...known.values()];
  }

  /** Node kinds along the path walked, parallel to pathNodeIds and roomClearTimesMs. */
  /** Par time: each room counts once, so walking back and forth buys no time */
  parMs(): number {
    const kinds = [...new Set(this.pathNodeIds)].map((id) => getNode(this.generated, id).kind);
    return pathParMs(kinds) + this.affixCount * COMBAT_TUNING.dungeonRun.affixes.parMs;
  }

  pathKinds(): RoomKind[] {
    return this.pathNodeIds.map((id) => getNode(this.generated, id).kind);
  }

  private doorView(): RunDoor[] {
    const gates = getArenaDefinition(this.room.templateId).arena?.exitGates.length ?? 0;
    return this.room.next.slice(0, gates).map((id, i) => ({ kind: getNode(this.generated, id).kind, count: this.doorCounts[i] ?? 0 }));
  }

  private node: GeneratedRoomNode;

  get room(): GeneratedRoomNode {
    return this.node;
  }

  addPlayer(accountId: string, displayName: string): void {
    if (!this.players.has(accountId)) {
      this.players.set(accountId, {
        accountId,
        displayName,
        joinedAtStep: this.currentRoomIndex,
        stats: { damageDealt: 0, kills: 0, deaths: 0, revives: 0, poiseBreaks: 0, damageTaken: 0, lowestHpPct: 1 },
        carry: null,
        buffs: {},
        weapons: null,
        deathLog: [],
        loot: { sunbeams: 0, items: [], keywords: [], pocketFull: 0 },
      });
    }
    this.partySizePeak = Math.max(this.partySizePeak, this.host.presentAccountIds().size);
  }

  /** Empty instance: freeze the run until someone returns. False once the run is over. */
  pause(now: number): boolean {
    if (this.lifecycle === 'PAUSED_GRACE') return true;
    if (this.lifecycle !== 'INTRO' && this.lifecycle !== 'ACTIVE') return false;
    this.resumeLifecycle = this.lifecycle;
    this.lifecycle = 'PAUSED_GRACE';
    this.emptySinceMs = now;
    return true;
  }

  /** Ends a grace pause; returns the paused duration so the host can shift its own timers. */
  resume(now: number): number {
    if (this.lifecycle !== 'PAUSED_GRACE' || this.emptySinceMs === null) return 0;
    const dt = Math.max(0, now - this.emptySinceMs);
    this.lifecycle = this.resumeLifecycle;
    this.emptySinceMs = null;
    if (this.introEndsAt !== null) this.introEndsAt += dt;
    if (this.nextWaveAt !== null) this.nextWaveAt += dt;
    if (this.doorHoldSince !== null) this.doorHoldSince += dt;
    if (this.doorVoteEndsAt !== null) this.doorVoteEndsAt += dt;
    if (this.lastTickAt !== null) this.lastTickAt += dt;
    if (this.eventEndsAt !== null) this.eventEndsAt += dt;
    if (this.nextPulseAt !== null) this.nextPulseAt += dt;
    if (this.nextSummonAt !== null) this.nextSummonAt += dt;
    if (this.eventCycleAt !== null) this.eventCycleAt += dt;
    for (const snap of this.players.values()) if (snap.carry) shiftTimestamps(snap.carry, dt);
    for (const c of this.circles) if (c.view.state === 'glow') c.releaseAt += dt;
    for (const c of this.chests) {
      if (c.view.state === 'arming') c.payAt += dt;
      if (c.view.beatAt !== undefined) c.view.beatAt += dt;
    }
    if (this.beatEndsAt !== null) this.beatEndsAt += dt;
    return dt;
  }

  get roomsCleared(): number {
    return this.roomClearTimesMs.length;
  }

  spendLife(): boolean {
    if (this.livesRemaining <= 0) return false;
    this.livesRemaining--;
    this.host.broadcastState();
    return true;
  }

  /** Everyone is down: the run ends in DEFEAT. False if it already ended. */
  wipe(): boolean {
    if (this.lifecycle === 'SUMMARY') return false;
    this.lifecycle = 'SUMMARY';
    this.outcome = 'DEFEAT';
    this.finish('DEFEAT');
    this.host.broadcastState();
    this.host.onRunWiped();
    return true;
  }

  /**
   * A primary attack from (x, y): within reach of an intact Cracked Wall it takes one hit.
   * The breaking hit drops the loot once (#162).
   */
  hitWall(x: number, y: number, now: number): void {
    if (this.lifecycle !== 'ACTIVE' || this.wallHitsLeft <= 0) return;
    const cw = getArenaDefinition(this.room.templateId).arena?.crackedWall;
    if (!cw) return;
    const t = COMBAT_TUNING.dungeonRun.crackedWall;
    const { wall } = cw;
    const dx = x - Math.max(wall.x, Math.min(x, wall.x + wall.width));
    const dy = y - Math.max(wall.y, Math.min(y, wall.y + wall.height));
    if (dx * dx + dy * dy > t.reachPx * t.reachPx) return;
    this.wallHitsLeft--;
    if (this.wallHitsLeft === 0) {
      this.emberShards += t.lootShards;
      this.objectivePoints += COMBAT_TUNING.dungeonRun.scoring.secretPoints;
      this.host.spawnHearts(cw.loot, t.lootHearts, now);
    }
    this.host.broadcastState();
  }

  /** A kill drops shards into the party pool, scaled by how many players are present. */
  /** A kill in a Plates room takes time off the hold, held or not (#199). */
  noteKill(): void {
    if (this.room.roomEventId !== 'hold-plates' || this.roomState !== 'LOCKED_COMBAT') return;
    const cut = COMBAT_TUNING.dungeonRun.roomEvents.plateKillCutMs;
    if (this.eventEndsAt !== null) this.eventEndsAt -= cut;
    else if (this.eventRemainingMs !== null) this.eventRemainingMs = Math.max(0, this.eventRemainingMs - cut);
    else return;
    this.host.broadcastState();
  }

  addShardsForKill(kind: EnemyDef['kind']): void {
    if (this.lifecycle !== 'ACTIVE') return;
    const t = COMBAT_TUNING.dungeonRun.emberShards;
    const extra = Math.max(0, this.host.presentAccountIds().size - 1);
    this.emberShards += Math.round(t[kind] * (1 + t.perExtraPlayer * extra));
  }

  /** Merchant purchase from the shared pool: rest room, offered, under the stack cap, affordable. */
  buyBuff(accountId: string, buffId: RunBuffId): boolean {
    const snap = this.players.get(accountId);
    const offers = this.room.merchantOfferIds ?? NO_OFFERS;
    if (!snap || this.lifecycle !== 'ACTIVE' || !isMerchantKind(this.room.kind) || !offers.includes(buffId)) return false;
    const t = COMBAT_TUNING.dungeonRun.runBuffs[buffId];
    const stacks = snap.buffs[buffId] ?? 0;
    if (stacks >= t.maxStacks || this.emberShards < t.costShards) return false;
    this.emberShards -= t.costShards;
    snap.buffs[buffId] = stacks + 1;
    this.host.broadcastState();
    return true;
  }

  /** Shrine (#201): one offered buff stack for a share of max HP, once per player per shrine. */
  takeShrine(accountId: string, buffId: RunBuffId, now: number): boolean {
    const snap = this.players.get(accountId);
    if (!snap || this.lifecycle !== 'ACTIVE' || this.room.kind !== 'event' || this.shrineTaken.has(accountId) || !this.shrineOffers.includes(buffId)) return false;
    const stacks = snap.buffs[buffId] ?? 0;
    if (stacks >= COMBAT_TUNING.dungeonRun.runBuffs[buffId].maxStacks) return false;
    if (!this.host.chargeHpPct(accountId, COMBAT_TUNING.dungeonRun.map.shrineHpCostPct, RUN_BUFFS[buffId].label, now)) return false;
    snap.buffs[buffId] = stacks + 1;
    this.shrineTaken.add(accountId);
    this.host.broadcastState();
    return true;
  }

  /** The instance is going away mid-run (grace ran out, or everyone walked out). */
  abandon(): void {
    if (this.lifecycle !== 'SUMMARY') this.finish('ABANDONED');
  }

  /** Score, rank (victories only) and award cards, then one onRunEnded. */
  private finish(outcome: RunEndOutcome): void {
    if (this.ended) return;
    this.ended = true;
    this.closeNodeTime();
    const snaps = Array.from(this.players.values());
    const deaths = snaps.reduce((n, p) => n + p.stats.deaths, 0);
    const score = outcome === 'VICTORY' ? scoreRun(this.parMs(), this.activeElapsedMs, deaths, this.objectivePoints) : 0;
    const awards = allocateAwards(snaps.map((p) => ({ id: p.accountId, stats: p.stats })));
    const rank = outcome === 'VICTORY' ? rankForScore(score) : null;
    // Rank B or better (#386): one keyword each, before the summary so it lists it
    if (this.deepway && rank && RANK_KEYWORD_RANKS.includes(rank)) this.payout('rank', `${this.lootSalt}|rank`);
    this.summary = {
      rank,
      score,
      players: snaps.map((p) => ({
        name: p.displayName,
        award: awards.get(p.accountId) ?? null,
        damageDealt: Math.round(p.stats.damageDealt),
        kills: p.stats.kills,
        poiseBreaks: p.stats.poiseBreaks,
        revives: p.stats.revives,
        deaths: p.stats.deaths,
        ...(this.deepway ? { loot: p.loot } : {}),
      })),
    };
    this.awards = awards;
    this.host.onRunEnded(outcome);
  }

  private setLives(): void {
    if (this.livesSet) return;
    this.livesSet = true;
    const lives = COMBAT_TUNING.dungeonRun.sharedLives[this.generated.spec.difficulty];
    this.livesRemaining = lives.base + lives.perExtraPlayer * Math.max(0, this.host.presentAccountIds().size - 1);
  }

  /** Intro ends early once every present player has voted. */
  voteSkipIntro(accountId: string, now: number): boolean {
    if (this.lifecycle !== 'INTRO') return false;
    this.skipVotes.add(accountId);
    for (const id of this.host.presentAccountIds()) if (!this.skipVotes.has(id)) return true;
    this.beginActive(now);
    return true;
  }

  tick(now: number): void {
    if (this.lastTickAt === null && this.lifecycle === 'INTRO') this.introEndsAt = now + COMBAT_TUNING.dungeonRun.introSplashMs;
    const dt = Math.max(0, now - (this.lastTickAt ?? now));
    this.lastTickAt = now;
    if (this.lifecycle === 'INTRO') {
      if (this.introEndsAt !== null && now >= this.introEndsAt) this.beginActive(now);
      return;
    }
    if (this.lifecycle !== 'ACTIVE') return;
    if (this.room.kind !== 'rest') this.activeElapsedMs += dt;
    if (this.circles.length > 0) this.tickCircles(now);
    if (this.beatEndsAt !== null && now >= this.beatEndsAt) return this.win(now);
    if (this.chests.length > 0) this.tickChests(now);

    if (this.roomState === 'LOCKED_COMBAT') {
      if (this.sealed) return this.tickSeal();
      if (this.tickRoomEvent(now)) return;
      if (this.packSpawned.length > 0) {
        this.tickPacks(now);
        return;
      }
      if (this.nextWaveAt !== null) {
        if (now >= this.nextWaveAt) this.spawnNextWave(now);
      } else if (this.host.aliveEnemyCount() === 0) {
        if (this.waveIndex + 1 < this.waves.length) {
          this.nextWaveAt = now + this.waveDelayMs();
        } else {
          this.clearRoom(now);
        }
      }
    } else if (this.roomState === 'CLEARED') {
      if (this.deepway) this.tickCrawl(now);
      else this.tickDoors(now);
    }
  }

  /** Skips the intro and enters the first node of a map row (dev jump, god-mode warp). */
  jumpToRoom(index: number, now: number): void {
    const node = this.generated.nodes.find((n) => n.row === index);
    if (node) this.jumpToNode(node.id, now);
  }

  /** Skips the intro and enters a node directly (tests, dev tools). */
  jumpToNode(id: string, now: number): void {
    const node = this.generated.nodes.find((n) => n.id === id);
    if (!node) return;
    this.lifecycle = 'ACTIVE';
    this.introEndsAt = null;
    this.lastTickAt ??= now;
    this.setLives();
    this.enterNode(node, now);
  }

  /** Leaves a finished room through door `gate` (column `gate` of the next row). */
  private advance(gate: number, now: number): void {
    const nextId = this.room.next[gate];
    if (nextId) this.enterNode(getNode(this.generated, nextId), now);
  }

  toState(instanceId: string): DungeonRunState {
    const { spec } = this.generated;
    return {
      instanceId,
      dungeonId: spec.dungeonId,
      dungeonName: DUNGEON_DEFS[spec.dungeonId].name,
      difficulty: spec.difficulty,
      seed: spec.seed,
      lifecycle: this.lifecycle,
      introEndsAt: this.lifecycle === 'INTRO' ? this.introEndsAt : null,
      roomIndex: this.currentRoomIndex,
      roomCount: this.rowCount,
      nodeId: this.room.id,
      map: this.mapView,
      pathNodeIds: this.pathNodeIds,
      doors: this.roomState === 'CLEARED' && this.lifecycle === 'ACTIVE' ? (this.deepway ? this.stairsView() : this.doorView()) : NO_DOORS,
      doorNeed: this.host.livingPlayers().length,
      doorVoteEndsAt: this.doorVoteEndsAt,
      ...(this.deepway ? { doorMask: (this.node as DeepwaysRoomNode).doors, element: this.deepway.traits.element, circles: this.circleViews, chests: this.chestViews } : {}),
      lightingPreset: this.room.lightingPreset,
      roomKind: this.room.kind,
      roomState: this.roomState,
      activeElapsedMs: Math.round(this.activeElapsedMs),
      stageLabel: this.stageLabel(),
      clearedAt: this.clearedAt,
      arenaId: this.room.templateId,
      livesRemaining: this.livesRemaining,
      outcome: this.outcome,
      summary: this.lifecycle === 'SUMMARY' ? this.summary : null,
      emberShards: this.emberShards,
      merchantOffers: isMerchantKind(this.room.kind) ? (this.room.merchantOfferIds ?? NO_OFFERS) : this.room.kind === 'event' ? this.shrineOffers : NO_OFFERS,
      shrineTakenIds: this.room.kind === 'event' ? [...this.shrineTaken].map(publicId) : NO_IDS,
      roomEvent: this.room.roomEventId ?? null,
      mutator: this.room.mutatorId,
      wallHitsLeft: this.wallHitsLeft,
      eventEndsAt: this.eventEndsAt,
      eventRemainingMs: this.eventRemainingMs,
      eventProgress: this.eventProgress,
      eventMarkers: this.markers,
      eventCycleAt: this.eventCycleAt,
    };
  }

  private stageLabel(): string {
    if (this.lifecycle === 'INTRO') return 'Get Ready';
    if (this.lifecycle === 'SUMMARY') return this.outcome === 'DEFEAT' ? 'Defeat' : 'Victory!';
    if (this.deepway) return this.roomState === 'CLEARED' && this.isStairs() ? 'Stairs Open' : `B${this.currentRoomIndex + 1}`;
    if (this.roomState === 'CLEARED') return this.room.next.length > 1 ? 'Pick a Door' : 'Exit Open';
    return `Act ${actOfRow(this.currentRoomIndex)} · ${this.currentRoomIndex + 1}/${MAP_ROWS.length}`;
  }

  private isStairs(): boolean {
    return (this.node as DeepwaysRoomNode).role === 'stairs';
  }

  /** Deepways: the stairs pad (exit gate 0 of a stairs room) as one door; door slots travel through doorMask */
  private stairsView(): readonly RunDoor[] {
    return this.isStairs() ? [{ kind: 'stairs', count: this.doorCounts[0] ?? 0 }] : NO_DOORS;
  }

  private beginActive(now: number): void {
    this.lifecycle = 'ACTIVE';
    this.introEndsAt = null;
    this.setLives();
    this.enterNode(getNode(this.generated, this.generated.entryId), now);
  }

  private enterNode(node: GeneratedRoomNode, now: number, enterSide?: number): void {
    const swap = node.id !== this.node.id || node.id !== this.generated.entryId;
    this.node = node;
    this.currentRoomIndex = node.row;
    const firstVisit = !this.pathNodeIds.includes(node.id);
    if (this.pathNodeIds[this.pathNodeIds.length - 1] !== node.id) this.pathNodeIds.push(node.id);
    if (this.deepway) this.mapView = this.floorMapView(node.row);
    // A loop, so dev jumps that skip the entry still keep this parallel to pathNodeIds
    while (this.nodeTimesMs.length < this.pathNodeIds.length) {
      this.closeNodeTime();
      this.nodeTimesMs.push({ enterMs: Math.round(this.activeElapsedMs), clearMs: null, exitMs: null });
      this.nodeContents.push({ encounterId: node.encounterId, eventId: node.roomEventId, mutatorId: node.mutatorId, affixes: [] });
    }
    // The entry node is the arena the instance opened in
    if (swap) this.host.swapArena(node.templateId, now, enterSide, firstVisit);
    if (this.deepway) {
      const dwNode = node as DeepwaysRoomNode;
      if (!this.circlesByNode.has(node.id)) this.circlesByNode.set(node.id, rollCircles(this.deepway, dwNode, this.lootSalt));
      this.circles = this.circlesByNode.get(node.id)!;
      this.circleViews = this.circles.map((c) => c.view);
      if (!this.chestsByNode.has(node.id)) this.chestsByNode.set(node.id, []);
      this.chests = this.chestsByNode.get(node.id)!;
      this.chestViews = this.chests.map((c) => c.view);
      // The Lantern Idol and its chest (#386) stand in the Idol room from the start
      if (dwNode.role === 'idol' && this.chests.length === 0) {
        const def = getArenaDefinition(node.templateId);
        const zone = def.arena?.enemyZones[0];
        // The idol stands on the room's altar with its chest in front; no altar: the first zone's front edge
        const altar = def.decor?.find((d) => d.kind === 'crypt-sunken-altar');
        const box = altar && decorCollider(altar.kind, altar.params);
        const at =
          altar && box?.kind === 'rect'
            ? { x: altar.x + box.dx + box.width / 2, y: altar.y + box.dy + box.height + COMBAT_TUNING.deepways.idolChestGapPx }
            : zone
              ? { x: zone.x + zone.width / 2, y: zone.y + zone.height }
              : DUNGEON_DEFS[this.generated.spec.dungeonId].bossSpawn;
        this.addChest(Math.round(at.x), Math.round(at.y), 'idol');
      }
      this.sealed = false;
    }
    this.roomStartElapsedMs = this.activeElapsedMs;
    this.doorCounts = node.next.map(() => 0);
    this.doorHoldGate = -1;
    this.doorHoldSince = null;
    this.doorVoteEndsAt = null;
    const revisit = this.deepway !== null && this.clearedIds.has(node.id);
    // A Deepways room with circles (#384) fights only what its circles release: no wave clock
    const circleRoom = this.deepway !== null && this.circles.length > 0;
    this.waves = revisit || circleRoom ? [] : planRoomWaves(this.generated, this.room);
    const packs = getArenaDefinition(this.room.templateId).arena?.packs;
    this.packSpawned = packs && this.waves.length > 0 ? packs.map(() => false) : [];
    // Placed packs (#351) stand at their posts from the start
    this.packSpawned.forEach((_, i) => {
      if (packs![i]!.trigger) return;
      this.packSpawned[i] = true;
      this.spawnWave(i, now);
    });
    // Frenzy: one wave fewer, at a faster cadence (#161); pack rooms keep one wave per pack
    if (this.room.mutatorId === 'frenzy' && this.waves.length > 1 && this.packSpawned.length === 0) this.waves.pop();
    this.waveIndex = -1;
    this.wallHitsLeft = getArenaDefinition(this.room.templateId).arena?.crackedWall ? COMBAT_TUNING.dungeonRun.crackedWall.hits : 0;
    this.startRoomEvent(now);
    this.nextWaveAt = null;
    if (revisit) {
      this.roomState = 'CLEARED';
    } else if (isMerchantKind(this.room.kind) || (this.deepway && this.waves.length === 0 && this.room.kind !== 'treasure')) {
      // Rest and shop open at once: the door vote is the ready check; a Deepways room with no fight too
      this.clearRoom(now);
      return;
    } else if (this.room.kind === 'treasure' || this.room.kind === 'event') {
      this.openFreeRoom(now);
      return;
    } else {
      this.roomState = 'LOCKED_COMBAT';
      // Pack rooms wait for the party to walk in; others open on the wave clock
      this.nextWaveAt = this.packSpawned.length > 0 ? null : now + this.waveDelayMs();
    }
    this.host.broadcastState();
  }

  /** Trigger packs (#168): wake each pack when a living player enters its trigger; clear once all are out and dead. */
  private tickPacks(now: number): void {
    const packs = getArenaDefinition(this.room.templateId).arena!.packs!;
    const living = this.host.livingPlayers();
    let allOut = true;
    for (let i = 0; i < this.packSpawned.length; i++) {
      if (this.packSpawned[i]) continue;
      const trigger = packs[i]!.trigger;
      if (trigger && living.some((p) => inRect(p, trigger))) {
        this.packSpawned[i] = true;
        this.spawnWave(i, now);
      } else allOut = false;
    }
    if (allOut && this.host.aliveEnemyCount() === 0) this.clearRoom(now);
  }

  /** Bleedout respawn (#168): the reached checkpoint (room entrance or a woken pack's trigger centre) nearest `at`. */
  respawnPoint(at: WorldPoint): WorldPoint {
    const arena = getArenaDefinition(this.room.templateId).arena;
    let best: WorldPoint = arena?.playerSpawns[0] ?? getArenaDefinition(this.room.templateId).defaultSpawn;
    let bestD = Math.hypot(best.x - at.x, best.y - at.y);
    const packs = arena?.packs;
    for (let i = 0; packs && i < this.packSpawned.length; i++) {
      const t = packs[i]!.trigger;
      if (!this.packSpawned[i] || !t) continue;
      const c = { x: t.x + t.width / 2, y: t.y + t.height / 2 };
      const d = Math.hypot(c.x - at.x, c.y - at.y);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
  }

  private waveDelayMs(): number {
    const base = COMBAT_TUNING.dungeonRun.waveDelayMs;
    return this.room.mutatorId === 'frenzy' ? base * COMBAT_TUNING.dungeonRun.mutators.frenzyWaveDelayMult : base;
  }

  private speedMult(): number {
    return this.room.mutatorId === 'hasted-elites' ? COMBAT_TUNING.dungeonRun.hastedSpeedMult : 1;
  }

  private spawnWave(w: number, now: number): void {
    const speedMult = this.speedMult();
    const affixes = this.affixPlan.get(this.room.id)?.[w];
    (this.waves[w] ?? []).forEach((spawn, i) => {
      const id = this.host.spawnEnemy(spawn, speedMult, now);
      const rolled = affixes?.[i];
      if (id && rolled?.length) this.applyEliteAffixes(id, rolled, now);
    });
  }

  /** Elite rooms (#222): affixes come from the run plan (#241) */
  private applyEliteAffixes(id: string, affixes: AffixId[], now: number): void {
    this.affixCount += affixes.length;
    this.nodeContents[this.nodeContents.length - 1]?.affixes.push(...affixes);
    this.host.applyAffixes(id, affixes, now);
  }

  /** Splitter (#222): non-elite bruisers from the zone roster where the elite fell. */
  spawnSplit(at: WorldPoint, count: number, now: number): void {
    if (this.lifecycle !== 'ACTIVE') return;
    const pool = runRoster(this.generated).bruiser;
    for (let i = 0; i < count && pool.length > 0; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2;
      this.host.spawnEnemy({ enemyId: pickOne(this.eventRng, pool), x: Math.round(at.x + Math.cos(a) * 30), y: Math.round(at.y + Math.sin(a) * 30) }, 1, now);
    }
  }

  /** An affixed elite died: score per affix (#222) */
  noteAffixedKill(affixCount: number): void {
    this.objectivePoints += affixCount * COMBAT_TUNING.dungeonRun.affixes.scorePoints;
  }

  private spawnNextWave(now: number): void {
    this.nextWaveAt = null;
    this.waveIndex++;
    // Survive cycles its waves until the timer ends
    this.spawnWave(this.room.roomEventId === 'survive' && this.waves.length > 0 ? this.waveIndex % this.waves.length : this.waveIndex, now);
    if (this.room.roomEventId === 'priority-target' && this.waveIndex === 0) {
      const p = this.eventPoint();
      this.thiefId = this.host.spawnEnemy({ enemyId: PRIORITY_TARGET_ENEMY_ID, x: p.x, y: p.y }, this.speedMult(), now);
      this.nextSummonAt = now + COMBAT_TUNING.dungeonRun.roomEvents.thiefSummonIntervalMs;
    }
  }

  /** Treasure and shrine nodes (#163): no fight; pay out on entry and open the exit. */
  private openFreeRoom(now: number): void {
    const t = COMBAT_TUNING.dungeonRun.map;
    if (this.room.kind === 'treasure') {
      this.emberShards += t.treasureShards;
      const zone = getArenaDefinition(this.room.templateId).arena?.enemyZones[0];
      const at = zone ? { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 } : DUNGEON_DEFS[this.generated.spec.dungeonId].bossSpawn;
      // Deepways: the chest is the treasure (#385)
      if (this.deepway) this.addChest(at.x, at.y, 'chest');
      else this.host.spawnHearts(at, t.treasureHearts, now);
    } else {
      // Shrine (#201): the node's buff plus seeded extras; each player may take one at the shrine
      const { spec } = this.generated;
      const first = this.room.merchantOfferIds?.[0];
      const rng = createStream(`${spec.seed}|v${spec.generatorVersion}|${spec.dungeonId}|${spec.difficulty}`, `shrine|${this.room.id}`);
      const rest = pickDistinct(rng, RUN_BUFF_IDS.filter((id) => id !== first), t.shrineOfferCount - (first ? 1 : 0));
      this.shrineOffers = first ? [first, ...rest] : rest;
      this.shrineTaken.clear();
    }
    this.clearRoom(now);
  }

  private startRoomEvent(now: number): void {
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    const { spec } = this.generated;
    const event = isMerchantKind(this.room.kind) ? null : this.room.roomEventId;
    this.eventRng = createStream(`${spec.seed}|v${spec.generatorVersion}|${spec.dungeonId}|${spec.difficulty}`, `event|${this.room.id}`);
    this.thiefId = null;
    this.nextSummonAt = null;
    this.occupiedMask = 0;
    this.eventRemainingMs = event === 'hold-plates' ? t.plateHoldMs : null;
    this.eventCycleAt = event === 'brazier-order' ? now : null;
    this.markers =
      event === 'hold-plates'
        ? this.placeMarkers('plate', t.plateCount, t.plateRadiusPx)
        : event === 'brazier-order'
          ? this.placeMarkers('brazier', t.brazierCount, t.brazierRadiusPx)
          : [];
    this.eventProgress = event === 'hold-plates' || event === 'brazier-order' ? { done: 0, need: event === 'hold-plates' ? Math.min(this.host.livingPlayers().length, this.markers.length) : this.markers.length } : null;
    this.eventEndsAt = event === 'survive' ? now + COMBAT_TUNING.dungeonRun.waveDelayMs + t.surviveMs : null;
    this.nextPulseAt = event === 'rune-pulse' ? now + COMBAT_TUNING.dungeonRun.waveDelayMs + t.pulseIntervalMs : null;
  }

  /** Runs the room's event; true when the event took over this tick (it cleared the room or drives the waves). */
  private tickRoomEvent(now: number): boolean {
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    const event = this.room.roomEventId;
    if (event === 'rune-pulse' && this.nextPulseAt !== null && now >= this.nextPulseAt) {
      this.nextPulseAt = now + Math.max(500, t.pulseIntervalMs);
      const living = this.host.livingPlayers();
      for (let i = 0; i < t.pulsesPerVolley; i++) {
        // The first rune lands under a player, so standing still is never safe
        const target = i === 0 && living.length > 0 ? living[Math.floor(this.eventRng() * living.length)]! : this.eventPoint();
        this.host.spawnEnvTelegraph('rune-pulse', target.x, target.y, 0, now);
      }
      return false;
    }
    if (event === 'priority-target' && this.thiefId !== null) {
      if (!this.host.isEnemyAlive(this.thiefId)) {
        this.thiefId = null;
        this.host.despawnEnemies();
        this.clearRoom(now);
        return true;
      }
      if (this.nextSummonAt !== null && now >= this.nextSummonAt) {
        this.nextSummonAt = now + Math.max(500, t.thiefSummonIntervalMs);
        const pool = runRoster(this.generated).swarmer;
        if (pool.length > 0 && this.host.aliveEnemyCount() < t.maxAlive) {
          const p = this.eventPoint();
          this.host.spawnEnemy({ enemyId: pickOne(this.eventRng, pool), x: p.x, y: p.y }, 1, now);
        }
      }
      return false;
    }
    if (event === 'survive' && this.eventEndsAt !== null) {
      if (now >= this.eventEndsAt) return this.completeEvent(now);
      this.tickWaveClock(now);
      return true;
    }
    if (event === 'hold-plates' && this.eventProgress) {
      const living = this.host.livingPlayers();
      let held = 0;
      let mask = 0;
      for (let i = 0; i < this.markers.length; i++) {
        const m = this.markers[i]!;
        m.lit = living.some((p) => Math.hypot(p.x - m.x, p.y - m.y) <= m.r);
        if (m.lit) {
          held++;
          mask |= 1 << i;
        }
      }
      const need = Math.min(living.length, this.markers.length);
      const holding = need > 0 && held >= need;
      let changed = mask !== this.occupiedMask || need !== this.eventProgress.need;
      this.occupiedMask = mask;
      if (holding && this.eventEndsAt === null) {
        this.eventEndsAt = now + (this.eventRemainingMs ?? t.plateHoldMs);
        this.eventRemainingMs = null;
        changed = true;
      } else if (!holding && this.eventEndsAt !== null) {
        this.eventRemainingMs = Math.max(0, this.eventEndsAt - now);
        this.eventEndsAt = null;
        changed = true;
      }
      if (this.eventEndsAt !== null && now >= this.eventEndsAt) return this.completeEvent(now);
      if (changed) {
        this.eventProgress = { done: held, need };
        this.host.broadcastState();
      }
      this.tickWaveClock(now, t.plateMaxAlive);
      return true;
    }
    if (event === 'brazier-order' && this.eventProgress) {
      const living = this.host.livingPlayers();
      let mask = 0;
      for (let i = 0; i < this.markers.length; i++) {
        const m = this.markers[i]!;
        if (!living.some((p) => Math.hypot(p.x - m.x, p.y - m.y) <= m.r)) continue;
        mask |= 1 << i;
        if (this.occupiedMask & (1 << i) || m.lit) continue;
        if (m.order === this.eventProgress.done) {
          m.lit = true;
          this.eventProgress = { done: this.eventProgress.done + 1, need: this.eventProgress.need };
          if (this.eventProgress.done >= this.eventProgress.need) return this.completeEvent(now);
        } else {
          // Wrong brazier: all go dark, the order replays and a swarmer joins
          for (const b of this.markers) b.lit = false;
          this.eventProgress = { done: 0, need: this.eventProgress.need };
          this.eventCycleAt = now;
          const pool = runRoster(this.generated).swarmer;
          if (pool.length > 0 && this.host.aliveEnemyCount() < t.maxAlive) {
            const p = this.eventPoint();
            this.host.spawnEnemy({ enemyId: pickOne(this.eventRng, pool), x: p.x, y: p.y }, 1, now);
          }
        }
        this.host.broadcastState();
      }
      this.occupiedMask = mask;
      this.tickWaveClock(now);
      return true;
    }
    return false;
  }

  /** Boss/elite phase adds (#160): one encounter's slots from the zone roster at seeded arena points. */
  spawnPhaseAdds(encounterId: string, now: number): string[] {
    const encounter = ENCOUNTERS[encounterId];
    if (!encounter || this.lifecycle !== 'ACTIVE') return [];
    const roster = runRoster(this.generated);
    const ids: string[] = [];
    for (const slot of encounter.waves.flat()) {
      const pool = roster[slot.archetype];
      for (let i = 0; i < slot.count && pool.length > 0; i++) {
        const p = this.eventPoint();
        const id = this.host.spawnEnemy({ enemyId: pickOne(this.eventRng, pool), x: p.x, y: p.y }, 1, now);
        if (id) ids.push(id);
      }
    }
    return ids;
  }

  /** The event's objective is met: remaining enemies leave and the room opens. */
  private completeEvent(now: number): boolean {
    this.eventEndsAt = null;
    this.eventRemainingMs = null;
    this.host.despawnEnemies();
    this.clearRoom(now);
    return true;
  }

  /** Timed waves (Survive, Plates, Braziers): cycle the room's waves on a clock, capped by maxAlive. */
  private tickWaveClock(now: number, maxAlive = COMBAT_TUNING.dungeonRun.roomEvents.maxAlive): void {
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    const delay = COMBAT_TUNING.dungeonRun.waveDelayMs;
    if (this.nextWaveAt === null || (this.host.aliveEnemyCount() === 0 && this.nextWaveAt - now > delay)) {
      this.nextWaveAt = now + (this.nextWaveAt === null ? Math.max(500, t.surviveWaveIntervalMs) : delay);
    }
    if (now >= this.nextWaveAt) {
      if (this.host.aliveEnemyCount() < maxAlive) this.spawnNextWave(now);
      this.nextWaveAt = now + Math.max(500, t.surviveWaveIntervalMs);
    }
  }

  /** Seeded, non-overlapping marker spots clear of obstacles. */
  private placeMarkers(kind: RoomEventMarker['kind'], count: number, r: number): RoomEventMarker[] {
    const out: RoomEventMarker[] = [];
    for (let tries = 0; out.length < count && tries < count * 20; tries++) {
      const p = this.eventPoint();
      const pos = resolveCollisions(p.x, p.y, r, this.room.templateId);
      // The combat HUD covers the floor below about y 620
      if (pos.y + r > MARKER_MAX_Y) continue;
      if (out.some((m) => Math.hypot(m.x - pos.x, m.y - pos.y) < r * 2.6)) continue;
      out.push({ kind, x: Math.round(pos.x), y: Math.round(pos.y), r, lit: false, order: out.length });
    }
    if (kind === 'brazier') {
      // Seeded order: Fisher–Yates over the order values
      const orders = out.map((m) => m.order);
      for (let i = orders.length - 1; i > 0; i--) {
        const j = Math.floor(this.eventRng() * (i + 1));
        [orders[i], orders[j]] = [orders[j]!, orders[i]!];
      }
      out.forEach((m, i) => (m.order = orders[i]!));
    }
    return out;
  }

  /** A seeded point inside one of the arena's enemy zones (event spawns and runes). */
  private eventPoint(): WorldPoint {
    const zones = getArenaDefinition(this.room.templateId).arena?.enemyZones ?? [];
    if (zones.length === 0) return DUNGEON_DEFS[this.generated.spec.dungeonId].bossSpawn;
    const z = pickOne(this.eventRng, zones);
    return { x: Math.round(z.x + this.eventRng() * z.width), y: Math.round(z.y + this.eventRng() * z.height) };
  }

  private closeNodeTime(): void {
    const last = this.nodeTimesMs[this.nodeTimesMs.length - 1];
    if (last && last.exitMs === null) last.exitMs = Math.round(this.activeElapsedMs);
  }

  private clearRoom(now: number): void {
    this.roomClearTimesMs.push(Math.round(this.activeElapsedMs - this.roomStartElapsedMs));
    const times = this.nodeTimesMs[this.nodeTimesMs.length - 1];
    if (times) times.clearMs = Math.round(this.activeElapsedMs);
    this.objectivePoints += COMBAT_TUNING.dungeonRun.scoring.bonusObjectivePoints[this.room.kind];
    this.roomState = 'CLEARED';
    this.clearedIds.add(this.room.id);
    // Deepways ends at the Idol chest (#386), not on the Idol room's clear
    if (this.room.id === this.generated.bossId && !this.deepway) return this.win(now);
    this.host.broadcastState();
  }

  private win(now: number): void {
    this.lifecycle = 'SUMMARY';
    this.outcome = 'VICTORY';
    this.clearedAt = now;
    this.finish('VICTORY');
    this.host.broadcastState();
    this.host.onRunCleared();
  }

  /**
   * Door vote (#164). Solo: walking into a door takes it. A party: everyone living in one door for readyPadHoldMs
   * takes it; otherwise, once anyone stands in a door, the plurality wins after doorVoteTimeoutMs (tie: lower column).
   */
  private tickDoors(now: number): void {
    const gates = getArenaDefinition(this.room.templateId).arena?.exitGates ?? [];
    const doors = Math.min(this.room.next.length, gates.length);
    if (doors === 0) return;
    const living = this.host.livingPlayers();
    let changed = false;
    let total = 0;
    let full = -1;
    for (let i = 0; i < doors; i++) {
      let n = 0;
      for (const p of living) if (inRect(p, gates[i]!, 16)) n++;
      if (n !== this.doorCounts[i]) {
        this.doorCounts[i] = n;
        changed = true;
      }
      total += n;
      if (n > 0 && n === living.length) full = i;
    }
    if (total === 0) {
      this.doorHoldSince = null;
      this.doorHoldGate = -1;
      if (this.doorVoteEndsAt !== null) {
        this.doorVoteEndsAt = null;
        changed = true;
      }
    } else if (full >= 0) {
      if (living.length === 1) return this.advance(full, now);
      if (this.doorHoldGate !== full) {
        this.doorHoldGate = full;
        this.doorHoldSince = now;
      }
      if (now - this.doorHoldSince! >= COMBAT_TUNING.dungeonRun.readyPadHoldMs) return this.advance(full, now);
    } else {
      this.doorHoldGate = -1;
      this.doorHoldSince = null;
      if (this.doorVoteEndsAt === null) {
        this.doorVoteEndsAt = now + COMBAT_TUNING.dungeonRun.doorVoteTimeoutMs;
        changed = true;
      } else if (now >= this.doorVoteEndsAt) {
        let best = 0;
        for (let i = 1; i < doors; i++) if (this.doorCounts[i]! > this.doorCounts[best]!) best = i;
        return this.advance(best, now);
      }
    }
    if (changed) this.host.broadcastState();
  }

  /** Wisp Circles (#384): a living player within reach of an idle circle starts its glow; the glow ends in the release. */
  private tickCircles(now: number): void {
    let living: ReturnType<DungeonRunHost['livingPlayers']> | null = null;
    for (let i = 0; i < this.circles.length; i++) {
      const c = this.circles[i]!;
      const v = c.view;
      if (v.state === 'idle') {
        living ??= this.host.livingPlayers();
        const wake = v.r + COMBAT_TUNING.deepways.circleTriggerReachPx;
        if (!living.some((p) => Math.hypot(p.x - v.x, p.y - v.y) <= wake)) continue;
        v.state = 'glow';
        c.releaseAt = now + COMBAT_TUNING.deepways.circleTelegraphMs;
        // Ambush: the first circle seals the doors until the room is clear again
        if ((this.node as DeepwaysRoomNode).role === 'ambush' && this.roomState === 'CLEARED') {
          this.roomState = 'LOCKED_COMBAT';
          this.sealed = true;
        }
        this.host.broadcastState();
      } else if (v.state === 'glow' && now >= c.releaseAt) {
        v.state = 'open';
        if (c.content === 'mobs') for (const s of planCircleMobs(this.deepway!, this.node as DeepwaysRoomNode, i, v)) this.host.spawnEnemy(s, this.speedMult(), now);
        else this.addChest(v.x, v.y, c.content);
        this.host.broadcastState();
      }
    }
  }

  private addChest(x: number, y: number, source: RunChest['source']): void {
    const view: DeepwaysChestView = { x, y, kind: source === 'idol' ? 'idol' : 'chest', state: 'closed' };
    this.chests.push({ view, source, key: `${this.lootSalt}|${this.room.id}|${this.chests.length}`, ready: false, payAt: 0 });
    this.chestViews.push(view);
  }

  /** Chests (#385): the first living player to walk up opens it for the party; a trapped one bursts first, then pays. */
  private tickChests(now: number): void {
    const reach = COMBAT_TUNING.deepways.chestReachPx;
    let living: ReturnType<DungeonRunHost['livingPlayers']> | null = null;
    for (let i = 0; i < this.chests.length; i++) {
      const c = this.chests[i]!;
      const v = c.view;
      if (v.state === 'open') continue;
      if (v.state === 'arming') {
        if (now >= c.payAt) this.openChest(c, now);
        continue;
      }
      living ??= this.host.livingPlayers();
      const near = living.some((p) => Math.hypot(p.x - v.x, p.y - v.y) <= reach);
      if (!c.ready) {
        c.ready = !near;
        continue;
      }
      if (!near) continue;
      // The Idol chest opens once its guardians are down
      if (c.source === 'idol' && this.roomState !== 'CLEARED') continue;
      if (c.source !== 'trapped') {
        this.openChest(c, now);
        continue;
      }
      v.state = 'arming';
      // Same windup the engine gives the burst, then the pay delay
      const trap = COMBAT_ABILITIES['chest-trap']!;
      c.payAt = now + Math.max(minWindupMs(trap, COMBAT_TUNING.enemy.minTelegraphMs), trap.telegraphMs) + COMBAT_TUNING.deepways.chestTrapPayDelayMs;
      this.host.spawnEnvTelegraph('chest-trap', v.x, v.y, 0, now);
      this.host.broadcastState();
    }
  }

  private openChest(c: RunChest, now: number): void {
    c.view.state = 'open';
    this.payout(c.source, c.key);
    if (c.source === 'idol') {
      c.view.beatAt = now;
      this.beatEndsAt = now + COMBAT_TUNING.deepways.idolBeatMs;
    }
    this.host.broadcastState();
  }

  private payout(source: LootSource, key: string): void {
    for (const [accountId, gain] of this.host.payLoot(source, key)) {
      const snap = this.players.get(accountId);
      if (snap) addLoot(snap.loot, gain);
    }
  }

  /** A sealed ambush opens once no circle glows and every enemy is dead; the room was already counted as cleared. */
  private tickSeal(): void {
    if (this.host.aliveEnemyCount() > 0) return;
    for (let i = 0; i < this.circles.length; i++) if (this.circles[i]!.view.state === 'glow') return;
    this.sealed = false;
    this.roomState = 'CLEARED';
    this.host.broadcastState();
  }

  /**
   * Deepways crawl (#382). No vote: once every living member is near the same open door, the party goes through it.
   * Stairs: every living member on the stairs pad takes the party to the next floor's start.
   */
  private tickCrawl(now: number): void {
    const living = this.host.livingPlayers();
    if (living.length === 0) return;
    const arena = getArenaDefinition(this.room.templateId).arena;
    const pad = COMBAT_TUNING.deepways.doorReachPx;
    const node = this.node as DeepwaysRoomNode;
    const stairs = node.role === 'stairs' ? arena?.exitGates[0] : undefined;
    if (stairs) {
      let n = 0;
      for (const p of living) if (inRect(p, stairs, pad)) n++;
      if (n === living.length) return this.enterNode(getNode(this.generated, this.deepway!.floors[node.floor + 1]!.startId), now);
      if (n !== this.doorCounts[0]) {
        this.doorCounts[0] = n;
        this.host.broadcastState();
      }
    }
    const slots = arena?.doorSlots;
    for (let side = 0; slots && side < slots.length; side++) {
      const door = slots[side];
      if (!door || !(node.doors & (1 << side))) continue;
      let all = true;
      for (const p of living) if (!inRect(p, door, pad)) all = false;
      if (!all) continue;
      const next = this.deepway!.floors[node.floor]!.rooms.find((r) => r.x === node.x + SIDE_DX[side]! && r.y === node.y + SIDE_DY[side]!);
      if (next) return this.enterNode(next, now, oppositeDoor(side));
    }
  }
}
