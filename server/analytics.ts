import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { DailyStats, ModeStats, RunMode } from '../shared/analytics.js';

export type { DailyStats, ModeStats, RunMode };

/**
 * First-party gameplay analytics (#65). Server-side only: no browser id, no consent banner.
 * Rows hold the internal user id, an event type and small props. Never chat text, names or IPs.
 */
export type AnalyticsEventType =
  | 'account_created'
  | 'session_start'
  | 'session_end'
  | 'move'
  | 'npc_talk'
  | 'quest_done'
  | 'dungeon_enter'
  | 'dungeon_clear'
  | 'dungeon_wipe'
  | 'dungeon_abandon'
  /** Mode comparison (#391): Deepways entry; route entries stay `dungeon_enter` */
  | 'run_start'
  | 'run_floor'
  /** Every run end, both modes: one row per player, `runId` groups them */
  | 'run_end'
  | 'build_change'
  | 'activity';

const DAY_MS = 86_400_000;
export const EVENT_RETENTION_MS = 395 * DAY_MS; // ~13 months
const FLUSH_MS = 5_000;
const MAINTAIN_MS = 60 * 60_000;
const MAX_BUFFER = 500;
/** Days still recomputed each run: D7 of a cohort lands 8 days after its start. */
const OPEN_DAYS = 9;

