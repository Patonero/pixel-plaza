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
import {
  DAILY_SUNBEAM_SOFT_CAP,
  FOUNTAIN_CELEBRATION_MS,
  FOUNTAIN_WISH_COST,
  STARTING_SUNBEAMS,
  TREAT_GIFT_COST,
  calculateSoftDailyReward,
  calculateStallFee,
  isItemTradable,
  type PlayerEconomyState,
} from '../shared/economy.js';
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

describe('economy soft daily reward math', () => {
  it('grants 100% up to 120 Sunbeams/day, smoothly tapers to 25% (min 1) above cap, and handles zero', () => {
    // Zero and negative base rewards grant nothing without tapering
    expect(calculateSoftDailyReward(0, 0)).toEqual({ granted: 0, tapered: false });
    expect(calculateSoftDailyReward(-10, 0)).toEqual({ granted: 0, tapered: false });
    expect(calculateSoftDailyReward(0, 200)).toEqual({ granted: 0, tapered: false });

    // Full 100% reward up to DAILY_SUNBEAM_SOFT_CAP (120)
    expect(calculateSoftDailyReward(25, 0)).toEqual({ granted: 25, tapered: false });
    expect(calculateSoftDailyReward(20, 100)).toEqual({ granted: 20, tapered: false });

    // Reward crossing the 120 cap splits into full portion + 25% tapered overflow
    expect(calculateSoftDailyReward(20, 110)).toEqual({ granted: 13, tapered: true });

    // Reward fully above the cap tapers to 25%
    expect(calculateSoftDailyReward(20, DAILY_SUNBEAM_SOFT_CAP)).toEqual({
      granted: 5,
      tapered: true,
    });

    // Small rewards above the cap always grant at least 1 Sunbeam
    expect(calculateSoftDailyReward(1, 140)).toEqual({ granted: 1, tapered: true });
    expect(calculateSoftDailyReward(2, 200)).toEqual({ granted: 1, tapered: true });
  });
});

