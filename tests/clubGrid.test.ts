import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ProfileStore } from '../server/db';
import {
  CLUB_DECOR_ITEMS,
  CLUB_DECOR_SLOTS,
  CLUB_GRID_MAX_ITEMS,
  DEFAULT_CLUB_DECOR,
  convertSlotDecorToGrid,
  getClubGrid,
  type ClubGridItem,
} from '../shared/clubs';
import {
  LOFT_TILE,
  decodeLoftShareCode,
  encodeLoftShareCode,
  validateGridLayout,
  validateLoftLayout,
} from '../shared/lofts';
import {
  CLUB_LOUNGE_ROOM_DEFINITION,
  applyRoomDefinition,
  clearInstanceDecor,
  getRoomDefinition,
  setInstanceDecor,
} from '../shared/world';

const item = (itemId: ClubGridItem['itemId'], gx: number, gy: number, rot = 0): ClubGridItem => ({ itemId, gx, gy, rot });

describe('club lounge grid (#191)', () => {
  const grid = getClubGrid();

  it('keeps portals free of all items and interactables free of solid items', () => {
    expect(validateGridLayout([item('tea-service', 12, 15)], grid)).toEqual({ ok: false, error: 'Spot blocked' });
    // Even flat items may not cover an interactable's center (armchair seat)
    expect(validateGridLayout([item('rug-meadow', 3, 3)], grid)).toEqual({ ok: false, error: 'Spot blocked' });
    // Hearth, jukebox and spawn
    expect(validateGridLayout([item('cat-tower', 12, 3)], grid)).toEqual({ ok: false, error: 'Spot blocked' });
    expect(validateGridLayout([item('vinyl-rack', 20, 5)], grid)).toEqual({ ok: false, error: 'Spot blocked' });
    expect(validateGridLayout([item('lantern-tree', 12, 12)], grid)).toEqual({ ok: false, error: 'Spot blocked' });
    // Flat items may sit inside an interactable's reach, and on fixed obstacles (table tops)
    expect(validateGridLayout([item('rug-meadow', 9, 4)], grid).ok).toBe(true);
    expect(validateGridLayout([item('tea-service', 6, 8)], grid).ok).toBe(true);
  });

  it('checks bounds, overlap and item count', () => {
    expect(validateGridLayout([item('rug-sunbeam', 20, 2)], grid)).toEqual({ ok: false, error: 'Out of bounds' });
    expect(validateGridLayout([item('rug-sunbeam', 1, 5, 1)], grid).ok).toBe(true);
    expect(validateGridLayout([item('cat-tower', 2, 3), item('lantern-tree', 2, 3)], grid)).toEqual({
      ok: false,
      error: 'Items overlap',
    });
    expect(validateGridLayout([item('banner-crest', 2, 3), item('cat-tower', 2, 3)], grid).ok).toBe(true);
    const many = Array.from({ length: CLUB_GRID_MAX_ITEMS + 1 }, () => item('banner-crest', 1, 1));
    expect(validateGridLayout(many, grid)).toEqual({ ok: false, error: 'Too many items' });
  });

  it('converts every legacy slot item onto a valid cell near its slot', () => {
    for (const def of CLUB_DECOR_ITEMS) {
      const decor: Record<string, string> = {};
      for (const slot of CLUB_DECOR_SLOTS) if (slot.category === def.category) decor[slot.id] = def.id;
      const layout = convertSlotDecorToGrid(decor);
      expect(layout).toHaveLength(Object.keys(decor).length);
      expect(validateGridLayout(layout, grid).ok).toBe(true);
      for (const [slotId, placed] of Object.keys(decor).map((id, i) => [id, layout[i]!] as const)) {
        const slot = CLUB_DECOR_SLOTS.find((s) => s.id === slotId)!;
        const cx = (placed.gx + def.w / 2) * LOFT_TILE;
        const cy = (placed.gy + def.h / 2) * LOFT_TILE;
        expect(Math.hypot(cx - slot.x, cy - slot.y), `${def.id} @ ${slotId}`).toBeLessThan(LOFT_TILE * 2.5);
      }
    }
  });

  it('ignores invalid legacy entries', () => {
    expect(convertSlotDecorToGrid({ 'center-rug': 'cat-tower', bogus: 'rug-sunbeam', 'corner-nw': 'none' })).toEqual([]);
  });
});

