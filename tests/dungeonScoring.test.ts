import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import { CombatEngine, type DungeonRunResult } from '../server/combatEngine.js';
import { DEFAULT_DEV_SESSION_SECRET, type AppConfig } from '../server/config.js';
import type { PlayerRunStats } from '../server/dungeonRun.js';
import { allocateAwards, anomalyFlags, rankForScore, rankPayoutMult, scoreRun } from '../server/dungeonScoring.js';
import { DIFFICULTY_MODIFIERS, DUNGEON_DEFS } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, generateDungeon } from '../shared/dungeonGenerator.js';
import { jumpToKind, nodeOfKind } from './runHelpers.js';
import { STARTING_SUNBEAMS } from '../shared/economy.js';
import { clearDungeonArena } from '../shared/world.js';

const R = COMBAT_TUNING.dungeonRun;
const stats = (s: Partial<PlayerRunStats>): PlayerRunStats => ({
  damageDealt: 0,
  kills: 0,
  deaths: 0,
  revives: 0,
  poiseBreaks: 0,
  damageTaken: 0,
  ...s,
});

describe('dungeon scoring (#130)', () => {
  it('rank means something: a clean clear at the target time (par / 1.2) is not S, a much faster one is (#155)', () => {
    for (const dungeonId of Object.keys(R.parTimeMs) as Array<keyof typeof R.parTimeMs>) {
      const target = R.parTimeMs[dungeonId] / 1.2;
      expect(rankForScore(scoreRun(dungeonId, target, 0)), dungeonId).not.toBe('S');
      expect(rankForScore(scoreRun(dungeonId, target * 0.7, 0)), dungeonId).toBe('S');
      expect(rankForScore(scoreRun(dungeonId, 120_000, 0)), dungeonId).toBe('S');
    }
  });

  it('scores from tuning: base + time under par − deaths, then S/A/B/C thresholds', () => {
    const par = R.parTimeMs['sunken-crypt'];
    expect(scoreRun('sunken-crypt', par - 100_000, 2)).toBe(
      Math.round(R.scoring.baseClearPoints + 100 * R.scoring.timeBonusPerSecUnderPar - 2 * R.scoring.deathPenalty)
    );
    expect(scoreRun('sunken-crypt', par + 60_000, 0)).toBe(R.scoring.baseClearPoints);
    expect(rankForScore(R.scoring.rankS)).toBe('S');
    expect(rankForScore(R.scoring.rankS - 1)).toBe('A');
    expect(rankForScore(R.scoring.rankA - 1)).toBe('B');
    expect(rankForScore(R.scoring.rankB - 1)).toBe('C');
    expect(rankPayoutMult('S')).toBe(1 + R.scoring.rankBonusS);
    expect(rankPayoutMult('B')).toBe(1);
    expect(rankPayoutMult(null)).toBe(1);
  });

  it('gives every player one distinct award card, deterministically', () => {
    const players = [
      { id: 'a', stats: stats({ damageDealt: 900, kills: 3, deaths: 1 }) },
      { id: 'b', stats: stats({ damageDealt: 400, poiseBreaks: 4, deaths: 1 }) },
      { id: 'c', stats: stats({ damageDealt: 300, revives: 2, deaths: 1 }) },
      { id: 'd', stats: stats({ damageDealt: 200, kills: 9 }) },
    ];
    const awards = allocateAwards(players);
    expect(awards.size).toBe(4);
    expect(new Set(awards.values()).size).toBe(4);
    expect(awards.get('a')).toBe('heavy-hitter');
    expect(awards.get('b')).toBe('poise-breaker');
    expect(awards.get('c')).toBe('clutch-medic');
    expect(awards.get('d')).toBe('untouchable');
    expect([...allocateAwards([...players].reverse())]).toEqual([...awards]);
  });

  it('flags implausible room times and DPS from tuning', () => {
    expect(anomalyFlags([0, R.anomaly.minPlausibleRoomMs], 60_000, [{ stats: stats({}) }])).toBeNull();
    expect(anomalyFlags([R.anomaly.minPlausibleRoomMs - 1], 60_000, [{ stats: stats({}) }])).toEqual(['fast-room']);
    const dps = stats({ damageDealt: (R.anomaly.maxPlausibleDps + 1) * 60 });
    expect(anomalyFlags([], 60_000, [{ stats: dps }])).toEqual(['dps-ceiling']);
  });
});

