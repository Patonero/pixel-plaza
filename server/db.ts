import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  isValidAvatarId,
  isValidNameColorId,
  sanitizeAvatarCustom,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from '../shared/avatars.js';

import type { ArcadeScoreEntry } from '../shared/protocol.js';

export interface StoredProfile {
  userId: string;
  provider: 'discord' | 'guest';
  username: string;
  avatarId: AvatarId;
  avatarCustom: AvatarCustomization | null;
  statusText: string | null;
  nameColor: NameColorId;
  updatedAt: number;
}

interface ProfileRow {
  user_id: string;
  provider: string;
  username: string;
  avatar_id: string;
  avatar_custom: string | null;
  status_text: string | null;
  name_color: string;
  updated_at: number;
}

export class ProfileStore {
  private db: DatabaseSync;

  constructor(databasePath: string) {
    if (databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    }
    this.db = new DatabaseSync(databasePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        username TEXT NOT NULL,
        avatar_id TEXT NOT NULL,
        avatar_custom TEXT,
        status_text TEXT,
        name_color TEXT NOT NULL DEFAULT 'default',
        updated_at INTEGER NOT NULL
      );
    `);
    // Safe forward migration for existing v0.1 databases
    try {
      this.db.exec('ALTER TABLE user_profiles ADD COLUMN avatar_custom TEXT;');
    } catch {
      // Column already exists
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS arcade_scores (
        username TEXT PRIMARY KEY,
        score INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  getTopArcadeScores(limit = 5): ArcadeScoreEntry[] {
    const stmt = this.db.prepare(
      'SELECT username, score, updated_at FROM arcade_scores ORDER BY score DESC, updated_at ASC LIMIT ?'
    );
    const rows = stmt.all(limit) as Array<{
      username: string;
      score: number;
      updated_at: number;
    }>;
    return rows.map((r) => ({
      username: r.username,
      score: Number(r.score),
      updatedAt: Number(r.updated_at),
    }));
  }

  recordArcadeScore(username: string, score: number): ArcadeScoreEntry[] {
    const now = Date.now();
    const stmt = this.db.prepare(`
      INSERT INTO arcade_scores (username, score, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET
        score = CASE WHEN excluded.score > arcade_scores.score THEN excluded.score ELSE arcade_scores.score END,
        updated_at = CASE WHEN excluded.score > arcade_scores.score THEN excluded.updated_at ELSE arcade_scores.updated_at END
    `);
    stmt.run(username.slice(0, 24), Math.max(0, Math.min(999, Math.floor(score))), now);
    return this.getTopArcadeScores(5);
  }

  getProfile(userId: string): StoredProfile | null {
    const stmt = this.db.prepare(
      'SELECT user_id, provider, username, avatar_id, avatar_custom, status_text, name_color, updated_at FROM user_profiles WHERE user_id = ?'
    );
    const row = stmt.get(userId) as ProfileRow | undefined;
    if (!row) return null;

    let avatarCustom: AvatarCustomization | null = null;
    if (row.avatar_custom) {
      try {
        avatarCustom = sanitizeAvatarCustom(JSON.parse(row.avatar_custom));
      } catch {
        avatarCustom = null;
      }
    }

    return {
      userId: row.user_id,
      provider: row.provider === 'discord' ? 'discord' : 'guest',
      username: row.username,
      avatarId: isValidAvatarId(row.avatar_id) ? row.avatar_id : 'sprout',
      avatarCustom,
      statusText: row.status_text ?? null,
      nameColor: isValidNameColorId(row.name_color) ? row.name_color : 'default',
      updatedAt: Number(row.updated_at),
    };
  }

  upsertProfile(profile: Omit<StoredProfile, 'updatedAt'>): StoredProfile {
    const updatedAt = Date.now();
    const customJson = profile.avatarCustom
      ? JSON.stringify(profile.avatarCustom)
      : null;

    const stmt = this.db.prepare(`
      INSERT INTO user_profiles (user_id, provider, username, avatar_id, avatar_custom, status_text, name_color, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        username = excluded.username,
        avatar_id = excluded.avatar_id,
        avatar_custom = excluded.avatar_custom,
        status_text = excluded.status_text,
        name_color = excluded.name_color,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      profile.userId,
      profile.provider,
      profile.username,
      profile.avatarId,
      customJson,
      profile.statusText,
      profile.nameColor,
      updatedAt
    );
    return { ...profile, updatedAt };
  }

  updatePreferences(
    userId: string,
    fallback: { provider: 'discord' | 'guest'; username: string; avatarId: AvatarId },
    patch: {
      avatarId?: AvatarId;
      avatarCustom?: AvatarCustomization | null;
      statusText?: string | null;
      nameColor?: NameColorId;
    }
  ): StoredProfile {
    const existing = this.getProfile(userId);
    const nextAvatar = patch.avatarId ?? existing?.avatarId ?? fallback.avatarId;
    const nextCustom =
      patch.avatarCustom !== undefined
        ? sanitizeAvatarCustom(patch.avatarCustom)
        : (existing?.avatarCustom ?? null);
    const nextStatus =
      patch.statusText !== undefined ? patch.statusText : (existing?.statusText ?? null);
    const nextColor = patch.nameColor ?? existing?.nameColor ?? 'default';

    return this.upsertProfile({
      userId,
      provider: existing?.provider ?? fallback.provider,
      username: fallback.username,
      avatarId: nextAvatar,
      avatarCustom: nextCustom,
      statusText: nextStatus,
      nameColor: nextColor,
    });
  }

  close(): void {
    this.db.close();
  }
}
