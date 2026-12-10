import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import {
  isValidAvatarId,
  isValidNameColorId,
  sanitizeAvatarCustom,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from '../shared/avatars.js';
import {
  DAILY_SUNBEAM_SOFT_CAP,
  MAX_POCKET_SLOTS,
  STARTER_POCKET_ITEMS,
  STARTING_SUNBEAMS,
  calculateSoftDailyReward,
  getErrandDef,
  getPocketItemDef,
  getTodayUtcDate,
  isValidPocketItemId,
  sanitizePocketSlots,
  type ActiveErrandState,
  type PlayerEconomyState,
  type PocketItemId,
  type PocketSlot,
} from '../shared/economy.js';
import type { ArcadeScoreEntry, GuestbookEntry } from '../shared/protocol.js';
import type { RoomId } from '../shared/world.js';

export interface StoredFriend {
  friendId: string;
  username: string;
  avatarId: AvatarId;
  createdAt: number;
}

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

interface EconomyRow {
  user_id: string;
  sunbeams: number;
  daily_earned: number;
  daily_date: string;
  pocket_json: string;
  equipped_item_id: string | null;
  active_errand_json: string | null;
  completed_errands_json: string;
  updated_at: number;
}

export type ErrandAdvanceEvent =
  | { kind: 'visit_room'; roomId: RoomId }
  | { kind: 'emote' }
  | { kind: 'jukebox' }
  | { kind: 'guestbook' };

function parseJsonSafe(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function addPocketItem(pocket: PocketSlot[], itemId: PocketItemId, amount = 1): void {
  const existing = pocket.find((slot) => slot.itemId === itemId);
  if (existing) {
    existing.qty = Math.min(99, existing.qty + amount);
    return;
  }
  if (pocket.length < MAX_POCKET_SLOTS) {
    pocket.push({ itemId, qty: Math.min(99, Math.max(1, amount)) });
  }
}

export class ProfileStore {
  private db: DatabaseSync;
  private getProfileStmt: StatementSync;
  private upsertProfileStmt: StatementSync;
  private topScoresStmt: StatementSync;
  private recordScoreStmt: StatementSync;
  private listFriendsStmt: StatementSync;
  private addFriendStmt: StatementSync;
  private removeFriendStmt: StatementSync;
  private listGuestbookStmt: StatementSync;
  private addGuestbookStmt: StatementSync;
  private pruneGuestbookStmt: StatementSync;
  private getEconomyStmt: StatementSync;
  private getActiveErrandStmt: StatementSync;
  private upsertEconomyStmt: StatementSync;

  constructor(databasePath: string) {
    if (databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    }
    this.db = new DatabaseSync(databasePath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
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
      CREATE TABLE IF NOT EXISTS arcade_scores (
        username TEXT PRIMARY KEY,
        score INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS friendships (
        user_id TEXT NOT NULL,
        friend_id TEXT NOT NULL,
        friend_name TEXT NOT NULL,
        friend_avatar TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, friend_id)
      );
      CREATE TABLE IF NOT EXISTS guestbook_entries (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        username TEXT NOT NULL,
        avatar_id TEXT NOT NULL,
        note TEXT NOT NULL,
        sticker TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS player_economy (
        user_id TEXT PRIMARY KEY,
        sunbeams INTEGER NOT NULL DEFAULT 35,
        daily_earned INTEGER NOT NULL DEFAULT 0,
        daily_date TEXT NOT NULL DEFAULT '',
        pocket_json TEXT NOT NULL DEFAULT '[]',
        equipped_item_id TEXT,
        active_errand_json TEXT,
        completed_errands_json TEXT NOT NULL DEFAULT '[]',
        updated_at INTEGER NOT NULL
      );
    `);
    try {
      this.db.exec('ALTER TABLE user_profiles ADD COLUMN avatar_custom TEXT;');
    } catch {
      // Column already exists
    }

    this.getProfileStmt = this.db.prepare(
      'SELECT user_id, provider, username, avatar_id, avatar_custom, status_text, name_color, updated_at FROM user_profiles WHERE user_id = ?'
    );
    this.upsertProfileStmt = this.db.prepare(`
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
    this.topScoresStmt = this.db.prepare(
      'SELECT username, score, updated_at FROM arcade_scores ORDER BY score DESC, updated_at ASC LIMIT ?'
    );
    this.recordScoreStmt = this.db.prepare(`
      INSERT INTO arcade_scores (username, score, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET
        score = MAX(arcade_scores.score, excluded.score),
        updated_at = CASE WHEN excluded.score > arcade_scores.score THEN excluded.updated_at ELSE arcade_scores.updated_at END
    `);
    this.listFriendsStmt = this.db.prepare(
      'SELECT friend_id, friend_name, friend_avatar, created_at FROM friendships WHERE user_id = ? ORDER BY created_at DESC'
    );
    this.addFriendStmt = this.db.prepare(`
      INSERT INTO friendships (user_id, friend_id, friend_name, friend_avatar, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, friend_id) DO UPDATE SET
        friend_name = excluded.friend_name,
        friend_avatar = excluded.friend_avatar
    `);
    this.removeFriendStmt = this.db.prepare(
      'DELETE FROM friendships WHERE user_id = ? AND friend_id = ?'
    );
    this.listGuestbookStmt = this.db.prepare(
      'SELECT id, room_id, username, avatar_id, note, sticker, created_at FROM guestbook_entries WHERE room_id = ? ORDER BY created_at DESC LIMIT 20'
    );
    this.addGuestbookStmt = this.db.prepare(
      'INSERT INTO guestbook_entries (id, room_id, username, avatar_id, note, sticker, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    this.pruneGuestbookStmt = this.db.prepare(
      'DELETE FROM guestbook_entries WHERE room_id = ? AND id NOT IN (SELECT id FROM guestbook_entries WHERE room_id = ? ORDER BY created_at DESC LIMIT 20)'
    );
    this.getEconomyStmt = this.db.prepare(
      'SELECT user_id, sunbeams, daily_earned, daily_date, pocket_json, equipped_item_id, active_errand_json, completed_errands_json, updated_at FROM player_economy WHERE user_id = ?'
    );
    this.getActiveErrandStmt = this.db.prepare(
      'SELECT active_errand_json FROM player_economy WHERE user_id = ?'
    );
    this.upsertEconomyStmt = this.db.prepare(`
      INSERT INTO player_economy (
        user_id, sunbeams, daily_earned, daily_date, pocket_json, equipped_item_id, active_errand_json, completed_errands_json, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        sunbeams = excluded.sunbeams,
        daily_earned = excluded.daily_earned,
        daily_date = excluded.daily_date,
        pocket_json = excluded.pocket_json,
        equipped_item_id = excluded.equipped_item_id,
        active_errand_json = excluded.active_errand_json,
        completed_errands_json = excluded.completed_errands_json,
        updated_at = excluded.updated_at
    `);
  }

  listFriends(userId: string): StoredFriend[] {
    const rows = this.listFriendsStmt.all(userId) as Array<{
      friend_id: string;
      friend_name: string;
      friend_avatar: string;
      created_at: number;
    }>;
    return rows.map((r) => ({
      friendId: r.friend_id,
      username: r.friend_name,
      avatarId: isValidAvatarId(r.friend_avatar) ? r.friend_avatar : 'sprout',
      createdAt: Number(r.created_at),
    }));
  }

  addFriend(userId: string, friendId: string, username: string, avatarId: AvatarId): void {
    this.addFriendStmt.run(userId, friendId, username.slice(0, 24), avatarId, Date.now());
  }

  removeFriend(userId: string, friendId: string): void {
    this.removeFriendStmt.run(userId, friendId);
  }

  listGuestbook(roomId: RoomId): GuestbookEntry[] {
    const rows = this.listGuestbookStmt.all(roomId) as Array<{
      id: string;
      room_id: string;
      username: string;
      avatar_id: string;
      note: string;
      sticker: string;
      created_at: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      roomId: r.room_id as RoomId,
      username: r.username,
      avatarId: isValidAvatarId(r.avatar_id) ? r.avatar_id : 'sprout',
      note: r.note,
      sticker: r.sticker === '⭐' || r.sticker === '🌸' ? r.sticker : '☕',
      createdAt: Number(r.created_at),
    }));
  }

  addGuestbookEntry(entry: GuestbookEntry): GuestbookEntry[] {
    this.addGuestbookStmt.run(
      entry.id,
      entry.roomId,
      entry.username.slice(0, 24),
      entry.avatarId,
      entry.note.slice(0, 80),
      entry.sticker,
      entry.createdAt
    );
    this.pruneGuestbookStmt.run(entry.roomId, entry.roomId);
    return this.listGuestbook(entry.roomId);
  }

  getTopArcadeScores(limit = 5): ArcadeScoreEntry[] {
    const rows = this.topScoresStmt.all(limit) as Array<{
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
    const clamped = Math.max(0, Math.min(999, Math.floor(score)));
    this.recordScoreStmt.run(username.slice(0, 24), clamped, Date.now());
    return this.getTopArcadeScores(5);
  }

  getProfile(userId: string): StoredProfile | null {
    const row = this.getProfileStmt.get(userId) as ProfileRow | undefined;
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
    this.upsertProfileStmt.run(
      profile.userId,
      profile.provider,
      profile.username,
      profile.avatarId,
      profile.avatarCustom ? JSON.stringify(profile.avatarCustom) : null,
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
    return this.upsertProfile({
      userId,
      provider: existing?.provider ?? fallback.provider,
      username: fallback.username,
      avatarId: patch.avatarId ?? existing?.avatarId ?? fallback.avatarId,
      avatarCustom:
        patch.avatarCustom !== undefined
          ? sanitizeAvatarCustom(patch.avatarCustom)
          : (existing?.avatarCustom ?? null),
      statusText:
        patch.statusText !== undefined ? patch.statusText : (existing?.statusText ?? null),
      nameColor: patch.nameColor ?? existing?.nameColor ?? 'default',
    });
  }

  private saveEconomy(
    userId: string,
    state: PlayerEconomyState,
    now: Date
  ): PlayerEconomyState {
    this.upsertEconomyStmt.run(
      userId,
      state.sunbeams,
      state.dailyEarned,
      state.dailyDate,
      JSON.stringify(state.pocket),
      state.equippedItemId,
      state.activeErrand ? JSON.stringify(state.activeErrand) : null,
      JSON.stringify(state.completedErrandIds),
      now.getTime()
    );
    return state;
  }

  getEconomy(userId: string, now: Date = new Date()): PlayerEconomyState {
    const today = getTodayUtcDate(now);
    const row = this.getEconomyStmt.get(userId) as EconomyRow | undefined;

    if (!row) {
      const seeded: PlayerEconomyState = {
        sunbeams: STARTING_SUNBEAMS,
        dailyEarned: 0,
        dailyCap: DAILY_SUNBEAM_SOFT_CAP,
        dailyDate: today,
        pocket: STARTER_POCKET_ITEMS.map((slot) => ({ ...slot })),
        equippedItemId: null,
        activeErrand: null,
        completedErrandIds: [],
      };
      return this.saveEconomy(userId, seeded, now);
    }

    const pocket = sanitizePocketSlots(parseJsonSafe(row.pocket_json));
    const equippedItemId: PocketItemId | null =
      row.equipped_item_id &&
      isValidPocketItemId(row.equipped_item_id) &&
      pocket.some((slot) => slot.itemId === row.equipped_item_id && slot.qty >= 1)
        ? row.equipped_item_id
        : null;

    let activeErrand: ActiveErrandState | null = null;
    const rawErrand = parseJsonSafe(row.active_errand_json);
    if (rawErrand && typeof rawErrand === 'object') {
      const candidate = rawErrand as Record<string, unknown>;
      if (
        typeof candidate.errandId === 'string' &&
        getErrandDef(candidate.errandId) &&
        typeof candidate.progress === 'number' &&
        Number.isFinite(candidate.progress) &&
        candidate.progress >= 0
      ) {
        activeErrand = {
          errandId: candidate.errandId,
          progress: Math.floor(candidate.progress),
          acceptedAt:
            typeof candidate.acceptedAt === 'number' && Number.isFinite(candidate.acceptedAt)
              ? candidate.acceptedAt
              : now.getTime(),
        };
      }
    }

    const rawCompleted = parseJsonSafe(row.completed_errands_json);
    const parsedCompleted = Array.isArray(rawCompleted)
      ? Array.from(
          new Set(
            rawCompleted.filter(
              (id): id is string => typeof id === 'string' && Boolean(getErrandDef(id))
            )
          )
        )
      : [];

    const rolledOver = row.daily_date !== today;
    const state: PlayerEconomyState = {
      sunbeams: Math.max(0, Math.floor(Number(row.sunbeams) || 0)),
      dailyEarned: rolledOver ? 0 : Math.max(0, Math.floor(Number(row.daily_earned) || 0)),
      dailyCap: DAILY_SUNBEAM_SOFT_CAP,
      dailyDate: today,
      pocket,
      equippedItemId,
      activeErrand,
      completedErrandIds: rolledOver ? [] : parsedCompleted,
    };

    return rolledOver ? this.saveEconomy(userId, state, now) : state;
  }

  awardSunbeams(
    userId: string,
    baseAmount: number,
    options?: { bonusItemId?: PocketItemId; now?: Date }
  ): { economy: PlayerEconomyState; granted: number; tapered: boolean } {
    const now = options?.now ?? new Date();
    const current = this.getEconomy(userId, now);
    const { granted, tapered } = calculateSoftDailyReward(baseAmount, current.dailyEarned);
    current.sunbeams += granted;
    current.dailyEarned += granted;
    if (options?.bonusItemId && isValidPocketItemId(options.bonusItemId)) {
      addPocketItem(current.pocket, options.bonusItemId, 1);
    }
    const economy = this.saveEconomy(userId, current, now);
    return { economy, granted, tapered };
  }

  spendSunbeams(
    userId: string,
    cost: number,
    now: Date = new Date()
  ): { ok: true; economy: PlayerEconomyState } | { ok: false; economy: PlayerEconomyState; error: string } {
    const economy = this.getEconomy(userId, now);
    if (!Number.isFinite(cost) || cost < 0) {
      return { ok: false, economy, error: 'Invalid Sunbeam amount.' };
    }
    const cleanCost = Math.floor(cost);
    if (economy.sunbeams < cleanCost) {
      return { ok: false, economy, error: 'Not enough Sunbeams!' };
    }
    economy.sunbeams -= cleanCost;
    return { ok: true, economy: this.saveEconomy(userId, economy, now) };
  }

  useOrEquipPocketItem(
    userId: string,
    itemId: PocketItemId,
    now: Date = new Date()
  ):
    | { ok: true; action: 'used' | 'equipped' | 'unequipped'; economy: PlayerEconomyState }
    | { ok: false; error: string } {
    if (!isValidPocketItemId(itemId)) {
      return { ok: false, error: 'Unknown item.' };
    }
    const economy = this.getEconomy(userId, now);
    const idx = economy.pocket.findIndex((slot) => slot.itemId === itemId && slot.qty >= 1);
    if (idx === -1) {
      return { ok: false, error: 'You do not have that item in your pocket.' };
    }

    const def = getPocketItemDef(itemId);
    if (def.category === 'consumable') {
      const slot = economy.pocket[idx];
      slot.qty -= 1;
      if (slot.qty <= 0) {
        economy.pocket.splice(idx, 1);
        if (economy.equippedItemId === itemId) {
          economy.equippedItemId = null;
        }
      }
      return { ok: true, action: 'used', economy: this.saveEconomy(userId, economy, now) };
    }

    const next = economy.equippedItemId === itemId ? null : itemId;
    economy.equippedItemId = next;
    return {
      ok: true,
      action: next ? 'equipped' : 'unequipped',
      economy: this.saveEconomy(userId, economy, now),
    };
  }

  buyShopItem(
    userId: string,
    itemId: PocketItemId,
    now: Date = new Date()
  ): { ok: true; economy: PlayerEconomyState } | { ok: false; error: string } {
    if (!isValidPocketItemId(itemId)) {
      return { ok: false, error: 'Unknown item.' };
    }
    const def = getPocketItemDef(itemId);
    if (!def.shopPrice || def.shopPrice <= 0) {
      return { ok: false, error: 'This item is not sold at the stall.' };
    }
    const economy = this.getEconomy(userId, now);
    if (economy.sunbeams < def.shopPrice) {
      return { ok: false, error: 'Not enough Sunbeams!' };
    }
    const existing = economy.pocket.find((slot) => slot.itemId === itemId);
    if (existing) {
      if (existing.qty >= 99) {
        return { ok: false, error: 'Your pocket stack for this item is full!' };
      }
    } else if (economy.pocket.length >= MAX_POCKET_SLOTS) {
      return { ok: false, error: 'Your pocket is full!' };
    }

    economy.sunbeams -= def.shopPrice;
    addPocketItem(economy.pocket, itemId, 1);
    return { ok: true, economy: this.saveEconomy(userId, economy, now) };
  }

  acceptErrand(
    userId: string,
    errandId: string,
    now: Date = new Date()
  ): { ok: true; economy: PlayerEconomyState } | { ok: false; error: string } {
    const def = getErrandDef(errandId);
    if (!def) {
      return { ok: false, error: 'Unknown errand.' };
    }
    const economy = this.getEconomy(userId, now);
    if (economy.completedErrandIds.includes(def.id)) {
      return { ok: false, error: 'You already finished this errand today!' };
    }
    economy.activeErrand = {
      errandId: def.id,
      progress: 0,
      acceptedAt: now.getTime(),
    };
    return { ok: true, economy: this.saveEconomy(userId, economy, now) };
  }

  abandonErrand(userId: string, now: Date = new Date()): PlayerEconomyState {
    const economy = this.getEconomy(userId, now);
    economy.activeErrand = null;
    return this.saveEconomy(userId, economy, now);
  }

  advanceErrand(
    userId: string,
    event: ErrandAdvanceEvent,
    now: Date = new Date()
  ): {
    updated: boolean;
    completed?: { errandTitle: string; granted: number; rewardItemId: PocketItemId };
    economy?: PlayerEconomyState;
  } {
    // Fast-path: avoid full JSON deserialization on every emote/room-switch when no errand is active
    const peek = this.getActiveErrandStmt.get(userId) as
      | { active_errand_json: string | null }
      | undefined;
    if (!peek?.active_errand_json) {
      return { updated: false };
    }

    const economy = this.getEconomy(userId, now);
    if (!economy.activeErrand) {
      return { updated: false };
    }
    const def = getErrandDef(economy.activeErrand.errandId);
    if (!def) {
      return { updated: false };
    }

    const obj = def.objective;
    const matched =
      (event.kind === 'visit_room' &&
        obj.kind === 'visit_room' &&
        event.roomId === obj.targetRoomId) ||
      (event.kind === 'emote' && obj.kind === 'emote_count') ||
      (event.kind === 'jukebox' && obj.kind === 'use_jukebox') ||
      (event.kind === 'guestbook' && obj.kind === 'sign_guestbook');

    if (!matched) {
      return { updated: false, economy };
    }

    const nextProgress = economy.activeErrand.progress + 1;
    if (nextProgress < obj.targetCount) {
      economy.activeErrand = { ...economy.activeErrand, progress: nextProgress };
      return { updated: true, economy: this.saveEconomy(userId, economy, now) };
    }

    economy.activeErrand = null;
    if (!economy.completedErrandIds.includes(def.id)) {
      economy.completedErrandIds.push(def.id);
    }
    const { granted } = calculateSoftDailyReward(def.rewardSunbeams, economy.dailyEarned);
    economy.sunbeams += granted;
    economy.dailyEarned += granted;
    addPocketItem(economy.pocket, def.rewardItemId, 1);
    const saved = this.saveEconomy(userId, economy, now);
    return {
      updated: true,
      completed: {
        errandTitle: def.title,
        granted,
        rewardItemId: def.rewardItemId,
      },
      economy: saved,
    };
  }

  close(): void {
    this.db.close();
  }
}
