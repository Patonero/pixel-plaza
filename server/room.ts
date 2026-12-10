import crypto from 'node:crypto';
import {
  ClientMessageSchema,
  type AuthUser,
  type ChatMessage,
  type Direction,
  type EmoteId,
  type PlayerState,
  type ServerMessage,
} from '../shared/protocol.js';
import { getSpawnPoint, resolveCollisions } from '../shared/world.js';

export type SendFn = (payload: ServerMessage) => void;

interface ConnectedClient {
  connectionId: string;
  player: PlayerState;
  send: SendFn;
  chatTimestamps: number[];
}

interface SeededNpc {
  player: PlayerState;
  waypoints: readonly { x: number; y: number }[];
  waypointIndex: number;
  lines: readonly string[];
  emotes: readonly EmoteId[];
}

const MAX_CHAT_HISTORY = 50;
const CHAT_RATE_WINDOW_MS = 4000;
const CHAT_RATE_MAX = 5;

function createSeededNpcs(): SeededNpc[] {
  return [
    {
      player: {
        id: 'npc-milo',
        username: 'Milo',
        provider: 'npc',
        avatarId: 'mochi',
        x: 285,
        y: 185,
        facing: 'down',
        lastMessage: null,
        lastEmote: null,
      },
      waypoints: [
        { x: 285, y: 185 },
        { x: 185, y: 205 },
        { x: 310, y: 245 },
      ],
      waypointIndex: 0,
      lines: [
        'Fresh oat lattes at the Café Terrace!',
        'Click anywhere or use WASD to wander around.',
        'Love the vibe in Sunbeam Plaza today.',
      ],
      emotes: ['wave', 'heart', 'sparkle'],
    },
    {
      player: {
        id: 'npc-pip',
        username: 'Pip',
        provider: 'npc',
        avatarId: 'sprout',
        x: 890,
        y: 235,
        facing: 'left',
        lastMessage: null,
        lastEmote: null,
      },
      waypoints: [
        { x: 890, y: 235 },
        { x: 740, y: 315 },
        { x: 950, y: 195 },
      ],
      waypointIndex: 0,
      lines: [
        'The sakura petals are drifting nicely today.',
        'Switch avatars anytime from the top-right chip!',
        'No quests, no combat—just good company.',
      ],
      emotes: ['sparkle', 'wave', 'laugh'],
    },
    {
      player: {
        id: 'npc-nova',
        username: 'Nova',
        provider: 'npc',
        avatarId: 'cosmo',
        x: 325,
        y: 615,
        facing: 'left',
        lastMessage: null,
        lastEmote: null,
      },
      waypoints: [
        { x: 325, y: 615 },
        { x: 240, y: 545 },
        { x: 345, y: 665 },
      ],
      waypointIndex: 0,
      lines: [
        'Pull up a spot by the campfire!',
        'Press 1–5 to pop a quick emote.',
        'Open a second tab if you want to test multiplayer!',
      ],
      emotes: ['party', 'heart', 'sparkle'],
    },
  ];
}

export class PlazaRoom {
  readonly roomName = 'Sunbeam Plaza';
  private clients = new Map<string, ConnectedClient>();
  private npcs: SeededNpc[];
  private chatHistory: ChatMessage[] = [];
  private npcTimer: ReturnType<typeof setInterval> | null = null;
  private npcTickCount = 0;

  constructor(options?: { enableNpcLoop?: boolean }) {
    this.npcs = createSeededNpcs();
    this.chatHistory.push({
      id: 'welcome-seed',
      playerId: 'npc-milo',
      username: 'Milo',
      provider: 'npc',
      avatarId: 'mochi',
      text: 'Welcome to Sunbeam Plaza! Walk around and say hi.',
      timestamp: Date.now(),
    });

    if (options?.enableNpcLoop !== false) {
      this.startNpcLoop();
    }
  }

  startNpcLoop(intervalMs = 4500): void {
    if (this.npcTimer) return;
    this.npcTimer = setInterval(() => this.tickNpc(), intervalMs);
  }

  stopNpcLoop(): void {
    if (this.npcTimer) {
      clearInterval(this.npcTimer);
      this.npcTimer = null;
    }
  }

  getAllPlayers(): PlayerState[] {
    const npcStates = this.npcs.map((n) => n.player);
    const humanStates = Array.from(this.clients.values()).map((c) => c.player);
    return [...npcStates, ...humanStates];
  }

  getChatHistory(): ChatMessage[] {
    return [...this.chatHistory];
  }

  addPlayer(user: AuthUser, send: SendFn): string {
    // Allow multiple browser tabs even with the same session by giving each connection a unique presence ID
    const connectionId = this.clients.has(user.id)
      ? `${user.id}#${crypto.randomUUID().slice(0, 4)}`
      : user.id;

    const spawn = getSpawnPoint();
    const player: PlayerState = {
      id: connectionId,
      username: user.username,
      provider: user.provider,
      discordAvatarUrl: user.discordAvatarUrl ?? null,
      avatarId: user.avatarId,
      statusText: user.statusText ?? null,
      nameColor: user.nameColor ?? 'default',
      x: spawn.x,
      y: spawn.y,
      facing: 'down',
      lastMessage: null,
      lastEmote: null,
    };

    const client: ConnectedClient = {
      connectionId,
      player,
      send,
      chatTimestamps: [],
    };
    this.clients.set(connectionId, client);

    send({
      type: 'welcome',
      roomName: this.roomName,
      selfId: connectionId,
      players: this.getAllPlayers(),
      chatHistory: this.getChatHistory(),
    });

    this.broadcastExcept(connectionId, {
      type: 'player_join',
      player,
    });

    return connectionId;
  }

