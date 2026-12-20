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
      expect(recent.find((r) => r.runId === 'r-wipe')!.rooms[2]).toEqual({ kind: 'combat', ms: 0, wiped: true });
      expect(recent.find((r) => r.runId === 'r-old')!.rooms[0]).toEqual({ kind: null, ms: 20_000, wiped: false });
    } finally {
      store.close();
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
