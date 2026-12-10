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
}

interface HttpMetricBucket {
  route: string;
  status: number;
  count: number;
  durationMsSum: number;
}

const LAG_SAMPLE_MS = 5_000;

const EXACT_API_ROUTES = new Set([
  '/api/health',
  '/api/feedback',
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
  eventLoopLagMs = 0;

  private httpRequests = new Map<string, HttpMetricBucket>();
  private activityCounts = new Map<ActivityMetricKind, number>();
  private lagTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickAt = performance.now();

  constructor() {
    this.lagTimer = setInterval(() => {
      const now = performance.now();
      const lag = Math.max(0, now - this.lastTickAt - LAG_SAMPLE_MS);
      this.eventLoopLagMs = Math.round(lag * 100) / 100;
      this.lastTickAt = now;
    }, LAG_SAMPLE_MS);
    this.lagTimer.unref();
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

    lines.push('# HELP pixelplaza_event_loop_lag_ms Sampled Node.js event loop lag in milliseconds.');
    lines.push('# TYPE pixelplaza_event_loop_lag_ms gauge');
    lines.push(`pixelplaza_event_loop_lag_ms ${this.eventLoopLagMs}`);

    return `${lines.join('\n')}\n`;
  }
}
