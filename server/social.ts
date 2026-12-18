import crypto from 'node:crypto';
import { accountIdFor, publicId } from './publicIds.js';
import { Hono } from 'hono';
import { z } from 'zod';
import { AVATAR_IDS } from '../shared/avatars.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { getPocketItemDef } from '../shared/economy.js';
import {
  isPersistentAccountId,
  isPersistentProvider,
  type FriendEntry,
} from '../shared/protocol.js';
import { isValidRoomId } from '../shared/world.js';
import type { AppConfig } from './config.js';
import type { ProfileStore } from './db.js';
import { sanitizeChatText } from './moderation.js';
import type { RoomManager } from './room.js';
import { SESSION_COOKIE_NAME, parseCookies, verifySession } from './session.js';

const AddFriendSchema = z.object({
  friendId: z.string().trim().min(1).max(64),
  username: z.string().trim().min(1).max(24),
  avatarId: z.enum(AVATAR_IDS),
});

const GuestbookPostSchema = z.object({
  note: z.string().trim().min(1).max(80),
  sticker: z.enum(['☕', '⭐', '🌸']).default('☕'),
});


export function createSocialRouter(
  config: AppConfig,
  profiles: ProfileStore,
  roomManager: RoomManager,
  onQuestDone?: (userId: string) => void
): Hono {
  const social = new Hono();
  const lastGuestbookAt = new Map<string, number>();

  const getUser = (cookieHeader: string | undefined) => {
    const cookies = parseCookies(cookieHeader);
    return verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);
  };

  social.get('/friends', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user || !isPersistentProvider(user.provider)) return c.json({ friends: [] });

    const mine = profiles.listFriends(user.id).filter((f) => isPersistentAccountId(f.friendId));
    const theirs = profiles.listIncomingFriends(user.id);
    const addedMe = new Set(theirs.map((f) => f.friendId));
    const onlineLookup = roomManager.getOnlinePresenceMap();

    // Presence (online, room) only for mutual friends; never coordinates (#84)
    const friends: FriendEntry[] = mine.map((f) => {
      const mutual = addedMe.has(f.friendId);
      const live = mutual ? onlineLookup.get(f.friendId) : undefined;
      return {
        friendId: f.friendId,
        username: f.username,
        avatarId: f.avatarId,
        status: mutual ? 'friend' : 'outgoing',
        online: Boolean(live),
        roomId: live?.roomId,
        roomName: live?.roomName,
      };
    });
    const added = new Set(mine.map((f) => f.friendId));
    for (const f of theirs) {
      if (added.has(f.friendId) || !isPersistentAccountId(f.friendId)) continue;
      friends.push({ ...f, status: 'incoming', online: false });
    }

    // Requests first, then online friends
    const rank = (f: FriendEntry) => (f.status === 'incoming' ? 0 : f.online ? 1 : 2);
    friends.sort((a, b) => rank(a) - rank(b));
    return c.json({ friends: friends.map((f) => ({ ...f, friendId: publicId(f.friendId) })) });
  });

  social.post('/friends', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    if (!isPersistentProvider(user.provider)) {
      return c.json({ error: 'Sign in with Discord to save friends' }, 403);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = AddFriendSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid friend payload' }, 400);

    const cleanFriendId = accountIdFor(parsed.data.friendId) ?? '';
    if (!isPersistentAccountId(cleanFriendId)) {
      return c.json({ error: 'Guests cannot be added to your persistent friends list' }, 400);
    }
    if (cleanFriendId === user.id) {
      return c.json({ error: 'Cannot add yourself' }, 400);
    }

    // A request until the other side adds back; adding back accepts (#84)
    profiles.addFriend(user.id, cleanFriendId, parsed.data.username, parsed.data.avatarId);
    roomManager.sendToUser(cleanFriendId, { type: 'friends_changed' });
    return c.json({ ok: true, friendId: publicId(cleanFriendId) });
  });

  social.delete('/friends/:friendId', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    if (!isPersistentProvider(user.provider)) {
      return c.json({ error: 'Sign in with Discord to manage friends' }, 403);
    }
    const friendId = accountIdFor(c.req.param('friendId'));
    if (!friendId) return c.json({ ok: true });
    profiles.removeFriend(user.id, friendId);
    roomManager.sendToUser(friendId, { type: 'friends_changed' });
    return c.json({ ok: true });
  });

  social.get('/guestbook/:roomId', (c) => {
    const roomId = c.req.param('roomId');
    if (!isValidRoomId(roomId)) return c.json({ error: 'Unknown room' }, 404);
    return c.json({ entries: profiles.listGuestbook(roomId) });
  });

  social.post('/guestbook/:roomId', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const roomId = c.req.param('roomId');
    if (!isValidRoomId(roomId)) return c.json({ error: 'Unknown room' }, 404);

    const raw = await c.req.json().catch(() => null);
    const parsed = GuestbookPostSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid guestbook note' }, 400);

    const note = sanitizeChatText(parsed.data.note).slice(0, 80);
    if (!note) return c.json({ error: 'Empty note' }, 400);

    const now = Date.now();
    if (now - (lastGuestbookAt.get(user.id) ?? -Infinity) < COMBAT_TUNING.limits.guestbookCooldownMs) {
      return c.json({ error: 'Try later' }, 429);
    }
    lastGuestbookAt.set(user.id, now);
    if (lastGuestbookAt.size > 5000) {
      for (const [id, at] of lastGuestbookAt) {
        if (now - at >= COMBAT_TUNING.limits.guestbookCooldownMs) lastGuestbookAt.delete(id);
      }
    }

    const entries = profiles.addGuestbookEntry({
      id: crypto.randomUUID(),
      roomId,
      username: user.username,
      avatarId: user.avatarId,
      note,
      sticker: parsed.data.sticker,
      createdAt: now,
    }, user.id);

    const errandRes = profiles.advanceErrand(user.id, { kind: 'guestbook' });
    if (errandRes.completed) onQuestDone?.(user.id);
    if (errandRes.updated && errandRes.economy) {
      const toast = errandRes.completed
        ? `Errand complete: ${errandRes.completed.errandTitle} (+${errandRes.completed.granted} ☀ ${getPocketItemDef(errandRes.completed.rewardItemId).emoji})`
        : undefined;
      roomManager.pushEconomyUpdate(user.id, errandRes.economy, toast);
    }

    return c.json({ entries });
  });

  return social;
}
