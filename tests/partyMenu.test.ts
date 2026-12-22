import { describe, expect, it } from 'vitest';
import { remoteMemberDisabledActions } from '../client/components/TargetFrame';

describe('party frame context menu for members outside your room (#264)', () => {
  it('disables room-scoped actions for an online member in another room', () => {
    const off = remoteMemberDisabledActions(true);
    for (const a of ['wave', 'gift', 'trade', 'follow'] as const) expect(off.has(a)).toBe(true);
    for (const a of ['whisper', 'clubInvite', 'mute', 'hide'] as const) expect(off.has(a)).toBe(false);
  });

  it('also disables connection-bound actions for an offline member', () => {
    const off = remoteMemberDisabledActions(false);
    for (const a of ['wave', 'gift', 'trade', 'follow', 'whisper', 'clubInvite', 'mute', 'hide'] as const) {
      expect(off.has(a)).toBe(true);
    }
  });
});
