import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { Analytics, utcDay } from '../server/analytics.js';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import { CombatEngine, DEEPWAYS_RECORD_KEY, type DungeonRunResult } from '../server/combatEngine.js';
import { RoomManager, type PlayerActionEvent } from '../server/room.js';
import { SESSION_COOKIE_NAME, signSession } from '../server/session.js';
import type { KeywordTriple } from '../shared/keywords.js';
import type { AuthUser } from '../shared/protocol.js';
import { clearDungeonArena, getDungeonExitSpawn } from '../shared/world.js';

// #391: mode comparison stats (route vs Deepways)
const TRIPLE: KeywordTriple = ['ember', 'hollow', 'shallow'];
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-20T12:00:00Z');

const runEnd = (mode: string, runId: string, outcome: string, durationMs: number) => ({ mode, runId, outcome, durationMs, deaths: 0, quitAt: null });

describe('modeStats (#391)', () => {
  it('splits runs per mode: runs, median, clears, quits, repeat players, window', () => {
    let now = NOW;
    const analytics = new Analytics(new DatabaseSync(':memory:'), () => now);
    // Old run: out of the 7-day window
    now = NOW - 10 * DAY;
    analytics.track('u1', 'run_end', runEnd('deepways', 'old', 'VICTORY', 1_000));
    now = NOW;
    // A party run: two rows, one run
    analytics.track('u1', 'run_end', runEnd('deepways', 'a', 'VICTORY', 60_000));
    analytics.track('u2', 'run_end', runEnd('deepways', 'a', 'VICTORY', 60_000));
    analytics.track('u1', 'run_end', runEnd('deepways', 'b', 'ABANDONED', 120_000));
    analytics.track('u1', 'run_end', runEnd('deepways', 'c', 'DEFEAT', 240_000));
    analytics.track('u3', 'run_end', runEnd('route', 'r', 'VICTORY', 30_000));

    const d7 = analytics.modeStats(NOW - 7 * DAY);
    expect(d7.deepways).toEqual({ runs: 3, medianSec: 120, clears: 1, quits: 1, players: 2, repeatPlayers: 1 });
    expect(d7.route).toEqual({ runs: 1, medianSec: 30, clears: 1, quits: 0, players: 1, repeatPlayers: 0 });
    expect(analytics.modeStats(NOW - 30 * DAY).deepways.runs).toBe(4);
  });
});

describe('floor reached hook (#391)', () => {
  const KEY = 'dungeon:sunken-crypt:dw-stats';
  afterEach(() => clearDungeonArena(KEY));

  it('fires on a new floor only, never on a door move or the entry', () => {
    const floors: Array<[string[], number]> = [];
    const pos = { connectionId: 'c1', userId: 'u1', username: 'P1', x: 600, y: 500, facing: 'down' as const };
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', mode: 'deepways', keywords: TRIPLE, unranked: true },
      getHumanPositions: () => [pos],
      moveHuman: (_id, x, y) => Object.assign(pos, { x, y }),
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
      onRunFloor: (ids, floor) => floors.push([ids, floor]),
    });
    engine.addPlayer('c1', 'u1');
    const run = engine.dungeonRun!;
    const dw = run.deepway!;
    run.jumpToNode(dw.entryId, 1_000);
    run.jumpToNode(dw.floors[0]!.rooms[1]!.id, 2_000);
    expect(floors).toEqual([]);
    run.jumpToNode(dw.floors[1]!.startId, 3_000);
    expect(floors).toEqual([[['u1'], 2]]);
  });
});

describe('Deepways entry is mode-tagged (#391)', () => {
  let manager: RoomManager | null = null;
  afterEach(() => manager?.stopAll());

  it('dungeon_enter from a Deepways entry carries mode deepways', () => {
    const actions: PlayerActionEvent[] = [];
    manager = new RoomManager({ enableNpcLoop: false, isProduction: false, deepways: 'on', onPlayerAction: (_u, a) => actions.push(a) });
    const user: AuthUser = { id: 'discord-dw-stats', username: 'Delve', provider: 'discord', discordAvatarUrl: null, avatarId: 'cosmo', avatarCustom: null, statusText: '', nameColor: 'amber' };
    const id = manager.addPlayer(user, () => {});
    manager.switchRoom(id, 'lantern-grove', getDungeonExitSpawn());
    manager.enterDeepway(id, TRIPLE, true);
    expect(actions.filter((a) => a.kind === 'dungeon_enter')).toEqual([
      { kind: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: expect.any(String), mode: 'deepways' },
    ]);
  });
});

