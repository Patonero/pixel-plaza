import crypto from 'node:crypto';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  AVATAR_IDS,
  NAME_COLOR_IDS,
  isValidAvatarId,
  pickRandomAvatarId,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from '../shared/avatars.js';
import { AvatarCustomSchema, type AuthUser } from '../shared/protocol.js';
import type { AppConfig } from './config.js';
import { isUniqueConstraintError, type ProfileStore } from './db.js';
import { logEvent } from './observability.js';
import { SlidingWindowLimiter } from './rateLimit.js';
import { normalizeUsername, sanitizeUsernameSeed, usernameError } from '../shared/names.js';
import { sanitizeChatText } from './moderation.js';
import {
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getClearCookieHeader,
  getSessionCookieHeader,
  parseCookies,
  serializeCookie,
  verifySession,
} from './session.js';

const GuestRequestSchema = z.object({
  username: z.string().optional(),
  avatarId: z.string().optional(),
});

const AvatarUpdateSchema = z.object({
  avatarId: z.enum(AVATAR_IDS),
});

const ProfileUpdateSchema = z.object({
  avatarId: z.enum(AVATAR_IDS).optional(),
  avatarCustom: AvatarCustomSchema.optional(),
  statusText: z.string().trim().max(40).nullable().optional(),
  nameColor: z.enum(NAME_COLOR_IDS).optional(),
  username: z.string().max(64).optional(),
});

export const RENAME_WINDOW_MS = 10 * 60_000;

const GUEST_ADJECTIVES = ['Sunny', 'Cozy', 'Breezy', 'Pixel', 'Starry', 'Mellow', 'Lucky'];
const GUEST_NOUNS = ['Fox', 'Sprout', 'Cloud', 'Mochi', 'Otter', 'Panda', 'Spark'];

/** First Discord name that passes the player-name rules after normalizing spaces/chars (#86, #97). */
function discordDisplayName(...candidates: Array<string | null | undefined>): string {
  for (const raw of candidates) {
    const name = sanitizeUsernameSeed(raw ?? '');
    if (!usernameError(name)) return name;
  }
  return generateGuestName();
}

function generateGuestName(): string {
  const adj = GUEST_ADJECTIVES[Math.floor(Math.random() * GUEST_ADJECTIVES.length)];
  const noun = GUEST_NOUNS[Math.floor(Math.random() * GUEST_NOUNS.length)];
  return `${adj}${noun}${Math.floor(10 + Math.random() * 89)}`;
}

function deterministicAvatarFromId(seed: string): AvatarId {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_IDS[hash % AVATAR_IDS.length] ?? 'sprout';
}

export function hydrateUserFromStore(user: AuthUser, profiles: ProfileStore): AuthUser {
  const saved = profiles.getProfile(user.id);
  if (!saved) return user;
  return {
    ...user,
    username: saved.username,
    avatarId: saved.avatarId,
    avatarCustom: saved.avatarCustom,
    statusText: saved.statusText,
    nameColor: saved.nameColor,
  };
}

interface DiscordTokenResponse {
  access_token?: string;
}

interface DiscordUserResponse {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

export function createAuthRouter(
  config: AppConfig,
  profiles: ProfileStore,
  onAccountCreated?: (userId: string, provider: 'guest' | 'discord') => void,
  /** Called after a session version bump, to close the account's live socket */
  onSessionRevoked?: (userId: string) => void
): Hono {
  const auth = new Hono();
  const renameLimiter = new SlidingWindowLimiter({ windowMs: RENAME_WINDOW_MS, max: 1 });
  const profileLimiter = new SlidingWindowLimiter({ windowMs: 10_000, max: 10 });

  const getSessionUser = (c: Context): AuthUser | null => {
    const cookies = parseCookies(c.req.header('cookie'));
    return verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);
  };

  const commitSession = (c: Context, user: AuthUser, append = false) => {
    c.header(
      'Set-Cookie',
      getSessionCookieHeader(
        user,
        config.sessionSecret,
        config.isProduction,
        profiles.getSessionVersion(user.id)
      ),
      append ? { append: true } : undefined
    );
  };

