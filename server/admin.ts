import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { DIFFICULTY_IDS, DUNGEON_DEFS, DUNGEON_IDS, type DifficultyId, type DungeonId } from '../shared/combat.js';
import { GENERATOR_VERSION, arenaUse, createDungeonSeed, isValidDungeonSeed } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES } from '../shared/dungeons.js';
import type { AuthUser } from '../shared/protocol.js';
import type { AppConfig } from './config.js';
import { utcDay, type Analytics } from './analytics.js';
import type { ProfileStore } from './db.js';
import { getTickSummary, logEvent, type MetricsRegistry } from './observability.js';
import type { RoomManager } from './room.js';
import { DEEPWAYS_RECORD_KEY } from './combatEngine.js';
import { MAP_BODY_LIMIT, baselineHash, checkMap, currentMapText, isMapRoomId, liveMapOverrides, liveMapVersion, mapRoomIds, publishMap, writeRepoMap } from './maps.js';
import { stringifyMap } from '../shared/mapSchema.js';
import { getRoomDefinition, isDungeonArenaId } from '../shared/world.js';
import { SESSION_COOKIE_NAME, parseCookies, verifySession } from './session.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { SlidingWindowLimiter } from './rateLimit.js';

const ResolveSchema = z.object({ resolved: z.boolean() });
const CloneSchema = z.union([
  z.object({ runId: z.string().trim().min(1).max(64) }).strict(),
  z.object({ seed: z.string().trim().toUpperCase().max(32), difficulty: z.enum(DIFFICULTY_IDS).optional() }).strict(),
]);
const DAY_MS = 86_400_000;
const BanSchema = z.object({ banned: z.boolean() });
const EditorSchema = z.object({ editor: z.boolean() }).strict();
const RevertSchema = z.object({ version: z.number().int().positive() }).strict();
const MapNote = z.string().trim().max(200).optional();
/** Routes a map editor may use: the map list, export, read, publish, create, play and revert. */
const MAP_ROUTE = /\/admin\/maps(?:-export)?(?:\/|$)/;