describe('server analytics and admin endpoint (#391)', () => {
  const SECRET = 'deepways-stats-secret-0123456789';
  const ADMIN: AuthUser = { id: 'discord-admin-dw', username: 'Keeper', provider: 'discord', discordAvatarUrl: null, avatarId: 'cosmo', avatarCustom: null, statusText: null, nameColor: 'default' };
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  afterEach(async () => {
    if (server) await server.close();
    server = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  function boot(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-dwstats-'));
    const dbFile = path.join(tmpDir, 'stats.sqlite');
    server = createPlazaServer(
      {
        port: 0,
        clientOrigin: 'http://localhost:5173',
        sessionSecret: SECRET,
        databasePath: dbFile,
        discordClientId: '',
        discordClientSecret: '',
        discordRedirectUri: 'http://localhost/cb',
        isDiscordConfigured: false,
        isProduction: false,
        adminUserIds: [ADMIN.id],
        appVersion: 'v1.0.0',
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    return server;
  }

  const result = (dungeonId: string, outcome: 'VICTORY' | 'ABANDONED', runId: string): DungeonRunResult =>
    ({
      record: {
        runId,
        seed: 'x',
        generatorVersion: 1,
        dungeonId,
        difficulty: 'normal',
        outcome,
        rank: null,
        score: 0,
        activeElapsedMs: 90_000,
        partySizePeak: 1,
        roomsCleared: 2,
        wipeRoomIndex: null,
        wipeNodeKind: null,
        path: [
          { id: '0.0', kind: 'start' },
          { id: '1.2', kind: 'combat' },
        ],
        roomClearTimesMs: [],
        nodeTimesMs: [],
        nodeContents: [],
        isUnranked: dungeonId === DEEPWAYS_RECORD_KEY,
        godModeUsed: false,
        anomalyFlags: null,
        createdAt: Date.now(),
      },
      players: [{ accountId: 'u1', weapons: [], buffs: [], damageDealt: 0, kills: 0, deaths: 3, revives: 0, poiseBreaks: 0, damageTaken: 0, lowestHpPct: 100, awardCardId: null }],
      presentAccountIds: [],
      stanceByAccount: {},
    }) as unknown as DungeonRunResult;

  it('Deepways events carry mode, stay out of route stats, and the admin endpoint returns both modes', async () => {
    const srv = boot();
    const opts = (srv.roomManager as unknown as {
      options: { onPlayerAction: (u: string, a: PlayerActionEvent) => void; onDungeonRunEnded: (r: DungeonRunResult) => void };
    }).options;
    opts.onPlayerAction('u1', { kind: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal', mode: 'deepways' });
    opts.onPlayerAction('u1', { kind: 'run_floor', floor: 2 });
    opts.onDungeonRunEnded(result(DEEPWAYS_RECORD_KEY, 'ABANDONED', 'dw-1'));
    opts.onPlayerAction('u1', { kind: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal' });
    opts.onDungeonRunEnded(result('sunken-crypt', 'VICTORY', 'route-1'));
    srv.analytics.flush();

    const events = (srv.profiles.sqlite.prepare('SELECT type, props FROM events ORDER BY id').all() as Array<{ type: string; props: string | null }>)
      .filter((e) => e.type.startsWith('run_') || e.type.startsWith('dungeon_'))
      .map((e) => ({ type: e.type, ...(e.props ? JSON.parse(e.props) : {}) }));
    expect(events).toEqual([
      { type: 'run_start', mode: 'deepways', zone: 'sunken-crypt', difficulty: 'normal' },
      { type: 'run_floor', mode: 'deepways', floor: 2 },
      { type: 'run_end', mode: 'deepways', runId: 'dw-1', dungeonId: 'deepways', outcome: 'ABANDONED', durationMs: 90_000, deaths: 3, quitAt: '1.2' },
      { type: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal' },
      { type: 'run_end', mode: 'route', runId: 'route-1', dungeonId: 'sunken-crypt', outcome: 'VICTORY', durationMs: 90_000, deaths: 3, quitAt: null },
    ]);
    // Route rollup: one entry, no Deepways key
    expect(srv.analytics.computeDay(utcDay(Date.now())).dungeons).toEqual({ 'sunken-crypt': { enter: 1, clear: 0, wipe: 0 } });

    const res = await srv.app.request('/api/admin/modes', { headers: { Cookie: `${SESSION_COOKIE_NAME}=${signSession(ADMIN, SECRET)}` } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<'d7' | 'd30', Record<'route' | 'deepways', { runs: number; clears: number; quits: number }>>;
    expect(body.d7.deepways).toMatchObject({ runs: 1, clears: 0, quits: 1 });
    expect(body.d7.route).toMatchObject({ runs: 1, clears: 1, quits: 0 });
    expect(body.d30.deepways.runs).toBe(1);
    expect((await srv.app.request('/api/admin/modes')).status).toBe(401);
  });
});
