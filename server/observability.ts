import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { RoomSummary } from '../shared/protocol.js';

export type ActivityMetricKind =
  | 'chat'
  | 'trade'
  | 'stall_sale'
  | 'fish_catch'
  | 'forage'
  | 'brew'
  | 'minigame'
  | 'errand'
  | 'feedback';

export interface MetricsSnapshot {
  onlineTotal: number;
  rooms: readonly RoomSummary[];
  sqliteBytes: number;
  uptimeSec: number;
  rssBytes: number;
  version: string;
}

interface HttpMetricBucket {
  route: string;
  status: number;
  count: number;
  durationMsSum: number;
}

const LAG_PROBE_MS = 100;
const LAG_PROBES_PER_WINDOW = 50; // 5 s window

export type TickKind = 'social' | 'combat';
const TICK_BUCKETS_MS = [1, 2, 5, 10, 20, 33, 66, 100];
const TICK_KINDS: readonly TickKind[] = ['social', 'combat'];

interface TickHistogram {
  buckets: number[]; // cumulative-free counts per bucket, last = +Inf
  count: number;
  sumMs: number;
  overruns: number;
}

function newTickHistogram(): TickHistogram {
  return { buckets: new Array(TICK_BUCKETS_MS.length + 1).fill(0), count: 0, sumMs: 0, overruns: 0 };
}

// Process-wide: every room ticks into these. Rooms have no handle on the registry.
const tickHistograms: Record<TickKind, TickHistogram> = {
  social: newTickHistogram(),
  combat: newTickHistogram(),
};

/** Hot path: called once per room tick. Allocation-free. */
export function recordTick(kind: TickKind, durationMs: number, budgetMs: number): void {
  const h = tickHistograms[kind];
  let i = 0;
  while (i < TICK_BUCKETS_MS.length && durationMs > TICK_BUCKETS_MS[i]) i += 1;
  h.buckets[i] += 1;
  h.count += 1;
  h.sumMs += durationMs;
  if (durationMs > budgetMs) h.overruns += 1;
}

const CLOSE_CODE_LABELS: Record<number, string> = {
  1000: 'normal',
  1001: 'going_away',
  1005: 'no_status',
  1006: 'abnormal',
  1008: 'policy',
  1009: 'too_big',
  1011: 'server_error',
};

/** Per origin, so a flood of client reports cannot hide new server errors (#86). */
const MAX_ERROR_FINGERPRINTS = 250;

export interface ErrorFingerprintStats {
  fingerprint: string;
  origin: 'client' | 'server';
  message: string;
  count: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface TickSummary {
  kind: TickKind;
  count: number;
  meanMs: number;
  overruns: number;
}

/** Since-boot tick totals for the admin status view. */
export function getTickSummary(): TickSummary[] {
  return TICK_KINDS.map((kind) => {
    const h = tickHistograms[kind];
    return {
      kind,
      count: h.count,
      meanMs: h.count ? Math.round((h.sumMs / h.count) * 100) / 100 : 0,
      overruns: h.overruns,
    };
  });
}

/** Stable id for "the same bug": message + top stack frame, numbers masked. */
export function errorFingerprint(message: string, stack?: string): string {
  const topFrame =
    stack
      ?.split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('at ') || line.includes('@')) ?? '';
  const normalized = `${message.slice(0, 200)}|${topFrame}`.replace(/\d+/g, '#');
  return createHash('sha1').update(normalized).digest('hex').slice(0, 12);
}

/** Fire-and-forget Discord webhook post. */
export function postWebhook(url: string | undefined, content: string): Promise<void> {
  if (!url) return Promise.resolve();
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(5000),
  }).then(
    () => undefined,
    () => undefined
  );
}

const EXACT_API_ROUTES = new Set([
  '/api/health',
  '/api/feedback',
  '/api/client-error',
  '/api/auth/me',
  '/api/auth/guest',
  '/api/auth/logout',
  '/api/auth/avatar',
  '/api/auth/profile',
  '/api/auth/discord',
  '/api/auth/discord/callback',
  '/api/social/friends',
  '/api/economy',
  '/api/economy/pocket/use',
  '/api/economy/shop/buy',
  '/api/economy/errands/accept',
  '/api/economy/errands/abandon',
  '/api/economy/wish',
  '/api/economy/gift',
  '/api/codex',
  '/api/codex/fish/start',
  '/api/codex/fish/complete',
  '/api/codex/forage',
  '/api/codex/museum/donate',
]);

