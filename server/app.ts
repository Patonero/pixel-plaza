import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { getRequestListener } from '@hono/node-server';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BREW_HELPER_SUNBEAM_TIP,
  BREW_HOST_SUNBEAM_BONUS,
  getBrewRecipeDef,
} from '../shared/activities.js';
import { getPocketItemDef } from '../shared/economy.js';
import type { AuthUser, ServerMessage } from '../shared/protocol.js';
import type { AppConfig } from './config.js';
import { createAuthRouter, hydrateUserFromStore } from './auth.js';
import { createCodexRouter } from './codex.js';
import { ProfileStore } from './db.js';
import { createEconomyRouter } from './economy.js';
import { PlazaRoom, RoomManager } from './room.js';
import { createSocialRouter } from './social.js';
import { TradingManager } from './trading.js';
import { isValidRoomId, type RoomId } from '../shared/world.js';
import { SESSION_COOKIE_NAME, parseCookies, verifySession } from './session.js';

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
  profiles: ProfileStore;
  close: () => Promise<void>;
}

export function createPlazaServer(
  config: AppConfig,
  options?: { enableNpcLoop?: boolean; staticDir?: string; databasePath?: string }
): PlazaServerInstance {
  const app = new Hono();
  const profiles = new ProfileStore(options?.databasePath ?? config.databasePath);
  const arcadeRewardCooldowns = new Map<string, number>();
  const ARCADE_REWARD_COOLDOWN_MS = 15_000;
  const roomManager = new RoomManager({
    enableNpcLoop: options?.enableNpcLoop ?? true,
    initialArcadeScores: profiles.getArcadeHighScores(5, 'star-catch'),
    initialArcadeScoresByGame: profiles.getAllArcadeHighScores(5),
    onRecordArcadeScore: (username, score, gameId) =>
      profiles.recordArcadeScore(username, score, gameId),
    getInitialHeldItem: (userId) => profiles.getEconomy(userId).equippedItemId,
    onPlayerAction: (userId, action) => {
      if (action.kind === 'arcade_score') {
        if (action.score >= 5) {
          const now = Date.now();
          const lastAward = arcadeRewardCooldowns.get(userId) ?? 0;
          if (now - lastAward < ARCADE_REWARD_COOLDOWN_MS) return;
          arcadeRewardCooldowns.set(userId, now);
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
      const res = profiles.awardSunbeams(userId, baseSunbeams);
      const formattedToast = res.granted > 0 ? `${toast} +${res.granted} ☀` : toast;
      roomManager.pushEconomyUpdate(userId, res.economy, formattedToast);
    },
  });
  const trading = new TradingManager(profiles, roomManager);
  roomManager.attachTradingHandler(trading);
  const room = roomManager.getDefaultRoom();

  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      room: room.roomName,
      online: roomManager.getTotalOnline(),
      rooms: roomManager.getRoomSummaries(),
      discordConfigured: config.isDiscordConfigured,
    });
  });

  app.route('/api/auth', createAuthRouter(config, profiles));
  app.route('/api/social', createSocialRouter(config, profiles, roomManager));
  app.route('/api/economy', createEconomyRouter(config, profiles, roomManager));
  app.route('/api/codex', createCodexRouter(config, profiles, roomManager));

  // Serve built client assets when dist/client exists
  const staticDir = options?.staticDir ?? path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(staticDir)) {
    app.get('*', (c) => {
      const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
      const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(staticDir, safePath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(staticDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const content = fs.readFileSync(filePath);
      return new Response(content, {
        headers: {
          'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
        },
      });
    });
  }

  const requestListener = getRequestListener(app.fetch);
  const httpServer = http.createServer(requestListener);

  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const sessionUser = verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret);
    if (!sessionUser) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const hydratedUser = hydrateUserFromStore(sessionUser, profiles);

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, hydratedUser);
    });
  });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage, user: AuthUser) => {
    const send = (payload: ServerMessage) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const requestedRoom = url.searchParams.get('room');
    const initialRoom: RoomId =
      requestedRoom && isValidRoomId(requestedRoom) ? requestedRoom : 'sunbeam-plaza';

    const connectionId = roomManager.addPlayer(user, send, initialRoom);

    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      try {
        roomManager.handleClientRawMessage(connectionId, text);
      } catch (err) {
        console.error('[ws] Unhandled message error:', err);
        send({ type: 'error', message: 'Action failed.' });
      }
    });

    ws.on('close', () => {
      roomManager.removePlayer(connectionId);
    });

    ws.on('error', () => {
      roomManager.removePlayer(connectionId);
    });
  });

  return {
    app,
    httpServer,
    wss,
    room,
    roomManager,
    profiles,
    close: async () => {
      roomManager.stopAll();
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      profiles.close();
    },
  };
}
