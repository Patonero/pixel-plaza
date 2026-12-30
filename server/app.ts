import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { Hono, type Context } from 'hono';
import { getRequestListener } from '@hono/node-server';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import {
  BREW_HELPER_SUNBEAM_TIP,
  BREW_HOST_SUNBEAM_BONUS,
  getBrewRecipeDef,
} from '../shared/activities.js';
import { DUNGEON_DEFS, getCombatGearDef, type DungeonId } from '../shared/combat.js';
import { getPocketItemDef } from '../shared/economy.js';
import { WS_CLOSE_REPLACED, WS_CLOSE_SIGNED_OUT, type AuthUser, type ServerMessage } from '../shared/protocol.js';
import type { AppConfig } from './config.js';
import { createAdminRouter } from './admin.js';
import { loadPublishedMaps } from './maps.js';
import { initPublicIds } from './publicIds.js';
import { createAuthRouter, hydrateUserFromStore } from './auth.js';
import { createClubsRouter } from './clubs.js';
import { createCodexRouter } from './codex.js';
import { ProfileStore } from './db.js';
import { createEconomyRouter } from './economy.js';
import {
  MetricsRegistry,
  errorFingerprint,
  logEvent,
  postWebhook,
  type ActivityMetricKind,
} from './observability.js';
import { SlidingWindowLimiter, getClientIp } from './rateLimit.js';
import { wipePayoutSunbeams } from './dungeonRun.js';
import { DEEPWAYS_RECORD_KEY } from './combatEngine.js';
import { lootToast, payDeepwaysLoot } from './deepwaysLoot.js';
import { PlazaRoom, RoomManager } from './room.js';
import { createSocialRouter } from './social.js';
import { Analytics } from './analytics.js';
import { PartyManager } from './party.js';
import { TradingManager } from './trading.js';
import { isValidRoomId, type RoomId } from '../shared/world.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { SESSION_COOKIE_NAME, parseCookies, verifySession } from './session.js';

const WS_HEARTBEAT_MS = 25_000;
const WS_MAX_PAYLOAD_BYTES = 8 * 1024;

const FeedbackSchema = z.object({
  category: z.enum(['bug', 'idea', 'other']).default('bug'),
  message: z.string().trim().min(2).max(500),
  roomId: z.string().trim().max(40).optional(),
  viewport: z.string().trim().max(32).optional(),
});

const ClientErrorSchema = z.object({
  source: z.enum(['error', 'unhandledrejection', 'react']),
  message: z.string().trim().min(1).max(2000),
  stack: z.string().max(8000).optional(),
});

/** First 8 frames, each capped: enough to locate the bug, bounded log size. */
function trimStack(stack: string | undefined): string | undefined {
  if (!stack) return undefined;
  return stack
    .split('\n')
    .slice(0, 9)
    .map((line) => line.slice(0, 200))
    .join('\n');
}

function getRemoteAddress(c: Context): string | undefined {
  const env = c.env as { incoming?: http.IncomingMessage } | undefined;
  return env?.incoming?.socket?.remoteAddress;
}

