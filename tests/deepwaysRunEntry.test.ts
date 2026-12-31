import { afterEach, describe, expect, it } from 'vitest';
import type { AuthUser } from '../server/auth.js';
import type { DeepwaysFlag } from '../server/config.js';
import { RoomManager } from '../server/room.js';
import { DEEPWAYS_ROLES, generateDeepway } from '../shared/deepwaysGenerator.js';
import { DEEPWAYS_TEMPLATE_MAPS, DEEPWAYS_TEMPLATES } from '../shared/deepwaysTemplates.js';
import { KEYWORDS } from '../shared/keywords.js';
import { lintMap } from '../shared/mapLint.js';
import type { PartyState, ServerMessage } from '../shared/protocol.js';
import { publicId } from '../server/publicIds.js';
import { getRoomDefinition } from '../shared/world.js';

// #382: DEEPWAYS flag, entry rules and the generic template pool
const USER: AuthUser = { id: 'discord-dw-1', username: 'Delve', provider: 'discord', discordAvatarUrl: null, avatarId: 'cosmo', avatarCustom: null, statusText: '', nameColor: 'amber' };
const TRIPLE = ['ember', 'hollow', 'shallow'];
const DEEPWAY_GATE = getRoomDefinition('lantern-grove').props.find((p) => p.kind === 'deepway_gate')!;

let manager: RoomManager;
afterEach(() => manager.stopAll());

function join(deepways: DeepwaysFlag | undefined, admin = false) {
  manager = new RoomManager({ enableNpcLoop: false, isProduction: false, deepways, isAdmin: () => admin });
  const inbox: ServerMessage[] = [];
  const id = manager.addPlayer(USER, (m) => inbox.push(m));
  manager.switchRoom(id, 'lantern-grove', DEEPWAY_GATE);
  // Direct calls: the message has a room-switch cooldown
  const enter = (keywords: unknown = TRIPLE, dev?: boolean) => {
    manager.enterDeepway(id, keywords, dev);
    return manager.getClientInfo(id)?.roomId ?? '';
  };
  const welcome = () => inbox.filter((m): m is Extract<ServerMessage, { type: 'welcome' }> => m.type === 'welcome').at(-1)!;
  return { id, inbox, enter, welcome };
}

describe('Deepways entry (#382)', () => {
  it('flag off refuses entry and says so in welcome', () => {
    const { enter, inbox, welcome } = join(undefined, true);
    expect(welcome().deepways).toBe(false);
    expect(enter()).toBe('lantern-grove');
    expect(inbox.some((m) => m.type === 'error' && m.message === 'Deepways closed')).toBe(true);
  });

  it('admin flag lets admins in only', () => {
    expect(join('admin', false).enter()).toBe('lantern-grove');
    manager.stopAll();
    const { enter, welcome } = join('admin', true);
    expect(welcome().deepways).toBe(true);
    expect(enter()).toMatch(/^dungeon:sunken-crypt:dw-/);
  });

  it('flag on: needs a valid triple and the gate, like dungeon_enter', () => {
    const { id, enter } = join('on');
    expect(enter(['hollow', 'ember', 'shallow'])).toBe('lantern-grove');
    expect(enter(['ember', 'hollow'])).toBe('lantern-grove');
    Object.assign(manager.getRoom('lantern-grove').getClient(id)!.player, { x: DEEPWAY_GATE.x - 700, y: 500 });
    expect(enter()).toBe('lantern-grove');
    // Dev entry (non-production) skips the gate
    const room = enter(TRIPLE, true);
    expect(room).toMatch(/^dungeon:sunken-crypt:dw-/);
    const run = manager.getRoom(room).combat!.dungeonRun!;
    expect(run.deepway?.triple).toEqual(TRIPLE);
  });

  it('dev entry is refused in production', () => {
    manager = new RoomManager({ enableNpcLoop: false, isProduction: true, deepways: 'on' });
    const id = manager.addPlayer(USER, () => {});
    manager.switchRoom(id, 'lantern-grove');
    expect(manager.enterDeepway(id, TRIPLE, true)).toBeNull();
  });

  it('the message enters; a joiner gets the run-time room in welcome', () => {
    const { id, welcome } = join('on');
    manager.handleClientRawMessage(id, JSON.stringify({ type: 'deepways_enter', keywords: TRIPLE }));
    const w = welcome();
    expect(w.dungeon?.arenaId).toMatch(/^dw-/);
    expect(w.mapOverrides?.some((m) => m.id === w.dungeon!.arenaId)).toBe(true);
  });
});

describe('Deepways template pool (#382)', () => {
  it('every template passes map lint and serves its role', () => {
    for (const map of DEEPWAYS_TEMPLATE_MAPS.values()) expect(lintMap(map).filter((i) => i.severity !== 'warning'), map.id).toEqual([]);
    for (const role of DEEPWAYS_ROLES) expect(DEEPWAYS_TEMPLATES.some((t) => t.roles.includes(role) && t.doors === 0b1111)).toBe(true);
  });

  it('every keyword triple builds from the pool', () => {
    const slot = (s: string) => KEYWORDS.filter((k) => k.slot === s).map((k) => k.id);
    for (const a of slot('A')) for (const b of slot('B')) for (const c of slot('C')) expect(generateDeepway([a, b, c], DEEPWAYS_TEMPLATES)).not.toBeNull();
  });
});

describe('Deepways flag holds for every party member', () => {
  it('admin flag: a non-admin member is neither pulled in at the gate nor let in later', () => {
    const MEMBER: AuthUser = { ...USER, id: 'discord-dw-2', username: 'Tag' };
    manager = new RoomManager({ enableNpcLoop: false, isProduction: false, deepways: 'admin', isAdmin: (id) => id === USER.id });
    const party = {
      id: 'p1',
      leaderId: publicId(USER.id),
      members: [USER, MEMBER].map((u) => ({ userId: u.id, online: true })),
      pendingInvites: [],
    } as unknown as PartyState;
    manager.attachPartyHandler({
      getPartyForUser: () => party,
      getPartyMemberIds: () => [USER.id, MEMBER.id],
      handleMessage: () => false,
      handlePlayerConnected: () => {},
      handlePlayerDisconnected: () => {},
      handlePlayerRoomChanged: () => {},
      stop: () => {},
    });
    const leader = manager.addPlayer(USER, () => {});
    const inbox: ServerMessage[] = [];
    const member = manager.addPlayer(MEMBER, (m) => inbox.push(m));
    manager.switchRoom(leader, 'lantern-grove', DEEPWAY_GATE);
    manager.switchRoom(member, 'lantern-grove', DEEPWAY_GATE);
    const instance = manager.enterDeepway(leader, TRIPLE);
    expect(instance).toMatch(/^dungeon:sunken-crypt:dw-/);
    expect(manager.getClientInfo(member)?.roomId).toBe('lantern-grove');
    expect(manager.joinPartyDungeon(member, instance!)).toBe(false);
    expect(inbox.some((m) => m.type === 'error' && m.message === 'Deepways closed')).toBe(true);
  });
});