describe('ProfileStore economy persistence & UTC daily rollover', () => {
  it('seeds starter Sunbeams and Pocket items, handles consumable use, equip toggle, and shop purchases', () => {
    const store = new ProfileStore(':memory:');
    try {
      const userId = 'discord-econ-1';
      const seeded = store.getEconomy(userId, new Date('2026-12-10T12:00:00Z'));

      expect(seeded.sunbeams).toBe(STARTING_SUNBEAMS);
      expect(seeded.dailyEarned).toBe(0);
      expect(seeded.dailyCap).toBe(DAILY_SUNBEAM_SOFT_CAP);
      expect(seeded.equippedItemId).toBeNull();
      expect(seeded.pocket).toEqual([
        { itemId: 'warm-cocoa', qty: 2 },
        { itemId: 'star-sparkler', qty: 1 },
      ]);

      // Consumable use decrements qty and removes slot once depleted
      const sip1 = store.useOrEquipPocketItem(userId, 'warm-cocoa');
      expect(sip1.ok).toBe(true);
      if (sip1.ok) {
        expect(sip1.action).toBe('used');
        expect(sip1.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
      }

      const sip2 = store.useOrEquipPocketItem(userId, 'warm-cocoa');
      expect(sip2.ok).toBe(true);
      if (sip2.ok) {
        expect(sip2.action).toBe('used');
        expect(sip2.economy.pocket.find((s) => s.itemId === 'warm-cocoa')).toBeUndefined();
      }

      const sipEmpty = store.useOrEquipPocketItem(userId, 'warm-cocoa');
      expect(sipEmpty.ok).toBe(false);

      // Toy/keepsake toggles equippedItemId without consuming the item
      const equip1 = store.useOrEquipPocketItem(userId, 'star-sparkler');
      expect(equip1.ok).toBe(true);
      if (equip1.ok) {
        expect(equip1.action).toBe('equipped');
        expect(equip1.economy.equippedItemId).toBe('star-sparkler');
        expect(equip1.economy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(1);
      }

      const unequip = store.useOrEquipPocketItem(userId, 'star-sparkler');
      expect(unequip.ok).toBe(true);
      if (unequip.ok) {
        expect(unequip.action).toBe('unequipped');
        expect(unequip.economy.equippedItemId).toBeNull();
      }

      // Shop purchases deduct Sunbeams and reject when unaffordable
      const buyLantern = store.buyShopItem(userId, 'paper-lantern'); // 25 ☀
      expect(buyLantern.ok).toBe(true);
      if (buyLantern.ok) {
        expect(buyLantern.economy.sunbeams).toBe(10);
        expect(buyLantern.economy.pocket.find((s) => s.itemId === 'paper-lantern')?.qty).toBe(1);
      }

      const buyScone = store.buyShopItem(userId, 'honey-scone'); // 10 ☀
      expect(buyScone.ok).toBe(true);
      if (buyScone.ok) {
        expect(buyScone.economy.sunbeams).toBe(0);
        expect(buyScone.economy.pocket.find((s) => s.itemId === 'honey-scone')?.qty).toBe(1);
      }

      const cantAfford = store.buyShopItem(userId, 'warm-cocoa'); // 12 ☀
      expect(cantAfford).toEqual({ ok: false, error: 'Not enough Sunbeams!' });
    } finally {
      store.close();
    }
  });

  it('persists economy across DB reopen and resets daily counters on UTC rollover', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-econ-db-'));
    const dbFile = path.join(tmpDir, 'economy.sqlite');
    const userId = 'discord-econ-rollover';
    const day1 = new Date('2026-12-10T18:00:00Z');
    const day1Later = new Date('2026-12-10T23:55:00Z');
    const day2 = new Date('2026-12-11T00:05:00Z');

    try {
      const storeA = new ProfileStore(dbFile);
      storeA.getEconomy(userId, day1);
      expect(storeA.useOrEquipPocketItem(userId, 'star-sparkler', day1).ok).toBe(true);
      expect(storeA.buyShopItem(userId, 'honey-scone', day1).ok).toBe(true); // 35 -> 25 ☀
      expect(storeA.acceptErrand(userId, 'errand-milo-rooftop', day1).ok).toBe(true);
      const completed = storeA.advanceErrand(
        userId,
        { kind: 'visit_room', roomId: 'rooftop-lounge' },
        day1
      );
      expect(completed.completed?.granted).toBe(25); // 25 -> 50 ☀, dailyEarned = 25
      storeA.close();

      // Reopen on same UTC date: everything persists intact
      const storeB = new ProfileStore(dbFile);
      const sameDay = storeB.getEconomy(userId, day1Later);
      expect(sameDay.sunbeams).toBe(50);
      expect(sameDay.dailyEarned).toBe(25);
      expect(sameDay.dailyDate).toBe('2026-12-10');
      expect(sameDay.equippedItemId).toBe('star-sparkler');
      expect(sameDay.completedErrandIds).toEqual(['errand-milo-rooftop']);
      expect(sameDay.pocket).toEqual([
        { itemId: 'warm-cocoa', qty: 3 },
        { itemId: 'star-sparkler', qty: 1 },
        { itemId: 'honey-scone', qty: 1 },
      ]);

      // Next UTC date: dailyEarned & completedErrandIds reset while sunbeams, pocket, equippedItemId persist
      const nextDay = storeB.getEconomy(userId, day2);
      expect(nextDay.dailyDate).toBe('2026-12-11');
      expect(nextDay.dailyEarned).toBe(0);
      expect(nextDay.completedErrandIds).toEqual([]);
      expect(nextDay.sunbeams).toBe(50);
      expect(nextDay.equippedItemId).toBe('star-sparkler');
      expect(nextDay.pocket).toEqual([
        { itemId: 'warm-cocoa', qty: 3 },
        { itemId: 'star-sparkler', qty: 1 },
        { itemId: 'honey-scone', qty: 1 },
      ]);
      storeB.close();

      // Reopen again after rollover to verify rolled-over state was persisted
      const storeC = new ProfileStore(dbFile);
      const persistedNextDay = storeC.getEconomy(userId, new Date('2026-12-11T01:00:00Z'));
      expect(persistedNextDay.dailyDate).toBe('2026-12-11');
      expect(persistedNextDay.dailyEarned).toBe(0);
      expect(persistedNextDay.completedErrandIds).toEqual([]);
      expect(persistedNextDay.sunbeams).toBe(50);
      expect(persistedNextDay.equippedItemId).toBe('star-sparkler');
      storeC.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HTTP /api/economy & realtime WS broadcasts', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  const cookieFor = (user: AuthUser) =>
    `${SESSION_COOKIE_NAME}=${signSession(user, TEST_SECRET)}`;

  function bootServer(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-econ-srv-'));
    const dbFile = path.join(tmpDir, 'economy.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('requires auth for GET /api/economy and returns starter state when signed in', async () => {
    const srv = bootServer();

    const unauthRes = await srv.app.request('/api/economy');
    expect(unauthRes.status).toBe(401);

    const authRes = await srv.app.request('/api/economy', {
      headers: { Cookie: cookieFor(TEST_USER) },
    });
    expect(authRes.status).toBe(200);
    const body = (await authRes.json()) as { economy: PlayerEconomyState };
    expect(body.economy).toMatchObject({
      sunbeams: STARTING_SUNBEAMS,
      dailyEarned: 0,
      dailyCap: DAILY_SUNBEAM_SOFT_CAP,
      equippedItemId: null,
      activeErrand: null,
      completedErrandIds: [],
      pocket: [
        { itemId: 'warm-cocoa', qty: 2 },
        { itemId: 'star-sparkler', qty: 1 },
      ],
    });
  });

  it('broadcasts player_held_item on equip, emote on consumable sip, and deducts Sunbeams on shop buy', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    srv.roomManager.addPlayer(
      { ...TEST_USER, id: 'discord-bystander-1', username: 'MochiPal', avatarId: 'mochi' },
      (m) => inboxB.push(m)
    );

    const cookie = cookieFor(TEST_USER);

    // Equip toy -> broadcasts player_held_item
    const equipRes = await srv.app.request('/api/economy/pocket/use', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'star-sparkler' }),
    });
    expect(equipRes.status).toBe(200);
    const equipJson = (await equipRes.json()) as {
      ok: boolean;
      action: string;
      economy: PlayerEconomyState;
    };
    expect(equipJson.action).toBe('equipped');
    expect(equipJson.economy.equippedItemId).toBe('star-sparkler');
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_held_item' &&
          m.id === connA &&
          m.heldItemId === 'star-sparkler'
      )
    ).toBe(true);

    // Sip consumable -> decrements qty & broadcasts matching emote
    const sipRes = await srv.app.request('/api/economy/pocket/use', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'warm-cocoa' }),
    });
    expect(sipRes.status).toBe(200);
    const sipJson = (await sipRes.json()) as {
      ok: boolean;
      action: string;
      economy: PlayerEconomyState;
    };
    expect(sipJson.action).toBe('used');
    expect(sipJson.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
    expect(
      inboxB.some((m) => m.type === 'emote' && m.id === connA && m.emote === 'heart')
    ).toBe(true);

    // Shop purchase -> deducts Sunbeams & adds item
    const buyRes = await srv.app.request('/api/economy/shop/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'paper-lantern' }),
    });
    expect(buyRes.status).toBe(200);
    const buyJson = (await buyRes.json()) as { ok: boolean; economy: PlayerEconomyState };
    expect(buyJson.economy.sunbeams).toBe(STARTING_SUNBEAMS - 25);
    expect(buyJson.economy.pocket.find((s) => s.itemId === 'paper-lantern')?.qty).toBe(1);

    // Unaffordable follow-up purchase returns 400
    const unaffordableRes = await srv.app.request('/api/economy/shop/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'paper-lantern' }),
    });
    expect(unaffordableRes.status).toBe(400);
  });

  it('auto-completes cozy errands on room switch, emotes, jukebox, and guestbook and rejects duplicate same-day accept', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    const cookie = cookieFor(TEST_USER);

    const acceptErrand = (errandId: string) =>
      srv.app.request('/api/economy/errands/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ errandId }),
      });

    // 1. visit_room via switch_room
    const accVisit = await acceptErrand('errand-milo-rooftop');
    expect(accVisit.status).toBe(200);
    inboxA.length = 0;

    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'rooftop-lounge' })
    );
    const visitUpdate = inboxA.find((m) => m.type === 'economy_update');
    expect(visitUpdate).toBeDefined();
    if (visitUpdate?.type === 'economy_update') {
      expect(visitUpdate.economy.sunbeams).toBe(STARTING_SUNBEAMS + 25); // 60
      expect(visitUpdate.economy.activeErrand).toBeNull();
      expect(visitUpdate.economy.completedErrandIds).toContain('errand-milo-rooftop');
      expect(visitUpdate.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(3);
      expect(visitUpdate.toast).toContain('+25 ☀');
    }

    // Duplicate same-day accept is rejected
    const dupRes = await acceptErrand('errand-milo-rooftop');
    expect(dupRes.status).toBe(400);

    // 2. emote_count (2 emotes) via WS emote
    const accEmote = await acceptErrand('errand-nova-emote');
    expect(accEmote.status).toBe(200);
    inboxA.length = 0;

    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'emote', emote: 'wave' }));
    const emoteProgress = inboxA.find((m) => m.type === 'economy_update');
    expect(emoteProgress?.type === 'economy_update' && emoteProgress.economy.activeErrand?.progress).toBe(1);

    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'emote', emote: 'heart' }));
    const emoteComplete = inboxA.find((m) => m.type === 'economy_update');
    expect(emoteComplete).toBeDefined();
    if (emoteComplete?.type === 'economy_update') {
      expect(emoteComplete.economy.sunbeams).toBe(80); // 60 + 20
      expect(emoteComplete.economy.activeErrand).toBeNull();
      expect(emoteComplete.economy.completedErrandIds).toContain('errand-nova-emote');
      expect(emoteComplete.economy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
    }

    // 3. use_jukebox via WS jukebox
    const accJukebox = await acceptErrand('errand-lyra-jukebox');
    expect(accJukebox.status).toBe(200);
    inboxA.length = 0;

    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'jukebox', track: 'cafe-breeze' })
    );
    const jukeboxComplete = inboxA.find((m) => m.type === 'economy_update');
    expect(jukeboxComplete).toBeDefined();
    if (jukeboxComplete?.type === 'economy_update') {
      expect(jukeboxComplete.economy.sunbeams).toBe(105); // 80 + 25
      expect(jukeboxComplete.economy.completedErrandIds).toContain('errand-lyra-jukebox');
      expect(jukeboxComplete.economy.pocket.find((s) => s.itemId === 'confetti-popper')?.qty).toBe(1);
    }

    // 4. sign_guestbook via POST /api/social/guestbook/:roomId
    const accGuestbook = await acceptErrand('errand-bram-guestbook');
    expect(accGuestbook.status).toBe(200);
    inboxA.length = 0;

    const gbRes = await srv.app.request('/api/social/guestbook/cozy-library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ note: 'Peaceful reading nook!', sticker: '⭐' }),
    });
    expect(gbRes.status).toBe(200);

    const gbComplete = inboxA.find((m) => m.type === 'economy_update');
    expect(gbComplete).toBeDefined();
    if (gbComplete?.type === 'economy_update') {
      expect(gbComplete.economy.sunbeams).toBe(135); // 105 + 30
      expect(gbComplete.economy.completedErrandIds).toContain('errand-bram-guestbook');
      expect(gbComplete.economy.pocket.find((s) => s.itemId === 'pocket-novel')?.qty).toBe(1);
    }
  });

  it('deducts 25 Sunbeams on fountain wish, broadcasts 60s room_celebration, and returns 400 when < 25', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    srv.roomManager.addPlayer(
      { ...TEST_USER, id: 'discord-wisher-pal', username: 'StarPal', avatarId: 'sprout' },
      (m) => inboxB.push(m)
    );
    const cookie = cookieFor(TEST_USER);

    const before = Date.now();
    const wishRes = await srv.app.request('/api/economy/wish', {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    const after = Date.now();

    expect(wishRes.status).toBe(200);
    const wishJson = (await wishRes.json()) as {
      ok: boolean;
      economy: PlayerEconomyState;
      celebration: { wishedBy: string; endsAt: number };
    };
    expect(wishJson.economy.sunbeams).toBe(STARTING_SUNBEAMS - FOUNTAIN_WISH_COST); // 10
    expect(wishJson.celebration.wishedBy).toBe('Vonn');
    expect(wishJson.celebration.endsAt).toBeGreaterThanOrEqual(before + FOUNTAIN_CELEBRATION_MS);
    expect(wishJson.celebration.endsAt).toBeLessThanOrEqual(after + FOUNTAIN_CELEBRATION_MS);

    const broadcast = inboxB.find((m) => m.type === 'room_celebration');
    expect(broadcast).toBeDefined();
    if (broadcast?.type === 'room_celebration') {
      expect(broadcast.celebration.wishedBy).toBe('Vonn');
      expect(broadcast.celebration.endsAt).toBe(wishJson.celebration.endsAt);
    }

    // Second wish with 10 < 25 Sunbeams fails with 400
    const brokeWishRes = await srv.app.request('/api/economy/wish', {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    expect(brokeWishRes.status).toBe(400);
  });

  it('deducts 10 Sunbeams on treat gift, broadcasts treat_gifted, and rejects gifting to self', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    srv.roomManager.addPlayer(
      { ...TEST_USER, id: 'discord-gift-pal', username: 'MochiPal', avatarId: 'mochi' },
      (m) => inboxB.push(m)
    );
    const cookie = cookieFor(TEST_USER);

    // Gifting to self (exact or suffixed connection ID) returns 400
    const selfGiftRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: TEST_USER.id,
        targetName: TEST_USER.username,
        treat: 'cocoa',
      }),
    });
    expect(selfGiftRes.status).toBe(400);

    const selfSuffixRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: `${TEST_USER.id}#ab12`,
        targetName: TEST_USER.username,
        treat: 'cocoa',
      }),
    });
    expect(selfSuffixRes.status).toBe(400);

    // Gifting to a player not in the room fails with 400 before charging Sunbeams
    const missingTargetRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: 'discord-ghost-999',
        targetName: 'SpoofedName',
        treat: 'cocoa',
      }),
    });
    expect(missingTargetRes.status).toBe(400);

    // Gifting to another player uses authoritative room username, deducts 10 ☀, and broadcasts treat_gifted
    const giftRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: 'discord-gift-pal',
        targetName: 'ClientSpoofAttempt',
        treat: 'blossom',
      }),
    });
    expect(giftRes.status).toBe(200);
    const giftJson = (await giftRes.json()) as {
      ok: boolean;
      economy: PlayerEconomyState;
    };
    expect(giftJson.economy.sunbeams).toBe(STARTING_SUNBEAMS - TREAT_GIFT_COST); // 25

    const treatMsg = inboxB.find((m) => m.type === 'treat_gifted');
    expect(treatMsg).toBeDefined();
    if (treatMsg?.type === 'treat_gifted') {
      expect(treatMsg.event).toMatchObject({
        fromName: 'Vonn',
        toId: 'discord-gift-pal',
        toName: 'MochiPal',
        treat: 'blossom',
      });
    }
  });

  it('awards a Sunbeam bonus via economy_update for arcade scores >= 5', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));

    // Score below 5 grants no Sunbeam bonus
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'arcade_score', score: 4 })
    );
    expect(inboxA.some((m) => m.type === 'economy_update')).toBe(false);

    // Score >= 5 grants +5 ☀ via economy_update
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'arcade_score', score: 12 })
    );
    const rewardMsg = inboxA.find((m) => m.type === 'economy_update');
    expect(rewardMsg).toBeDefined();
    if (rewardMsg?.type === 'economy_update') {
      expect(rewardMsg.economy.sunbeams).toBe(STARTING_SUNBEAMS + 5);
      expect(rewardMsg.economy.dailyEarned).toBe(5);
      expect(rewardMsg.toast).toContain('+5 ☀');
    }

    // Immediate spam replay is rate-limited by cooldown
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'arcade_score', score: 99 })
    );
    expect(inboxA.some((m) => m.type === 'economy_update')).toBe(false);
  });
});

