import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ProfileStore, type DungeonRunPlayerRecord, type DungeonRunRecord } from '../server/db';
import { GENERATOR_VERSION } from '../shared/dungeonGenerator';

const base = { provider: 'discord' as const, avatarId: 'sprout' as const, avatarCustom: null, statusText: null, nameColor: 'default' as const };

function run(overrides: Partial<DungeonRunRecord> = {}): DungeonRunRecord {
  return {
    runId: 'run-1',
    seed: 'CRYPT-7K4M9P',
    generatorVersion: GENERATOR_VERSION,
    dungeonId: 'sunken-crypt',
    difficulty: 'normal',
    outcome: 'VICTORY',
    rank: 'A',
    score: 1100,
    activeElapsedMs: 600_000,
    partySizePeak: 2,
    roomsCleared: 6,
    wipeRoomIndex: null,
    wipeNodeKind: null,
    path: [],
    roomClearTimesMs: [1, 2, 3, 4, 5, 6],
    isUnranked: false,
    godModeUsed: false,
    anomalyFlags: null,
    createdAt: 1,
    ...overrides,
  };
}

function player(accountId: string): DungeonRunPlayerRecord {
  return { accountId, weapons: ['sword', 'bomb'], buffs: [], damageDealt: 10, kills: 1, deaths: 0, revives: 0, poiseBreaks: 0, awardCardId: null };
}