describe('club decor DB migration (#191)', () => {
  it('converts slot decor once and keeps decor_json untouched', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-clubgrid-'));
    const file = path.join(dir, 'clubs.sqlite');
    try {
      const store = new ProfileStore(file);
      const created = store.createClub('host-1', {
        name: 'Grid Club',
        tag: 'GRID',
        emblemId: 'sun',
        isPublicRoom: true,
        membersCanDecorate: false,
      });
      expect(created.ok).toBe(true);
      const clubId = created.ok ? created.club.id : '';
      expect(store.getClubById(clubId)?.layout).toEqual(convertSlotDecorToGrid(DEFAULT_CLUB_DECOR));
      store.close();

      // Simulate a pre-#191 row
      const legacy = { 'wall-east': 'neon-vibe', 'corner-se': 'cat-tower', 'center-rug': 'rug-starlit' };
      const raw = new DatabaseSync(file);
      raw.prepare('UPDATE clubs SET decor_json = ?, decor_grid_json = NULL WHERE id = ?').run(JSON.stringify(legacy), clubId);
      raw.close();

      const reopened = new ProfileStore(file);
      const expected = convertSlotDecorToGrid(legacy);
      expect(expected).toHaveLength(3);
      expect(reopened.getClubById(clubId)?.layout).toEqual(expected);
      reopened.close();

      const check = new DatabaseSync(file);
      const row = check.prepare('SELECT decor_json, decor_grid_json FROM clubs WHERE id = ?').get(clubId) as {
        decor_json: string;
        decor_grid_json: string;
      };
      check.close();
      expect(JSON.parse(row.decor_json)).toEqual(legacy);
      expect(JSON.parse(row.decor_grid_json)).toEqual(expected);

      // Host-only club: members may not edit; the host may
      const again = new ProfileStore(file);
      expect(again.setClubLayout('host-1', clubId, [])).toEqual({ ok: true, layout: [], vibePoints: 0 });
      expect(again.getClubById(clubId)?.layout).toEqual([]);
      again.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('lets a club save after a map edit strands a stored item on a blocked cell', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-clubgrid-'));
    const file = path.join(dir, 'clubs.sqlite');
    const store = new ProfileStore(file);
    try {
      const created = store.createClub('host-2', {
        name: 'Stuck Club',
        tag: 'STK',
        emblemId: 'sun',
        isPublicRoom: true,
        membersCanDecorate: false,
      });
      const clubId = created.ok ? created.club.id : '';
      const portalItem = item('tea-service', 12, 15); // blocked
      const hearthItem = item('cat-tower', 12, 3); // keep-clear
      const okItem = item('cat-tower', 2, 3);
      const stuck = [portalItem, hearthItem, okItem];
      const strand = () => {
        const raw = new DatabaseSync(file);
        raw.prepare('UPDATE clubs SET decor_grid_json = ? WHERE id = ?').run(JSON.stringify(stuck), clubId);
        raw.close();
      };
      expect(validateGridLayout(stuck, getClubGrid()).ok).toBe(false);

      strand();
      expect(store.setClubLayout('host-2', clubId, [okItem]).ok).toBe(true);
      expect(store.getClubById(clubId)?.layout).toEqual([okItem]);

      strand();
      const added = item('lantern-tree', 22, 3);
      expect(store.setClubLayout('host-2', clubId, [...stuck, added]).ok).toBe(true);
      expect(store.getClubById(clubId)?.layout).toEqual([...stuck, added]);

      strand();
      // Moves onto blocked cells still fail, for stuck and valid items alike
      expect(store.setClubLayout('host-2', clubId, [item('tea-service', 13, 15), hearthItem, okItem])).toEqual({
        ok: false,
        error: 'Spot blocked',
      });
      expect(store.setClubLayout('host-2', clubId, [portalItem, hearthItem, item('cat-tower', 12, 12)])).toEqual({
        ok: false,
        error: 'Spot blocked',
      });
      // A stored item counts once: a duplicate of it gets full checks
      expect(store.setClubLayout('host-2', clubId, [...stuck, portalItem]).ok).toBe(false);
    } finally {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('shared decor catalog (#191 parity)', () => {
  const grid = getClubGrid();
  const sofa = (gx: number, gy: number): ClubGridItem => ({ itemId: 'sofa', gx, gy, rot: 0 });

  it('places loft furniture in lounges and club decor in lofts under each grid', () => {
    expect(validateGridLayout([sofa(3, 9), item('bench', 18, 12)], grid).ok).toBe(true);
    expect(validateGridLayout([sofa(12, 4)], grid)).toEqual({ ok: false, error: 'Spot blocked' }); // hearth reach
    expect(validateGridLayout([item('stool', 12, 3)], grid)).toEqual({ ok: false, error: 'Spot blocked' }); // hearth center
    expect(validateLoftLayout([item('rug-starlit', 2, 2), item('cat-tower', 12, 10)]).ok).toBe(true);
    expect(validateLoftLayout([item('rug-starlit', 20, 2)])).toEqual({ ok: false, error: 'Out of bounds' });
    const code = encodeLoftShareCode([sofa(3, 9), item('banner-crest', 1, 1)]);
    expect(decodeLoftShareCode(code, grid)).toEqual([sofa(3, 9), item('banner-crest', 1, 1)]);
    // A loft layout that walls the lounge's interactables does not import there
    expect(decodeLoftShareCode(encodeLoftShareCode([sofa(12, 4)]), grid)).toBeNull();
  });

  it('rejects solid furniture that walls the spawn off from the exit', () => {
    const wall = Array.from({ length: 12 }, (_, i) => sofa(1 + i * 2, 13));
    expect(validateGridLayout(wall, grid)).toEqual({ ok: false, error: 'Spot blocked' });
    expect(validateGridLayout(wall.filter((_, i) => i !== 5), grid).ok).toBe(true);
    // Flat rugs never cut a walkway
    expect(validateGridLayout([...wall.filter((_, i) => i !== 5), item('rug', 10, 12)], grid).ok).toBe(true);
  });

  it('builds lounge colliders and sit points per club, and recompiles after a lounge map edit', () => {
    const roomId = 'club:test-parity';
    const layout = [sofa(3, 9), item('cat-tower', 2, 3), item('rug-sunbeam', 9, 7)];
    setInstanceDecor(roomId, layout);
    try {
      const def = getRoomDefinition(roomId);
      expect(def.id).toBe('club-lounge');
      expect(def.obstacles).toHaveLength(CLUB_LOUNGE_ROOM_DEFINITION.obstacles.length + 2);
      expect(def.obstacles).toContainEqual({ kind: 'rect', id: 'loft-item-0', x: 144, y: 432, width: 96, height: 48 });
      expect(def.props.filter((p) => p.kind === 'seat')).toHaveLength(
        CLUB_LOUNGE_ROOM_DEFINITION.props.filter((p) => p.kind === 'seat').length + 1
      );
      expect(def.props).toContainEqual(expect.objectContaining({ id: 'loft-seat-0', seatX: 192, seatY: 456 }));
      expect(def.portals).toEqual(CLUB_LOUNGE_ROOM_DEFINITION.portals);
      // Template lounge stays untouched
      expect(getRoomDefinition('club-lounge')).toBe(CLUB_LOUNGE_ROOM_DEFINITION);

      const original = CLUB_LOUNGE_ROOM_DEFINITION;
      applyRoomDefinition({ ...original, obstacles: [] });
      try {
        expect(getRoomDefinition(roomId).obstacles).toHaveLength(2);
      } finally {
        applyRoomDefinition(original);
      }
      expect(getRoomDefinition(roomId).obstacles).toHaveLength(original.obstacles.length + 2);
    } finally {
      clearInstanceDecor(roomId);
    }
    expect(getRoomDefinition(roomId)).toBe(CLUB_LOUNGE_ROOM_DEFINITION);
  });

  it('lets only permitted members place furniture', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-clubgrid-'));
    const store = new ProfileStore(path.join(dir, 'clubs.sqlite'));
    try {
      const created = store.createClub('host-3', {
        name: 'Perm Club',
        tag: 'PRM',
        emblemId: 'sun',
        isPublicRoom: true,
        membersCanDecorate: false,
      });
      const clubId = created.ok ? created.club.id : '';
      expect(store.joinClub('member-3', clubId).ok).toBe(true);
      const next = [sofa(3, 9)];
      expect(store.setClubLayout('member-3', clubId, next)).toEqual({ ok: false, error: 'Only the host can decorate this lounge' });
      expect(store.setClubLayout('stranger-3', clubId, next)).toEqual({ ok: false, error: 'Only club members can decorate' });
      expect(store.setClubLayout('host-3', clubId, next).ok).toBe(true);
      expect(store.updateClubSettings('host-3', clubId, { membersCanDecorate: true }).ok).toBe(true);
      expect(store.setClubLayout('member-3', clubId, [...next, item('armchair', 18, 12)]).ok).toBe(true);
      expect(store.setClubLayout('member-3', clubId, [...next, sofa(12, 4)])).toEqual({ ok: false, error: 'Spot blocked' });
    } finally {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
