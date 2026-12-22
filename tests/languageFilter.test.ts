import { describe, expect, it } from 'vitest';
import { normalizeChatText, sanitizeChatText } from '../server/moderation.js';
import { maskProfanity } from '../shared/names.js';

describe('language filter (#194)', () => {
  it('server keeps masking every term in profile text', () => {
    expect(sanitizeChatText('oh shit you bitch')).toBe('oh **** you *****');
  });

  it('server chat is normalized but not masked', () => {
    expect(normalizeChatText('  oh   shit you bitch ')).toBe('oh shit you bitch');
    // Zero-width and full-width tricks are stripped so the client mask can catch them
    expect(normalizeChatText('sh\u200Bit')).toBe('shit');
    expect(normalizeChatText('\uFF53\uFF48\uFF49\uFF54')).toBe('shit');
  });

  it('client mask covers every blocked term with evasion handling', () => {
    expect(maskProfanity('Oh shit that was wild')).toBe('Oh **** that was wild');
    expect(maskProfanity('fucking hell')).toBe('******* hell');
    expect(maskProfanity('f u c k off')).toBe('******* off');
    expect(maskProfanity('s.h.i.t')).toBe('*******');
    expect(maskProfanity('you bitch')).toBe('you *****');
    expect(maskProfanity('Scunthorpe classic')).toBe('Scunthorpe classic');
    expect(maskProfanity(normalizeChatText('sh\u200Bit'))).toBe('****');
  });
});