export function normalizeRouteGroup(pathname: string): string {
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (EXACT_API_ROUTES.has(clean)) return clean;
  if (clean.startsWith('/api/social/guestbook/')) return '/api/social/guestbook/:room';
  if (clean.startsWith('/api/social/friends/')) return '/api/social/friends/:id';
  if (clean.startsWith('/api/')) return '/api/other';
  if (clean === '/' || clean === '/index.html') return '/';
  if (clean.startsWith('/assets/')) return '/assets/*';
  return '/static';
}

export function logEvent(
  isProduction: boolean,
  level: 'info' | 'warn' | 'error',
  event: string,
  fields?: Record<string, unknown>
): void {
  if (level === 'info' && process.env.VITEST) return;
  const writer =
    level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  if (isProduction) {
    writer(JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields }));
    return;
  }
  if (fields && Object.keys(fields).length > 0) {
    writer(`[${level}] ${event}`, fields);
  } else {
    writer(`[${level}] ${event}`);
  }
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export class MetricsRegistry {
  wsConnectionsTotal = 0;
  wsDisconnectsTotal = 0;
  wsErrorsTotal = 0;
  wsRateLimitedTotal = 0;
  wsMessagesIn = 0;
  wsMessagesOut = 0;
  wsBytesIn = 0;
  wsBytesOut = 0;
  clientErrorsTotal = 0;
  serverErrorsTotal = 0;
  eventLoopLagMs = 0;

  private httpRequests = new Map<string, HttpMetricBucket>();
  private activityCounts = new Map<ActivityMetricKind, number>();
  private wsCloses = new Map<string, number>();
  private errorFingerprints = new Map<string, ErrorFingerprintStats>();
  private errorFingerprintCount = { client: 0, server: 0 };
  private lagTimer: ReturnType<typeof setInterval> | null = null;
  private lastProbeAt = performance.now();
  private lagWindowMaxMs = 0;
  private lagProbes = 0;

  constructor() {
    // Drift probe: a blocked loop delays the next probe. perf_hooks.monitorEventLoopDelay missed 200 ms blocks in testing.
    this.lagTimer = setInterval(() => {
      const now = performance.now();
      const lag = Math.max(0, now - this.lastProbeAt - LAG_PROBE_MS);
      this.lastProbeAt = now;
      if (lag > this.lagWindowMaxMs) this.lagWindowMaxMs = lag;
      this.lagProbes += 1;
      if (this.lagProbes >= LAG_PROBES_PER_WINDOW) {
        this.eventLoopLagMs = Math.round(this.lagWindowMaxMs * 100) / 100;
        this.lagWindowMaxMs = 0;
        this.lagProbes = 0;
      }
    }, LAG_PROBE_MS);
    this.lagTimer.unref();
  }

  recordWsClose(code: number): void {
    const label = CLOSE_CODE_LABELS[code] ?? 'other';
    this.wsCloses.set(label, (this.wsCloses.get(label) ?? 0) + 1);
  }

  /** Counts an error occurrence; true the first time this fingerprint is seen since boot. */
  noteErrorFingerprint(
    fingerprint: string,
    origin: 'client' | 'server' = 'server',
    message = '',
    now = Date.now()
  ): boolean {
    const seen = this.errorFingerprints.get(fingerprint);
    if (seen) {
      seen.count += 1;
      seen.lastSeenAt = now;
      return false;
    }
    // Cap memory; past the cap new fingerprints are not tracked or alerted.
    if (this.errorFingerprintCount[origin] >= MAX_ERROR_FINGERPRINTS) return false;
    this.errorFingerprintCount[origin] += 1;
    this.errorFingerprints.set(fingerprint, {
      fingerprint,
      origin,
      message: message.slice(0, 200),
      count: 1,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    return true;
  }

  /** Most recently seen error types first. */
  getRecentErrors(limit = 20): ErrorFingerprintStats[] {
    return [...this.errorFingerprints.values()]
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
      .slice(0, limit);
  }

  recordHttpRequest(pathname: string, status: number, durationMs: number): void {
    const route = normalizeRouteGroup(pathname);
    const key = `${route}|${status}`;
    const existing = this.httpRequests.get(key);
    const safeDuration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
    if (existing) {
      existing.count += 1;
      existing.durationMsSum += safeDuration;
    } else {
      this.httpRequests.set(key, {
        route,
        status,
        count: 1,
        durationMsSum: safeDuration,
      });
    }
  }

  recordActivity(kind: ActivityMetricKind, delta = 1): void {
    this.activityCounts.set(kind, (this.activityCounts.get(kind) ?? 0) + delta);
  }

  getActivityCount(kind: ActivityMetricKind): number {
    return this.activityCounts.get(kind) ?? 0;
  }

  stop(): void {
    if (this.lagTimer) {
      clearInterval(this.lagTimer);
      this.lagTimer = null;
    }
  }

  renderPrometheus(snapshot: MetricsSnapshot): string {
    const lines: string[] = [];

    lines.push('# HELP pixelplaza_online_humans Current number of connected human players.');
    lines.push('# TYPE pixelplaza_online_humans gauge');
    lines.push(`pixelplaza_online_humans ${snapshot.onlineTotal}`);

    lines.push('# HELP pixelplaza_room_online_humans Connected human players per room.');
    lines.push('# TYPE pixelplaza_room_online_humans gauge');
    for (const room of snapshot.rooms) {
      lines.push(
        `pixelplaza_room_online_humans{room_id="${escapeLabel(room.id)}"} ${room.onlineCount}`
      );
    }

    lines.push('# HELP pixelplaza_ws_connections_total Total WebSocket connections accepted.');
    lines.push('# TYPE pixelplaza_ws_connections_total counter');
    lines.push(`pixelplaza_ws_connections_total ${this.wsConnectionsTotal}`);

    lines.push('# HELP pixelplaza_ws_disconnects_total Total WebSocket disconnections.');
    lines.push('# TYPE pixelplaza_ws_disconnects_total counter');
    lines.push(`pixelplaza_ws_disconnects_total ${this.wsDisconnectsTotal}`);

    lines.push('# HELP pixelplaza_ws_errors_total Total WebSocket errors.');
    lines.push('# TYPE pixelplaza_ws_errors_total counter');
    lines.push(`pixelplaza_ws_errors_total ${this.wsErrorsTotal}`);

    lines.push(
      '# HELP pixelplaza_ws_rate_limited_total Total WebSocket upgrade attempts rejected by rate limits.'
    );
    lines.push('# TYPE pixelplaza_ws_rate_limited_total counter');
    lines.push(`pixelplaza_ws_rate_limited_total ${this.wsRateLimitedTotal}`);

    lines.push('# HELP pixelplaza_http_requests_total Total HTTP requests by normalized route and status.');
    lines.push('# TYPE pixelplaza_http_requests_total counter');
    const routeDurations = new Map<string, { sum: number; count: number }>();
    for (const bucket of this.httpRequests.values()) {
      lines.push(
        `pixelplaza_http_requests_total{route="${escapeLabel(bucket.route)}",status="${bucket.status}"} ${bucket.count}`
      );
      const agg = routeDurations.get(bucket.route);
      if (agg) {
        agg.sum += bucket.durationMsSum;
        agg.count += bucket.count;
      } else {
        routeDurations.set(bucket.route, {
          sum: bucket.durationMsSum,
          count: bucket.count,
        });
      }
    }

    lines.push(
      '# HELP pixelplaza_http_request_duration_ms_sum Total HTTP request duration in milliseconds by route.'
    );
    lines.push('# TYPE pixelplaza_http_request_duration_ms_sum counter');
    for (const [route, agg] of routeDurations) {
      lines.push(
        `pixelplaza_http_request_duration_ms_sum{route="${escapeLabel(route)}"} ${Number(agg.sum.toFixed(2))}`
      );
    }

    lines.push(
      '# HELP pixelplaza_http_request_duration_ms_count Total timed HTTP requests by route.'
    );
    lines.push('# TYPE pixelplaza_http_request_duration_ms_count counter');
    for (const [route, agg] of routeDurations) {
      lines.push(
        `pixelplaza_http_request_duration_ms_count{route="${escapeLabel(route)}"} ${agg.count}`
      );
    }

    lines.push('# HELP pixelplaza_activity_events_total Total in-world gameplay activity events.');
    lines.push('# TYPE pixelplaza_activity_events_total counter');
    for (const [activity, count] of this.activityCounts) {
      lines.push(`pixelplaza_activity_events_total{activity="${escapeLabel(activity)}"} ${count}`);
    }

    lines.push('# HELP pixelplaza_sqlite_size_bytes SQLite database total size on disk in bytes.');
    lines.push('# TYPE pixelplaza_sqlite_size_bytes gauge');
    lines.push(`pixelplaza_sqlite_size_bytes ${snapshot.sqliteBytes}`);

    lines.push('# HELP pixelplaza_process_resident_memory_bytes Process resident set size in bytes.');
    lines.push('# TYPE pixelplaza_process_resident_memory_bytes gauge');
    lines.push(`pixelplaza_process_resident_memory_bytes ${snapshot.rssBytes}`);

    lines.push('# HELP pixelplaza_uptime_seconds Server uptime in seconds.');
    lines.push('# TYPE pixelplaza_uptime_seconds gauge');
    lines.push(`pixelplaza_uptime_seconds ${snapshot.uptimeSec}`);

    lines.push('# HELP pixelplaza_event_loop_lag_ms Worst Node.js event loop delay in the last 5 s, in milliseconds.');
    lines.push('# TYPE pixelplaza_event_loop_lag_ms gauge');
    lines.push(`pixelplaza_event_loop_lag_ms ${this.eventLoopLagMs}`);

    lines.push('# HELP pixelplaza_build_info Running release.');
    lines.push('# TYPE pixelplaza_build_info gauge');
    lines.push(`pixelplaza_build_info{version="${escapeLabel(snapshot.version)}"} 1`);

    lines.push('# HELP pixelplaza_tick_duration_ms Room tick duration in milliseconds.');
    lines.push('# TYPE pixelplaza_tick_duration_ms histogram');
    for (const kind of TICK_KINDS) {
      const h = tickHistograms[kind];
      let cumulative = 0;
      for (let i = 0; i < TICK_BUCKETS_MS.length; i += 1) {
        cumulative += h.buckets[i];
        lines.push(`pixelplaza_tick_duration_ms_bucket{kind="${kind}",le="${TICK_BUCKETS_MS[i]}"} ${cumulative}`);
      }
      lines.push(`pixelplaza_tick_duration_ms_bucket{kind="${kind}",le="+Inf"} ${h.count}`);
      lines.push(`pixelplaza_tick_duration_ms_sum{kind="${kind}"} ${Math.round(h.sumMs * 1000) / 1000}`);
      lines.push(`pixelplaza_tick_duration_ms_count{kind="${kind}"} ${h.count}`);
    }

    lines.push('# HELP pixelplaza_tick_overruns_total Room ticks that took longer than the tick interval.');
    lines.push('# TYPE pixelplaza_tick_overruns_total counter');
    for (const kind of TICK_KINDS) {
      lines.push(`pixelplaza_tick_overruns_total{kind="${kind}"} ${tickHistograms[kind].overruns}`);
    }

    lines.push('# HELP pixelplaza_ws_messages_total WebSocket messages by direction.');
    lines.push('# TYPE pixelplaza_ws_messages_total counter');
    lines.push(`pixelplaza_ws_messages_total{direction="in"} ${this.wsMessagesIn}`);
    lines.push(`pixelplaza_ws_messages_total{direction="out"} ${this.wsMessagesOut}`);

    lines.push('# HELP pixelplaza_ws_bytes_total WebSocket payload size by direction (UTF-16 length, ~bytes for JSON).');
    lines.push('# TYPE pixelplaza_ws_bytes_total counter');
    lines.push(`pixelplaza_ws_bytes_total{direction="in"} ${this.wsBytesIn}`);
    lines.push(`pixelplaza_ws_bytes_total{direction="out"} ${this.wsBytesOut}`);

    lines.push('# HELP pixelplaza_ws_closes_total WebSocket closes by close code.');
    lines.push('# TYPE pixelplaza_ws_closes_total counter');
    for (const [code, count] of this.wsCloses) {
      lines.push(`pixelplaza_ws_closes_total{code="${code}"} ${count}`);
    }

    lines.push('# HELP pixelplaza_errors_total Reported errors by origin.');
    lines.push('# TYPE pixelplaza_errors_total counter');
    lines.push(`pixelplaza_errors_total{origin="client"} ${this.clientErrorsTotal}`);
    lines.push(`pixelplaza_errors_total{origin="server"} ${this.serverErrorsTotal}`);

    lines.push('# HELP pixelplaza_error_fingerprints Distinct error fingerprints seen since boot.');
    lines.push('# TYPE pixelplaza_error_fingerprints gauge');
    lines.push(`pixelplaza_error_fingerprints ${this.errorFingerprints.size}`);

    return `${lines.join('\n')}\n`;
  }
}
