import crypto from 'node:crypto';
import type { AuthUser } from '../shared/protocol.js';
import { isValidAvatarId, isValidNameColorId, sanitizeAvatarCustom } from '../shared/avatars.js';

export const SESSION_COOKIE_NAME = 'pp_session';
export const OAUTH_STATE_COOKIE_NAME = 'pp_oauth_state';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface SessionPayload {
  user: AuthUser;
  exp: number;
  /** Account session version at signing; a bump (logout, kick) revokes older cookies (#84) */
  v?: number;
}

/** Current session version for an account. Negative = banned: every cookie is refused (#105). */
export type SessionVersionLookup = (userId: string) => number;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function signPayload(encodedPayload: string, secret: string): string {
  return base64UrlEncode(
    crypto.createHmac('sha256', secret).update(encodedPayload).digest()
  );
}

export function signSession(user: AuthUser, secret: string, version = 0): string {
  const payload: SessionPayload = {
    user,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
    v: version,
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function verifySession(
  token: string | undefined,
  secret: string,
  currentVersion?: SessionVersionLookup
): AuthUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded, secret);
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as Partial<SessionPayload>;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    const u = parsed.user;
    if (
      !u ||
      typeof u.id !== 'string' ||
      typeof u.username !== 'string' ||
      (u.provider !== 'discord' && u.provider !== 'guest') ||
      typeof u.avatarId !== 'string' ||
      !isValidAvatarId(u.avatarId)
    ) {
      return null;
    }
    if (currentVersion) {
      const current = currentVersion(u.id);
      if (current < 0 || (parsed.v ?? 0) !== current) return null;
    }
    return {
      id: u.id,
      username: u.username,
      provider: u.provider,
      discordAvatarUrl: u.discordAvatarUrl ?? null,
      avatarId: u.avatarId,
      avatarCustom: sanitizeAvatarCustom(u.avatarCustom),
      statusText: typeof u.statusText === 'string' ? u.statusText.slice(0, 40) : null,
      nameColor:
        typeof u.nameColor === 'string' && isValidNameColorId(u.nameColor)
          ? u.nameColor
          : 'default',
    };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function serializeCookie(
  name: string,
  value: string,
  options: {
    maxAge?: number;
    httpOnly?: boolean;
    sameSite?: 'Lax' | 'Strict' | 'None';
    secure?: boolean;
    path?: string;
  } = {}
): string {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${options.path ?? '/'}`);
  if (options.maxAge !== undefined) {
    segments.push(`Max-Age=${options.maxAge}`);
  }
  if (options.httpOnly !== false) {
    segments.push('HttpOnly');
  }
  segments.push(`SameSite=${options.sameSite ?? 'Lax'}`);
  if (options.secure) {
    segments.push('Secure');
  }
  return segments.join('; ');
}

export function getSessionCookieHeader(
  user: AuthUser,
  secret: string,
  secure: boolean,
  version = 0
): string {
  return serializeCookie(SESSION_COOKIE_NAME, signSession(user, secret, version), {
    maxAge: SESSION_MAX_AGE_SECONDS,
    httpOnly: true,
    sameSite: 'Lax',
    secure,
  });
}

export function getClearCookieHeader(name: string, secure: boolean): string {
  return serializeCookie(name, '', {
    maxAge: 0,
    httpOnly: true,
    sameSite: 'Lax',
    secure,
  });
}
