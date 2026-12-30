import { afterEach, describe, expect, it } from 'vitest';
import type { DeepwaysLootGain, DeepwaysLootRequest } from '../server/deepwaysLoot';
import { COMBAT_TUNING } from '../shared/combatTuning';
import { clearDungeonArena } from '../shared/world';
import { DW_KEY, findRoom, setupDeepway } from './deepwaysHarness';

// #386: the Lantern Idol room and the run-complete beat
afterEach(() => clearDungeonArena(DW_KEY));

function idolRun() {
  const calls: DeepwaysLootRequest[] = [];
  const onDeepwaysLoot = (r: DeepwaysLootRequest) => {
    calls.push(r);
    const gain = { economy: null as never, granted: r.source === 'idol' ? 27 : 0, itemId: null, pocketFull: false, keywordId: r.source === 'rank' ? 'tidal' : null } satisfies DeepwaysLootGain;
    return new Map(r.accountIds.map((id) => [id, gain]));
  };
  const { triple, room } = findRoom('idol');
  const h = setupDeepway(triple, 1, { onDeepwaysLoot });
  h.jump(room.id);
  return { ...h, calls };
}

describe('Lantern Idol (#386)', () => {
  it('the Idol chest stays shut until the room is clear', () => {
    const { state, standAt, step, calls } = idolRun();
    const chest = state().chests!.find((c) => c.kind === 'idol')!;
    expect(state().roomState).toBe('LOCKED_COMBAT');
    standAt(chest.x, chest.y);
    step();
    expect(state().chests![0]!.state).toBe('closed');
    expect(calls).toHaveLength(0);
  });

  it('opening the Idol chest plays the beat, then ends the run with VICTORY and records the loot', () => {
    const { state, standAt, step, clear, run, calls, results } = idolRun();
    clear();
    // The admin kill in clear() marks god mode, which pays nothing
    run.godModeUsed = false;
    expect(state().roomState).toBe('CLEARED');
    expect(run.lifecycle).toBe('ACTIVE');
    const chest = state().chests![0]!;
    standAt(chest.x, chest.y);
    step();
    expect(state().chests![0]).toMatchObject({ state: 'open', beatAt: expect.any(Number) });
    expect(calls.map((c) => c.source)).toEqual(['idol']);
    expect(run.lifecycle).toBe('ACTIVE');
    step(COMBAT_TUNING.deepways.idolBeatMs);
    expect(run.lifecycle).toBe('SUMMARY');
    expect(run.outcome).toBe('VICTORY');
    expect(results).toHaveLength(1);
    const loot = state().summary!.players[0]!.loot!;
    expect(loot.sunbeams).toBe(27);
    // Rank B or better adds the rank keyword grant
    const ranked = ['S', 'A', 'B'].includes(state().summary!.rank!);
    expect(calls.some((c) => c.source === 'rank')).toBe(ranked);
    expect(loot.keywords).toEqual(ranked ? ['tidal'] : []);
  });
});
