/**
 * 6-room dungeon run state machine (#124, TDD 3.2).
 * The run decides progression; the CombatEngine (host) spawns, swaps arenas and broadcasts.
 */
import {
  DUNGEON_DEFS,
  type DungeonLifecycle,
  type DungeonRoomState,
  type DungeonRunState,
} from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { generateDungeon, type DungeonSeedSpec, type GeneratedDungeon, type GeneratedRoomNode } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES, ENCOUNTERS } from '../shared/dungeons.js';
import { createStream, pickOne } from '../shared/prng.js';
import { DUNGEON_ROOM_DEFINITIONS, type ArenaRect, type DungeonArenaId, type WorldPoint } from '../shared/world.js';

export interface PlannedSpawn {
  enemyId: string;
  x: number;
  y: number;
}

export interface PlayerRunStats {
  damageDealt: number;
  kills: number;
  deaths: number;
  revives: number;
  poiseBreaks: number;
  damageTaken: number;
}

export interface PlayerRunSnapshot {
  accountId: string;
  displayName: string;
  joinedAtRoomIndex: number;
  /** Filled by #130 scoring. */
  stats: PlayerRunStats;
}

export interface DungeonRunHost {
  spawnEnemy(spawn: PlannedSpawn, speedMult: number, now: number): void;
  aliveEnemyCount(): number;
  swapArena(arenaId: DungeonArenaId): void;
  /** Living (not fainted) players in the instance, by account. */
  livingPlayers(): ReadonlyArray<{ accountId: string; x: number; y: number }>;
  presentAccountIds(): ReadonlySet<string>;
  broadcastState(): void;
  onRunCleared(): void;
}

function inRect(p: WorldPoint, r: ArenaRect, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;
}

