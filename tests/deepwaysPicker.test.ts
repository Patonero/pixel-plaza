import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuthUser } from '../server/auth.js';
import type { DeepwaysFlag } from '../server/config.js';
import { ProfileStore } from '../server/db.js';
import { RoomManager } from '../server/room.js';
import { STARTER_KEYWORD_IDS } from '../shared/keywords.js';
import type { ServerMessage } from '../shared/protocol.js';
import { getRoomDefinition } from '../shared/world.js';

// #389: keyword ownership at the Deepway Gate, starter grant on gate open
const USER: AuthUser = { id: 'discord-dw-pick', username: 'Picker', provider: 'discord', discordAvatarUrl: null, avatarId: 'cosmo', avatarCustom: null, statusText: '', nameColor: 'amber' };
const grove = getRoomDefinition('lantern-grove');
const DEEPWAY_GATE = grove.props.find((p) => p.kind === 'deepway_gate')!;
const DUNGEON_GATE = grove.props.find((p) => p.kind === 'dungeon_gate')!;
const STARTER = ['ember', 'hollow', 'shallow'];
const LOCKED = ['tidal', 'hollow', 'shallow'];

let manager: RoomManager;
let store: ProfileStore;
let dir = '';
function reset() {
  if (!dir) return;
  manager.stopAll();
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
afterEach(reset);

function join(flag: DeepwaysFlag, at: { x: number; y: number } = DEEPWAY_GATE) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-picker-'));
  store = new ProfileStore(path.join(dir, 'p.sqlite'));
  // Same wiring as server/app.ts
  manager = new RoomManager({
    enableNpcLoop: false,
    isProduction: false,
    deepways: flag,
    ownedKeywords: (userId) => (store.grantStarterKeywords(userId), store.listKeywords(userId)),
  });
  const inbox: ServerMessage[] = [];
  const id = manager.addPlayer(USER, (m) => inbox.push(m));
  manager.switchRoom(id, 'lantern-grove', at);
  const enter = (keywords: unknown, dev?: boolean) => (manager.enterDeepway(id, keywords, dev), manager.getClientInfo(id)?.roomId ?? '');
  const errors = () => inbox.flatMap((m) => (m.type === 'error' ? [m.message] : []));
  return { id, enter, errors };
}

describe('Deepway Gate (#389)', () => {
  it('Lantern Grove has one Deepway Gate', () => {
    expect(grove.props.filter((p) => p.kind === 'deepway_gate')).toHaveLength(1);
  });

  it('refuses an unowned word, enters with starter words', () => {
    const { enter, errors } = join('on');
    expect(enter(LOCKED)).toBe('lantern-grove');
    expect(errors()).toContain('Keyword locked');
    expect(enter(STARTER)).toMatch(/^dungeon:sunken-crypt:dw-/);
  });

  it('refuses invalid triples and flag-off players', () => {
    const { enter, errors } = join('on');
    expect(enter(['ember', 'hollow', 'nope'])).toBe('lantern-grove');
    expect(enter(['hollow', 'ember', 'shallow'])).toBe('lantern-grove');
    expect(errors().filter((e) => e === 'Unknown keywords')).toHaveLength(2);
    reset();
    const off = join('off');
    expect(off.enter(STARTER)).toBe('lantern-grove');
    expect(off.errors()).toContain('Deepways closed');
  });

  it('needs the Deepway Gate, not the dungeon gate', () => {
    const { enter } = join('on', DUNGEON_GATE);
    expect(enter(STARTER)).toBe('lantern-grove');
  });

  it('gate open grants the starter words once, only with the flag', () => {
    const { id } = join('on');
    manager.handleClientRawMessage(id, JSON.stringify({ type: 'deepways_open' }));
    expect([...store.listKeywords(USER.id)].sort()).toEqual([...STARTER_KEYWORD_IDS].sort());
    reset();
    const off = join('off');
    manager.handleClientRawMessage(off.id, JSON.stringify({ type: 'deepways_open' }));
    expect(store.listKeywords(USER.id)).toEqual([]);
  });
});
