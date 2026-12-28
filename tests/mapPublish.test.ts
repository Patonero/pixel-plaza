import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import { baselineHash } from '../server/maps.js';
import { SESSION_COOKIE_NAME, signSession } from '../server/session.js';
import type { AuthUser, ServerMessage } from '../shared/protocol.js';
import { createDungeonSeed } from '../shared/dungeonGenerator.js';
import { ROOM_IDS, getRoomDefinition, isValidRoomId, resolveRoomTemplateId } from '../shared/world.js';
import { openSpot } from './mapRefs.js';
import { getErrandDef } from '../shared/economy.js';

const SECRET = 'map-publish-secret-0123456789';
const user = (id: string, username: string): AuthUser => ({
  id, username, provider: 'discord', discordAvatarUrl: null, avatarId: 'cosmo', avatarCustom: null, statusText: null, nameColor: 'default',
});
const ADMIN = user('discord-admin-maps', 'Mapper');
const PLAYER = user('discord-player-maps', 'Walker');
const ROOM = 'sunbeam-plaza';
type Obj = { id: string; kind: string; x: number; y: number; [k: string]: unknown };
type Map = { id: string; objects: Obj[]; [k: string]: unknown };

describe('live map publishing (#247)', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;
  let dbFile = '';

  function boot(reuse = false): PlazaServerInstance {
    if (!reuse) {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-maps-'));
      dbFile = path.join(tmpDir, 'maps.sqlite');
    }
    server = createPlazaServer(
      {
        port: 0, clientOrigin: 'http://localhost:5173', sessionSecret: SECRET, databasePath: dbFile,
        discordClientId: '', discordClientSecret: '', discordRedirectUri: 'http://localhost/cb',
        isDiscordConfigured: false, isProduction: false, adminUserIds: [ADMIN.id],
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    return server;
  }

  afterEach(async () => {
    if (server) await server.close();
    server = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  const headers = (u: AuthUser | null) => ({
    'Content-Type': 'application/json',
    ...(u ? { Cookie: `${SESSION_COOKIE_NAME}=${signSession(u, SECRET)}` } : {}),
  });
  const getMap = async (srv: PlazaServerInstance) =>
    (await (await srv.app.request(`/api/admin/maps/${ROOM}`, { headers: headers(ADMIN) })).json()) as {
      text: string; liveVersion: number | null; versions: Array<{ version: number; note: string; stale: boolean }>;
    };
  const put = (srv: PlazaServerInstance, map: unknown, u: AuthUser | null = ADMIN, note = 'test') =>
    srv.app.request(`/api/admin/maps/${ROOM}`, { method: 'PUT', headers: headers(u), body: JSON.stringify({ map, note }) });
  const moved = (base: Map, dx: number): Map => ({
    ...base,
    objects: base.objects.map((o) => (o.id === 'sakura-bench' ? { ...o, x: o.x + dx, seatX: (o.seatX as number) + dx } : o)),
  });

  it('only admins read or publish maps', async () => {
    const srv = boot();
    for (const u of [null, PLAYER]) {
      expect((await srv.app.request('/api/admin/maps', { headers: headers(u) })).status).toBe(u ? 403 : 401);
      expect((await put(srv, {}, u)).status).toBe(u ? 403 : 401);
    }
    const huge = await srv.app.request(`/api/admin/maps/${ROOM}`, { method: 'PUT', headers: headers(ADMIN), body: JSON.stringify({ map: 'x'.repeat(600_000) }) });
    expect(huge.status).toBe(413);
    expect((await srv.app.request('/api/admin/maps/../../etc', { method: 'PUT', headers: headers(ADMIN), body: '{}' })).status).toBe(404);
  });

  it('a map editor reaches the map routes and nothing else; only admins grant the role (#255)', async () => {
    const srv = boot();
    srv.profiles.upsertProfile({ userId: PLAYER.id, provider: 'discord', username: PLAYER.username, avatarId: 'cosmo', avatarCustom: null, statusText: null, nameColor: 'default' });
    const grant = (by: AuthUser, editor: boolean) =>
      srv.app.request(`/api/admin/players/${PLAYER.id}/editor`, { method: 'POST', headers: headers(by), body: JSON.stringify({ editor }) });
    const me = async () => (await (await srv.app.request('/api/admin/me', { headers: headers(PLAYER) })).json()) as { admin: boolean; editor: boolean };
    expect((await grant(PLAYER, true)).status).toBe(403);
    expect(await me()).toMatchObject({ admin: false, editor: false });
    expect((await grant(ADMIN, true)).status).toBe(200);
    expect(await me()).toMatchObject({ admin: false, editor: true });

    expect((await srv.app.request('/api/admin/maps', { headers: headers(PLAYER) })).status).toBe(200);
    expect((await srv.app.request('/api/admin/maps-export', { headers: headers(PLAYER) })).status).toBe(200);
    const base = JSON.parse((await getMap(srv)).text) as Map;
    expect((await put(srv, moved(base, 20), PLAYER)).status).toBe(200);
    for (const path of ['/api/admin/status', '/api/admin/players', `/api/admin/players/${PLAYER.id}`, '/api/admin/feedback', '/api/admin/mapsx']) {
      expect((await srv.app.request(path, { headers: headers(PLAYER) })).status, path).toBe(403);
    }
    expect((await grant(PLAYER, false)).status).toBe(403);

    expect((await grant(ADMIN, false)).status).toBe(200);
    expect((await srv.app.request('/api/admin/maps', { headers: headers(PLAYER) })).status).toBe(403);
  });

  it('rejects bad files, a mismatched id and maps that fail lint', async () => {
    const srv = boot();
    const base = JSON.parse((await getMap(srv)).text) as Map;
    const bad = await put(srv, { ...base, objects: 'nope' });
    expect(bad.status).toBe(422);
    expect(((await put(srv, { ...base, id: 'cozy-library' })).status)).toBe(422);
    const fountain = base.objects.find((o) => o.id === 'fountain-basin')!;
    const blocked = { ...base, objects: base.objects.map((o) => (o.kind === 'spawn' ? { ...o, x: fountain.x, y: fountain.y } : o)) };
    const res = await put(srv, blocked);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { errors: string[] }).errors.join()).toMatch(/sunbeam-plaza\/spawn/);
    expect((await getMap(srv)).liveVersion).toBeNull();
  });

  it('publishes live: new version, room swapped, clients told, blocked players moved, history and revert', async () => {
    const srv = boot();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(PLAYER, (m) => inbox.push(m));
    const base = JSON.parse((await getMap(srv)).text) as Map;
    const benchX = getRoomDefinition(ROOM).props.find((p) => p.id === 'sakura-bench')!.x;

    // Move the bench and drop a crate on the player
    const spot = openSpot(ROOM, 60);
    Object.assign(srv.roomManager.getRoom(ROOM).getClient(conn)!.player, spot);
    const crate = { id: 'test-crate', kind: 'obstacle-rect', x: spot.x - 20, y: spot.y - 20, width: 40, height: 40 };
    const v1 = { ...moved(base, -20), objects: [...moved(base, -20).objects, crate] };
    const res = await put(srv, v1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: 1 });
    expect(getRoomDefinition(ROOM).props.find((p) => p.id === 'sakura-bench')!.x).toBe(benchX - 20);
    expect(inbox.some((m) => m.type === 'map_update' && m.map.id === ROOM)).toBe(true);
    const player = srv.roomManager.getRoom(ROOM).getClient(conn)!.player;
    expect(player.x !== spot.x || player.y !== spot.y).toBe(true);

    // New joiners get the override in their welcome
    const late: ServerMessage[] = [];
    srv.roomManager.addPlayer(user('discord-late', 'Late'), (m) => late.push(m));
    const welcome = late.find((m) => m.type === 'welcome');
    expect(welcome?.type === 'welcome' && welcome.mapOverrides?.map((m) => m.id)).toEqual([ROOM]);

    // Publishing the baseline again clears the override; revert brings v1 back as v3
    expect((await put(srv, base)).status).toBe(200);
    expect((await getMap(srv)).liveVersion).toBeNull();
    expect(getRoomDefinition(ROOM).props.find((p) => p.id === 'sakura-bench')!.x).toBe(benchX);
    const rev = await srv.app.request(`/api/admin/maps/${ROOM}/revert`, { method: 'POST', headers: headers(ADMIN), body: JSON.stringify({ version: 1 }) });
    expect(await rev.json()).toEqual({ ok: true, version: 3 });
    const after = await getMap(srv);
    expect(after.liveVersion).toBe(3);
    expect(after.versions.map((v) => [v.version, v.note])).toEqual([[3, 'revert to v1'], [2, 'test'], [1, 'test']]);
    const exported = (await (await srv.app.request('/api/admin/maps-export', { headers: headers(ADMIN) })).json()) as { maps: Record<string, string> };
    expect(Object.keys(exported.maps)).toEqual([ROOM]);
    expect(exported.maps[ROOM]).toBe(after.text);
  });

  it('moves live NPCs and mobs to their new posts (#267)', async () => {
    const srv = boot();
    const grove = srv.roomManager.getRoom('lantern-grove');
    const text = ((await (await srv.app.request('/api/admin/maps/lantern-grove', { headers: headers(ADMIN) })).json()) as { text: string }).text;
    const map = JSON.parse(text) as Map;
    const npc = map.objects.find((o) => o.kind === 'npc')!;
    const mob = map.objects.find((o) => o.kind === 'mob-spawn')!;
    const moved = {
      ...map,
      objects: map.objects
        .map((o) => (o.id === npc.id ? { ...o, x: o.x + 40, waypoints: [] } : o.id === mob.id ? { ...o, x: o.x + 40 } : o))
        .filter((o) => o.id !== 'grove-bramble-thicket'),
    };
    const res = await srv.app.request('/api/admin/maps/lantern-grove', { method: 'PUT', headers: headers(ADMIN), body: JSON.stringify({ map: moved }) });
    expect(res.status).toBe(200);
    expect(grove.getAllPlayers().find((p) => p.id === npc.id)?.x).toBe(npc.x + 40);
    const enemies = grove.combat!.getSnapshot().enemies;
    expect(enemies.find((e) => e.id === mob.id)?.x).toBe(mob.x + 40);
    expect(enemies.some((e) => e.id === 'grove-bramble-thicket')).toBe(false);
  });

  it('a published NPC joins live and chatters; identity edits apply without a restart (#364)', async () => {
    const srv = boot();
    const room = srv.roomManager.getRoom(ROOM);
    const inbox: ServerMessage[] = [];
    room.addPlayer(PLAYER, (m) => inbox.push(m));
    const map = JSON.parse((await getMap(srv)).text) as Map;
    const spot = openSpot(ROOM, 40);
    const added = { id: 'npc-tess', kind: 'npc', ...spot, facing: 'down', waypoints: [], name: 'Tess', avatarId: 'pixel', statusText: 'Gardener', lines: ['Fresh soil today.'], emotes: ['wave'] };
    const next = { ...map, objects: [...map.objects.map((o) => (o.id === 'npc-milo' ? { ...o, name: 'Milo II' } : o)), added] };
    expect((await put(srv, next)).status).toBe(200);
    const joins = inbox.flatMap((m) => (m.type === 'player_join' ? [m.player] : []));
    expect(joins.find((p) => p.id === 'npc-tess')).toMatchObject({ username: 'Tess', avatarId: 'pixel', provider: 'npc', ...spot });
    expect(joins.find((p) => p.id === 'npc-milo')?.username).toBe('Milo II');
    expect(room.getAllPlayers().filter((p) => p.provider === 'npc')).toHaveLength(4);
    // Chatter rotates over all four NPCs, so 4 x 20 ticks reach Tess
    for (let i = 0; i < 80; i += 1) room.tickNpc(0);
    expect(inbox.some((m) => m.type === 'chat' && m.message.playerId === 'npc-tess' && m.message.text === 'Fresh soil today.')).toBe(true);
  });

  it('errands come from the map: an edit applies live, an accepted errand survives, a dropped or renamed id is refused (#365)', async () => {
    const srv = boot();
    const userId = 'discord-errand-keeper';
    srv.profiles.getEconomy(userId);
    expect(srv.profiles.acceptErrand(userId, 'errand-milo-rooftop').ok).toBe(true);
    const map = JSON.parse((await getMap(srv)).text) as Map;
    const withErrand = (f: (e: Record<string, unknown>) => Record<string, unknown> | undefined): Map => ({
      ...map,
      objects: map.objects.map((o) => {
        if (o.id !== 'npc-milo') return o;
        const { errand, ...rest } = o as Obj & { errand: Record<string, unknown> };
        const next = f(errand);
        return next ? { ...rest, errand: next } : rest;
      }),
    });
    expect((await put(srv, withErrand((e) => ({ ...e, title: 'Latte Run' })))).status).toBe(200);
    expect(getErrandDef('errand-milo-rooftop')?.title).toBe('Latte Run');
    expect(srv.profiles.getEconomy(userId).activeErrand?.errandId).toBe('errand-milo-rooftop');
    for (const bad of [withErrand(() => undefined), withErrand((e) => ({ ...e, id: 'errand-milo-latte' }))]) {
      const res = await put(srv, bad);
      expect(res.status).toBe(422);
      expect(JSON.stringify(await res.json())).toContain('errand errand-milo-rooftop is used by the game');
    }
    expect(getErrandDef('errand-milo-rooftop')?.title).toBe('Latte Run');
  });

  it('refuses to publish an arena while a run is in it', async () => {
    const srv = boot();
    srv.profiles.upsertProfile({ userId: ADMIN.id, provider: 'discord', username: ADMIN.username, avatarId: 'cosmo', avatarCustom: null, statusText: null, nameColor: 'default' });
    srv.roomManager.addPlayer(ADMIN, () => {});
    const instanceId = srv.roomManager.startAdminDungeon(ADMIN.id, { dungeonId: 'sunken-crypt', difficulty: 'normal', seed: createDungeonSeed('sunken-crypt') });
    expect(instanceId).toBeTruthy();
    const arena = resolveRoomTemplateId(instanceId!);
    const text = ((await (await srv.app.request(`/api/admin/maps/${arena}`, { headers: headers(ADMIN) })).json()) as { text: string }).text;
    const res = await srv.app.request(`/api/admin/maps/${arena}`, { method: 'PUT', headers: headers(ADMIN), body: JSON.stringify({ map: JSON.parse(text) }) });
    expect(res.status).toBe(409);
  });

  it('a restart re-applies the newest version unless its baseline changed', async () => {
    let srv = boot();
    const base = JSON.parse((await getMap(srv)).text) as Map;
    const benchX = getRoomDefinition(ROOM).props.find((p) => p.id === 'sakura-bench')!.x;
    expect((await put(srv, moved(base, 15))).status).toBe(200);
    await srv.close();

    srv = boot(true);
    expect(getRoomDefinition(ROOM).props.find((p) => p.id === 'sakura-bench')!.x).toBe(benchX + 15);
    // A version made against another baseline (a deploy changed the repo file) is skipped
    srv.profiles.insertMapVersion(ROOM, JSON.stringify(moved(base, 30)), 'old-baseline', ADMIN.id, 'stale');
    expect(baselineHash(ROOM)).not.toBe('old-baseline');
    await srv.close();
    srv = boot(true);
    expect(getRoomDefinition(ROOM).props.find((p) => p.id === 'sakura-bench')!.x).toBe(benchX);
    expect((await getMap(srv)).versions[0]).toMatchObject({ version: 2, stale: true });
  });

  it('refuses to drop an NPC the game uses; boot skips a stored version that does', async () => {
    let srv = boot();
    const grove = (await (await srv.app.request('/api/admin/maps/lantern-grove', { headers: headers(ADMIN) })).json()) as { text: string };
    const base = JSON.parse(grove.text) as Map;
    const noRowan = { ...base, objects: base.objects.filter((o) => o.id !== 'npc-rowan') };
    const res = await srv.app.request('/api/admin/maps/lantern-grove', { method: 'PUT', headers: headers(ADMIN), body: JSON.stringify({ map: noRowan }) });
    expect(res.status).toBe(422);
    expect(JSON.stringify(await res.json())).toMatch(/npc-rowan: npc is used by the game/);
    // A version stored before this check (or written by hand) must not stop boot
    srv.profiles.insertMapVersion('lantern-grove', JSON.stringify(noRowan), baselineHash('lantern-grove'), ADMIN.id, 'bad');
    await srv.close();
    srv = boot(true);
    expect(getRoomDefinition('lantern-grove').npcs?.some((n) => n.id === 'npc-rowan')).toBe(true);
  });

  it('creates a plaza room from the editor: live, linkable, kept on restart (#251)', async () => {
    let srv = boot();
    const blank = (id: string) => ({
      formatVersion: 1, id, name: 'Test Nook', tagline: '', backdropColor: '#1e293b', accentColor: '#38bdf8',
      mapPos: { col: 5, row: 5 }, objects: [{ id: 'spawn', kind: 'spawn', x: 600, y: 400 }],
    });
    const create = (map: unknown) => srv.app.request('/api/admin/maps', { method: 'POST', headers: headers(ADMIN), body: JSON.stringify({ map }) });
    expect((await create(blank('Bad Id'))).status).toBe(422);
    expect((await create(blank('dungeon-x'))).status).toBe(422);
    expect((await create(blank(ROOM))).status).toBe(422);
    expect((await srv.app.request('/api/admin/maps', { method: 'POST', headers: headers(PLAYER), body: JSON.stringify({ map: blank('test-nook') }) })).status).toBe(403);
    expect(await (await create(blank('test-nook'))).json()).toMatchObject({ ok: true, version: 1 });
    expect(isValidRoomId('test-nook') && ROOM_IDS.includes('test-nook')).toBe(true);
    expect(srv.roomManager.hasRoom('test-nook')).toBe(true);
    const list = (await (await srv.app.request('/api/admin/maps', { headers: headers(ADMIN) })).json()) as { maps: Array<{ roomId: string; liveVersion: number }> };
    expect(list.maps.find((m) => m.roomId === 'test-nook')).toMatchObject({ liveVersion: 1 });

    // A portal into the new room passes the publish check
    const base = JSON.parse((await getMap(srv)).text) as Map;
    const door = { id: 'plaza-to-nook', kind: 'portal', label: 'Nook', targetRoomId: 'test-nook', x: 560, y: 40, width: 80, height: 30, spawnX: 600, spawnY: 400, accent: '#38bdf8', edge: 'top' };
    expect((await put(srv, { ...base, objects: [...base.objects, door] })).status).toBe(200);
    await srv.close();

    srv = boot(true);
    expect(srv.roomManager.hasRoom('test-nook')).toBe(true);
    expect(getRoomDefinition(ROOM).portals.some((p) => p.targetRoomId === 'test-nook')).toBe(true);
    await srv.close();
    fs.rmSync(tmpDir!, { recursive: true, force: true });
    srv = boot();
    expect(isValidRoomId('test-nook')).toBe(false);
    expect(getRoomDefinition(ROOM).portals.some((p) => p.targetRoomId === 'test-nook')).toBe(false);
  });
});