/** Every wave of one room, drawn from its own encounter stream so rooms never shift each other. */
export function planRoomWaves(generated: GeneratedDungeon, room: GeneratedRoomNode): PlannedSpawn[][] {
  if (!room.encounterId) return [];
  const encounter = ENCOUNTERS[room.encounterId];
  if (!encounter) return [];
  const { spec } = generated;
  const zone = DUNGEON_ZONES[spec.dungeonId];
  const arena = DUNGEON_ROOM_DEFINITIONS[room.templateId].arena;
  const rng = createStream(`${spec.seed}|v${spec.generatorVersion}|${spec.dungeonId}|${spec.difficulty}`, `waves|${room.index}`);
  const waves = encounter.waves.map((slots) => {
    const wave: PlannedSpawn[] = [];
    for (const slot of slots) {
      const pool = zone.roster[slot.archetype];
      for (let i = 0; i < slot.count && pool.length > 0; i++) {
        const enemyId = pickOne(rng, pool);
        const area = arena ? pickOne(rng, arena.enemyZones) : null;
        wave.push(
          area
            ? { enemyId, x: Math.round(area.x + rng() * area.width), y: Math.round(area.y + rng() * area.height) }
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

export class DungeonRun {
  readonly generated: GeneratedDungeon;
  lifecycle: DungeonLifecycle = 'INTRO';
  /** Set on the first tick, so the intro clock starts with the room loop. */
  introEndsAt: number | null = null;
  currentRoomIndex = 0;
  roomState: DungeonRoomState = 'LOCKED_COMBAT';
  activeElapsedMs = 0;
  readonly roomClearTimesMs: number[] = [];
  partySizePeak = 0;
  readonly players = new Map<string, PlayerRunSnapshot>();
  readyPadCount = 0;
  clearedAt: number | null = null;

  private waves: PlannedSpawn[][] = [];
  private waveIndex = -1;
  private nextWaveAt: number | null = null;
  private roomStartElapsedMs = 0;
  private readyPadSince: number | null = null;
  private readonly skipVotes = new Set<string>();
  private lastTickAt: number | null = null;

  constructor(
    spec: DungeonSeedSpec,
    private readonly host: DungeonRunHost
  ) {
    this.generated = generateDungeon(spec);
  }

  get room(): GeneratedRoomNode {
    return this.generated.rooms[this.currentRoomIndex]!;
  }

  addPlayer(accountId: string, displayName: string): void {
    if (!this.players.has(accountId)) {
      this.players.set(accountId, {
        accountId,
        displayName,
        joinedAtRoomIndex: this.currentRoomIndex,
        stats: { damageDealt: 0, kills: 0, deaths: 0, revives: 0, poiseBreaks: 0, damageTaken: 0 },
      });
    }
    this.partySizePeak = Math.max(this.partySizePeak, this.host.presentAccountIds().size);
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

    if (this.roomState === 'LOCKED_COMBAT') {
      if (this.nextWaveAt !== null) {
        if (now >= this.nextWaveAt) this.spawnNextWave(now);
      } else if (this.host.aliveEnemyCount() === 0) {
        if (this.waveIndex + 1 < this.waves.length) {
          this.nextWaveAt = now + COMBAT_TUNING.dungeonRun.waveDelayMs;
        } else {
          this.clearRoom(now);
        }
      }
    } else if (this.roomState === 'REST_READY_WAIT') {
      this.tickReadyPad(now);
    } else if (this.roomState === 'CLEARED') {
      const gate = DUNGEON_ROOM_DEFINITIONS[this.room.templateId].arena?.exitGate;
      if (gate && this.host.livingPlayers().some((p) => inRect(p, gate, 16))) this.enterRoom(this.currentRoomIndex + 1, now);
    }
  }

  /** Skips the intro and enters a room directly (tests now, #132 god mode later). */
  jumpToRoom(index: number, now: number): void {
    if (index < 0 || index >= this.generated.rooms.length) return;
    this.lifecycle = 'ACTIVE';
    this.introEndsAt = null;
    this.lastTickAt ??= now;
    this.enterRoom(index, now);
  }

  toState(instanceId: string): DungeonRunState {
    const { spec, rooms } = this.generated;
    return {
      instanceId,
      dungeonId: spec.dungeonId,
      dungeonName: DUNGEON_DEFS[spec.dungeonId].name,
      difficulty: spec.difficulty,
      seed: spec.seed,
      lifecycle: this.lifecycle,
      introEndsAt: this.lifecycle === 'INTRO' ? this.introEndsAt : null,
      roomIndex: this.currentRoomIndex,
      roomCount: rooms.length,
      roomKind: this.room.kind,
      roomState: this.roomState,
      readyPadCount: this.readyPadCount,
      activeElapsedMs: Math.round(this.activeElapsedMs),
      stageLabel: this.stageLabel(),
      clearedAt: this.clearedAt,
      arenaId: this.room.templateId,
    };
  }

  private stageLabel(): string {
    if (this.lifecycle === 'INTRO') return 'Get Ready';
    if (this.lifecycle === 'SUMMARY') return 'Victory!';
    if (this.roomState === 'CLEARED') return 'Exit Open';
    if (this.roomState === 'REST_READY_WAIT') return `Ready ${this.readyPadCount}/${this.host.livingPlayers().length}`;
    return `Room ${this.currentRoomIndex + 1}/${this.generated.rooms.length}`;
  }

  private beginActive(now: number): void {
    this.lifecycle = 'ACTIVE';
    this.introEndsAt = null;
    this.enterRoom(0, now);
  }

  private enterRoom(index: number, now: number): void {
    this.currentRoomIndex = index;
    // Room 0 is the arena the instance opened in
    if (index > 0) this.host.swapArena(this.room.templateId);
    this.roomStartElapsedMs = this.activeElapsedMs;
    this.readyPadCount = 0;
    this.readyPadSince = null;
    this.waves = planRoomWaves(this.generated, this.room);
    this.waveIndex = -1;
    if (this.room.kind === 'rest') {
      this.roomState = 'REST_READY_WAIT';
      this.nextWaveAt = null;
    } else {
      this.roomState = 'LOCKED_COMBAT';
      this.nextWaveAt = now + COMBAT_TUNING.dungeonRun.waveDelayMs;
    }
    this.host.broadcastState();
  }

  private spawnNextWave(now: number): void {
    this.nextWaveAt = null;
    this.waveIndex++;
    const speedMult = this.room.mutatorId === 'hasted-elites' ? COMBAT_TUNING.dungeonRun.hastedSpeedMult : 1;
    for (const spawn of this.waves[this.waveIndex] ?? []) this.host.spawnEnemy(spawn, speedMult, now);
  }

  private clearRoom(now: number): void {
    this.roomClearTimesMs.push(Math.round(this.activeElapsedMs - this.roomStartElapsedMs));
    this.roomState = 'CLEARED';
    if (this.currentRoomIndex === this.generated.rooms.length - 1) {
      this.lifecycle = 'SUMMARY';
      this.clearedAt = now;
      this.host.broadcastState();
      this.host.onRunCleared();
      return;
    }
    this.host.broadcastState();
  }

  private tickReadyPad(now: number): void {
    const pad = DUNGEON_ROOM_DEFINITIONS[this.room.templateId].arena?.readyPad;
    const living = this.host.livingPlayers();
    const count = pad ? living.filter((p) => inRect(p, pad)).length : 0;
    if (count !== this.readyPadCount) {
      this.readyPadCount = count;
      this.host.broadcastState();
    }
    if (living.length === 0 || count < living.length) {
      this.readyPadSince = null;
      return;
    }
    this.readyPadSince ??= now;
    if (now - this.readyPadSince >= COMBAT_TUNING.dungeonRun.readyPadHoldMs) {
      this.roomClearTimesMs.push(0);
      this.enterRoom(this.currentRoomIndex + 1, now);
    }
  }
}
