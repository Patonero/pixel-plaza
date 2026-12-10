import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, afterEach } from 'vitest';
import {
  ROOM_IDS,
  findNearestProp,
  findPath,
  findTriggeredPortal,
  getActiveSeason,
  hasLineOfSight,
  resolveCollisions,
  WORLD_HEIGHT,
  WORLD_PADDING,
  WORLD_WIDTH,
} from '../shared/world.js';
import {
  AVATAR_PRESETS,
  NAME_COLORS,
  isValidAvatarId,
  isValidNameColorId,
  resolveAvatarAppearance,
} from '../shared/avatars.js';
import { signSession, verifySession, SESSION_COOKIE_NAME } from '../server/session.js';
import { ProfileStore } from '../server/db.js';
import { sanitizeChatText } from '../server/moderation.js';
import { PlazaRoom, RoomManager } from '../server/room.js';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import type { AuthUser, ServerMessage } from '../shared/protocol.js';
import type { AppConfig } from '../server/config.js';

const TEST_SECRET = 'test-secret-for-pixel-plaza-unit-tests';

const TEST_USER: AuthUser = {
  id: 'discord-123456',
  username: 'Vonn',
  provider: 'discord',
  discordAvatarUrl: null,
  avatarId: 'cosmo',
  avatarCustom: null,
  statusText: 'Exploring the plaza',
  nameColor: 'amber',
};

describe('shared world & avatars', () => {
  it('seeds 6 distinct starter avatars and 6 curated name colors', () => {
    expect(AVATAR_PRESETS).toHaveLength(6);
    expect(NAME_COLORS).toHaveLength(6);
    expect(isValidAvatarId('sprout')).toBe(true);
    expect(isValidAvatarId('unknown')).toBe(false);
    expect(isValidNameColorId('mint')).toBe(true);
    expect(isValidNameColorId('neon-invalid')).toBe(false);
  });

  it('clamps out-of-bounds positions inside the plaza', () => {
    const pos = resolveCollisions(-100, 9999);
    expect(pos.x).toBeGreaterThanOrEqual(WORLD_PADDING);
    expect(pos.x).toBeLessThanOrEqual(WORLD_WIDTH - WORLD_PADDING);
    expect(pos.y).toBeGreaterThanOrEqual(WORLD_PADDING);
    expect(pos.y).toBeLessThanOrEqual(WORLD_HEIGHT - WORLD_PADDING);
  });

  it('pushes avatars out of the central fountain obstacle', () => {
    const pos = resolveCollisions(605, 400);
    const dist = Math.hypot(pos.x - 600, pos.y - 400);
    expect(dist).toBeGreaterThanOrEqual(73);
  });

  it('uses direct fast-path when clear and A* around obstacles when blocked', () => {
    // Open line-of-sight returns single exact destination
    const direct = findPath('sunbeam-plaza', { x: 420, y: 400 }, { x: 460, y: 460 });
    expect(direct).toHaveLength(1);
    expect(direct[0]).toEqual({ x: 460, y: 460 });

    // Straight across central fountain (600, 400) must route around it
    const start = { x: 460, y: 400 };
    const goal = { x: 740, y: 400 };
    const around = findPath('sunbeam-plaza', start, goal);
    expect(around.length).toBeGreaterThan(1);
    expect(around[around.length - 1]).toEqual(goal);

    // Every segment of the smoothed path stays clear of obstacles
    let prev = start;
    for (const wp of around) {
      expect(hasLineOfSight('sunbeam-plaza', prev, wp)).toBe(true);
      prev = wp;
    }

    // Navigating around bookshelves in Cozy Library
    const libPath = findPath('cozy-library', { x: 740, y: 120 }, { x: 1120, y: 120 });
    expect(libPath.length).toBeGreaterThan(1);
    expect(libPath[libPath.length - 1]).toEqual({ x: 1120, y: 120 });
  });
});

