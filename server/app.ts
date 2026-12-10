import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { getRequestListener } from '@hono/node-server';
import { WebSocketServer, WebSocket } from 'ws';
import type { AuthUser, ServerMessage } from '../shared/protocol.js';
import type { AppConfig } from './config.js';
import { createAuthRouter } from './auth.js';
import { ProfileStore } from './db.js';
import { PlazaRoom, RoomManager } from './room.js';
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
  const roomManager = new RoomManager({
    enableNpcLoop: options?.enableNpcLoop ?? true,
    initialArcadeScores: profiles.getTopArcadeScores(5),
    onRecordArcadeScore: (username, score) => profiles.recordArcadeScore(username, score),
  });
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

    const saved = profiles.getProfile(sessionUser.id);
    const hydratedUser: AuthUser = saved
      ? {
          ...sessionUser,
          avatarId: saved.avatarId,
          avatarCustom: saved.avatarCustom,
          statusText: saved.statusText,
          nameColor: saved.nameColor,
        }
      : sessionUser;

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
      roomManager.handleClientRawMessage(connectionId, text);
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
