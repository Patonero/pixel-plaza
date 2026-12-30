import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { rankPayoutMult } from './dungeonScoring.js';
import type { RunNodeContents } from './dungeonRun.js';
import { GENERATOR_VERSION } from '../shared/dungeonGenerator.js';
import crypto from 'node:crypto';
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
  MAX_POCKET_SLOTS,
  STARTER_POCKET_ITEMS,
  STARTING_SUNBEAMS,
  calculateSoftDailyReward,
  calculateStallFee,
  getErrandDef,
  getPocketItemDef,
  getTodayUtcDate,
  isItemTradable,
  isValidPocketItemId,
  sanitizePocketSlots,
  type ActiveErrandState,
  type PlayerEconomyState,
  type PocketItemId,
  type PocketSlot,
} from '../shared/economy.js';
import {
  LOFT_DOORS,
  parseLoftLayout,
  validateGridLayout,
  type LoftDoor,
  type LoftLayoutItem,
} from '../shared/lofts.js';
import {
  MUSEUM_DONATION_REWARD,
  isValidSpeciesId,
  type CodexOverviewState,
  type MuseumDonationEntry,
  type SpeciesId,
  type UserCodexEntry,
} from '../shared/codex.js';
import {
  COMBAT_GEAR,
  DEFAULT_COMBAT_LOADOUT,
  DIFFICULTY_MODIFIERS,
  DUNGEON_DEFS,
  STANCE_IDS,
  applyCombatBuild,
  createDefaultCombatBuild,
  getCombatGearDef,
  validateCombatBuild,
  type CombatBuild,
  type CombatLoadout,
  type CombatProgressionState,
  type DifficultyId,
  type DungeonId,
  type StanceId,
} from '../shared/combat.js';
import {
  CLUB_EMBLEM_IDS,
  CLUB_MAX_MEMBERS,
  CLUB_NAME_MAX,
  CLUB_NAME_MIN,
  CLUB_TAG_REGEX,
  ClubGridLayoutSchema,
  DEFAULT_CLUB_DECOR,
  convertSlotDecorToGrid,
  getClubGrid,
  getCurrentVibeWeekKey,
  getHearthVibeTier,
  isValidDecorForSlot,
  normalizeClubTag,
  parseClubGridLayout,
  type ClubBadge,
  type ClubGridItem,
  type ClubDetail,
  type ClubEmblemId,
  type ClubLoungeState,
  type ClubMemberEntry,
  type ClubSummary,
} from '../shared/clubs.js';
import { KEYWORDS, STARTER_KEYWORD_IDS, isValidKeywordId, type KeywordSource } from '../shared/keywords.js';
import type { ArcadeGameId } from '../shared/minigames.js';
import { CombatBuildSchema, type ArcadeScoreEntry, type GuestbookEntry } from '../shared/protocol.js';
import type { RoomId } from '../shared/world.js';
import { sanitizeChatText } from './moderation.js';
import {
  USERNAME_MAX,
  hasBlockedTerm,
  sanitizeUsernameSeed,
  usernameError,
} from '../shared/names.js';

export function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { message?: unknown; errstr?: unknown };
  return (
    (typeof e.message === 'string' && /UNIQUE constraint failed/i.test(e.message)) ||
    (typeof e.errstr === 'string' && /UNIQUE constraint failed/i.test(e.errstr))
  );
}

function withNumericSuffix(base: string, n: number): string {
  const suffix = String(n);
  return `${base.slice(0, USERNAME_MAX - suffix.length)}${suffix}`;
}

export type DungeonRunOutcome = 'VICTORY' | 'DEFEAT' | 'ABANDONED';
export type DungeonRunRank = 'S' | 'A' | 'B' | 'C';

/** The inputs that regenerate a run exactly (#120 generator). */
export interface MapVersionMeta {
  version: number;
  baseHash: string;
  authorId: string;
  note: string;
  createdAt: number;
}

export interface DungeonRunSpec {
  seed: string;
  generatorVersion: number;
  dungeonId: string;
  difficulty: DifficultyId;
}

export interface DungeonRunRecord extends DungeonRunSpec {
  runId: string;
  outcome: DungeonRunOutcome;
  rank: DungeonRunRank | null;
  score: number;
  activeElapsedMs: number;
  partySizePeak: number;
  roomsCleared: number;
  wipeRoomIndex: number | null;
  /** Node kind the party wiped in (#165). */
  wipeNodeKind: string | null;
  /** Nodes walked, entry first; parallel to roomClearTimesMs (#165). */
  path: Array<{ id: string; kind: string }>;
  roomClearTimesMs: number[];
  /** Enter, clear and exit active-time ms per path node (#204). */
  nodeTimesMs?: Array<{ enterMs: number; clearMs: number | null; exitMs: number | null }>;
  /** Encounter, event, mutator and affixes per path node (#225). */
  nodeContents?: RunNodeContents[];
  isUnranked: boolean;
  godModeUsed: boolean;
  anomalyFlags: string[] | null;
  createdAt: number;
}

export interface DungeonRunPlayerRecord {
  accountId: string;
  weapons: unknown;
  buffs: unknown;
  damageDealt: number;
  kills: number;
  deaths: number;
  revives: number;
  poiseBreaks: number;
  /** #225; optional so older callers still compile */
  damageTaken?: number;
  lowestHpPct?: number;
  awardCardId: string | null;
  /** Path step, node kind and killing-hit source per death (#204). */
  deathLog?: Array<{ room: number; kind: string; source: string }>;
}

/** Dungeon health for the admin page (#132); ranked runs only, so god mode and replays stay out. */
export interface DungeonMetricsRow {
  dungeonId: string;
  difficulty: DifficultyId;
  runs: number;
  victories: number;
  defeats: number;
  abandons: number;
  /** Mean active time of victories; 0 without one. */
  avgClearMs: number;
  /** Mean fight time over victories, and defeats, per node kind (#165). Rooms without a fight read 0 ms and stay out. */
  avgMsByKind: Record<string, number>;
  wipesByKind: Record<string, number>;
}

/** One run for the admin list (#205), ranked or not. `rooms` follows the walked path; ms is 0 without a fight. */
export interface DungeonRecentRun {
  runId: string;
  seed: string;
  dungeonId: string;
  difficulty: DifficultyId;
  outcome: DungeonRunOutcome;
  rank: DungeonRunRank | null;
  activeElapsedMs: number;
  isUnranked: boolean;
  /** Made by an older generator, so not in the health totals. */
  isOldVersion: boolean;
  createdAt: number;
  rooms: Array<{ kind: string | null; ms: number; wiped: boolean; contents: RunNodeContents | null }>;
  /** damageTaken and lowestHpPct are null on runs from before #225 */
  players: Array<{ username: string; damageDealt: number; kills: number; deaths: number; damageTaken: number | null; lowestHpPct: number | null }>;
}

export interface DungeonAnomaly {
  runId: string;
  dungeonId: string;
  difficulty: DifficultyId;
  flags: string[];
  createdAt: number;
}

export interface DungeonLeaderboardEntry {
  runId: string;
  score: number;
  rank: DungeonRunRank | null;
  activeElapsedMs: number;
  partySizePeak: number;
  createdAt: number;
  /** Display names only; account ids never leave the server (#103). */
  usernames: string[];
}

export interface StoredLoft {
  ownerId: string;
  ownerName: string;
  door: LoftDoor;
  layout: LoftLayoutItem[];
}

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

interface CombatProgressRow {
  user_id: string;
  loadout_json: string;
  unlocked_gear_json: string;
  titles_json: string;
  active_title: string | null;
  mastery_json: string;
  clears_json: string;
  updated_at: number;
}

interface ClubRow {
  id: string;
  name: string;
  tag: string;
  emblem_id: string;
  host_user_id: string;
  is_public_room: number;
  members_can_decorate: number;
  decor_json: string;
  decor_grid_json: string | null;
  vibe_points: number;
  vibe_week_key: string;
  created_at: number;
}

function isValidClubEmblemId(id: string): id is ClubEmblemId {
  return (CLUB_EMBLEM_IDS as readonly string[]).includes(id);
}

function sanitizeClubName(raw: string): string {
  return sanitizeChatText(raw).slice(0, CLUB_NAME_MAX).trim();
}

function parseClubDecor(raw: string | null): Record<string, string> {
  const parsed = parseJsonSafe(raw);
  const decor: Record<string, string> = {};
  if (!parsed || typeof parsed !== 'object') return decor;
  for (const [slotId, itemId] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof itemId === 'string' && isValidDecorForSlot(slotId, itemId)) decor[slotId] = itemId;
  }
  return decor;
}

/** Grid layout; rows not yet migrated (#191) read their legacy slot decor */
function parseClubLayout(row: Pick<ClubRow, 'decor_json' | 'decor_grid_json'>): ClubGridItem[] {
  if (row.decor_grid_json !== null) {
    const layout = parseClubGridLayout(parseJsonSafe(row.decor_grid_json));
    if (layout) return layout;
  }
  return convertSlotDecorToGrid(parseClubDecor(row.decor_json));
}

const STARTER_COMBAT_GEAR_IDS: readonly string[] = COMBAT_GEAR.filter((g) => !g.bindOnPickup).map(
  (g) => g.id
);

function createDefaultMasteryXp(): Record<StanceId, number> {
  return Object.fromEntries(STANCE_IDS.map((s) => [s, 0])) as Record<StanceId, number>;
}

/** Old rows have no build: they get the default. Invalid builds fall back to the default too. */
function parseCombatBuild(raw: unknown, masteryXp: Record<StanceId, number>): CombatBuild {
  const parsed = CombatBuildSchema.safeParse(raw);
  if (!parsed.success || validateCombatBuild(parsed.data, masteryXp)) return createDefaultCombatBuild();
  return parsed.data;
}