  removePlayer(connectionId: string): void {
    if (!this.clients.delete(connectionId)) return;
    this.broadcast({
      type: 'player_leave',
      id: connectionId,
    });
  }

  handleClientRawMessage(connectionId: string, rawText: string): void {
    const client = this.clients.get(connectionId);
    if (!client) return;

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      client.send({ type: 'error', message: 'Malformed message' });
      return;
    }

    const result = ClientMessageSchema.safeParse(parsedJson);
    if (!result.success) {
      client.send({ type: 'error', message: 'Invalid action payload' });
      return;
    }

    const msg = result.data;
    switch (msg.type) {
      case 'move': {
        const resolved = resolveCollisions(msg.x, msg.y);
        client.player.x = resolved.x;
        client.player.y = resolved.y;
        client.player.facing = msg.facing;
        this.broadcastExcept(connectionId, {
          type: 'player_move',
          id: connectionId,
          x: resolved.x,
          y: resolved.y,
          facing: msg.facing,
        });
        break;
      }
      case 'chat': {
        const now = Date.now();
        client.chatTimestamps = client.chatTimestamps.filter(
          (ts) => now - ts < CHAT_RATE_WINDOW_MS
        );
        if (client.chatTimestamps.length >= CHAT_RATE_MAX) {
          client.send({ type: 'error', message: 'Slow down a tiny bit!' });
          return;
        }
        client.chatTimestamps.push(now);

        const chatMessage: ChatMessage = {
          id: crypto.randomUUID(),
          playerId: connectionId,
          username: client.player.username,
          provider: client.player.provider,
          avatarId: client.player.avatarId,
          text: msg.text,
          timestamp: now,
        };

        client.player.lastMessage = { text: msg.text, timestamp: now };
        this.pushChat(chatMessage);
        this.broadcast({ type: 'chat', message: chatMessage });
        break;
      }
      case 'emote': {
        const now = Date.now();
        client.player.lastEmote = { emote: msg.emote, timestamp: now };
        this.broadcast({
          type: 'emote',
          id: connectionId,
          emote: msg.emote,
          timestamp: now,
        });
        break;
      }
      case 'avatar': {
        client.player.avatarId = msg.avatarId;
        this.broadcast({
          type: 'player_avatar',
          id: connectionId,
          avatarId: msg.avatarId,
        });
        break;
      }
      case 'profile': {
        if (msg.statusText !== undefined) {
          client.player.statusText = msg.statusText.length > 0 ? msg.statusText : null;
        }
        if (msg.nameColor !== undefined) {
          client.player.nameColor = msg.nameColor;
        }
        this.broadcast({
          type: 'player_profile',
          id: connectionId,
          statusText: client.player.statusText ?? null,
          nameColor: client.player.nameColor ?? 'default',
        });
        break;
      }
    }
  }

  tickNpc(): void {
    if (this.clients.size === 0) return;

    this.npcTickCount += 1;
    const npc = this.npcs[this.npcTickCount % this.npcs.length];
    if (!npc) return;

    // Stroll to next waypoint
    npc.waypointIndex = (npc.waypointIndex + 1) % npc.waypoints.length;
    const target = npc.waypoints[npc.waypointIndex];
    if (target) {
      const dx = target.x - npc.player.x;
      const dy = target.y - npc.player.y;
      let facing: Direction = npc.player.facing;
      if (Math.abs(dx) > Math.abs(dy)) {
        facing = dx >= 0 ? 'right' : 'left';
      } else {
        facing = dy >= 0 ? 'down' : 'up';
      }
      const resolved = resolveCollisions(target.x, target.y);
      npc.player.x = resolved.x;
      npc.player.y = resolved.y;
      npc.player.facing = facing;

      this.broadcast({
        type: 'player_move',
        id: npc.player.id,
        x: resolved.x,
        y: resolved.y,
        facing,
      });
    }

    // Occasionally pop an emote or cozy line (never spammy)
    if (this.npcTickCount % 4 === 0) {
      const line = npc.lines[Math.floor(Math.random() * npc.lines.length)];
      if (line) {
        const now = Date.now();
        const chatMessage: ChatMessage = {
          id: crypto.randomUUID(),
          playerId: npc.player.id,
          username: npc.player.username,
          provider: 'npc',
          avatarId: npc.player.avatarId,
          text: line,
          timestamp: now,
        };
        npc.player.lastMessage = { text: line, timestamp: now };
        this.pushChat(chatMessage);
        this.broadcast({ type: 'chat', message: chatMessage });
      }
    } else if (this.npcTickCount % 2 === 0) {
      const emote = npc.emotes[Math.floor(Math.random() * npc.emotes.length)] ?? 'wave';
      const now = Date.now();
      npc.player.lastEmote = { emote, timestamp: now };
      this.broadcast({
        type: 'emote',
        id: npc.player.id,
        emote,
        timestamp: now,
      });
    }
  }

  private pushChat(message: ChatMessage): void {
    this.chatHistory.push(message);
    if (this.chatHistory.length > MAX_CHAT_HISTORY) {
      this.chatHistory.splice(0, this.chatHistory.length - MAX_CHAT_HISTORY);
    }
  }

  private broadcast(payload: ServerMessage): void {
    for (const client of this.clients.values()) {
      client.send(payload);
    }
  }

  private broadcastExcept(excludedId: string, payload: ServerMessage): void {
    for (const client of this.clients.values()) {
      if (client.connectionId !== excludedId) {
        client.send(payload);
      }
    }
  }
}
