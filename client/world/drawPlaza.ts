import { drawDecor } from './decor';
import {
  JAM_STEP_MS,
  PENTATONIC_NOTES,
  getBrewRecipeDef,
  type BrewCompletedEvent,
  type BrewStationState,
  type JamNoteEvent,
} from '@shared/activities';
import {
  CLUB_DECOR_SLOTS,
  getClubEmblemDef,
  type ClubDecorItemId,
  type ClubEmblemId,
  type ClubLoungeState,
} from '@shared/clubs';
import type { FishingRodId } from '@shared/codex';
import type { CombatSnapshotState, CombatVfxEvent, RunDoor } from '@shared/combat';
import {
  TILE_FLIP_TILE_RADIUS,
  type SketchSessionState,
  type TabletopSessionState,
  type TileFlipState,
} from '@shared/minigames';
import type { FishingVisualState, MarketStallState } from '@shared/protocol';
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WORLD_PADDING,
  getActiveSeason,
  getRoomDefinition,
  getRoomSize,
  resolveRoomTemplateId,
  getDungeonArena,
  isCampfireLit,
  DUNGEON_ROOM_DEFINITIONS,
  type InteractiveProp,
  type PortalDefinition,
  type RectObstacle,
  type RoomDefinition,
} from '@shared/world';
import { COMBAT_TUNING } from '@shared/combatTuning';
import { NODE_KIND_ICONS, NODE_KIND_LABELS, ROOM_KINDS, type RoomKind } from '@shared/dungeons';
import { serverNow } from '../serverClock';
import { evictOtherArenaLayers, roundRectPath } from './canvasUtils';
import { drawClubEmblem } from './drawAvatar';
import { drawCombatForeground, drawCombatGround } from './drawCombat';
import { drawLoftFurniture, drawLoftStatic, type LoftDrawView } from './drawLoft';

export interface DrawPlazaOptions {
  brews?: readonly BrewStationState[];
  brewEvents?: readonly BrewCompletedEvent[];
  jamNotes?: readonly JamNoteEvent[];
  tabletops?: readonly TabletopSessionState[];
  sketch?: SketchSessionState | null;
  tileFlip?: TileFlipState | null;
  combatState?: CombatSnapshotState | null;
  combatVfx?: readonly CombatVfxEvent[];
  clubLounge?: ClubLoungeState | null;
  loft?: LoftDrawView | null;
  hoveredPropId?: string | null;
  weaponTrailColor?: string | null;
  wallNow?: number;
  getPlayerPos?: (playerId: string) => { x: number; y: number } | null | undefined;
}

const EMPTY_COMBAT_VFX: readonly CombatVfxEvent[] = [];

const BREW_EVENT_DURATION_MS = 2200;
const JAM_NOTE_DURATION_MS = 1600;
const JAM_RING_DASH = [4, 4];
const TILE_FLIP_HALO_DASH = [5, 5];
const EASEL_PALETTE_COLORS = ['#ef4444', '#facc15', '#38bdf8', '#a855f7'] as const;
const OCTAGON_UNIT_POINTS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4 + Math.PI / 8;
  return { cx: Math.cos(angle), cy: Math.sin(angle) };
});
const BREW_STEAM_OFFSETS = [-4.5, 0.5, 5] as const;
const BREW_BURST_SPARKLES = Array.from({ length: 8 }, (_, i) => ({
  angle: (i / 8) * Math.PI * 2 + 0.25,
  spread: 18 + (i % 3) * 8,
  lift: 28 + (i % 4) * 9,
  size: 3.4 + (i % 3) * 1.1,
  useAccent: i % 3 === 0,
}));
const brewPillWidthCache = new Map<string, number>();

const STALL_GOODS_COLORS = ['#fbbf24', '#fb7185', '#38bdf8'] as const;
const SAKURA_PLANTER_COLORS = ['#f9a8d4', '#fbcfe8', '#f472b6', '#fda4af', '#fbcfe8'] as const;
const MEADOW_PLANTER_COLORS = ['#fef08a', '#c084fc', '#7dd3fc', '#fb7185', '#fde047'] as const;
const HARBOR_FISHING_SPOTS_X = [245, 560] as const;

interface RodVisualStyle {
  readonly grip: string;
  readonly shaft: string;
  readonly reel: string | null;
  readonly trim: string | null;
  readonly line: string;
  readonly tipGlow: 'none' | 'starlight' | 'sunbeam';
}

const ROD_VISUAL_STYLES: Record<FishingRodId, RodVisualStyle> = {
  'bamboo-rod': {
    grip: '#78350f',
    shaft: '#b45309',
    reel: null,
    trim: null,
    line: 'rgba(248, 250, 252, 0.88)',
    tipGlow: 'none',
  },
  'cedar-rod': {
    grip: '#451a03',
    shaft: '#7c2d12',
    reel: '#f59e0b',
    trim: null,
    line: 'rgba(254, 243, 199, 0.9)',
    tipGlow: 'none',
  },
  'starlight-rod': {
    grip: '#0c4a6e',
    shaft: '#0284c7',
    reel: '#e0f2fe',
    trim: null,
    line: '#bae6fd',
    tipGlow: 'starlight',
  },
  'sunbeam-rod': {
    grip: '#92400e',
    shaft: '#f59e0b',
    reel: '#fef08a',
    trim: '#fef08a',
    line: '#fef08a',
    tipGlow: 'sunbeam',
  },
};

const SEASONAL_PARTICLES = Array.from({ length: 24 }, (_, i) => ({
  x: (i * 113) % WORLD_WIDTH,
  y: (i * 79) % WORLD_HEIGHT,
  vx: 0.012 + (i % 4) * 0.004,
  vy: 0.014 + (i % 3) * 0.005,
  size: 2.5 + (i % 3) * 0.8,
  phase: i * 1.15,
}));

const SAKURA_PETALS = Array.from({ length: 18 }, (_, i) => ({
  x: 780 + ((i * 73) % 360),
  y: 60 + ((i * 59) % 270),
  speedX: 0.014 + (i % 4) * 0.004,
  speedY: 0.01 + (i % 3) * 0.004,
  size: 3 + (i % 3),
  phase: i * 1.1,
}));

const ROOFTOP_STARS = Array.from({ length: 34 }, (_, i) => ({
  x: (i * 137) % WORLD_WIDTH,
  y: i % 2 === 0 ? 12 + ((i * 19) % 44) : WORLD_HEIGHT - 14 - ((i * 17) % 34),
  r: 1 + (i % 3) * 0.6,
  phase: i * 0.9,
}));

const LIBRARY_MOTES = Array.from({ length: 16 }, (_, i) => ({
  x: 120 + ((i * 91) % 960),
  y: 100 + ((i * 67) % 600),
  phase: i * 1.3,
}));

// Rebuilt when a live map publish (#247) swaps the grove definition; cached per definition for the frame loop
let groveDef: RoomDefinition | null = null;
let LANTERN_GROVE_PILLARS: Array<{ x: number; y: number; r: number }> = [];
let GROVE_WAYSTONES: RoomDefinition['props'] = [];
function syncGroveLayout(): void {
  const def = getRoomDefinition('lantern-grove');
  if (def === groveDef) return;
  groveDef = def;
  LANTERN_GROVE_PILLARS = def.obstacles.flatMap((o) => (o.kind === 'circle' ? [{ x: o.x, y: o.y, r: o.radius }] : []));
  GROVE_WAYSTONES = def.props.filter((p) => p.kind === 'landmark');
}

const GROVE_FIREFLIES = Array.from({ length: 22 }, (_, i) => ({
  x: 90 + ((i * 113) % 1020),
  y: 95 + ((i * 79) % 620),
  driftX: 10 + (i % 4) * 5,
  driftY: 8 + (i % 3) * 4,
  speed: 0.0014 + (i % 5) * 0.00035,
  phase: i * 1.35,
  warm: i % 3 !== 0,
}));

const SUNKEN_CRYPT_PILLARS = [
  { x: 460, y: 345, r: 24 },
  { x: 740, y: 345, r: 24 },
  { x: 420, y: 585, r: 26 },
  { x: 780, y: 585, r: 26 },
] as const;

const CRYPT_MOTES = Array.from({ length: 20 }, (_, i) => ({
  x: 110 + ((i * 131) % 980),
  y: 110 + ((i * 83) % 590),
  driftX: 8 + (i % 4) * 4,
  driftY: 7 + (i % 3) * 4,
  speed: 0.0011 + (i % 5) * 0.00028,
  phase: i * 1.42,
  cyan: i % 3 !== 0,
}));

const ECLIPSE_OBELISKS = [
  { x: 365, y: 315, r: 24 },
  { x: 835, y: 315, r: 24 },
  { x: 365, y: 615, r: 24 },
  { x: 835, y: 615, r: 24 },
] as const;

const ECLIPSE_STARLIGHT_DUST = Array.from({ length: 28 }, (_, i) => ({
  x: 75 + ((i * 139) % 1050),
  y: 75 + ((i * 89) % 650),
  speedY: 0.008 + (i % 5) * 0.003,
  driftX: 10 + (i % 4) * 5,
  size: 2.2 + (i % 3) * 1.1,
  phase: i * 1.27,
  gold: i % 3 !== 2,
}));

const ECLIPSE_RING_DASH = [10, 8];
const RUNE_RING_DASH = [6, 5];
const CLUB_DECOR_PIN_DASH = [4, 3];
const CLUB_HEARTH_AURA_DASH = [8, 6];

const CLUB_HEARTH_EMBERS = Array.from({ length: 10 }, (_, i) => ({
  offsetX: ((i * 19) % 44) - 22,
  swayAmp: 4 + (i % 4) * 2.2,
  speed: 0.00055 + (i % 5) * 0.00014,
  riseH: 34 + (i % 4) * 14,
  phase: i * 0.67,
  size: 1.7 + (i % 3) * 0.55,
  violet: i % 3 === 0,
}));

const CLUB_LOUNGE_MOTES = Array.from({ length: 12 }, (_, i) => ({
  x: 140 + ((i * 107) % 920),
  y: 120 + ((i * 73) % 560),
  phase: i * 1.45,
}));

const CLUB_VINYL_SPINE_COLORS = ['#fb7185', '#fbbf24', '#38bdf8', '#a78bfa', '#34d399', '#f97316'] as const;
const CLUB_RUG_W = 320;
const CLUB_RUG_H = 188;

const CELEBRATION_CONFETTI_COLORS = [
  '#facc15',
  '#fde047',
  '#fb7185',
  '#38bdf8',
  '#fef08a',
] as const;

const CELEBRATION_SPARKLES = Array.from({ length: 36 }, (_, i) => ({
  x: (i * 137 + 43) % WORLD_WIDTH,
  y: (i * 89 + 29) % WORLD_HEIGHT,
  speedY: 0.022 + (i % 5) * 0.008,
  drift: 12 + (i % 4) * 6,
  size: 3.4 + (i % 4) * 1.1,
  phase: i * 1.07,
  isStar: i % 2 === 0,
  color: CELEBRATION_CONFETTI_COLORS[i % CELEBRATION_CONFETTI_COLORS.length]!,
}));


// Offscreen cache of static room floors/furniture/plaques, one per template; run arenas keep only the current one (#167)
const staticRoomCache = new Map<string, HTMLCanvasElement>();

/** A live map publish (#247) changed this room: rebuild its static layer on the next frame. */
export function invalidateStaticRoom(templateId: string): void {
  staticRoomCache.delete(templateId);
}

function getStaticRoomCanvas(roomId: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const tpl = resolveRoomTemplateId(roomId);
  const cached = staticRoomCache.get(tpl);
  if (cached) return cached;

  evictOtherArenaLayers(staticRoomCache, tpl);
  const offscreen = document.createElement('canvas');
  const size = getRoomSize(tpl);
  offscreen.width = size.width;
  offscreen.height = size.height;
  const octx = offscreen.getContext('2d');
  if (!octx) return null;

  if (tpl === 'rooftop-lounge') drawRooftopStatic(octx);
  else if (tpl === 'cozy-library') drawLibraryStatic(octx);
  else if (tpl === 'harbor-boardwalk') drawHarborStatic(octx);
  else if (tpl === 'lantern-market') drawMarketStatic(octx);
  else if (tpl === 'whispering-meadow') drawMeadowStatic(octx);
  else if (tpl === 'lantern-grove') drawLanternGroveStatic(octx);
  else if (tpl === 'sunken-crypt') drawSunkenCryptStatic(octx);
  else if (tpl === 'eclipse-sanctum') drawEclipseSanctumStatic(octx);
  else if (tpl.startsWith('crypt-')) drawCryptArenaStatic(octx, getRoomDefinition(tpl));
  else if (tpl.startsWith('sanctum-')) drawSanctumArenaStatic(octx, getRoomDefinition(tpl));
  else if (tpl === 'club-lounge') drawClubLoungeStatic(octx);
  else if (tpl === 'home-loft') drawLoftStatic(octx);
  else if (tpl === 'sunbeam-plaza') drawPlazaStatic(octx);
  else drawEditorRoomStatic(octx, getRoomDefinition(tpl));
  drawDecor(octx, getRoomDefinition(tpl).decor, false, 0);

  drawZonePlaques(octx, tpl);
  staticRoomCache.set(tpl, offscreen);
  return offscreen;
}

