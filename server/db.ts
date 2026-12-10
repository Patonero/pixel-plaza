import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  isValidAvatarId,
  isValidNameColorId,
  type AvatarId,
  type NameColorId,
} from '../shared/avatars.js';

export interface StoredProfile {
  userId: string;
  provider: 'discord' | 'guest';
  username: string;
  avatarId: AvatarId;
  statusText: string | null;
  nameColor: NameColorId;
  updatedAt: number;
}

interface ProfileRow {
  user_id: string;
  provider: string;
  username: string;
  avatar_id: string;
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
        status_text TEXT,
        name_color TEXT NOT NULL DEFAULT 'default',
        updated_at INTEGER NOT NULL
      );
    `);
  }

  getProfile(userId: string): StoredProfile | null {
    const stmt = this.db.prepare(
      'SELECT user_id, provider, username, avatar_id, status_text, name_color, updated_at FROM user_profiles WHERE user_id = ?'
    );
    const row = stmt.get(userId) as ProfileRow | undefined;
    if (!row) return null;

    return {
      userId: row.user_id,
      provider: row.provider === 'discord' ? 'discord' : 'guest',
      username: row.username,
      avatarId: isValidAvatarId(row.avatar_id) ? row.avatar_id : 'sprout',
      statusText: row.status_text ?? null,
      nameColor: isValidNameColorId(row.name_color) ? row.name_color : 'default',
      updatedAt: Number(row.updated_at),
    };
  }

  upsertProfile(profile: Omit<StoredProfile, 'updatedAt'>): StoredProfile {
    const updatedAt = Date.now();
    const stmt = this.db.prepare(`
      INSERT INTO user_profiles (user_id, provider, username, avatar_id, status_text, name_color, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        username = excluded.username,
        avatar_id = excluded.avatar_id,
        status_text = excluded.status_text,
        name_color = excluded.name_color,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      profile.userId,
      profile.provider,
      profile.username,
      profile.avatarId,
      profile.statusText,
      profile.nameColor,
      updatedAt
    );
    return { ...profile, updatedAt };
  }

  updatePreferences(
    userId: string,
    fallback: { provider: 'discord' | 'guest'; username: string; avatarId: AvatarId },
    patch: { avatarId?: AvatarId; statusText?: string | null; nameColor?: NameColorId }
  ): StoredProfile {
    const existing = this.getProfile(userId);
    const nextAvatar = patch.avatarId ?? existing?.avatarId ?? fallback.avatarId;
    const nextStatus =
      patch.statusText !== undefined ? patch.statusText : (existing?.statusText ?? null);
    const nextColor = patch.nameColor ?? existing?.nameColor ?? 'default';

    return this.upsertProfile({
      userId,
      provider: existing?.provider ?? fallback.provider,
      username: fallback.username,
      avatarId: nextAvatar,
      statusText: nextStatus,
      nameColor: nextColor,
    });
  }

  close(): void {
    this.db.close();
  }
}
