/** Daily gameplay rollup row (#65), shared by the server and the admin Stats tab. */
export interface RetentionCell {
  size: number;
  retained: number;
}

export interface DailyStats {
  day: string;
  dau: number;
  wau: number;
  newPlayers: number;
  sessions: number;
  medianSessionSec: number | null;
  /** Of the players created this day: how many did each step within 24 h of creation. */
  funnel: { created: number; moved: number; npcTalk: number; questDone: number; dungeonEnter: number };
  /** Cohort = players created this day. D1 = back on the next day, D7 = back 7 days later. */
  d1: RetentionCell;
  d7: RetentionCell;
  dungeons: Record<string, { enter: number; clear: number; wipe: number }>;
  /** Distinct players per weapon in their saved builds this day. */
  weapons: Record<string, number>;
  activity: Record<string, number>;
}

/** Mode comparison (#391): one dungeon mode over a window, from `run_end` events. */
export interface ModeStats {
  runs: number;
  medianSec: number | null;
  clears: number;
  quits: number;
  players: number;
  /** Players with 2+ runs in the window */
  repeatPlayers: number;
}

export type RunMode = 'route' | 'deepways';
