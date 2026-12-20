import { describe, expect, it } from 'vitest';
import {
  AVATAR_PRESETS,
  BACK_ITEM_IDS,
  FACE_ACCESSORY_IDS,
  HAIR_COLOR_IDS,
  HAIR_STYLE_IDS,
  HEAD_ACCESSORY_IDS,
  OUTFIT_COLORS,
  OUTFIT_COLOR_IDS,
  SKIN_TONES,
  TOP_SIGNATURE_COLORS,
  TOP_STYLE_IDS,
  randomAvatarCustom,
  resolveAvatarAppearance,
  sanitizeAvatarCustom,
} from '../shared/avatars.js';
import { AvatarCustomSchema } from '../shared/protocol.js';

describe('P4.2 paper-doll avatar customization', () => {
  it('sanitize keeps valid new slots and drops junk', () => {
    expect(
      sanitizeAvatarCustom({
        hairStyle: 'twin-buns',
        hairColor: 'crimson',
        topStyle: 'hoodie',
        backItem: 'wings',
        headAccessory: 'headphones',
        faceAccessory: 'shades',
        outfitColor: 'teal',
        evil: '<script>',
      })
    ).toEqual({
      hairStyle: 'twin-buns',
      hairColor: 'crimson',
      topStyle: 'hoodie',
      backItem: 'wings',
      headAccessory: 'headphones',
      faceAccessory: 'shades',
      outfitColor: 'teal',
    });
    expect(
      sanitizeAvatarCustom({
        hairStyle: 'mullet',
        topStyle: 'tuxedo',
        backItem: 3,
        headAccessory: 'glasses', // face id in head slot
        faceAccessory: 'cat-beanie', // head id in face slot
      })
    ).toBeNull();
    expect(sanitizeAvatarCustom('nope')).toBeNull();
  });

  it('migrates the legacy single accessory into its slot', () => {
    expect(sanitizeAvatarCustom({ accessory: 'goggles' })).toEqual({ faceAccessory: 'goggles' });
    expect(sanitizeAvatarCustom({ accessory: 'sprout-leaf' })).toEqual({
      headAccessory: 'sprout-leaf',
    });
    expect(sanitizeAvatarCustom({ accessory: 'none' })).toEqual({
      headAccessory: 'none',
      faceAccessory: 'none',
    });
    // Explicit new slot wins over legacy value
    expect(sanitizeAvatarCustom({ accessory: 'glasses', faceAccessory: 'shades' })).toEqual({
      faceAccessory: 'shades',
    });
    expect(sanitizeAvatarCustom({ accessory: 'monocle' })).toBeNull();
  });

  it('legacy shape resolves to the same look as before', () => {
    // Cinder's preset accessory was goggles; Pixel's was headphones
    const cinder = resolveAvatarAppearance('cinder', sanitizeAvatarCustom({ accessory: 'goggles' }));
    expect(cinder.faceAccessory).toBe('goggles');
    expect(cinder.headAccessory).toBe('none');
    const pixel = resolveAvatarAppearance('pixel', null);
    expect(pixel.headAccessory).toBe('headphones');
    expect(pixel.hairStyle).toBe('classic');
    expect(pixel.topStyle).toBe('tee');
    expect(pixel.backItem).toBe('none');
    const styled = resolveAvatarAppearance('pixel', { hairStyle: 'mohawk', hairColor: 'crimson' });
    expect(styled.hairStyle).toBe('mohawk');
    expect(styled.hairColor).toBe('#dc2626');
  });

  it('zod schema accepts new fields and legacy accessory, rejects unknown values', () => {
    expect(
      AvatarCustomSchema.safeParse({
        hairStyle: 'side-sweep',
        hairColor: 'sakura',
        backItem: 'cape',
        accessory: 'glasses',
      }).success
    ).toBe(true);
    expect(AvatarCustomSchema.safeParse({ hairStyle: 'mullet' }).success).toBe(false);
    expect(AvatarCustomSchema.safeParse({ backItem: 'jetpack' }).success).toBe(false);
  });

  it('expanded hair color palette keeps chestnut first and validates new swatches', () => {
    expect(HAIR_COLOR_IDS).toHaveLength(20);
    expect(HAIR_COLOR_IDS[0]).toBe('chestnut');
    for (const color of ['ice', 'sky', 'lavender', 'mint', 'pearl'] as const) {
      expect(HAIR_COLOR_IDS).toContain(color);
      expect(sanitizeAvatarCustom({ hairColor: color })).toEqual({ hairColor: color });
      expect(AvatarCustomSchema.safeParse({ hairColor: color }).success).toBe(true);
    }
    expect(resolveAvatarAppearance('sprout', { hairColor: 'sky' }).hairColor).toBe('#38bdf8');
    expect(resolveAvatarAppearance('sprout', { hairColor: 'ice' }).hairColor).toBe('#bae6fd');
    expect(resolveAvatarAppearance('sprout', { hairColor: 'lavender' }).hairColor).toBe('#c4b5fd');
    expect(AvatarCustomSchema.safeParse({ hairColor: 'neon-ultraviolet' }).success).toBe(false);
  });

  it('expanded face accessories preserve legacy ids and validate all 20 options', () => {
    expect(FACE_ACCESSORY_IDS).toHaveLength(20);
    expect(FACE_ACCESSORY_IDS.slice(0, 5)).toEqual([
      'none',
      'glasses',
      'goggles',
      'star-visor',
      'shades',
    ]);
    const expectedNew = [
      'pixel-shades',
      'star-shades',
      'monocle',
      'eye-patch',
      'cyber-visor',
      'heart-shades',
      'aviators',
      'mustache',
      'nose-bandaid',
      '3d-glasses',
      'hero-mask',
      'swim-goggles',
      'clown-nose',
      'rosy-blush',
      'bushy-beard',
    ] as const;
    for (const id of expectedNew) {
      expect(FACE_ACCESSORY_IDS).toContain(id);
    }
    for (const id of FACE_ACCESSORY_IDS) {
      expect(sanitizeAvatarCustom({ faceAccessory: id })).toEqual({ faceAccessory: id });
      expect(AvatarCustomSchema.safeParse({ faceAccessory: id }).success).toBe(true);
      expect(resolveAvatarAppearance('sprout', { faceAccessory: id }).faceAccessory).toBe(id);
    }
    expect(sanitizeAvatarCustom({ faceAccessory: 'laser-visor' })).toBeNull();
    expect(AvatarCustomSchema.safeParse({ faceAccessory: 'laser-visor' }).success).toBe(false);
    expect(sanitizeAvatarCustom({ headAccessory: 'cyber-visor' })).toBeNull();
    expect(AvatarCustomSchema.safeParse({ headAccessory: 'cyber-visor' }).success).toBe(false);
    expect(AvatarCustomSchema.safeParse({ accessory: 'monocle' }).success).toBe(false);
  });

  it('every top, outfit colour and skin tone passes sanitize, schema and resolve (#183)', () => {
    for (const [slot, ids] of [
      ['topStyle', TOP_STYLE_IDS],
      ['outfitColor', OUTFIT_COLOR_IDS],
      ['skinTone', SKIN_TONES.map((t) => t.id)],
    ] as const) {
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) {
        expect(sanitizeAvatarCustom({ [slot]: id })).toEqual({ [slot]: id });
        expect(AvatarCustomSchema.parse({ [slot]: id })).toEqual({ [slot]: id });
      }
      expect(sanitizeAvatarCustom({ [slot]: 'nope' })).toBeNull();
      expect(AvatarCustomSchema.safeParse({ [slot]: 'nope' }).success).toBe(false);
    }
    for (const palette of [OUTFIT_COLORS, SKIN_TONES]) expect(new Set(palette.map((c) => c.hex)).size).toBe(palette.length);
    // Saved looks from before #183 keep their colour
    const hex = Object.fromEntries(OUTFIT_COLORS.map((c) => [c.id, c.hex]));
    expect(hex).toMatchObject({
      emerald: '#4ade80',
      indigo: '#6366f1',
      rose: '#fb7185',
      amber: '#f59e0b',
      sky: '#38bdf8',
      violet: '#a855f7',
      teal: '#14b8a6',
      slate: '#475569',
    });
  });

  it('a top shows its signature colour until a colour is picked; clearing restores it (#183)', () => {
    const robe = { topStyle: 'wizard-robe' } as const;
    const signature = TOP_SIGNATURE_COLORS['wizard-robe'];
    expect(resolveAvatarAppearance('sprout', robe).bodyColor).toBe(signature);
    const picked = { ...robe, outfitColor: 'amber' } as const;
    expect(resolveAvatarAppearance('sprout', picked).bodyColor).toBe('#f59e0b');
    const cleared = sanitizeAvatarCustom({ ...picked, outfitColor: undefined });
    expect(cleared).toEqual(robe);
    expect(resolveAvatarAppearance('sprout', cleared).bodyColor).toBe(signature);
    expect(sanitizeAvatarCustom({ outfitColor: undefined })).toBeNull();
    // Tops from before #183 keep the preset colour
    for (const topStyle of ['tee', 'hoodie', 'stripes', 'overalls', 'vest'] as const) {
      expect(resolveAvatarAppearance('sprout', { topStyle }).bodyColor).toBe('#4ade80');
    }
  });

  it('skin tone overrides the preset skin, and the palette holds every preset skin (#183)', () => {
    expect(resolveAvatarAppearance('sprout', { topStyle: 'tee' }).skinColor).toBe('#fde6c4');
    expect(resolveAvatarAppearance('sprout', { skinTone: 'tone-11' }).skinColor).toBe('#4a2c1d');
    const tones: readonly string[] = SKIN_TONES.map((t) => t.hex);
    for (const preset of AVATAR_PRESETS) expect(tones).toContain(preset.skinColor);
    // Surprise Me keeps the chosen skin and never picks one by itself
    expect(randomAvatarCustom(() => 0.5, 'tone-09').skinTone).toBe('tone-09');
    expect('skinTone' in randomAvatarCustom(() => 0.5)).toBe(false);
  });

  it('Surprise Me fills every slot with valid values (injected RNG)', () => {
    const seq = [0, 0.2, 0.4, 0.6, 0.8, 0.9999];
    let i = 0;
    const rng = () => seq[i++ % seq.length]!;
    for (let n = 0; n < 12; n++) {
      const custom = randomAvatarCustom(rng);
      expect(sanitizeAvatarCustom(custom)).toEqual(custom);
      expect(OUTFIT_COLOR_IDS).toContain(custom.outfitColor);
      expect(HAIR_COLOR_IDS).toContain(custom.hairColor);
      expect(HAIR_STYLE_IDS).toContain(custom.hairStyle);
      expect(TOP_STYLE_IDS).toContain(custom.topStyle);
      expect(BACK_ITEM_IDS).toContain(custom.backItem);
      expect(HEAD_ACCESSORY_IDS).toContain(custom.headAccessory);
      expect(FACE_ACCESSORY_IDS).toContain(custom.faceAccessory);
    }
    // Deterministic: rng()=0 picks the first option everywhere
    expect(randomAvatarCustom(() => 0)).toEqual({
      outfitColor: OUTFIT_COLOR_IDS[0],
      hairColor: HAIR_COLOR_IDS[0],
      hairStyle: 'classic',
      topStyle: 'tee',
      backItem: 'none',
      headAccessory: 'none',
      faceAccessory: 'none',
    });
    // rng()=1 (out of contract) still yields a valid id
    expect(randomAvatarCustom(() => 1).backItem).toBe(BACK_ITEM_IDS[0]);
  });

  it('every preset uses valid slot ids', () => {
    for (const p of AVATAR_PRESETS) {
      expect(HAIR_STYLE_IDS).toContain(p.hairStyle);
      expect(HEAD_ACCESSORY_IDS).toContain(p.headAccessory);
      expect(FACE_ACCESSORY_IDS).toContain(p.faceAccessory);
    }
  });
});
