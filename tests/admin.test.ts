import fs from 'node:fs';
import { MAP_ROWS } from '../shared/dungeons.js';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import { SESSION_COOKIE_NAME, signSession } from '../server/session.js';
import { WS_CLOSE_SIGNED_OUT, parseSlashCommand, type AuthUser, type ServerMessage } from '../shared/protocol.js';
import { CombatEngine, type DungeonRunResult } from '../server/combatEngine.js';
import type { DungeonRunRecord } from '../server/db.js';
import { GENERATOR_VERSION, arenaUse, createDungeonSeed, generateDungeon, pinToTemplate } from '../shared/dungeonGenerator.js';
import { STARTING_SUNBEAMS } from '../shared/economy.js';
import { DUNGEON_ARENA_IDS, clearDungeonArena } from '../shared/world.js';

const SECRET = 'admin-test-secret-0123456789';
const user = (id: string, username: string): AuthUser => ({
  id,
  username,
  provider: 'discord',
  discordAvatarUrl: null,
  avatarId: 'cosmo',
  avatarCustom: null,
  statusText: null,
  nameColor: 'default',
});
const ADMIN = user('discord-admin-1', 'Keeper');
const PLAYER = user('discord-player-2', 'Bramble_50%');

describe('Obs-B: admin API', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function boot(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-admin-'));
    const dbFile = path.join(tmpDir, 'admin.sqlite');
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
    for (const u of [ADMIN, PLAYER]) {
      server.profiles.upsertProfile({
        userId: u.id,
        provider: 'discord',
        username: u.username,
        avatarId: 'cosmo',
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      });
    }
    return server;
  }

  afterEach(async () => {
    if (server) await server.close();
    server = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  const as = (u: AuthUser | null) =>
    u ? { Cookie: `${SESSION_COOKIE_NAME}=${signSession(u, SECRET)}` } : ({} as Record<string, string>);
  const get = (srv: PlazaServerInstance, url: string, u: AuthUser | null) =>
    srv.app.request(url, { headers: as(u) });

  it('blocks signed-out and non-admin users from every admin route', async () => {
    const srv = boot();
    const routes = ['/api/admin/status', '/api/admin/stats', '/api/admin/feedback', '/api/admin/players?q=a', `/api/admin/players/${PLAYER.id}`];
    for (const route of routes) {
      expect((await get(srv, route, null)).status).toBe(401);
      expect((await get(srv, route, PLAYER)).status).toBe(403);
    }
    const resolve = await srv.app.request('/api/admin/feedback/x/resolve', {
      method: 'POST',
      headers: { ...as(PLAYER), 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolved: true }),
    });
    expect(resolve.status).toBe(403);

    // /me tells a non-admin their own id so the owner can allowlist it
    const me = (await (await get(srv, '/api/admin/me', PLAYER)).json()) as { userId: string; admin: boolean };
    expect(me).toMatchObject({ userId: PLAYER.id, admin: false });
    expect(((await (await get(srv, '/api/admin/me', ADMIN)).json()) as { admin: boolean }).admin).toBe(true);
  });

  it('serves status with release, rooms, ticks and recent errors', async () => {
    const srv = boot();
    await srv.app.request('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'error', message: 'Status probe' }),
    });
    const res = await get(srv, '/api/admin/status', ADMIN);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const status = (await res.json()) as {
      version: string;
      ticks: Array<{ kind: string }>;
      errors: { client: number; recent: Array<{ message: string; origin: string; count: number }> };
    };
    expect(status.version).toBe('v1.0.0');
    expect(status.ticks.map((t) => t.kind)).toEqual(['social', 'combat']);
    expect(status.errors.client).toBe(1);
    expect(status.errors.recent[0]).toMatchObject({ message: 'Status probe', origin: 'client', count: 1 });
  });

  it('lists feedback and persists resolve / reopen', async () => {
    const srv = boot();
    const saved = srv.profiles.saveFeedback({
      userId: PLAYER.id,
      username: PLAYER.username,
      roomId: 'sunbeam-plaza',
      category: 'bug',
      message: 'Fountain sparkles stuck',
    });
    const post = (resolved: unknown, id = saved.id) =>
      srv.app.request(`/api/admin/feedback/${id}/resolve`, {
        method: 'POST',
        headers: { ...as(ADMIN), 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolved }),
      });

    expect((await post(true)).status).toBe(200);
    let list = (await (await get(srv, '/api/admin/feedback', ADMIN)).json()) as {
      feedback: Array<{ id: string; resolvedAt: number | null }>;
    };
    expect(list.feedback[0].resolvedAt).toBeGreaterThan(0);

    expect((await post(false)).status).toBe(200);
    list = (await (await get(srv, '/api/admin/feedback', ADMIN)).json()) as typeof list;
    expect(list.feedback[0].resolvedAt).toBeNull();

    expect((await post('yes')).status).toBe(400);
    expect((await post(true, 'missing-id')).status).toBe(404);
  });

  it('finds players by name or id, escapes LIKE wildcards, and returns details', async () => {
    const srv = boot();
    srv.profiles.touchLastSeen(PLAYER.id, 1_700_000_000_000);
    srv.profiles.saveFeedback({
      userId: PLAYER.id,
      username: PLAYER.username,
      roomId: 'sunbeam-plaza',
      category: 'idea',
      message: 'More lanterns',
    });

    const search = async (q: string) =>
      ((await (await get(srv, `/api/admin/players?q=${encodeURIComponent(q)}`, ADMIN)).json()) as {
        players: Array<{ userId: string; lastSeenAt: number | null }>;
      }).players;
    expect((await search('bram')).map((p) => p.userId)).toEqual([PLAYER.id]);
    expect((await search(ADMIN.id)).map((p) => p.userId)).toEqual([ADMIN.id]);
    expect((await search('50%')).map((p) => p.userId)).toEqual([PLAYER.id]);
    expect(await search('K__per')).toEqual([]); // _ is literal, so 'Keeper' must not match
    expect((await search('bram'))[0].lastSeenAt).toBe(1_700_000_000_000);

    const detail = (await (await get(srv, `/api/admin/players/${PLAYER.id}`, ADMIN)).json()) as {
      profile: { username: string };
      onlineRoom: string | null;
      economy: { sunbeams: number };
      feedback: Array<{ message: string }>;
    };
    expect(detail.profile.username).toBe(PLAYER.username);
    expect(detail.onlineRoom).toBeNull();
    expect(typeof detail.economy.sunbeams).toBe('number');
    expect(detail.feedback.map((f) => f.message)).toEqual(['More lanterns']);

    expect((await get(srv, '/api/admin/players/discord-nobody', ADMIN)).status).toBe(404);
  });

  it('stats tab: a guest login and a session show up in today\'s live numbers', async () => {
    const srv = boot();
    const res = await srv.app.request('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Statty' }),
    });
    const guest = ((await res.json()) as { user: AuthUser }).user;
    srv.analytics.track(guest.id, 'session_start');
    const stats = (await (await get(srv, '/api/admin/stats', ADMIN)).json()) as {
      today: { dau: number; newPlayers: number };
      days: unknown[];
    };
    expect(stats.today).toMatchObject({ dau: 1, newPlayers: 1 });
    expect(Array.isArray(stats.days)).toBe(true);
  });

  it('kick revokes cookies and closes the socket; ban refuses every cookie until unban', async () => {
    const srv = boot();
    const cookieFor = (u: AuthUser) => ({
      Cookie: `${SESSION_COOKIE_NAME}=${signSession(u, SECRET, Math.max(0, srv.profiles.getSessionVersion(u.id)))}`,
    });
    const signedIn = async (headers: Record<string, string>) =>
      (await srv.app.request('/api/admin/me', { headers })).status === 200;
    const act = (action: string, actor: AuthUser, body: unknown = {}) =>
      srv.app.request(`/api/admin/players/${PLAYER.id}/${action}`, {
        method: 'POST',
        headers: { ...as(actor), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    expect((await act('kick', PLAYER)).status).toBe(403);
    expect((await act('ban', PLAYER, { banned: true })).status).toBe(403);

    await new Promise<void>((r) => srv.httpServer.listen(0, '127.0.0.1', r));
    const port = (srv.httpServer.address() as { port: number }).port;
    const before = cookieFor(PLAYER);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: before });
    await new Promise((r) => ws.once('message', r));
    const closed = new Promise<number>((r) => ws.on('close', (code) => r(code)));

    expect((await act('kick', ADMIN)).status).toBe(200);
    expect(await closed).toBe(WS_CLOSE_SIGNED_OUT);
    expect(await signedIn(before)).toBe(false);
    expect(await signedIn(cookieFor(PLAYER))).toBe(true); // can sign in again

    const preBan = cookieFor(PLAYER);
    expect((await act('ban', ADMIN, { banned: true })).status).toBe(200);
    expect(await signedIn(preBan)).toBe(false);
    expect(await signedIn(cookieFor(PLAYER))).toBe(false);
    const detail = (await (await get(srv, `/api/admin/players/${PLAYER.id}`, ADMIN)).json()) as { bannedAt: number | null };
    expect(detail.bannedAt).toEqual(expect.any(Number));

    expect((await act('ban', ADMIN, { banned: false })).status).toBe(200);
    expect(await signedIn(preBan)).toBe(false); // unban does not revive old cookies
    expect(await signedIn(cookieFor(PLAYER))).toBe(true);

    const self = await srv.app.request(`/api/admin/players/${ADMIN.id}/ban`, {
      method: 'POST',
      headers: { ...as(ADMIN), 'Content-Type': 'application/json' },
      body: JSON.stringify({ banned: true }),
    });
    expect(self.status).toBe(400);
  });
  // --- #132 dungeon admin: clone, metrics, god mode ---
  const runRecord = (runId: string, over: Partial<DungeonRunRecord> = {}): DungeonRunRecord => ({
    runId,
    seed: createDungeonSeed('sunken-crypt'),
    generatorVersion: GENERATOR_VERSION,
    dungeonId: 'sunken-crypt',
    difficulty: 'normal',
    outcome: 'VICTORY',
    rank: 'A',
    score: 1100,
    activeElapsedMs: 600_000,
    partySizePeak: 1,
    roomsCleared: 6,
    wipeRoomIndex: null,
    roomClearTimesMs: [20_000, 60_000, 50_000, 0, 70_000, 90_000],
    isUnranked: false,
    godModeUsed: false,
    anomalyFlags: null,
    createdAt: Date.now(),
    ...over,
  });

  it('rejects non-admins on the dungeon routes and on the dungeon_admin_cmd socket message', async () => {
    const srv = boot();
    expect((await get(srv, '/api/admin/dungeons', PLAYER)).status).toBe(403);
    const clone = await srv.app.request('/api/admin/dungeons/clone', {
      method: 'POST',
      headers: { ...as(PLAYER), 'Content-Type': 'application/json' },
      body: JSON.stringify({ seed: 'CRYPT-AAAAAA' }),
    });
    expect(clone.status).toBe(403);

    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(PLAYER, (m) => inbox.push(m));
    srv.roomManager.handleClientRawMessage(conn, JSON.stringify({ type: 'dungeon_admin_cmd', cmd: 'toggle_invuln' }));
    expect(inbox.some((m) => m.type === 'admin_result')).toBe(false);
    expect(inbox).toContainEqual({ type: 'error', message: 'Forbidden' });
    expect(parseSlashCommand('/admin warp_room 3')).toEqual({ kind: 'admin', cmd: 'warp_room', arg: '3' });
    expect(parseSlashCommand('/admin nope')).toMatchObject({ kind: 'error' });
  });

  it('clones a stored run into a private unranked instance on the same spec, and reports metrics', async () => {
    const srv = boot();
    const record = runRecord('run-to-clone');
    srv.profiles.recordDungeonRun(record, []);
    srv.profiles.recordDungeonRun(runRecord('run-wipe', { outcome: 'DEFEAT', rank: null, wipeRoomIndex: 4, roomsCleared: 4 }), []);
    srv.profiles.recordDungeonRun(runRecord('run-god', { isUnranked: true, godModeUsed: true, anomalyFlags: ['fast-room'] }), []);

    const post = (body: unknown) =>
      srv.app.request('/api/admin/dungeons/clone', {
        method: 'POST',
        headers: { ...as(ADMIN), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await post({ runId: 'run-to-clone' })).status).toBe(409); // admin not in game

    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(ADMIN, (m) => inbox.push(m));
    const res = await post({ runId: 'run-to-clone' });
    expect(res.status).toBe(200);
    const { instanceId } = (await res.json()) as { instanceId: string };
    try {
      const run = srv.roomManager.getRoom(instanceId).combat!.dungeonRun!;
      expect(run.generated.spec).toEqual({
        seed: record.seed,
        generatorVersion: record.generatorVersion,
        dungeonId: record.dungeonId,
        difficulty: record.difficulty,
      });
      expect(srv.roomManager.getRoom(instanceId).getHumanCount()).toBe(1);

      srv.roomManager.handleClientRawMessage(conn, JSON.stringify({ type: 'dungeon_admin_cmd', cmd: 'warp_room', arg: '5' }));
      expect(inbox).toContainEqual({ type: 'admin_result', text: `Room 5/${MAP_ROWS.length}` });
      expect(run.currentRoomIndex).toBe(4);
      expect((await post({ seed: 'NOPE' })).status).toBe(400);
      expect((await post({ runId: 'missing' })).status).toBe(404);
    } finally {
      clearDungeonArena(instanceId);
    }

    const metrics = (await (await get(srv, '/api/admin/dungeons?days=7', ADMIN)).json()) as {
      rows: Array<{ runs: number; victories: number; defeats: number; avgClearMs: number; wipesByKind: Record<string, number> }>;
      recent: Array<{ runId: string; isUnranked: boolean; rooms: Array<{ ms: number; wiped: boolean }> }>;
      anomalies: Array<{ runId: string; flags: string[] }>;
    };
    // The god-mode run is unranked: it stays out of the health rows, but its anomaly is listed
    expect(metrics.rows).toEqual([
      expect.objectContaining({ runs: 2, victories: 1, defeats: 1, avgClearMs: record.activeElapsedMs }),
    ]);
    expect(new Set(metrics.recent.map((r) => r.runId))).toEqual(new Set(['run-to-clone', 'run-wipe', 'run-god']));
    expect(metrics.recent.find((r) => r.runId === 'run-god')!.isUnranked).toBe(true);
    expect(metrics.recent.find((r) => r.runId === 'run-wipe')!.rooms.findIndex((r) => r.wiped)).toBe(4);
    expect(metrics.anomalies).toEqual([expect.objectContaining({ runId: 'run-god', flags: ['fast-room'] })]);
  });

  it('play room pins a one-node run on any arena (#252)', async () => {
    for (const arenaId of DUNGEON_ARENA_IDS) {
      const use = arenaUse(arenaId)!;
      const g = pinToTemplate(generateDungeon({ seed: createDungeonSeed(use.dungeonId), generatorVersion: GENERATOR_VERSION, dungeonId: use.dungeonId, difficulty: 'normal' }), arenaId);
      expect(g.nodes).toHaveLength(1);
      expect(g.nodes[0]).toMatchObject({ templateId: arenaId, next: [] });
      expect(use.kinds).toContain(g.nodes[0]!.kind);
      expect(g.entryId === g.bossId && g.entryId === g.nodes[0]!.id).toBe(true);
    }

    const srv = boot();
    const play = (roomId: string, u = ADMIN) => srv.app.request(`/api/admin/maps/${roomId}/play`, { method: 'POST', headers: as(u) });
    expect((await play('crypt-elite', PLAYER)).status).toBe(403);
    expect((await play('sunbeam-plaza')).status).toBe(404);
    expect((await play('crypt-elite')).status).toBe(409); // admin not in game
    const conn = srv.roomManager.addPlayer(ADMIN, () => {});
    const res = await play('crypt-rest');
    expect(res.status).toBe(200);
    const { instanceId } = (await res.json()) as { instanceId: string };
    try {
      const run = srv.roomManager.getRoom(instanceId).combat!.dungeonRun!;
      expect(run.generated.nodes.map((n) => n.templateId)).toEqual(['crypt-rest']);
      expect(srv.roomManager.getRoom(instanceId).getHumanCount()).toBe(1);
      // Clearing the one room ends the run (a rest room clears on entry)
      const engine = srv.roomManager.getRoom(instanceId).combat!;
      let t = Date.now();
      run.jumpToNode(run.generated.entryId, t);
      for (let i = 0; i < 200 && run.lifecycle !== 'SUMMARY'; i++) {
        srv.roomManager.handleClientRawMessage(conn, JSON.stringify({ type: 'dungeon_admin_cmd', cmd: 'clear_room' }));
        engine.tick((t += 500));
      }
      expect(run.lifecycle).toBe('SUMMARY');
    } finally {
      clearDungeonArena(instanceId);
    }
  });

  it('any god-mode command makes the run unranked and stops its payout', () => {
    const srv = boot();
    const KEY = 'dungeon:sunken-crypt:god-test';
    const pos = { connectionId: 'c1', userId: PLAYER.id, username: 'Hero', x: 600, y: 450, facing: 'down' as const };
    const results: DungeonRunResult[] = [];
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: createDungeonSeed('sunken-crypt') },
      getHumanPositions: () => [pos],
      moveHuman: () => {},
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
      onDungeonRunEnded: (r) => results.push(r),
    });
    try {
      engine.addPlayer('c1', PLAYER.id);
      expect(engine.adminCommand('c1', 'warp_room', '5')).toBe(`Room 5/${MAP_ROWS.length}`);
      engine.dungeonRun!.wipe();
      expect(results).toHaveLength(1);
      expect(results[0]!.record).toMatchObject({ outcome: 'DEFEAT', isUnranked: true, godModeUsed: true });

      const settle = (srv.roomManager as unknown as { options: { onDungeonRunEnded: (r: DungeonRunResult) => void } }).options
        .onDungeonRunEnded;
      // Same rooms cleared on both, so only the god-mode flag differs
      const godRun = { ...results[0]!, record: { ...results[0]!.record, roomsCleared: 4 } };
      settle(godRun);
      expect(srv.profiles.getEconomy(PLAYER.id).sunbeams).toBe(STARTING_SUNBEAMS);
      settle({ ...godRun, record: { ...godRun.record, runId: 'ranked-twin', isUnranked: false, godModeUsed: false } });
      expect(srv.profiles.getEconomy(PLAYER.id).sunbeams).toBeGreaterThan(STARTING_SUNBEAMS);
    } finally {
      clearDungeonArena(KEY);
    }
  });
});