describe('dungeon run results & payouts (#130)', () => {
  const KEY = 'dungeon:sunken-crypt:scoring-test';
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;
  afterEach(async () => {
    clearDungeonArena(KEY);
    await server?.close();
    server = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  function boot(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-scoring-'));
    const dbFile = path.join(tmpDir, 'scoring.sqlite');
    const config: AppConfig = {
      port: 0,
      host: '127.0.0.1',
      publicBaseUrl: 'http://localhost:3000',
      sessionSecret: DEFAULT_DEV_SESSION_SECRET,
      databasePath: dbFile,
      discordClientId: '',
      discordClientSecret: '',
      discordRedirectUri: 'http://localhost:3000/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile });
    return server;
  }

  function wipeRun(unranked = false): DungeonRunResult[] {
    return startWipedRun(unranked).results;
  }

  function wipe(engine: CombatEngine): void {
    const run = engine.dungeonRun!;
    jumpToKind(run, 'combat', 0);
    run.livesRemaining = 0;
    const internals = engine as unknown as {
      players: Map<string, unknown>;
      applyDamageToPlayer(t: unknown, p: unknown, d: number, c: undefined, now: number): boolean;
    };
    internals.applyDamageToPlayer(internals.players.get('c1'), { connectionId: 'c1', userId: 'u1', x: 600, y: 450 }, 99_999, undefined, 100);
    engine.tick(16, 116);
  }

  function startWipedRun(unranked: boolean): { engine: CombatEngine; results: DungeonRunResult[] } {
    const results: DungeonRunResult[] = [];
    const positions = [{ connectionId: 'c1', userId: 'u1', username: 'Solo', x: 600, y: 450, facing: 'down' as const }];
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-SCORE1', unranked },
      getHumanPositions: () => positions,
      moveHuman: () => {},
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
      onDungeonRunEnded: (r) => results.push(r),
    });
    engine.addPlayer('c1', 'u1');
    wipe(engine);
    engine.abandonRun();
    return { engine, results };
  }

  it('Run Again / Replay Seed restart from the summary in place; a replay is recorded unranked (#131)', () => {
    const { engine, results } = startWipedRun(false);
    const seed = engine.dungeonRun!.generated.spec.seed;
    expect(engine.restartRun(true)).toBe(true);
    expect(engine.dungeonRun!.lifecycle).toBe('INTRO');
    expect(engine.dungeonRun!.generated.spec.seed).toBe(seed);
    expect(engine.getSnapshot().players[0]).toMatchObject({ fainted: false });
    expect(engine.restartRun(false)).toBe(false); // only from SUMMARY
    wipe(engine);
    expect(results.at(-1)!.record).toMatchObject({ seed, isUnranked: true, outcome: 'DEFEAT' });
    expect(engine.restartRun(false)).toBe(true);
    expect(engine.dungeonRun!.generated.spec.seed).not.toBe(seed);
  });

  it('ends once with a run record and player rows; an abandon after the end adds nothing', () => {
    const results = wipeRun();
    expect(results).toHaveLength(1);
    const [result] = results;
    expect(result!.record.outcome).toBe('DEFEAT');
    expect(result!.record.rank).toBeNull();
    expect(result!.record.wipeRoomIndex).toBe(nodeOfKind(generateDungeon({ seed: 'CRYPT-SCORE1', generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt', difficulty: 'normal' }), 'combat').row);
    expect(result!.players).toEqual([expect.objectContaining({ accountId: 'u1', deaths: 1 })]);

    const srv = boot();
    srv.profiles.recordDungeonRun(result!.record, result!.players);
    expect(srv.profiles.getDungeonRunSpec(result!.record.runId)?.seed).toBe('CRYPT-SCORE1');
  });

  it('a ranked clear pays base x difficulty x rank bonus plus clear mastery XP; an unranked run pays nothing', () => {
    const srv = boot();
    const settle = (srv.roomManager as unknown as { options: { onDungeonRunEnded: (r: DungeonRunResult) => void } })
      .options.onDungeonRunEnded;
    const victory = (runId: string, isUnranked: boolean): DungeonRunResult => ({
      record: {
        runId,
        seed: 'CRYPT-SCORE2',
        generatorVersion: 1,
        dungeonId: 'sunken-crypt',
        difficulty: 'normal',
        outcome: 'VICTORY',
        rank: 'S',
        score: R.scoring.rankS,
        activeElapsedMs: 300_000,
        partySizePeak: 1,
        roomsCleared: 6,
        wipeRoomIndex: null,
        roomClearTimesMs: [1, 2, 3, 0, 4, 5],
        isUnranked,
        godModeUsed: false,
        anomalyFlags: null,
        createdAt: Date.now(),
      },
      players: [],
      presentAccountIds: ['payout-user'],
      stanceByAccount: { 'payout-user': 'lantern-blade' },
    });

    settle(victory('run-unranked', true));
    expect(srv.profiles.getEconomy('payout-user').sunbeams).toBe(STARTING_SUNBEAMS);
    expect(srv.profiles.getDungeonRunSpec('run-unranked')).toBeTruthy();

    const xpBefore = srv.profiles.getCombatProgress('payout-user').masteryXp['lantern-blade'] ?? 0;
    settle(victory('run-ranked', false));
    const pay = Math.round(
      DUNGEON_DEFS['sunken-crypt'].clearSunbeams * DIFFICULTY_MODIFIERS.normal.rewardSunbeamsMult * rankPayoutMult('S')
    );
    expect(srv.profiles.getEconomy('payout-user').sunbeams).toBe(STARTING_SUNBEAMS + pay);
    expect(srv.profiles.getCombatProgress('payout-user').masteryXp['lantern-blade']).toBe(
      xpBefore + R.scoring.clearMasteryXp
    );
  });
});
