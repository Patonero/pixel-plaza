import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import { AVATAR_IDS, isValidAvatarId, pickRandomAvatarId, type AvatarId } from '../shared/avatars.js';
import type { AuthUser } from '../shared/protocol.js';
import type { AppConfig } from './config.js';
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
  username: z.string().trim().min(1).max(20).optional(),
  avatarId: z.enum(AVATAR_IDS).optional(),
});

const AvatarUpdateSchema = z.object({
  avatarId: z.enum(AVATAR_IDS),
});

const GUEST_ADJECTIVES = ['Sunny', 'Cozy', 'Breezy', 'Pixel', 'Starry', 'Mellow', 'Lucky'];
const GUEST_NOUNS = ['Fox', 'Sprout', 'Cloud', 'Mochi', 'Otter', 'Panda', 'Spark'];

function generateGuestName(): string {
  const adj = GUEST_ADJECTIVES[Math.floor(Math.random() * GUEST_ADJECTIVES.length)];
  const noun = GUEST_NOUNS[Math.floor(Math.random() * GUEST_NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${adj}${noun}${num}`;
}

function deterministicAvatarFromId(seed: string): AvatarId {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_IDS[hash % AVATAR_IDS.length] ?? 'sprout';
}

interface DiscordTokenResponse {
  access_token?: string;
  token_type?: string;
}

interface DiscordUserResponse {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

export function createAuthRouter(config: AppConfig): Hono {
  const auth = new Hono();

  auth.get('/me', (c) => {
    const cookies = parseCookies(c.req.header('cookie'));
    const user = verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret);
    return c.json({
      user,
      discordConfigured: config.isDiscordConfigured,
    });
  });

  auth.post('/guest', async (c) => {
    let rawBody: unknown = {};
    try {
      rawBody = await c.req.json();
    } catch {
      rawBody = {};
    }

    const parsed = GuestRequestSchema.safeParse(rawBody);
    const desiredName = parsed.success ? parsed.data.username : undefined;
    const desiredAvatar = parsed.success ? parsed.data.avatarId : undefined;

    const cleanName = desiredName
      ? desiredName.replace(/[^\w\s-]/g, '').trim().slice(0, 20) || generateGuestName()
      : generateGuestName();

    const user: AuthUser = {
      id: `guest-${crypto.randomUUID().slice(0, 8)}`,
      username: cleanName,
      provider: 'guest',
      discordAvatarUrl: null,
      avatarId: desiredAvatar && isValidAvatarId(desiredAvatar)
        ? desiredAvatar
        : pickRandomAvatarId(),
    };

    c.header(
      'Set-Cookie',
      getSessionCookieHeader(user, config.sessionSecret, config.isProduction)
    );
    return c.json({ user });
  });

  auth.patch('/avatar', async (c) => {
    const cookies = parseCookies(c.req.header('cookie'));
    const user = verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret);
    if (!user) {
      return c.json({ error: 'Not signed in' }, 401);
    }

    let rawBody: unknown = {};
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400);
    }

    const parsed = AvatarUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: 'Invalid avatar preset' }, 400);
    }

    const updated: AuthUser = {
      ...user,
      avatarId: parsed.data.avatarId,
    };

    c.header(
      'Set-Cookie',
      getSessionCookieHeader(updated, config.sessionSecret, config.isProduction)
    );
    return c.json({ user: updated });
  });

  auth.get('/discord', (c) => {
    if (!config.isDiscordConfigured) {
      return c.redirect(`${config.clientOrigin}/?auth=discord_not_configured`);
    }

    const state = crypto.randomBytes(16).toString('hex');
    const stateCookie = serializeCookie(OAUTH_STATE_COOKIE_NAME, state, {
      maxAge: 300,
      httpOnly: true,
      sameSite: 'Lax',
      secure: config.isProduction,
    });
    c.header('Set-Cookie', stateCookie);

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
    const cookies = parseCookies(c.req.header('cookie'));
    const expectedState = cookies[OAUTH_STATE_COOKIE_NAME];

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

      if (!tokenRes.ok) {
        return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);
      }

      const tokenJson = (await tokenRes.json()) as DiscordTokenResponse;
      if (!tokenJson.access_token) {
        return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);
      }

      const userRes = await fetch('https://discord.com/api/users/@me', {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
        },
      });

      if (!userRes.ok) {
        return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);
      }

      const discordUser = (await userRes.json()) as DiscordUserResponse;
      const displayName = (discordUser.global_name || discordUser.username || 'Traveler').slice(
        0,
        24
      );
      const discordAvatarUrl = discordUser.avatar
        ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=64`
        : null;

      const user: AuthUser = {
        id: `discord-${discordUser.id}`,
        username: displayName,
        provider: 'discord',
        discordAvatarUrl,
        avatarId: deterministicAvatarFromId(discordUser.id),
      };

      c.header(
        'Set-Cookie',
        getClearCookieHeader(OAUTH_STATE_COOKIE_NAME, config.isProduction),
        { append: true }
      );
      c.header(
        'Set-Cookie',
        getSessionCookieHeader(user, config.sessionSecret, config.isProduction),
        { append: true }
      );

      return c.redirect(`${config.clientOrigin}/`);
    } catch {
      return c.redirect(`${config.clientOrigin}/?auth=discord_failed`);
    }
  });

  auth.post('/logout', (c) => {
    c.header(
      'Set-Cookie',
      getClearCookieHeader(SESSION_COOKIE_NAME, config.isProduction)
    );
    return c.json({ ok: true });
  });

  return auth;
}