describe('HMAC session cookies', () => {
  it('signs and verifies a valid user session including profile fields', () => {
    const token = signSession(TEST_USER, TEST_SECRET);
    const verified = verifySession(token, TEST_SECRET);
    expect(verified).toEqual(TEST_USER);
  });

  it('rejects tampered tokens or wrong secrets', () => {
    const token = signSession(TEST_USER, TEST_SECRET);
    expect(verifySession(`${token}tampered`, TEST_SECRET)).toBeNull();
    expect(verifySession(token, 'wrong-secret')).toBeNull();
  });
});

describe('SQLite ProfileStore', () => {
  it('persists avatar, status, and name color across database reopen', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-db-'));
    const dbFile = path.join(tmpDir, 'profiles.sqlite');

    try {
      const storeA = new ProfileStore(dbFile);
      storeA.upsertProfile({
        userId: 'discord-42',
        provider: 'discord',
        username: 'Ken',
        avatarId: 'pixel',
        avatarCustom: { outfitColor: 'teal', hairColor: 'silver', accessory: 'cat-beanie' },
        statusText: 'Testing SQLite!',
        nameColor: 'mint',
      });
      storeA.close();

      const storeB = new ProfileStore(dbFile);
      const loaded = storeB.getProfile('discord-42');
      expect(loaded).not.toBeNull();
      expect(loaded?.avatarId).toBe('pixel');
      expect(loaded?.avatarCustom).toEqual({
        outfitColor: 'teal',
        hairColor: 'silver',
        accessory: 'cat-beanie',
      });
      const resolved = resolveAvatarAppearance('pixel', loaded?.avatarCustom);
      expect(resolved.accessory).toBe('cat-beanie');
      expect(loaded?.statusText).toBe('Testing SQLite!');
      expect(loaded?.nameColor).toBe('mint');
      storeB.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('PlazaRoom realtime logic', () => {
  it('welcomes players with seeded NPCs and broadcasts movement, chat, emotes, avatars, and profile updates', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m));
    const idB = room.addPlayer(
      { ...TEST_USER, id: 'guest-999', username: 'SunnyFox', provider: 'guest', avatarId: 'sprout' },
      (m) => inboxB.push(m)
    );

    expect(inboxA[0]?.type).toBe('welcome');
    if (inboxA[0]?.type === 'welcome') {
      expect(inboxA[0].players.length).toBe(4);
    }

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'move', x: 450, y: 380, facing: 'right' })
    );
    room.flushMovementTick();
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_moves' &&
          m.moves.some((mv) => mv.id === idA && mv.facing === 'right')
      )
    ).toBe(true);

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'chat', text: 'Hey plaza!' }));
    expect(inboxB.some((m) => m.type === 'chat' && m.message.text === 'Hey plaza!')).toBe(true);

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'emote', emote: 'wave' }));
    expect(inboxB.some((m) => m.type === 'emote' && m.id === idA && m.emote === 'wave')).toBe(
      true
    );

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'avatar', avatarId: 'pixel' }));
    expect(inboxB.some((m) => m.type === 'player_avatar' && m.avatarId === 'pixel')).toBe(true);

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'profile', statusText: 'Grabbing coffee', nameColor: 'rose' })
    );
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_profile' &&
          m.id === idA &&
          m.statusText === 'Grabbing coffee' &&
          m.nameColor === 'rose'
      )
    ).toBe(true);

    room.removePlayer(idB);
    expect(inboxA.some((m) => m.type === 'player_leave' && m.id === idB)).toBe(true);
  });

  it('detects walkable portals and switches rooms cleanly via RoomManager', () => {
    const northPortal = findTriggeredPortal('sunbeam-plaza', 600, 66);
    expect(northPortal?.targetRoomId).toBe('rooftop-lounge');

    const eastPortal = findTriggeredPortal('sunbeam-plaza', 1148, 400);
    expect(eastPortal?.targetRoomId).toBe('cozy-library');

    const westPortal = findTriggeredPortal('sunbeam-plaza', 52, 400);
    expect(westPortal?.targetRoomId).toBe('harbor-boardwalk');

    const southPortal = findTriggeredPortal('sunbeam-plaza', 600, 716);
    expect(southPortal?.targetRoomId).toBe('lantern-market');

    expect(ROOM_IDS).toHaveLength(6);
    expect(getActiveSeason(new Date('2026-12-10'))).toBe('winter');
    expect(getActiveSeason(new Date('2026-04-15'))).toBe('spring');
    expect(findNearestProp('harbor-boardwalk', 425, 555)?.kind).toBe('landmark');

    const manager = new RoomManager({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = manager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    manager.addPlayer(
      { ...TEST_USER, id: 'guest-stay', username: 'StayInPlaza', provider: 'guest' },
      (m) => inboxB.push(m)
    );

    // Switch player A to Rooftop Lounge via WS message
    manager.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'switch_room', roomId: 'rooftop-lounge', spawnX: 600, spawnY: 685 })
    );

    // Player B in Sunbeam Plaza sees A leave & receives updated room counts
    expect(inboxB.some((m) => m.type === 'player_leave' && m.id === idA)).toBe(true);
    expect(
      inboxB.some(
        (m) =>
          m.type === 'rooms_update' &&
          m.rooms.find((r) => r.id === 'rooftop-lounge')?.onlineCount === 3
      )
    ).toBe(true);

    // Player A receives a fresh welcome in Rooftop Lounge with Lyra & Orion NPCs
    const rooftopWelcome = [...inboxA]
      .reverse()
      .find((m) => m.type === 'welcome' && m.roomId === 'rooftop-lounge');
    expect(rooftopWelcome).toBeDefined();
    if (rooftopWelcome?.type === 'welcome') {
      expect(rooftopWelcome.roomName).toBe('Rooftop Lounge');
      expect(rooftopWelcome.players.some((p) => p.username === 'Lyra')).toBe(true);
    }
  });

  it('delivers Nearby proximity chat only to avatars within 260px', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxSender: ServerMessage[] = [];
    const inboxNear: ServerMessage[] = [];
    const inboxFar: ServerMessage[] = [];

    const idSender = room.addPlayer(TEST_USER, (m) => inboxSender.push(m), {
      spawn: { x: 400, y: 400 },
    });
    room.addPlayer(
      { ...TEST_USER, id: 'guest-near', username: 'NearFriend', provider: 'guest' },
      (m) => inboxNear.push(m),
      { spawn: { x: 520, y: 420 } } // ~122px away (inside 260px)
    );
    room.addPlayer(
      { ...TEST_USER, id: 'guest-far', username: 'FarFriend', provider: 'guest' },
      (m) => inboxFar.push(m),
      { spawn: { x: 1050, y: 700 } } // ~715px away (outside 260px)
    );

    room.handleClientRawMessage(
      idSender,
      JSON.stringify({ type: 'chat', text: 'Quiet whisper!', scope: 'nearby' })
    );

    expect(
      inboxSender.some((m) => m.type === 'chat' && m.message.text === 'Quiet whisper!' && m.message.scope === 'nearby')
    ).toBe(true);
    expect(
      inboxNear.some((m) => m.type === 'chat' && m.message.text === 'Quiet whisper!' && m.message.scope === 'nearby')
    ).toBe(true);
    expect(
      inboxFar.some((m) => m.type === 'chat' && m.message.text === 'Quiet whisper!')
    ).toBe(false);
  });

  it('supports interactive props: jukebox sync, seated state, and arcade high scores', () => {
    expect(findNearestProp('sunbeam-plaza', 950, 174)?.id).toBe('sakura-bench');
    expect(findNearestProp('sunbeam-plaza', 205, 160)?.kind).toBe('jukebox');
    expect(findNearestProp('sunbeam-plaza', 955, 595)?.kind).toBe('arcade');

    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m));
    room.addPlayer(
      { ...TEST_USER, id: 'guest-listener', username: 'Listener', provider: 'guest' },
      (m) => inboxB.push(m)
    );

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'jukebox', track: 'cafe-breeze' })
    );
    expect(
      inboxB.some((m) => m.type === 'room_jukebox' && m.track === 'cafe-breeze')
    ).toBe(true);

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'move', x: 950, y: 168, facing: 'down', seated: true })
    );
    room.flushMovementTick();
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_moves' &&
          m.moves.some((mv) => mv.id === idA && mv.seated === true)
      )
    ).toBe(true);

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'arcade_score', score: 27 })
    );
    expect(
      inboxB.some(
        (m) =>
          m.type === 'arcade_leaderboard' &&
          m.scores[0]?.username === 'Vonn' &&
          m.scores[0]?.score === 27
      )
    ).toBe(true);
  });

  it('sanitizes profanity cleanly while leaving normal words intact', () => {
    expect(sanitizeChatText('Hello classic plaza!')).toBe('Hello classic plaza!');
    expect(sanitizeChatText('Oh shit that was wild')).toBe('Oh **** that was wild');
  });

  it('clamps blatant teleport hacks and sends reconciliation back to sender on tick', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m), {
      spawn: { x: 400, y: 400 },
    });

    // Attempt instant 700px teleport across the plaza
    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'move', x: 1100, y: 400, facing: 'right' })
    );
    room.flushMovementTick();

    const reconcile = inboxA.find(
      (m) => m.type === 'player_moves' && m.moves.some((mv) => mv.id === idA)
    );
    expect(reconcile).toBeDefined();
    if (reconcile?.type === 'player_moves') {
      const selfMove = reconcile.moves.find((mv) => mv.id === idA)!;
      expect(selfMove.x).toBeLessThan(550);
    }
  });

  it('triggers matching emotes automatically from cozy chat keywords', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m));
    room.addPlayer(
      { ...TEST_USER, id: 'guest-watcher', username: 'Watcher', provider: 'guest' },
      (m) => inboxB.push(m)
    );

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'chat', text: 'Hey everyone <3' }));
    expect(inboxB.some((m) => m.type === 'chat' && m.message.text === 'Hey everyone <3')).toBe(
      true
    );
    expect(inboxB.some((m) => m.type === 'emote' && m.id === idA && m.emote === 'heart')).toBe(
      true
    );

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'chat', text: 'haha nice!' }));
    expect(inboxB.some((m) => m.type === 'emote' && m.id === idA && m.emote === 'laugh')).toBe(
      true
    );
  });
});

