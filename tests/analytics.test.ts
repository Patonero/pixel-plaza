import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { Analytics, EVENT_RETENTION_MS } from '../server/analytics.js';

const H = 3_600_000;
const DAY = 24 * H;
const D = Date.parse('2026-12-01T00:00:00Z');

function setup() {
  const db = new DatabaseSync(':memory:');
  let now = D;
  const analytics = new Analytics(db, () => now);
  const at = (ts: number, ...args: Parameters<Analytics['track']>) => {
    now = ts;
    analytics.track(...args);
  };
  return { db, analytics, at, setNow: (ts: number) => (now = ts) };
}

describe('gameplay analytics (#65)', () => {
  it('batches writes until flush', () => {
    const { db, analytics, at } = setup();
    at(D, 'u1', 'session_start');
    const rows = () => Number((db.prepare('SELECT COUNT(*) AS n FROM events').get() as { n: number }).n);
    expect(rows()).toBe(0);
    analytics.flush();
    expect(rows()).toBe(1);
  });

  it('rolls up a fixture day: DAU/WAU, sessions, funnel, retention, dungeons, weapons, activity', () => {
    const { analytics, at } = setup();
    // u1: new on D, full funnel step set except quest, back on D+1 and D+7
    at(D + 10 * H, 'u1', 'account_created', { provider: 'guest' });
    at(D + 10 * H, 'u1', 'session_start');
    at(D + 10 * H + 1000, 'u1', 'move');
    at(D + 10 * H + 2000, 'u1', 'npc_talk');
    at(D + 11 * H, 'u1', 'dungeon_enter', { dungeonId: 'crypt', difficulty: 'normal' });
    at(D + 11 * H, 'u1', 'dungeon_wipe', { dungeonId: 'crypt', difficulty: 'normal' });
    at(D + 12 * H, 'u1', 'dungeon_enter', { dungeonId: 'crypt', difficulty: 'normal' });
    at(D + 12 * H, 'u1', 'dungeon_clear', { dungeonId: 'crypt', difficulty: 'normal' });
    at(D + 13 * H, 'u1', 'build_change', { weapons: ['lantern-blade', 'cindermaw'] });
    at(D + 13 * H, 'u1', 'build_change', { weapons: ['lantern-blade', 'cindermaw'] });
    at(D + 14 * H, 'u1', 'session_end', { durationMs: 600_000 });
    at(D + DAY + H, 'u1', 'session_start');
    at(D + 7 * DAY + H, 'u1', 'session_start');
    // u2: new late on D; moves after midnight (inside 24 h), never returns
    at(D + 23 * H, 'u2', 'account_created', { provider: 'guest' });
    at(D + DAY + 10 * 60_000, 'u2', 'move');
    // u3: existing player, active on D and 3 days before
    at(D - 3 * DAY, 'u3', 'session_start');
    at(D + 12 * H, 'u3', 'session_start');
    at(D + 12 * H, 'u3', 'build_change', { weapons: ['cindermaw', 'blaster'] });
    at(D + 13 * H, 'u3', 'session_end', { durationMs: 120_000 });
    for (let i = 0; i < 3; i++) at(D + 15 * H, null, 'activity', { kind: 'chat' });

    const s = analytics.computeDay('2026-12-01');
    expect(s).toMatchObject({
      day: '2026-12-01',
      dau: 2,
      wau: 2,
      newPlayers: 2,
      sessions: 2,
      medianSessionSec: 360,
      funnel: { created: 2, moved: 2, npcTalk: 1, questDone: 0, dungeonEnter: 1 },
      d1: { size: 2, retained: 1 },
      d7: { size: 2, retained: 1 },
      dungeons: { crypt: { enter: 2, clear: 1, wipe: 1 } },
      weapons: { 'lantern-blade': 1, cindermaw: 2, blaster: 1 },
      activity: { chat: 3 },
    });
    // u2 has no session that day: not in DAU. WAU window holds u3's D-3 session.
    expect(analytics.computeDay('2026-11-28').dau).toBe(1);
  });

  it('maintain stores finished days, keeps recent days open, and prunes after 13 months', () => {
    const { db, analytics, at, setNow } = setup();
    at(D - EVENT_RETENTION_MS - DAY, 'old', 'session_start');
    at(D + H, 'u1', 'account_created');
    at(D + H, 'u1', 'session_start');
    setNow(D + DAY + H);
    analytics.maintain();
    const first = analytics.listDays(1)[0];
    expect(first?.day).toBe('2026-12-01');
    expect(first?.d1).toEqual({ size: 1, retained: 0 });

    // D1 return arrives later; the open window recomputes the cohort row.
    at(D + DAY + 2 * H, 'u1', 'session_start');
    setNow(D + 3 * DAY);
    analytics.maintain();
    const row = analytics.listDays(30).find((d) => d.day === '2026-12-01');
    expect(row?.d1).toEqual({ size: 1, retained: 1 });

    const oldRows = Number(
      (db.prepare("SELECT COUNT(*) AS n FROM events WHERE user_id = 'old'").get() as { n: number }).n
    );
    expect(oldRows).toBe(0);
  });
});
