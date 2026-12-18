import type http from 'node:http';

function readHeader(
  headers: Headers | http.IncomingHttpHeaders,
  name: string
): string | undefined {
  if (typeof (headers as Headers).get === 'function') {
    const val = (headers as Headers).get(name);
    return val ?? undefined;
  }
  const raw = (headers as http.IncomingHttpHeaders)[name];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === 'string' ? raw : undefined;
}

export function getClientIp(
  headers: Headers | http.IncomingHttpHeaders,
  remoteAddress?: string,
  trustProxy = false
): string {
  if (trustProxy) {
    const flyIp = readHeader(headers, 'fly-client-ip')?.trim();
    if (flyIp) return flyIp;

    const xff = readHeader(headers, 'x-forwarded-for');
    if (xff) {
      const first = xff.split(',')[0]?.trim();
      if (first) return first;
    }
  }
  const cleanRemote = remoteAddress?.trim();
  return cleanRemote || 'local';
}

export interface SlidingWindowOptions {
  windowMs: number;
  max: number;
  maxKeys?: number;
}

export class SlidingWindowLimiter {
  private readonly windowMs: number;
  private readonly max: number;
  private readonly maxKeys: number;
  private readonly hits = new Map<string, number[]>();
  private lastPruneAt = 0;

  constructor(options: SlidingWindowOptions) {
    this.windowMs = Math.max(1, options.windowMs);
    this.max = Math.max(1, options.max);
    this.maxKeys = Math.max(64, options.maxKeys ?? 4096);
  }

  /** `max` overrides the constructor cap, for limits read from live tuning. */
  allow(key: string, now = Date.now(), max = this.max): { ok: boolean; retryAfterMs: number } {
    const cutoff = now - this.windowMs;
    if (now - this.lastPruneAt >= this.windowMs || this.hits.size > this.maxKeys) {
      this.prune(cutoff);
      this.lastPruneAt = now;
    }

    let timestamps = this.hits.get(key);
    if (timestamps) {
      let firstValid = 0;
      while (firstValid < timestamps.length && timestamps[firstValid] <= cutoff) {
        firstValid += 1;
      }
      if (firstValid > 0) {
        timestamps = timestamps.slice(firstValid);
      }
    } else {
      timestamps = [];
    }

    if (timestamps.length >= max) {
      this.hits.set(key, timestamps);
      const retryAfterMs = Math.max(1, timestamps[0] + this.windowMs - now);
      return { ok: false, retryAfterMs };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);
    return { ok: true, retryAfterMs: 0 };
  }

  private prune(cutoff: number): void {
    for (const [key, timestamps] of this.hits) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        this.hits.delete(key);
      }
    }
  }
}