describe('HTTP Auth, Social & Persistent Profile API routes', () => {
  let server: PlazaServerInstance | null = null;

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('persists profile edits across server restarts via SQLite and handles Discord redirect', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-srv-'));
    const dbFile = path.join(tmpDir, 'server.sqlite');

    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: true,
      isProduction: false,
    };

    try {
      server = createPlazaServer(config, {
        enableNpcLoop: false,
        staticDir: '/nonexistent',
        databasePath: dbFile,
      });

      // 1. Health check
      const healthRes = await server.app.request('/api/health');
      expect(healthRes.status).toBe(200);

      // 2. Guest login issues a signed session cookie
      const guestRes = await server.app.request('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'DemoTester', avatarId: 'mochi' }),
      });
      expect(guestRes.status).toBe(200);
      const setCookie = guestRes.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
      const originalCookiePair = setCookie.split(';')[0] ?? '';

      // 3. PATCH /api/auth/profile updates avatar, status, and name color in SQLite
      const profileRes = await server.app.request('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: originalCookiePair },
        body: JSON.stringify({
          avatarId: 'pixel',
          statusText: 'AFK getting tea',
          nameColor: 'lavender',
        }),
      });
      expect(profileRes.status).toBe(200);
      const profileJson = (await profileRes.json()) as { user: AuthUser };
      expect(profileJson.user.avatarId).toBe('pixel');
      expect(profileJson.user.statusText).toBe('AFK getting tea');
      expect(profileJson.user.nameColor).toBe('lavender');

      // 4. Restart server using same SQLite DB; even with original stale cookie, /api/auth/me hydrates saved DB profile!
      await server.close();
      server = createPlazaServer(config, {
        enableNpcLoop: false,
        staticDir: '/nonexistent',
        databasePath: dbFile,
      });

      const meRes = await server.app.request('/api/auth/me', {
        headers: { Cookie: originalCookiePair },
      });
      const meJson = (await meRes.json()) as { user: AuthUser | null };
      expect(meJson.user?.avatarId).toBe('pixel');
      expect(meJson.user?.statusText).toBe('AFK getting tea');
      expect(meJson.user?.nameColor).toBe('lavender');

      // 5. Discord OAuth redirect still includes CSRF state & identify scope
      const discordRes = await server.app.request('/api/auth/discord');
      expect(discordRes.status).toBe(302);
      const location = discordRes.headers.get('location') ?? '';
      expect(location).toContain('https://discord.com/api/oauth2/authorize');
      expect(location).toContain('scope=identify');

      // 6. Social Friends API: persistent-account-only guardrails + live room presence
      const guestFriendAttempt = await server.app.request('/api/social/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: originalCookiePair },
        body: JSON.stringify({
          friendId: 'discord-buddy-77',
          username: 'MochiPal',
          avatarId: 'mochi',
        }),
      });
      expect(guestFriendAttempt.status).toBe(403);

      const discordCookie = `${SESSION_COOKIE_NAME}=${signSession(TEST_USER, TEST_SECRET)}`;

      // Discord user cannot add an ephemeral guest as a friend
      const addGuestAttempt = await server.app.request('/api/social/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: discordCookie },
        body: JSON.stringify({
          friendId: 'guest-ephemeral-1',
          username: 'TempGuest',
          avatarId: 'sprout',
        }),
      });
      expect(addGuestAttempt.status).toBe(400);

      server.roomManager.addPlayer(
        {
          ...TEST_USER,
          id: 'discord-buddy-77',
          username: 'MochiPal',
          avatarId: 'mochi',
        },
        () => {},
        'harbor-boardwalk'
      );

      const addFriendRes = await server.app.request('/api/social/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: discordCookie },
        body: JSON.stringify({
          friendId: 'discord-buddy-77#1',
          username: 'MochiPal',
          avatarId: 'mochi',
        }),
      });
      expect(addFriendRes.status).toBe(200);

      const listFriendsRes = await server.app.request('/api/social/friends', {
        headers: { Cookie: discordCookie },
      });
      expect(listFriendsRes.status).toBe(200);
      const listFriendsJson = (await listFriendsRes.json()) as {
        friends: Array<{
          friendId: string;
          username: string;
          online: boolean;
          roomId?: string;
          x?: number;
          y?: number;
        }>;
      };
      expect(listFriendsJson.friends).toHaveLength(1);
      expect(listFriendsJson.friends[0]).toMatchObject({
        friendId: 'discord-buddy-77',
        username: 'MochiPal',
        online: true,
        roomId: 'harbor-boardwalk',
      });
      expect(typeof listFriendsJson.friends[0]?.x).toBe('number');

      const delFriendRes = await server.app.request('/api/social/friends/discord-buddy-77', {
        method: 'DELETE',
        headers: { Cookie: discordCookie },
      });
      expect(delFriendRes.status).toBe(200);
      const afterDelJson = (await (
        await server.app.request('/api/social/friends', {
          headers: { Cookie: discordCookie },
        })
      ).json()) as { friends: unknown[] };
      expect(afterDelJson.friends).toHaveLength(0);

      // 7. Room Guestbook API: sanitizes profanity, persists & caps latest 20 entries
      const gbPostRes = await server.app.request('/api/social/guestbook/sunbeam-plaza', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: originalCookiePair },
        body: JSON.stringify({ note: 'Cozy spot, no shit!', sticker: '🌸' }),
      });
      expect(gbPostRes.status).toBe(200);
      const gbGetRes = await server.app.request('/api/social/guestbook/sunbeam-plaza');
      expect(gbGetRes.status).toBe(200);
      const gbJson = (await gbGetRes.json()) as {
        entries: Array<{ username: string; note: string; sticker: string }>;
      };
      expect(gbJson.entries[0]).toMatchObject({
        username: 'DemoTester',
        note: 'Cozy spot, no ****!',
        sticker: '🌸',
      });
    } finally {
      if (server) {
        await server.close();
        server = null;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
