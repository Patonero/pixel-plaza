import { describe, expect, it } from 'vitest';
import { sanitizeChatMessage, sanitizeChatText } from '../server/moderation.js';
import { BLOCKED_TERMS, MILD_TERMS, SEVERE_TERMS, maskMildProfanity } from '../shared/names.js';
import { hiddenEntries } from '../client/socialSettings.js';

describe('language filter split (#194)', () => {
  it('keeps every term blocked for names and profile text', () => {
    expect([...BLOCKED_TERMS].sort()).toEqual([...SEVERE_TERMS, ...MILD_TERMS].sort());
    expect(sanitizeChatText('oh shit you bitch')).toBe('oh **** you *****');
  });

  it('server chat masks severe terms with all evasion tricks, delivers mild ones', () => {
    expect(sanitizeChatMessage('oh shit that was wild')).toBe('oh shit that was wild');
    expect(sanitizeChatMessage('you bitch')).toBe('you *****');
    expect(sanitizeChatMessage('b i t c h')).toBe('*********');
    expect(sanitizeChatMessage('w.h.o.r.e')).toBe('*********');
    expect(sanitizeChatMessage('sl\u200But')).toBe('****');
    expect(sanitizeChatMessage('\uFF43\uFF55\uFF4E\uFF54s')).toBe('*****');
    // Zero-width tricks are still stripped from mild terms, so the client mask can catch them
    expect(sanitizeChatMessage('sh\u200Bit')).toBe('shit');
  });

  it('client mask hides mild profanity only', () => {
    expect(maskMildProfanity('fucking hell')).toBe('******* hell');
    expect(maskMildProfanity('f u c k off')).toBe('******* off');
    expect(maskMildProfanity('Scunthorpe classic')).toBe('Scunthorpe classic');
    expect(maskMildProfanity('hello plaza')).toBe('hello plaza');
  });
});

describe('hidden players list (#263)', () => {
  it('prefers live name, then stored name, then short id; sorted by name', () => {
    const rows = hiddenEntries(
      new Set(['u-online', 'u-stored', 'abcdef123456']),
      new Map([['u-online', 'Zed']]),
      { 'u-stored': 'Amy', 'u-online': 'OldName' }
    );
    expect(rows).toEqual([
      { id: 'abcdef123456', name: '#abcdef' },
      { id: 'u-stored', name: 'Amy' },
      { id: 'u-online', name: 'Zed' },
    ]);
  });
});
