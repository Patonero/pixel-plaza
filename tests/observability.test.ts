import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import type { AppConfig } from '../server/config.js';
import { MetricsRegistry, errorFingerprint, recordTick } from '../server/observability.js';
import { SESSION_COOKIE_NAME, signSession } from '../server/session.js';

const SIGNED_IN = {
  Cookie: `${SESSION_COOKIE_NAME}=${signSession(
    { id: 'guest-obs', username: 'Obs', provider: 'guest', avatarId: 'sprout' } as never,
    'obs-test-secret-0123456789'
  )}`,
};

const SNAPSHOT = { onlineTotal: 0, rooms: [], sqliteBytes: 0, uptimeSec: 1, rssBytes: 1, version: 'v9.9.9' };

describe('Obs-A: operations telemetry', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function boot(overrides?: Partial<AppConfig>): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-obs-'));
    const dbFile = path.join(tmpDir, 'obs.sqlite');
    server = createPlazaServer(
      {
        port: 0,
        host: '127.0.0.1',
        clientOrigin: 'http://localhost:5173',
        sessionSecret: 'obs-test-secret-0123456789',
        databasePath: dbFile,
        discordClientId: '',
        discordClientSecret: '',
        discordRedirectUri: 'http://localhost/cb',
        isDiscordConfigured: false,
        isProduction: false,
        ...overrides,
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    return server;
  }

  afterEach(async () => {
    vi.unstubAllGlobals();
    if (server) await server.close();
    server = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  const postError = (srv: PlazaServerInstance, body: unknown, headers: Record<string, string> = SIGNED_IN) =>
    srv.app.request('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  it('fingerprints ignore numbers but separate different bugs', () => {
    const a = errorFingerprint('Cannot read x of undefined (id 41)', 'Error\n    at draw (app.js:10:5)');
    const b = errorFingerprint('Cannot read x of undefined (id 97)', 'Error\n    at draw (app.js:12:9)');
    const c = errorFingerprint('Cannot read y of undefined', 'Error\n    at draw (app.js:10:5)');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{12}$/);
  });

  it('accepts client errors, counts them, and alerts once per fingerprint', async () => {
    const webhook = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', webhook);
    const srv = boot({ alertWebhookUrl: 'https://discord.test/hook', appVersion: 'v1.2.3' });

    const ok = await postError(srv, { source: 'error', message: 'Boom 1', stack: 'Error\n    at f (a.js:1:1)' });
    expect(ok.status).toBe(204);
    const again = await postError(srv, { source: 'error', message: 'Boom 2', stack: 'Error\n    at f (a.js:9:9)' });
    expect(again.status).toBe(204);
    expect(webhook).toHaveBeenCalledTimes(1);
    const posted = JSON.parse(String(webhook.mock.calls[0][1]?.body)) as { content: string };
    expect(posted.content).toContain('New client error');
    expect(posted.content).toContain('v1.2.3');

    expect((await postError(srv, { source: 'nope', message: 'x' })).status).toBe(400);
    expect((await postError(srv, { source: 'error', message: '' })).status).toBe(400);

    const metrics = await (await srv.app.request('/metrics')).text();
    expect(metrics).toContain('pixelplaza_errors_total{origin="client"} 2');
    expect(metrics).toContain('pixelplaza_error_fingerprints 1');
    expect(metrics).toContain('pixelplaza_build_info{version="v1.2.3"} 1');
  });

  it('does not alert on anonymous client reports, and client floods cannot hide server errors (#86)', async () => {
    const webhook = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', webhook);
    const srv = boot({ alertWebhookUrl: 'https://discord.test/hook' });
    expect((await postError(srv, { source: 'error', message: 'anon bug' }, {})).status).toBe(204);
    expect(webhook).not.toHaveBeenCalled();

    const registry = new MetricsRegistry();
    try {
      for (let i = 0; i < 600; i += 1) registry.noteErrorFingerprint(`c${i}`, 'client');
      expect(registry.noteErrorFingerprint('c-late', 'client')).toBe(false);
      expect(registry.noteErrorFingerprint('s1', 'server')).toBe(true);
    } finally {
      registry.stop();
    }
  });

  it('refuses cross-site writes to the API (#86)', async () => {
    const srv = boot();
    const post = (origin?: string) =>
      srv.app.request('/api/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Host: 'plaza.test', ...(origin ? { Origin: origin } : {}) },
        body: JSON.stringify({ source: 'error', message: 'x' }),
      });
    expect((await post('https://evil.test')).status).toBe(403);
    expect((await post('null')).status).toBe(403);
    expect((await post('http://localhost:5173')).status).toBe(204);
    expect((await post('https://plaza.test')).status).toBe(204);
    expect((await post()).status).toBe(204);
  });

  it('rate-limits client error reports per IP in production', async () => {
    const srv = boot({ isProduction: true, sessionSecret: 'a-very-strong-random-production-secret' });
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push((await postError(srv, { source: 'react', message: `bug ${i}` })).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 204)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('renders tick histogram, overruns, WS traffic and close codes', () => {
    const registry = new MetricsRegistry();
    try {
      recordTick('combat', 0.5, 33);
      recordTick('combat', 40, 33);
      registry.wsMessagesIn = 3;
      registry.wsBytesOut = 120;
      registry.recordWsClose(1006);
      registry.recordWsClose(4321);
      const text = registry.renderPrometheus(SNAPSHOT);
      expect(text).toMatch(/pixelplaza_tick_duration_ms_bucket\{kind="combat",le="1"\} [1-9]/);
      expect(text).toMatch(/pixelplaza_tick_overruns_total\{kind="combat"\} [1-9]/);
      expect(text).toContain('pixelplaza_tick_duration_ms_bucket{kind="social",le="+Inf"}');
      expect(text).toContain('pixelplaza_ws_messages_total{direction="in"} 3');
      expect(text).toContain('pixelplaza_ws_bytes_total{direction="out"} 120');
      expect(text).toContain('pixelplaza_ws_closes_total{code="abnormal"} 1');
      expect(text).toContain('pixelplaza_ws_closes_total{code="other"} 1');
    } finally {
      registry.stop();
    }
  });
});