function sanitizeCombatLoadout(
  raw: unknown,
  unlockedSet: Set<string>,
  masteryXp: Record<StanceId, number>
): CombatLoadout {
  const candidate = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pickSlot = (value: unknown, slot: 'weapon' | 'charm' | 'cloak', fallback: string): string => {
    if (typeof value !== 'string') return fallback;
    const def = getCombatGearDef(value);
    if (!def || def.slot !== slot) return fallback;
    if (def.bindOnPickup && !unlockedSet.has(def.id)) return fallback;
    return def.id;
  };
  return applyCombatBuild(
    {
      weaponId: pickSlot(candidate.weaponId, 'weapon', DEFAULT_COMBAT_LOADOUT.weaponId),
      charmId: pickSlot(candidate.charmId, 'charm', DEFAULT_COMBAT_LOADOUT.charmId),
      cloakId: pickSlot(candidate.cloakId, 'cloak', DEFAULT_COMBAT_LOADOUT.cloakId),
    },
    parseCombatBuild(candidate.build, masteryXp)
  );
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

function mergeTradableOfferItems(
  items: PocketSlot[]
): { ok: true; merged: PocketSlot[] } | { ok: false; error: string } {
  const counts = new Map<PocketItemId, number>();
  for (const slot of items) {
    if (!isValidPocketItemId(slot.itemId)) {
      return { ok: false, error: 'Unknown item.' };
    }
    if (!isItemTradable(slot.itemId)) {
      return { ok: false, error: 'Bound items cannot be traded.' };
    }
    if (!Number.isInteger(slot.qty) || slot.qty < 1) {
      return { ok: false, error: 'Invalid item quantity.' };
    }
    counts.set(slot.itemId, (counts.get(slot.itemId) ?? 0) + slot.qty);
  }
  return {
    ok: true,
    merged: Array.from(counts.entries()).map(([itemId, qty]) => ({ itemId, qty })),
  };
}

function removePocketItems(
  pocket: PocketSlot[],
  outgoing: PocketSlot[]
): PocketSlot[] | null {
  const next = pocket.map((slot) => ({ ...slot }));
  for (const { itemId, qty } of outgoing) {
    const idx = next.findIndex((slot) => slot.itemId === itemId);
    if (idx === -1 || next[idx].qty < qty) return null;
    next[idx].qty -= qty;
    if (next[idx].qty <= 0) {
      next.splice(idx, 1);
    }
  }
  return next;
}

function addPocketItemsChecked(
  pocket: PocketSlot[],
  incoming: PocketSlot[]
): PocketSlot[] | null {
  const next = pocket.map((slot) => ({ ...slot }));
  for (const { itemId, qty } of incoming) {
    const existing = next.find((slot) => slot.itemId === itemId);
    if (existing) {
      if (existing.qty + qty > 99) return null;
      existing.qty += qty;
    } else {
      if (next.length >= MAX_POCKET_SLOTS) return null;
      next.push({ itemId, qty });
    }
  }
  return next;
}

export class ProfileStore {
  private db: DatabaseSync;
  private dbPath: string;
  private getProfileStmt: StatementSync;
  private findUserByUsernameStmt: StatementSync;
  private upsertProfileStmt: StatementSync;
  private topScoresStmt: StatementSync;
  private recordScoreStmt: StatementSync;
  private listFriendsStmt: StatementSync;
  private addFriendStmt: StatementSync;
  private removeFriendStmt: StatementSync;
  private listIncomingFriendsStmt: StatementSync;
  private listGuestbookStmt: StatementSync;
  private addGuestbookStmt: StatementSync;
  private pruneGuestbookStmt: StatementSync;
  private pruneGuestbookByUserStmt: StatementSync;
  private getEconomyStmt: StatementSync;
  private getActiveErrandStmt: StatementSync;
  private upsertEconomyStmt: StatementSync;
  private listUserCodexStmt: StatementSync;
  private getUserCodexEntryStmt: StatementSync;
  private upsertUserCodexStmt: StatementSync;
  private ensureUserCodexStmt: StatementSync;
  private listMuseumDonationsStmt: StatementSync;
  private getMuseumDonationStmt: StatementSync;
  private insertMuseumDonationStmt: StatementSync;
  private countUserMuseumDonationsStmt: StatementSync;
  private insertFeedbackStmt: StatementSync;
  private recentFeedbackStmt: StatementSync;
  private getCombatProgressStmt: StatementSync;
  private listUserKeywordsStmt: StatementSync;
  private insertUserKeywordStmt: StatementSync;
  private upsertCombatProgressStmt: StatementSync;
  private getClubBadgeStmt: StatementSync;
  private getClubByIdStmt: StatementSync;
  private getClubIdForUserStmt: StatementSync;
  private listClubMembersStmt: StatementSync;
  private countClubMembersStmt: StatementSync;
  private listPublicClubsStmt: StatementSync;
  private insertClubStmt: StatementSync;
  private insertClubMemberStmt: StatementSync;
  private deleteClubMemberStmt: StatementSync;
  private getEarliestClubMemberStmt: StatementSync;
  private promoteClubMemberStmt: StatementSync;
  private updateClubHostStmt: StatementSync;
  private deleteClubStmt: StatementSync;
  private updateClubSettingsStmt: StatementSync;
  private updateClubVibeStmt: StatementSync;
  private updateClubDecorAndVibeStmt: StatementSync;
  private getLoftStmt: StatementSync;
  private saveLoftLayoutStmt: StatementSync;
  private saveLoftDoorStmt: StatementSync;
  private listOpenLoftsStmt: StatementSync;
  private isFriendStmt: StatementSync;

  /** Shared connection for modules with their own tables (analytics). */
  get sqlite(): DatabaseSync {
    return this.db;
  }

  constructor(databasePath: string) {
    this.dbPath = databasePath;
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
      CREATE TABLE IF NOT EXISTS arcade_game_scores (
        game_id TEXT NOT NULL,
        username TEXT NOT NULL,
        score INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (game_id, username)
      );
      INSERT OR IGNORE INTO arcade_game_scores (game_id, username, score, updated_at)
        SELECT 'star-catch', username, score, updated_at FROM arcade_scores;
      -- Keyed by player, not name: a rename keeps the score, and a new owner of a name does not get it.
      -- Legacy rows have no user id; they keep a 'name:' key and their old name.
      CREATE TABLE IF NOT EXISTS arcade_player_scores (
        game_id TEXT NOT NULL,
        player_key TEXT NOT NULL,
        username TEXT NOT NULL,
        score INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (game_id, player_key)
      );
      INSERT OR IGNORE INTO arcade_player_scores (game_id, player_key, username, score, updated_at)
        SELECT game_id, 'name:' || username, username, score, updated_at FROM arcade_game_scores;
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
      CREATE TABLE IF NOT EXISTS user_codex (
        user_id TEXT NOT NULL,
        species_id TEXT NOT NULL,
        caught_count INTEGER NOT NULL DEFAULT 1,
        first_caught_at INTEGER NOT NULL,
        best_size_cm INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, species_id)
      );
      CREATE TABLE IF NOT EXISTS user_keywords (
        user_id TEXT NOT NULL,
        keyword_id TEXT NOT NULL,
        acquired_at INTEGER NOT NULL,
        source TEXT NOT NULL,
        PRIMARY KEY (user_id, keyword_id)
      );
      CREATE TABLE IF NOT EXISTS museum_donations (
        species_id TEXT PRIMARY KEY,
        donor_user_id TEXT NOT NULL,
        donor_name TEXT NOT NULL,
        donated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS map_versions (
        room_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        map_json TEXT NOT NULL,
        base_hash TEXT NOT NULL,
        author_id TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        PRIMARY KEY (room_id, version)
      );
      CREATE TABLE IF NOT EXISTS beta_feedback (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        room_id TEXT NOT NULL,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        viewport TEXT,
        user_agent TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS player_combat_progress (
        user_id TEXT PRIMARY KEY,
        loadout_json TEXT NOT NULL,
        unlocked_gear_json TEXT NOT NULL DEFAULT '[]',
        titles_json TEXT NOT NULL DEFAULT '[]',
        active_title TEXT,
        mastery_json TEXT NOT NULL DEFAULT '{}',
        clears_json TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS clubs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        tag TEXT NOT NULL,
        emblem_id TEXT NOT NULL,
        host_user_id TEXT NOT NULL,
        is_public_room INTEGER NOT NULL DEFAULT 1,
        members_can_decorate INTEGER NOT NULL DEFAULT 1,
        decor_json TEXT NOT NULL DEFAULT '{}',
        vibe_points INTEGER NOT NULL DEFAULT 0,
        vibe_week_key TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS club_members (
        club_id TEXT NOT NULL,
        user_id TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (club_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_club_members_club ON club_members(club_id);
      CREATE TABLE IF NOT EXISTS player_rooms (
        user_id TEXT PRIMARY KEY,
        layout_json TEXT NOT NULL DEFAULT '[]',
        door TEXT NOT NULL DEFAULT 'unlisted',
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dungeon_runs (
        run_id TEXT PRIMARY KEY,
        dungeon_id TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        seed TEXT NOT NULL,
        generator_version INTEGER NOT NULL,
        outcome TEXT NOT NULL,
        rank TEXT,
        score INTEGER NOT NULL DEFAULT 0,
        active_elapsed_ms INTEGER NOT NULL,
        party_size_peak INTEGER NOT NULL,
        rooms_cleared INTEGER NOT NULL,
        wipe_room_index INTEGER,
        room_clear_times_json TEXT NOT NULL,
        is_unranked INTEGER NOT NULL DEFAULT 0,
        god_mode_used INTEGER NOT NULL DEFAULT 0,
        anomaly_flags_json TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dungeon_run_players (
        run_id TEXT NOT NULL REFERENCES dungeon_runs(run_id) ON DELETE CASCADE,
        account_id TEXT NOT NULL,
        weapons_json TEXT NOT NULL,
        buffs_json TEXT NOT NULL,
        damage_dealt INTEGER NOT NULL,
        kills INTEGER NOT NULL,
        deaths INTEGER NOT NULL,
        revives INTEGER NOT NULL,
        poise_breaks INTEGER NOT NULL,
        award_card_id TEXT,
        PRIMARY KEY (run_id, account_id)
      );
      DROP INDEX IF EXISTS idx_dungeon_runs_leaderboard;
      CREATE INDEX IF NOT EXISTS idx_dungeon_runs_board_v
        ON dungeon_runs (dungeon_id, difficulty, generator_version, is_unranked, outcome, score DESC, active_elapsed_ms ASC);
    `);
    // Nullable adds: rows from before each column stay readable
    for (const col of ['dungeon_runs ADD COLUMN path_json TEXT', 'dungeon_runs ADD COLUMN wipe_node_kind TEXT',
      'dungeon_runs ADD COLUMN node_times_json TEXT', 'dungeon_run_players ADD COLUMN deaths_json TEXT',
      'dungeon_runs ADD COLUMN node_contents_json TEXT', 'dungeon_run_players ADD COLUMN damage_taken INTEGER',
      'dungeon_run_players ADD COLUMN lowest_hp_pct REAL']) {
      try {
        this.db.exec(`ALTER TABLE ${col};`);
      } catch {
        // Column already exists
      }
    }
    try {
      this.db.exec('ALTER TABLE user_profiles ADD COLUMN avatar_custom TEXT;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE user_codex ADD COLUMN best_size_cm INTEGER NOT NULL DEFAULT 0;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE beta_feedback ADD COLUMN resolved_at INTEGER;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE user_profiles ADD COLUMN last_seen_at INTEGER;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE guestbook_entries ADD COLUMN user_id TEXT;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE user_profiles ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE user_profiles ADD COLUMN banned_at INTEGER;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE user_profiles ADD COLUMN map_editor_at INTEGER;');
    } catch {
      // Column already exists
    }
    try {
      this.db.exec('ALTER TABLE clubs ADD COLUMN decor_grid_json TEXT;');
    } catch {
      // Column already exists
    }
    this.migrateClubSlotDecorToGrid();

    this.migrateUsernamesAndCreateIndex();

    this.getProfileStmt = this.db.prepare(
      'SELECT user_id, provider, username, avatar_id, avatar_custom, status_text, name_color, updated_at FROM user_profiles WHERE user_id = ?'
    );
    this.findUserByUsernameStmt = this.db.prepare(
      'SELECT user_id FROM user_profiles WHERE LOWER(username) = LOWER(?) LIMIT 1'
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
      `SELECT s.game_id, COALESCE(up.username, s.username) AS username, s.score, s.updated_at
       FROM arcade_player_scores s LEFT JOIN user_profiles up ON up.user_id = s.player_key
       WHERE s.game_id = ? ORDER BY s.score DESC, s.updated_at ASC LIMIT ?`
    );
    this.recordScoreStmt = this.db.prepare(`
      INSERT INTO arcade_player_scores (game_id, player_key, username, score, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(game_id, player_key) DO UPDATE SET
        username = excluded.username,
        score = MAX(arcade_player_scores.score, excluded.score),
        updated_at = CASE WHEN excluded.score > arcade_player_scores.score THEN excluded.updated_at ELSE arcade_player_scores.updated_at END
    `);
    this.listFriendsStmt = this.db.prepare(
      `SELECT f.friend_id, COALESCE(up.username, f.friend_name) AS friend_name,
              COALESCE(up.avatar_id, f.friend_avatar) AS friend_avatar, f.created_at
       FROM friendships f LEFT JOIN user_profiles up ON up.user_id = f.friend_id
       WHERE f.user_id = ? ORDER BY f.created_at DESC`
    );
    this.addFriendStmt = this.db.prepare(`
      INSERT INTO friendships (user_id, friend_id, friend_name, friend_avatar, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, friend_id) DO UPDATE SET
        friend_name = excluded.friend_name,
        friend_avatar = excluded.friend_avatar
    `);
    this.removeFriendStmt = this.db.prepare(
      'DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)'
    );
    this.listIncomingFriendsStmt = this.db.prepare(
      `SELECT f.user_id AS friend_id, COALESCE(up.username, '') AS friend_name,
              COALESCE(up.avatar_id, 'sprout') AS friend_avatar, f.created_at
       FROM friendships f LEFT JOIN user_profiles up ON up.user_id = f.user_id
       WHERE f.friend_id = ? ORDER BY f.created_at DESC`
    );
    this.listGuestbookStmt = this.db.prepare(
      'SELECT id, room_id, username, avatar_id, note, sticker, created_at FROM guestbook_entries WHERE room_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 20'
    );
    this.addGuestbookStmt = this.db.prepare(
      'INSERT INTO guestbook_entries (id, room_id, username, avatar_id, note, sticker, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    this.pruneGuestbookByUserStmt = this.db.prepare(
      'DELETE FROM guestbook_entries WHERE room_id = ? AND user_id = ? AND id NOT IN (SELECT id FROM guestbook_entries WHERE room_id = ? AND user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)'
    );
    this.pruneGuestbookStmt = this.db.prepare(
      'DELETE FROM guestbook_entries WHERE room_id = ? AND id NOT IN (SELECT id FROM guestbook_entries WHERE room_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 20)'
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
    this.listUserCodexStmt = this.db.prepare(
      'SELECT species_id, caught_count, first_caught_at, best_size_cm FROM user_codex WHERE user_id = ? ORDER BY first_caught_at ASC'
    );
    this.getUserCodexEntryStmt = this.db.prepare(
      'SELECT species_id, best_size_cm FROM user_codex WHERE user_id = ? AND species_id = ?'
    );
    this.upsertUserCodexStmt = this.db.prepare(`
      INSERT INTO user_codex (user_id, species_id, caught_count, first_caught_at, best_size_cm)
      VALUES (?, ?, 1, ?, ?)
      ON CONFLICT(user_id, species_id) DO UPDATE SET
        caught_count = user_codex.caught_count + 1,
        best_size_cm = MAX(user_codex.best_size_cm, excluded.best_size_cm)
    `);
    this.ensureUserCodexStmt = this.db.prepare(`
      INSERT OR IGNORE INTO user_codex (user_id, species_id, caught_count, first_caught_at)
      VALUES (?, ?, 1, ?)
    `);
    this.listMuseumDonationsStmt = this.db.prepare(
      'SELECT species_id, donor_user_id, donor_name, donated_at FROM museum_donations ORDER BY donated_at ASC'
    );
    this.getMuseumDonationStmt = this.db.prepare(
      'SELECT species_id FROM museum_donations WHERE species_id = ?'
    );
    this.insertMuseumDonationStmt = this.db.prepare(
      'INSERT INTO museum_donations (species_id, donor_user_id, donor_name, donated_at) VALUES (?, ?, ?, ?)'
    );
    this.countUserMuseumDonationsStmt = this.db.prepare(
      'SELECT COUNT(*) AS count FROM museum_donations WHERE donor_user_id = ?'
    );
    this.insertFeedbackStmt = this.db.prepare(
      'INSERT INTO beta_feedback (id, user_id, username, room_id, category, message, viewport, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    this.recentFeedbackStmt = this.db.prepare(
      'SELECT id, user_id, username, room_id, category, message, viewport, created_at, resolved_at FROM beta_feedback ORDER BY created_at DESC LIMIT ?'
    );
    this.listUserKeywordsStmt = this.db.prepare('SELECT keyword_id FROM user_keywords WHERE user_id = ?');
    this.insertUserKeywordStmt = this.db.prepare(
      'INSERT OR IGNORE INTO user_keywords (user_id, keyword_id, acquired_at, source) VALUES (?, ?, ?, ?)'
    );
    this.getCombatProgressStmt = this.db.prepare(
      'SELECT user_id, loadout_json, unlocked_gear_json, titles_json, active_title, mastery_json, clears_json, updated_at FROM player_combat_progress WHERE user_id = ?'
    );
    this.upsertCombatProgressStmt = this.db.prepare(`
      INSERT INTO player_combat_progress (
        user_id, loadout_json, unlocked_gear_json, titles_json, active_title, mastery_json, clears_json, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        loadout_json = excluded.loadout_json,
        unlocked_gear_json = excluded.unlocked_gear_json,
        titles_json = excluded.titles_json,
        active_title = excluded.active_title,
        mastery_json = excluded.mastery_json,
        clears_json = excluded.clears_json,
        updated_at = excluded.updated_at
    `);
    this.getClubBadgeStmt = this.db.prepare(`
      SELECT c.id AS club_id, c.tag, c.emblem_id
      FROM club_members cm
      JOIN clubs c ON c.id = cm.club_id
      WHERE cm.user_id = ?
    `);
    this.getClubByIdStmt = this.db.prepare(`
      SELECT id, name, tag, emblem_id, host_user_id, is_public_room, members_can_decorate, decor_json, decor_grid_json, vibe_points, vibe_week_key, created_at
      FROM clubs
      WHERE id = ?
    `);
    this.getClubIdForUserStmt = this.db.prepare(
      'SELECT club_id, role FROM club_members WHERE user_id = ?'
    );
    this.listClubMembersStmt = this.db.prepare(`
      SELECT cm.user_id, cm.role, cm.joined_at, up.username, up.avatar_id
      FROM club_members cm
      LEFT JOIN user_profiles up ON up.user_id = cm.user_id
      WHERE cm.club_id = ?
      ORDER BY CASE WHEN cm.role = 'host' THEN 0 ELSE 1 END, cm.joined_at ASC
    `);
    this.countClubMembersStmt = this.db.prepare(
      'SELECT COUNT(*) AS count FROM club_members WHERE club_id = ?'
    );
    this.listPublicClubsStmt = this.db.prepare(`
      SELECT c.id, c.name, c.tag, c.emblem_id, c.is_public_room, c.members_can_decorate, c.vibe_points, c.vibe_week_key, c.created_at,
             COUNT(cm.user_id) AS member_count
      FROM clubs c
      LEFT JOIN club_members cm ON cm.club_id = c.id
      WHERE c.is_public_room = 1
      GROUP BY c.id
      ORDER BY member_count DESC, c.vibe_points DESC, c.created_at DESC
      LIMIT ?
    `);
    this.insertClubStmt = this.db.prepare(`
      INSERT INTO clubs (
        id, name, tag, emblem_id, host_user_id, is_public_room, members_can_decorate, decor_json, decor_grid_json, vibe_points, vibe_week_key, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.insertClubMemberStmt = this.db.prepare(
      'INSERT INTO club_members (club_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)'
    );
    this.deleteClubMemberStmt = this.db.prepare(
      'DELETE FROM club_members WHERE club_id = ? AND user_id = ?'
    );
    this.getEarliestClubMemberStmt = this.db.prepare(
      'SELECT user_id FROM club_members WHERE club_id = ? ORDER BY joined_at ASC LIMIT 1'
    );
    this.promoteClubMemberStmt = this.db.prepare(
      "UPDATE club_members SET role = 'host' WHERE club_id = ? AND user_id = ?"
    );
    this.updateClubHostStmt = this.db.prepare('UPDATE clubs SET host_user_id = ? WHERE id = ?');
    this.deleteClubStmt = this.db.prepare('DELETE FROM clubs WHERE id = ?');
    this.updateClubSettingsStmt = this.db.prepare(`
      UPDATE clubs
      SET name = ?, tag = ?, emblem_id = ?, is_public_room = ?, members_can_decorate = ?
      WHERE id = ?
    `);
    this.updateClubVibeStmt = this.db.prepare(
      'UPDATE clubs SET vibe_points = ?, vibe_week_key = ? WHERE id = ?'
    );
    this.updateClubDecorAndVibeStmt = this.db.prepare(
      'UPDATE clubs SET decor_grid_json = ?, vibe_points = ?, vibe_week_key = ? WHERE id = ?'
    );
    this.getLoftStmt = this.db.prepare(`
      SELECT up.username, pr.layout_json, pr.door
      FROM user_profiles up
      LEFT JOIN player_rooms pr ON pr.user_id = up.user_id
      WHERE up.user_id = ?
    `);
    this.saveLoftLayoutStmt = this.db.prepare(`
      INSERT INTO player_rooms (user_id, layout_json, door, updated_at)
      VALUES (?, ?, 'unlisted', ?)
      ON CONFLICT(user_id) DO UPDATE SET
        layout_json = excluded.layout_json,
        updated_at = excluded.updated_at
    `);
    this.saveLoftDoorStmt = this.db.prepare(`
      INSERT INTO player_rooms (user_id, layout_json, door, updated_at)
      VALUES (?, '[]', ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        door = excluded.door,
        updated_at = excluded.updated_at
    `);
    this.listOpenLoftsStmt = this.db.prepare(`
      SELECT pr.user_id, up.username,
             CASE WHEN json_valid(pr.layout_json) THEN json_array_length(pr.layout_json) ELSE 0 END AS items
      FROM player_rooms pr
      JOIN user_profiles up ON up.user_id = pr.user_id
      WHERE pr.door = 'open'
      ORDER BY pr.updated_at DESC
      LIMIT ?
    `);
    this.isFriendStmt = this.db.prepare(
      'SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?'
    );
  }

  /** null when the owner has no profile. Bad stored JSON reads as an empty layout. */
  getLoft(ownerId: string): StoredLoft | null {
    const row = this.getLoftStmt.get(ownerId) as
      | { username: string; layout_json: string | null; door: string | null }
      | undefined;
    if (!row) return null;
    let layout: LoftLayoutItem[] = [];
    try {
      layout = parseLoftLayout(JSON.parse(row.layout_json ?? '[]')) ?? [];
    } catch {
      layout = [];
    }
    const door = (LOFT_DOORS as readonly string[]).includes(row.door ?? '')
      ? (row.door as LoftDoor)
      : 'unlisted';
    return { ownerId, ownerName: row.username, door, layout };
  }

  /** Caller validates the layout */
  saveLoftLayout(ownerId: string, layout: LoftLayoutItem[]): void {
    this.saveLoftLayoutStmt.run(ownerId, JSON.stringify(layout), Date.now());
  }

  saveLoftDoor(ownerId: string, door: LoftDoor): void {
    this.saveLoftDoorStmt.run(ownerId, door, Date.now());
  }

  /** Most recently updated first */
  listOpenLofts(limit: number): Array<{ ownerId: string; ownerName: string; items: number }> {
    const rows = this.listOpenLoftsStmt.all(limit) as Array<{
      user_id: string;
      username: string;
      items: number;
    }>;
    return rows.map((r) => ({
      ownerId: r.user_id,
      ownerName: r.username,
      items: Number(r.items) || 0,
    }));
  }

  /** True when userId has friendId on their friends list */
  isFriend(userId: string, friendId: string): boolean {
    return this.isFriendStmt.get(userId, friendId) !== undefined;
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

  /** Accounts that added `userId`. With listFriends this gives mutual friends and one-way requests. */
  listIncomingFriends(userId: string): StoredFriend[] {
    return (this.listIncomingFriendsStmt.all(userId) as Array<{
      friend_id: string;
      friend_name: string;
      friend_avatar: string;
      created_at: number;
    }>).map((row) => ({
      friendId: row.friend_id,
      username: row.friend_name,
      avatarId: row.friend_avatar as AvatarId,
      createdAt: row.created_at,
    }));
  }

  /** Unfriend, cancel or decline: drops both directions. */
  removeFriend(userId: string, friendId: string): void {
    this.removeFriendStmt.run(userId, friendId, friendId, userId);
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

  /** One player keeps at most `guestbookPerUser` notes per room, so nobody can wipe a guestbook alone (#85). */
  addGuestbookEntry(entry: GuestbookEntry, userId: string): GuestbookEntry[] {
    this.addGuestbookStmt.run(
      entry.id,
      entry.roomId,
      entry.username.slice(0, 24),
      entry.avatarId,
      entry.note.slice(0, 80),
      entry.sticker,
      entry.createdAt,
      userId
    );
    const cap = COMBAT_TUNING.limits.guestbookPerUser;
    this.pruneGuestbookByUserStmt.run(entry.roomId, userId, entry.roomId, userId, cap);
    this.pruneGuestbookStmt.run(entry.roomId, entry.roomId);
    return this.listGuestbook(entry.roomId);
  }

  getArcadeHighScores(
    limit = 5,
    gameId: ArcadeGameId = 'star-catch'
  ): ArcadeScoreEntry[] {
    const rows = this.topScoresStmt.all(gameId, limit) as Array<{
      game_id: string;
      username: string;
      score: number;
      updated_at: number;
    }>;
    return rows.map((r) => ({
      gameId: r.game_id as ArcadeGameId,
      username: r.username,
      score: Number(r.score),
      updatedAt: Number(r.updated_at),
    }));
  }

  getTopArcadeScores(
    limit = 5,
    gameId: ArcadeGameId = 'star-catch'
  ): ArcadeScoreEntry[] {
    return this.getArcadeHighScores(limit, gameId);
  }

  getAllArcadeHighScores(limit = 5): Record<ArcadeGameId, ArcadeScoreEntry[]> {
    return {
      'star-catch': this.getArcadeHighScores(limit, 'star-catch'),
      'meteor-dodge': this.getArcadeHighScores(limit, 'meteor-dodge'),
      'synth-tap': this.getArcadeHighScores(limit, 'synth-tap'),
    };
  }

  recordArcadeScore(
    userId: string,
    username: string,
    score: number,
    gameId: ArcadeGameId = 'star-catch',
    limit = 5
  ): ArcadeScoreEntry[] {
    const clamped = Math.max(0, Math.min(999, Math.floor(score)));
    this.recordScoreStmt.run(gameId, userId, username.slice(0, 24), clamped, Date.now());
    return this.getArcadeHighScores(limit, gameId);
  }

  /** Writes a finished run and its players atomically (#121). */
  recordDungeonRun(run: DungeonRunRecord, players: DungeonRunPlayerRecord[]): void {
    this.runImmediateTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO dungeon_runs (run_id, dungeon_id, difficulty, seed, generator_version, outcome, rank, score,
             active_elapsed_ms, party_size_peak, rooms_cleared, wipe_room_index, room_clear_times_json,
             is_unranked, god_mode_used, anomaly_flags_json, created_at, path_json, wipe_node_kind, node_times_json,
             node_contents_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          run.runId,
          run.dungeonId,
          run.difficulty,
          run.seed,
          run.generatorVersion,
          run.outcome,
          run.rank,
          Math.round(run.score),
          Math.round(run.activeElapsedMs),
          run.partySizePeak,
          run.roomsCleared,
          run.wipeRoomIndex,
          JSON.stringify(run.roomClearTimesMs),
          run.isUnranked ? 1 : 0,
          run.godModeUsed ? 1 : 0,
          run.anomalyFlags ? JSON.stringify(run.anomalyFlags) : null,
          run.createdAt,
          run.path ? JSON.stringify(run.path) : null,
          run.wipeNodeKind ?? null,
          run.nodeTimesMs ? JSON.stringify(run.nodeTimesMs) : null,
          run.nodeContents ? JSON.stringify(run.nodeContents) : null
        );
      const insertPlayer = this.db.prepare(
        `INSERT INTO dungeon_run_players (run_id, account_id, weapons_json, buffs_json, damage_dealt, kills,
           deaths, revives, poise_breaks, award_card_id, deaths_json, damage_taken, lowest_hp_pct)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const p of players) {
        insertPlayer.run(
          run.runId,
          p.accountId,
          JSON.stringify(p.weapons ?? null),
          JSON.stringify(p.buffs ?? []),
          Math.round(p.damageDealt),
          p.kills,
          p.deaths,
          p.revives,
          p.poiseBreaks,
          p.awardCardId,
          p.deathLog ? JSON.stringify(p.deathLog) : null,
          p.damageTaken === undefined ? null : Math.round(p.damageTaken),
          p.lowestHpPct === undefined ? null : Math.round(p.lowestHpPct * 1000) / 1000
        );
      }
      return {};
    });
  }

  /** Ranked victories of the current generator only, best score first, then fastest (#121, #155). */
  getDungeonLeaderboard(dungeonId: string, difficulty: DifficultyId, limit = 10, generatorVersion = GENERATOR_VERSION): DungeonLeaderboardEntry[] {
    const rows = this.db
      .prepare(
        `SELECT run_id, score, rank, active_elapsed_ms, party_size_peak, created_at FROM dungeon_runs
         WHERE dungeon_id = ? AND difficulty = ? AND generator_version = ? AND is_unranked = 0 AND outcome = 'VICTORY'
         ORDER BY score DESC, active_elapsed_ms ASC LIMIT ?`
      )
      .all(dungeonId, difficulty, generatorVersion, limit) as Array<{
      run_id: string;
      score: number;
      rank: string | null;
      active_elapsed_ms: number;
      party_size_peak: number;
      created_at: number;
    }>;
    const namesStmt = this.db.prepare(
      `SELECT COALESCE(u.username, '?') AS username FROM dungeon_run_players p
       LEFT JOIN user_profiles u ON u.user_id = p.account_id WHERE p.run_id = ? ORDER BY p.account_id`
    );
    return rows.map((r) => ({
      runId: r.run_id,
      score: Number(r.score),
      rank: r.rank as DungeonRunRank | null,
      activeElapsedMs: Number(r.active_elapsed_ms),
      partySizePeak: Number(r.party_size_peak),
      createdAt: Number(r.created_at),
      usernames: (namesStmt.all(r.run_id) as Array<{ username: string }>).map((n) => n.username),
    }));
  }

  /** The spec needed to clone a past run (#121, admin seed cloning). */
  getDungeonMetrics(sinceMs: number): { rows: DungeonMetricsRow[]; recent: DungeonRecentRun[]; anomalies: DungeonAnomaly[] } {
    const runs = this.db
      .prepare(
        `SELECT dungeon_id, difficulty, outcome, active_elapsed_ms, room_clear_times_json, path_json, wipe_node_kind FROM dungeon_runs
         WHERE created_at >= ? AND is_unranked = 0 AND generator_version = ?`
      )
      .all(sinceMs, GENERATOR_VERSION) as Array<{
      dungeon_id: string;
      difficulty: DifficultyId;
      outcome: DungeonRunOutcome;
      active_elapsed_ms: number;
      room_clear_times_json: string;
      path_json: string | null;
      wipe_node_kind: string | null;
    }>;
    type Acc = DungeonMetricsRow & { kindSums: Record<string, number>; kindCounts: Record<string, number> };
    const byKey = new Map<string, Acc>();
    for (const r of runs) {
      const key = `${r.dungeon_id}:${r.difficulty}`;
      let row = byKey.get(key);
      if (!row) {
        row = {
          dungeonId: r.dungeon_id,
          difficulty: r.difficulty,
          runs: 0,
          victories: 0,
          defeats: 0,
          abandons: 0,
          avgClearMs: 0,
          avgMsByKind: {},
          wipesByKind: {},
          kindSums: {},
          kindCounts: {},
        };
        byKey.set(key, row);
      }
      row.runs++;
      if (r.outcome === 'VICTORY') {
        row.victories++;
        row.avgClearMs += r.active_elapsed_ms; // a sum until the mean below
        const times = JSON.parse(r.room_clear_times_json) as number[];
        const path = r.path_json ? (JSON.parse(r.path_json) as Array<{ kind: string }>) : [];
        times.forEach((ms, i) => {
          const kind = path[i]?.kind;
          if (kind && ms > 0) {
            row!.kindSums[kind] = (row!.kindSums[kind] ?? 0) + ms;
            row!.kindCounts[kind] = (row!.kindCounts[kind] ?? 0) + 1;
          }
        });
      } else if (r.outcome === 'DEFEAT') {
        row.defeats++;
        if (r.wipe_node_kind) row.wipesByKind[r.wipe_node_kind] = (row.wipesByKind[r.wipe_node_kind] ?? 0) + 1;
      } else row.abandons++;
    }
    const rows = Array.from(byKey.values(), ({ kindSums, kindCounts, ...row }) => ({
      ...row,
      avgClearMs: Math.round(row.avgClearMs / (row.victories || 1)),
      avgMsByKind: Object.fromEntries(Object.entries(kindSums).map(([k, sum]) => [k, Math.round(sum / (kindCounts[k] || 1))])),
    }));
    const anomalies = (
      this.db
        .prepare(
          `SELECT run_id, dungeon_id, difficulty, anomaly_flags_json, created_at FROM dungeon_runs
           WHERE created_at >= ? AND anomaly_flags_json IS NOT NULL ORDER BY created_at DESC LIMIT 20`
        )
        .all(sinceMs) as Array<{ run_id: string; dungeon_id: string; difficulty: DifficultyId; anomaly_flags_json: string; created_at: number }>
    ).map((a) => ({
      runId: a.run_id,
      dungeonId: a.dungeon_id,
      difficulty: a.difficulty,
      flags: JSON.parse(a.anomaly_flags_json) as string[],
      createdAt: a.created_at,
    }));
    const playersStmt = this.db.prepare(
      `SELECT COALESCE(u.username, '?') AS username, p.damage_dealt, p.kills, p.deaths, p.damage_taken, p.lowest_hp_pct FROM dungeon_run_players p
       LEFT JOIN user_profiles u ON u.user_id = p.account_id WHERE p.run_id = ? ORDER BY p.damage_dealt DESC`
    );
    const recent = (
      this.db
        .prepare(
          `SELECT run_id, seed, dungeon_id, difficulty, outcome, rank, active_elapsed_ms, is_unranked, generator_version, created_at,
             wipe_room_index, room_clear_times_json, path_json, node_contents_json FROM dungeon_runs
           WHERE created_at >= ? ORDER BY created_at DESC LIMIT 20`
        )
        .all(sinceMs) as Array<{
        run_id: string;
        seed: string;
        dungeon_id: string;
        difficulty: DifficultyId;
        outcome: DungeonRunOutcome;
        rank: DungeonRunRank | null;
        active_elapsed_ms: number;
        is_unranked: number;
        generator_version: number;
        created_at: number;
        wipe_room_index: number | null;
        room_clear_times_json: string;
        path_json: string | null;
        node_contents_json: string | null;
      }>
    ).map((r) => {
      const times = JSON.parse(r.room_clear_times_json) as number[];
      const contents = r.node_contents_json ? (JSON.parse(r.node_contents_json) as RunNodeContents[]) : [];
      const path = r.path_json ? (JSON.parse(r.path_json) as Array<{ kind: string }>) : [];
      const roomCount = Math.max(times.length, path.length, r.wipe_room_index === null ? 0 : r.wipe_room_index + 1);
      return {
        runId: r.run_id,
        seed: r.seed,
        dungeonId: r.dungeon_id,
        difficulty: r.difficulty,
        outcome: r.outcome,
        rank: r.rank,
        activeElapsedMs: r.active_elapsed_ms,
        isUnranked: r.is_unranked === 1,
        isOldVersion: r.generator_version !== GENERATOR_VERSION,
        createdAt: r.created_at,
        rooms: Array.from({ length: roomCount }, (_, i) => ({
          kind: path[i]?.kind ?? null,
          ms: times[i] ?? 0,
          wiped: i === r.wipe_room_index,
          contents: contents[i] ?? null,
        })),
        players: (
          playersStmt.all(r.run_id) as Array<{
            username: string;
            damage_dealt: number;
            kills: number;
            deaths: number;
            damage_taken: number | null;
            lowest_hp_pct: number | null;
          }>
        ).map((p) => ({
          username: p.username,
          damageDealt: p.damage_dealt,
          kills: p.kills,
          deaths: p.deaths,
          damageTaken: p.damage_taken,
          lowestHpPct: p.lowest_hp_pct,
        })),
      };
    });
    return { rows, recent, anomalies };
  }

  /** Published room maps (#247): every publish is a new version; the newest per room is live. */
  insertMapVersion(roomId: string, mapJson: string, baseHash: string, authorId: string, note: string, now = Date.now()): number {
    const row = this.db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM map_versions WHERE room_id = ?').get(roomId) as { v: number };
    const version = row.v + 1;
    this.db
      .prepare('INSERT INTO map_versions (room_id, version, map_json, base_hash, author_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(roomId, version, mapJson, baseHash, authorId, note, now);
    return version;
  }

  listMapVersions(roomId: string): MapVersionMeta[] {
    return (
      this.db
        .prepare('SELECT version, base_hash, author_id, note, created_at FROM map_versions WHERE room_id = ? ORDER BY version DESC LIMIT 50')
        .all(roomId) as Array<{ version: number; base_hash: string; author_id: string; note: string; created_at: number }>
    ).map((r) => ({ version: r.version, baseHash: r.base_hash, authorId: r.author_id, note: r.note, createdAt: r.created_at }));
  }

  getMapVersion(roomId: string, version: number): { mapJson: string; baseHash: string } | null {
    const row = this.db.prepare('SELECT map_json, base_hash FROM map_versions WHERE room_id = ? AND version = ?').get(roomId, version) as
      | { map_json: string; base_hash: string }
      | undefined;
    return row ? { mapJson: row.map_json, baseHash: row.base_hash } : null;
  }

  latestMapVersions(): Array<{ roomId: string; version: number; mapJson: string; baseHash: string }> {
    return (
      this.db
        .prepare(
          `SELECT m.room_id, m.version, m.map_json, m.base_hash FROM map_versions m
           JOIN (SELECT room_id, MAX(version) AS v FROM map_versions GROUP BY room_id) t ON t.room_id = m.room_id AND t.v = m.version`
        )
        .all() as Array<{ room_id: string; version: number; map_json: string; base_hash: string }>
    ).map((r) => ({ roomId: r.room_id, version: r.version, mapJson: r.map_json, baseHash: r.base_hash }));
  }

  getDungeonRunSpec(runId: string): DungeonRunSpec | null {
    const row = this.db
      .prepare('SELECT seed, generator_version, dungeon_id, difficulty FROM dungeon_runs WHERE run_id = ?')
      .get(runId) as
      | { seed: string; generator_version: number; dungeon_id: string; difficulty: DifficultyId }
      | undefined;
    if (!row) return null;
    return {
      seed: row.seed,
      generatorVersion: Number(row.generator_version),
      dungeonId: row.dungeon_id,
      difficulty: row.difficulty,
    };
  }

  /** One-time idempotent migration (#97): replace spaces with _, deduplicate case-insensitively, then add unique index. */
  private migrateUsernamesAndCreateIndex(): void {
    const hasIndex = this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'idx_user_profiles_username_lower'")
      .get();
    if (hasIndex) return;

    const rows = this.db
      .prepare('SELECT user_id, username FROM user_profiles ORDER BY updated_at ASC, user_id ASC')
      .all() as Array<{ user_id: string; username: string }>;

    const seen = new Set<string>();
    const updates: Array<{ userId: string; username: string }> = [];

    for (const row of rows) {
      let base = row.username;
      if (usernameError(base)) {
        const cleaned = sanitizeUsernameSeed(base);
        base = !usernameError(cleaned) ? cleaned : 'Player';
      }
      let next = base;
      if (seen.has(next.toLowerCase())) {
        let n = 2;
        while (seen.has(withNumericSuffix(base, n).toLowerCase())) {
          n += 1;
        }
        next = withNumericSuffix(base, n);
      }
      seen.add(next.toLowerCase());
      if (next !== row.username) {
        updates.push({ userId: row.user_id, username: next });
      }
    }

    const updateStmt = this.db.prepare('UPDATE user_profiles SET username = ? WHERE user_id = ?');
    this.db.exec('BEGIN');
    try {
      for (const u of updates) {
        updateStmt.run(u.username, u.userId);
      }
      this.db.exec(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_username_lower ON user_profiles(LOWER(username));'
      );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  isUsernameTaken(username: string, excludeUserId?: string): boolean {
    const row = this.findUserByUsernameStmt.get(username) as { user_id: string } | undefined;
    return Boolean(row && row.user_id !== excludeUserId);
  }

  allocateUniqueUsername(base: string, excludeUserId?: string): string {
    const seed = !usernameError(base) ? base : sanitizeUsernameSeed(base);
    const safeBase = !usernameError(seed) ? seed : 'Player';
    if (!this.isUsernameTaken(safeBase, excludeUserId)) return safeBase;
    for (let n = 2; n < 10_000; n++) {
      const candidate = withNumericSuffix(safeBase, n);
      if (!this.isUsernameTaken(candidate, excludeUserId)) return candidate;
    }
    return withNumericSuffix('Player', crypto.randomInt(10_000, 99_999));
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
      username?: string;
    }
  ): StoredProfile {
    const existing = this.getProfile(userId);
    return this.upsertProfile({
      userId,
      provider: existing?.provider ?? fallback.provider,
      // The stored name wins over the cookie's copy, so a stale cookie cannot undo a rename.
      username: patch.username ?? existing?.username ?? fallback.username,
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
        dailyCap: COMBAT_TUNING.economy.dailySoftCap,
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
      dailyCap: COMBAT_TUNING.economy.dailySoftCap,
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

    if (def.category === 'gear' || !def.heldVisual) {
      return { ok: true, action: 'equipped', economy };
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
    const existing = economy.pocket.find((slot) => slot.itemId === itemId);
    if (def.uniqueOwned && existing) {
      return { ok: false, error: 'Already owned.' };
    }
    if (economy.sunbeams < def.shopPrice) {
      return { ok: false, error: 'Not enough Sunbeams!' };
    }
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

  private runImmediateTransaction<T extends object>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      const failed = 'ok' in result && (result as { ok?: unknown }).ok === false;
      this.db.exec(failed ? 'ROLLBACK' : 'COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw err;
    }
  }

  executeStallPurchase(
    buyerUserId: string,
    sellerUserId: string,
    itemId: PocketItemId,
    qty: number,
    unitPrice: number,
    now: Date = new Date()
  ):
    | {
        ok: true;
        buyerEconomy: PlayerEconomyState;
        sellerEconomy: PlayerEconomyState;
        total: number;
        fee: number;
        sellerNet: number;
      }
    | { ok: false; error: string } {
    if (buyerUserId === sellerUserId) {
      return { ok: false, error: 'Cannot buy from your own stall.' };
    }
    if (!isValidPocketItemId(itemId)) {
      return { ok: false, error: 'Unknown item.' };
    }
    if (!isItemTradable(itemId)) {
      return { ok: false, error: 'Bound items cannot be traded.' };
    }
    if (!Number.isInteger(qty) || qty < 1) {
      return { ok: false, error: 'Invalid purchase quantity.' };
    }
    if (!Number.isInteger(unitPrice) || unitPrice < 1) {
      return { ok: false, error: 'Invalid item price.' };
    }
    const total = qty * unitPrice;
    if (!Number.isSafeInteger(total) || total < 1) {
      return { ok: false, error: 'Invalid purchase total.' };
    }

    return this.runImmediateTransaction(() => {
      const buyer = this.getEconomy(buyerUserId, now);
      const seller = this.getEconomy(sellerUserId, now);
      const fee = calculateStallFee(total);
      const sellerNet = total - fee;

      if (buyer.sunbeams < total) {
        return { ok: false, error: 'Not enough Sunbeams!' };
      }

      const sellerIdx = seller.pocket.findIndex((slot) => slot.itemId === itemId);
      if (sellerIdx === -1 || seller.pocket[sellerIdx].qty < qty) {
        return { ok: false, error: 'Seller no longer has enough stock.' };
      }

      const buyerSlot = buyer.pocket.find((slot) => slot.itemId === itemId);
      if (buyerSlot) {
        if (buyerSlot.qty + qty > 99) {
          return { ok: false, error: 'Not enough Pocket space.' };
        }
      } else if (buyer.pocket.length >= MAX_POCKET_SLOTS) {
        return { ok: false, error: 'Not enough Pocket space.' };
      }

      buyer.sunbeams -= total;
      seller.sunbeams += sellerNet;

      seller.pocket[sellerIdx].qty -= qty;
      if (seller.pocket[sellerIdx].qty <= 0) {
        seller.pocket.splice(sellerIdx, 1);
        if (seller.equippedItemId === itemId) {
          seller.equippedItemId = null;
        }
      }
      addPocketItem(buyer.pocket, itemId, qty);

      const buyerEconomy = this.saveEconomy(buyerUserId, buyer, now);
      const sellerEconomy = this.saveEconomy(sellerUserId, seller, now);
      return { ok: true, buyerEconomy, sellerEconomy, total, fee, sellerNet };
    });
  }

  executeP2PTrade(
    userAId: string,
    offerA: { items: PocketSlot[]; sunbeams: number },
    userBId: string,
    offerB: { items: PocketSlot[]; sunbeams: number },
    now: Date = new Date()
  ):
    | { ok: true; economyA: PlayerEconomyState; economyB: PlayerEconomyState }
    | { ok: false; error: string } {
    if (userAId === userBId) {
      return { ok: false, error: 'Cannot trade with yourself.' };
    }
    if (
      !Number.isInteger(offerA.sunbeams) ||
      offerA.sunbeams < 0 ||
      !Number.isInteger(offerB.sunbeams) ||
      offerB.sunbeams < 0
    ) {
      return { ok: false, error: 'Invalid Sunbeam offer.' };
    }

    const mergedA = mergeTradableOfferItems(offerA.items);
    if (!mergedA.ok) return mergedA;
    const mergedB = mergeTradableOfferItems(offerB.items);
    if (!mergedB.ok) return mergedB;

    return this.runImmediateTransaction(() => {
      const econA = this.getEconomy(userAId, now);
      const econB = this.getEconomy(userBId, now);

      if (econA.sunbeams < offerA.sunbeams || econB.sunbeams < offerB.sunbeams) {
        return { ok: false, error: 'Not enough Sunbeams for this trade.' };
      }

      const afterOutA = removePocketItems(econA.pocket, mergedA.merged);
      const afterOutB = removePocketItems(econB.pocket, mergedB.merged);
      if (!afterOutA || !afterOutB) {
        return { ok: false, error: 'Offered items are no longer available.' };
      }

      const finalPocketA = addPocketItemsChecked(afterOutA, mergedB.merged);
      const finalPocketB = addPocketItemsChecked(afterOutB, mergedA.merged);
      if (!finalPocketA || !finalPocketB) {
        return { ok: false, error: 'Not enough Pocket space.' };
      }

      econA.sunbeams = econA.sunbeams - offerA.sunbeams + offerB.sunbeams;
      econB.sunbeams = econB.sunbeams - offerB.sunbeams + offerA.sunbeams;
      econA.pocket = finalPocketA;
      econB.pocket = finalPocketB;

      if (
        econA.equippedItemId &&
        !econA.pocket.some((slot) => slot.itemId === econA.equippedItemId && slot.qty >= 1)
      ) {
        econA.equippedItemId = null;
      }
      if (
        econB.equippedItemId &&
        !econB.pocket.some((slot) => slot.itemId === econB.equippedItemId && slot.qty >= 1)
      ) {
        econB.equippedItemId = null;
      }

      const economyA = this.saveEconomy(userAId, econA, now);
      const economyB = this.saveEconomy(userBId, econB, now);
      return { ok: true, economyA, economyB };
    });
  }

  getCodexOverview(userId: string): CodexOverviewState {
    const codexRows = this.listUserCodexStmt.all(userId) as Array<{
      species_id: string;
      caught_count: number;
      first_caught_at: number;
      best_size_cm: number;
    }>;
    const discovered: UserCodexEntry[] = [];
    for (const row of codexRows) {
      if (!isValidSpeciesId(row.species_id)) continue;
      const bestSizeCm = Number(row.best_size_cm) || 0;
      discovered.push({
        speciesId: row.species_id,
        caughtCount: Number(row.caught_count),
        firstCaughtAt: Number(row.first_caught_at),
        ...(bestSizeCm > 0 ? { bestSizeCm } : {}),
      });
    }

    const museumRows = this.listMuseumDonationsStmt.all() as Array<{
      species_id: string;
      donor_user_id: string;
      donor_name: string;
      donated_at: number;
    }>;
    const museum: MuseumDonationEntry[] = [];
    for (const row of museumRows) {
      if (!isValidSpeciesId(row.species_id)) continue;
      museum.push({
        speciesId: row.species_id,
        donorName: row.donor_name,
        donatedAt: Number(row.donated_at),
      });
    }

    return { discovered, museum };
  }

  recordDiscovery(
    userId: string,
    speciesId: SpeciesId,
    baseSunbeams: number,
    now: Date = new Date(),
    sizeCm = 0
  ): {
    isNewDiscovery: boolean;
    isNewRecord: boolean;
    bestSizeCm: number;
    granted: number;
    economy: PlayerEconomyState;
    codex: CodexOverviewState;
  } {
    const cleanSizeCm = Number.isFinite(sizeCm) && sizeCm > 0 ? Math.round(sizeCm) : 0;
    return this.runImmediateTransaction(() => {
      const existing = this.getUserCodexEntryStmt.get(userId, speciesId) as
        | { species_id: string; best_size_cm: number }
        | undefined;
      const isNewDiscovery = !existing;
      const prevBest = existing ? Number(existing.best_size_cm) || 0 : 0;
      const isNewRecord = cleanSizeCm > 0 && (!existing || cleanSizeCm > prevBest);
      const bestSizeCm = Math.max(prevBest, cleanSizeCm);
      this.upsertUserCodexStmt.run(userId, speciesId, now.getTime(), cleanSizeCm);

      const current = this.getEconomy(userId, now);
      const { granted } = calculateSoftDailyReward(baseSunbeams, current.dailyEarned);
      current.sunbeams += granted;
      current.dailyEarned += granted;
      if (isValidPocketItemId(speciesId)) {
        addPocketItem(current.pocket, speciesId, 1);
      }
      const economy = this.saveEconomy(userId, current, now);
      const codex = this.getCodexOverview(userId);
      return { isNewDiscovery, isNewRecord, bestSizeCm, granted, economy, codex };
    });
  }

  donateToMuseum(
    userId: string,
    username: string,
    speciesId: SpeciesId,
    now: Date = new Date()
  ):
    | {
        ok: true;
        isFirstDonor: boolean;
        granted: number;
        unlockedCharm: boolean;
        economy: PlayerEconomyState;
        codex: CodexOverviewState;
      }
    | { ok: false; error: string } {
    if (!isValidSpeciesId(speciesId)) {
      return { ok: false, error: 'Unknown specimen.' };
    }

    return this.runImmediateTransaction(() => {
      const alreadyDonated = this.getMuseumDonationStmt.get(speciesId) as
        | { species_id: string }
        | undefined;
      if (alreadyDonated) {
        return { ok: false, error: 'Already on display in the Museum!' };
      }

      const economy = this.getEconomy(userId, now);
      const idx = economy.pocket.findIndex((slot) => slot.itemId === speciesId && slot.qty >= 1);
      if (idx === -1) {
        return { ok: false, error: 'Catch one first to donate.' };
      }

      economy.pocket[idx].qty -= 1;
      if (economy.pocket[idx].qty <= 0) {
        economy.pocket.splice(idx, 1);
        if (economy.equippedItemId === speciesId) {
          economy.equippedItemId = null;
        }
      }

      const ts = now.getTime();
      this.insertMuseumDonationStmt.run(speciesId, userId, username.slice(0, 24), ts);
      this.ensureUserCodexStmt.run(userId, speciesId, ts);

      const { granted } = calculateSoftDailyReward(MUSEUM_DONATION_REWARD, economy.dailyEarned);
      economy.sunbeams += granted;
      economy.dailyEarned += granted;

      let unlockedCharm = false;
      const countRow = this.countUserMuseumDonationsStmt.get(userId) as
        | { count: number }
        | undefined;
      if (
        Number(countRow?.count ?? 0) >= 3 &&
        !economy.pocket.some((slot) => slot.itemId === 'sunbeam-charm' && slot.qty >= 1) &&
        economy.pocket.length < MAX_POCKET_SLOTS
      ) {
        addPocketItem(economy.pocket, 'sunbeam-charm', 1);
        unlockedCharm = true;
      }

      const savedEconomy = this.saveEconomy(userId, economy, now);
      const codex = this.getCodexOverview(userId);
      return {
        ok: true,
        isFirstDonor: true,
        granted,
        unlockedCharm,
        economy: savedEconomy,
        codex,
      };
    });
  }

  saveFeedback(entry: {
    userId: string;
    username: string;
    roomId: string;
    category: 'bug' | 'idea' | 'other';
    message: string;
    viewport?: string;
    userAgent?: string;
  }): { id: string; createdAt: number } {
    const id = crypto.randomUUID();
    const createdAt = Date.now();
    this.insertFeedbackStmt.run(
      id,
      entry.userId.slice(0, 64),
      entry.username.slice(0, 24),
      entry.roomId.slice(0, 40),
      entry.category,
      entry.message.slice(0, 500),
      entry.viewport ? entry.viewport.slice(0, 32) : null,
      entry.userAgent ? entry.userAgent.slice(0, 200) : null,
      createdAt
    );
    return { id, createdAt };
  }

  /** Admin: mark a feedback row handled (or reopen it). False when the id is unknown. */
  setFeedbackResolved(id: string, resolved: boolean, now = Date.now()): boolean {
    const res = this.db
      .prepare('UPDATE beta_feedback SET resolved_at = ? WHERE id = ?')
      .run(resolved ? now : null, id);
    return Number(res.changes) > 0;
  }

  /** Arrow property so routers can pass it as a SessionVersionLookup. No profile reads as 0; banned reads as -1. */
  getSessionVersion = (userId: string): number => {
    const row = this.db
      .prepare('SELECT session_version, banned_at FROM user_profiles WHERE user_id = ?')
      .get(userId) as { session_version: number; banned_at: number | null } | undefined;
    if (row?.banned_at != null) return -1;
    return Number(row?.session_version) || 0;
  };

  getBannedAt(userId: string): number | null {
    const row = this.db.prepare('SELECT banned_at FROM user_profiles WHERE user_id = ?').get(userId) as
      | { banned_at: number | null }
      | undefined;
    return row?.banned_at ?? null;
  }

  /** Ban also bumps the session version, so an unban does not revive old cookies. False = no such profile. */
  setBanned(userId: string, banned: boolean, now = Date.now()): boolean {
    const res = this.db
      .prepare('UPDATE user_profiles SET banned_at = ?, session_version = session_version + ? WHERE user_id = ?')
      .run(banned ? now : null, banned ? 1 : 0, userId);
    return Number(res.changes) > 0;
  }

  /** Map editor role (#255): may open the map editor and publish maps, nothing else. */
  isMapEditor(userId: string): boolean {
    const row = this.db.prepare('SELECT map_editor_at FROM user_profiles WHERE user_id = ?').get(userId) as
      | { map_editor_at: number | null }
      | undefined;
    return row?.map_editor_at != null;
  }

  /** False = no such profile. */
  setMapEditor(userId: string, editor: boolean, now = Date.now()): boolean {
    const res = this.db.prepare('UPDATE user_profiles SET map_editor_at = ? WHERE user_id = ?').run(editor ? now : null, userId);
    return Number(res.changes) > 0;
  }

  /** Revokes every cookie signed before now (#84). */
  bumpSessionVersion(userId: string): void {
    this.db.prepare('UPDATE user_profiles SET session_version = session_version + 1 WHERE user_id = ?').run(userId);
  }

  listUserIds(): string[] {
    return (this.db.prepare('SELECT user_id FROM user_profiles').all() as Array<{ user_id: string }>).map((r) => r.user_id);
  }

  touchLastSeen(userId: string, now = Date.now()): void {
    this.db.prepare('UPDATE user_profiles SET last_seen_at = ? WHERE user_id = ?').run(now, userId);
  }

  /** Admin player lookup: exact id or username substring, most recently seen first. */
  searchProfiles(query: string, limit = 20): Array<{
    userId: string;
    username: string;
    provider: string;
    lastSeenAt: number | null;
  }> {
    const q = query.trim().slice(0, 64);
    if (!q) return [];
    const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    const rows = this.db
      .prepare(
        `SELECT user_id, username, provider, last_seen_at FROM user_profiles
         WHERE user_id = ? OR username LIKE ? ESCAPE '\\'
         ORDER BY COALESCE(last_seen_at, updated_at) DESC LIMIT ?`
      )
      .all(q, like, Math.max(1, Math.min(50, limit))) as Array<{
      user_id: string;
      username: string;
      provider: string;
      last_seen_at: number | null;
    }>;
    return rows.map((r) => ({
      userId: r.user_id,
      username: r.username,
      provider: r.provider,
      lastSeenAt: r.last_seen_at,
    }));
  }

  getLastSeen(userId: string): number | null {
    const row = this.db.prepare('SELECT last_seen_at FROM user_profiles WHERE user_id = ?').get(userId) as
      | { last_seen_at: number | null }
      | undefined;
    return row?.last_seen_at ?? null;
  }

  getFeedbackByUser(userId: string, limit = 20): Array<{
    id: string;
    category: string;
    message: string;
    createdAt: number;
    resolvedAt: number | null;
  }> {
    const rows = this.db
      .prepare(
        'SELECT id, category, message, created_at, resolved_at FROM beta_feedback WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
      )
      .all(userId, Math.max(1, Math.min(50, limit))) as Array<{
      id: string;
      category: string;
      message: string;
      created_at: number;
      resolved_at: number | null;
    }>;
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      message: r.message,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at,
    }));
  }

  getRecentFeedback(limit = 50): Array<{
    id: string;
    userId: string;
    username: string;
    roomId: string;
    category: string;
    message: string;
    viewport: string | null;
    createdAt: number;
    resolvedAt: number | null;
  }> {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.recentFeedbackStmt.all(safeLimit) as Array<{
      id: string;
      user_id: string;
      username: string;
      room_id: string;
      category: string;
      message: string;
      viewport: string | null;
      created_at: number;
      resolved_at: number | null;
    }>;
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      username: r.username,
      roomId: r.room_id,
      category: r.category,
      message: r.message,
      viewport: r.viewport ?? null,
      createdAt: Number(r.created_at),
      resolvedAt: r.resolved_at === null ? null : Number(r.resolved_at),
    }));
  }

  private saveCombatProgress(
    userId: string,
    state: CombatProgressionState,
    nowMs: number = Date.now()
  ): CombatProgressionState {
    const bopUnlocks = Array.from(
      new Set(state.unlockedGearIds.filter((id) => Boolean(getCombatGearDef(id)?.bindOnPickup)))
    );
    this.upsertCombatProgressStmt.run(
      userId,
      JSON.stringify(state.loadout),
      JSON.stringify(bopUnlocks),
      JSON.stringify(state.titles),
      state.activeTitle,
      JSON.stringify(state.masteryXp),
      JSON.stringify(state.clears),
      nowMs
    );
    return state;
  }

  /** Owned keyword ids in catalogue order; unknown ids are dropped. */
  listKeywords(userId: string): string[] {
    const owned = new Set((this.listUserKeywordsStmt.all(userId) as Array<{ keyword_id: string }>).map((r) => r.keyword_id));
    return KEYWORDS.filter((k) => owned.has(k.id)).map((k) => k.id);
  }

  /** True when the keyword is new to the player. Unknown ids are rejected (false). */
  grantKeyword(userId: string, keywordId: string, source: KeywordSource, now: Date = new Date()): boolean {
    if (!isValidKeywordId(keywordId)) return false;
    return Number(this.insertUserKeywordStmt.run(userId, keywordId, now.getTime(), source).changes) > 0;
  }

  /**
   * Deepways chest payout (#385), one transaction: Sunbeams through the soft daily cap, a bound item if the pocket
   * takes it (else `pocketFull`), and a keyword if it is new. Never recordDungeonClear.
   */
  payDeepwaysLoot(
    userId: string,
    roll: { sunbeams: number; itemId: string | null; keywordId: string | null },
    source: KeywordSource,
    now: Date = new Date()
  ): { economy: PlayerEconomyState; granted: number; itemId: PocketItemId | null; pocketFull: boolean; keywordId: string | null } {
    return this.runImmediateTransaction(() => {
      const economy = this.getEconomy(userId, now);
      const { granted } = calculateSoftDailyReward(roll.sunbeams, economy.dailyEarned);
      economy.sunbeams += granted;
      economy.dailyEarned += granted;
      let itemId: PocketItemId | null = null;
      let pocketFull = false;
      // Bound items only: a chest never mints tradable goods
      if (roll.itemId && isValidPocketItemId(roll.itemId) && !isItemTradable(roll.itemId)) {
        const next = addPocketItemsChecked(economy.pocket, [{ itemId: roll.itemId, qty: 1 }]);
        if (next) {
          economy.pocket = next;
          itemId = roll.itemId;
        } else pocketFull = true;
      }
      const keywordId = roll.keywordId && this.grantKeyword(userId, roll.keywordId, source, now) ? roll.keywordId : null;
      return { economy: this.saveEconomy(userId, economy, now), granted, itemId, pocketFull, keywordId };
    });
  }

  /** Grants the starter set; returns the ids that were new. Safe to call on every Deepways visit. */
  grantStarterKeywords(userId: string, now: Date = new Date()): string[] {
    return this.runImmediateTransaction(() =>
      STARTER_KEYWORD_IDS.filter((id) => this.grantKeyword(userId, id, 'starter', now))
    );
  }

  getCombatProgress(userId: string): CombatProgressionState {
    const row = this.getCombatProgressStmt.get(userId) as CombatProgressRow | undefined;
    const keywords = this.listKeywords(userId);
    if (!row) {
      return {
        loadout: { ...DEFAULT_COMBAT_LOADOUT, build: createDefaultCombatBuild() },
        unlockedGearIds: [...STARTER_COMBAT_GEAR_IDS],
        titles: [],
        activeTitle: null,
        masteryXp: createDefaultMasteryXp(),
        clears: {},
        keywords,
      };
    }

    const unlockedSet = new Set<string>(STARTER_COMBAT_GEAR_IDS);
    const rawUnlocked = parseJsonSafe(row.unlocked_gear_json);
    if (Array.isArray(rawUnlocked)) {
      for (const id of rawUnlocked) {
        if (typeof id === 'string' && getCombatGearDef(id)) {
          unlockedSet.add(id);
        }
      }
    }

    const rawTitles = parseJsonSafe(row.titles_json);
    const titles: string[] = [];
    if (Array.isArray(rawTitles)) {
      for (const t of rawTitles) {
        if (typeof t === 'string' && t.trim().length > 0 && !titles.includes(t)) {
          titles.push(t);
        }
      }
    }
    const activeTitle =
      row.active_title && titles.includes(row.active_title) ? row.active_title : null;

    const masteryXp = createDefaultMasteryXp();
    const rawMastery = parseJsonSafe(row.mastery_json);
    if (rawMastery && typeof rawMastery === 'object') {
      const candidate = rawMastery as Record<string, unknown>;
      for (const stance of STANCE_IDS) {
        const val = candidate[stance];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          masteryXp[stance] = Math.floor(val);
        }
      }
    }

    const loadout = sanitizeCombatLoadout(parseJsonSafe(row.loadout_json), unlockedSet, masteryXp);

    const clears: Record<string, number> = {};
    const rawClears = parseJsonSafe(row.clears_json);
    if (rawClears && typeof rawClears === 'object') {
      for (const [k, v] of Object.entries(rawClears as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          clears[k] = Math.floor(v);
        }
      }
    }

    return {
      loadout,
      unlockedGearIds: Array.from(unlockedSet),
      titles,
      activeTitle,
      masteryXp,
      clears,
      keywords,
    };
  }

  saveCombatLoadout(userId: string, loadout: CombatLoadout): CombatProgressionState {
    const current = this.getCombatProgress(userId);
    const unlockedSet = new Set(current.unlockedGearIds);
    const pick = (candidateId: string, slot: 'weapon' | 'charm' | 'cloak', prevId: string): string => {
      const def = getCombatGearDef(candidateId);
      if (!def || def.slot !== slot) return prevId;
      if (def.bindOnPickup && !unlockedSet.has(def.id)) return prevId;
      return def.id;
    };
    const build = validateCombatBuild(loadout.build, current.masteryXp)
      ? current.loadout.build
      : loadout.build;
    current.loadout = applyCombatBuild(
      {
        weaponId: pick(loadout.weaponId, 'weapon', current.loadout.weaponId),
        charmId: pick(loadout.charmId, 'charm', current.loadout.charmId),
        cloakId: pick(loadout.cloakId, 'cloak', current.loadout.cloakId),
      },
      build
    );
    return this.saveCombatProgress(userId, current);
  }

  setCombatActiveTitle(userId: string, title: string | null): CombatProgressionState {
    const current = this.getCombatProgress(userId);
    if (title !== null && !current.titles.includes(title)) {
      return current;
    }
    current.activeTitle = title;
    return this.saveCombatProgress(userId, current);
  }

  awardCombatMastery(userId: string, stance: StanceId, xp: number): CombatProgressionState {
    const current = this.getCombatProgress(userId);
    const delta = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
    if (delta <= 0) return current;
    current.masteryXp[stance] = (current.masteryXp[stance] ?? 0) + delta;
    return this.saveCombatProgress(userId, current);
  }

  recordDungeonClear(
    userId: string,
    dungeonId: DungeonId,
    difficulty: DifficultyId,
    clear: { rank: DungeonRunRank | null; stance: StanceId | null } = { rank: null, stance: null },
    now: Date = new Date()
  ): {
    progress: CombatProgressionState;
    newUnlocks: string[];
    newTitle: string | null;
    economy: PlayerEconomyState;
    granted: number;
  } {
    const def = DUNGEON_DEFS[dungeonId];
    const mod = DIFFICULTY_MODIFIERS[difficulty];
    return this.runImmediateTransaction(() => {
      const progress = this.getCombatProgress(userId);
      const economy = this.getEconomy(userId, now);

      const baseSunbeams = Math.round(def.clearSunbeams * mod.rewardSunbeamsMult * rankPayoutMult(clear.rank));
      const { granted } = calculateSoftDailyReward(baseSunbeams, economy.dailyEarned);
      if (clear.stance) {
        progress.masteryXp[clear.stance] =
          (progress.masteryXp[clear.stance] ?? 0) + Math.floor(COMBAT_TUNING.dungeonRun.scoring.clearMasteryXp);
      }
      economy.sunbeams += granted;
      economy.dailyEarned += granted;

      if (
        def.rewardItemId &&
        isValidPocketItemId(def.rewardItemId) &&
        !economy.pocket.some((slot) => slot.itemId === def.rewardItemId && slot.qty >= 1)
      ) {
        addPocketItem(economy.pocket, def.rewardItemId, 1);
      }

      const gearRewards = new Set<string>(def.rewardGearIds);
      if (difficulty === 'starlit-hard') {
        gearRewards.add('eclipse-cloak');
        gearRewards.add('starlit-blade');
      }

      const newUnlocks: string[] = [];
      for (const gearId of gearRewards) {
        if (getCombatGearDef(gearId) && !progress.unlockedGearIds.includes(gearId)) {
          progress.unlockedGearIds.push(gearId);
          newUnlocks.push(gearId);
        }
      }

      const targetTitle = difficulty === 'starlit-hard' ? 'Eclipse Victor' : def.rewardTitle;
      let newTitle: string | null = null;
      if (targetTitle && !progress.titles.includes(targetTitle)) {
        progress.titles.push(targetTitle);
        newTitle = targetTitle;
      }

      const clearKey = `${dungeonId}:${difficulty}`;
      progress.clears[clearKey] = (progress.clears[clearKey] ?? 0) + 1;

      const savedEconomy = this.saveEconomy(userId, economy, now);
      const savedProgress = this.saveCombatProgress(userId, progress, now.getTime());
      return {
        progress: savedProgress,
        newUnlocks,
        newTitle,
        economy: savedEconomy,
        granted,
      };
    });
  }

  private resolveClubVibe(row: ClubRow): { vibePoints: number; vibeWeekKey: string } {
    const currentWeekKey = getCurrentVibeWeekKey();
    if (row.vibe_week_key !== currentWeekKey) {
      this.updateClubVibeStmt.run(0, currentWeekKey, row.id);
      return { vibePoints: 0, vibeWeekKey: currentWeekKey };
    }
    return {
      vibePoints: Math.max(0, Number(row.vibe_points) || 0),
      vibeWeekKey: row.vibe_week_key,
    };
  }

  getClubBadge(userId: string): ClubBadge | null {
    const row = this.getClubBadgeStmt.get(userId) as
      | { club_id: string; tag: string; emblem_id: string }
      | undefined;
    if (!row) return null;
    return {
      clubId: row.club_id,
      tag: row.tag,
      emblemId: isValidClubEmblemId(row.emblem_id) ? row.emblem_id : 'sun',
    };
  }

  getClubById(clubId: string, onlineLookup?: ReadonlyMap<string, unknown>): ClubDetail | null {
    const row = this.getClubByIdStmt.get(clubId) as ClubRow | undefined;
    if (!row) return null;

    const { vibePoints, vibeWeekKey } = this.resolveClubVibe(row);
    const memberRows = this.listClubMembersStmt.all(clubId) as Array<{
      user_id: string;
      role: string;
      joined_at: number;
      username: string | null;
      avatar_id: string | null;
    }>;

    const members: ClubMemberEntry[] = memberRows.map((m) => ({
      userId: m.user_id,
      username: m.username || 'Player',
      avatarId: m.avatar_id && isValidAvatarId(m.avatar_id) ? m.avatar_id : 'sprout',
      role: m.role === 'host' ? 'host' : 'member',
      joinedAt: Number(m.joined_at),
      online: Boolean(onlineLookup?.has(m.user_id)),
    }));

    return {
      id: row.id,
      name: row.name,
      tag: row.tag,
      emblemId: isValidClubEmblemId(row.emblem_id) ? row.emblem_id : 'sun',
      hostUserId: row.host_user_id,
      isPublicRoom: Boolean(row.is_public_room),
      membersCanDecorate: Boolean(row.members_can_decorate),
      layout: parseClubLayout(row),
      vibePoints,
      vibeWeekKey,
      members,
      createdAt: Number(row.created_at),
    };
  }

  getClubForUser(userId: string, onlineLookup?: ReadonlyMap<string, unknown>): ClubDetail | null {
    const membership = this.getClubIdForUserStmt.get(userId) as
      | { club_id: string; role: string }
      | undefined;
    if (!membership) return null;
    return this.getClubById(membership.club_id, onlineLookup);
  }

  listPublicClubs(limit = 30, getOnlineInLounge?: (clubId: string) => number): ClubSummary[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const currentWeekKey = getCurrentVibeWeekKey();
    const rows = this.listPublicClubsStmt.all(safeLimit) as Array<{
      id: string;
      name: string;
      tag: string;
      emblem_id: string;
      is_public_room: number;
      members_can_decorate: number;
      vibe_points: number;
      vibe_week_key: string;
      created_at: number;
      member_count: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      tag: r.tag,
      emblemId: isValidClubEmblemId(r.emblem_id) ? r.emblem_id : 'sun',
      memberCount: Number(r.member_count) || 0,
      isPublicRoom: Boolean(r.is_public_room),
      membersCanDecorate: Boolean(r.members_can_decorate),
      onlineInLounge: getOnlineInLounge ? getOnlineInLounge(r.id) : 0,
      vibePoints:
        r.vibe_week_key === currentWeekKey ? Math.max(0, Number(r.vibe_points) || 0) : 0,
    }));
  }

  createClub(
    userId: string,
    input: {
      name: string;
      tag: string;
      emblemId: ClubEmblemId;
      isPublicRoom: boolean;
      membersCanDecorate: boolean;
    }
  ): { ok: true; club: ClubDetail } | { ok: false; error: string } {
    const name = sanitizeClubName(input.name);
    if (name.length < CLUB_NAME_MIN || name.length > CLUB_NAME_MAX) {
      return {
        ok: false,
        error: `Club name must be ${CLUB_NAME_MIN}–${CLUB_NAME_MAX} characters`,
      };
    }
    const tag = normalizeClubTag(input.tag);
    if (!CLUB_TAG_REGEX.test(tag)) {
      return { ok: false, error: 'Club tag must be 2–4 letters or numbers' };
    }
    if (hasBlockedTerm(tag)) return { ok: false, error: 'Not allowed' };
    if (!isValidClubEmblemId(input.emblemId)) {
      return { ok: false, error: 'Invalid club emblem' };
    }

    return this.runImmediateTransaction(() => {
      const existing = this.getClubIdForUserStmt.get(userId) as
        | { club_id: string; role: string }
        | undefined;
      if (existing) {
        return { ok: false, error: 'Leave your current club first' };
      }

      const clubId = `club-${crypto.randomUUID().slice(0, 10)}`;
      const now = Date.now();
      const weekKey = getCurrentVibeWeekKey();
      this.insertClubStmt.run(
        clubId,
        name,
        tag,
        input.emblemId,
        userId,
        input.isPublicRoom ? 1 : 0,
        input.membersCanDecorate ? 1 : 0,
        JSON.stringify(DEFAULT_CLUB_DECOR),
        JSON.stringify(convertSlotDecorToGrid(DEFAULT_CLUB_DECOR)),
        0,
        weekKey,
        now
      );
      this.insertClubMemberStmt.run(clubId, userId, 'host', now);

      const club = this.getClubById(clubId);
      if (!club) return { ok: false, error: 'Failed to create club' };
      return { ok: true, club };
    });
  }

  joinClub(
    userId: string,
    clubId: string,
    invited = false
  ): { ok: true; club: ClubDetail } | { ok: false; error: string } {
    return this.runImmediateTransaction(() => {
      const existing = this.getClubIdForUserStmt.get(userId) as
        | { club_id: string; role: string }
        | undefined;
      if (existing) {
        return { ok: false, error: 'Leave your current club first' };
      }

      const clubRow = this.getClubByIdStmt.get(clubId) as ClubRow | undefined;
      if (!clubRow) {
        return { ok: false, error: 'Club not found' };
      }
      // Private clubs need a live invite from the host (#104)
      if (!clubRow.is_public_room && !invited) {
        return { ok: false, error: 'Invite only' };
      }

      const countRow = this.countClubMembersStmt.get(clubId) as { count: number } | undefined;
      if ((Number(countRow?.count) || 0) >= CLUB_MAX_MEMBERS) {
        return { ok: false, error: 'Club is full' };
      }

      this.insertClubMemberStmt.run(clubId, userId, 'member', Date.now());
      const club = this.getClubById(clubId);
      if (!club) return { ok: false, error: 'Club not found' };
      return { ok: true, club };
    });
  }

  leaveClub(
    userId: string
  ):
    | { ok: true; formerClubId: string; deleted: boolean; newHostUserId?: string }
    | { ok: false; error: string } {
    return this.runImmediateTransaction(() => {
      const membership = this.getClubIdForUserStmt.get(userId) as
        | { club_id: string; role: string }
        | undefined;
      if (!membership) {
        return { ok: false, error: 'You are not in a club' };
      }

      const clubId = membership.club_id;
      this.deleteClubMemberStmt.run(clubId, userId);

      const earliest = this.getEarliestClubMemberStmt.get(clubId) as
        | { user_id: string }
        | undefined;
      if (!earliest) {
        this.deleteClubStmt.run(clubId);
        return { ok: true, formerClubId: clubId, deleted: true };
      }

      if (membership.role === 'host') {
        this.promoteClubMemberStmt.run(clubId, earliest.user_id);
        this.updateClubHostStmt.run(earliest.user_id, clubId);
        return {
          ok: true,
          formerClubId: clubId,
          deleted: false,
          newHostUserId: earliest.user_id,
        };
      }

      return { ok: true, formerClubId: clubId, deleted: false };
    });
  }

  kickClubMember(
    hostUserId: string,
    clubId: string,
    targetUserId: string
  ): { ok: true; club: ClubDetail } | { ok: false; error: string } {
    if (targetUserId === hostUserId) {
      return { ok: false, error: 'You cannot kick yourself' };
    }
    return this.runImmediateTransaction(() => {
      const caller = this.getClubIdForUserStmt.get(hostUserId) as
        | { club_id: string; role: string }
        | undefined;
      if (!caller || caller.club_id !== clubId || caller.role !== 'host') {
        return { ok: false, error: 'Only the club host can remove members' };
      }

      const target = this.getClubIdForUserStmt.get(targetUserId) as
        | { club_id: string; role: string }
        | undefined;
      if (!target || target.club_id !== clubId) {
        return { ok: false, error: 'Member not found in club' };
      }

      this.deleteClubMemberStmt.run(clubId, targetUserId);
      const club = this.getClubById(clubId);
      if (!club) return { ok: false, error: 'Club not found' };
      return { ok: true, club };
    });
  }

  updateClubSettings(
    hostUserId: string,
    clubId: string,
    patch: {
      name?: string;
      tag?: string;
      emblemId?: ClubEmblemId;
      isPublicRoom?: boolean;
      membersCanDecorate?: boolean;
    }
  ): { ok: true; club: ClubDetail; memberUserIds: string[] } | { ok: false; error: string } {
    return this.runImmediateTransaction(() => {
      const caller = this.getClubIdForUserStmt.get(hostUserId) as
        | { club_id: string; role: string }
        | undefined;
      if (!caller || caller.club_id !== clubId || caller.role !== 'host') {
        return { ok: false, error: 'Only the club host can edit settings' };
      }

      const row = this.getClubByIdStmt.get(clubId) as ClubRow | undefined;
      if (!row) {
        return { ok: false, error: 'Club not found' };
      }

      let nextName = row.name;
      if (patch.name !== undefined) {
        nextName = sanitizeClubName(patch.name);
        if (nextName.length < CLUB_NAME_MIN || nextName.length > CLUB_NAME_MAX) {
          return {
            ok: false,
            error: `Club name must be ${CLUB_NAME_MIN}–${CLUB_NAME_MAX} characters`,
          };
        }
      }

      let nextTag = row.tag;
      if (patch.tag !== undefined) {
        nextTag = normalizeClubTag(patch.tag);
        if (!CLUB_TAG_REGEX.test(nextTag)) {
          return { ok: false, error: 'Club tag must be 2–4 letters or numbers' };
        }
        if (hasBlockedTerm(nextTag)) return { ok: false, error: 'Not allowed' };
      }

      let nextEmblemId = row.emblem_id;
      if (patch.emblemId !== undefined) {
        if (!isValidClubEmblemId(patch.emblemId)) {
          return { ok: false, error: 'Invalid club emblem' };
        }
        nextEmblemId = patch.emblemId;
      }

      const nextIsPublic =
        patch.isPublicRoom !== undefined ? patch.isPublicRoom : Boolean(row.is_public_room);
      const nextCanDecorate =
        patch.membersCanDecorate !== undefined
          ? patch.membersCanDecorate
          : Boolean(row.members_can_decorate);

      this.updateClubSettingsStmt.run(
        nextName,
        nextTag,
        nextEmblemId,
        nextIsPublic ? 1 : 0,
        nextCanDecorate ? 1 : 0,
        clubId
      );

      const club = this.getClubById(clubId);
      if (!club) return { ok: false, error: 'Club not found' };
      return {
        ok: true,
        club,
        memberUserIds: club.members.map((m) => m.userId),
      };
    });
  }

  getClubLoungeSnapshot(
    clubId: string,
    viewerUserId: string
  ): { allowed: boolean; error?: string; lounge?: ClubLoungeState } {
    const club = this.getClubById(clubId);
    if (!club) {
      return { allowed: false, error: 'Club not found' };
    }

    const member = club.members.find((m) => m.userId === viewerUserId);
    const allowed = club.isPublicRoom || Boolean(member);
    if (!allowed) {
      return { allowed: false, error: 'This club lounge is members-only' };
    }

    const isHost = member?.role === 'host';
    const canDecorate = isHost || (Boolean(member) && club.membersCanDecorate);
    return {
      allowed: true,
      lounge: {
        clubId: club.id,
        name: club.name,
        tag: club.tag,
        emblemId: club.emblemId,
        isPublicRoom: club.isPublicRoom,
        membersCanDecorate: club.membersCanDecorate,
        canDecorate,
        isHost,
        layout: club.layout,
        vibePoints: club.vibePoints,
        vibeTier: getHearthVibeTier(club.vibePoints),
      },
    };
  }

  setClubLayout(
    userId: string,
    clubId: string,
    layout: ClubGridItem[]
): { ok: true; layout: ClubGridItem[]; vibePoints: number } | { ok: false; error: string } {
    const parsed = ClubGridLayoutSchema.safeParse(layout);
    if (!parsed.success) return { ok: false, error: 'Invalid layout' };

    return this.runImmediateTransaction(() => {
      const row = this.getClubByIdStmt.get(clubId) as ClubRow | undefined;
      if (!row) {
        return { ok: false, error: 'Club not found' };
      }

      const member = this.getClubIdForUserStmt.get(userId) as
        | { club_id: string; role: string }
        | undefined;
      if (!member || member.club_id !== clubId) {
        return { ok: false, error: 'Only club members can decorate' };
      }

      const canDecorate = member.role === 'host' || Boolean(row.members_can_decorate);
      if (!canDecorate) {
        return { ok: false, error: 'Only the host can decorate this lounge' };
      }

      const stored = parseClubLayout(row);
      const check = validateGridLayout(parsed.data, getClubGrid(), stored);
      if (!check.ok) return { ok: false, error: check.error };

      // Vibe only for adding an item; moves, rotations and removals pay nothing (#85)
      const vibeGain = parsed.data.length > stored.length ? COMBAT_TUNING.limits.clubDecorVibe : 0;

      const currentWeekKey = getCurrentVibeWeekKey();
      const baseVibe =
        row.vibe_week_key === currentWeekKey ? Math.max(0, Number(row.vibe_points) || 0) : 0;
      const nextVibe = baseVibe + vibeGain;

      this.updateClubDecorAndVibeStmt.run(JSON.stringify(parsed.data), nextVibe, currentWeekKey, clubId);
      return { ok: true, layout: parsed.data, vibePoints: nextVibe };
    });
  }

  /** One-time #191 conversion; decor_json stays as the untouched source */
  private migrateClubSlotDecorToGrid(): void {
    const rows = this.db
      .prepare('SELECT id, decor_json FROM clubs WHERE decor_grid_json IS NULL')
      .all() as Array<{ id: string; decor_json: string }>;
    if (rows.length === 0) return;
    const update = this.db.prepare('UPDATE clubs SET decor_grid_json = ? WHERE id = ? AND decor_grid_json IS NULL');
    for (const row of rows) {
      update.run(JSON.stringify(convertSlotDecorToGrid(parseClubDecor(row.decor_json))), row.id);
    }
  }

  addClubVibe(clubId: string, delta: number): { ok: boolean; vibePoints: number } {
    const cleanDelta = Number.isFinite(delta) ? Math.floor(delta) : 0;
    return this.runImmediateTransaction(() => {
      const row = this.getClubByIdStmt.get(clubId) as ClubRow | undefined;
      if (!row) {
        return { ok: false, vibePoints: 0 };
      }

      const currentWeekKey = getCurrentVibeWeekKey();
      const baseVibe =
        row.vibe_week_key === currentWeekKey ? Math.max(0, Number(row.vibe_points) || 0) : 0;
      const nextVibe = Math.max(0, baseVibe + cleanDelta);

      this.updateClubVibeStmt.run(nextVibe, currentWeekKey, clubId);
      return { ok: true, vibePoints: nextVibe };
    });
  }

  ping(): boolean {
    try {
      this.db.prepare('SELECT 1').get();
      return true;
    } catch {
      return false;
    }
  }

  getDatabaseSizeBytes(): number {
    if (this.dbPath === ':memory:') return 0;
    let total = 0;
    for (const filePath of [this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`]) {
      try {
        total += fs.statSync(filePath).size;
      } catch {
        // Optional WAL/SHM or not yet flushed
      }
    }
    return total;
  }

  close(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      // Ignore checkpoint errors when closing
    }
    this.db.close();
  }
}
