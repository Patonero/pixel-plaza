import { Hono } from 'hono';
import { z } from 'zod';
import {
  CLUB_EMBLEM_IDS,
  CLUB_NAME_MAX,
  CLUB_NAME_MIN,
} from '../shared/clubs.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import type { ClubDetail } from '../shared/clubs.js';
import type { AuthUser } from '../shared/protocol.js';
import { accountIdFor, publicId } from './publicIds.js';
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

const InviteSchema = z.object({ targetId: z.string().min(1).max(128) });

/** Clubs go out with public member ids (#103). */
function publicClub(club: ClubDetail): ClubDetail {
  return {
    ...club,
    hostUserId: publicId(club.hostUserId),
    members: club.members.map((m) => ({ ...m, userId: publicId(m.userId) })),
  };
}

export function createClubsRouter(
  config: AppConfig,
  profiles: ProfileStore,
  roomManager: RoomManager
): Hono {
  const clubs = new Hono();
  /** `${targetId} ${clubId}` → expiry. Memory only: a restart drops open invites. */
  const invites = new Map<string, number>();
  const lastInviteAt = new Map<string, number>();
  const inviteKey = (targetId: string, clubId: string) => `${targetId} ${clubId}`;
  const hasInvite = (targetId: string, clubId: string, now = Date.now()) =>
    (invites.get(inviteKey(targetId, clubId)) ?? 0) > now;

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
    return c.json({ myClub: myClub && publicClub(myClub), publicClubs });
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
    return c.json({ club: publicClub(club) });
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
    const res = profiles.joinClub(user.id, clubId, hasInvite(user.id, clubId));
    if (!res.ok) return c.json({ error: res.error }, 400);
    invites.delete(inviteKey(user.id, clubId));

    roomManager.broadcastClubBadge(user.id, {
      clubId: res.club.id,
      tag: res.club.tag,
      emblemId: res.club.emblemId,
    });
    roomManager.syncClubLounge(clubId);

    const club = profiles.getClubById(clubId, roomManager.getOnlinePresenceMap()) ?? res.club;
    return c.json({ club: publicClub(club) });
  });

  clubs.post('/invite', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    const parsed = InviteSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid invite' }, 400);

    const now = Date.now();
    const limits = COMBAT_TUNING.limits;
    if (now - (lastInviteAt.get(user.id) ?? -Infinity) < limits.clubInviteCooldownMs) {
      return c.json({ error: 'Slow down' }, 429);
    }
    const club = profiles.getClubForUser(user.id);
    if (!club || club.hostUserId !== user.id) return c.json({ error: 'Host only' }, 403);
    const targetId = accountIdFor(parsed.data.targetId) ?? '';
    if (targetId === user.id || !roomManager.getUserRoomId(targetId)) {
      return c.json({ error: 'Player not online' }, 400);
    }
    if (profiles.getClubForUser(targetId)) return c.json({ error: 'Already in a club' }, 400);

    lastInviteAt.set(user.id, now);
    for (const [key, expiresAt] of invites) if (expiresAt <= now) invites.delete(key);
    const expiresAt = now + limits.clubInviteMs;
    invites.set(inviteKey(targetId, club.id), expiresAt);
    roomManager.sendToUser(targetId, {
      type: 'club_invite',
      invite: { clubId: club.id, clubName: club.name, fromName: user.username, expiresAt },
    });
    return c.json({ ok: true });
  });

  clubs.post('/:clubId/decline', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    invites.delete(inviteKey(user.id, c.req.param('clubId')));
    return c.json({ ok: true });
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
    return c.json({ club: publicClub(club) });
  });

  clubs.delete('/:clubId/members/:memberId', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const clubId = c.req.param('clubId');
    const memberId = accountIdFor(c.req.param('memberId')) ?? '';
    const res = profiles.kickClubMember(user.id, clubId, memberId);
    if (!res.ok) return c.json({ error: res.error }, 400);

    roomManager.broadcastClubBadge(memberId, null);
    roomManager.syncClubLounge(clubId);

    const club = profiles.getClubById(clubId, roomManager.getOnlinePresenceMap()) ?? res.club;
    return c.json({ club: publicClub(club) });
  });

  return clubs;
}