describe('Trading & Lantern Market economy helpers', () => {
  it('distinguishes tradable items from Bind-on-Pickup keepsakes', () => {
    expect(isItemTradable('warm-cocoa')).toBe(true);
    expect(isItemTradable('paper-lantern')).toBe(true);
    expect(isItemTradable('sunbeam-charm')).toBe(false);
  });

  it('calculates 5% Lantern Market stall fees with minimum 1 ☀ on sales >= 2 ☀', () => {
    expect(calculateStallFee(0)).toBe(0);
    expect(calculateStallFee(1)).toBe(0);
    expect(calculateStallFee(2)).toBe(1);
    expect(calculateStallFee(10)).toBe(1);
    expect(calculateStallFee(20)).toBe(1);
    expect(calculateStallFee(100)).toBe(5);
    expect(calculateStallFee(1000)).toBe(50);
  });
});

describe('ProfileStore atomic trading transactions', () => {
  it('rejects Bind-on-Pickup items in both stall purchases and P2P trades', () => {
    const store = new ProfileStore(':memory:');
    try {
      const sellerId = 'discord-bop-seller';
      const buyerId = 'discord-bop-buyer';
      store.awardSunbeams(sellerId, 10, { bonusItemId: 'sunbeam-charm' });
      const sellerBefore = store.getEconomy(sellerId);
      const buyerBefore = store.getEconomy(buyerId);

      const stallRes = store.executeStallPurchase(buyerId, sellerId, 'sunbeam-charm', 1, 10);
      expect(stallRes).toEqual({ ok: false, error: 'Bound items cannot be traded.' });

      const p2pRes = store.executeP2PTrade(
        sellerId,
        { items: [{ itemId: 'sunbeam-charm', qty: 1 }], sunbeams: 0 },
        buyerId,
        { items: [], sunbeams: 5 }
      );
      expect(p2pRes).toEqual({ ok: false, error: 'Bound items cannot be traded.' });

      expect(store.getEconomy(sellerId)).toEqual(sellerBefore);
      expect(store.getEconomy(buyerId)).toEqual(buyerBefore);
    } finally {
      store.close();
    }
  });

  it('executes stall purchases atomically, applies 5% fee without incrementing dailyEarned, and clears equippedItemId on last copy', () => {
    const store = new ProfileStore(':memory:');
    try {
      const sellerId = 'discord-stall-seller';
      const buyerId = 'discord-stall-buyer';
      const now = new Date('2026-12-10T15:00:00Z');

      store.getEconomy(buyerId, now);
      const equipRes = store.useOrEquipPocketItem(sellerId, 'star-sparkler', now);
      expect(equipRes.ok).toBe(true);
      expect(store.getEconomy(sellerId, now).equippedItemId).toBe('star-sparkler');

      // Gross = 20, fee = 1 (5%), sellerNet = 19
      const res = store.executeStallPurchase(buyerId, sellerId, 'star-sparkler', 1, 20, now);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.total).toBe(20);
        expect(res.fee).toBe(1);
        expect(res.sellerNet).toBe(19);

        expect(res.buyerEconomy.sunbeams).toBe(STARTING_SUNBEAMS - 20);
        expect(res.buyerEconomy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);

        expect(res.sellerEconomy.sunbeams).toBe(STARTING_SUNBEAMS + 19);
        expect(res.sellerEconomy.dailyEarned).toBe(0);
        expect(res.sellerEconomy.pocket.find((s) => s.itemId === 'star-sparkler')).toBeUndefined();
        expect(res.sellerEconomy.equippedItemId).toBeNull();
      }

      // Confirm committed state persisted
      const persistedBuyer = store.getEconomy(buyerId, now);
      const persistedSeller = store.getEconomy(sellerId, now);
      expect(persistedBuyer.sunbeams).toBe(STARTING_SUNBEAMS - 20);
      expect(persistedBuyer.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
      expect(persistedSeller.sunbeams).toBe(STARTING_SUNBEAMS + 19);
      expect(persistedSeller.dailyEarned).toBe(0);
      expect(persistedSeller.equippedItemId).toBeNull();
    } finally {
      store.close();
    }
  });

  it('rolls back stall purchase atomically when buyer has insufficient Sunbeams', () => {
    const store = new ProfileStore(':memory:');
    try {
      const sellerId = 'discord-rollback-seller';
      const buyerId = 'discord-rollback-buyer';
      const now = new Date('2026-12-10T15:00:00Z');

      store.useOrEquipPocketItem(sellerId, 'star-sparkler', now);
      const sellerBefore = store.getEconomy(sellerId, now);
      const buyerBefore = store.getEconomy(buyerId, now);

      const res = store.executeStallPurchase(buyerId, sellerId, 'star-sparkler', 1, 50, now);
      expect(res).toEqual({ ok: false, error: 'Not enough Sunbeams!' });

      expect(store.getEconomy(buyerId, now)).toEqual(buyerBefore);
      expect(store.getEconomy(sellerId, now)).toEqual(sellerBefore);
    } finally {
      store.close();
    }
  });

  it('executes P2P trades atomically, swaps items and Sunbeams, and clears equippedItemId when traded away', () => {
    const store = new ProfileStore(':memory:');
    try {
      const userA = 'discord-p2p-a';
      const userB = 'discord-p2p-b';
      const now = new Date('2026-12-10T15:00:00Z');

      // A equips star-sparkler (1 copy); B buys paper-lantern (25 ☀, leaving 10 ☀) and equips it
      expect(store.useOrEquipPocketItem(userA, 'star-sparkler', now).ok).toBe(true);
      expect(store.buyShopItem(userB, 'paper-lantern', now).ok).toBe(true);
      expect(store.useOrEquipPocketItem(userB, 'paper-lantern', now).ok).toBe(true);

      const res = store.executeP2PTrade(
        userA,
        { items: [{ itemId: 'star-sparkler', qty: 1 }], sunbeams: 12 },
        userB,
        { items: [{ itemId: 'paper-lantern', qty: 1 }], sunbeams: 5 },
        now
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.economyA.sunbeams).toBe(STARTING_SUNBEAMS - 12 + 5); // 28
        expect(res.economyA.dailyEarned).toBe(0);
        expect(res.economyA.equippedItemId).toBeNull();
        expect(res.economyA.pocket.find((s) => s.itemId === 'star-sparkler')).toBeUndefined();
        expect(res.economyA.pocket.find((s) => s.itemId === 'paper-lantern')?.qty).toBe(1);

        expect(res.economyB.sunbeams).toBe(10 - 5 + 12); // 17
        expect(res.economyB.dailyEarned).toBe(0);
        expect(res.economyB.equippedItemId).toBeNull();
        expect(res.economyB.pocket.find((s) => s.itemId === 'paper-lantern')).toBeUndefined();
        expect(res.economyB.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
      }

      // Insufficient Sunbeams on either side rolls back cleanly
      const snapA = store.getEconomy(userA, now);
      const snapB = store.getEconomy(userB, now);
      const failRes = store.executeP2PTrade(
        userA,
        { items: [{ itemId: 'paper-lantern', qty: 1 }], sunbeams: 999 },
        userB,
        { items: [{ itemId: 'star-sparkler', qty: 1 }], sunbeams: 5 },
        now
      );
      expect(failRes).toEqual({ ok: false, error: 'Not enough Sunbeams for this trade.' });
      expect(store.getEconomy(userA, now)).toEqual(snapA);
      expect(store.getEconomy(userB, now)).toEqual(snapB);
    } finally {
      store.close();
    }
  });
});

