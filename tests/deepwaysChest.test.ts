import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProfileStore } from '../server/db';
import { DEEPWAYS_ELEMENT_ITEMS, payDeepwaysLoot, rollLoot, type DeepwaysLootGain, type DeepwaysLootRequest } from '../server/deepwaysLoot';
import { COMBAT_ABILITIES, minWindupMs } from '../shared/combat';
import { COMBAT_TUNING } from '../shared/combatTuning';
import { MAX_POCKET_SLOTS, POCKET_ITEMS, isItemTradable } from '../shared/economy';
import { resolveTraits, type KeywordTriple } from '../shared/keywords';
import { createStream } from '../shared/prng';
import { clearDungeonArena } from '../shared/world';
import { DW_KEY, findRoom, setupDeepway } from './deepwaysHarness';

// #385: Deepways chests and loot
const TRIPLE: KeywordTriple = ['ember', 'hollow', 'shallow'];
const traits = resolveTraits(TRIPLE)!;
const t = COMBAT_TUNING.deepways;
const saved = { ...t };

describe('Deepways loot payout (#385)', () => {
  let dir: string;
  let store: ProfileStore;
  const req = (over: Partial<DeepwaysLootRequest> = {}): DeepwaysLootRequest => ({ accountIds: ['u1'], source: 'chest', key: 'salt|0.1|0', triple: TRIPLE, traits, ...over });

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-dwloot-'));
    store = new ProfileStore(path.join(dir, 'loot.sqlite'));
  });
  afterEach(() => {
    Object.assign(t, saved);
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('rolls depend on the request key, not the keyword seed alone', () => {
    const a = Array.from({ length: 40 }, (_, i) => rollLoot(createStream(`a|${i}`, 'u1'), 'idol', traits, TRIPLE, []));
    const b = Array.from({ length: 40 }, (_, i) => rollLoot(createStream(`b|${i}`, 'u1'), 'idol', traits, TRIPLE, []));
    expect(a).not.toEqual(b);
  });

  it('pays Sunbeams through the daily cap', () => {
    while (store.getEconomy('u1').dailyEarned < COMBAT_TUNING.economy.dailyHardCap) store.awardSunbeams('u1', 100);
    const before = store.getEconomy('u1').sunbeams;
    const gain = payDeepwaysLoot(store, req({ source: 'idol' })).get('u1')!;
    expect(gain.granted).toBe(0);
    expect(store.getEconomy('u1').sunbeams).toBe(before);
  });

  it('gives bound items only, and keywords once', () => {
    Object.assign(t, { lootItemChance: 1, keywordChance: 1 });
    for (const id of Object.values(DEEPWAYS_ELEMENT_ITEMS)) expect(isItemTradable(id)).toBe(false);
    const gain = payDeepwaysLoot(store, req()).get('u1')!;
    expect(gain.itemId).toBe(DEEPWAYS_ELEMENT_ITEMS[traits.element]);
    expect(store.getEconomy('u1').pocket.some((s) => s.itemId === gain.itemId)).toBe(true);
    expect(gain.keywordId).not.toBeNull();
    expect(store.listKeywords('u1')).toContain(gain.keywordId);
    // A tradable item from a forged roll never lands
    const forged = store.payDeepwaysLoot('u1', { sunbeams: 0, itemId: POCKET_ITEMS.find((i) => i.tradable)!.id, keywordId: null }, 'chest');
    expect(forged.itemId).toBeNull();
  });

  it('reports a full pocket and still pays the rest', () => {
    Object.assign(t, { lootItemChance: 1 });
    for (const item of POCKET_ITEMS) if (store.getEconomy('u1').pocket.length < MAX_POCKET_SLOTS) store.awardSunbeams('u1', 0, { bonusItemId: item.id === DEEPWAYS_ELEMENT_ITEMS[traits.element] ? undefined : item.id });
    expect(store.getEconomy('u1').pocket.length).toBe(MAX_POCKET_SLOTS);
    const gain = payDeepwaysLoot(store, req()).get('u1')!;
    expect(gain.pocketFull).toBe(true);
    expect(gain.itemId).toBeNull();
    expect(gain.granted).toBeGreaterThan(0);
  });
});

describe('Deepways chests in a run (#385)', () => {
  afterEach(() => {
    Object.assign(t, saved);
    clearDungeonArena(DW_KEY);
  });

  const fakeLoot = () => {
    const calls: DeepwaysLootRequest[] = [];
    const onDeepwaysLoot = (r: DeepwaysLootRequest) => {
      calls.push(r);
      const gain = { economy: null as never, granted: 5, itemId: null, pocketFull: false, keywordId: null } satisfies DeepwaysLootGain;
      return new Map(r.accountIds.map((id) => [id, gain]));
    };
    return { calls, onDeepwaysLoot };
  };

  it('a treasure room chest opens when a player walks up; the party is paid once; the loot is recorded', () => {
    const { triple, room } = findRoom('treasure');
    const { calls, onDeepwaysLoot } = fakeLoot();
    const { jump, state, step, standAt, run } = setupDeepway(triple, 2, { onDeepwaysLoot });
    jump(room.id);
    const chest = state().chests![0]!;
    expect(chest.state).toBe('closed');
    standAt(chest.x, chest.y);
    step();
    expect(state().chests![0]!.state).toBe('open');
    step();
    expect(calls).toHaveLength(1);
    expect([...calls[0]!.accountIds].sort()).toEqual(['u1', 'u2']);
    expect(calls[0]!.key).not.toContain(run.generated.spec.seed);
    expect(run.players.get('u1')!.loot.sunbeams).toBe(5);
  });

  it('a trapped chest arms a burst, damages, then pays', () => {
    Object.assign(t, { circleMobsWeight: 0, circleChestWeight: 0, circleChestPerFloor: 0, circleTrappedWeight: 1, circleTrappedPerFloor: 0 });
    const { triple, room } = findRoom('combat');
    const { calls, onDeepwaysLoot } = fakeLoot();
    const { jump, state, step, standAt, clear, engine, run } = setupDeepway(triple, 1, { onDeepwaysLoot });
    jump(room.id);
    clear();
    // The admin kill in clear() marks god mode, which pays nothing
    run.godModeUsed = false;
    const c = state().circles![0]!;
    standAt(c.x, c.y);
    step();
    step(t.circleTelegraphMs);
    expect(state().chests![0]).toMatchObject({ x: c.x, y: c.y, state: 'closed' });
    // The opener steps off the circle, then walks back up to the chest
    standAt(600, 500);
    step();
    standAt(c.x, c.y);
    step();
    expect(state().chests![0]!.state).toBe('arming');
    const hp = engine.getSnapshot().players[0]!.hp;
    expect(calls).toHaveLength(0);
    const trap = COMBAT_ABILITIES['chest-trap']!;
    step(Math.max(minWindupMs(trap, COMBAT_TUNING.enemy.minTelegraphMs), trap.telegraphMs) + 33);
    expect(engine.getSnapshot().players[0]!.hp).toBeLessThan(hp);
    expect(calls).toHaveLength(0);
    step(t.chestTrapPayDelayMs);
    expect(state().chests![0]!.state).toBe('open');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.source).toBe('trapped');
  });
});