export function utcDay(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** Median of an ascending list; null when empty */
function median(sorted: number[]): number | null {
  const mid = sorted.length >> 1;
  if (sorted.length === 0) return null;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export class Analytics {
  private buffer: Array<[number, string | null, string, string | null]> = [];
  private insertStmt: StatementSync;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private maintainTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly db: DatabaseSync,
    private readonly clock: () => number = Date.now
  ) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY,
        ts INTEGER NOT NULL,
        user_id TEXT,
        type TEXT NOT NULL,
        props TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_events_type_ts ON events(type, ts);
      CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
      CREATE TABLE IF NOT EXISTS daily_stats (
        day TEXT PRIMARY KEY,
        stats_json TEXT NOT NULL,
        computed_at INTEGER NOT NULL
      );
    `);
    this.insertStmt = db.prepare('INSERT INTO events (ts, user_id, type, props) VALUES (?, ?, ?, ?)');
  }

  track(userId: string | null, type: AnalyticsEventType, props?: Record<string, unknown>): void {
    this.buffer.push([this.clock(), userId, type, props ? JSON.stringify(props) : null]);
    if (this.buffer.length >= MAX_BUFFER) this.flush();
  }

  /** One transaction per batch, so gameplay never waits on a write per event. */
  flush(): void {
    if (this.buffer.length === 0) return;
    const rows = this.buffer;
    this.buffer = [];
    this.db.exec('BEGIN');
    try {
      for (const row of rows) this.insertStmt.run(...row);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  start(): void {
    // Analytics must never take the game down: log and carry on.
    const safe = (fn: () => void) => () => {
      try {
        fn();
      } catch (error) {
        console.error('[analytics]', error);
      }
    };
    this.flushTimer = setInterval(safe(() => this.flush()), FLUSH_MS);
    this.maintainTimer = setInterval(safe(() => this.maintain()), MAINTAIN_MS);
    this.flushTimer.unref?.();
    this.maintainTimer.unref?.();
    safe(() => this.maintain())();
  }

  close(): void {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.maintainTimer) clearInterval(this.maintainTimer);
    this.flushTimer = null;
    this.maintainTimer = null;
    this.flush();
  }

  /** Roll up finished days and prune old events. Runs hourly; cheap when there is nothing new. */
  maintain(): void {
    this.flush();
    const now = this.clock();
    const today = dayStart(utcDay(now));
    const first = this.db.prepare('SELECT MIN(ts) AS ts FROM events').get() as { ts: number | null };
    if (first.ts !== null) {
      const latest = this.db.prepare('SELECT MAX(day) AS day FROM daily_stats').get() as {
        day: string | null;
      };
      let from = dayStart(utcDay(first.ts));
      if (latest.day) from = Math.max(from, Math.min(dayStart(latest.day) + DAY_MS, today - OPEN_DAYS * DAY_MS));
      const upsert = this.db.prepare(
        'INSERT INTO daily_stats (day, stats_json, computed_at) VALUES (?, ?, ?) ON CONFLICT(day) DO UPDATE SET stats_json = excluded.stats_json, computed_at = excluded.computed_at'
      );
      for (let t = from; t < today; t += DAY_MS) {
        const day = utcDay(t);
        upsert.run(day, JSON.stringify(this.computeDay(day)), now);
      }
    }
    this.db.prepare('DELETE FROM events WHERE ts < ?').run(now - EVENT_RETENTION_MS);
  }

  listDays(limit = 30): DailyStats[] {
    const rows = this.db
      .prepare('SELECT stats_json FROM daily_stats ORDER BY day DESC LIMIT ?')
      .all(limit) as Array<{ stats_json: string }>;
    return rows.map((r) => JSON.parse(r.stats_json) as DailyStats);
  }

  /** Mode comparison (#391): runs since `since`, per mode, from `run_end` rows */
  modeStats(since: number): Record<RunMode, ModeStats> {
    this.flush();
    const rows = this.db
      .prepare(
        `SELECT user_id, json_extract(props, '$.mode') AS mode, json_extract(props, '$.runId') AS run,
           json_extract(props, '$.outcome') AS outcome, json_extract(props, '$.durationMs') AS ms
         FROM events WHERE type = 'run_end' AND ts >= ?`
      )
      .all(since) as Array<{ user_id: string | null; mode: string; run: string; outcome: string; ms: number }>;
    const acc = {
      route: { runs: new Map<string, { outcome: string; ms: number }>(), players: new Map<string, number>() },
      deepways: { runs: new Map<string, { outcome: string; ms: number }>(), players: new Map<string, number>() },
    };
    for (const r of rows) {
      const m = acc[r.mode as RunMode];
      if (!m) continue;
      m.runs.set(r.run, { outcome: r.outcome, ms: Number(r.ms) });
      if (r.user_id) m.players.set(r.user_id, (m.players.get(r.user_id) ?? 0) + 1);
    }
    const stats = ({ runs, players }: (typeof acc)['route']): ModeStats => {
      const list = [...runs.values()];
      const ms = median(list.map((r) => r.ms).filter(Number.isFinite).sort((a, b) => a - b));
      return {
        runs: list.length,
        medianSec: ms === null ? null : Math.round(ms / 1000),
        clears: list.filter((r) => r.outcome === 'VICTORY').length,
        quits: list.filter((r) => r.outcome === 'ABANDONED').length,
        players: players.size,
        repeatPlayers: [...players.values()].filter((n) => n >= 2).length,
      };
    };
    return { route: stats(acc.route), deepways: stats(acc.deepways) };
  }

  computeDay(day: string): DailyStats {
    this.flush();
    const start = dayStart(day);
    const end = start + DAY_MS;
    const db = this.db;
    const count = (sql: string, ...args: Array<string | number>) =>
      Number((db.prepare(sql).get(...args) as { n: number }).n);

    const activeUsers = (from: number, to: number) =>
      count(
        "SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE type = 'session_start' AND ts >= ? AND ts < ?",
        from,
        to
      );

    const durations = (
      db
        .prepare(
          "SELECT json_extract(props, '$.durationMs') AS ms FROM events WHERE type = 'session_end' AND ts >= ? AND ts < ? ORDER BY ms"
        )
        .all(start, end) as Array<{ ms: number | null }>
    )
      .map((r) => Number(r.ms))
      .filter((ms) => Number.isFinite(ms));
    const medianMs = median(durations);

    const cohortStep = (type: AnalyticsEventType) =>
      count(
        `SELECT COUNT(DISTINCT c.user_id) AS n FROM events c JOIN events e
           ON e.user_id = c.user_id AND e.type = ? AND e.ts >= c.ts AND e.ts < c.ts + ${DAY_MS}
         WHERE c.type = 'account_created' AND c.ts >= ? AND c.ts < ?`,
        type,
        start,
        end
      );
    const cohortBack = (offsetDays: number) =>
      count(
        `SELECT COUNT(DISTINCT c.user_id) AS n FROM events c JOIN events e
           ON e.user_id = c.user_id AND e.type = 'session_start' AND e.ts >= ? AND e.ts < ?
         WHERE c.type = 'account_created' AND c.ts >= ? AND c.ts < ?`,
        start + offsetDays * DAY_MS,
        end + offsetDays * DAY_MS,
        start,
        end
      );
    const created = count(
      "SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE type = 'account_created' AND ts >= ? AND ts < ?",
      start,
      end
    );

    const dungeons: DailyStats['dungeons'] = {};
    for (const r of db
      .prepare(
        `SELECT type, json_extract(props, '$.dungeonId') AS dungeon, COUNT(*) AS n FROM events
         WHERE type IN ('dungeon_enter', 'dungeon_clear', 'dungeon_wipe') AND ts >= ? AND ts < ?
         GROUP BY type, dungeon`
      )
      .all(start, end) as Array<{ type: string; dungeon: string | null; n: number }>) {
      const entry = (dungeons[r.dungeon ?? 'unknown'] ??= { enter: 0, clear: 0, wipe: 0 });
      entry[r.type.slice('dungeon_'.length) as 'enter' | 'clear' | 'wipe'] = Number(r.n);
    }

    const weapons: Record<string, number> = {};
    for (const r of db
      .prepare(
        `SELECT w.value AS weapon, COUNT(DISTINCT e.user_id) AS n
         FROM events e, json_each(json_extract(e.props, '$.weapons')) w
         WHERE e.type = 'build_change' AND e.ts >= ? AND e.ts < ? AND w.value IS NOT NULL
         GROUP BY w.value`
      )
      .all(start, end) as Array<{ weapon: string; n: number }>) {
      weapons[r.weapon] = Number(r.n);
    }

    const activity: Record<string, number> = {};
    for (const r of db
      .prepare(
        `SELECT json_extract(props, '$.kind') AS kind, COUNT(*) AS n FROM events
         WHERE type = 'activity' AND ts >= ? AND ts < ? GROUP BY kind`
      )
      .all(start, end) as Array<{ kind: string | null; n: number }>) {
      if (r.kind) activity[r.kind] = Number(r.n);
    }

    return {
      day,
      dau: activeUsers(start, end),
      wau: activeUsers(start - 6 * DAY_MS, end),
      newPlayers: created,
      sessions: count(
        "SELECT COUNT(*) AS n FROM events WHERE type = 'session_start' AND ts >= ? AND ts < ?",
        start,
        end
      ),
      medianSessionSec: medianMs === null ? null : Math.round(medianMs / 1000),
      funnel: {
        created,
        moved: cohortStep('move'),
        npcTalk: cohortStep('npc_talk'),
        questDone: cohortStep('quest_done'),
        dungeonEnter: cohortStep('dungeon_enter'),
      },
      d1: { size: created, retained: cohortBack(1) },
      d7: { size: created, retained: cohortBack(7) },
      dungeons,
      weapons,
      activity,
    };
  }
}
