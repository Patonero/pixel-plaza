import { describe, expect, it, vi, afterEach } from 'vitest';
import { RoomManager } from '../server/room.js';
import {
  ClientMessageSchema,
  type AuthUser,
  type ServerMessage,
  type WorldPing,
} from '../shared/protocol.js';
import { getRoomSize } from '../shared/world.js';

function setup() {
  const rm = new RoomManager({ enableNpcLoop: false, isProduction: false });
  const add = (id: string, username: string, roomId: 'sunbeam-plaza' | 'cozy-library' = 'sunbeam-plaza') => {
    const inbox: ServerMessage[] = [];
    const user: AuthUser = {
      id,
      username,
      provider: 'guest',
      avatarId: 'cosmo',
      avatarCustom: null,
      statusText: null,
      nameColor: 'default',
    };
    const connId = rm.addPlayer(user, (m) => inbox.push(m), roomId);
    inbox.length = 0;
    return { connId, inbox };
  };
  const send = (connId: string, msg: object) => rm.handleClientRawMessage(connId, JSON.stringify(msg));
  const pings = (inbox: ServerMessage[]): WorldPing[] =>
    inbox.flatMap((m) => (m.type === 'ping' ? [m.ping] : []));
  return { rm, add, send, pings };
}

describe('World & Enemy Pings (#318)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('validates ping client messages via ClientMessageSchema', () => {
    expect(ClientMessageSchema.safeParse({ type: 'ping', x: 120, y: 240 }).success).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: 'ping',
        x: 120,
        y: 240,
        kind: 'enemy',
        targetId: 'mob-1',
      }).success
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({ type: 'ping', x: Number.NaN, y: 240 }).success
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({ type: 'ping', x: 100, y: Number.POSITIVE_INFINITY }).success
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({ type: 'ping', x: 100, y: 200, kind: 'loot' }).success
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        type: 'ping',
        x: 100,
        y: 200,
        targetId: 'x'.repeat(65),
      }).success
    ).toBe(false);
  });

  it('broadcasts pings to all players in the same room and not other rooms', () => {
    const { rm, add, send, pings } = setup();
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');
    const other = add('guest-c', 'Carol', 'cozy-library');

    send(a.connId, { type: 'ping', x: 320, y: 410, kind: 'enemy', targetId: 'wisp-1' });

    const aPings = pings(a.inbox);
    const bPings = pings(b.inbox);
    expect(aPings).toHaveLength(1);
    expect(bPings).toHaveLength(1);
    expect(pings(other.inbox)).toHaveLength(0);

    const p = bPings[0]!;
    expect(p).toMatchObject({
      fromId: a.connId,
      fromName: 'Alice',
      x: 320,
      y: 410,
      kind: 'enemy',
      targetId: 'wisp-1',
    });
    expect(p.id).toBeTruthy();
    expect(p.expiresAt - p.createdAt).toBe(4000);
    rm.stopAll();
  });

  it('defaults kind to alert and clamps coordinates to room bounds', () => {
    const { rm, add, send, pings } = setup();
    const a = add('guest-a', 'Alice');
    const { width, height } = getRoomSize('sunbeam-plaza');

    send(a.connId, { type: 'ping', x: -500, y: 99999 });

    const got = pings(a.inbox);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({
      kind: 'alert',
      x: 0,
      y: height,
    });
    expect(got[0]?.targetId).toBeUndefined();

    // Advance past cooldown and test upper X / lower Y clamping
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 1000);
    send(a.connId, { type: 'ping', x: width + 250, y: -42 });

    const all = pings(a.inbox);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({
      x: width,
      y: 0,
    });
    rm.stopAll();
  });

  it('rate-limits pings per connection to >= 900ms cooldown', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const { rm, add, send, pings } = setup();
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');

    send(a.connId, { type: 'ping', x: 100, y: 100 });
    expect(pings(b.inbox)).toHaveLength(1);

    // 500ms later: blocked by 900ms cooldown
    vi.advanceTimersByTime(500);
    send(a.connId, { type: 'ping', x: 200, y: 200 });
    expect(pings(b.inbox)).toHaveLength(1);

    // 399ms later (899ms total): still blocked
    vi.advanceTimersByTime(399);
    send(a.connId, { type: 'ping', x: 250, y: 250 });
    expect(pings(b.inbox)).toHaveLength(1);

    // +1ms (900ms total): allowed
    vi.advanceTimersByTime(1);
    send(a.connId, { type: 'ping', x: 300, y: 300 });
    expect(pings(b.inbox)).toHaveLength(2);
    expect(pings(b.inbox)[1]).toMatchObject({ x: 300, y: 300 });

    rm.stopAll();
  });
});