/** Cracked Wall (#162): masonry with glowing cracks that spread per hit; rubble once broken. */
function drawCrackedWall(
  ctx: CanvasRenderingContext2D,
  time: number,
  w: { x: number; y: number; width: number; height: number },
  hitsLeft: number
): void {
  if (hitsLeft <= 0) {
    ctx.fillStyle = '#475569';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(w.x + 4 + ((i * 7) % 14), w.y + 10 + i * 15, 3 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  const total = COMBAT_TUNING.dungeonRun.crackedWall.hits;
  const damage = total > 0 ? 1 - hitsLeft / total : 0;
  ctx.fillStyle = '#3f4a5c';
  roundRectPath(ctx, w.x, w.y, w.width, w.height, 3);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Brick courses
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let by = w.y + 13; by < w.y + w.height; by += 13) {
    ctx.moveTo(w.x + 1, by);
    ctx.lineTo(w.x + w.width - 1, by);
  }
  ctx.stroke();
  // Amber cracks: always one, more as it takes hits
  const pulse = 0.55 + 0.45 * Math.sin(time * 0.006);
  ctx.strokeStyle = `rgba(251, 191, 36, ${0.45 + 0.45 * pulse})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const cracks = 1 + Math.round(damage * 4);
  for (let i = 0; i < cracks; i++) {
    const cy = w.y + 8 + ((i * 29) % (w.height - 16));
    ctx.moveTo(w.x + 2, cy);
    ctx.lineTo(w.x + w.width * 0.5, cy + 6);
    ctx.lineTo(w.x + w.width - 3, cy + 1);
    ctx.lineTo(w.x + w.width * 0.6, cy + 13);
  }
  ctx.stroke();
}

function drawArenaExitGate(
  ctx: CanvasRenderingContext2D,
  time: number,
  gate: RectObstacle | undefined,
  locked: boolean
): void {
  if (!gate) return;
  ctx.save();
  if (locked) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(gate.x, gate.y, gate.width, gate.height);
    ctx.fillStyle = '#64748b';
    for (let bx = gate.x + 8; bx < gate.x + gate.width; bx += 16) ctx.fillRect(bx, gate.y, 4, gate.height);
  } else {
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(time * 0.004);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(gate.x, gate.y, gate.width, gate.height);
  }
  ctx.restore();
}

export function drawRoomGround(
  ctx: CanvasRenderingContext2D,
  time: number,
  roomId: string = 'sunbeam-plaza',
  options?: DrawPlazaOptions
): void {
  const tpl = resolveRoomTemplateId(roomId);
  const cached = getStaticRoomCanvas(tpl);
  if (cached) {
    ctx.drawImage(cached, 0, 0);
  }

  // Lightweight animated per-room details only
  if (tpl === 'rooftop-lounge') drawRooftopAnimated(ctx, time);
  else if (tpl === 'cozy-library') drawLibraryAnimated(ctx, time);
  else if (tpl === 'harbor-boardwalk') drawHarborAnimated(ctx, time);
  else if (tpl === 'lantern-market') drawMarketAnimated(ctx, time);
  else if (tpl === 'whispering-meadow') drawMeadowAnimated(ctx, time);
  else if (tpl === 'lantern-grove') drawLanternGroveAnimated(ctx, time);
  else if (tpl === 'sunken-crypt') drawSunkenCryptAnimated(ctx, time);
  else if (tpl === 'eclipse-sanctum') drawEclipseSanctumAnimated(ctx, time);
  else if (tpl.startsWith('crypt-')) drawCryptArenaAnimated(ctx, time, getRoomDefinition(tpl));
  else if (tpl.startsWith('sanctum-')) drawSanctumArenaAnimated(ctx, time, getRoomDefinition(tpl));
  else if (tpl === 'club-lounge') {
    drawClubLoungeAnimated(
      ctx,
      time,
      options?.clubLounge ?? null,
      options?.hoveredPropId ?? null
    );
  }
  else if (tpl === 'home-loft') {
    if (options?.loft) drawLoftFurniture(ctx, options.loft, time);
  }
  else if (tpl === 'sunbeam-plaza') drawPlazaAnimated(ctx, time);
  drawDecor(ctx, getRoomDefinition(tpl).decor, true, time);

  const arena = getDungeonArena(roomId);
  if (arena) {
    const layout = DUNGEON_ROOM_DEFINITIONS[arena.arenaId].arena;
    const gates = layout?.exitGates;
    for (let i = 0; gates && i < gates.length; i++) drawArenaExitGate(ctx, time, gates[i], arena.gateLocked || i >= arena.doors.length);
    if (gates && arena.doors.length > 0) drawDoorPlates(ctx, time, gates, arena.doors, arena.doorNeed, arena.doorVoteEndsAt);
    if (layout?.crackedWall) drawCrackedWall(ctx, time, layout.crackedWall.wall, arena.wallHitsLeft);
    if (arena.markers.length > 0) drawEventMarkers(ctx, time, arena.markers, arena.markerCycleAt);
  }

  const roomDef = getRoomDefinition(tpl);

  // Pulsing walkable edge portals
  for (let i = 0; i < roomDef.portals.length; i++) {
    drawPortal(ctx, roomDef.portals[i]!, time);
  }

  // Co-op Café Brew Stations, Beat-Synced Jam Circles, Minigame Props & P3.2 Dungeon Props
  const props = roomDef.props;
  const brews = options?.brews;
  const tabletops = options?.tabletops;
  const sketch = options?.sketch ?? null;
  const tileFlip = options?.tileFlip ?? null;
  let wallNow = options?.wallNow;
  for (let i = 0; i < props.length; i++) {
    const prop = props[i]!;
    if (prop.kind === 'brew_station') {
      if (wallNow === undefined) wallNow = Date.now();
      let activeBrew: BrewStationState | null = null;
      if (brews) {
        for (let j = 0; j < brews.length; j++) {
          if (brews[j]!.propId === prop.id) {
            activeBrew = brews[j]!;
            break;
          }
        }
      }
      drawBrewStation(ctx, prop, activeBrew, time, wallNow);
    } else if (prop.kind === 'jam_circle') {
      if (wallNow === undefined) wallNow = Date.now();
      drawJamCircle(ctx, prop, wallNow);
    } else if (prop.kind === 'tabletop') {
      let activeTabletop: TabletopSessionState | null = null;
      if (tabletops) {
        for (let j = 0; j < tabletops.length; j++) {
          if (tabletops[j]!.propId === prop.id) {
            activeTabletop = tabletops[j]!;
            break;
          }
        }
      }
      drawTabletopProp(ctx, prop, activeTabletop, time);
    } else if (prop.kind === 'sketch_easel') {
      const activeSketch = sketch && sketch.propId === prop.id ? sketch : null;
      drawSketchEaselProp(ctx, prop, activeSketch, time);
    } else if (prop.kind === 'tile_flip') {
      drawTileFlipGateProp(ctx, prop, tileFlip, time);
    } else if (prop.kind === 'dungeon_gate') {
      drawDungeonGateProp(ctx, prop, time);
    } else if (prop.kind === 'armory') {
      drawArmoryProp(ctx, prop, time);
    } else if (prop.kind === 'dungeon_campfire') {
      drawDungeonCampfireProp(ctx, prop, time, tpl === 'eclipse-sanctum' || tpl.startsWith('sanctum-'), isCampfireLit(roomId));
    } else if (prop.kind === 'dungeon_merchant') {
      drawDungeonMerchantProp(ctx, prop, time);
    }
  }

  // Live-Canvas Fountain Tile-Flip Arena (8 walkable glowing floor pads)
  if (tileFlip && tileFlip.active) {
    drawTileFlipArena(ctx, tileFlip, time);
  }

  // Co-op Combat Telegraphs & Enemies (combat-enabled rooms only)
  if (options?.combatState) {
    drawCombatGround(ctx, time, options.combatState, wallNow ?? Date.now());
  }
}

export function drawRoomForegroundEffects(
  ctx: CanvasRenderingContext2D,
  time: number,
  roomId: string = 'sunbeam-plaza',
  celebrating = false,
  options?: DrawPlazaOptions
): void {
  const tpl = resolveRoomTemplateId(roomId);
  if (options?.combatState) {
    drawCombatForeground(
      ctx,
      time,
      options.combatState,
      options.combatVfx ?? EMPTY_COMBAT_VFX,
      options.wallNow ?? Date.now(),
      options.getPlayerPos,
      options.weaponTrailColor
    );
  }
  if (options?.brewEvents && options.brewEvents.length > 0) {
    drawBrewCompletedBursts(ctx, tpl, options.brewEvents, options.wallNow ?? Date.now());
  }
  if (options?.jamNotes && options.jamNotes.length > 0) {
    drawJamNoteParticles(
      ctx,
      tpl,
      options.jamNotes,
      options.getPlayerPos,
      options.wallNow ?? Date.now()
    );
  }

  if (tpl === 'sunbeam-plaza') drawSakuraPetals(ctx, time);
  else if (tpl === 'rooftop-lounge') drawRooftopStringLights(ctx, time);
  else if (tpl === 'cozy-library') drawLibraryMotes(ctx, time);
  else if (tpl === 'club-lounge') drawClubLoungeStringLights(ctx, time);

  if (getRoomDefinition(tpl).outdoor) {
    drawSeasonalOverlay(ctx, time, getRoomSize(tpl).width);
  }

  if (celebrating) {
    drawCelebrationOverlay(ctx, time);
  }
}

function drawZonePlaques(ctx: CanvasRenderingContext2D, roomId: string): void {
  const roomDef = getRoomDefinition(roomId);
  ctx.save();
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const zone of roomDef.zones) {
    const labelX = zone.x + zone.width / 2;
    const labelY =
      zone.id === 'fountain' || zone.id === 'stargaze-pool'
        ? zone.y + zone.height + 16
        : zone.y + zone.height - 14;
    const w = ctx.measureText(zone.label).width + 20;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
    roundRectPath(ctx, labelX - w / 2, labelY - 10, w, 20, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(zone.label, labelX, labelY + 0.5);
  }
  ctx.restore();
}

function drawPortal(
  ctx: CanvasRenderingContext2D,
  portal: PortalDefinition,
  time: number
): void {
  const pulse = 0.72 + Math.sin(time * 0.0055) * 0.28;
  const left = portal.x - portal.width / 2;
  const top = portal.y - portal.height / 2;
  const glowR = Math.max(portal.width, portal.height) * 0.75;

  ctx.save();
  const glow = ctx.createRadialGradient(portal.x, portal.y, 8, portal.x, portal.y, glowR);
  glow.addColorStop(0, `${portal.accent}88`);
  glow.addColorStop(1, `${portal.accent}00`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(portal.x, portal.y, glowR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
  roundRectPath(ctx, left, top, portal.width, portal.height, 14);
  ctx.fill();

  ctx.strokeStyle = portal.accent;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 3;
  roundRectPath(ctx, left + 2, top + 2, portal.width - 4, portal.height - 4, 12);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.font = '700 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
  const pillW = ctx.measureText(portal.label).width + 20;
  const pillH = 24;
  let pillX = portal.x;
  let pillY = portal.y;
  if (portal.edge === 'top') pillY = portal.y + 38;
  else if (portal.edge === 'bottom') pillY = portal.y - 38;
  else if (portal.edge === 'right') pillX = portal.x - pillW / 2 - 28;
  else if (portal.edge === 'left') pillX = portal.x + pillW / 2 + 28;

  const bob = Math.sin(time * 0.004) * 2;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  roundRectPath(ctx, pillX - pillW / 2, pillY - pillH / 2 + bob, pillW, pillH, 12);
  ctx.fill();
  ctx.strokeStyle = portal.accent;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(portal.label, pillX, pillY + bob + 0.5);
  ctx.restore();
}

// === SUNBEAM PLAZA (STATIC + ANIMATED) ===

function drawPlazaStatic(ctx: CanvasRenderingContext2D): void {
  const grassGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  grassGrad.addColorStop(0, '#86c67c');
  grassGrad.addColorStop(0.5, '#78bc70');
  grassGrad.addColorStop(1, '#6cb068');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let gx = 40; gx < WORLD_WIDTH; gx += 64) {
    for (let gy = 40; gy < WORLD_HEIGHT; gy += 64) {
      ctx.beginPath();
      ctx.arc(gx + ((gx + gy) % 128) * 0.12, gy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#3f7a44';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, WORLD_WIDTH - 22, WORLD_HEIGHT - 22);
  ctx.strokeStyle = '#539954';
  ctx.lineWidth = 8;
  ctx.strokeRect(20, 20, WORLD_WIDTH - 40, WORLD_HEIGHT - 40);

  // Flagstone paths
  ctx.save();
  ctx.strokeStyle = '#e5dcc5';
  ctx.lineCap = 'round';
  ctx.lineWidth = 66;
  ctx.beginPath();
  ctx.moveTo(260, 210);
  ctx.lineTo(600, 400);
  ctx.lineTo(940, 210);
  ctx.moveTo(260, 610);
  ctx.lineTo(600, 400);
  ctx.lineTo(940, 610);
  ctx.moveTo(600, 560);
  ctx.lineTo(600, 716);
  ctx.moveTo(52, 400);
  ctx.lineTo(1148, 400);
  ctx.stroke();
  ctx.strokeStyle = '#f1ead7';
  ctx.lineWidth = 54;
  ctx.stroke();
  ctx.restore();

  // Central cobblestone circle
  ctx.fillStyle = '#ddd3ba';
  ctx.beginPath();
  ctx.arc(600, 400, 175, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe7d2';
  ctx.beginPath();
  ctx.arc(600, 400, 162, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 127, 94, 0.25)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.arc(600, 400, 132, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Café Terrace deck, counter & bistro tables
  ctx.fillStyle = '#c89d72';
  roundRectPath(ctx, 90, 75, 310, 200, 18);
  ctx.fill();
  ctx.strokeStyle = '#9a6f47';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120, 76, 36, 0.2)';
  ctx.lineWidth = 1.2;
  for (let py = 95; py < 270; py += 18) {
    ctx.beginPath();
    ctx.moveTo(96, py);
    ctx.lineTo(394, py);
    ctx.stroke();
  }
  ctx.fillStyle = '#78350f';
  roundRectPath(ctx, 118, 95, 175, 52, 8);
  ctx.fill();
  const stripeW = 19.4;
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#fb7185' : '#fff1f2';
    ctx.fillRect(118 + i * stripeW, 95, stripeW, 24);
  }
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, 118, 95, 175, 52, 8);
  ctx.stroke();

  for (const t of [
    { x: 335, y: 175 },
    { x: 245, y: 225 },
  ]) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.arc(t.x, t.y + 4, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(t.x - 5, t.y - 3, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(t.x - 5, t.y - 3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sakura Park clearing & wooden bench
  ctx.fillStyle = 'rgba(187, 247, 208, 0.32)';
  roundRectPath(ctx, 800, 75, 310, 210, 24);
  ctx.fill();
  ctx.fillStyle = '#92400e';
  roundRectPath(ctx, 912, 165, 76, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#b45309';
  roundRectPath(ctx, 914, 160, 72, 7, 3);
  ctx.fill();

  // Sakura Petals forage cluster at (918, 122)
  ctx.fillStyle = 'rgba(244, 114, 182, 0.2)';
  ctx.beginPath();
  ctx.ellipse(918, 123, 21, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.ellipse(907, 125, 5.5, 2.8, -0.45, 0, Math.PI * 2);
  ctx.ellipse(929, 124, 5.2, 2.6, 0.5, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 7; i++) {
    const a = i * 0.92;
    const r = i === 0 ? 0 : 7 + (i % 3) * 3.2;
    ctx.fillStyle = i % 2 === 0 ? '#fbcfe8' : '#f472b6';
    ctx.beginPath();
    ctx.ellipse(
      918 + Math.cos(a) * r,
      122 + Math.sin(a) * r * 0.58,
      4.2,
      2.5,
      a,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Sakura Planter raised cedar box (54x28) at (1005, 235)
  drawCedarPlanterBox(ctx, 1005, 235, SAKURA_PLANTER_COLORS);

  // Campfire clearing, sitting logs, stone ring & crossed wood
  const fcx = 255;
  const fcy = 620;
  ctx.fillStyle = '#c4b59b';
  ctx.beginPath();
  ctx.arc(fcx, fcy, 98, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d6c8b0';
  ctx.beginPath();
  ctx.arc(fcx, fcy, 86, 0, Math.PI * 2);
  ctx.fill();

  for (const log of [
    { x: fcx - 64, y: fcy - 10, rot: -1.35 },
    { x: fcx + 64, y: fcy - 8, rot: 1.35 },
    { x: fcx, y: fcy + 64, rot: 0 },
  ]) {
    ctx.save();
    ctx.translate(log.x, log.y);
    ctx.rotate(log.rot);
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, -26, -8, 52, 16, 7);
    ctx.fill();
    ctx.fillStyle = '#a16207';
    roundRectPath(ctx, -23, -5, 46, 5, 3);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? '#64748b' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(fcx + Math.cos(angle) * 26, fcy + Math.sin(angle) * 26, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(fcx - 14, fcy - 10);
  ctx.lineTo(fcx + 14, fcy + 10);
  ctx.moveTo(fcx + 14, fcy - 10);
  ctx.lineTo(fcx - 14, fcy + 10);
  ctx.stroke();

  // Arcade Nook carpet & cabinet bodies
  ctx.fillStyle = '#312e81';
  roundRectPath(ctx, 800, 515, 310, 200, 18);
  ctx.fill();
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
  ctx.lineWidth = 1.5;
  for (let x = 835; x <= 1075; x += 48) {
    for (let y = 605; y <= 680; y += 38) {
      ctx.beginPath();
      ctx.moveTo(x, y - 10);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x, y + 10);
      ctx.lineTo(x - 12, y);
      ctx.closePath();
      ctx.stroke();
    }
  }
  for (const cab of [
    { x: 855, color: '#ec4899' },
    { x: 928, color: '#8b5cf6' },
    { x: 1001, color: '#06b6d4' },
  ]) {
    ctx.fillStyle = '#1e1b4b';
    roundRectPath(ctx, cab.x, 536, 56, 46, 7);
    ctx.fill();
    ctx.strokeStyle = cab.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(cab.x + 19, 574, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cab.x + 36, 574, 2.4, 0, Math.PI * 2);
    ctx.arc(cab.x + 43, 572, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central Fountain stone basin & water pool
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.beginPath();
  ctx.arc(600, 405, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(600, 400, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const waterGrad = ctx.createRadialGradient(590, 390, 8, 600, 400, 48);
  waterGrad.addColorStop(0, '#7dd3fc');
  waterGrad.addColorStop(1, '#0284c7');
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.arc(600, 400, 47, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(600, 400, 14, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlazaAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  // Café fairy lights
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = `rgba(254, 240, 138, ${0.65 + 0.35 * Math.sin(time * 0.005 + i)})`;
    ctx.beginPath();
    ctx.arc(132 + i * 24, 121, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Swaying Sakura trees
  for (const tree of [
    { x: 855, y: 145, r: 34 },
    { x: 1035, y: 135, r: 36 },
    { x: 1050, y: 245, r: 31 },
  ]) {
    const sway = Math.sin(time * 0.002 + tree.x) * 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(tree.x, tree.y + 16, tree.r * 0.9, tree.r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4226';
    roundRectPath(ctx, tree.x - 7, tree.y - 4, 14, 22, 4);
    ctx.fill();
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath();
    ctx.arc(tree.x + sway, tree.y - 14, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath();
    ctx.arc(tree.x - 10 + sway, tree.y - 20, tree.r * 0.65, 0, Math.PI * 2);
    ctx.arc(tree.x + 12 + sway, tree.y - 10, tree.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Campfire glow & flames
  const flicker = 0.85 + Math.sin(time * 0.015) * 0.15;
  const glowGrad = ctx.createRadialGradient(255, 620, 8, 255, 620, 95);
  glowGrad.addColorStop(0, `rgba(251, 146, 60, ${0.42 * flicker})`);
  glowGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(255, 620, 95, 0, Math.PI * 2);
  ctx.fill();

  const flameH = 22 + Math.sin(time * 0.018) * 4;
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.ellipse(255, 616, 13, flameH * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(255, 618, 7.5, flameH * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Arcade glowing screens
  const screens = [
    { x: 855, color: '#22d3ee' },
    { x: 928, color: '#4ade80' },
    { x: 1001, color: '#facc15' },
  ];
  screens.forEach((s, i) => {
    ctx.globalAlpha = 0.72 + 0.28 * Math.sin(time * 0.006 + i * 2);
    ctx.fillStyle = s.color;
    roundRectPath(ctx, s.x + 8, 544, 40, 22, 4);
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  // Fountain water ripples & center spout
  for (const r of [((time * 0.028) % 34) + 10, ((time * 0.028 + 17) % 34) + 10]) {
    ctx.strokeStyle = `rgba(224, 242, 254, ${Math.max(0, 1 - (r - 10) / 34) * 0.55})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(600, 400, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#bae6fd';
  ctx.beginPath();
  ctx.arc(600, 400, 5 + Math.sin(time * 0.009) * 2, 0, Math.PI * 2);
  ctx.fill();

  // Inviting golden coin glint ripple on the south rim of Sunbeam Fountain (600, 464)
  const wishCycle = (time * 0.00055) % 1;
  const wishRadius = 5 + wishCycle * 15;
  ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - wishCycle) * 0.65})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(600, 464, wishRadius, wishRadius * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();

  const coinGlint = 0.55 + 0.45 * Math.sin(time * 0.006);
  ctx.save();
  ctx.translate(600, 464);
  ctx.fillStyle = `rgba(254, 240, 138, ${0.42 * coinGlint})`;
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(250, 204, 21, ${0.7 + 0.3 * coinGlint})`;
  drawFourPointStarPath(ctx, 4.8 * (0.8 + 0.25 * coinGlint));
  ctx.fill();
  ctx.restore();

  // Subtle sparkling glints on Sakura Petals forage cluster (918, 122)
  for (let i = 0; i < 2; i++) {
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.0042 + i * 2.1));
    ctx.save();
    ctx.translate(912 + i * 13, 118 + i * 7);
    ctx.fillStyle = `rgba(255, 241, 242, ${0.75 * twinkle})`;
    drawFourPointStarPath(ctx, 3.6 * (0.7 + 0.35 * twinkle));
    ctx.fill();
    ctx.restore();
  }
}

// === ROOFTOP LOUNGE (STATIC + ANIMATED) ===

function drawRooftopStatic(ctx: CanvasRenderingContext2D): void {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  skyGrad.addColorStop(0, '#1e1b4b');
  skyGrad.addColorStop(0.5, '#1e293b');
  skyGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  ctx.fillStyle = '#334155';
  roundRectPath(ctx, 26, 26, WORLD_WIDTH - 52, WORLD_HEIGHT - 52, 24);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 60; x < WORLD_WIDTH - 40; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x, WORLD_HEIGHT - 30);
    ctx.stroke();
  }
  for (let y = 60; y < WORLD_HEIGHT - 40; y += 60) {
    ctx.beginPath();
    ctx.moveTo(30, y);
    ctx.lineTo(WORLD_WIDTH - 30, y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(99, 102, 241, 0.14)';
  roundRectPath(ctx, 540, 120, 120, 600, 20);
  ctx.fill();
  roundRectPath(ctx, 180, 330, 840, 110, 20);
  ctx.fill();

  // Reflection Pool base
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(600, 385, 56, 0, Math.PI * 2);
  ctx.fill();
  const poolGrad = ctx.createRadialGradient(592, 377, 6, 600, 385, 48);
  poolGrad.addColorStop(0, '#818cf8');
  poolGrad.addColorStop(0.7, '#312e81');
  poolGrad.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(600, 385, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(254, 249, 195, 0.78)';
  ctx.beginPath();
  ctx.arc(588, 375, 9, 0, Math.PI * 2);
  ctx.fill();

  // DJ Booth
  ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
  roundRectPath(ctx, 95, 90, 280, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#1e1b4b';
  roundRectPath(ctx, 130, 115, 175, 50, 10);
  ctx.fill();
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Skyline Sofas
  ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
  roundRectPath(ctx, 800, 90, 300, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#3b82f6';
  roundRectPath(ctx, 845, 110, 210, 46, 14);
  ctx.fill();
  ctx.fillStyle = '#60a5fa';
  for (const cx of [855, 922, 989]) {
    roundRectPath(ctx, cx, 118, cx === 989 ? 56 : 60, 28, 8);
    ctx.fill();
  }

  // Lantern Bar
  ctx.fillStyle = 'rgba(244, 114, 182, 0.14)';
  roundRectPath(ctx, 100, 510, 280, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#500724';
  roundRectPath(ctx, 130, 545, 165, 48, 10);
  ctx.fill();
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#fb7185';
    ctx.beginPath();
    ctx.arc(158 + i * 36, 568, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Telescope Deck
  ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
  roundRectPath(ctx, 820, 510, 280, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(985, 590, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.save();
  ctx.translate(985, 590);
  ctx.rotate(-0.55);
  ctx.fillStyle = '#eab308';
  roundRectPath(ctx, -18, -5, 38, 10, 4);
  ctx.fill();
  ctx.restore();
}

function drawRooftopAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  for (const s of ROOFTOP_STARS) {
    ctx.fillStyle = `rgba(224, 242, 254, ${0.4 + 0.6 * Math.abs(Math.sin(time * 0.002 + s.phase))})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const r1 = ((time * 0.022) % 32) + 8;
  ctx.strokeStyle = `rgba(199, 210, 254, ${Math.max(0, 1 - r1 / 40) * 0.65})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(600, 385, r1, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const h = 8 + Math.abs(Math.sin(time * 0.008 + i * 0.9)) * 20;
    ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#e879f9';
    ctx.fillRect(148 + i * 18, 152 - h, 10, h);
  }
}

// === COZY LIBRARY (STATIC + ANIMATED) ===

function drawLibraryStatic(ctx: CanvasRenderingContext2D): void {
  const floorGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  floorGrad.addColorStop(0, '#5c3d28');
  floorGrad.addColorStop(0.5, '#513523');
  floorGrad.addColorStop(1, '#472e1e');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  ctx.strokeStyle = 'rgba(30, 16, 8, 0.28)';
  ctx.lineWidth = 1.5;
  for (let y = 32; y < WORLD_HEIGHT - 24; y += 28) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(WORLD_WIDTH - 24, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#2d1a0f';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, WORLD_WIDTH - 24, WORLD_HEIGHT - 24);
  ctx.strokeStyle = '#7c4d2e';
  ctx.lineWidth = 5;
  ctx.strokeRect(23, 23, WORLD_WIDTH - 46, WORLD_HEIGHT - 46);

  // Reading rug
  ctx.fillStyle = '#881337';
  roundRectPath(ctx, 430, 265, 340, 260, 16);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 444, 279, 312, 232, 10);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.4)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 458, 293, 284, 204, 8);
  ctx.stroke();

  // Fireplace mantle
  ctx.fillStyle = '#475569';
  roundRectPath(ctx, 150, 88, 160, 48, 8);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, 185, 114, 90, 22, 6);
  ctx.fill();

  // Grand Stacks bookshelves
  const bookColors = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316'];
  for (const shelf of [
    { x: 785, y: 98, w: 130, h: 42 },
    { x: 960, y: 98, w: 130, h: 42 },
    { x: 865, y: 205, w: 155, h: 42 },
  ]) {
    ctx.fillStyle = '#3b2112';
    roundRectPath(ctx, shelf.x, shelf.y, shelf.w, shelf.h, 6);
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let bx = shelf.x + 8; bx < shelf.x + shelf.w - 12; bx += 11) {
      ctx.fillStyle = bookColors[(bx + shelf.y) % bookColors.length] ?? '#eab308';
      ctx.fillRect(bx, shelf.y + 8, 8, shelf.h - 16);
    }
  }

  // Study desks & banker's lamps
  for (const deskX of [155, 350]) {
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, deskX, 560, 130, 52, 8);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    roundRectPath(ctx, deskX + 20, 574, 38, 24, 3);
    ctx.fill();
    const lampGlow = ctx.createRadialGradient(deskX + 98, 582, 3, deskX + 98, 582, 36);
    lampGlow.addColorStop(0, 'rgba(74, 222, 128, 0.35)');
    lampGlow.addColorStop(1, 'rgba(74, 222, 128, 0)');
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(deskX + 98, 582, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#15803d';
    roundRectPath(ctx, deskX + 86, 574, 24, 14, 5);
    ctx.fill();
  }

  // Tea corner
  ctx.fillStyle = '#7c2d12';
  roundRectPath(ctx, 885, 558, 165, 50, 10);
  ctx.fill();
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(935, 582, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(985, 582, 6, 0, Math.PI * 2);
  ctx.arc(1012, 582, 6, 0, Math.PI * 2);
  ctx.fill();

  // Museum Display Case centered at (600, 175) — mahogany pedestal base 124x44 + lit vitrine
  ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
  roundRectPath(ctx, 536, 157, 128, 44, 9);
  ctx.fill();

  // Mahogany pedestal base
  ctx.fillStyle = '#4a2511';
  roundRectPath(ctx, 538, 153, 124, 44, 8);
  ctx.fill();
  ctx.fillStyle = '#633219';
  roundRectPath(ctx, 540, 155, 120, 38, 7);
  ctx.fill();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 538, 153, 124, 44, 8);
  ctx.stroke();

  // Deep velvet interior + softly lit cyan-amber glass vitrine
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, 546, 159, 108, 30, 5);
  ctx.fill();
  const vitrineGrad = ctx.createLinearGradient(546, 159, 654, 189);
  vitrineGrad.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
  vitrineGrad.addColorStop(0.5, 'rgba(224, 242, 254, 0.16)');
  vitrineGrad.addColorStop(1, 'rgba(251, 191, 36, 0.3)');
  ctx.fillStyle = vitrineGrad;
  roundRectPath(ctx, 546, 159, 108, 30, 5);
  ctx.fill();

  // Three tiny specimen pedestals inside the vitrine
  for (let i = 0; i < 3; i++) {
    const px = 568 + i * 32;
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, px - 9, 178, 18, 7, 2);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Miniature specimen gleam on each plinth
    ctx.fillStyle = i === 0 ? '#7dd3fc' : i === 1 ? '#fde047' : '#f9a8d4';
    ctx.beginPath();
    if (i === 0) {
      ctx.ellipse(px, 171, 6, 3.4, -0.15, 0, Math.PI * 2);
    } else if (i === 1) {
      ctx.arc(px, 171, 4.5, 0, Math.PI * 2);
    } else {
      ctx.ellipse(px, 171, 4.8, 3.8, 0.2, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // Subtle diagonal glass reflections & gold vitrine rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(553, 184);
  ctx.lineTo(564, 162);
  ctx.moveTo(604, 184);
  ctx.lineTo(615, 162);
  ctx.stroke();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.4;
  roundRectPath(ctx, 546, 159, 108, 30, 5);
  ctx.stroke();

  // Corner gold studs on mahogany frame
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(542, 157, 1.8, 0, Math.PI * 2);
  ctx.arc(658, 157, 1.8, 0, Math.PI * 2);
  ctx.arc(542, 193, 1.8, 0, Math.PI * 2);
  ctx.arc(658, 193, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

function drawLibraryAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  const flicker = 0.85 + Math.sin(time * 0.015) * 0.15;
  const hearthGlow = ctx.createRadialGradient(230, 145, 10, 230, 145, 155);
  hearthGlow.addColorStop(0, `rgba(251, 146, 60, ${0.35 * flicker})`);
  hearthGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = hearthGlow;
  ctx.beginPath();
  ctx.arc(230, 145, 155, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.ellipse(230, 128, 26, 9 + flicker * 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(230, 129, 14, 5 + flicker * 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

// === FOREGROUND AMBIENT EFFECTS ===

function drawSakuraPetals(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(251, 207, 232, 0.85)';
  for (const p of SAKURA_PETALS) {
    const px = 760 + ((p.x - 760 + time * p.speedX + Math.sin(time * 0.002 + p.phase) * 14) % 410);
    const py = 50 + ((p.y - 50 + time * p.speedY) % 290);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(time * 0.002 + p.phase);
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawRooftopStringLights(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(80, 60);
  ctx.quadraticCurveTo(600, 120, 1120, 60);
  ctx.moveTo(80, 740);
  ctx.quadraticCurveTo(600, 680, 1120, 740);
  ctx.stroke();

  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = 80 + t * 1040;
    const sag = Math.sin(t * Math.PI) * 32;
    ctx.fillStyle = `rgba(254, 240, 138, ${0.65 + 0.35 * Math.sin(time * 0.004 + i)})`;
    ctx.beginPath();
    ctx.arc(x, 60 + sag, 3.6, 0, Math.PI * 2);
    ctx.arc(x, 740 - sag, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLibraryMotes(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  for (const m of LIBRARY_MOTES) {
    const x = m.x + Math.sin(time * 0.0008 + m.phase) * 18;
    const y = m.y + Math.cos(time * 0.0006 + m.phase) * 14;
    ctx.fillStyle = `rgba(254, 243, 199, ${0.25 + 0.35 * Math.abs(Math.sin(time * 0.0018 + m.phase))})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// === HARBOR BOARDWALK ===

function drawHarborStatic(ctx: CanvasRenderingContext2D): void {
  const seaGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  seaGrad.addColorStop(0, '#0284c7');
  seaGrad.addColorStop(0.55, '#0369a1');
  seaGrad.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Main cedar boardwalk deck
  ctx.fillStyle = '#c89b6e';
  roundRectPath(ctx, 48, 56, WORLD_WIDTH - 76, 618, 22);
  ctx.fill();
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Plank lines
  ctx.strokeStyle = 'rgba(113, 63, 18, 0.22)';
  ctx.lineWidth = 1.4;
  for (let y = 78; y < 668; y += 22) {
    ctx.beginPath();
    ctx.moveTo(54, y);
    ctx.lineTo(WORLD_WIDTH - 34, y);
    ctx.stroke();
  }

  // Beacon Lighthouse tower (top-left)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  ctx.beginPath();
  ctx.arc(195, 171, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(195, 165, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(195, 165, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(195, 165, 18, 0, Math.PI * 2);
  ctx.fill();

  // Cargo crates
  ctx.fillStyle = '#92400e';
  roundRectPath(ctx, 760, 120, 140, 48, 8);
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Sunset Pier bench & golden Tide Bell
  ctx.fillStyle = '#78350f';
  roundRectPath(ctx, 207, 545, 76, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#a16207';
  roundRectPath(ctx, 209, 540, 72, 7, 3);
  ctx.fill();

  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(425, 555, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Two cozy wooden pier fishing cleats & mooring posts at (245, 660) and (560, 660)
  for (let i = 0; i < HARBOR_FISHING_SPOTS_X.length; i++) {
    const sx = HARBOR_FISHING_SPOTS_X[i]!;
    // Reinforced dock apron plank extending slightly toward water edge
    ctx.fillStyle = '#9a6539';
    roundRectPath(ctx, sx - 28, 650, 56, 26, 6);
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Twin weathered wooden pier posts
    for (let side = -1; side <= 1; side += 2) {
      const px = sx + side * 20;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.arc(px, 665, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(px, 662, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(px, 661, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center iron/wood mooring cleat & coiled rope accent
    ctx.fillStyle = '#334155';
    roundRectPath(ctx, sx - 10, 657, 20, 6, 3);
    ctx.fill();
    ctx.fillStyle = '#64748b';
    roundRectPath(ctx, sx - 5, 654, 10, 12, 3);
    ctx.fill();
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx + 10, 657, 4.5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawHarborAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  // Rotating lighthouse beacon beam
  ctx.save();
  ctx.translate(195, 165);
  ctx.rotate(time * 0.0008);
  const beam = ctx.createRadialGradient(0, 0, 16, 0, 0, 210);
  beam.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
  beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 210, -0.26, 0.26);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Sparkling ocean wave glints along south pier edge
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const wx = 110 + i * 115 + Math.sin(time * 0.002 + i) * 14;
    const wy = 720 + (i % 2) * 26;
    ctx.beginPath();
    ctx.moveTo(wx - 16, wy);
    ctx.quadraticCurveTo(wx, wy - 5, wx + 16, wy);
    ctx.stroke();
  }

  // Gentle inviting water ripple rings below the two Sunset Pier fishing spots
  for (let i = 0; i < HARBOR_FISHING_SPOTS_X.length; i++) {
    const rx = HARBOR_FISHING_SPOTS_X[i]!;
    const ry = 708;
    for (let ring = 0; ring < 2; ring++) {
      const cycle = (time * 0.00048 + i * 0.35 + ring * 0.5) % 1;
      const radX = 8 + cycle * 22;
      const radY = 4 + cycle * 10;
      ctx.strokeStyle = `rgba(224, 242, 254, ${(1 - cycle) * 0.6})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(rx, ry, radX, radY, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const glint = 0.45 + 0.55 * Math.sin(time * 0.004 + i * 1.7);
    ctx.fillStyle = `rgba(186, 230, 253, ${0.45 * glint})`;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// === LANTERN MARKET ===

function drawMarketStatic(ctx: CanvasRenderingContext2D): void {
  const cobbleGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  cobbleGrad.addColorStop(0, '#d6b892');
  cobbleGrad.addColorStop(1, '#bfa07a');
  ctx.fillStyle = cobbleGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Brick market border
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, WORLD_WIDTH - 22, WORLD_HEIGHT - 22);

  // Central stone medallion
  ctx.fillStyle = '#ead5b7';
  ctx.beginPath();
  ctx.arc(600, 400, 135, 0, Math.PI * 2);
  ctx.fill();

  // Two Artisan Stalls (west)
  for (const sy of [220, 465]) {
    ctx.fillStyle = '#78350f';
    roundRectPath(ctx, 145, sy, 150, 48, 8);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#ea580c' : '#ffedd5';
      ctx.fillRect(145 + i * 25, sy, 25, 22);
    }
  }

  // Six Pop-Up Vending Mats (east — RO street stall spots!)
  ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
  ctx.strokeStyle = 'rgba(154, 52, 18, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 2; col++) {
      roundRectPath(ctx, 810 + col * 125, 225 + row * 120, 96, 72, 12);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  // Town Notice Board (top-right)
  ctx.fillStyle = '#78350f';
  roundRectPath(ctx, 870, 115, 140, 38, 6);
  ctx.fill();
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(884, 122, 26, 20);
  ctx.fillRect(920, 124, 30, 18);
  ctx.fillRect(960, 121, 28, 22);

  // Central Lantern Tree & Bench
  ctx.fillStyle = '#713f12';
  ctx.beginPath();
  ctx.arc(600, 400, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#92400e';
  roundRectPath(ctx, 562, 470, 76, 16, 5);
  ctx.fill();
}

function drawMarketAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  // Glowing floating lanterns around Lantern Tree
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + time * 0.0004;
    const lx = 600 + Math.cos(angle) * 44;
    const ly = 400 + Math.sin(angle) * 44;
    const glow = 0.72 + 0.28 * Math.sin(time * 0.005 + i);
    ctx.fillStyle = `rgba(251, 146, 60, ${0.35 * glow})`;
    ctx.beginPath();
    ctx.arc(lx, ly, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(lx, ly, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawMarketStallCounter(
  ctx: CanvasRenderingContext2D,
  stall: MarketStallState,
  isHovered: boolean
): void {
  const { x, y } = stall;
  ctx.save();

  // Warm occupied mat rug base
  ctx.fillStyle = isHovered ? 'rgba(254, 240, 138, 0.16)' : 'rgba(180, 83, 9, 0.2)';
  roundRectPath(ctx, x - 48, y - 34, 96, 72, 12);
  ctx.fill();
  ctx.strokeStyle = isHovered ? '#fbbf24' : 'rgba(217, 119, 6, 0.65)';
  ctx.lineWidth = isHovered ? 2.5 : 1.5;
  ctx.stroke();

  // Soft counter drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  roundRectPath(ctx, x - 42, y + 9, 84, 22, 6);
  ctx.fill();

  // Walnut wooden booth counter
  ctx.fillStyle = '#78350f';
  roundRectPath(ctx, x - 42, y + 6, 84, 22, 6);
  ctx.fill();

  // Top wood plank highlight
  ctx.fillStyle = '#92400e';
  roundRectPath(ctx, x - 40, y + 8, 80, 7, 3);
  ctx.fill();

  // Warm amber wood trim
  ctx.strokeStyle = isHovered ? '#fbbf24' : '#d97706';
  ctx.lineWidth = 2;
  roundRectPath(ctx, x - 42, y + 6, 84, 22, 6);
  ctx.stroke();

  // Three tiny displayed goods pips on the counter
  for (let i = 0; i < 3; i++) {
    const px = x + (i - 1) * 22;
    const py = y + 16;
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.arc(px, py + 0.8, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = STALL_GOODS_COLORS[i]!;
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(px - 1, py - 1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

const stallSignWidthCache = new Map<string, number>();

export function drawMarketStallSign(
  ctx: CanvasRenderingContext2D,
  stall: MarketStallState,
  time: number,
  isHovered: boolean
): void {
  const bob = Math.sin(time * 0.004 + stall.x * 0.05) * 1;
  const label = `🏪 ${stall.title} · ${stall.listings.length}`;

  ctx.save();
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
  let signW = stallSignWidthCache.get(label);
  if (signW === undefined) {
    if (stallSignWidthCache.size > 64) stallSignWidthCache.clear();
    signW = Math.max(96, Math.ceil(ctx.measureText(label).width + 18));
    stallSignWidthCache.set(label, signW);
  }
  const signH = 24;
  const signX = stall.x - signW / 2;
  const signY = stall.y - 54 - signH / 2 + bob;
  const stemTop = signY + signH - 1;

  // Grounded drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  roundRectPath(ctx, signX, signY + 2.5, signW, signH, 7);
  ctx.fill();

  // Bright golden hover aura
  if (isHovered) {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 5;
    roundRectPath(ctx, signX - 1, signY - 1, signW + 2, signH + 2, 8);
    ctx.stroke();
  }

  // Pointer stem toward the stall
  ctx.fillStyle = isHovered ? '#fbbf24' : '#92400e';
  ctx.beginPath();
  ctx.moveTo(stall.x - 5.5, stemTop);
  ctx.lineTo(stall.x + 5.5, stemTop);
  ctx.lineTo(stall.x, stemTop + 6);
  ctx.closePath();
  ctx.fill();

  // Warm parchment sign plate
  ctx.fillStyle = isHovered ? '#fffbeb' : '#fef3c7';
  roundRectPath(ctx, signX, signY, signW, signH, 7);
  ctx.fill();

  ctx.strokeStyle = isHovered ? '#fbbf24' : '#92400e';
  ctx.lineWidth = isHovered ? 2.2 : 1.8;
  ctx.stroke();

  // Seamless parchment inner pointer fill
  ctx.fillStyle = isHovered ? '#fffbeb' : '#fef3c7';
  ctx.beginPath();
  ctx.moveTo(stall.x - 3.6, stemTop - 1);
  ctx.lineTo(stall.x + 3.6, stemTop - 1);
  ctx.lineTo(stall.x, stemTop + 3.8);
  ctx.closePath();
  ctx.fill();

  // Subtle top bevel highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(signX + 7, signY + 2);
  ctx.lineTo(signX + signW - 7, signY + 2);
  ctx.stroke();

  // Crisp bold shop title & listing count
  ctx.fillStyle = '#451a03';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, stall.x, signY + signH / 2 + 0.5);

  ctx.restore();
}

// === WHISPERING MEADOW ===

function drawMeadowStatic(ctx: CanvasRenderingContext2D): void {
  const grad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  grad.addColorStop(0, '#65a30d');
  grad.addColorStop(0.6, '#4d7c0f');
  grad.addColorStop(1, '#3f6212');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  ctx.strokeStyle = '#365314';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, WORLD_WIDTH - 22, WORLD_HEIGHT - 22);

  // Winding dirt path
  ctx.strokeStyle = '#d6c39c';
  ctx.lineCap = 'round';
  ctx.lineWidth = 54;
  ctx.beginPath();
  ctx.moveTo(52, 400);
  ctx.quadraticCurveTo(420, 370, 760, 420);
  ctx.quadraticCurveTo(880, 450, 910, 310);
  ctx.stroke();

  // Checkered Picnic Blanket (top-left)
  ctx.fillStyle = '#fff1f2';
  roundRectPath(ctx, 276, 208, 128, 92, 10);
  ctx.fill();
  ctx.fillStyle = '#fb7185';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      if ((r + c) % 2 === 0) {
        ctx.fillRect(280 + c * 20, 212 + r * 21, 20, 21);
      }
    }
  }

  // Meadow Pond (bottom-left)
  const pond = ctx.createRadialGradient(330, 570, 10, 340, 580, 58);
  pond.addColorStop(0, '#7dd3fc');
  pond.addColorStop(1, '#0284c7');
  ctx.fillStyle = pond;
  ctx.beginPath();
  ctx.arc(340, 580, 56, 0, Math.PI * 2);
  ctx.fill();

  // Boulder
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.arc(1010, 560, 34, 0, Math.PI * 2);
  ctx.fill();

  // Scattered wildflowers
  const flowerColors = ['#fef08a', '#fbcfe8', '#e0f2fe', '#fed7aa'];
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = flowerColors[i % flowerColors.length]!;
    ctx.beginPath();
    ctx.arc(90 + ((i * 97) % 1020), 80 + ((i * 67) % 640), 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Meadow Planter raised cedar box with wildflowers at (245, 185)
  drawCedarPlanterBox(ctx, 245, 185, MEADOW_PLANTER_COLORS);

  // Glowing Wildflower Patch forage cluster at (720, 565)
  ctx.fillStyle = 'rgba(190, 242, 100, 0.34)';
  ctx.beginPath();
  ctx.ellipse(720, 566, 28, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3f6212';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(
      720 + Math.cos(a) * 12,
      566 + Math.sin(a) * 7,
      7.5,
      4.2,
      a,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  const patchColors = ['#fef08a', '#fbcfe8', '#7dd3fc', '#fde047', '#c084fc', '#fed7aa'];
  for (let i = 0; i < patchColors.length; i++) {
    const a = i * 1.05 + 0.3;
    const r = i === 0 ? 3 : 11 + (i % 2) * 5;
    const fx = 720 + Math.cos(a) * r;
    const fy = 564 + Math.sin(a) * r * 0.62;
    ctx.fillStyle = patchColors[i]!;
    ctx.beginPath();
    ctx.arc(fx, fy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(fx, fy, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tiny dewdrop shroom accent on edge of patch
  ctx.fillStyle = '#fef3c7';
  roundRectPath(ctx, 732, 568, 4, 6, 1.5);
  ctx.fill();
  ctx.fillStyle = '#fb7185';
  ctx.beginPath();
  ctx.arc(734, 568, 5, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#fff1f2';
  ctx.beginPath();
  ctx.arc(732.5, 566, 1.1, 0, Math.PI * 2);
  ctx.arc(736, 566.5, 1, 0, Math.PI * 2);
  ctx.fill();
}

function drawMeadowAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  // Swaying Ancient Willow canopy
  const sway = Math.sin(time * 0.0018) * 3;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  ctx.beginPath();
  ctx.ellipse(910, 240, 62, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5c4033';
  roundRectPath(ctx, 896, 202, 28, 38, 8);
  ctx.fill();
  ctx.fillStyle = '#84cc16';
  ctx.beginPath();
  ctx.arc(910 + sway, 190, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#bef264';
  ctx.beginPath();
  ctx.arc(890 + sway, 180, 34, 0, Math.PI * 2);
  ctx.arc(932 + sway, 194, 30, 0, Math.PI * 2);
  ctx.fill();

  // Gentle firefly glow & sparkles over Wildflower Patch (720, 565)
  const glowPulse = 0.55 + 0.45 * Math.sin(time * 0.004);
  ctx.fillStyle = `rgba(254, 240, 138, ${0.14 * glowPulse})`;
  ctx.beginPath();
  ctx.ellipse(720, 565, 30, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 2; i++) {
    const fx = 712 + i * 16 + Math.sin(time * 0.0028 + i * 2.4) * 6;
    const fy = 556 + i * 8 + Math.cos(time * 0.0032 + i * 1.9) * 4;
    const alpha = 0.45 + 0.55 * Math.abs(Math.sin(time * 0.005 + i * 2.2));
    ctx.fillStyle = `rgba(254, 240, 138, ${0.35 * alpha})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(254, 249, 195, ${alpha})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

// === LANTERN GROVE (CO-OP ADVENTURE GLADE) ===

function drawLanternGroveStatic(ctx: CanvasRenderingContext2D): void {
  syncGroveLayout();
  const { width: W, height: H } = getRoomSize('lantern-grove');
  // Deep mossy emerald glade backdrop
  const gladeGrad = ctx.createLinearGradient(0, 0, W, H);
  gladeGrad.addColorStop(0, '#133a2c');
  gladeGrad.addColorStop(0.55, '#0f2f24');
  gladeGrad.addColorStop(1, '#0a221a');
  ctx.fillStyle = gladeGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle dappled moss patches across the forest floor (pattern repeats per 1200px)
  ctx.fillStyle = 'rgba(52, 211, 153, 0.06)';
  for (let ox = 0; ox < W; ox += WORLD_WIDTH) {
    for (let i = 0; i < 24; i++) {
      const mx = ox + 80 + ((i * 137) % 1040);
      const my = 80 + ((i * 89) % 640);
      ctx.beginPath();
      ctx.ellipse(mx, my, 46 + (i % 4) * 14, 28 + (i % 3) * 10, (i % 5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Deep forest canopy border frame
  ctx.strokeStyle = '#061a14';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.strokeStyle = '#144935';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // East glades: Glowcap Hollow & Elder Thicket
  ctx.fillStyle = 'rgba(167, 139, 250, 0.08)';
  ctx.beginPath();
  ctx.ellipse(1510, 300, 170, 108, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(244, 114, 182, 0.07)';
  ctx.beginPath();
  ctx.ellipse(2030, 530, 200, 120, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft glade clearings (Wisp Hollow, Bramble Patch, Stag Clearing)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.07)';
  ctx.beginPath();
  ctx.ellipse(305, 325, 138, 92, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(74, 222, 128, 0.08)';
  ctx.beginPath();
  ctx.ellipse(895, 325, 138, 92, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stag Clearing ancient mossy stone arena ring
  ctx.fillStyle = 'rgba(251, 191, 36, 0.06)';
  ctx.beginPath();
  ctx.arc(600, 535, 165, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(600, 535, 146, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.16)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(600, 535, 76, 0, Math.PI * 2);
  ctx.stroke();

  // Stepping stone trails from northern portal to all 3 clearings
  const trails: readonly (readonly [number, number, number, number])[] = [
    // North entry spine: (600, 86) -> (600, 410)
    [600, 102, 18, 11],
    [594, 140, 16, 10],
    [605, 178, 19, 12],
    [598, 218, 17, 11],
    [604, 260, 18, 11],
    [596, 304, 16, 10],
    [602, 348, 19, 12],
    [599, 392, 18, 11],
    // West trail toward Wisp Hollow
    [546, 224, 16, 10],
    [496, 250, 15, 10],
    [454, 288, 16, 10],
    [402, 314, 17, 11],
    [352, 324, 16, 10],
    // East trail toward Bramble Patch
    [654, 224, 16, 10],
    [704, 250, 15, 10],
    [746, 288, 16, 10],
    [798, 314, 17, 11],
    [848, 324, 16, 10],
    // East trail: Bramble Patch -> Glowcap Hollow -> Elder Thicket -> Elder Waystone
    [1150, 360, 16, 10],
    [1200, 340, 17, 11],
    [1252, 326, 16, 10],
    [1304, 318, 18, 11],
    [1700, 352, 16, 10],
    [1750, 384, 17, 11],
    [1798, 420, 16, 10],
    [1846, 452, 18, 11],
    [2140, 470, 16, 10],
    [2176, 420, 17, 11],
    [2204, 368, 16, 10],
    [2226, 314, 18, 11],
    [2238, 262, 16, 10],
  ];
  for (let i = 0; i < trails.length; i++) {
    const [sx, sy, rx, ry] = trails[i]!;
    ctx.fillStyle = 'rgba(6, 26, 20, 0.35)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i % 2 === 0 ? '#4b665c' : '#577368';
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, (i % 3 - 1) * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Waystone landmarks (Grove Waystone, Elder Waystone)
  for (let i = 0; i < GROVE_WAYSTONES.length; i++) {
    const { x, y } = GROVE_WAYSTONES[i]!;
    ctx.fillStyle = 'rgba(6, 26, 20, 0.38)';
    ctx.beginPath();
    ctx.ellipse(x, y + 9, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#475569';
    roundRectPath(ctx, x - 12, y - 19, 24, 28, 7);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(x, y - 7, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Four carved mossy stone lantern pillars around obstacles
  for (let i = 0; i < LANTERN_GROVE_PILLARS.length; i++) {
    const p = LANTERN_GROVE_PILLARS[i]!;
    // Ground shadow
    ctx.fillStyle = 'rgba(6, 26, 20, 0.42)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 6, p.r + 3, p.r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mossy stone pedestal
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Moss rim accents
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(p.x - p.r * 0.45, p.y + p.r * 0.35, 6.5, 0, Math.PI * 2);
    ctx.arc(p.x + p.r * 0.42, p.y - p.r * 0.38, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Inner stone lantern housing & warm amber glass core
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(p.x - 1.5, p.y - 1.5, p.r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scattered little forest ferns & glowing moss pebbles near perimeter
  for (let ox = 0; ox < W; ox += WORLD_WIDTH) {
    for (let i = 0; i < 28; i++) {
      const fx = 65 + ((i * 107) % 1070);
      const fy = 68 + ((i * 71) % 664);
      if (fx > 220 && fx < 980 && fy > 160 && fy < 660) continue;
      ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#166534';
      ctx.beginPath();
      ctx.ellipse(ox + fx, fy, 9, 4.5, (i % 6) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawLanternGroveAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  syncGroveLayout();
  // Warm flickering lantern glow halos around the 4 stone pillars
  for (let i = 0; i < LANTERN_GROVE_PILLARS.length; i++) {
    const p = LANTERN_GROVE_PILLARS[i]!;
    const pulse = 0.78 + 0.22 * Math.sin(time * 0.0048 + i * 1.6);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.14 * pulse})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(254, 240, 138, ${0.24 * pulse})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft pulsing Waystone rune glow
  const runePulse = 0.65 + 0.35 * Math.sin(time * 0.005);
  ctx.fillStyle = `rgba(52, 211, 153, ${0.26 * runePulse})`;
  for (let i = 0; i < GROVE_WAYSTONES.length; i++) {
    const w = GROVE_WAYSTONES[i]!;
    ctx.beginPath();
    ctx.arc(w.x, w.y - 7, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting golden & emerald firefly glow motes (field repeats per 1200px)
  const roomW = getRoomSize('lantern-grove').width;
  for (let ox = 0; ox < roomW; ox += WORLD_WIDTH)
  for (let i = 0; i < GROVE_FIREFLIES.length; i++) {
    const f = GROVE_FIREFLIES[i]!;
    const fx = ox + f.x + Math.sin(time * f.speed + f.phase) * f.driftX;
    const fy = f.y + Math.cos(time * f.speed * 0.85 + f.phase) * f.driftY;
    const glow = 0.3 + 0.7 * Math.abs(Math.sin(time * 0.0032 + f.phase));

    ctx.fillStyle = f.warm
      ? `rgba(253, 224, 71, ${0.22 * glow})`
      : `rgba(110, 231, 183, ${0.22 * glow})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 6.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = f.warm
      ? `rgba(254, 249, 195, ${0.9 * glow})`
      : `rgba(167, 243, 208, ${0.9 * glow})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

// === SUNKEN LANTERN CRYPT (TIER 2 INSTANCED DUNGEON) ===

/** Crypt floor and walls (#167): any room size; decorations repeat per 1200x800 cell like Lantern Grove. */
function drawCryptShell(ctx: CanvasRenderingContext2D, W = WORLD_WIDTH, H = WORLD_HEIGHT): void {
  // Deep mossy slate crypt backdrop
  const floorGrad = ctx.createLinearGradient(0, 0, 0, H);
  floorGrad.addColorStop(0, '#0c1526');
  floorGrad.addColorStop(0.5, '#111c30');
  floorGrad.addColorStop(1, '#09101d');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 0, W, H);

  // Carved stone flagstone tile grid
  const tile = 56;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1.4;
  for (let x = 32; x < W - 24; x += tile) {
    ctx.beginPath();
    ctx.moveTo(x, 28);
    ctx.lineTo(x, H - 28);
    ctx.stroke();
  }
  for (let y = 32; y < H - 24; y += tile) {
    ctx.beginPath();
    ctx.moveTo(28, y);
    ctx.lineTo(W - 28, y);
    ctx.stroke();
  }

  // Subtle shaded slate tiles & mossy crevices
  for (let ox = 0; ox < W; ox += WORLD_WIDTH) {
    for (let oy = 0; oy < H; oy += WORLD_HEIGHT) {
      for (let i = 0; i < 36; i++) {
        const tx = ox + 32 + ((i * 3) % 19) * tile;
        const ty = oy + 32 + ((i * 5) % 12) * tile;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(30, 41, 59, 0.34)' : 'rgba(15, 23, 42, 0.28)';
        ctx.fillRect(tx + 2, ty + 2, tile - 4, tile - 4);
      }
      for (let i = 0; i < 24; i++) {
        const mx = ox + 68 + ((i * 127) % 1060);
        const my = oy + 72 + ((i * 83) % 656);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(16, 185, 129, 0.07)' : 'rgba(20, 83, 45, 0.14)';
        ctx.beginPath();
        ctx.ellipse(mx, my, 24 + (i % 4) * 10, 14 + (i % 3) * 6, (i % 5) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Heavy ancient crypt perimeter walls & cyan rune border engravings
  ctx.strokeStyle = '#060a14';
  ctx.lineWidth = 26;
  ctx.strokeRect(13, 13, W - 26, H - 26);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  ctx.strokeRect(26, 26, W - 52, H - 52);

  // Ancient cyan rune border engravings along all 4 walls
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
  for (let x = 90; x <= W - 90; x += 68) {
    ctx.fillRect(x - 6, 28, 12, 3);
    ctx.fillRect(x - 2, 25, 4, 9);
    ctx.fillRect(x - 6, H - 31, 12, 3);
    ctx.fillRect(x - 2, H - 34, 4, 9);
  }
  for (let y = 96; y <= H - 96; y += 68) {
    ctx.fillRect(28, y - 6, 3, 12);
    ctx.fillRect(25, y - 2, 9, 4);
    ctx.fillRect(W - 31, y - 6, 3, 12);
    ctx.fillRect(W - 34, y - 2, 9, 4);
  }
}

function drawCryptPillar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = 'rgba(2, 6, 23, 0.54)';
  ctx.beginPath();
  ctx.ellipse(x, y + 7, r + 4, r * 0.74, 0, 0, Math.PI * 2);
  ctx.fill();

  // Octagonal carved stone column base
  drawOctagonPath(ctx, x, y, r);
  ctx.fillStyle = '#334155';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Moss accent patch
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(x - r * 0.42, y + r * 0.34, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Inner engraved cap & cyan lantern crystal socket
  drawOctagonPath(ctx, x, y, r * 0.58);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(x - 1, y - 1, r * 0.12, 0, Math.PI * 2);
  ctx.fill();
}

function drawSunkenCryptStatic(ctx: CanvasRenderingContext2D): void {
  drawCryptShell(ctx);

  // Glowing northern sanctuary alcove (Campfire Checkpoint zone: 470..730, 88..208)
  ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
  roundRectPath(ctx, 466, 84, 268, 126, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.32)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(30, 41, 59, 0.56)';
  roundRectPath(ctx, 480, 96, 240, 102, 12);
  ctx.fill();

  // Central ceremonial stone runner from sanctuary to Rune Hall & Warden Sanctum
  ctx.fillStyle = 'rgba(30, 41, 59, 0.52)';
  roundRectPath(ctx, 558, 210, 84, 275, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Rune Hall wing walkways toward West Rune (360, 420) & East Rune (840, 420)
  ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
  roundRectPath(ctx, 310, 388, 580, 64, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Static carved conduit channels connecting switches to Warden Sanctum (600, 560)
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.72)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(360, 420);
  ctx.lineTo(360, 520);
  ctx.lineTo(520, 560);
  ctx.moveTo(840, 420);
  ctx.lineTo(840, 520);
  ctx.lineTo(680, 560);
  ctx.stroke();

  // Warden Sanctum sunken stone boss arena circle (centered around 600, 565)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
  ctx.beginPath();
  ctx.arc(600, 565, 162, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.26)';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(129, 140, 248, 0.24)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(600, 565, 132, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(600, 565, 76, 0, Math.PI * 2);
  ctx.stroke();

  // 4 carved stone crypt pillars at exact obstacle coordinates
  for (let i = 0; i < SUNKEN_CRYPT_PILLARS.length; i++) {
    const p = SUNKEN_CRYPT_PILLARS[i]!;
    drawCryptPillar(ctx, p.x, p.y, p.r);
  }
}

function drawSunkenCryptAnimated(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const pulse = 0.72 + 0.28 * Math.sin(time * 0.0045);

  // Subtle warm breathing glow inside the northern sanctuary alcove
  ctx.fillStyle = `rgba(251, 191, 36, ${0.06 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(600, 148, 128, 52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated cyan rune glow halos around the 4 carved pillars
  for (let i = 0; i < SUNKEN_CRYPT_PILLARS.length; i++) {
    const p = SUNKEN_CRYPT_PILLARS[i]!;
    const pPulse = 0.72 + 0.28 * Math.sin(time * 0.0048 + i * 1.5);
    ctx.fillStyle = `rgba(56, 189, 248, ${0.14 * pPulse})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting subterranean cyan & indigo spirit motes
  for (let i = 0; i < CRYPT_MOTES.length; i++) {
    const m = CRYPT_MOTES[i]!;
    const mx = m.x + Math.sin(time * m.speed + m.phase) * m.driftX;
    const my = m.y + Math.cos(time * m.speed * 0.8 + m.phase) * m.driftY;
    const glow = 0.28 + 0.72 * Math.abs(Math.sin(time * 0.003 + m.phase));

    ctx.fillStyle = m.cyan
      ? `rgba(56, 189, 248, ${0.2 * glow})`
      : `rgba(129, 140, 248, ${0.2 * glow})`;
    ctx.beginPath();
    ctx.arc(mx, my, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = m.cyan
      ? `rgba(224, 242, 254, ${0.82 * glow})`
      : `rgba(199, 210, 254, ${0.82 * glow})`;
    ctx.beginPath();
    ctx.arc(mx, my, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

// === CRYPT RUN ARENAS (#126): one shell, layout from RoomDefinition data ===

/** Circles this big are rune wells, not pillars. */
const RUNE_WELL_MIN_RADIUS = 50;

function drawRubbleBlock(ctx: CanvasRenderingContext2D, o: { x: number; y: number; width: number; height: number }): void {
  ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
  roundRectPath(ctx, o.x + 3, o.y + 7, o.width, o.height, 6);
  ctx.fill();
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, o.x, o.y, o.width, o.height, 6);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Broken block seams and moss
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let bx = o.x + 34; bx < o.x + o.width - 10; bx += 46) {
    ctx.moveTo(bx, o.y + 3);
    ctx.lineTo(bx - 6, o.y + o.height - 3);
  }
  ctx.stroke();
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(o.x + 14, o.y + o.height - 8, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawRuneWell(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(x, y, r + 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 3;
  ctx.stroke();
  const well = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
  well.addColorStop(0, '#4c1d95');
  well.addColorStop(1, '#020617');
  ctx.fillStyle = well;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(167, 139, 250, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(x, y, r + 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawCryptArenaStatic(ctx: CanvasRenderingContext2D, def: RoomDefinition): void {
  drawCryptShell(ctx, def.width ?? WORLD_WIDTH, def.height ?? WORLD_HEIGHT);
  drawArenaZonesAndRug(ctx, def);
  for (const o of def.obstacles) {
    if (o.kind === 'rect') drawRubbleBlock(ctx, o);
    else if (o.radius >= RUNE_WELL_MIN_RADIUS) drawRuneWell(ctx, o.x, o.y, o.radius);
    else drawCryptPillar(ctx, o.x, o.y, o.radius);
  }
}

/** Rooms made in the map editor (#251) have no hand-drawn art: backdrop, zones and colliders from the map itself. */
function drawEditorRoomStatic(ctx: CanvasRenderingContext2D, def: RoomDefinition): void {
  const w = def.width ?? WORLD_WIDTH;
  const h = def.height ?? WORLD_HEIGHT;
  ctx.fillStyle = def.backdropColor;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = def.accentColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(WORLD_PADDING / 2, WORLD_PADDING / 2, w - WORLD_PADDING, h - WORLD_PADDING);
  for (const z of def.zones) {
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = z.accent;
    roundRectPath(ctx, z.x, z.y, z.width, z.height, 12);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = 'rgba(2, 6, 23, 0.6)';
  // Decor draws its own body over its collider
  const decorIds = new Set(def.decor?.map((d) => d.id));
  for (const o of def.obstacles) {
    if (decorIds.has(o.id)) continue;
    if (o.kind === 'rect') roundRectPath(ctx, o.x, o.y, o.width, o.height, 6);
    else {
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.radius, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

/** Sanctum run arenas (#133): starlit shell; small circles are floating obelisks, big ones wells, rects obsidian slabs. */
function drawSanctumArenaStatic(ctx: CanvasRenderingContext2D, def: RoomDefinition): void {
  drawSanctumShell(ctx, def.width ?? WORLD_WIDTH, def.height ?? WORLD_HEIGHT);
  drawArenaZonesAndRug(ctx, def);
  for (const o of def.obstacles) {
    if (o.kind === 'rect') {
      ctx.fillStyle = 'rgba(5, 2, 12, 0.55)';
      roundRectPath(ctx, o.x + 3, o.y + 7, o.width, o.height, 6);
      ctx.fill();
      ctx.fillStyle = '#1e1033';
      roundRectPath(ctx, o.x, o.y, o.width, o.height, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.4)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (o.radius >= RUNE_WELL_MIN_RADIUS) drawRuneWell(ctx, o.x, o.y, o.radius);
    else drawObeliskPedestal(ctx, o.x, o.y, o.radius);
  }
}

function drawSanctumArenaAnimated(ctx: CanvasRenderingContext2D, time: number, def: RoomDefinition): void {
  const obstacles = def.obstacles;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i]!;
    if (o.kind === 'circle' && o.radius < RUNE_WELL_MIN_RADIUS) drawFloatingObelisk(ctx, o.x, o.y, o.radius, i, time);
  }
  for (let i = 0; i < CRYPT_MOTES.length; i++) {
    const m = CRYPT_MOTES[i]!;
    const glow = 0.28 + 0.72 * Math.abs(Math.sin(time * 0.003 + m.phase));
    ctx.fillStyle = m.cyan ? `rgba(254, 240, 138, ${0.7 * glow})` : `rgba(233, 213, 255, ${0.7 * glow})`;
    ctx.beginPath();
    ctx.arc(m.x + Math.sin(time * m.speed + m.phase) * m.driftX, m.y + Math.cos(time * m.speed * 0.8 + m.phase) * m.driftY, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawArenaZonesAndRug(ctx: CanvasRenderingContext2D, def: RoomDefinition): void {
  for (const z of def.zones) {
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = z.accent;
    roundRectPath(ctx, z.x, z.y, z.width, z.height, 16);
    ctx.fill();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = z.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const spot = def.arena?.merchantSpot;
  if (spot) {
    // Merchant rug (#128 puts the stall here)
    ctx.fillStyle = 'rgba(180, 83, 9, 0.35)';
    ctx.beginPath();
    ctx.ellipse(spot.x, spot.y + 6, 46, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawCryptArenaAnimated(ctx: CanvasRenderingContext2D, time: number, def: RoomDefinition): void {
  const obstacles = def.obstacles;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i]!;
    if (o.kind !== 'circle') continue;
    const pulse = 0.72 + 0.28 * Math.sin(time * 0.0048 + i * 1.5);
    if (o.radius >= RUNE_WELL_MIN_RADIUS) {
      ctx.strokeStyle = `rgba(196, 181, 253, ${0.35 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.radius * 0.7, time * 0.0012, time * 0.0012 + Math.PI * 1.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(56, 189, 248, ${0.14 * pulse})`;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.radius + 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < CRYPT_MOTES.length; i++) {
    const m = CRYPT_MOTES[i]!;
    const glow = 0.28 + 0.72 * Math.abs(Math.sin(time * 0.003 + m.phase));
    ctx.fillStyle = m.cyan ? `rgba(224, 242, 254, ${0.7 * glow})` : `rgba(199, 210, 254, ${0.7 * glow})`;
    ctx.beginPath();
    ctx.arc(
      m.x + Math.sin(time * m.speed + m.phase) * m.driftX,
      m.y + Math.cos(time * m.speed * 0.8 + m.phase) * m.driftY,
      1.8,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
}

/** Room event plates and braziers (#159). Unlit braziers flash in their order while the cycle replays. */
function drawEventMarkers(
  ctx: CanvasRenderingContext2D,
  time: number,
  markers: readonly { kind: 'plate' | 'brazier'; x: number; y: number; r: number; lit: boolean; order: number }[],
  cycleAt: number | null
): void {
  const step = Math.max(100, COMBAT_TUNING.dungeonRun.roomEvents.brazierFlashStepMs);
  let braziers = 0;
  for (let i = 0; i < markers.length; i++) if (markers[i]!.kind === 'brazier') braziers++;
  const period = (braziers + 2) * step;
  const phase = cycleAt === null ? -1 : (serverNow() - cycleAt) % period;
  const flashOrder = phase >= 0 && phase < braziers * step ? Math.floor(phase / step) : -1;
  const pulse = 0.65 + 0.35 * Math.sin(time * 0.006);
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i]!;
    if (m.kind === 'plate') {
      ctx.fillStyle = m.lit ? 'rgba(52, 211, 153, 0.28)' : 'rgba(15, 23, 42, 0.6)';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = m.lit ? '#34d399' : `rgba(251, 191, 36, ${0.55 + 0.4 * pulse})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      // Rune diamond in the middle
      const d = m.r * 0.38;
      ctx.fillStyle = m.lit ? '#a7f3d0' : 'rgba(251, 191, 36, 0.7)';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y - d);
      ctx.lineTo(m.x + d, m.y);
      ctx.lineTo(m.x, m.y + d);
      ctx.lineTo(m.x - d, m.y);
      ctx.closePath();
      ctx.fill();
      continue;
    }
    const flashing = !m.lit && m.order === flashOrder;
    // Stone bowl
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(m.x, m.y + m.r * 0.55, m.r * 0.9, m.r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(m.x, m.y + m.r * 0.15, m.r * 0.75, m.r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flashing ? '#fef3c7' : '#64748b';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Flame: tall when lit, a burst while flashing, an ember otherwise
    const h = m.lit ? m.r * 1.15 : flashing ? m.r * 1.4 : m.r * 0.35;
    const flick = Math.sin(time * 0.02 + i) * m.r * 0.08;
    ctx.fillStyle = flashing ? 'rgba(254, 243, 199, 0.45)' : m.lit ? 'rgba(251, 146, 60, 0.3)' : 'rgba(251, 146, 60, 0.12)';
    ctx.beginPath();
    ctx.arc(m.x, m.y - h * 0.4, h * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = flashing ? '#fef9c3' : m.lit ? '#fb923c' : '#9a3412';
    ctx.beginPath();
    ctx.moveTo(m.x - m.r * 0.35, m.y);
    ctx.quadraticCurveTo(m.x + flick, m.y - h * 1.6, m.x + m.r * 0.35, m.y);
    ctx.closePath();
    ctx.fill();
  }
}

// Door plate text, built once so the frame loop does not allocate (#164)
const DOOR_LABEL = Object.fromEntries(ROOM_KINDS.map((k) => [k, `${NODE_KIND_ICONS[k]} ${NODE_KIND_LABELS[k]}`])) as Record<RoomKind, string>;
const COUNT_TEXT = Array.from({ length: 9 }, (_, n) => Array.from({ length: 9 }, (_, d) => `${n}/${d}`));
const VOTE_TEXT = Array.from({ length: 61 }, (_, s) => `0:${String(s).padStart(2, '0')}`);

/** Floor plate in front of each open door: node icon + word, the player count in a party, the vote countdown. */
function drawDoorPlates(
  ctx: CanvasRenderingContext2D,
  time: number,
  gates: readonly RectObstacle[],
  doors: readonly RunDoor[],
  need: number,
  voteEndsAt: number | null
): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < doors.length && i < gates.length; i++) {
    const g = gates[i]!;
    const door = doors[i]!;
    const px = g.x - 74;
    ctx.fillStyle = `rgba(52, 211, 153, ${0.1 + 0.08 * pulse + (door.count > 0 ? 0.12 : 0)})`;
    roundRectPath(ctx, px, g.y, 74, g.height, 12);
    ctx.fill();
    ctx.strokeStyle = `rgba(110, 231, 183, ${0.55 + 0.3 * pulse})`;
    ctx.lineWidth = 2.4;
    ctx.setLineDash(DOOR_DASH);
    ctx.stroke();
    ctx.setLineDash([]);
    const cy = g.y + g.height / 2;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    roundRectPath(ctx, px - 22, cy - 13, 96, 26, 13);
    ctx.fill();
    ctx.font = '700 12px "Segoe UI Emoji", system-ui, sans-serif';
    ctx.fillStyle = '#ecfdf5';
    ctx.fillText(DOOR_LABEL[door.kind], px + 26, cy);
    if (need > 1) {
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.fillStyle = door.count > 0 ? '#6ee7b7' : '#94a3b8';
      ctx.fillText(COUNT_TEXT[Math.min(8, door.count)]![Math.min(8, need)]!, px + 26, cy + 24);
    }
  }
  if (voteEndsAt !== null && gates.length > 0) {
    const left = Math.max(0, Math.min(60, Math.ceil((voteEndsAt - serverNow()) / 1000)));
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillStyle = '#fde68a';
    const g0 = gates[0]!;
    const g1 = gates[Math.min(1, gates.length - 1)]!;
    ctx.fillText(VOTE_TEXT[left]!, g0.x - 37, (g0.y + g0.height + g1.y) / 2);
  }
  ctx.restore();
}
const DOOR_DASH = [9, 7];

// === ECLIPSE SANCTUM (TIER 3 STARLIT HARD MODE ARENA) ===

/** Sanctum sky and frame (#167): any room size; the starfield repeats per 1200x800 cell. */
function drawSanctumShell(ctx: CanvasRenderingContext2D, W = WORLD_WIDTH, H = WORLD_HEIGHT): void {
  // Deep twilight starlit obsidian backdrop
  const skyGrad = ctx.createRadialGradient(W / 2, H / 2 + 70, 60, W / 2, H / 2 + 30, Math.max(W, H) * 0.55);
  skyGrad.addColorStop(0, '#221042');
  skyGrad.addColorStop(0.52, '#140a29');
  skyGrad.addColorStop(1, '#090414');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle background starfield around perimeter void
  for (let ox = 0; ox < W; ox += WORLD_WIDTH) {
    for (let oy = 0; oy < H; oy += WORLD_HEIGHT) {
      for (let i = 0; i < 64; i++) {
        const sx = ox + 32 + ((i * 173) % (WORLD_WIDTH - 64));
        const sy = oy + 32 + ((i * 97) % (WORLD_HEIGHT - 64));
        const sr = i % 4 === 0 ? 1.8 : 1.1;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(254, 240, 138, 0.36)' : 'rgba(216, 180, 254, 0.32)';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Ornate obsidian-and-gold border frame
  ctx.strokeStyle = '#070312';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 5;
  ctx.strokeRect(25, 25, W - 50, H - 50);
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(33, 33, W - 66, H - 66);
}

function drawEclipseSanctumStatic(ctx: CanvasRenderingContext2D): void {
  drawSanctumShell(ctx);

  // Northern Starlit Campfire sanctuary landing & gilded bridge
  ctx.fillStyle = 'rgba(30, 16, 56, 0.84)';
  roundRectPath(ctx, 468, 86, 264, 120, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(30, 16, 56, 0.82)';
  roundRectPath(ctx, 562, 204, 76, 56, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.36)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Grand Twilight Starlit Obsidian Dais centered at (600, 470)
  const cx = 600;
  const cy = 470;
  ctx.fillStyle = 'rgba(5, 2, 12, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy + 8, 242, 0, Math.PI * 2);
  ctx.fill();

  const daisGrad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 236);
  daisGrad.addColorStop(0, '#2e1065');
  daisGrad.addColorStop(0.65, '#1a0c36');
  daisGrad.addColorStop(1, '#110724');
  ctx.fillStyle = daisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 236, 0, Math.PI * 2);
  ctx.fill();

  // Concentric astronomical eclipse rings
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.48)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 234, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(192, 132, 252, 0.34)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, 198, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.26)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 132, 0, Math.PI * 2);
  ctx.stroke();

  // Astronomical elliptical orbital inlays & 8-way compass rays
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.18)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 215, 108, 0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy, 215, 108, -0.35, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(250, 204, 21, 0.2)' : 'rgba(192, 132, 252, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68);
    ctx.lineTo(cx + Math.cos(a) * 232, cy + Math.sin(a) * 232);
    ctx.stroke();
  }

  // Central Eclipsed Sun mosaic inlay at (600, 470)
  ctx.fillStyle = '#0d051c';
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.56)';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(254, 240, 138, 0.42)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 46, -Math.PI * 0.75, Math.PI * 0.35);
  ctx.stroke();

  // Ground pedestals for the 4 floating amethyst obelisks
  for (let i = 0; i < ECLIPSE_OBELISKS.length; i++) {
    const ob = ECLIPSE_OBELISKS[i]!;
    drawObeliskPedestal(ctx, ob.x, ob.y, ob.r);
  }
}

function drawObeliskPedestal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  drawOctagonPath(ctx, x, y, r + 3);
  ctx.fillStyle = 'rgba(15, 7, 32, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function drawFloatingObelisk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  i: number,
  time: number
): void {
  const hover = Math.sin(time * 0.0032 + i * 1.55) * 3.8;
  const obPulse = 0.74 + 0.26 * Math.sin(time * 0.005 + i * 1.3);

  // Amethyst floor aura & void shadow
  ctx.fillStyle = `rgba(168, 85, 247, ${0.18 * obPulse})`;
  ctx.beginPath();
  ctx.arc(x, y, r + 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(5, 2, 14, 0.56)';
  ctx.beginPath();
  ctx.ellipse(x, y + 8, r * 0.76, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Levitating faceted amethyst crystal spire
  const oy = y - 6 + hover;
  ctx.fillStyle = '#581c87';
  ctx.beginPath();
  ctx.moveTo(x, oy - 24);
  ctx.lineTo(x + 15, oy - 2);
  ctx.lineTo(x + 10, oy + 14);
  ctx.lineTo(x, oy + 18);
  ctx.lineTo(x - 10, oy + 14);
  ctx.lineTo(x - 15, oy - 2);
  ctx.closePath();
  ctx.fill();

  // Lit left crystal facet
  ctx.fillStyle = '#9333ea';
  ctx.beginPath();
  ctx.moveTo(x, oy - 24);
  ctx.lineTo(x, oy + 18);
  ctx.lineTo(x - 10, oy + 14);
  ctx.lineTo(x - 15, oy - 2);
  ctx.closePath();
  ctx.fill();

  // Specular lavender crest & gold rune band
  ctx.fillStyle = 'rgba(233, 213, 255, 0.48)';
  ctx.beginPath();
  ctx.moveTo(x, oy - 22);
  ctx.lineTo(x - 8, oy - 3);
  ctx.lineTo(x, oy - 6);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - 12, oy + 2);
  ctx.lineTo(x, oy + 6);
  ctx.lineTo(x + 12, oy + 2);
  ctx.stroke();

  // Outer crystal rim stroke
  ctx.strokeStyle = `rgba(216, 180, 254, ${0.75 * obPulse})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, oy - 24);
  ctx.lineTo(x + 15, oy - 2);
  ctx.lineTo(x + 10, oy + 14);
  ctx.lineTo(x, oy + 18);
  ctx.lineTo(x - 10, oy + 14);
  ctx.lineTo(x - 15, oy - 2);
  ctx.closePath();
  ctx.stroke();
}

function drawEclipseSanctumAnimated(ctx: CanvasRenderingContext2D, time: number): void {
  const cx = 600;
  const cy = 470;
  const pulse = 0.72 + 0.28 * Math.sin(time * 0.0042);

  // Slow rotating outer astronomical gold ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(time * 0.00035);
  ctx.strokeStyle = `rgba(250, 204, 21, ${0.32 * pulse})`;
  ctx.lineWidth = 2;
  ctx.setLineDash(ECLIPSE_RING_DASH);
  ctx.beginPath();
  ctx.arc(0, 0, 216, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Counter-rotating inner amethyst astrolabe arc
  ctx.rotate(-time * 0.0009);
  ctx.strokeStyle = `rgba(192, 132, 252, ${0.4 * pulse})`;
  ctx.lineWidth = 1.6;
  ctx.setLineDash(RUNE_RING_DASH);
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Breathing central eclipse corona glow
  ctx.fillStyle = `rgba(250, 204, 21, ${0.09 * pulse})`;
  ctx.beginPath();
  ctx.arc(cx, cy, 72 + pulse * 6, 0, Math.PI * 2);
  ctx.fill();

  // 4 floating amethyst obelisks at exact obstacle positions
  for (let i = 0; i < ECLIPSE_OBELISKS.length; i++) {
    const ob = ECLIPSE_OBELISKS[i]!;
    drawFloatingObelisk(ctx, ob.x, ob.y, ob.r, i, time);
  }

  // Drifting golden & starlit dust across the sanctum
  for (let i = 0; i < ECLIPSE_STARLIGHT_DUST.length; i++) {
    const d = ECLIPSE_STARLIGHT_DUST[i]!;
    const px = d.x + Math.sin(time * 0.0014 + d.phase) * d.driftX;
    const py = WORLD_HEIGHT - ((d.y + time * d.speedY) % WORLD_HEIGHT);
    const twinkle = 0.32 + 0.68 * Math.abs(Math.sin(time * 0.0044 + d.phase));

    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = d.gold
      ? `rgba(250, 204, 21, ${0.24 * twinkle})`
      : `rgba(192, 132, 252, ${0.24 * twinkle})`;
    ctx.beginPath();
    ctx.arc(0, 0, d.size * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = d.gold
      ? `rgba(254, 240, 138, ${0.92 * twinkle})`
      : `rgba(243, 232, 255, ${0.9 * twinkle})`;
    drawFourPointStarPath(ctx, d.size * (0.85 + 0.35 * twinkle));
    ctx.fill();
    ctx.restore();
  }
}

function drawCedarPlanterBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  blossomColors: readonly string[]
): void {
  const left = cx - 27;
  const top = cy - 14;

  // Soft ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  roundRectPath(ctx, left + 1, top + 4, 54, 28, 6);
  ctx.fill();

  // Warm cedar raised box (54x28)
  ctx.fillStyle = '#9a5b2d';
  roundRectPath(ctx, left, top, 54, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#c2783e';
  roundRectPath(ctx, left + 2, top + 2, 50, 7, 3);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  roundRectPath(ctx, left, top, 54, 28, 6);
  ctx.stroke();

  // Soil bed
  ctx.fillStyle = '#451a03';
  roundRectPath(ctx, left + 5, top + 5, 44, 16, 4);
  ctx.fill();

  // Lush leafy sprouts
  for (let i = 0; i < 4; i++) {
    const lx = left + 12 + i * 10;
    const ly = top + 12 + (i % 2) * 2;
    ctx.fillStyle = i % 2 === 0 ? '#16a34a' : '#22c55e';
    ctx.beginPath();
    ctx.arc(lx, ly, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(lx - 2, ly - 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blossoms perched on foliage
  for (let i = 0; i < blossomColors.length; i++) {
    const bx = left + 11 + i * 8.2;
    const by = top + 9 + (i % 2) * 5;
    ctx.fillStyle = blossomColors[i]!;
    ctx.beginPath();
    ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(bx, by, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawFishingLineAndBobber(
  ctx: CanvasRenderingContext2D,
  playerX: number,
  playerY: number,
  fishing: FishingVisualState,
  time: number
): void {
  const bobberX = fishing.bobberX;
  const bobberY = fishing.bobberY;
  const biting = Boolean(fishing.biting);

  const dx = bobberX - playerX;
  const dy = bobberY - playerY;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  // Rod starts near avatar's hands and angles upward toward the water
  const handX = playerX + ux * 8;
  const handY = playerY - 2 + uy * 4;
  const rodFlex = biting ? Math.sin(time * 0.04) * 3.2 : Math.sin(time * 0.004) * 0.8;
  const tipX = handX + ux * 26;
  const tipY = handY + uy * 15 - 14 + rodFlex;

  const bobOffset = biting
    ? 3.2 + Math.sin(time * 0.042) * 3.6
    : Math.sin(time * 0.0055 + bobberX * 0.05) * 1.8;
  const jitterX = biting ? Math.sin(time * 0.052) * 1.8 : 0;
  const bx = bobberX + jitterX;
  const by = bobberY + bobOffset;

  ctx.save();

  // Animated expanding concentric water ripples around bobber
  const rippleSpeed = biting ? 0.0022 : 0.00072;
  const maxRx = biting ? 23 : 15;
  const maxRy = biting ? 11 : 7.2;
  for (let i = 0; i < 2; i++) {
    const cycle = (time * rippleSpeed + i * 0.5) % 1;
    const rx = 5 + cycle * maxRx;
    const ry = 2.6 + cycle * maxRy;
    ctx.strokeStyle = biting
      ? `rgba(254, 240, 138, ${(1 - cycle) * 0.82})`
      : `rgba(224, 242, 254, ${(1 - cycle) * 0.68})`;
    ctx.lineWidth = biting ? 2 : 1.4;
    ctx.beginPath();
    ctx.ellipse(bobberX, bobberY + 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Vigorous water splash droplets when biting
  if (biting) {
    ctx.fillStyle = 'rgba(224, 242, 254, 0.92)';
    for (let i = 0; i < 4; i++) {
      const phase = (time * 0.006 + i * 0.25) % 1;
      const spread = (i - 1.5) * 8.5;
      const dropX = bobberX + spread * (0.45 + phase * 0.85);
      const dropY = bobberY - Math.sin(phase * Math.PI) * 14;
      ctx.beginPath();
      ctx.arc(dropX, dropY, 2.2 * (1 - phase * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const rodStyle =
    ROD_VISUAL_STYLES[fishing.rodId ?? 'bamboo-rod'] ?? ROD_VISUAL_STYLES['bamboo-rod'];
  const rodDx = tipX - handX;
  const rodDy = tipY - handY;

  // Styled fishing rod grip, optional trim/reel accent, and slender shaft
  ctx.lineCap = 'round';
  ctx.strokeStyle = rodStyle.grip;
  ctx.lineWidth = 3.3;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(handX + rodDx * 0.32, handY + rodDy * 0.32);
  ctx.stroke();

  ctx.strokeStyle = rodStyle.shaft;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(handX + rodDx * 0.28, handY + rodDy * 0.28);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  if (rodStyle.trim) {
    ctx.strokeStyle = rodStyle.trim;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(handX + rodDx * 0.29, handY + rodDy * 0.29);
    ctx.lineTo(handX + rodDx * 0.37, handY + rodDy * 0.37);
    ctx.stroke();
  }

  if (rodStyle.reel) {
    const reelX = handX + rodDx * 0.27;
    const reelY = handY + rodDy * 0.27 + 2.2;
    ctx.fillStyle = rodStyle.reel;
    ctx.beginPath();
    ctx.arc(reelX, reelY, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Gentle parabolic fishing line from rod tip to bobber
  const midX = (tipX + bx) * 0.5;
  const sag = biting
    ? 3.5 + Math.sin(time * 0.045) * 1.8
    : Math.min(20, 7 + dist * 0.14);
  const midY = (tipY + by) * 0.5 + sag;
  ctx.strokeStyle = rodStyle.line;
  ctx.lineWidth = rodStyle.tipGlow === 'none' ? 1.2 : 1.35;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.quadraticCurveTo(midX, midY, bx, by - 4);
  ctx.stroke();

  // Upgraded rod-tip gleam (starlight cyan sparkle / sunbeam pulsing golden star)
  if (rodStyle.tipGlow === 'starlight') {
    const pulse = 0.6 + 0.4 * Math.sin(time * 0.007);
    ctx.globalAlpha = 0.32 * pulse;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.78 + 0.22 * pulse;
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (rodStyle.tipGlow === 'sunbeam') {
    const pulse = 0.65 + 0.35 * Math.sin(time * 0.008);
    ctx.globalAlpha = 0.34 * pulse;
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(time * 0.0018);
    ctx.globalAlpha = 0.8 + 0.2 * pulse;
    ctx.fillStyle = '#fef08a';
    drawFourPointStarPath(ctx, 4.6 + pulse * 1.6);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Classic red-and-white floating bobber
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(bx, by, 5, 0, Math.PI);
  ctx.fill();

  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(bx, by, 5, Math.PI, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(bx, by, 5, 0, Math.PI * 2);
  ctx.stroke();

  // Tiny bobber stem & highlight glint
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(bx, by - 5);
  ctx.lineTo(bx, by - 8.5);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(bx - 1.7, by - 1.7, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Bright pulsing golden '!' bite badge above the bobber
  if (biting) {
    const pulse = 1 + Math.sin(time * 0.022) * 0.14;
    const badgeY = bobberY - 24 - Math.abs(Math.sin(time * 0.014)) * 3;
    ctx.translate(bobberX, badgeY);
    ctx.scale(pulse, pulse);

    ctx.fillStyle = 'rgba(250, 204, 21, 0.36)';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#451a03';
    ctx.font = '800 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 0.5);
  }

  ctx.restore();
}

// === DATA-DRIVEN SEASONAL OVERLAY (spring / summer / autumn / winter) ===

function drawSeasonalOverlay(ctx: CanvasRenderingContext2D, time: number, roomWidth: number): void {
  const season = getActiveSeason();
  ctx.save();
  // Particle field tiles every WORLD_WIDTH so wide rooms stay covered
  for (let ox = 0; ox < roomWidth; ox += WORLD_WIDTH)
  for (const p of SEASONAL_PARTICLES) {
    const px = ox + ((p.x + time * p.vx + Math.sin(time * 0.0015 + p.phase) * 18) % WORLD_WIDTH);
    const py = (p.y + time * p.vy) % WORLD_HEIGHT;
    if (season === 'winter') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (season === 'summer') {
      const alpha = 0.25 + 0.65 * Math.abs(Math.sin(time * 0.003 + p.phase));
      ctx.fillStyle = `rgba(254, 240, 138, ${alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, p.size * 0.9, 0, Math.PI * 2);
      ctx.fill();
    } else if (season === 'autumn') {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(time * 0.002 + p.phase);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(251, 207, 232, 0.65)';
      ctx.beginPath();
      ctx.ellipse(px, py, p.size, p.size * 0.55, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFourPointStarPath(ctx: CanvasRenderingContext2D, r: number): void {
  const inner = r * 0.24;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(inner, -inner, r, 0);
  ctx.quadraticCurveTo(inner, inner, 0, r);
  ctx.quadraticCurveTo(-inner, inner, -r, 0);
  ctx.quadraticCurveTo(-inner, -inner, 0, -r);
  ctx.closePath();
}

function drawCelebrationOverlay(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();

  // Soft golden shimmer halo around room center (600, 400) — cheap layered arcs (no per-frame gradient)
  const haloPulse = 0.82 + Math.sin(time * 0.004) * 0.18;
  ctx.fillStyle = 'rgba(250, 204, 21, 0.07)';
  ctx.beginPath();
  ctx.arc(600, 400, 190 * haloPulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(254, 240, 138, 0.14)';
  ctx.beginPath();
  ctx.arc(600, 400, 110 * haloPulse, 0, Math.PI * 2);
  ctx.fill();

  const ringCycle = (time * 0.00045) % 1;
  ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - ringCycle) * 0.35})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(600, 400, 62 + ringCycle * 130, 0, Math.PI * 2);
  ctx.stroke();

  // Golden twinkling 4-point stars & warm rising confetti glints
  for (const s of CELEBRATION_SPARKLES) {
    const px =
      (s.x + Math.sin(time * 0.0018 + s.phase) * s.drift + WORLD_WIDTH) % WORLD_WIDTH;
    const py = WORLD_HEIGHT - ((s.y + time * s.speedY) % WORLD_HEIGHT);
    const twinkle = 0.42 + 0.58 * Math.abs(Math.sin(time * 0.0055 + s.phase));

    ctx.save();
    ctx.globalAlpha = twinkle;
    ctx.translate(px, py);

    if (s.isStar) {
      ctx.rotate(time * 0.0014 + s.phase);
      ctx.fillStyle = '#fef08a';
      drawFourPointStarPath(ctx, s.size * (0.85 + 0.3 * twinkle));
      ctx.fill();
    } else {
      ctx.rotate(time * 0.0035 + s.phase);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, s.size * 0.85, s.size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  ctx.restore();
}

// === CO-OP CAFÉ BREWING & PENTATONIC JAM CIRCLES ===

export function drawBrewStation(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  brew: BrewStationState | null,
  time: number,
  wallNow: number = Date.now()
): void {
  const x = prop.x;
  const y = prop.y;

  ctx.save();

  // Active brew aura & circular progress ring beneath the brewer pot
  if (brew) {
    const recipe = getBrewRecipeDef(brew.recipeId);
    const rawProgress = brew.durationMs > 0 ? 1 - (brew.readyAt - wallNow) / brew.durationMs : 1;
    const progress = Math.max(0.05, Math.min(1, rawProgress));
    const pulse = 0.72 + 0.28 * Math.sin(time * 0.006);

    ctx.save();
    ctx.globalAlpha = 0.16 * pulse;
    ctx.fillStyle = recipe.accentColor;
    ctx.beginPath();
    ctx.arc(x, y + 1, 25, 0, Math.PI * 2);
    ctx.fill();

    // Progress ring track
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(x, y + 1, 22, 0, Math.PI * 2);
    ctx.stroke();

    // Soft glow behind active progress arc
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + progress * Math.PI * 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = recipe.accentColor;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(x, y + 1, 22, startAngle, endAngle);
    ctx.stroke();

    // Crisp colored progress arc
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(x, y + 1, 22, startAngle, endAngle);
    ctx.stroke();

    // Bright leading spark on progress arc tip
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(x + Math.cos(endAngle) * 22, y + 1 + Math.sin(endAngle) * 22, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft counter-edge coaster shadow & bronze tray
  ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.beginPath();
  ctx.ellipse(x, y + 7, 17, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#5c2d16';
  ctx.strokeStyle = '#9a5b2d';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(x, y + 5, 16, 7.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Ceramic saucer & tiny espresso cup on right side of tray
  ctx.fillStyle = '#fffbeb';
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(x + 8.5, y + 4.5, 6.2, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  roundRectPath(ctx, x + 5.6, y - 0.5, 5.8, 5.2, 1.8);
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.ellipse(x + 8.5, y + 0.1, 2.2, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm copper espresso brewer pot (center-left)
  const potX = x - 3.5;
  const potY = y + 1;

  // Walnut side handle
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(potX + 5.5, potY - 3, 4.2, -Math.PI * 0.48, Math.PI * 0.45);
  ctx.stroke();

  // Pouring spout on left
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.moveTo(potX - 5.5, potY - 7.5);
  ctx.lineTo(potX - 9.5, potY - 9.5);
  ctx.lineTo(potX - 5.5, potY - 4.2);
  ctx.closePath();
  ctx.fill();

  // Lower copper boiler base
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.moveTo(potX - 6.8, potY + 4.5);
  ctx.lineTo(potX - 5, potY - 1.5);
  ctx.lineTo(potX + 5, potY - 1.5);
  ctx.lineTo(potX + 6.8, potY + 4.5);
  ctx.closePath();
  ctx.fill();

  // Upper copper carafe body
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.moveTo(potX - 5, potY - 1.5);
  ctx.lineTo(potX - 6.2, potY - 9.5);
  ctx.lineTo(potX + 6.2, potY - 9.5);
  ctx.lineTo(potX + 5, potY - 1.5);
  ctx.closePath();
  ctx.fill();

  // Polished copper specular highlight strip
  ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
  ctx.fillRect(potX - 3.4, potY - 8.5, 2.2, 11.8);

  // Dark bronze waistband & crisp pot outline
  ctx.fillStyle = '#78350f';
  ctx.fillRect(potX - 5.4, potY - 2.3, 10.8, 1.8);

  // Domed copper lid + finial knob
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.ellipse(potX, potY - 9.5, 6.4, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(potX, potY - 12.2, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Active brewing steam puffs & compact floating status pill
  if (brew) {
    const recipe = getBrewRecipeDef(brew.recipeId);

    // Rising cozy steam puffs
    for (let i = 0; i < BREW_STEAM_OFFSETS.length; i++) {
      const cycle = (time * 0.00075 + i * 0.33) % 1;
      const sx = potX + BREW_STEAM_OFFSETS[i]! * 0.55 + Math.sin(cycle * Math.PI * 2.4 + i) * 3.2;
      const sy = potY - 14 - cycle * 22;
      const alpha = (cycle < 0.2 ? cycle / 0.2 : 1 - (cycle - 0.2) / 0.8) * 0.62;
      const radius = 2.4 + cycle * 3.6;
      ctx.fillStyle = `rgba(255, 251, 235, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Compact floating pill above station ('☕ Stir!' or '☕ +N')
    const helperCount = brew.helperIds.length;
    const pillLabel = helperCount > 0 ? `☕ +${helperCount}` : '☕ Stir!';
    const bob = Math.sin(time * 0.005 + x * 0.04) * 1.5;

    ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
    let pillW = brewPillWidthCache.get(pillLabel);
    if (pillW === undefined) {
      if (brewPillWidthCache.size > 32) brewPillWidthCache.clear();
      pillW = Math.ceil(ctx.measureText(pillLabel).width + 14);
      brewPillWidthCache.set(pillLabel, pillW);
    }
    const pillH = 20;
    const pillX = x - pillW / 2;
    const pillY = y - 42 + bob;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 10);
    ctx.fill();
    ctx.strokeStyle = recipe.accentColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#fffbeb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillLabel, x, pillY + pillH / 2 + 0.5);
  }

  ctx.restore();
}

export function drawJamCircle(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  wallNow: number = Date.now()
): void {
  const x = prop.x;
  const y = prop.y;
  const beatSpan = JAM_STEP_MS * 2;
  const beatCycle = (wallNow % beatSpan) / beatSpan;
  const beatPulse = Math.pow(0.5 + 0.5 * Math.cos(beatCycle * Math.PI * 2), 1.6);

  ctx.save();

  // Outer beat-breathing luminous aura
  ctx.fillStyle = `rgba(192, 132, 252, ${0.11 + beatPulse * 0.12})`;
  ctx.beginPath();
  ctx.arc(x, y, 25 + beatPulse * 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Expanding beat-synced ripple wave
  const waveRadius = 12 + beatCycle * 16;
  ctx.strokeStyle = `rgba(129, 140, 248, ${(1 - beatCycle) * 0.48})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, waveRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Main concentric glowing floor pad
  ctx.fillStyle = 'rgba(30, 27, 75, 0.42)';
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(192, 132, 252, ${0.5 + beatPulse * 0.36})`;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner concentric dashed accent ring
  ctx.strokeStyle = `rgba(56, 189, 248, ${0.35 + beatPulse * 0.32})`;
  ctx.lineWidth = 1.3;
  ctx.setLineDash(JAM_RING_DASH);
  ctx.beginPath();
  ctx.arc(x, y, 14.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle centered ♪ emblem breathing on the beat
  ctx.fillStyle = `rgba(245, 208, 254, ${0.7 + beatPulse * 0.3})`;
  ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♪', x, y + 0.5 - beatPulse * 1.2);

  ctx.restore();
}

export function drawBrewCompletedBursts(
  ctx: CanvasRenderingContext2D,
  roomId: string,
  brewEvents: readonly BrewCompletedEvent[],
  wallNow: number = Date.now()
): void {
  const props = getRoomDefinition(roomId).props;

  ctx.save();
  for (let i = 0; i < brewEvents.length; i++) {
    const ev = brewEvents[i]!;
    const age = wallNow - ev.timestamp;
    if (age < 0 || age >= BREW_EVENT_DURATION_MS) continue;

    let prop: InteractiveProp | null = null;
    for (let j = 0; j < props.length; j++) {
      if (props[j]!.id === ev.propId) {
        prop = props[j]!;
        break;
      }
    }
    if (!prop) continue;

    const progress = age / BREW_EVENT_DURATION_MS;
    const recipe = getBrewRecipeDef(ev.recipeId);
    const px = prop.x;
    const py = prop.y;

    // Expanding warm golden celebration ring
    if (progress < 0.65) {
      const ringT = progress / 0.65;
      const ringAlpha = (1 - ringT) * 0.82;
      ctx.strokeStyle = `rgba(250, 204, 21, ${ringAlpha})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(px, py, 12 + ringT * 30, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.globalAlpha = ringAlpha * 0.72;
      ctx.strokeStyle = recipe.accentColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 8 + ringT * 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Rising celebratory steam puffs
    const steamAlpha = progress < 0.15 ? progress / 0.15 : 1 - (progress - 0.15) / 0.85;
    for (let s = 0; s < 4; s++) {
      const spreadX = (s - 1.5) * 9 + Math.sin(progress * Math.PI * 3 + s) * 3.5;
      const riseY = 10 + progress * (36 + s * 5);
      ctx.fillStyle = `rgba(255, 251, 235, ${steamAlpha * 0.52})`;
      ctx.beginPath();
      ctx.arc(px + spreadX, py - riseY, 3.8 + progress * 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm golden 4-point sparkle burst rising above station
    const sparkAlpha = progress < 0.7 ? 1 : (1 - progress) / 0.3;
    const easeOut = 1 - (1 - progress) * (1 - progress);
    for (let k = 0; k < BREW_BURST_SPARKLES.length; k++) {
      const sp = BREW_BURST_SPARKLES[k]!;
      const sx = px + Math.cos(sp.angle) * sp.spread * easeOut;
      const sy = py - 8 + Math.sin(sp.angle) * sp.spread * 0.45 * easeOut - sp.lift * progress;
      const twinkle = 0.65 + 0.35 * Math.sin(progress * Math.PI * 5 + k);

      ctx.save();
      ctx.globalAlpha = Math.max(0, sparkAlpha * twinkle);
      ctx.translate(sx, sy);
      ctx.rotate(progress * 2.4 + k);
      ctx.fillStyle = sp.useAccent ? recipe.accentColor : '#fef08a';
      drawFourPointStarPath(ctx, sp.size * (1.15 - progress * 0.35));
      ctx.fill();
      ctx.restore();
    }

    // Floating finished treat badge rising smoothly
    const badgeAlpha = progress < 0.72 ? 1 : (1 - progress) / 0.28;
    const popScale = progress < 0.12 ? 0.55 + (progress / 0.12) * 0.55 : 1.05;
    ctx.save();
    ctx.globalAlpha = Math.max(0, badgeAlpha);
    ctx.translate(px, py - 24 - progress * 34);
    ctx.scale(popScale, popScale);

    ctx.fillStyle = 'rgba(254, 252, 232, 0.94)';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = recipe.accentColor;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.font = '15px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(recipe.emoji, 0, 1);
    ctx.restore();
  }
  ctx.restore();
}

export function drawJamNoteParticles(
  ctx: CanvasRenderingContext2D,
  roomId: string,
  jamNotes: readonly JamNoteEvent[],
  getPlayerPos?: (playerId: string) => { x: number; y: number } | null | undefined,
  wallNow: number = Date.now()
): void {
  const props = getRoomDefinition(roomId).props;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 17px "Plus Jakarta Sans", system-ui, sans-serif';

  for (let i = 0; i < jamNotes.length; i++) {
    const note = jamNotes[i]!;
    const age = wallNow - note.timestamp;
    if (age < 0 || age >= JAM_NOTE_DURATION_MS) continue;

    const playerPos = getPlayerPos?.(note.playerId);
    let anchorX: number | null = playerPos ? playerPos.x : null;
    let anchorY: number | null = playerPos ? playerPos.y : null;

    if (anchorX === null || anchorY === null) {
      for (let j = 0; j < props.length; j++) {
        if (props[j]!.id === note.propId) {
          anchorX = props[j]!.x;
          anchorY = props[j]!.y;
          break;
        }
      }
    }
    if (anchorX === null || anchorY === null) continue;

    const safeIdx = Number.isFinite(note.noteIndex)
      ? Math.max(0, Math.min(PENTATONIC_NOTES.length - 1, Math.floor(note.noteIndex)))
      : 0;
    const noteColor = PENTATONIC_NOTES[safeIdx]?.color ?? '#c084fc';
    const glyph = safeIdx % 2 === 0 ? '♪' : '♫';

    const progress = age / JAM_NOTE_DURATION_MS;
    const alpha =
      progress < 0.12 ? progress / 0.12 : progress < 0.68 ? 1 : (1 - progress) / 0.32;
    const sway = Math.sin(progress * Math.PI * 2.5 + safeIdx * 0.9) * 7.5;
    const spreadX = (safeIdx - 3.5) * 3.2;
    const nx = anchorX + spreadX + sway;
    const ny = anchorY - 30 - progress * 44;
    const scale = progress < 0.14 ? 0.62 + (progress / 0.14) * 0.46 : 1.05 - progress * 0.14;

    ctx.save();
    ctx.translate(nx, ny);
    ctx.scale(scale, scale);

    // Soft colored aura behind musical note
    ctx.globalAlpha = Math.max(0, alpha * 0.28);
    ctx.fillStyle = noteColor;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();

    // Crisp outlined floating note glyph
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.strokeText(glyph, 0, 0.5);
    ctx.fillStyle = noteColor;
    ctx.fillText(glyph, 0, 0.5);

    ctx.restore();
  }

  ctx.restore();
}

// === P2.5 MINIGAME PROPS & LIVE-CANVAS FOUNTAIN TILE-FLIP ARENA ===

function drawOctagonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
): void {
  ctx.beginPath();
  for (let i = 0; i < OCTAGON_UNIT_POINTS.length; i++) {
    const pt = OCTAGON_UNIT_POINTS[i]!;
    const px = cx + pt.cx * r;
    const py = cy + pt.cy * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawCompactPropPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  label: string,
  accentColor: string
): void {
  ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
  let pillW = brewPillWidthCache.get(label);
  if (pillW === undefined) {
    if (brewPillWidthCache.size > 48) brewPillWidthCache.clear();
    pillW = Math.ceil(ctx.measureText(label).width + 14);
    brewPillWidthCache.set(label, pillW);
  }
  const pillH = 19;
  const pillX = cx - pillW / 2;
  const pillY = cy - pillH / 2;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  roundRectPath(ctx, pillX, pillY, pillW, pillH, 9.5);
  ctx.fill();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#fffbeb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);
}

function drawTabletopProp(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  session: TabletopSessionState | null,
  time: number
): void {
  // Café bistro tables sit 29px north of their south-side interaction anchor
  const tx = prop.x;
  const ty = prop.y - 29;

  ctx.save();

  if (prop.tabletopGame === 'connect4') {
    // Mini Connect 4 stand-up board resting on the table
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    roundRectPath(ctx, tx - 9, ty + 5, 18, 4, 2);
    ctx.fill();

    // Wooden legs
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(tx - 9.5, ty + 3, 2.5, 4.5);
    ctx.fillRect(tx + 7, ty + 3, 2.5, 4.5);

    // Royal-blue grid body
    ctx.fillStyle = '#2563eb';
    roundRectPath(ctx, tx - 9, ty - 8, 18, 13, 2.5);
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 4x3 miniature discs
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const dx = tx - 6 + c * 4;
        const dy = ty - 5 + r * 3.6;
        const isGold = (r === 2 && (c === 1 || c === 2)) || (r === 1 && c === 2);
        const isCoral = (r === 2 && (c === 0 || c === 3)) || (r === 1 && c === 1);
        ctx.fillStyle = isGold ? '#facc15' : isCoral ? '#fb7185' : '#0f172a';
        ctx.beginPath();
        ctx.arc(dx, dy, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Fanned 3-card Element Duel deck resting on the table
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(tx + 2, ty + 3, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Left card (Sun amber)
    ctx.save();
    ctx.translate(tx - 4, ty + 1);
    ctx.rotate(-0.28);
    ctx.fillStyle = '#f59e0b';
    roundRectPath(ctx, -4.5, -6.5, 9, 13, 1.8);
    ctx.fill();
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Right card (Frost sky)
    ctx.save();
    ctx.translate(tx + 5, ty + 1);
    ctx.rotate(0.28);
    ctx.fillStyle = '#38bdf8';
    roundRectPath(ctx, -4.5, -6.5, 9, 13, 1.8);
    ctx.fill();
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Center card (Ember rose + gold diamond)
    ctx.save();
    ctx.translate(tx + 0.5, ty - 0.5);
    ctx.fillStyle = '#fb7185';
    roundRectPath(ctx, -4.5, -6.5, 9, 13, 1.8);
    ctx.fill();
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Tiny occupancy pill when seated players are at the table (1/2 amber, 2/2 emerald)
  if (session) {
    const seatedCount = (session.seats[0] ? 1 : 0) + (session.seats[1] ? 1 : 0);
    if (seatedCount > 0) {
      const bob = Math.sin(time * 0.005 + tx * 0.04) * 1.4;
      const label = seatedCount >= 2 ? '2/2' : '1/2';
      const accent = seatedCount >= 2 ? '#10b981' : '#f59e0b';
      drawCompactPropPill(ctx, tx, ty - 25 + bob, label, accent);
    }
  }

  ctx.restore();
}

function drawSketchEaselProp(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  sketch: SketchSessionState | null,
  time: number
): void {
  const x = prop.x;
  const y = prop.y;
  const isDrawing = sketch?.status === 'drawing';

  ctx.save();

  // Soft ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x, y + 12, 16, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back support leg
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y - 16);
  ctx.lineTo(x + 2, y + 10);
  ctx.stroke();

  // Two wooden A-frame front legs
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y - 17);
  ctx.lineTo(x - 11, y + 12);
  ctx.moveTo(x, y - 17);
  ctx.lineTo(x + 11, y + 12);
  ctx.stroke();

  // Wooden canvas ledge
  ctx.fillStyle = '#b45309';
  roundRectPath(ctx, x - 14, y + 1, 28, 3.6, 1.5);
  ctx.fill();

  // Crisp white canvas sheet resting on the easel
  ctx.fillStyle = '#fffbeb';
  roundRectPath(ctx, x - 12, y - 17, 24, 19, 2.5);
  ctx.fill();
  ctx.strokeStyle = isDrawing ? '#f472b6' : '#d6d3d1';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Cute mini doodle on canvas (sun + hill)
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(x - 5.5, y - 11.5, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - 9, y - 3);
  ctx.quadraticCurveTo(x - 2, y - 9, x + 9, y - 3.5);
  ctx.stroke();

  // Tiny wooden paint palette with 4 colorful paint dots on bottom-right
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.ellipse(x + 10, y + 3.5, 6.2, 4.2, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  for (let i = 0; i < EASEL_PALETTE_COLORS.length; i++) {
    ctx.fillStyle = EASEL_PALETTE_COLORS[i]!;
    ctx.beginPath();
    ctx.arc(x + 7.2 + (i % 2) * 4.4, y + 2.2 + (i >= 2 ? 2.5 : 0), 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Live drawing sparkles & 🎨 Live badge
  if (isDrawing) {
    const twinkle = 0.55 + 0.45 * Math.sin(time * 0.008);
    const orbitX = x + Math.cos(time * 0.004) * 14;
    const orbitY = y - 10 + Math.sin(time * 0.006) * 5;

    ctx.save();
    ctx.translate(orbitX, orbitY);
    ctx.rotate(time * 0.003);
    ctx.fillStyle = `rgba(250, 204, 21, ${0.7 + 0.3 * twinkle})`;
    drawFourPointStarPath(ctx, 4.2 * (0.8 + 0.25 * twinkle));
    ctx.fill();
    ctx.restore();

    const bob = Math.sin(time * 0.005 + x * 0.03) * 1.6;
    drawCompactPropPill(ctx, x, y - 31 + bob, '🎨 Live', '#f472b6');
  }

  ctx.restore();
}

function drawTileFlipGateProp(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  tileFlip: TileFlipState | null,
  time: number
): void {
  const x = prop.x;
  const y = prop.y;
  const active = Boolean(tileFlip && tileFlip.active);
  const pulse = 0.65 + 0.35 * Math.sin(time * (active ? 0.01 : 0.0055));

  ctx.save();

  // Glowing golden ground aura
  ctx.fillStyle = `rgba(250, 204, 21, ${(active ? 0.24 : 0.14) * pulse})`;
  ctx.beginPath();
  ctx.arc(x, y, active ? 25 : 21, 0, Math.PI * 2);
  ctx.fill();

  // Octagonal golden medallion pad
  drawOctagonPath(ctx, x, y, 16);
  ctx.fillStyle = active ? 'rgba(126, 34, 206, 0.72)' : 'rgba(30, 41, 59, 0.76)';
  ctx.fill();
  ctx.strokeStyle = active ? '#fef08a' : '#f59e0b';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Inner golden arch frame
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 12, y + 4);
  ctx.lineTo(x - 12, y - 5);
  ctx.arc(x, y - 5, 12, Math.PI, 0, false);
  ctx.lineTo(x + 12, y + 4);
  ctx.stroke();

  // Glowing keystone star at arch apex
  ctx.save();
  ctx.translate(x, y - 17);
  ctx.fillStyle = `rgba(254, 240, 138, ${0.7 + 0.3 * pulse})`;
  drawFourPointStarPath(ctx, 4.5 + pulse * 1.4);
  ctx.fill();
  ctx.restore();

  // Crisp emblem inside medallion
  ctx.fillStyle = '#fef08a';
  ctx.font = '800 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚡', x, y + 1);

  // Floating pill above arch
  const bob = Math.sin(time * 0.0045) * 1.5;
  drawCompactPropPill(
    ctx,
    x,
    y - 31 + bob,
    active ? '⚡ Live' : '⚡ Gate',
    active ? '#c084fc' : '#facc15'
  );

  ctx.restore();
}

function drawTileFlipArena(
  ctx: CanvasRenderingContext2D,
  tileFlip: TileFlipState,
  time: number
): void {
  const tiles = tileFlip.tiles;
  const r = TILE_FLIP_TILE_RADIUS;
  const pulse = 0.68 + 0.32 * Math.sin(time * 0.009);

  ctx.save();

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i]!;
    const tx = tile.x;
    const ty = tile.y;

    if (tile.state === 'idle') {
      // Soft translucent slate-blue floor outline
      drawOctagonPath(ctx, tx, ty, r);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.24)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.58)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      drawOctagonPath(ctx, tx, ty, r - 5);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (tile.state === 'gold') {
      // Outer pulsing golden halo
      drawOctagonPath(ctx, tx, ty, r + 4.5);
      ctx.fillStyle = `rgba(250, 204, 21, ${0.26 * pulse})`;
      ctx.fill();

      // Vibrant golden floor pad
      drawOctagonPath(ctx, tx, ty, r);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.8)';
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Inner bright amber ring
      drawOctagonPath(ctx, tx, ty, r - 5.5);
      ctx.strokeStyle = `rgba(255, 251, 235, ${0.6 + 0.35 * pulse})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Crisp +1 badge
      ctx.font = '800 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.strokeText('+1', tx, ty + 0.5);
      ctx.fillStyle = '#fffbeb';
      ctx.fillText('+1', tx, ty + 0.5);
    } else {
      // 'star': dazzling violet-gold pulsing star pad with rotating glow halo
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(time * 0.0028 + i);
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + 0.35 * pulse})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash(TILE_FLIP_HALO_DASH);
      ctx.beginPath();
      ctx.arc(0, 0, r + 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Outer violet aura
      drawOctagonPath(ctx, tx, ty, r + 3.5);
      ctx.fillStyle = `rgba(168, 85, 247, ${0.32 * pulse})`;
      ctx.fill();

      // Dazzling violet-gold pad body
      drawOctagonPath(ctx, tx, ty, r);
      ctx.fillStyle = 'rgba(126, 34, 206, 0.86)';
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      // Inner luminous gold trim
      drawOctagonPath(ctx, tx, ty, r - 5.5);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Centered ★ emblem
      ctx.font = '800 17px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(59, 7, 100, 0.85)';
      ctx.lineWidth = 2.8;
      ctx.lineJoin = 'round';
      ctx.strokeText('★', tx, ty + 1);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('★', tx, ty + 1);

      // Orbiting corner sparkle
      const sx = tx + Math.cos(time * 0.005 + i) * (r - 2);
      const sy = ty + Math.sin(time * 0.005 + i) * (r - 2);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = '#fffbeb';
      drawFourPointStarPath(ctx, 3.8 * (0.75 + 0.3 * pulse));
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

// === P3.4 ARMORY: WOODEN WEAPON RACK (SWORD, BLASTER, BOMB) ===

function drawArmoryProp(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  time: number
): void {
  const x = prop.x;
  const y = prop.y;
  const glint = 0.5 + 0.5 * Math.sin(time * 0.003);

  ctx.save();

  // Ground shadow
  ctx.fillStyle = 'rgba(30, 41, 59, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x, y + 12, 40, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rack posts & rails
  ctx.fillStyle = '#7c4a2a';
  ctx.fillRect(x - 36, y - 30, 7, 44);
  ctx.fillRect(x + 29, y - 30, 7, 44);
  ctx.fillStyle = '#a0643a';
  ctx.fillRect(x - 38, y - 26, 76, 6);
  ctx.fillRect(x - 38, y + 2, 76, 6);
  ctx.fillStyle = '#5b3520';
  ctx.fillRect(x - 38, y - 21, 76, 1);
  ctx.fillRect(x - 38, y + 7, 76, 1);

  // Sword: blade, guard, grip
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(x - 22, y - 40, 5, 34);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(x - 27, y - 8, 15, 4);
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(x - 21, y - 4, 3, 10);

  // Blaster: body, barrel, grip
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(x - 8, y - 24, 18, 9);
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(x + 10, y - 22, 8, 4);
  ctx.fillRect(x - 6, y - 15, 5, 10);

  // Bomb: body, fuse, spark
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(x + 25, y - 4, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#34d399';
  ctx.fillRect(x + 24, y - 14, 2, 4);
  ctx.fillStyle = '#fef08a';
  ctx.globalAlpha = 0.4 + 0.6 * glint;
  ctx.fillRect(x + 23, y - 17, 4, 3);

  // Blade glint
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.25 + 0.55 * glint;
  ctx.fillRect(x - 21, y - 38, 2, 10);

  ctx.restore();
}

// === P3.2 DUNGEON PROPS: CRYPT & SANCTUM GATE, CHECKPOINT CAMPFIRE, RUNE SWITCHES ===

function drawDungeonGateProp(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  time: number
): void {
  const x = prop.x;
  const y = prop.y;
  const pulse = 0.72 + 0.28 * Math.sin(time * 0.0046);
  const shimmer = 0.5 + 0.5 * Math.sin(time * 0.0032);

  ctx.save();

  // Wide twilight portal floor glow
  ctx.fillStyle = `rgba(56, 189, 248, ${0.15 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 56, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(192, 132, 252, ${0.16 * (1 - shimmer * 0.4)})`;
  ctx.beginPath();
  ctx.ellipse(x, y + 4, 38, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stepped stone threshold pad
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, x - 44, y - 4, 88, 20, 7);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Swirling cyan-violet dungeon rift interior beneath arch
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(x - 24, y + 8);
  ctx.lineTo(x - 24, y - 16);
  ctx.arc(x, y - 16, 24, Math.PI, 0, false);
  ctx.lineTo(x + 24, y + 8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = `rgba(56, 189, 248, ${0.28 + 0.16 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(x, y - 10, 17, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(192, 132, 252, ${0.55 + 0.35 * shimmer})`;
  ctx.lineWidth = 2;
  ctx.save();
  ctx.translate(x, y - 10);
  ctx.rotate(time * 0.0024);
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0.3, Math.PI * 1.45);
  ctx.stroke();
  ctx.strokeStyle = `rgba(254, 240, 138, ${0.5 + 0.35 * pulse})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 7, Math.PI, Math.PI * 2.1);
  ctx.stroke();
  ctx.restore();

  // Carved stone archway pillars & heavy lintel
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, x - 38, y - 22, 15, 32, 4);
  ctx.fill();
  roundRectPath(ctx, x + 23, y - 22, 15, 32, 4);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, x - 38, y - 22, 15, 32, 4);
  ctx.stroke();
  roundRectPath(ctx, x + 23, y - 22, 15, 32, 4);
  ctx.stroke();

  // Stone arch ring
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 10;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(x, y - 16, 29, Math.PI, 0, false);
  ctx.stroke();

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(x, y - 16, 34, Math.PI, 0, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y - 16, 24, Math.PI, 0, false);
  ctx.stroke();

  // Glowing keystone rune at arch apex
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, x - 8, y - 52, 16, 13, 3);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.save();
  ctx.translate(x, y - 45.5);
  ctx.fillStyle = `rgba(254, 240, 138, ${0.75 + 0.25 * pulse})`;
  drawFourPointStarPath(ctx, 4.4 + pulse * 1.2);
  ctx.fill();
  ctx.restore();

  // Twin hanging wrought-iron lanterns flanking the archway
  const lanternSway = Math.sin(time * 0.0038) * 1.6;
  for (let side = -1; side <= 1; side += 2) {
    const lx = x + side * 42 + lanternSway * 0.5;
    const ly = y - 14;

    // Iron bracket arm
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x + side * 35, y - 21);
    ctx.lineTo(x + side * 42, y - 21);
    ctx.lineTo(lx, ly - 5);
    ctx.stroke();

    // Warm flickering lantern halo
    ctx.fillStyle =
      side < 0
        ? `rgba(56, 189, 248, ${0.26 * pulse})`
        : `rgba(192, 132, 252, ${0.26 * pulse})`;
    ctx.beginPath();
    ctx.arc(lx, ly, 12, 0, Math.PI * 2);
    ctx.fill();

    // Lantern housing & bright core
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, lx - 4, ly - 5, 8, 10, 2.5);
    ctx.fill();
    ctx.fillStyle = side < 0 ? '#7dd3fc' : '#e9d5ff';
    ctx.beginPath();
    ctx.arc(lx, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(lx, ly, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp shimmering badge pill above archway
  const bob = Math.sin(time * 0.004) * 1.6;
  drawCompactPropPill(
    ctx,
    x,
    y - 64 + bob,
    '⚔️ Crypt & Sanctum',
    shimmer > 0.5 ? '#38bdf8' : '#c084fc'
  );

  ctx.restore();
}

/** Rest-room Ember Merchant (#128): a hooded trader behind a lantern-lit crate. */
function drawDungeonMerchantProp(ctx: CanvasRenderingContext2D, prop: InteractiveProp, time: number): void {
  const { x, y } = prop;
  const flicker = 0.75 + 0.25 * Math.sin(time * 0.011);
  ctx.fillStyle = '#292524';
  ctx.beginPath();
  ctx.moveTo(x - 14, y + 2);
  ctx.quadraticCurveTo(x - 16, y - 26, x, y - 30);
  ctx.quadraticCurveTo(x + 16, y - 26, x + 14, y + 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0c0a09';
  ctx.beginPath();
  ctx.ellipse(x, y - 18, 7, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(251, 146, 60, ${flicker})`;
  ctx.beginPath();
  ctx.arc(x - 3, y - 19, 1.5, 0, Math.PI * 2);
  ctx.arc(x + 3, y - 19, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78350f';
  ctx.fillRect(x - 22, y - 2, 44, 18);
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x - 22, y - 2, 44, 18);
  ctx.beginPath();
  ctx.moveTo(x - 22, y + 7);
  ctx.lineTo(x + 22, y + 7);
  ctx.stroke();
  ctx.fillStyle = `rgba(253, 186, 116, ${0.9 * flicker})`;
  ctx.beginPath();
  ctx.moveTo(x + 14, y - 12);
  ctx.lineTo(x + 18, y - 6);
  ctx.lineTo(x + 14, y);
  ctx.lineTo(x + 10, y - 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgba(249, 115, 22, ${0.18 * flicker})`;
  ctx.beginPath();
  ctx.arc(x + 14, y - 6, 16, 0, Math.PI * 2);
  ctx.fill();
}

function drawDungeonCampfireProp(
  ctx: CanvasRenderingContext2D,
  prop: InteractiveProp,
  time: number,
  starlit: boolean,
  lit: boolean
): void {
  const x = prop.x;
  const y = prop.y;
  const flicker = 0.82 + 0.18 * Math.sin(time * 0.015);
  const auraPulse = 0.72 + 0.28 * Math.sin(time * 0.0045);

  ctx.save();

  if (lit) {
    // Gentle pulsing golden heal aura ring
    ctx.fillStyle = `rgba(251, 191, 36, ${0.14 * auraPulse})`;
    ctx.beginPath();
    ctx.arc(x, y, 42 + auraPulse * 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = starlit
      ? `rgba(250, 204, 21, ${0.42 * auraPulse})`
      : `rgba(52, 211, 153, ${0.38 * auraPulse})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash(RUNE_RING_DASH);
    ctx.beginPath();
    ctx.arc(x, y, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Stone fire pit ring
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.fillStyle = starlit
      ? i % 2 === 0
        ? '#4c1d95'
        : '#6b21a8'
      : i % 2 === 0
        ? '#475569'
        : '#64748b';
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 16, y + Math.sin(a) * 13, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Charred crossed logs
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 10, y - 6);
  ctx.lineTo(x + 10, y + 6);
  ctx.moveTo(x + 10, y - 6);
  ctx.lineTo(x - 10, y + 6);
  ctx.stroke();

  if (!lit) {
    ctx.restore();
    return;
  }

  // Warm crackling multi-layered flames
  const flameH = 16 + Math.sin(time * 0.019) * 3.2;
  ctx.fillStyle = `rgba(251, 146, 60, ${0.42 * flicker})`;
  ctx.beginPath();
  ctx.arc(x, y - 3, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.ellipse(x, y - 4, 9.5, flameH * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(x + Math.sin(time * 0.022) * 1.2, y - 3, 5.8, flameH * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.ellipse(x, y - 1, 2.8, flameH * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rising warm ember sparks
  for (let i = 0; i < 3; i++) {
    const cycle = (time * 0.001 + i * 0.33) % 1;
    const ex = x + Math.sin(cycle * Math.PI * 3 + i * 2) * 7;
    const ey = y - 10 - cycle * 22;
    ctx.fillStyle = starlit
      ? `rgba(254, 240, 138, ${(1 - cycle) * 0.88})`
      : `rgba(253, 186, 116, ${(1 - cycle) * 0.85})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 1.8 * (1 - cycle * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// === P3.3 COZY CLUB LOUNGE (STATIC + ANIMATED + PIN-AND-SWAP DECOR) ===

function drawClubLoungeStatic(ctx: CanvasRenderingContext2D): void {
  // Base warm oak wood tone
  ctx.fillStyle = '#3a2922';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Herringbone oak wood parquet planks (#3a2922 / #463229 alternating chevrons)
  const plankW = 48;
  const plankH = 16;
  ctx.save();
  ctx.strokeStyle = 'rgba(22, 13, 9, 0.36)';
  ctx.lineWidth = 1;
  for (let row = 0; row < Math.ceil(WORLD_HEIGHT / plankH) + 2; row++) {
    const py = row * plankH;
    for (let col = -1; col < Math.ceil(WORLD_WIDTH / plankW) + 2; col++) {
      const px = col * plankW + (row % 2 === 0 ? 0 : plankW * 0.5);
      const isAlt = (row + col) % 2 === 0;
      ctx.fillStyle = isAlt ? '#463229' : '#3a2922';
      ctx.fillRect(px, py, plankW, plankH);
      ctx.strokeRect(px + 0.5, py + 0.5, plankW - 1, plankH - 1);

      // Subtle herringbone diagonal chevron grain seam
      ctx.fillStyle = isAlt ? 'rgba(255, 224, 188, 0.045)' : 'rgba(18, 10, 6, 0.09)';
      ctx.beginPath();
      if (col % 2 === 0) {
        ctx.moveTo(px, py);
        ctx.lineTo(px + plankW * 0.5, py + plankH);
        ctx.lineTo(px, py + plankH);
      } else {
        ctx.moveTo(px + plankW, py);
        ctx.lineTo(px + plankW * 0.5, py + plankH);
        ctx.lineTo(px + plankW, py + plankH);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // Warm perimeter floor vignette for cozy depth
  const vig = ctx.createRadialGradient(600, 390, 180, 600, 400, 680);
  vig.addColorStop(0, 'rgba(251, 191, 36, 0.04)');
  vig.addColorStop(0.7, 'rgba(20, 12, 8, 0.14)');
  vig.addColorStop(1, 'rgba(15, 9, 6, 0.44)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Wainscot perimeter walls (#261a16 with #5c3f31 trim)
  ctx.fillStyle = '#261a16';
  ctx.fillRect(0, 0, WORLD_WIDTH, 58); // North upper wainscot wall
  ctx.fillRect(0, 0, 28, WORLD_HEIGHT); // West wall
  ctx.fillRect(WORLD_WIDTH - 28, 0, 28, WORLD_HEIGHT); // East wall
  ctx.fillRect(0, WORLD_HEIGHT - 28, WORLD_WIDTH, 28); // South wall

  // Carved walnut wainscot inset panels along north wall
  ctx.fillStyle = '#32221b';
  ctx.strokeStyle = '#5c3f31';
  ctx.lineWidth = 1.6;
  for (let wx = 42; wx < WORLD_WIDTH - 42; wx += 86) {
    if (wx > 345 && wx < 455) continue; // West arched window bay
    if (wx > 510 && wx < 685) continue; // Central stone chimney
    if (wx > 745 && wx < 855) continue; // East arched window bay
    roundRectPath(ctx, wx, 14, 70, 34, 4);
    ctx.fill();
    ctx.stroke();
  }

  // Warm oak wainscot trim molding around entire perimeter
  ctx.strokeStyle = '#5c3f31';
  ctx.lineWidth = 5;
  ctx.strokeRect(27, 56, WORLD_WIDTH - 54, WORLD_HEIGHT - 83);
  ctx.strokeStyle = '#855842';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(30, 59, WORLD_WIDTH - 60, WORLD_HEIGHT - 89);

  // Two cozy twilight arched windows on west & east north walls
  for (const winX of [395, 805]) {
    // Soft twilight moonlight wash cast onto floor below window
    const moonWash = ctx.createLinearGradient(winX, 60, winX, 146);
    moonWash.addColorStop(0, 'rgba(165, 180, 252, 0.16)');
    moonWash.addColorStop(1, 'rgba(165, 180, 252, 0)');
    ctx.fillStyle = moonWash;
    ctx.beginPath();
    ctx.moveTo(winX - 36, 60);
    ctx.lineTo(winX + 36, 60);
    ctx.lineTo(winX + 54, 146);
    ctx.lineTo(winX - 54, 146);
    ctx.closePath();
    ctx.fill();

    // Outer wooden arch casing
    ctx.fillStyle = '#4a3125';
    ctx.beginPath();
    ctx.moveTo(winX - 41, 56);
    ctx.lineTo(winX - 41, 30);
    ctx.arc(winX, 30, 41, Math.PI, 0, false);
    ctx.lineTo(winX + 41, 56);
    ctx.closePath();
    ctx.fill();

    // Starry twilight glass pane
    const skyGrad = ctx.createLinearGradient(winX, 4, winX, 54);
    skyGrad.addColorStop(0, '#0f172a');
    skyGrad.addColorStop(0.55, '#312e81');
    skyGrad.addColorStop(1, '#581c87');
    ctx.fillStyle = skyGrad;
    ctx.beginPath();
    ctx.moveTo(winX - 34, 52);
    ctx.lineTo(winX - 34, 30);
    ctx.arc(winX, 30, 34, Math.PI, 0, false);
    ctx.lineTo(winX + 34, 52);
    ctx.closePath();
    ctx.fill();

    // Crisp stars & tiny crescent in glass
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(winX - 16, 22, 1.4, 0, Math.PI * 2);
    ctx.arc(winX + 14, 16, 1.2, 0, Math.PI * 2);
    ctx.arc(winX + 22, 34, 1.1, 0, Math.PI * 2);
    ctx.arc(winX - 22, 38, 1.0, 0, Math.PI * 2);
    ctx.fill();
    if (winX === 395) {
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(winX + 10, 26, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#312e81';
      ctx.beginPath();
      ctx.arc(winX + 12.2, 24.5, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm wooden window mullions & sill
    ctx.strokeStyle = '#7c523d';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(winX, 4);
    ctx.lineTo(winX, 53);
    ctx.moveTo(winX - 34, 32);
    ctx.lineTo(winX + 34, 32);
    ctx.stroke();

    ctx.strokeStyle = '#855842';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(winX - 35, 53);
    ctx.lineTo(winX - 35, 30);
    ctx.arc(winX, 30, 35, Math.PI, 0, false);
    ctx.lineTo(winX + 35, 53);
    ctx.stroke();

    // Wooden window sill ledge
    ctx.fillStyle = '#6b4432';
    roundRectPath(ctx, winX - 45, 52, 90, 7, 3);
    ctx.fill();
    ctx.strokeStyle = '#3b2419';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Subtle brass wall mount plaques behind west & east wall decor slots
  for (const wallX of [255, 945]) {
    ctx.fillStyle = 'rgba(26, 17, 13, 0.45)';
    roundRectPath(ctx, wallX - 26, 70, 52, 10, 4);
    ctx.fill();
    ctx.fillStyle = '#5c3f31';
    roundRectPath(ctx, wallX - 24, 68, 48, 7, 3);
    ctx.fill();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(wallX - 18, 71.5, 2, 0, Math.PI * 2);
    ctx.arc(wallX + 18, 71.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Welcoming stone fireplace hearth centered at (600, 94) (obstacle rect 525, 60, 150, 68)
  // Chimney column extending to north edge
  ctx.fillStyle = '#44403c';
  ctx.fillRect(544, 0, 112, 62);
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 1.6;
  for (let row = 0; row < 4; row++) {
    const sy = row * 15;
    for (let c = 0; c < 4; c++) {
      const sx = 544 + c * 28 + (row % 2 === 0 ? 0 : 12);
      const sw = Math.min(28, 656 - sx);
      if (sw <= 4) continue;
      ctx.fillStyle = (row + c) % 2 === 0 ? '#57534e' : '#44403c';
      ctx.fillRect(sx, sy, sw, 14);
      ctx.strokeRect(sx, sy, sw, 14);
    }
  }

  // Stone hearth floor apron shadow & hearthstone slab
  ctx.fillStyle = 'rgba(15, 9, 6, 0.38)';
  roundRectPath(ctx, 514, 126, 172, 22, 8);
  ctx.fill();
  ctx.fillStyle = '#57534e';
  roundRectPath(ctx, 518, 122, 164, 18, 6);
  ctx.fill();
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Main fireplace stone body (525..675, 60..128)
  ctx.fillStyle = '#44403c';
  roundRectPath(ctx, 525, 60, 150, 68, 7);
  ctx.fill();
  for (let row = 0; row < 4; row++) {
    const sy = 64 + row * 15;
    for (let c = 0; c < 5; c++) {
      const sx = 528 + c * 29 + (row % 2 === 0 ? 0 : 10);
      const sw = Math.min(27, 672 - sx);
      if (sw <= 6) continue;
      ctx.fillStyle = (row + c) % 3 === 0 ? '#68625c' : (row + c) % 2 === 0 ? '#57534e' : '#4a4540';
      roundRectPath(ctx, sx, sy, sw, 13, 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 2.2;
  roundRectPath(ctx, 525, 60, 150, 68, 7);
  ctx.stroke();

  // Arched dark brick firebox opening centered at (600, 128)
  ctx.fillStyle = '#1c1411';
  ctx.beginPath();
  ctx.moveTo(564, 130);
  ctx.lineTo(564, 114);
  ctx.arc(600, 114, 36, Math.PI, 0, false);
  ctx.lineTo(636, 130);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Stacked firewood logs resting inside firebox
  ctx.strokeStyle = '#5c2d16';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(580, 128);
  ctx.lineTo(620, 120);
  ctx.moveTo(620, 128);
  ctx.lineTo(580, 120);
  ctx.stroke();
  ctx.strokeStyle = '#7c3f1d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(586, 125);
  ctx.lineTo(614, 125);
  ctx.stroke();

  // Rich carved oak mantel shelf across top of hearth
  ctx.fillStyle = '#4a2f22';
  roundRectPath(ctx, 514, 58, 172, 16, 5);
  ctx.fill();
  ctx.fillStyle = '#734b38';
  roundRectPath(ctx, 516, 59, 168, 7, 3);
  ctx.fill();
  ctx.strokeStyle = '#261a16';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, 514, 58, 172, 16, 5);
  ctx.stroke();

  // Cozy woven base rug outline at (600, 425)
  const rugX = 600 - CLUB_RUG_W / 2;
  const rugY = 425 - CLUB_RUG_H / 2;
  ctx.fillStyle = 'rgba(28, 18, 13, 0.24)';
  roundRectPath(ctx, rugX - 4, rugY - 4, CLUB_RUG_W + 8, CLUB_RUG_H + 8, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(133, 88, 66, 0.45)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  roundRectPath(ctx, rugX + 4, rugY + 4, CLUB_RUG_W - 8, CLUB_RUG_H - 8, 12);
  ctx.stroke();
  ctx.setLineDash([]);

  // Warm circular oak side tables at (290, 390) and (910, 390) (radius 24 obstacles)
  for (const tx of [290, 910]) {
    ctx.fillStyle = 'rgba(15, 9, 6, 0.34)';
    ctx.beginPath();
    ctx.ellipse(tx, 395, 25, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5c3824';
    ctx.beginPath();
    ctx.arc(tx, 390, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#382014';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#784b31';
    ctx.beginPath();
    ctx.arc(tx, 389, 19.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // 2 Plush Hearth Armchairs at (430, 270) and (770, 270) (facing down)
  for (const ax of [430, 770]) {
    const ay = 270;
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 9, 6, 0.32)';
    roundRectPath(ctx, ax - 28, ay - 17, 56, 42, 14);
    ctx.fill();

    // Walnut wooden outer frame
    ctx.fillStyle = '#4a2f22';
    roundRectPath(ctx, ax - 26, ay - 22, 52, 42, 13);
    ctx.fill();
    ctx.strokeStyle = '#261a16';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Plush backrest cushion
    ctx.fillStyle = '#9a3412';
    roundRectPath(ctx, ax - 22, ay - 20, 44, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#c2410c';
    roundRectPath(ctx, ax - 18, ay - 18, 36, 9, 5);
    ctx.fill();

    // Plush seat cushion
    ctx.fillStyle = '#b45309';
    roundRectPath(ctx, ax - 18, ay - 6, 36, 22, 7);
    ctx.fill();
    ctx.fillStyle = '#d97706';
    roundRectPath(ctx, ax - 14, ay - 3, 28, 14, 5);
    ctx.fill();

    // Rolled armrests
    ctx.fillStyle = '#7c2d12';
    roundRectPath(ctx, ax - 26, ay - 12, 9, 28, 4.5);
    ctx.fill();
    roundRectPath(ctx, ax + 17, ay - 12, 9, 28, 4.5);
    ctx.fill();

    // Subtle golden tuft buttons on backrest
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(ax - 7, ay - 13, 1.5, 0, Math.PI * 2);
    ctx.arc(ax + 7, ay - 13, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2 Velvet Poufs at (430, 525) and (770, 525) (facing up)
  for (const px of [430, 770]) {
    const py = 525;
    ctx.fillStyle = 'rgba(15, 9, 6, 0.3)';
    ctx.beginPath();
    ctx.ellipse(px, py + 4, 23, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.arc(px, py, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#a13d1a';
    ctx.beginPath();
    ctx.arc(px, py - 1, 16, 0, Math.PI * 2);
    ctx.fill();

    // Tufted radial stitching lines
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.35)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * 3, py - 1 + Math.sin(a) * 3);
      ctx.lineTo(px + Math.cos(a) * 15, py - 1 + Math.sin(a) * 15);
      ctx.stroke();
    }

    // Center velvet button
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, py - 1, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vintage Lounge Jukebox at (1005, 268)
  const jx = 1005;
  const jy = 268;
  ctx.fillStyle = 'rgba(15, 9, 6, 0.36)';
  ctx.beginPath();
  ctx.ellipse(jx, jy + 22, 26, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mahogany arched Wurlitzer body
  ctx.fillStyle = '#5c2d16';
  ctx.beginPath();
  ctx.moveTo(jx - 22, jy + 20);
  ctx.lineTo(jx - 22, jy - 8);
  ctx.arc(jx, jy - 8, 22, Math.PI, 0, false);
  ctx.lineTo(jx + 22, jy + 20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#29150b';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Glowing golden tube arch border
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(jx - 17, jy + 15);
  ctx.lineTo(jx - 17, jy - 8);
  ctx.arc(jx, jy - 8, 17, Math.PI, 0, false);
  ctx.lineTo(jx + 17, jy + 15);
  ctx.stroke();

  // Vinyl window
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(jx, jy - 8, 11, Math.PI, 0, false);
  ctx.lineTo(jx + 11, jy - 1);
  ctx.lineTo(jx - 11, jy - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(jx, jy - 6, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Chrome speaker grille slats
  ctx.fillStyle = '#d97706';
  roundRectPath(ctx, jx - 13, jy + 2, 26, 14, 3);
  ctx.fill();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 1.4;
  for (let gx = -8; gx <= 8; gx += 4) {
    ctx.beginPath();
    ctx.moveTo(jx + gx, jy + 4);
    ctx.lineTo(jx + gx, jy + 14);
    ctx.stroke();
  }
}

function drawClubLoungeAnimated(
  ctx: CanvasRenderingContext2D,
  time: number,
  clubLounge: ClubLoungeState | null,
  hoveredPropId: string | null
): void {
  const decor = clubLounge?.decor;
  const canDecorate = Boolean(clubLounge?.canDecorate);
  const emblemId: ClubEmblemId = clubLounge?.emblemId ?? 'sun';

  // 1. Center Rug drawn first UNDER hearth floor wash & players
  const rugItem: ClubDecorItemId = decor?.['center-rug'] ?? 'none';
  if (rugItem !== 'none') {
    drawClubCenterRug(ctx, 600, 425, rugItem, time);
  } else if (canDecorate) {
    drawClubDecorPinSocket(ctx, 600, 425, time, hoveredPropId === 'center-rug');
  }

  // 2. Animated Hearth Fire & Weekly Vibe Glow at (600, 128)
  drawClubHearthFire(ctx, 600, 128, clubLounge?.vibeTier.id ?? 'spark', time);

  // 3. Vintage Jukebox soft pulsing neon arch aura at (1005, 268)
  const jukePulse = 0.65 + 0.35 * Math.sin(time * 0.005);
  ctx.fillStyle = `rgba(251, 191, 36, ${0.14 * jukePulse})`;
  ctx.beginPath();
  ctx.arc(1005, 266, 28, 0, Math.PI * 2);
  ctx.fill();

  // 4. Remaining 9 Safe Pin-and-Swap Decor Slots (wall, corner, table)
  for (let i = 0; i < CLUB_DECOR_SLOTS.length; i++) {
    const slot = CLUB_DECOR_SLOTS[i]!;
    if (slot.id === 'center-rug') continue;
    const itemId: ClubDecorItemId = decor?.[slot.id] ?? 'none';
    if (itemId === 'none') {
      if (canDecorate) {
        drawClubDecorPinSocket(ctx, slot.x, slot.y, time, hoveredPropId === slot.id);
      }
    } else {
      drawClubDecorItem(ctx, slot.id, slot.x, slot.y, itemId, emblemId, time);
    }
  }
}

function drawClubHearthFire(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tierId: 'spark' | 'warm' | 'glowing' | 'radiant',
  time: number
): void {
  const flicker = 0.86 + 0.14 * Math.sin(time * 0.016) + 0.06 * Math.sin(time * 0.037);
  const pulse = 0.72 + 0.28 * Math.sin(time * 0.0042);

  let glowR = 88;
  let flameScale = 0.84;
  let emberCount = 2;
  if (tierId === 'warm') {
    glowR = 132;
    flameScale = 1.02;
    emberCount = 4;
  } else if (tierId === 'glowing') {
    glowR = 176;
    flameScale = 1.18;
    emberCount = 7;
  } else if (tierId === 'radiant') {
    glowR = 224;
    flameScale = 1.34;
    emberCount = 10;
  }

  ctx.save();

  // Layered allocation-free hearth glow & floor wash
  if (tierId === 'radiant') {
    ctx.fillStyle = `rgba(167, 139, 250, ${0.09 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 32, glowR * 1.08, glowR * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(251, 191, 36, ${0.14 * flicker})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 24, glowR * 0.78, glowR * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle pulsing radiant hearth aura ring on floor
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.32 * pulse})`;
    ctx.lineWidth = 1.8;
    ctx.setLineDash(CLUB_HEARTH_AURA_DASH);
    ctx.beginPath();
    ctx.ellipse(x, y + 36, 94 + pulse * 6, 42 + pulse * 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (tierId === 'glowing') {
    ctx.fillStyle = `rgba(244, 114, 182, ${0.08 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 26, glowR, glowR * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(251, 146, 60, ${0.14 * flicker})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 20, glowR * 0.7, glowR * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = `rgba(251, 146, 60, ${(tierId === 'warm' ? 0.14 : 0.1) * flicker})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 16, glowR, glowR * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Intense firebox inner glow
  ctx.fillStyle = `rgba(251, 146, 60, ${0.34 * flicker})`;
  ctx.beginPath();
  ctx.ellipse(x, y - 3, 28 * flameScale, 15 * flameScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer flame tongues
  const sway = Math.sin(time * 0.014) * 2.2;
  ctx.fillStyle = tierId === 'glowing' ? '#fb7185' : '#f97316';
  ctx.beginPath();
  ctx.ellipse(x - 9 * flameScale, y - 5, 8.5 * flameScale, 10 * flameScale * flicker, -0.18, 0, Math.PI * 2);
  ctx.ellipse(x + 9 * flameScale, y - 5, 8.5 * flameScale, 10 * flameScale * flicker, 0.18, 0, Math.PI * 2);
  ctx.ellipse(x + sway * 0.5, y - 8, 12 * flameScale, 14 * flameScale * flicker, 0, 0, Math.PI * 2);
  ctx.fill();

  // Golden mid flame
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(x + sway * 0.4, y - 6, 8.2 * flameScale, 9.6 * flameScale * flicker, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bright warm core
  ctx.fillStyle = tierId === 'radiant' ? '#fef9c3' : '#fffbeb';
  ctx.beginPath();
  ctx.ellipse(x, y - 3, 4.5 * flameScale, 5.2 * flameScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rising golden/violet hearth embers
  for (let i = 0; i < emberCount; i++) {
    const emb = CLUB_HEARTH_EMBERS[i]!;
    const cycle = (time * emb.speed + emb.phase) % 1;
    const ex = x + emb.offsetX * (0.7 + flameScale * 0.28) + Math.sin(cycle * Math.PI * 3 + emb.phase) * emb.swayAmp;
    const ey = y - 8 - cycle * emb.riseH * flameScale;
    const alpha = (cycle < 0.15 ? cycle / 0.15 : 1 - (cycle - 0.15) / 0.85) * 0.92;
    const rad = emb.size * (1 - cycle * 0.38);

    if (tierId === 'radiant' && emb.violet) {
      ctx.fillStyle = `rgba(196, 181, 253, ${alpha})`;
      ctx.save();
      ctx.translate(ex, ey);
      drawFourPointStarPath(ctx, rad * 1.9);
      ctx.fill();
      ctx.restore();
    } else if (tierId === 'glowing' && i % 2 === 1) {
      ctx.fillStyle = `rgba(251, 113, 133, ${alpha})`;
      ctx.beginPath();
      ctx.arc(ex, ey, rad, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(254, 240, 138, ${alpha})`;
      ctx.beginPath();
      ctx.arc(ex, ey, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawClubDecorPinSocket(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  isHovered: boolean
): void {
  const pulse = 0.65 + 0.35 * Math.sin(time * 0.004 + x * 0.02);
  ctx.save();
  ctx.translate(x, y);

  // Subtle warm amber socket pad
  ctx.fillStyle = isHovered
    ? 'rgba(251, 191, 36, 0.28)'
    : `rgba(251, 191, 36, ${0.09 + 0.05 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, 0, isHovered ? 16 : 14, 0, Math.PI * 2);
  ctx.fill();

  // Dashed amber pin ring
  ctx.strokeStyle = isHovered
    ? 'rgba(254, 240, 138, 0.92)'
    : `rgba(251, 191, 36, ${0.42 + 0.2 * pulse})`;
  ctx.lineWidth = isHovered ? 2 : 1.5;
  ctx.setLineDash(CLUB_DECOR_PIN_DASH);
  ctx.beginPath();
  ctx.arc(0, 0, isHovered ? 16 : 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp tiny '+' pin icon
  ctx.strokeStyle = isHovered ? '#fef9c3' : `rgba(253, 224, 71, ${0.65 + 0.2 * pulse})`;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4.5, 0);
  ctx.lineTo(4.5, 0);
  ctx.moveTo(0, -4.5);
  ctx.lineTo(0, 4.5);
  ctx.stroke();

  ctx.restore();
}

function drawClubCenterRug(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  itemId: ClubDecorItemId,
  time: number
): void {
  const left = cx - CLUB_RUG_W / 2;
  const top = cy - CLUB_RUG_H / 2;

  ctx.save();

  // Subtle drop shadow
  ctx.fillStyle = 'rgba(15, 9, 6, 0.28)';
  roundRectPath(ctx, left + 2, top + 4, CLUB_RUG_W, CLUB_RUG_H, 14);
  ctx.fill();

  // Side fringe tassels (left & right edges)
  const fringeColor =
    itemId === 'rug-starlit' ? '#cbd5e1' : itemId === 'rug-meadow' ? '#dcfce7' : '#fef3c7';
  ctx.strokeStyle = fringeColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let fy = top + 14; fy <= top + CLUB_RUG_H - 14; fy += 12) {
    ctx.moveTo(left - 7, fy);
    ctx.lineTo(left + 1, fy);
    ctx.moveTo(left + CLUB_RUG_W - 1, fy);
    ctx.lineTo(left + CLUB_RUG_W + 7, fy);
  }
  ctx.stroke();

  if (itemId === 'rug-sunbeam') {
    // Warm terracotta & golden sunbeam woven rug
    ctx.fillStyle = '#9a3412';
    roundRectPath(ctx, left, top, CLUB_RUG_W, CLUB_RUG_H, 12);
    ctx.fill();

    ctx.fillStyle = '#c2410c';
    roundRectPath(ctx, left + 10, top + 10, CLUB_RUG_W - 20, CLUB_RUG_H - 20, 8);
    ctx.fill();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    roundRectPath(ctx, left + 14, top + 14, CLUB_RUG_W - 28, CLUB_RUG_H - 28, 7);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(254, 243, 199, 0.5)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, left + 22, top + 22, CLUB_RUG_W - 44, CLUB_RUG_H - 44, 5);
    ctx.stroke();

    // Corner golden diamonds
    ctx.fillStyle = '#fde68a';
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        const dx = cx + sx * 118;
        const dy = cy + sy * 54;
        ctx.beginPath();
        ctx.moveTo(dx, dy - 8);
        ctx.lineTo(dx + 8, dy);
        ctx.lineTo(dx, dy + 8);
        ctx.lineTo(dx - 8, dy);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Center radiant sun medallion
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'rug-starlit') {
    // Deep midnight-indigo celestial rug
    ctx.fillStyle = '#1e1b4b';
    roundRectPath(ctx, left, top, CLUB_RUG_W, CLUB_RUG_H, 12);
    ctx.fill();

    ctx.fillStyle = '#312e81';
    roundRectPath(ctx, left + 10, top + 10, CLUB_RUG_W - 20, CLUB_RUG_H - 20, 8);
    ctx.fill();

    ctx.strokeStyle = '#a5b4fc';
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, left + 14, top + 14, CLUB_RUG_W - 28, CLUB_RUG_H - 28, 7);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, left + 22, top + 22, CLUB_RUG_W - 44, CLUB_RUG_H - 44, 5);
    ctx.stroke();

    // Twinkling constellation stars in the corners
    const twinkle = 0.65 + 0.35 * Math.sin(time * 0.003);
    ctx.fillStyle = `rgba(254, 240, 138, ${twinkle})`;
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        ctx.save();
        ctx.translate(cx + sx * 114, cy + sy * 52);
        drawFourPointStarPath(ctx, 8.5);
        ctx.fill();
        ctx.restore();
      }
    }

    // Center starlit compass emblem
    ctx.strokeStyle = '#c4b5fd';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 34, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#fde047';
    drawFourPointStarPath(ctx, 20);
    ctx.fill();
    ctx.fillStyle = '#e0e7ff';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (itemId === 'rug-meadow') {
    // Cozy botanical sage & moss woven rug
    ctx.fillStyle = '#14532d';
    roundRectPath(ctx, left, top, CLUB_RUG_W, CLUB_RUG_H, 12);
    ctx.fill();

    ctx.fillStyle = '#166534';
    roundRectPath(ctx, left + 10, top + 10, CLUB_RUG_W - 20, CLUB_RUG_H - 20, 8);
    ctx.fill();

    ctx.strokeStyle = '#86efac';
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, left + 14, top + 14, CLUB_RUG_W - 28, CLUB_RUG_H - 28, 7);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(254, 249, 195, 0.45)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, left + 22, top + 22, CLUB_RUG_W - 44, CLUB_RUG_H - 44, 5);
    ctx.stroke();

    // Corner botanical blossoms
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        const bx = cx + sx * 116;
        const by = cy + sy * 54;
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.ellipse(bx - 6, by, 5, 2.8, -0.3, 0, Math.PI * 2);
        ctx.ellipse(bx + 6, by, 5, 2.8, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbcfe8';
        ctx.beginPath();
        ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center botanical medallion
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bbf7d0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#fef9c3';
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 11, cy + Math.sin(a) * 9, 6, 4, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawClubDecorItem(
  ctx: CanvasRenderingContext2D,
  slotId: string,
  x: number,
  y: number,
  itemId: ClubDecorItemId,
  clubEmblemId: ClubEmblemId,
  time: number
): void {
  ctx.save();
  // Lift wall slots slightly onto the wall/mantel face while keeping them centered in click range
  const anchorY = slotId === 'hearth-mantel' ? y - 20 : slotId.startsWith('wall-') ? y - 16 : y;
  ctx.translate(x, anchorY);

  switch (itemId) {
    // === WALL DECOR ===
    case 'banner-crest': {
      const def = getClubEmblemDef(clubEmblemId);
      // Hanging wooden dowel with gold finials
      ctx.fillStyle = '#5c3f31';
      roundRectPath(ctx, -22, -24, 44, 4.5, 2);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(-22, -21.8, 3, 0, Math.PI * 2);
      ctx.arc(22, -21.8, 3, 0, Math.PI * 2);
      ctx.fill();

      // Pennant banner cloth shadow & body
      ctx.fillStyle = 'rgba(15, 9, 6, 0.3)';
      ctx.beginPath();
      ctx.moveTo(-16, -18);
      ctx.lineTo(18, -18);
      ctx.lineTo(18, 12);
      ctx.lineTo(1, 24);
      ctx.lineTo(-16, 12);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = def.bg;
      ctx.beginPath();
      ctx.moveTo(-17, -20);
      ctx.lineTo(17, -20);
      ctx.lineTo(17, 10);
      ctx.lineTo(0, 22);
      ctx.lineTo(-17, 10);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = def.primary;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Club's own emblem rendered crisply in center of banner!
      drawClubEmblem(ctx, clubEmblemId, 0, -3, 11.5);
      break;
    }
    case 'hearth-wreath': {
      // Soft shadow
      ctx.fillStyle = 'rgba(15, 9, 6, 0.3)';
      ctx.beginPath();
      ctx.arc(0, 2, 18, 0, Math.PI * 2);
      ctx.fill();

      // Lush evergreen wreath ring
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 4.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Crimson berries & twinkling gold fairy dots
      const glow = 0.65 + 0.35 * Math.sin(time * 0.005);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : `rgba(254, 240, 138, ${glow})`;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 14, Math.sin(a) * 14, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Velvet red ribbon bow at bottom
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.ellipse(-6, 14, 5.5, 3.2, -0.35, 0, Math.PI * 2);
      ctx.ellipse(6, 14, 5.5, 3.2, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(0, 14, 2.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'neon-vibe': {
      const pulse = 0.72 + 0.28 * Math.sin(time * 0.006);
      // Dark rounded backing plaque
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      roundRectPath(ctx, -26, -15, 52, 28, 9);
      ctx.fill();

      // Glowing neon pink outer halo + crisp tube
      ctx.strokeStyle = `rgba(244, 114, 182, ${0.34 * pulse})`;
      ctx.lineWidth = 6;
      roundRectPath(ctx, -24, -13, 48, 24, 7.5);
      ctx.stroke();

      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 2;
      roundRectPath(ctx, -24, -13, 48, 24, 7.5);
      ctx.stroke();

      // Cyan neon wave & golden star spark inside
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 * pulse})`;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-16, 1);
      ctx.quadraticCurveTo(-8, -8, 0, 1);
      ctx.quadraticCurveTo(8, 10, 16, -2);
      ctx.stroke();

      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.save();
      ctx.translate(15, -6);
      ctx.fillStyle = `rgba(254, 240, 138, ${0.7 + 0.3 * pulse})`;
      drawFourPointStarPath(ctx, 4.4);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'star-garland': {
      // Draped golden cord swag
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-28, -14);
      ctx.quadraticCurveTo(0, -2, 28, -14);
      ctx.stroke();

      // 5 gently swaying golden stars & crescent charms
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const gx = -24 + t * 48;
        const gy = -12 + Math.sin(t * Math.PI) * 8;
        const sway = Math.sin(time * 0.004 + i * 1.1) * 1.4;
        const dropLen = i % 2 === 0 ? 11 : 16;

        ctx.strokeStyle = 'rgba(253, 224, 71, 0.75)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + sway, gy + dropLen);
        ctx.stroke();

        ctx.save();
        ctx.translate(gx + sway, gy + dropLen + 2);
        const tw = 0.72 + 0.28 * Math.sin(time * 0.005 + i * 1.5);
        ctx.fillStyle = `rgba(254, 240, 138, ${tw})`;
        drawFourPointStarPath(ctx, i % 2 === 0 ? 4.4 : 5.4);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    // === CORNER DECOR ===
    case 'potted-sakura': {
      const sway = Math.sin(time * 0.0025 + x) * 1.8;
      // Floor shadow
      ctx.fillStyle = 'rgba(15, 9, 6, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 17, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Terracotta pot
      ctx.fillStyle = '#c2410c';
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.lineTo(9, 15);
      ctx.lineTo(-9, 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ea580c';
      roundRectPath(ctx, -14, -3, 28, 5, 2);
      ctx.fill();

      // Gnarled wooden trunk
      ctx.strokeStyle = '#5c3317';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-3, -10, sway * 0.4, -20);
      ctx.stroke();

      // Lush pink sakura blossom canopy
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(sway, -24, 16, 0, Math.PI * 2);
      ctx.arc(-11 + sway, -18, 11, 0, Math.PI * 2);
      ctx.arc(11 + sway, -19, 11, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fbcfe8';
      ctx.beginPath();
      ctx.arc(-5 + sway, -28, 8, 0, Math.PI * 2);
      ctx.arc(7 + sway, -23, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff1f2';
      ctx.beginPath();
      ctx.arc(-6 + sway, -30, 2.2, 0, Math.PI * 2);
      ctx.arc(8 + sway, -25, 1.8, 0, Math.PI * 2);
      ctx.arc(1 + sway, -18, 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'lantern-tree': {
      const pulse = 0.78 + 0.22 * Math.sin(time * 0.005 + x);
      // Base shadow & carved wooden stand
      ctx.fillStyle = 'rgba(15, 9, 6, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 16, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#451a03';
      roundRectPath(ctx, -11, 10, 22, 7, 3);
      ctx.fill();

      // Tall dark curved wood tree branches
      ctx.strokeStyle = '#5c3317';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 11);
      ctx.lineTo(0, -28);
      ctx.moveTo(0, -16);
      ctx.quadraticCurveTo(-11, -20, -16, -15);
      ctx.moveTo(0, -22);
      ctx.quadraticCurveTo(11, -26, 16, -20);
      ctx.stroke();

      // 3 warm glowing hanging paper lanterns
      for (let i = 0; i < 3; i++) {
        const lx = i === 0 ? -16 : i === 1 ? 16 : 0;
        const ly = i === 0 ? -7 : i === 1 ? -12 : -22;
        const sw = Math.sin(time * 0.0038 + i * 1.4) * 1.3;

        ctx.fillStyle = `rgba(251, 146, 60, ${0.22 * pulse})`;
        ctx.beginPath();
        ctx.arc(lx + sw, ly, 13, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = i === 1 ? '#fb7185' : '#f97316';
        ctx.beginPath();
        ctx.ellipse(lx + sw, ly, 5.2, 6.4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.ellipse(lx + sw, ly, 2.5, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#451a03';
        ctx.fillRect(lx + sw - 3, ly - 6.8, 6, 1.8);
        ctx.fillRect(lx + sw - 2.6, ly + 5.2, 5.2, 1.6);
      }
      break;
    }
    case 'cat-tower': {
      // Floor shadow
      ctx.fillStyle = 'rgba(15, 9, 6, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 15, 20, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Plush beige base platform
      ctx.fillStyle = '#d6c3a5';
      roundRectPath(ctx, -18, 6, 36, 10, 4);
      ctx.fill();
      ctx.strokeStyle = '#8c7355';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Sisal rope scratching post
      ctx.fillStyle = '#b89468';
      ctx.fillRect(-5, -20, 10, 27);
      ctx.strokeStyle = '#785a38';
      ctx.lineWidth = 1;
      for (let sy = -17; sy <= 4; sy += 4) {
        ctx.beginPath();
        ctx.moveTo(-5, sy);
        ctx.lineTo(5, sy);
        ctx.stroke();
      }

      // Cozy middle cubby perch
      ctx.fillStyle = '#e7d7be';
      roundRectPath(ctx, -17, -8, 16, 11, 3.5);
      ctx.fill();
      ctx.fillStyle = '#4a3728';
      ctx.beginPath();
      ctx.arc(-9, -1, 4.2, Math.PI, 0, false);
      ctx.lineTo(-4.8, 3);
      ctx.lineTo(-13.2, 3);
      ctx.closePath();
      ctx.fill();

      // Top plush perch bed
      ctx.fillStyle = '#f3e8d2';
      roundRectPath(ctx, -14, -26, 28, 9, 4.5);
      ctx.fill();
      ctx.strokeStyle = '#a68b67';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Dangling pom-pom toy
      const pomSway = Math.sin(time * 0.0045) * 2.2;
      ctx.strokeStyle = '#a68b67';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(11, -17);
      ctx.lineTo(12 + pomSway, -9);
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(12 + pomSway, -8, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Curled-up sleeping ginger cat on top perch!
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.ellipse(0, -25, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tiny cat ears
      ctx.beginPath();
      ctx.moveTo(-6, -28);
      ctx.lineTo(-8, -33);
      ctx.lineTo(-3, -30);
      ctx.moveTo(-2, -29);
      ctx.lineTo(0, -33);
      ctx.lineTo(2, -29);
      ctx.fill();
      break;
    }
    case 'vinyl-rack': {
      // Floor shadow
      ctx.fillStyle = 'rgba(15, 9, 6, 0.34)';
      roundRectPath(ctx, -20, 9, 40, 10, 4);
      ctx.fill();

      // Mid-century walnut vinyl console legs & cabinet
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-14, 10);
      ctx.lineTo(-16, 16);
      ctx.moveTo(14, 10);
      ctx.lineTo(16, 16);
      ctx.stroke();

      ctx.fillStyle = '#6b3e26';
      roundRectPath(ctx, -19, -12, 38, 24, 4);
      ctx.fill();
      ctx.strokeStyle = '#3b1e0e';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Shelved LP record spines
      ctx.fillStyle = '#29150b';
      ctx.fillRect(-15, -5, 30, 14);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = CLUB_VINYL_SPINE_COLORS[i]!;
        ctx.fillRect(-13 + i * 4.6, -4, 3.2, 12);
      }

      // Spinning turntable record on top
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(0, -14, 12, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.ellipse(0, -14, 3.8, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Gleaming vinyl highlight rotating gently
      const gleamA = time * 0.004;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.beginPath();
      ctx.arc(Math.cos(gleamA) * 7, -14 + Math.sin(gleamA) * 2.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    // === TABLE DECOR ===
    case 'tea-service': {
      // Porcelain serving doily
      ctx.fillStyle = 'rgba(255, 251, 235, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 14, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ceramic teapot with gold trim
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(-4, -1, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(-4, -5.5, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Two tiny teacups
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(7, -3, 3.4, 0, Math.PI * 2);
      ctx.arc(6, 4.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(7, -3, 1.9, 0, Math.PI * 2);
      ctx.arc(6, 4.5, 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Gentle rising steam curl
      const drift = Math.sin(time * 0.005) * 1.8;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -8);
      ctx.quadraticCurveTo(-6 + drift, -12, -3 + drift * 0.5, -16);
      ctx.stroke();
      break;
    }
    case 'mini-bonsai': {
      // Glazed celadon ceramic dish
      ctx.fillStyle = '#0f766e';
      roundRectPath(ctx, -11, 2, 22, 8, 3);
      ctx.fill();
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Sculpted curving bonsai trunk
      ctx.strokeStyle = '#5c3317';
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 3);
      ctx.quadraticCurveTo(-6, -4, 1, -11);
      ctx.stroke();

      // Layered emerald foliage pads
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.ellipse(-7, -7, 7, 4.2, -0.15, 0, Math.PI * 2);
      ctx.ellipse(5, -13, 8.5, 4.8, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(-7, -8.2, 4.5, 2.3, -0.15, 0, Math.PI * 2);
      ctx.ellipse(5, -14.5, 5.5, 2.6, 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'trophy-pedestal': {
      // Crimson velvet mini pedestal
      ctx.fillStyle = '#881337';
      roundRectPath(ctx, -9, 3, 18, 8, 2.5);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Golden trophy stem & chalice cup
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-2, -3, 4, 7);
      ctx.beginPath();
      ctx.moveTo(-8, -14);
      ctx.lineTo(8, -14);
      ctx.quadraticCurveTo(7, -2, 0, -2);
      ctx.quadraticCurveTo(-7, -2, -8, -14);
      ctx.closePath();
      ctx.fill();

      // Trophy handles
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-8, -10, 3, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(8, -10, 3, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      // Shimmering glint star on trophy rim
      const twinkle = 0.5 + 0.5 * Math.sin(time * 0.007);
      ctx.save();
      ctx.translate(4, -14);
      ctx.fillStyle = `rgba(254, 249, 195, ${0.55 + 0.45 * twinkle})`;
      drawFourPointStarPath(ctx, 3.8 + twinkle * 1.2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'snack-platter': {
      // Wooden tiered pastry tray
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.ellipse(0, 2, 14, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Golden croissant
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.ellipse(-5, 0, 5.5, 3.2, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.ellipse(-5.5, -0.8, 2.8, 1.3, -0.4, 0, Math.PI * 2);
      ctx.fill();

      // Pink & matcha macarons
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(5.5, -2.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(4.5, 4.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-1, 5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      break;
  }

  ctx.restore();
}

function drawClubLoungeStringLights(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();

  // Warm draped string light cable across top beam (3 graceful swags)
  ctx.strokeStyle = 'rgba(68, 44, 32, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(40, 24);
  ctx.quadraticCurveTo(220, 62, 400, 24);
  ctx.quadraticCurveTo(600, 66, 800, 24);
  ctx.quadraticCurveTo(980, 62, 1160, 24);
  ctx.stroke();

  // 15 warm glowing Edison/fairy bulbs along the swags
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const bx = 40 + t * 1120;
    const segT = (t * 3) % 1;
    const sag = Math.sin(segT * Math.PI) * 20;
    const by = 25 + sag;
    const glow = 0.72 + 0.28 * Math.sin(time * 0.0038 + i * 0.9);

    ctx.fillStyle = `rgba(251, 191, 36, ${0.22 * glow})`;
    ctx.beginPath();
    ctx.arc(bx, by, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(254, 243, 199, ${0.82 + 0.18 * glow})`;
    ctx.beginPath();
    ctx.arc(bx, by, 3.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft warm floating lounge dust motes
  for (let i = 0; i < CLUB_LOUNGE_MOTES.length; i++) {
    const m = CLUB_LOUNGE_MOTES[i]!;
    const mx = m.x + Math.sin(time * 0.0007 + m.phase) * 16;
    const my = m.y + Math.cos(time * 0.0005 + m.phase) * 12;
    const alpha = 0.2 + 0.3 * Math.abs(Math.sin(time * 0.0016 + m.phase));
    ctx.fillStyle = `rgba(254, 243, 199, ${alpha})`;
    ctx.beginPath();
    ctx.arc(mx, my, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
