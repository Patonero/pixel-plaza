import { describe, expect, it, vi } from 'vitest';
import { noteServerTime, serverNow } from '../client/serverClock';

describe('serverClock', () => {
  it('tracks the least-delayed server sample and drifts down slowly', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    // device clock 2s behind the server, samples arrive with 50ms then 10ms one-way delay
    noteServerTime(1_002_000 - 50);
    expect(serverNow()).toBe(1_001_950);
    noteServerTime(1_002_000 - 10);
    expect(serverNow()).toBe(1_001_990);
    // a lag spike barely moves the estimate
    noteServerTime(1_002_000 - 400);
    expect(serverNow()).toBeGreaterThan(1_001_985);
    vi.useRealTimers();
  });
});
