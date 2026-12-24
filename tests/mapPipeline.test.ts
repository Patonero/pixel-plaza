import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { mapTextHash } from '../server/maps.js';
import { mapStatus, planLocalPull, pushBlock, type LiveRoom, type StoredVersion } from '../server/mapsSync.js';
import { MapFile, stringifyMap } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';

const TOKEN = 'maps-token-test-0123456789abcdef0123456789';
const ROOM = 'sunbeam-plaza';

describe('map publish token (#335)', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function boot(mapsApiToken?: string): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-pipeline-'));
    const dbFile = path.join(tmpDir, 'maps.sqlite');
    server = createPlazaServer(
      {
        port: 0, clientOrigin: 'http://localhost:5173', sessionSecret: 'pipeline-secret-0123456789', databasePath: dbFile,
        discordClientId: '', discordClientSecret: '', discordRedirectUri: 'http://localhost/cb',
        isDiscordConfigured: false, isProduction: false, adminUserIds: [], ...(mapsApiToken ? { mapsApiToken } : {}),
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
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

  it('the token reads and publishes maps', async () => {
    const srv = boot(TOKEN);
    const read = await srv.app.request(`/api/admin/maps/${ROOM}`, { headers: bearer(TOKEN) });
    expect(read.status).toBe(200);
    const map = JSON.parse(((await read.json()) as { text: string }).text);
    map.name = 'Sunbeam Plaza Pushed';
    const put = await srv.app.request(`/api/admin/maps/${ROOM}`, { method: 'PUT', headers: bearer(TOKEN), body: JSON.stringify({ map, note: 'push' }) });
    expect(put.status).toBe(200);
    expect(((await put.json()) as { version: number }).version).toBe(1);
    expect((await srv.app.request('/api/admin/maps-export', { headers: bearer(TOKEN) })).status).toBe(200);
  });

  it('rejects a missing or wrong token, any non-map route, and a server without a token', async () => {
    const srv = boot(TOKEN);
    expect((await srv.app.request('/api/admin/maps')).status).toBe(401);
    expect((await srv.app.request('/api/admin/maps', { headers: bearer(`${TOKEN}x`) })).status).toBe(401);
    expect((await srv.app.request('/api/admin/maps', { headers: bearer('') })).status).toBe(401);
    for (const route of ['/api/admin/status', '/api/admin/stats', '/api/admin/users']) {
      expect((await srv.app.request(route, { headers: bearer(TOKEN) })).status, route).toBe(403);
    }
    await srv.close();
    server = null;
    const off = boot();
    expect((await off.app.request('/api/admin/maps', { headers: bearer(TOKEN) })).status).toBe(403);
  });

  it('config: a short token is off; --maps-write-repo turns repo writes on outside production only', () => {
    const env = { ...process.env };
    const argv = process.argv;
    try {
      process.env.MAPS_API_TOKEN = 'short';
      expect(loadConfig().mapsApiToken).toBeUndefined();
      process.env.MAPS_API_TOKEN = TOKEN;
      expect(loadConfig().mapsApiToken).toBe(TOKEN);
      delete process.env.MAPS_WRITE_REPO;
      process.argv = [...argv, '--maps-write-repo'];
      expect(loadConfig().mapsWriteRepo).toBe(true);
      process.env.NODE_ENV = 'production';
      expect(loadConfig().mapsWriteRepo).toBe(false);
    } finally {
      process.env = env;
      process.argv = argv;
    }
  });
});

describe('map pipeline decisions (#335)', () => {
  const repo: Record<string, string> = { aa: 'A1', bb: 'B1' };
  const repoText = (id: string) => repo[id] ?? null;
  const v = (roomId: string, mapJson: string, base: string, version = 3): StoredVersion => ({ roomId, version, mapJson, baseHash: mapTextHash(base) });

  it('pull --local writes fresh edits and new rooms, skips stale, unchanged, filtered and bad ids', () => {
    const steps = planLocalPull([v('aa', 'A2', 'A1'), v('bb', 'B2', 'B0'), v('c-new', 'C1', ''), v('aa', 'A1', 'A1'), v('../x', 'X', '')], repoText, mapTextHash);
    expect(steps.map((s) => (s.action === 'write' ? `${s.roomId}:write${s.created ? '+new' : ''}` : `${s.roomId}:${s.reason}`))).toEqual([
      'aa:write', 'bb:stale', 'c-new:write+new', 'aa:same', '../x:bad-id',
    ]);
    expect(planLocalPull([v('aa', 'A2', 'A1'), v('c-new', 'C1', '')], repoText, mapTextHash, ['c-new']).map((s) => s.action)).toEqual(['skip', 'write']);
  });

  it('status flags a prod edit a deploy would drop', () => {
    const live = (roomId: string, text: string, liveVersion: number | null, base: string | null): LiveRoom => ({
      roomId, text, liveVersion, liveBaseHash: base === null ? null : mapTextHash(base),
    });
    const rows = mapStatus(
      [live('a', 'A1', null, null), live('b', 'B9', 4, 'B0'), live('b2', 'B9', 4, 'B1'), live('c', 'C0', null, null), live('p', 'P1', 2, '')],
      (id) => ({ a: 'A1', b: 'B1', b2: 'B1', c: 'C1' })[id] ?? null,
      mapTextHash
    );
    expect(rows).toEqual([
      { roomId: 'a', state: 'in-sync' },
      { roomId: 'b', state: 'drop', version: 4 },
      { roomId: 'b2', state: 'prod-edit', version: 4 },
      { roomId: 'c', state: 'repo-ahead' },
      { roomId: 'p', state: 'prod-edit', version: 2 },
    ]);
  });

  it('push refuses a server edit the repo lacks unless forced', () => {
    const room: LiveRoom = { roomId: 'a', text: 'A9', liveVersion: 5, liveBaseHash: mapTextHash('A1') };
    expect(pushBlock(room, 'A2', false)).toMatch(/v5/);
    expect(pushBlock(room, 'A2', true)).toBeNull();
    expect(pushBlock({ ...room, liveVersion: null, text: 'A1' }, 'A2', false)).toBeNull();
    expect(pushBlock(room, 'A9', false)).toBe('already live');
  });

  it('export then import round-trips every repo map byte for byte', () => {
    for (const raw of ROOM_MAPS) {
      const exported = stringifyMap(MapFile.parse(raw));
      expect(stringifyMap(MapFile.parse(JSON.parse(exported)))).toBe(exported);
    }
  });
});