/** Support/ops API. Access: signed-in users listed in ADMIN_USER_IDS; map editors (#255) reach the map routes only. */
export function createAdminRouter(
  config: AppConfig,
  profiles: ProfileStore,
  roomManager: RoomManager,
  metrics: MetricsRegistry,
  startedAt: number,
  analytics: Analytics,
  /** Closes the account's live socket after a session revoke */
  closeLiveSocket: (userId: string) => void = () => {}
): Hono<{ Variables: { admin: AuthUser } }> {
  const admin = new Hono<{ Variables: { admin: AuthUser } }>();
  const allowlist = new Set(config.adminUserIds ?? []);

  const sessionUser = (cookieHeader: string | undefined) =>
    verifySession(parseCookies(cookieHeader)[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);

  // Gate check for the page: tells a signed-in user their own id so the owner can allowlist it.
  admin.get('/me', (c) => {
    const user = sessionUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    return c.json({ userId: user.id, username: user.username, admin: allowlist.has(user.id), editor: profiles.isMapEditor(user.id) });
  });

  // Map publish token (#335): a bearer token reaches the map routes only, never the rest of the admin API
  const sha = (text: string) => createHash('sha256').update(text).digest();
  const tokenDigest = config.mapsApiToken ? sha(config.mapsApiToken) : null;
  const tokenId = tokenDigest ? `maps-token:${tokenDigest.toString('hex').slice(0, 8)}` : '';
  const tokenLimiter = new SlidingWindowLimiter({ windowMs: 60_000, max: 30 });
  const tokenUser: AuthUser = { id: tokenId, username: 'maps-token', provider: 'guest', avatarId: 'sprout' };

  admin.use('*', async (c, next) => {
    const auth = c.req.header('authorization');
    if (auth?.startsWith('Bearer ')) {
      if (!tokenLimiter.allow('maps-token').ok) return c.json({ error: 'Too many requests' }, 429);
      if (!tokenDigest || !MAP_ROUTE.test(new URL(c.req.url).pathname)) return c.json({ error: 'Forbidden' }, 403);
      if (!timingSafeEqual(sha(auth.slice(7).trim()), tokenDigest)) return c.json({ error: 'Not signed in' }, 401);
      c.set('admin', tokenUser);
      c.header('Cache-Control', 'no-store');
      await next();
      return;
    }
    const user = sessionUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    if (!allowlist.has(user.id) && !(MAP_ROUTE.test(new URL(c.req.url).pathname) && profiles.isMapEditor(user.id))) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    c.set('admin', user);
    c.header('Cache-Control', 'no-store');
    await next();
  });

  // Finished days come from the nightly rollup; today is computed live.
  admin.get('/stats', (c) =>
    c.json({ today: analytics.computeDay(utcDay(Date.now())), days: analytics.listDays(30) })
  );

  admin.get('/status', (c) => {
    const memory = process.memoryUsage();
    return c.json({
      version: config.appVersion || 'dev',
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      online: roomManager.getTotalOnline(),
      rooms: roomManager.getRoomSummaries().filter((room) => room.onlineCount > 0),
      memoryMb: Math.round((memory.rss / (1024 * 1024)) * 10) / 10,
      eventLoopLagMs: metrics.eventLoopLagMs,
      ticks: getTickSummary(),
      errors: {
        client: metrics.clientErrorsTotal,
        server: metrics.serverErrorsTotal,
        recent: metrics.getRecentErrors(20),
      },
      sqliteMb: Math.round((profiles.getDatabaseSizeBytes() / (1024 * 1024)) * 10) / 10,
      grafanaUrl: config.grafanaUrl || null,
    });
  });

  admin.get('/feedback', (c) => {
    const limit = Number(c.req.query('limit') ?? 100);
    return c.json({ feedback: profiles.getRecentFeedback(Number.isFinite(limit) ? limit : 100) });
  });

  admin.post('/feedback/:id/resolve', async (c) => {
    const parsed = ResolveSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid payload' }, 400);
    const id = c.req.param('id');
    if (!profiles.setFeedbackResolved(id, parsed.data.resolved)) {
      return c.json({ error: 'Not found' }, 404);
    }
    logEvent(config.isProduction, 'info', 'admin_feedback_resolved', {
      adminId: c.get('admin').id,
      feedbackId: id,
      resolved: parsed.data.resolved,
    });
    return c.json({ ok: true });
  });

  admin.get('/players', (c) => {
    return c.json({ players: profiles.searchProfiles(c.req.query('q') ?? '') });
  });

  admin.get('/players/:id', (c) => {
    const userId = c.req.param('id');
    const profile = profiles.getProfile(userId);
    if (!profile) return c.json({ error: 'Not found' }, 404);
    // Audit trail: who looked at whose record.
    logEvent(config.isProduction, 'info', 'admin_player_view', {
      adminId: c.get('admin').id,
      targetUserId: userId,
    });
    const economy = profiles.getEconomy(userId);
    const combat = profiles.getCombatProgress(userId);
    return c.json({
      profile,
      lastSeenAt: profiles.getLastSeen(userId),
      bannedAt: profiles.getBannedAt(userId),
      mapEditor: profiles.isMapEditor(userId),
      onlineRoom: roomManager.getUserRoomId(userId),
      economy: {
        sunbeams: economy.sunbeams,
        dailyEarned: economy.dailyEarned,
        pocketItems: economy.pocket.length,
        activeErrand: economy.activeErrand,
        completedErrands: economy.completedErrandIds.length,
      },
      combat: {
        weapons: combat.loadout,
        masteryXp: combat.masteryXp,
        clears: combat.clears,
        titles: combat.titles,
      },
      feedback: profiles.getFeedbackByUser(userId),
    });
  });

  // Kick: revoke every cookie and drop the socket. The player can sign in again.
  admin.post('/players/:id/kick', (c) => {
    const userId = c.req.param('id');
    if (!profiles.getProfile(userId)) return c.json({ error: 'Not found' }, 404);
    profiles.bumpSessionVersion(userId);
    closeLiveSocket(userId);
    logEvent(config.isProduction, 'info', 'admin_player_kick', { adminId: c.get('admin').id, targetUserId: userId });
    return c.json({ ok: true });
  });

  admin.post('/players/:id/ban', async (c) => {
    const parsed = BanSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid payload' }, 400);
    const userId = c.req.param('id');
    if (userId === c.get('admin').id) return c.json({ error: 'Cannot ban self' }, 400);
    if (!profiles.setBanned(userId, parsed.data.banned)) return c.json({ error: 'Not found' }, 404);
    if (parsed.data.banned) closeLiveSocket(userId);
    logEvent(config.isProduction, 'info', 'admin_player_ban', {
      adminId: c.get('admin').id,
      targetUserId: userId,
      banned: parsed.data.banned,
    });
    return c.json({ ok: true });
  });

  admin.post('/players/:id/editor', async (c) => {
    const parsed = EditorSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid payload' }, 400);
    const userId = c.req.param('id');
    if (!profiles.setMapEditor(userId, parsed.data.editor)) return c.json({ error: 'Not found' }, 404);
    logEvent(config.isProduction, 'info', 'admin_map_editor', {
      adminId: c.get('admin').id,
      targetUserId: userId,
      editor: parsed.data.editor,
    });
    return c.json({ ok: true });
  });

  admin.get('/dungeons', (c) => {
    const days = Math.min(90, Math.max(1, Number(c.req.query('days') ?? 7) || 7));
    return c.json({ days, ...profiles.getDungeonMetrics(Date.now() - days * DAY_MS) });
  });

  // Mode comparison (#391): route vs Deepways over 7 and 30 days
  admin.get('/modes', (c) => {
    const now = Date.now();
    return c.json({ d7: analytics.modeStats(now - 7 * DAY_MS), d30: analytics.modeStats(now - 30 * DAY_MS) });
  });

  // Reproduce a run (#132): same spec in a private, unranked instance; the admin must be online in-game
  admin.post('/dungeons/clone', async (c) => {
    const parsed = CloneSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid payload' }, 400);
    let spec: { seed: string; dungeonId: DungeonId; difficulty: DifficultyId };
    if ('runId' in parsed.data) {
      const stored = profiles.getDungeonRunSpec(parsed.data.runId);
      if (!stored) return c.json({ error: 'Not found' }, 404);
      if (stored.dungeonId === DEEPWAYS_RECORD_KEY) return c.json({ error: 'Deepways run' }, 409);
      if (stored.generatorVersion !== GENERATOR_VERSION) return c.json({ error: 'Generator changed' }, 409);
      spec = { seed: stored.seed, dungeonId: stored.dungeonId as DungeonId, difficulty: stored.difficulty };
    } else {
      const { seed, difficulty } = parsed.data;
      const dungeonId = DUNGEON_IDS.find((id) => seed.startsWith(`${DUNGEON_ZONES[id].seedPrefix}-`));
      if (!dungeonId || !isValidDungeonSeed(seed)) return c.json({ error: 'Invalid seed' }, 400);
      spec = { seed, dungeonId, difficulty: difficulty ?? DUNGEON_DEFS[dungeonId].defaultDifficulty };
    }
    const instanceId = roomManager.startAdminDungeon(c.get('admin').id, spec);
    logEvent(config.isProduction, 'info', 'admin_dungeon_clone', { adminId: c.get('admin').id, ...spec, instanceId });
    if (!instanceId) return c.json({ error: 'Join the game first' }, 409);
    return c.json({ ok: true, instanceId, ...spec });
  });

  // Room maps (#247): list, read with history, publish, revert, export for `npm run maps:pull`
  admin.get('/maps', (c) =>
    c.json({
      maps: mapRoomIds().map((roomId) => ({ roomId, name: getRoomDefinition(roomId).name, liveVersion: liveMapVersion(roomId) })),
    })
  );

  admin.get('/maps-export', (c) => c.json({ maps: Object.fromEntries(liveMapOverrides().map((m) => [m.id, stringifyMap(m)])) }));

  admin.get('/maps/:roomId', (c) => {
    const roomId = c.req.param('roomId');
    if (!isMapRoomId(roomId)) return c.json({ error: 'Not found' }, 404);
    const base = baselineHash(roomId);
    return c.json({
      roomId,
      text: currentMapText(roomId),
      liveVersion: liveMapVersion(roomId),
      versions: profiles.listMapVersions(roomId).map((v) => ({ ...v, stale: v.baseHash !== base })),
    });
  });

  const publish = (roomId: string, raw: unknown, note: string, adminId: string, create = false) => {
    const check = checkMap(roomId, raw, create);
    if (!check.ok) return { status: 422 as const, body: { error: 'Map check failed', errors: check.errors } };
    if (isDungeonArenaId(roomId) && roomManager.isArenaInUse(roomId)) return { status: 409 as const, body: { error: 'Arena in use' } };
    const version = publishMap(profiles, check.map, check.text, adminId, note);
    if (config.mapsWriteRepo) writeRepoMap(roomId, check.text);
    roomManager.applyMapUpdate(check.map);
    logEvent(config.isProduction, 'info', 'map_published', { adminId, roomId, version, note });
    return { status: 200 as const, body: { ok: true, version } };
  };

  const mapBodyLimit = bodyLimit({ maxSize: MAP_BODY_LIMIT, onError: (c) => c.json({ error: 'Map too large' }, 413) });
  admin.put('/maps/:roomId', mapBodyLimit, async (c) => {
    const roomId = c.req.param('roomId');
    if (!isMapRoomId(roomId)) return c.json({ error: 'Not found' }, 404);
    const body = (await c.req.json().catch(() => null)) as { map?: unknown; note?: unknown } | null;
    const note = MapNote.safeParse(body?.note);
    if (!note.success || body?.map === undefined) return c.json({ error: 'Invalid payload' }, 400);
    const r = publish(roomId, body.map, note.data ?? '', c.get('admin').id);
    return c.json(r.body, r.status);
  });

  // New plaza room (#251): published as v1 at once, so it is live (with no portal in yet) and in the room list
  admin.post('/maps', mapBodyLimit, async (c) => {
    const body = (await c.req.json().catch(() => null)) as { map?: { id?: unknown } } | null;
    const roomId = body?.map?.id;
    if (typeof roomId !== 'string') return c.json({ error: 'Invalid payload' }, 400);
    const r = publish(roomId, body!.map, 'created', c.get('admin').id, true);
    return c.json(r.body, r.status);
  });

  // Play room (#252): a one-node, unranked run on the live version of this arena; the admin must be online in-game
  admin.post('/maps/:roomId/play', (c) => {
    const roomId = c.req.param('roomId');
    if (!isDungeonArenaId(roomId)) return c.json({ error: 'Not an arena' }, 404);
    const use = arenaUse(roomId);
    if (!use) return c.json({ error: 'Not an arena' }, 404);
    const spec = { dungeonId: use.dungeonId, difficulty: DUNGEON_DEFS[use.dungeonId].defaultDifficulty, seed: createDungeonSeed(use.dungeonId), playTemplate: roomId };
    const instanceId = roomManager.startAdminDungeon(c.get('admin').id, spec);
    logEvent(config.isProduction, 'info', 'admin_play_room', { adminId: c.get('admin').id, roomId, instanceId });
    if (!instanceId) return c.json({ error: 'Join the game first' }, 409);
    return c.json({ ok: true, instanceId });
  });

  admin.post('/maps/:roomId/revert', async (c) => {
    const roomId = c.req.param('roomId');
    if (!isMapRoomId(roomId)) return c.json({ error: 'Not found' }, 404);
    const parsed = RevertSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid payload' }, 400);
    const stored = profiles.getMapVersion(roomId, parsed.data.version);
    if (!stored) return c.json({ error: 'Not found' }, 404);
    const r = publish(roomId, JSON.parse(stored.mapJson), `revert to v${parsed.data.version}`, c.get('admin').id);
    return c.json(r.body, r.status);
  });

  return admin;
}
