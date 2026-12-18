import { Hono } from 'hono';
import { z } from 'zod';
import {
  CLUB_EMBLEM_IDS,
  CLUB_NAME_MAX,
  CLUB_NAME_MIN,
} from '../shared/clubs.js';
import type { AuthUser } from '../shared/protocol.js';
import type { AppConfig } from './config.js';
import type { ProfileStore } from './db.js';
import type { RoomManager } from './room.js';
import { SESSION_COOKIE_NAME, parseCookies, verifySession } from './session.js';

const CreateClubSchema = z.object({
  name: z.string().trim().min(CLUB_NAME_MIN).max(CLUB_NAME_MAX),
  tag: z.string().trim().min(2).max(8),
  emblemId: z.enum(CLUB_EMBLEM_IDS).default('sun'),
  isPublicRoom: z.boolean().default(true),
  membersCanDecorate: z.boolean().default(true),
});

const UpdateClubSettingsSchema = z.object({
  name: z.string().trim().min(CLUB_NAME_MIN).max(CLUB_NAME_MAX).optional(),
  tag: z.string().trim().min(2).max(8).optional(),
  emblemId: z.enum(CLUB_EMBLEM_IDS).optional(),
  isPublicRoom: z.boolean().optional(),
  membersCanDecorate: z.boolean().optional(),
});

function baseUserId(id: string): string {
  return id.split('#')[0] ?? id;
}

export function createClubsRouter(
  config: AppConfig,
  profiles: ProfileStore,
  roomManager: RoomManager
): Hono {
  const clubs = new Hono();

  const getUser = (cookieHeader: string | undefined): AuthUser | null => {
    const cookies = parseCookies(cookieHeader);
    return verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);
  };

  const ensureProfile = (user: AuthUser) => {
    if (!profiles.getProfile(user.id)) {
      profiles.upsertProfile({
        userId: user.id,
        provider: user.provider,
        username: user.username,
        avatarId: user.avatarId,
        avatarCustom: user.avatarCustom ?? null,
        statusText: user.statusText ?? null,
        nameColor: user.nameColor ?? 'default',
      });
    }
  };

  clubs.get('/', (c) => {
    const user = getUser(c.req.header('cookie'));
    const onlineLookup = roomManager.getOnlinePresenceMap();
    const myClub = user ? profiles.getClubForUser(user.id, onlineLookup) : null;
    const publicClubs = profiles.listPublicClubs(30, (clubId) =>
      roomManager.getClubLoungeOnlineCount(clubId)
    );
    return c.json({ myClub, publicClubs });
  });

  clubs.post('/', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateClubSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid club details' }, 400);

    ensureProfile(user);
    const res = profiles.createClub(user.id, parsed.data);
    if (!res.ok) return c.json({ error: res.error }, 400);

    roomManager.broadcastClubBadge(user.id, {
      clubId: res.club.id,
      tag: res.club.tag,
      emblemId: res.club.emblemId,
    });

    const club = profiles.getClubById(res.club.id, roomManager.getOnlinePresenceMap()) ?? res.club;
    return c.json({ club });
  });

  clubs.post('/leave', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const res = profiles.leaveClub(user.id);
    if (!res.ok) return c.json({ error: res.error }, 400);

    roomManager.broadcastClubBadge(user.id, null);
    roomManager.syncClubLounge(res.formerClubId, res.deleted);
    return c.json({ ok: true });
  });

  clubs.post('/:clubId/join', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const clubId = c.req.param('clubId');
    ensureProfile(user);
    const res = profiles.joinClub(user.id, clubId);
    if (!res.ok) return c.json({ error: res.error }, 400);

    roomManager.broadcastClubBadge(user.id, {
      clubId: res.club.id,
      tag: res.club.tag,
      emblemId: res.club.emblemId,
    });
    roomManager.syncClubLounge(clubId);

    const club = profiles.getClubById(clubId, roomManager.getOnlinePresenceMap()) ?? res.club;
    return c.json({ club });
  });

  clubs.patch('/:clubId/settings', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const clubId = c.req.param('clubId');
    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateClubSettingsSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid club settings' }, 400);

    const res = profiles.updateClubSettings(user.id, clubId, parsed.data);
    if (!res.ok) return c.json({ error: res.error }, 400);

    const badge = {
      clubId: res.club.id,
      tag: res.club.tag,
      emblemId: res.club.emblemId,
    };
    for (const memberId of res.memberUserIds) {
      roomManager.broadcastClubBadge(memberId, badge);
    }
    roomManager.syncClubLounge(clubId);

    const club = profiles.getClubById(clubId, roomManager.getOnlinePresenceMap()) ?? res.club;
    return c.json({ club });
  });

  clubs.delete('/:clubId/members/:memberId', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const clubId = c.req.param('clubId');
    const memberId = baseUserId(c.req.param('memberId'));
    const res = profiles.kickClubMember(user.id, clubId, memberId);
    if (!res.ok) return c.json({ error: res.error }, 400);

    roomManager.broadcastClubBadge(memberId, null);
    roomManager.syncClubLounge(clubId);

    const club = profiles.getClubById(clubId, roomManager.getOnlinePresenceMap()) ?? res.club;
    return c.json({ club });
  });

  return clubs;
}
