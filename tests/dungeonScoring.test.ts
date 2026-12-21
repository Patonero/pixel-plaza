import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import { CombatEngine, type DungeonRunResult } from '../server/combatEngine.js';
import { DEFAULT_DEV_SESSION_SECRET, type AppConfig } from '../server/config.js';
import type { PlayerRunStats } from '../server/dungeonRun.js';
import { allocateAwards, anomalyFlags, pathParMs, rankForScore, rankPayoutMult, scoreRun } from '../server/dungeonScoring.js';
import { DIFFICULTY_MODIFIERS, DUNGEON_DEFS } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, generateDungeon } from '../shared/dungeonGenerator.js';
import { MAP_ROWS, type RoomKind } from '../shared/dungeons.js';
import { jumpToKind, nodeOfKind, rowOf } from './runHelpers.js';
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
  lowestHpPct: 1,
  ...s,
});

describe('dungeon scoring (#130)', () => {
  it('rank means something on every path: a clean clear at the target time (par / 1.2) is not S, a much faster one is (#155, #165)', () => {
    for (const seed of ['CRYPT-7K4M9P', 'CRYPT-SCORE1', 'CRYPT-22AB34']) {
      const g = generateDungeon({ seed, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt', difficulty: 'normal' });
      for (const col of [0, 1]) {
        const kinds = MAP_ROWS.map((_, row) => {
          const nodes = g.nodes.filter((n) => n.row === row);
          return (nodes[col] ?? nodes[0]!).kind;
        });
        const par = pathParMs(kinds);
        const target = par / 1.2;
        expect(rankForScore(scoreRun(par, target, 0)), `${seed} col ${col}`).not.toBe('S');
        expect(rankForScore(scoreRun(par, target * 0.7, 0)), `${seed} col ${col}`).toBe('S');
      }
    }
  });

  it('par is the sum of the node-kind pars, so different paths get different par (#165)', () => {
    const a: RoomKind[] = ['intro', 'combat', 'twist', 'rest', 'boss'];
    const b: RoomKind[] = ['intro', 'treasure', 'event', 'rest', 'boss'];
    expect(pathParMs(a)).toBe(a.reduce((n, k) => n + R.nodeParMs[k], 0));
    expect(pathParMs(a)).not.toBe(pathParMs(b));
  });

  it('scores from tuning: base + share of par saved + objective points − deaths, then S/A/B/C thresholds', () => {
    const par = pathParMs(['intro', 'combat', 'elite', 'boss']);
    expect(scoreRun(par, par / 2, 2)).toBe(Math.round(R.scoring.baseClearPoints + 0.5 * R.scoring.timeBonusMaxPoints - 2 * R.scoring.deathPenalty));
    expect(scoreRun(par, par + 60_000, 0)).toBe(R.scoring.baseClearPoints);
    // Objective points (elite beaten, secret found) add straight to the score
    const pts = R.scoring.bonusObjectivePoints.elite + R.scoring.secretPoints;
    expect(scoreRun(par, par + 60_000, 0, pts)).toBe(R.scoring.baseClearPoints + pts);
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
    const min = R.anomaly.minPlausibleRoomMs;
    expect(anomalyFlags([0, min.combat], ['rest', 'combat'], 60_000, [{ stats: stats({}) }])).toBeNull();
    expect(anomalyFlags([min.combat - 1], ['combat'], 60_000, [{ stats: stats({}) }])).toEqual(['fast-room']);
    // Chest and shrine have no fight to time: exempt like rest (#165)
    expect(min.treasure).toBe(0);
    expect(anomalyFlags([1, 1], ['treasure', 'event'], 60_000, [{ stats: stats({}) }])).toBeNull();
    const dps = stats({ damageDealt: (R.anomaly.maxPlausibleDps + 1) * 60 });
    expect(anomalyFlags([], [], 60_000, [{ stats: dps }])).toEqual(['dps-ceiling']);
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
    // #204: both weapons, the death's room and source, and enter/clear/exit per walked node
    const [p] = result!.players;
    expect(p!.weapons).toHaveLength(2);
    expect(p!.deathLog).toEqual([{ room: result!.record.wipeRoomIndex, kind: 'combat', source: 'hazard' }]);
    const times = result!.record.nodeTimesMs!;
    expect(times).toHaveLength(result!.record.path.length);
    expect(times.at(-1)).toMatchObject({ clearMs: null, exitMs: expect.any(Number) });
    // #225: damage taken, lowest HP and what each node held
    expect(p!.damageTaken).toBeGreaterThan(0);
    expect(p!.lowestHpPct).toBe(0);
    const contents = result!.record.nodeContents!;
    expect(contents).toHaveLength(result!.record.path.length);
    const g = generateDungeon({ seed: 'CRYPT-SCORE1', generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt', difficulty: 'normal' });
    const node = g.nodes.find((n) => n.id === result!.record.path.at(-1)!.id)!;
    expect(contents.at(-1)).toEqual({ encounterId: node.encounterId, eventId: node.roomEventId, mutatorId: node.mutatorId, affixes: [] });

    const srv = boot();
    srv.profiles.recordDungeonRun(result!.record, result!.players);
    expect(srv.profiles.getDungeonRunSpec(result!.record.runId)?.seed).toBe('CRYPT-SCORE1');
  });

  it('records buffs and both weapons of a player who left; Poise Breaker counts boss and elite staggers only (#204)', () => {
    const results: DungeonRunResult[] = [];
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-SCORE1' },
      getHumanPositions: () => [{ connectionId: 'c1', userId: 'u1', username: 'Solo', x: 600, y: 450, facing: 'down' as const }],
      moveHuman: () => {},
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
      onDungeonRunEnded: (r) => results.push(r),
    });
    engine.addPlayer('c1', 'u1');
    const run = engine.dungeonRun!;
    jumpToKind(run, 'combat', 0);
    run.players.get('u1')!.buffs['keen-edge'] = 1;
    const internals = engine as unknown as { breakEnemyPoise(e: unknown, now: number): void };
    for (const kind of ['critter', 'miniboss', 'boss'] as const) {
      internals.breakEnemyPoise({ id: kind, def: { kind }, lastHitBy: 'u1', x: 0, y: 0, stunUntil: 0, nextCastAt: 0 }, 100);
    }
    const weapons = (engine as unknown as { players: Map<string, { loadout: { build: { weapons: string[] } } }> }).players.get('c1')!
      .loadout.build.weapons;
    run.jumpToRoom(rowOf('rest'), 200); // rest opens cleared on entry
    engine.removePlayer('c1');
    engine.abandonRun();
    expect(results[0]!.players[0]).toMatchObject({ weapons, buffs: { 'keen-edge': 1 }, poiseBreaks: 2 });
    const [combat, rest] = results[0]!.record.nodeTimesMs!.slice(-2);
    expect(combat!.exitMs).toBe(rest!.enterMs);
    expect(rest).toMatchObject({ clearMs: rest!.enterMs, exitMs: expect.any(Number) });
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