  const applyProfilePatch = (
    c: Context,
    user: AuthUser,
    patch: {
      avatarId?: AvatarId;
      avatarCustom?: AvatarCustomization | null;
      statusText?: string | null;
      nameColor?: NameColorId;
      username?: string;
    }
  ) => {
    const stored = profiles.updatePreferences(user.id, user, patch);
    const updated: AuthUser = {
      ...user,
      username: stored.username,
      avatarId: stored.avatarId,
      avatarCustom: stored.avatarCustom,
      statusText: stored.statusText,
      nameColor: stored.nameColor,
    };
    commitSession(c, updated);
    return c.json({ user: updated });
  };

  auth.get('/me', (c) => {
    const sessionUser = getSessionUser(c);
    return c.json({
      user: sessionUser ? hydrateUserFromStore(sessionUser, profiles) : null,
      discordConfigured: config.isDiscordConfigured,
    });
  });

  auth.post('/guest', async (c) => {
    const rawBody = await c.req.json().catch(() => ({}));
    const parsed = GuestRequestSchema.safeParse(rawBody);
    const desiredName = parsed.success ? parsed.data.username : undefined;
    const desiredAvatar = parsed.success ? parsed.data.avatarId : undefined;

    const typedName = desiredName ? normalizeUsername(desiredName) : '';
    let cleanName: string;
    if (typedName) {
      const error = usernameError(typedName);
      if (error) return c.json({ error }, 400);
      if (profiles.isUsernameTaken(typedName)) return c.json({ error: 'Name taken' }, 409);
      cleanName = typedName;
    } else {
      cleanName = profiles.allocateUniqueUsername(generateGuestName());
    }

    const user: AuthUser = {
      // Full UUID: 32-bit ids could collide and share an account (#83)
      id: `guest-${crypto.randomUUID()}`,
      username: cleanName,
      provider: 'guest',
      discordAvatarUrl: null,
      avatarId:
        desiredAvatar && isValidAvatarId(desiredAvatar)
          ? desiredAvatar
          : pickRandomAvatarId(),
      avatarCustom: null,
      statusText: null,
      nameColor: 'default',
    };

    try {
      profiles.upsertProfile({
        userId: user.id,
        provider: user.provider,
        username: user.username,
        avatarId: user.avatarId,
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) return c.json({ error: 'Name taken' }, 409);
      throw err;
    }
    onAccountCreated?.(user.id, 'guest');

    commitSession(c, user);
    return c.json({ user });
  });

  auth.patch('/avatar', async (c) => {
    const user = getSessionUser(c);
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const rawBody = await c.req.json().catch(() => null);
    if (!rawBody) return c.json({ error: 'Invalid JSON' }, 400);

    const parsed = AvatarUpdateSchema.safeParse(rawBody);
    if (!parsed.success) return c.json({ error: 'Invalid avatar preset' }, 400);

    return applyProfilePatch(c, user, {
      avatarId: parsed.data.avatarId,
      avatarCustom: null,
    });
  });

  auth.patch('/profile', async (c) => {
    const user = getSessionUser(c);
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const rawBody = await c.req.json().catch(() => null);
    if (!rawBody) return c.json({ error: 'Invalid JSON' }, 400);

    const parsed = ProfileUpdateSchema.safeParse(rawBody);
    if (!parsed.success) return c.json({ error: 'Invalid profile update' }, 400);

    let username: string | undefined;
    if (parsed.data.username !== undefined) {
      const next = normalizeUsername(parsed.data.username);
      const current = profiles.getProfile(user.id)?.username ?? user.username;
      if (next !== current) {
        const error = usernameError(next);
        if (error) return c.json({ error }, 400);
        if (profiles.isUsernameTaken(next, user.id)) return c.json({ error: 'Name taken' }, 409);
        if (!renameLimiter.allow(user.id).ok) return c.json({ error: 'Try later' }, 429);
        username = next;
        logEvent(config.isProduction, 'info', 'profile_renamed', {
          userId: user.id,
          from: current,
          to: next,
        });
      }
    }

    if (username === undefined && !profileLimiter.allow(user.id).ok) {
      return c.json(
        { error: 'Slow down a tiny bit!', user: hydrateUserFromStore(user, profiles) },
        429
      );
    }

    const normalizedStatus =
      parsed.data.statusText === undefined
        ? undefined
        : parsed.data.statusText?.length
          ? sanitizeChatText(parsed.data.statusText) || null
          : null;

    try {
      return applyProfilePatch(c, user, {
        avatarId: parsed.data.avatarId,
        avatarCustom: parsed.data.avatarCustom,
        statusText: normalizedStatus,
        nameColor: parsed.data.nameColor,
        username,
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) return c.json({ error: 'Name taken' }, 409);
      throw err;
    }
  });

  auth.get('/discord', (c) => {
    if (!config.isDiscordConfigured) {
      return c.redirect(`${config.clientOrigin}/?auth=discord_not_configured`);
    }

    const state = crypto.randomBytes(16).toString('hex');
    c.header(
      'Set-Cookie',
      serializeCookie(OAUTH_STATE_COOKIE_NAME, state, {
        maxAge: 300,
        httpOnly: true,
        sameSite: 'Lax',
        secure: config.isProduction,
      })
    );

    const params = new URLSearchParams({
      client_id: config.discordClientId,
      redirect_uri: config.discordRedirectUri,
      response_type: 'code',
      scope: 'identify',
      state,
    });

    return c.redirect(`https://discord.com/api/oauth2/authorize?${params.toString()}`);
  });

  auth.get('/discord/callback', async (c) => {
    if (!config.isDiscordConfigured) {
      return c.redirect(`${config.clientOrigin}/?auth=discord_not_configured`);
    }

    const code = c.req.query('code');
    const state = c.req.query('state');
    const expectedState = parseCookies(c.req.header('cookie'))[OAUTH_STATE_COOKIE_NAME];
    if (!code || !state || !expectedState || state !== expectedState) {
      return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);
    }

    try {
      const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.discordClientId,
          client_secret: config.discordClientSecret,
          grant_type: 'authorization_code',
          code,
          redirect_uri: config.discordRedirectUri,
        }),
      });
      if (!tokenRes.ok) return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);

      const { access_token: accessToken } = (await tokenRes.json()) as DiscordTokenResponse;
      if (!accessToken) return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);

      const userRes = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!userRes.ok) return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);

      const discordUser = (await userRes.json()) as DiscordUserResponse;
      const discordUserId = `discord-${discordUser.id}`;
      const saved = profiles.getProfile(discordUserId);
      if (saved && profiles.getBannedAt(discordUserId) != null) {
        return c.redirect(`${config.clientOrigin}/?auth=banned`);
      }
      const displayName = saved
        ? saved.username
        : profiles.allocateUniqueUsername(
            discordDisplayName(discordUser.global_name, discordUser.username),
            discordUserId
          );

      const user: AuthUser = {
        id: discordUserId,
        username: displayName,
        provider: 'discord',
        discordAvatarUrl: discordUser.avatar
          ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=64`
          : null,
        avatarId: saved?.avatarId ?? deterministicAvatarFromId(discordUser.id),
        avatarCustom: saved?.avatarCustom ?? null,
        statusText: saved?.statusText ?? null,
        nameColor: saved?.nameColor ?? 'default',
      };

      profiles.upsertProfile({
        userId: user.id,
        provider: 'discord',
        username: user.username,
        avatarId: user.avatarId,
        avatarCustom: user.avatarCustom ?? null,
        statusText: user.statusText ?? null,
        nameColor: user.nameColor ?? 'default',
      });
      if (!saved) onAccountCreated?.(user.id, 'discord');

      c.header(
        'Set-Cookie',
        getClearCookieHeader(OAUTH_STATE_COOKIE_NAME, config.isProduction),
        { append: true }
      );
      commitSession(c, user, true);

      return c.redirect(`${config.clientOrigin}/`);
    } catch {
      return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);
    }
  });

  auth.post('/logout', (c) => {
    // Logout revokes the cookie everywhere, not just in this browser (#84)
    const user = getSessionUser(c);
    if (user) {
      profiles.bumpSessionVersion(user.id);
      onSessionRevoked?.(user.id);
    }
    c.header('Set-Cookie', getClearCookieHeader(SESSION_COOKIE_NAME, config.isProduction));
    return c.json({ ok: true });
  });

  return auth;
}