describe('dungeon run records (#121)', () => {
  it('round-trips a run spec and ranks victories by score then time', () => {
    const store = new ProfileStore(':memory:');
    try {
      store.upsertProfile({ ...base, userId: 'discord-a', username: 'Alice' });
      store.upsertProfile({ ...base, userId: 'discord-b', username: 'Bram' });
      store.recordDungeonRun(run(), [player('discord-a'), player('discord-b')]);
      store.recordDungeonRun(run({ runId: 'run-fast', activeElapsedMs: 500_000 }), [player('discord-a')]);
      store.recordDungeonRun(run({ runId: 'run-best', score: 1400, rank: 'S' }), [player('discord-b')]);
      store.recordDungeonRun(run({ runId: 'run-god', score: 9999, isUnranked: true, godModeUsed: true }), [player('discord-a')]);
      store.recordDungeonRun(run({ runId: 'run-lost', score: 9999, outcome: 'DEFEAT', rank: null }), [player('discord-a')]);
      store.recordDungeonRun(run({ runId: 'run-hard', difficulty: 'starlit-hard' }), [player('discord-a')]);
      // An older generator's times never mix into the current board (#155)
      store.recordDungeonRun(run({ runId: 'run-old-gen', score: 9999, generatorVersion: GENERATOR_VERSION - 1 }), [player('discord-a')]);

      const board = store.getDungeonLeaderboard('sunken-crypt', 'normal');
      expect(board.map((e) => e.runId)).toEqual(['run-best', 'run-fast', 'run-1']);
      expect(board[2].usernames).toEqual(['Alice', 'Bram']);
      expect(JSON.stringify(board)).not.toContain('discord-');

      expect(store.getDungeonRunSpec('run-god')).toEqual({
        seed: 'CRYPT-7K4M9P',
        generatorVersion: GENERATOR_VERSION,
        dungeonId: 'sunken-crypt',
        difficulty: 'normal',
      });
      expect(store.getDungeonRunSpec('missing')).toBeNull();
    } finally {
      store.close();
    }
  });

  it('aggregates metrics by node kind from path_json; rows written before it count in the totals only (#165)', () => {
    const store = new ProfileStore(':memory:');
    try {
      store.upsertProfile({ ...base, userId: 'discord-a', username: 'Alice' });
      const path = [
        { id: '0.0', kind: 'intro' },
        { id: '1.1', kind: 'combat' },
        { id: '2.0', kind: 'combat' },
      ];
      store.recordDungeonRun(run({ runId: 'r-new', roomClearTimesMs: [10_000, 60_000, 80_000], path }), [player('discord-a')]);
      store.recordDungeonRun(
        run({ runId: 'r-wipe', outcome: 'DEFEAT', rank: null, wipeRoomIndex: 2, wipeNodeKind: 'combat', roomClearTimesMs: [10_000, 60_000], path }),
        [player('discord-a')]
      );
      // An old row: no path_json, no wipe_node_kind
      const old = run({ runId: 'r-old', roomClearTimesMs: [20_000, 40_000, 40_000] }) as Partial<DungeonRunRecord>;
      delete old.path;
      delete old.wipeNodeKind;
      store.recordDungeonRun(old as DungeonRunRecord, [player('discord-a')]);

      // A room without a fight reads 0 ms and must not drag the average down (#205)
      store.recordDungeonRun(
        run({ runId: 'r-shrine', createdAt: 2, activeElapsedMs: 300_000, roomClearTimesMs: [10_000, 0, 70_000], path: [path[0]!, { id: '1.0', kind: 'event' }, path[2]!] }),
        [player('discord-a')]
      );

      const { rows: [row], recent } = store.getDungeonMetrics(0);
      expect(row).toMatchObject({ runs: 4, victories: 3, defeats: 1, avgClearMs: 500_000 });
      expect(row!.avgMsByKind).toEqual({ intro: 10_000, combat: 70_000 });
      expect(row!.wipesByKind).toEqual({ combat: 1 });

      expect(recent[0]).toMatchObject({
        runId: 'r-shrine',
        isOldVersion: false,
        rooms: [{ kind: 'intro', ms: 10_000 }, { kind: 'event', ms: 0 }, { kind: 'combat', ms: 70_000 }],
        players: [{ username: 'Alice', damageDealt: 10, kills: 1, deaths: 0 }],
      });
      expect(recent.find((r) => r.runId === 'r-wipe')!.rooms[2]).toEqual({ kind: 'combat', ms: 0, wiped: true, contents: null });
      expect(recent.find((r) => r.runId === 'r-old')!.rooms[0]).toEqual({ kind: null, ms: 20_000, wiped: false, contents: null });
    } finally {
      store.close();
    }
  });

  it('adds node times and death logs to a pre-#204 database; old rows stay readable', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-204-'));
    const dbFile = path.join(tmpDir, 'store.sqlite');
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`CREATE TABLE dungeon_runs (run_id TEXT PRIMARY KEY, dungeon_id TEXT NOT NULL, difficulty TEXT NOT NULL,
        seed TEXT NOT NULL, generator_version INTEGER NOT NULL, outcome TEXT NOT NULL, rank TEXT, score INTEGER NOT NULL DEFAULT 0,
        active_elapsed_ms INTEGER NOT NULL, party_size_peak INTEGER NOT NULL, rooms_cleared INTEGER NOT NULL, wipe_room_index INTEGER,
        room_clear_times_json TEXT NOT NULL, is_unranked INTEGER NOT NULL DEFAULT 0, god_mode_used INTEGER NOT NULL DEFAULT 0,
        anomaly_flags_json TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE dungeon_run_players (run_id TEXT NOT NULL, account_id TEXT NOT NULL, weapons_json TEXT NOT NULL,
        buffs_json TEXT NOT NULL, damage_dealt INTEGER NOT NULL, kills INTEGER NOT NULL, deaths INTEGER NOT NULL,
        revives INTEGER NOT NULL, poise_breaks INTEGER NOT NULL, award_card_id TEXT, PRIMARY KEY (run_id, account_id));
      INSERT INTO dungeon_runs VALUES ('r-old', 'sunken-crypt', 'normal', 'S', ${GENERATOR_VERSION}, 'VICTORY', 'A', 1, 1000, 1, 1, NULL, '[1000]', 0, 0, NULL, 1);
      INSERT INTO dungeon_run_players VALUES ('r-old', 'discord-a', '"sword"', '[]', 1, 1, 0, 0, 0, NULL);`);
    legacy.close();

    const store = new ProfileStore(dbFile);
    try {
      const nodeTimesMs = [{ enterMs: 0, clearMs: 900, exitMs: 1000 }];
      const deathLog = [{ room: 0, kind: 'intro', source: 'hazard' }];
      const nodeContents = [{ encounterId: 'crypt-elite', eventId: null, mutatorId: null, affixes: ['molten'] }];
      store.recordDungeonRun(run({ runId: 'r-new', createdAt: 2, nodeTimesMs, nodeContents }), [
        { ...player('discord-a'), deathLog, damageTaken: 312.4, lowestHpPct: 0.2345 },
      ]);
      const recent = store.getDungeonMetrics(0).recent;
      expect(recent.map((r) => r.runId)).toEqual(['r-new', 'r-old']);
      // #225: new runs carry contents and HP; old rows read null
      expect(recent[0]!.rooms[0]!.contents).toEqual(nodeContents[0]);
      expect(recent[0]!.players[0]).toMatchObject({ damageTaken: 312, lowestHpPct: 0.235 });
      expect(recent[1]!.rooms[0]!.contents).toBeNull();
      expect(recent[1]!.players[0]).toMatchObject({ damageTaken: null, lowestHpPct: null });
      const db = (store as unknown as { db: DatabaseSync }).db;
      expect(db.prepare('SELECT run_id, node_times_json FROM dungeon_runs ORDER BY run_id').all()).toEqual([
        { run_id: 'r-new', node_times_json: JSON.stringify(nodeTimesMs) },
        { run_id: 'r-old', node_times_json: null },
      ]);
      expect(db.prepare('SELECT deaths_json FROM dungeon_run_players ORDER BY run_id').all()).toEqual([
        { deaths_json: JSON.stringify(deathLog) },
        { deaths_json: null },
      ]);
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rolls back the run row when a player row fails', () => {
    const store = new ProfileStore(':memory:');
    try {
      expect(() => store.recordDungeonRun(run(), [player('discord-a'), player('discord-a')])).toThrow();
      expect(store.getDungeonRunSpec('run-1')).toBeNull();
    } finally {
      store.close();
    }
  });
});
