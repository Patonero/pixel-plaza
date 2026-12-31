import { COMBAT_TUNING } from './combatTuning.js';
import { DOOR_SIDES } from './mapSchema.js';
import { PLAYER_RADIUS, getArenaDefinition, getDungeonArena, type RoomDefinition, type WorldPoint } from './world.js';

/** Deepways doors (#379): side index i is DOOR_SIDES[i] and door mask bit i. */
export const oppositeDoor = (side: number): number => (side + 2) % DOOR_SIDES.length;

/** Open door (mask bit set, room cleared) whose rect grown by `pad` holds the point; -1 if none. */
export function findOpenDoor(roomKey: string, x: number, y: number, pad: number): number {
  const slot = getDungeonArena(roomKey);
  if (!slot || slot.gateLocked) return -1;
  const doors = getArenaDefinition(slot.arenaId).arena?.doorSlots;
  for (let i = 0; doors && i < doors.length; i++) {
    const d = doors[i];
    if (!d || !(slot.doorMask & (1 << i))) continue;
    if (x >= d.x - pad && x <= d.x + d.width + pad && y >= d.y - pad && y <= d.y + d.height + pad) return i;
  }
  return -1;
}

/** The floor spot just inside door `side` of `def`; null when the room has no door there. */
export function doorInsidePoint(def: RoomDefinition, side: number): WorldPoint | null {
  const d = def.arena?.doorSlots?.[side];
  if (!d) return null;
  // Never inside the door's own trigger, or the party would bounce straight back
  const inset = Math.max(COMBAT_TUNING.dungeonRun.doorArrivalInsetPx, COMBAT_TUNING.deepways.doorReachPx + PLAYER_RADIUS);
  const cx = d.x + d.width / 2;
  const cy = d.y + d.height / 2;
  switch (DOOR_SIDES[side]) {
    case 'n': return { x: cx, y: d.y + d.height + inset };
    case 's': return { x: cx, y: d.y - inset };
    case 'w': return { x: d.x + d.width + inset, y: cy };
    default: return { x: d.x - inset, y: cy };
  }
}

/** Where a party lands in `next` after leaving its room through door `exitSide`: inside the opposite door. */
export const doorArrivalPoint = (next: RoomDefinition, exitSide: number): WorldPoint | null => doorInsidePoint(next, oppositeDoor(exitSide));