function isInternalAddress(addr: string | undefined): boolean {
  if (!addr) return true;
  const clean = addr.toLowerCase().replace(/^::ffff:/, '');
  return (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean.startsWith('fdaa:') ||
    clean.startsWith('172.')
  );
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

export interface PlazaServerInstance {
  app: Hono;
  httpServer: http.Server;
  wss: WebSocketServer;
  room: PlazaRoom;
  roomManager: RoomManager;
  partyManager: PartyManager;
  profiles: ProfileStore;
  metrics: MetricsRegistry;
  analytics: Analytics;
  close: () => Promise<void>;
}

export function createPlazaServer(
  config: AppConfig,
  options?: { enableNpcLoop?: boolean; staticDir?: string; databasePath?: string }
): PlazaServerInstance {
  const app = new Hono();
  const startedAt = Date.now();
  const metrics = new MetricsRegistry();
  const profiles = new ProfileStore(options?.databasePath ?? config.databasePath);
  // Published room maps (#247) before any room is built
  loadPublishedMaps(profiles, (event, data) => logEvent(config.isProduction, 'warn', event, data));
  initPublicIds(config.sessionSecret, profiles.listUserIds());
  const analytics = new Analytics(profiles.sqlite);
  analytics.start();
  const recordActivity = (kind: ActivityMetricKind) => {
    metrics.recordActivity(kind);
    analytics.track(null, 'activity', { kind });
  };
  const guestLimiter = new SlidingWindowLimiter({ windowMs: 3_600_000, max: 1000 });
  const feedbackLimiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    max: config.isProduction ? 5 : 100,
  });
  const clientErrorLimiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    max: config.isProduction ? 10 : 100,
  });
  const appVersion = config.appVersion || 'dev';

  /** One path for every reported error: count, log, and alert on the first sighting since boot. */
  const reportError = (
    origin: 'client' | 'server',
    message: string,
    stack: string | undefined,
    fields: Record<string, unknown>
  ) => {
    if (origin === 'client') metrics.clientErrorsTotal += 1;
    else metrics.serverErrorsTotal += 1;
    const fingerprint = errorFingerprint(message, stack);
    const isNew = metrics.noteErrorFingerprint(fingerprint, origin, message);
    logEvent(config.isProduction, 'error', `${origin}_error`, {
      fingerprint,
      message,
      stack,
      release: appVersion,
      ...fields,
    });
    // Anonymous client reports are logged and counted but never page anyone (#86).
    if (isNew && (origin === 'server' || fields.userId)) {
      const firstFrame = stack?.split('\n').find((line) => /^\s*at |@/.test(line))?.trim() ?? '';
      void postWebhook(
        config.alertWebhookUrl,
        `**New ${origin} error** \`${fingerprint}\` (${appVersion})\n\`\`\`\n${message.replace(/`/g, "'").slice(0, 300)}\n${firstFrame.replace(/`/g, "'").slice(0, 200)}\n\`\`\``
      );
    }
  };
  const maxWsPerIp = config.isProduction ? 8 : 50;
  const activeWsByIp = new Map<string, number>();
  // One live socket per account (#80): a new connection replaces the old one
  const liveSocketByUser = new Map<string, { ws: WebSocket; cleanup: () => void }>();
  const arcadeRewardCooldowns = new Map<string, number>();
  const ARCADE_REWARD_COOLDOWN_MS = 15_000;
  const roomManager = new RoomManager({
    enableNpcLoop: options?.enableNpcLoop ?? true,
    isProduction: config.isProduction,
    isAdmin: (userId) => (config.adminUserIds ?? []).includes(userId),
    deepways: config.deepways,
    ownedKeywords: (userId) => {
      if (profiles.grantStarterKeywords(userId).length > 0) roomManager.pushCombatProgress(userId, profiles.getCombatProgress(userId));
      return profiles.listKeywords(userId);
    },
    initialArcadeScores: profiles.getArcadeHighScores(5, 'star-catch'),
    initialArcadeScoresByGame: profiles.getAllArcadeHighScores(5),
    onRecordArcadeScore: (userId, username, score, gameId) =>
      profiles.recordArcadeScore(userId, username, score, gameId),
    getInitialHeldItem: (userId) => profiles.getEconomy(userId).equippedItemId,
    onPlayerAction: (userId, action) => {
      switch (action.kind) {
        case 'move':
        case 'npc_talk':
          analytics.track(userId, action.kind);
          return;
        case 'build_change':
          analytics.track(userId, 'build_change', { weapons: action.weapons });
          return;
        case 'dungeon_enter':
          // Deepways never counts as a route entry (#391)
          if (action.mode === 'deepways') {
            analytics.track(userId, 'run_start', { mode: 'deepways', zone: action.dungeonId, difficulty: action.difficulty });
          } else {
            analytics.track(userId, 'dungeon_enter', { dungeonId: action.dungeonId, difficulty: action.difficulty });
          }
          return;
        case 'run_floor':
          analytics.track(userId, 'run_floor', { mode: 'deepways', floor: action.floor });
          return;
      }
      if (action.kind === 'arcade_score') {
        recordActivity('minigame');
        if (action.score >= 5) {
          const now = Date.now();
          const lastAward = arcadeRewardCooldowns.get(userId) ?? 0;
          if (now - lastAward < ARCADE_REWARD_COOLDOWN_MS) return;
          arcadeRewardCooldowns.set(userId, now);
          if (arcadeRewardCooldowns.size > 1000) {
            for (const [id, at] of arcadeRewardCooldowns) {
              if (now - at >= ARCADE_REWARD_COOLDOWN_MS) arcadeRewardCooldowns.delete(id);
            }
          }
          const res = profiles.awardSunbeams(userId, 5);
          if (res.granted > 0) {
            roomManager.pushEconomyUpdate(
              userId,
              res.economy,
              `+${res.granted} ☀ Arcade bonus!`
            );
          }
        }
        return;
      }

      const res = profiles.advanceErrand(userId, action);
      if (res.updated && res.economy) {
        if (res.completed) {
          recordActivity('errand');
          analytics.track(userId, 'quest_done');
          const item = getPocketItemDef(res.completed.rewardItemId);
          roomManager.pushEconomyUpdate(
            userId,
            res.economy,
            `Errand complete: ${res.completed.errandTitle} (+${res.completed.granted} ☀ ${item.emoji})`
          );
        } else {
          roomManager.pushEconomyUpdate(userId, res.economy);
        }
      }
    },
    onBrewComplete: (info) => {
      recordActivity('brew');
      const recipe = getBrewRecipeDef(info.recipeId);
      const hostRes = profiles.awardSunbeams(info.hostUserId, BREW_HOST_SUNBEAM_BONUS, {
        bonusItemId: recipe.itemId,
      });
      roomManager.pushEconomyUpdate(
        info.hostUserId,
        hostRes.economy,
        `${recipe.emoji} Brewed ${recipe.name}!`
      );
      roomManager.setUserHeldItem(info.hostUserId, recipe.itemId);

      const uniqueHelpers = new Set(info.helperUserIds);
      for (const helperUserId of uniqueHelpers) {
        if (helperUserId === info.hostUserId) continue;
        const helperRes = profiles.awardSunbeams(helperUserId, BREW_HELPER_SUNBEAM_TIP, {
          bonusItemId: recipe.itemId,
        });
        roomManager.pushEconomyUpdate(
          helperUserId,
          helperRes.economy,
          `${recipe.emoji} Helped brew ${recipe.name} (+${helperRes.granted} ☀)`
        );
      }
    },
    onMinigameReward: (userId, baseSunbeams, toast) => {
      recordActivity('minigame');
      const res = profiles.awardSunbeams(userId, baseSunbeams);
      const formattedToast = res.granted > 0 ? `${toast} +${res.granted} ☀` : toast;
      roomManager.pushEconomyUpdate(userId, res.economy, formattedToast);
    },
    onCombatReward: (userId, sunbeams, enemyName, masteryXp, stance) => {
      recordActivity('minigame');
      const res = profiles.awardSunbeams(userId, sunbeams);
      const toast =
        res.granted > 0 ? `⚔️ ${enemyName} (+${res.granted} ☀)` : `⚔️ ${enemyName}`;
      roomManager.pushEconomyUpdate(userId, res.economy, toast);
      if (masteryXp > 0) {
        const progress = profiles.awardCombatMastery(userId, stance, masteryXp);
        roomManager.pushCombatProgress(userId, progress);
      }
    },
    getInitialCombatProgress: (userId) => profiles.getCombatProgress(userId),
    onCombatLoadoutChanged: (userId, loadout) => {
      const progress = profiles.saveCombatLoadout(userId, loadout);
      roomManager.pushCombatProgress(userId, progress);
    },
    onCombatSelectTitle: (userId, title) => {
      const progress = profiles.setCombatActiveTitle(userId, title);
      roomManager.pushCombatProgress(userId, progress);
    },
    onDungeonWiped: (userIds, dungeonId, difficulty, roomsCleared) => {
      for (const userId of userIds) analytics.track(userId, 'dungeon_wipe', { dungeonId, difficulty, roomsCleared });
    },
    onDungeonCleared: (userIds, dungeonId, difficulty) => {
      for (const userId of userIds) analytics.track(userId, 'dungeon_clear', { dungeonId, difficulty });
      recordActivity('minigame');
    },
    // Every run ending: one record, then payouts to the players still inside; replays pay nothing (#130)
    onDungeonRunEnded: ({ record, players, presentAccountIds, stanceByAccount }) => {
      profiles.recordDungeonRun(record, players);
      const dungeonId = record.dungeonId as DungeonId;
      const def = DUNGEON_DEFS[dungeonId];
      const mode = record.dungeonId === DEEPWAYS_RECORD_KEY ? 'deepways' : 'route';
      // Quit point: the last node id; a Deepways id is `<floor index>.<room index>`
      const quitAt = record.outcome === 'ABANDONED' ? (record.path.at(-1)?.id ?? null) : null;
      for (const p of players) {
        analytics.track(p.accountId, 'run_end', {
          mode,
          runId: record.runId,
          dungeonId: record.dungeonId,
          outcome: record.outcome,
          durationMs: record.activeElapsedMs,
          deaths: p.deaths,
          quitAt,
        });
      }
      if (record.outcome === 'ABANDONED') {
        if (mode === 'route') {
          for (const p of players) analytics.track(p.accountId, 'dungeon_abandon', { dungeonId, difficulty: record.difficulty });
        }
        return;
      }
      if (record.isUnranked) return;
      if (record.outcome === 'DEFEAT') {
        // Partial payout only: no gear, title or clear count; mastery XP was already earned per kill
        const payout = wipePayoutSunbeams(dungeonId, record.difficulty, record.roomsCleared);
        if (payout <= 0) return;
        for (const userId of presentAccountIds) {
          const { economy, granted } = profiles.awardSunbeams(userId, payout);
          roomManager.pushEconomyUpdate(userId, economy, `${def.name} · Defeat · +${granted} ☀`);
        }
        return;
      }
      for (const userId of presentAccountIds) {
        const clear = profiles.recordDungeonClear(userId, dungeonId, record.difficulty, {
          rank: record.rank,
          stance: stanceByAccount[userId] ?? null,
        });
        const rewardParts: string[] = [];
        if (record.rank) rewardParts.push(`Rank ${record.rank}`);
        if (clear.granted > 0) rewardParts.push(`+${clear.granted} ☀`);
        if (clear.newUnlocks.length > 0) {
          rewardParts.push(clear.newUnlocks.map((id) => getCombatGearDef(id)?.name ?? id).join(', '));
        }
        if (clear.newTitle) rewardParts.push(`Title: ${clear.newTitle}`);
        const suffix = rewardParts.length > 0 ? ` · ${rewardParts.join(' · ')}` : '';
        roomManager.pushEconomyUpdate(userId, clear.economy, `🏆 ${def.name} Cleared!${suffix}`);
        roomManager.pushCombatProgress(userId, clear.progress);
      }
    },
    // Deepways chests (#385): their own payout, never recordDungeonClear
    onDeepwaysLoot: (req) => {
      const gains = payDeepwaysLoot(profiles, req);
      for (const [userId, gain] of gains) {
        // A rank grant with no keyword left pays nothing: no toast
        if (!gain.granted && !gain.itemId && !gain.keywordId && !gain.pocketFull) continue;
        roomManager.pushEconomyUpdate(userId, gain.economy, lootToast(req.source, gain, (id) => getPocketItemDef(id)?.name ?? id));
        if (gain.keywordId) roomManager.pushCombatProgress(userId, profiles.getCombatProgress(userId));
      }
      return gains;
    },
    getInitialClubBadge: (userId) => profiles.getClubBadge(userId),
    getClubLoungeSnapshot: (clubId, viewerUserId) =>
      profiles.getClubLoungeSnapshot(clubId, viewerUserId),
    onClubSetLayout: (userId, clubId, layout) => profiles.setClubLayout(userId, clubId, layout),
    onClubVibePulse: (clubId, delta) => profiles.addClubVibe(clubId, delta),
    lofts: profiles,
    isUsernameTaken: (name, excludeId) => profiles.isUsernameTaken(name, excludeId),
  });
  const trading = new TradingManager(profiles, roomManager);
  roomManager.attachTradingHandler(trading);
  const partyManager = new PartyManager(roomManager);
  roomManager.attachPartyHandler(partyManager);
  const room = roomManager.getDefaultRoom();

  app.use('*', async (c, next) => {
    const start = performance.now();
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');

    const pathname = c.req.path;
    if (pathname !== '/metrics') {
      metrics.recordHttpRequest(pathname, c.res.status, performance.now() - start);
      if (c.req.method === 'POST' && c.res.status >= 200 && c.res.status < 300) {
        if (pathname === '/api/codex/fish/complete') {
          recordActivity('fish_catch');
        } else if (pathname === '/api/codex/forage') {
          recordActivity('forage');
        }
      }
    }
  });

  // CSRF: a browser always sends Origin on cross-site writes. No Origin means a non-browser client without the victim's cookie (#86).
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('origin');
    if (origin && c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      let host = '';
      try {
        host = new URL(origin).host;
      } catch {
        // malformed Origin: refuse below
      }
      if (origin !== config.clientOrigin && host !== c.req.header('host')) {
        return c.json({ error: 'Bad origin' }, 403);
      }
    }
    await next();
  });

  app.use('/api/auth/guest', async (c, next) => {
    if (c.req.method === 'POST') {
      const ip = getClientIp(c.req.raw.headers, getRemoteAddress(c), config.isProduction);
      const verdict = guestLimiter.allow(
        ip,
        Date.now(),
        config.isProduction ? COMBAT_TUNING.economy.guestsPerIpPerHour : 1000
      );
      if (!verdict.ok) {
        c.header('Retry-After', String(Math.ceil(verdict.retryAfterMs / 1000)));
        return c.json({ error: 'Too many requests.' }, 429);
      }
    }
    await next();
  });

  app.get('/api/health', (c) => {
    const dbOk = profiles.ping();
    const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);
    const memoryMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;
    return c.json(
      {
        ok: dbOk,
        dbOk,
        uptimeSec,
        memoryMb,
        room: room.roomName,
        online: roomManager.getTotalOnline(),
        rooms: roomManager.getRoomSummaries(),
        discordConfigured: config.isDiscordConfigured,
      },
      dbOk ? 200 : 503
    );
  });

  app.get('/metrics', (c) => {
    if (config.isProduction) {
      const authHeader = c.req.header('authorization');
      const hasValidToken =
        Boolean(config.metricsToken) && authHeader === `Bearer ${config.metricsToken}`;
      const viaPublicProxy = Boolean(
        c.req.header('fly-client-ip') || c.req.header('x-forwarded-for')
      );
      const remoteAddr = getRemoteAddress(c);
      if (!hasValidToken && (viaPublicProxy || !isInternalAddress(remoteAddr))) {
        return c.text('Forbidden', 403);
      }
    }

    const body = metrics.renderPrometheus({
      onlineTotal: roomManager.getTotalOnline(),
      rooms: roomManager.getRoomSummaries(),
      sqliteBytes: profiles.getDatabaseSizeBytes(),
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      rssBytes: process.memoryUsage().rss,
      version: appVersion,
    });
    return c.text(body, 200, {
      'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
      'Cache-Control': 'no-store',
    });
  });

  app.post('/api/feedback', async (c) => {
    const cookies = parseCookies(c.req.header('cookie'));
    const sessionUser = verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);
    if (!sessionUser) return c.json({ error: 'Not signed in' }, 401);

    const ip = getClientIp(c.req.raw.headers, getRemoteAddress(c), config.isProduction);
    const userLimit = feedbackLimiter.allow(`u:${sessionUser.id}`);
    if (!userLimit.ok) {
      c.header('Retry-After', String(Math.ceil(userLimit.retryAfterMs / 1000)));
      return c.json({ error: 'Too many requests.' }, 429);
    }
    const ipLimit = feedbackLimiter.allow(`ip:${ip}`);
    if (!ipLimit.ok) {
      c.header('Retry-After', String(Math.ceil(ipLimit.retryAfterMs / 1000)));
      return c.json({ error: 'Too many requests.' }, 429);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = FeedbackSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid feedback payload' }, 400);

    const roomId =
      parsed.data.roomId || roomManager.getUserRoomId(sessionUser.id) || 'sunbeam-plaza';
    const saved = profiles.saveFeedback({
      userId: sessionUser.id,
      username: sessionUser.username,
      roomId,
      category: parsed.data.category,
      message: parsed.data.message,
      viewport: parsed.data.viewport,
      userAgent: c.req.header('user-agent'),
    });

    recordActivity('feedback');
    logEvent(config.isProduction, 'info', 'feedback_submitted', {
      id: saved.id,
      userId: sessionUser.id,
      roomId,
      category: parsed.data.category,
    });

    // postWebhook blocks @everyone / role / user pings in player text (#86)
    void postWebhook(
      config.feedbackWebhookUrl,
      `**[${parsed.data.category.toUpperCase()}]** \`${sessionUser.username}\` in \`${roomId}\`${parsed.data.viewport ? ` (${parsed.data.viewport})` : ''}\n${parsed.data.message}`
    );

    return c.json({ ok: true, id: saved.id });
  });

  app.post('/api/client-error', async (c) => {
    const ip = getClientIp(c.req.raw.headers, getRemoteAddress(c), config.isProduction);
    if (!clientErrorLimiter.allow(`ip:${ip}`).ok) return c.body(null, 429);
    const parsed = ClientErrorSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.body(null, 400);

    const cookies = parseCookies(c.req.header('cookie'));
    const sessionUser = verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);
    reportError('client', parsed.data.message.slice(0, 300), trimStack(parsed.data.stack), {
      source: parsed.data.source,
      userId: sessionUser?.id,
      userAgent: c.req.header('user-agent')?.slice(0, 200),
    });
    return c.body(null, 204);
  });

  const closeLiveSocket = (userId: string) => {
    const live = liveSocketByUser.get(userId);
    if (!live) return;
    live.cleanup();
    live.ws.close(WS_CLOSE_SIGNED_OUT, 'Signed out');
  };
  app.route('/api/admin', createAdminRouter(config, profiles, roomManager, metrics, startedAt, analytics, closeLiveSocket));
  app.route('/api/auth', createAuthRouter(
    config,
    profiles,
    (userId, provider) => analytics.track(userId, 'account_created', { provider }),
    closeLiveSocket
  ));
  app.route('/api/social', createSocialRouter(config, profiles, roomManager, (userId) =>
      analytics.track(userId, 'quest_done')
    ));
  app.route('/api/clubs', createClubsRouter(config, profiles, roomManager));
  app.route('/api/economy', createEconomyRouter(config, profiles, roomManager));
  app.route('/api/codex', createCodexRouter(config, profiles, roomManager));

  // Serve built client assets when dist/client exists
  const staticDir = options?.staticDir ?? path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(staticDir)) {
    app.get('*', (c) => {
      const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
      const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(staticDir, safePath);
      const isIndexFallback = !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory();
      if (isIndexFallback) {
        filePath = path.join(staticDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const content = fs.readFileSync(filePath);
      const isAsset = !isIndexFallback && c.req.path.startsWith('/assets/');
      const cacheControl = isAsset
        ? 'public, max-age=31536000, immutable'
        : path.basename(filePath) === 'index.html'
          ? 'no-cache'
          : 'public, max-age=3600';
      return new Response(content, {
        headers: {
          'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
          'Cache-Control': cacheControl,
        },
      });
    });
  }

  const requestListener = getRequestListener(app.fetch);
  const httpServer = http.createServer(requestListener);

  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD_BYTES });
  const wsAlive = new WeakMap<WebSocket, boolean>();
  const heartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (wsAlive.get(client) === false) {
        client.terminate();
        continue;
      }
      wsAlive.set(client, false);
      client.ping();
    }
  }, WS_HEARTBEAT_MS);
  heartbeatTimer.unref();

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (config.isProduction && origin) {
      const normalizedOrigin = origin.replace(/\/$/, '');
      if (normalizedOrigin !== config.clientOrigin) {
        logEvent(config.isProduction, 'warn', 'ws_origin_rejected', { origin });
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    const cookies = parseCookies(req.headers.cookie);
    const sessionUser = verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);
    if (!sessionUser) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const clientIp = getClientIp(req.headers, req.socket.remoteAddress, config.isProduction);
    const currentForIp = activeWsByIp.get(clientIp) ?? 0;
    if (currentForIp >= maxWsPerIp) {
      metrics.wsRateLimitedTotal += 1;
      logEvent(config.isProduction, 'warn', 'ws_ip_limit_exceeded', {
        ip: clientIp,
        active: currentForIp,
      });
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }

    const hydratedUser = hydrateUserFromStore(sessionUser, profiles);

    wss.handleUpgrade(req, socket, head, (ws) => {
      activeWsByIp.set(clientIp, (activeWsByIp.get(clientIp) ?? 0) + 1);
      wss.emit('connection', ws, req, hydratedUser, clientIp);
    });
  });

  wss.on(
    'connection',
    (ws: WebSocket, req: http.IncomingMessage, user: AuthUser, clientIp = 'local') => {
      metrics.wsConnectionsTotal += 1;
      wsAlive.set(ws, true);
      ws.on('pong', () => {
        wsAlive.set(ws, true);
      });

      const send = (payload: ServerMessage) => {
        if (ws.readyState === WebSocket.OPEN) {
          const text = JSON.stringify(payload);
          metrics.wsMessagesOut += 1;
          metrics.wsBytesOut += text.length;
          ws.send(text);
        }
      };

      const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
      const requestedRoom = url.searchParams.get('room');
      const initialRoom: RoomId =
        requestedRoom && isValidRoomId(requestedRoom) ? requestedRoom : 'sunbeam-plaza';

      const previous = liveSocketByUser.get(user.id);
      if (previous) {
        // Remove the old player first, so this connection gets the plain user id
        previous.cleanup();
        previous.ws.close(WS_CLOSE_REPLACED, 'Logged in elsewhere');
      }
      const connectionId = roomManager.addPlayer(user, send, initialRoom);
      profiles.touchLastSeen(user.id);
      const sessionStartedAt = Date.now();
      analytics.track(user.id, 'session_start', { provider: user.provider });

      ws.on('message', (data) => {
        // A replaced socket shares the plain user id with its successor: drop its late messages
        if (cleanedUp) return;
        const text = typeof data === 'string' ? data : data.toString('utf8');
        metrics.wsMessagesIn += 1;
        metrics.wsBytesIn += text.length;
        if (
          text.includes('"chat"') ||
          text.includes('"trade_confirm"') ||
          text.includes('"stall_buy"')
        ) {
          try {
            const parsed = JSON.parse(text) as { type?: unknown };
            if (parsed.type === 'chat') {
              recordActivity('chat');
            } else if (parsed.type === 'trade_confirm') {
              recordActivity('trade');
            } else if (parsed.type === 'stall_buy') {
              recordActivity('stall_sale');
            }
          } catch {
            // Room handler reports invalid JSON
          }
        }
        try {
          roomManager.handleClientRawMessage(connectionId, text);
        } catch (err) {
          metrics.wsErrorsTotal += 1;
          const error = err instanceof Error ? err : new Error(String(err));
          reportError('server', error.message, trimStack(error.stack), {
            where: 'ws_message',
            userId: user.id,
          });
          send({ type: 'error', message: 'Action failed.' });
        }
      });

      let cleanedUp = false;
      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        metrics.wsDisconnectsTotal += 1;
        const count = activeWsByIp.get(clientIp) ?? 0;
        if (count <= 1) {
          activeWsByIp.delete(clientIp);
        } else {
          activeWsByIp.set(clientIp, count - 1);
        }
        wsAlive.delete(ws);
        if (liveSocketByUser.get(user.id)?.ws === ws) liveSocketByUser.delete(user.id);
        roomManager.removePlayer(connectionId);
        profiles.touchLastSeen(user.id);
        analytics.track(user.id, 'session_end', { durationMs: Date.now() - sessionStartedAt });
      };

      liveSocketByUser.set(user.id, { ws, cleanup });

      ws.on('close', (code) => {
        metrics.recordWsClose(code);
        cleanup();
      });

      ws.on('error', (err) => {
        metrics.wsErrorsTotal += 1;
        logEvent(config.isProduction, 'warn', 'ws_socket_error', {
          userId: user.id,
          error: err instanceof Error ? err.message : String(err),
        });
        cleanup();
      });
    }
  );

  return {
    app,
    httpServer,
    wss,
    room,
    roomManager,
    partyManager,
    profiles,
    metrics,
    analytics,
    close: async () => {
      clearInterval(heartbeatTimer);
      metrics.stop();
      roomManager.stopAll();
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      analytics.close();
      profiles.close();
    },
  };
}