describe('Realtime TradingManager + RoomManager flows', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function bootServer(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-trade-srv-'));
    const dbFile = path.join(tmpDir, 'trade.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('handles Lantern Market pop-up stalls: validation, seating, purchases with 5% fee, sold-out cleanup, and walk-away auto-close', () => {
    const srv = bootServer();
    const vendor: AuthUser = { ...TEST_USER, id: 'discord-stall-vendor', username: 'SoraFan' };
    const buyer: AuthUser = {
      ...TEST_USER,
      id: 'discord-stall-shopper',
      username: 'MochiBuyer',
      avatarId: 'mochi',
    };
    const inboxV: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connV = srv.roomManager.addPlayer(vendor, (m) => inboxV.push(m));
    const connB = srv.roomManager.addPlayer(buyer, (m) => inboxB.push(m));

    // Rejects opening stall outside 'lantern-market'
    inboxV.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Plaza Popup',
        listings: [{ itemId: 'warm-cocoa', qty: 1, unitPrice: 20 }],
      })
    );
    expect(inboxV.some((m) => m.type === 'error' && m.message.includes('Lantern Market'))).toBe(
      true
    );

    // Move both players into 'lantern-market'
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market' })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market' })
    );

    // Rejects listing BoP item (sunbeam-charm)
    srv.profiles.awardSunbeams(vendor.id, 10, { bonusItemId: 'sunbeam-charm' }); // 45 ☀, dailyEarned = 10
    inboxV.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Bound Goods',
        listings: [{ itemId: 'sunbeam-charm', qty: 1, unitPrice: 20 }],
      })
    );
    expect(inboxV.some((m) => m.type === 'error' && m.message.includes('Bound'))).toBe(true);

    // Opening stall on 'market-mat-1' seats seller and broadcasts room_stalls
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Warm Cocoa Stand',
        listings: [{ itemId: 'warm-cocoa', qty: 1, unitPrice: 20 }],
      })
    );

    const vendorState = srv.roomManager.getRoom('lantern-market').getClient(connV)?.player;
    expect(vendorState).toMatchObject({ x: 858, y: 257, facing: 'down', seated: true });

    const openBroadcastB = inboxB.find((m) => m.type === 'room_stalls');
    expect(openBroadcastB).toBeDefined();
    let listingId = '';
    if (openBroadcastB?.type === 'room_stalls') {
      expect(openBroadcastB.stalls).toHaveLength(1);
      expect(openBroadcastB.stalls[0]).toMatchObject({
        matId: 'market-mat-1',
        ownerConnectionId: connV,
        ownerUserId: vendor.id,
        title: 'Warm Cocoa Stand',
      });
      expect(openBroadcastB.stalls[0].listings).toHaveLength(1);
      listingId = openBroadcastB.stalls[0].listings[0].id;
    }
    expect(listingId.length).toBeGreaterThan(0);

    // Rejects opening on an occupied mat
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Rival Stall',
        listings: [{ itemId: 'warm-cocoa', qty: 1, unitPrice: 15 }],
      })
    );
    expect(inboxB.some((m) => m.type === 'error' && m.message.includes('occupied'))).toBe(true);

    // Another player buys via stall_buy: deducts gross (20), credits net (19 after 5% fee),
    // pushes economy_update to both, and removes stall cleanly once sold out
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'stall_buy',
        matId: 'market-mat-1',
        listingId,
        qty: 1,
      })
    );

    const buyerEconMsg = inboxB.find((m) => m.type === 'economy_update');
    expect(buyerEconMsg).toBeDefined();
    if (buyerEconMsg?.type === 'economy_update') {
      expect(buyerEconMsg.economy.sunbeams).toBe(STARTING_SUNBEAMS - 20); // 15
      expect(buyerEconMsg.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(3);
      expect(buyerEconMsg.toast).toContain('-20 ☀');
    }

    const sellerEconMsg = inboxV.find((m) => m.type === 'economy_update');
    expect(sellerEconMsg).toBeDefined();
    if (sellerEconMsg?.type === 'economy_update') {
      expect(sellerEconMsg.economy.sunbeams).toBe(45 + 19); // 64 (1 ☀ fee sunk)
      expect(sellerEconMsg.economy.dailyEarned).toBe(10); // Unchanged by market sale
      expect(sellerEconMsg.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
      expect(sellerEconMsg.toast).toContain('+19 ☀');
    }

    const soldOutStalls = inboxB.find((m) => m.type === 'room_stalls');
    expect(soldOutStalls).toEqual({ type: 'room_stalls', stalls: [] });

    // Reopen stall and verify walking > 52px away auto-closes stall and broadcasts updated room_stalls
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Sparkler Mat',
        listings: [{ itemId: 'star-sparkler', qty: 1, unitPrice: 15 }],
      })
    );
    expect(inboxB.some((m) => m.type === 'room_stalls' && m.stalls.length === 1)).toBe(true);

    // Step 1: 36px from mat center (858, 261) -> stays open
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'move', x: 858, y: 297, facing: 'down' })
    );
    expect(inboxB.some((m) => m.type === 'room_stalls')).toBe(false);

    // Step 2: 76px from mat center (boundary) -> stays open; Step 3: 94px (> 76px) -> auto-closes stall
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'move', x: 858, y: 337, facing: 'down' })
    );
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'move', x: 858, y: 355, facing: 'down' })
    );
    expect(inboxV.some((m) => m.type === 'room_stalls' && m.stalls.length === 0)).toBe(true);
    expect(inboxB.some((m) => m.type === 'room_stalls' && m.stalls.length === 0)).toBe(true);
  });

  it('enforces safe 2-step Lock -> Confirm face-to-face P2P trade rules and completes atomic swap', () => {
    const srv = bootServer();
    const userA: AuthUser = { ...TEST_USER, id: 'discord-trade-a', username: 'VonnA' };
    const userB: AuthUser = {
      ...TEST_USER,
      id: 'discord-trade-b',
      username: 'MochiB',
      avatarId: 'mochi',
    };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));

    // Rejects trading with NPC
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: 'npc-milo' })
    );
    expect(inboxA.some((m) => m.type === 'error')).toBe(true);

    // Rejects trading with self
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connA })
    );
    expect(inboxA.some((m) => m.type === 'error' && m.message.includes('yourself'))).toBe(true);

    // Rejects trading with out-of-range player (> 220px)
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market', spawnX: 350, spawnY: 350 })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market', spawnX: 750, spawnY: 350 })
    );
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connB })
    );
    expect(inboxA.some((m) => m.type === 'error' && m.message.includes('closer'))).toBe(true);
    expect(inboxB.some((m) => m.type === 'trade_invite')).toBe(false);

    // Place both players within trade range (60px <= 220px)
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 400, spawnY: 400 })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 460, spawnY: 400 })
    );
    // Equip star-sparkler on A so we also verify held item clears after trading it away
    expect(srv.profiles.useOrEquipPocketItem(userA.id, 'star-sparkler').ok).toBe(true);
    srv.roomManager.setUserHeldItem(userA.id, 'star-sparkler');

    // trade_request -> trade_invite -> trade_respond(accept: true) -> trade_state
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connB })
    );
    const inviteMsg = inboxB.find((m) => m.type === 'trade_invite');
    expect(inviteMsg).toBeDefined();
    let tradeId = '';
    if (inviteMsg?.type === 'trade_invite') {
      expect(inviteMsg.invite.fromId).toBe(connA);
      expect(inviteMsg.invite.fromName).toBe('VonnA');
      tradeId = inviteMsg.invite.tradeId;
    }

    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'trade_respond', tradeId, accept: true })
    );
    const initStateA = inboxA.find((m) => m.type === 'trade_state');
    const initStateB = inboxB.find((m) => m.type === 'trade_state');
    expect(initStateA).toBeDefined();
    expect(initStateB).toBeDefined();
    if (initStateA?.type === 'trade_state') {
      expect(initStateA.trade.id).toBe(tradeId);
      expect(initStateA.trade.a.locked).toBe(false);
      expect(initStateA.trade.b.locked).toBe(false);
    }

    // Populate offers on both sides
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'star-sparkler', qty: 1 }],
        sunbeams: 10,
      })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'warm-cocoa', qty: 1 }],
        sunbeams: 5,
      })
    );

    // Only A locks -> trade_confirm before both locked returns error
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'trade_lock', tradeId }));
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );
    expect(inboxA.some((m) => m.type === 'error' && m.message.includes('lock first'))).toBe(true);

    // B locks too (both locked) and A confirms -> then B sends trade_update -> BOTH sides immediately unlock & unconfirm!
    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'trade_lock', tradeId }));
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );

    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'warm-cocoa', qty: 1 }],
        sunbeams: 4,
      })
    );
    const resetStateA = inboxA.find((m) => m.type === 'trade_state');
    const resetStateB = inboxB.find((m) => m.type === 'trade_state');
    expect(resetStateA).toBeDefined();
    expect(resetStateB).toBeDefined();
    if (resetStateA?.type === 'trade_state') {
      expect(resetStateA.trade.a.locked).toBe(false);
      expect(resetStateA.trade.a.confirmed).toBe(false);
      expect(resetStateA.trade.b.locked).toBe(false);
      expect(resetStateA.trade.b.confirmed).toBe(false);
      expect(resetStateA.trade.b.sunbeams).toBe(4);
    }

    // Both lock + both confirm -> atomic swap succeeds, pushes economy_update + trade_closed('completed')
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'trade_lock', tradeId }));
    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'trade_lock', tradeId }));
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );

    const econA = inboxA.find((m) => m.type === 'economy_update');
    const econB = inboxB.find((m) => m.type === 'economy_update');
    expect(econA).toBeDefined();
    expect(econB).toBeDefined();
    if (econA?.type === 'economy_update') {
      expect(econA.economy.sunbeams).toBe(STARTING_SUNBEAMS - 10 + 4); // 29
      expect(econA.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(3);
      expect(econA.economy.pocket.find((s) => s.itemId === 'star-sparkler')).toBeUndefined();
      expect(econA.economy.equippedItemId).toBeNull();
    }
    if (econB?.type === 'economy_update') {
      expect(econB.economy.sunbeams).toBe(STARTING_SUNBEAMS - 4 + 10); // 41
      expect(econB.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
      expect(econB.economy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
    }

    expect(
      inboxB.some((m) => m.type === 'player_held_item' && m.id === connA && m.heldItemId === null)
    ).toBe(true);
    expect(
      inboxA.some(
        (m) => m.type === 'trade_closed' && m.tradeId === tradeId && m.reason === 'completed'
      )
    ).toBe(true);
    expect(
      inboxB.some(
        (m) => m.type === 'trade_closed' && m.tradeId === tradeId && m.reason === 'completed'
      )
    ).toBe(true);
  });

  it('cancels an active P2P trade and notifies partner with trade_closed(disconnected) on disconnect', () => {
    const srv = bootServer();
    const userA: AuthUser = { ...TEST_USER, id: 'discord-dc-a', username: 'StayA' };
    const userB: AuthUser = {
      ...TEST_USER,
      id: 'discord-dc-b',
      username: 'DropB',
      avatarId: 'mochi',
    };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 400, spawnY: 400 })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 460, spawnY: 400 })
    );

    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connB })
    );
    const inviteMsg = inboxB.find((m) => m.type === 'trade_invite');
    expect(inviteMsg?.type).toBe('trade_invite');
    const tradeId = inviteMsg?.type === 'trade_invite' ? inviteMsg.invite.tradeId : '';

    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'trade_respond', tradeId, accept: true })
    );
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'warm-cocoa', qty: 1 }],
        sunbeams: 10,
      })
    );

    inboxA.length = 0;
    srv.roomManager.removePlayer(connB);

    expect(
      inboxA.some(
        (m) => m.type === 'trade_closed' && m.tradeId === tradeId && m.reason === 'disconnected'
      )
    ).toBe(true);
    expect(srv.profiles.getEconomy(userA.id).sunbeams).toBe(STARTING_SUNBEAMS);
    expect(srv.profiles.getEconomy(userB.id).sunbeams).toBe(STARTING_SUNBEAMS);
  });
});
