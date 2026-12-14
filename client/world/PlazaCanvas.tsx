import { useEffect, useRef, type RefObject } from 'react';
import type {
  BrewCompletedEvent,
  BrewStationState,
  JamNoteEvent,
} from '@shared/activities';
import type { ClubLoungeState } from '@shared/clubs';
import { FISHING_LUCK_RADIUS } from '@shared/codex';
import {
  getCombatGearDef,
  type CombatEnemyState,
  type CombatSnapshotState,
  type CombatVfxEvent,
  type DungeonRunState,
} from '@shared/combat';
import { TREAT_DEFS } from '@shared/economy';
import type {
  SketchSessionState,
  TabletopSessionState,
  TileFlipState,
} from '@shared/minigames';
import type {
  ChatScope,
  Direction,
  MarketStallState,
  PlayerState,
  TreatGiftEvent,
} from '@shared/protocol';
import type { LiveEntityCoord } from '../hooks/usePlazaSocket';
import {
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PROXIMITY_CHAT_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  findPath,
  findTriggeredPortal,
  getRoomDefinition,
  resolveCollisions,
  type InteractiveProp,
  type RoomId,
  type WorldPoint,
} from '@shared/world';
import { roundRectPath, vectorToDirection } from './canvasUtils';
import { drawAvatarSprite } from './drawAvatar';
import {
  drawFishingLineAndBobber,
  drawMarketStallCounter,
  drawMarketStallSign,
  drawRoomForegroundEffects,
  drawRoomGround,
  type DrawPlazaOptions,
} from './drawPlaza';

export const NPC_INTERACT_RANGE = 76;
export const NPC_DIALOGUE_DISMISS_RANGE = 115;

interface PlazaCanvasProps {
  roomId: string;
  chatScope?: ChatScope;
  players: PlayerState[];
  liveCoordsRef?: RefObject<Map<string, LiveEntityCoord>>;
  selfId: string | null;
  selectedTargetId?: string | null;
  activeNpcDialogueId?: string | null;
  mutedPlayerIds?: ReadonlySet<string>;
  hiddenPlayerIds?: ReadonlySet<string>;
  followTargetId?: string | null;
  celebrationEndsAt?: number | null;
  treatEvents?: readonly TreatGiftEvent[];
  stalls?: readonly MarketStallState[];
  brews?: readonly BrewStationState[];
  brewEvents?: readonly BrewCompletedEvent[];
  jamNotes?: readonly JamNoteEvent[];
  tabletops?: readonly TabletopSessionState[];
  sketch?: SketchSessionState | null;
  tileFlip?: TileFlipState | null;
  combatState?: CombatSnapshotState | null;
  combatVfx?: readonly CombatVfxEvent[];
  dungeon?: DungeonRunState | null;
  clubLounge?: ClubLoungeState | null;
  aimRef?: RefObject<{ x: number; y: number }>;
  jamMode?: boolean;
  availableErrandNpcIds?: ReadonlySet<string>;
  activeErrandNpcId?: string | null;
  previewMode?: boolean;
  sitRequest?: { x: number; y: number; facing: Direction; nonce: number } | null;
  walkToNpcRequest?: { npcId: string; nonce: number } | null;
  onMove: (x: number, y: number, facing: Direction, seated?: boolean) => void;
  onSwitchRoom: (roomId: RoomId, spawn?: { x: number; y: number }) => void;
  onSelectPlayer?: (player: PlayerState | null) => void;
  onSelectStall?: (stall: MarketStallState) => void;
  onInteractNpc?: (npc: PlayerState) => void;
  onCloseNpcDialogue?: () => void;
  onContextMenuPlayer?: (player: PlayerState, clientX: number, clientY: number) => void;
  onStopFollow?: () => void;
  onNearbyPropChange?: (prop: InteractiveProp | null) => void;
  onNearbyNpcChange?: (npc: PlayerState | null) => void;
  onPropInteract?: (prop: InteractiveProp) => void;
  onFirstMove?: () => void;
  onCombatCast?: (slot: 0 | 1 | 2 | 3, aimX: number, aimY: number) => void;
  onCombatDodge?: (dirX: number, dirY: number) => void;
}

interface RenderEntity {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: Direction;
  walkPhase: number;
  isMoving: boolean;
  seated: boolean;
}

interface ClickRipple {
  x: number;
  y: number;
  createdAt: number;
}

const PREVIEW_NPCS: PlayerState[] = [
  { id: 'preview-milo', username: 'Milo', provider: 'npc', avatarId: 'mochi', x: 285, y: 195, facing: 'down' },
  { id: 'preview-pip', username: 'Pip', provider: 'npc', avatarId: 'sprout', x: 745, y: 320, facing: 'left' },
  { id: 'preview-nova', username: 'Nova', provider: 'npc', avatarId: 'cosmo', x: 335, y: 615, facing: 'left' },
  { id: 'preview-pixel', username: 'Pixel', provider: 'npc', avatarId: 'pixel', x: 920, y: 625, facing: 'up' },
];

const MOVE_KEYS = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
]);

function isTypingInField(): boolean {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || (active as HTMLElement).isContentEditable;
}

function directionToVector(facing: Direction): { x: number; y: number } {
  switch (facing) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

export function PlazaCanvas(props: PlazaCanvasProps) {
  const { previewMode = false } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const clubLoungeRef = useRef<ClubLoungeState | null>(props.clubLounge ?? null);
  clubLoungeRef.current = props.clubLounge ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const entities = new Map<string, RenderEntity>();
    const getPlayerPos = (playerId: string) => entities.get(playerId);
    const drawOptions: DrawPlazaOptions = { getPlayerPos };
    const pressedKeys = new Set<string>();
    const ripples: ClickRipple[] = [];
    const camera = { x: 600, y: 400 };
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = window.devicePixelRatio || 1;
    let waypoints: WorldPoint[] = [];
    let hoverWorld: WorldPoint | null = null;
    let lastSendTime = 0;
    let portalCooldownUntil = performance.now() + 900;
    let lastRoomId: string = propsRef.current.roomId;
    let lastNearbyPropId: string | null = null;
    let lastNearbyNpcId: string | null = null;
    let lastHandledSitNonce = -1;
    let lastHandledWalkNpcNonce = -1;
    let pendingNpcInteractId: string | null = null;
    let pendingNpcRepathed = false;
    let pendingPropInteractId: string | null = null;
    let pendingStallMatId: string | null = null;
    let lastCursor = '';
    let lastReconcileNonce = 0;
    let hasMovedOnce = false;
    let animId = 0;
    let lastFrameTime = performance.now();

    const getOffset = () => ({
      offsetX: Math.round(viewW / 2 - camera.x),
      offsetY: Math.round(viewH / 2 - camera.y),
    });

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const { offsetX, offsetY } = getOffset();
      return { x: clientX - rect.left - offsetX, y: clientY - rect.top - offsetY };
    };

    const findAvatarAt = (worldPt: WorldPoint): PlayerState | null => {
      const { players, selfId, hiddenPlayerIds } = propsRef.current;
      let closest: PlayerState | null = null;
      let bestDistSq = 24 * 24;
      for (const p of players) {
        if (p.id === selfId || hiddenPlayerIds?.has(p.id)) continue;
        const ent = entities.get(p.id);
        const px = ent?.x ?? p.x;
        const py = (ent?.y ?? p.y) - 6;
        const dx = worldPt.x - px;
        const dy = worldPt.y - py;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = p;
        }
      }
      return closest;
    };

    const findEnemyAt = (worldPt: WorldPoint): CombatEnemyState | null => {
      const enemies = propsRef.current.combatState?.enemies;
      if (!enemies || enemies.length === 0) return null;
      let closest: CombatEnemyState | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i]!;
        if (!enemy.alive) continue;
        const hitR = enemy.radius + 10;
        const dx = worldPt.x - enemy.x;
        const dy = worldPt.y - enemy.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= hitR * hitR && distSq < bestDistSq) {
          bestDistSq = distSq;
          closest = enemy;
        }
      }
      return closest;
    };

    const findNearestEnemy = (x: number, y: number, maxDist: number): CombatEnemyState | null => {
      const enemies = propsRef.current.combatState?.enemies;
      if (!enemies || enemies.length === 0) return null;
      let closest: CombatEnemyState | null = null;
      let bestDistSq = maxDist * maxDist;
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i]!;
        if (!enemy.alive) continue;
        const dx = enemy.x - x;
        const dy = enemy.y - y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = enemy;
        }
      }
      return closest;
    };

    const findPropAt = (worldPt: WorldPoint, roomId: string): InteractiveProp | null => {
      const roomProps = getRoomDefinition(roomId).props;
      const canDecorate = Boolean(clubLoungeRef.current?.canDecorate);
      let closest: InteractiveProp | null = null;
      let bestDistSq = 32 * 32;
      for (const prop of roomProps) {
        if (prop.kind === 'club_decor_slot' && !canDecorate) continue;
        const dx = worldPt.x - prop.x;
        const dy = worldPt.y - prop.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = prop;
        }
      }
      return closest;
    };

    const findInteractableNearestProp = (
      roomId: string,
      x: number,
      y: number
    ): InteractiveProp | null => {
      const roomProps = getRoomDefinition(roomId).props;
      const canDecorate = Boolean(clubLoungeRef.current?.canDecorate);
      let nearest: InteractiveProp | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < roomProps.length; i++) {
        const prop = roomProps[i]!;
        if (prop.kind === 'club_decor_slot' && !canDecorate) continue;
        const dx = x - prop.x;
        const dy = y - prop.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= prop.radius * prop.radius && distSq < bestDistSq) {
          bestDistSq = distSq;
          nearest = prop;
        }
      }
      return nearest;
    };

    const findNearestNpc = (
      selfEnt: RenderEntity,
      players: PlayerState[]
    ): PlayerState | null => {
      let closest: PlayerState | null = null;
      let bestDistSq = NPC_INTERACT_RANGE * NPC_INTERACT_RANGE;
      for (const p of players) {
        if (p.provider !== 'npc') continue;
        const ent = entities.get(p.id);
        const nx = ent?.x ?? p.x;
        const ny = ent?.y ?? p.y;
        const dx = selfEnt.x - nx;
        const dy = selfEnt.y - ny;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = p;
        }
      }
      return closest;
    };

    const isPointOnStallSign = (worldPt: WorldPoint, stall: MarketStallState): boolean => {
      const dx = Math.abs(worldPt.x - stall.x);
      const dy = worldPt.y - stall.y;
      return dx <= 74 && dy >= -72 && dy <= -36;
    };

    const findStallAt = (
      worldPt: WorldPoint,
      stalls?: readonly MarketStallState[]
    ): MarketStallState | null => {
      if (!stalls || stalls.length === 0) return null;
      let hitSign: MarketStallState | null = null;
      let bestSignDx = Infinity;
      let hitCounter: MarketStallState | null = null;
      let bestCounterDx = Infinity;

      for (let i = 0; i < stalls.length; i++) {
        const stall = stalls[i]!;
        const adx = Math.abs(worldPt.x - stall.x);
        const dy = worldPt.y - stall.y;
        if (adx <= 74 && dy >= -72 && dy <= -36 && adx < bestSignDx) {
          bestSignDx = adx;
          hitSign = stall;
        } else if (adx <= 48 && dy >= -36 && dy <= 36 && adx < bestCounterDx) {
          bestCounterDx = adx;
          hitCounter = stall;
        }
      }
      return hitSign ?? hitCounter;
    };

    const initiateStallInteract = (stall: MarketStallState) => {
      const cur = propsRef.current;
      cur.onSelectPlayer?.(null);
      if (cur.followTargetId) cur.onStopFollow?.();
      pendingNpcInteractId = null;
      pendingNpcRepathed = false;
      pendingPropInteractId = null;

      const selfEnt = cur.selfId ? entities.get(cur.selfId) : null;
      if (
        !selfEnt ||
        stall.ownerConnectionId === cur.selfId ||
        Math.hypot(selfEnt.x - stall.x, selfEnt.y - stall.y) <= 88
      ) {
        pendingStallMatId = null;
        waypoints = [];
        cur.onSelectStall?.(stall);
        return;
      }

      pendingStallMatId = stall.matId;
      waypoints = findPath(
        cur.roomId,
        { x: selfEnt.x, y: selfEnt.y },
        { x: stall.x, y: stall.y + 38 }
      );
      const dest = waypoints[waypoints.length - 1];
      if (dest) {
        ripples.push({ x: dest.x, y: dest.y, createdAt: performance.now() });
      }
      if (!hasMovedOnce && waypoints.length > 0) {
        hasMovedOnce = true;
        cur.onFirstMove?.();
      }
    };

    const initiateNpcInteract = (npc: PlayerState) => {
      const cur = propsRef.current;
      if (cur.followTargetId) cur.onStopFollow?.();
      pendingPropInteractId = null;
      pendingStallMatId = null;

      const selfEnt = cur.selfId ? entities.get(cur.selfId) : null;
      const npcEnt = entities.get(npc.id);
      const nx = npcEnt?.x ?? npc.x;
      const ny = npcEnt?.y ?? npc.y;

      if (!selfEnt) {
        cur.onInteractNpc?.(npc);
        return;
      }

      const dist = Math.hypot(selfEnt.x - nx, selfEnt.y - ny);
      if (dist <= NPC_INTERACT_RANGE) {
        pendingNpcInteractId = null;
        pendingNpcRepathed = false;
        waypoints = [];
        if (dist > 0.1) {
          selfEnt.facing = vectorToDirection(nx - selfEnt.x, ny - selfEnt.y);
          cur.onMove(selfEnt.x, selfEnt.y, selfEnt.facing, selfEnt.seated);
          lastSendTime = performance.now();
        }
        cur.onInteractNpc?.(npc);
      } else {
        pendingNpcInteractId = npc.id;
        pendingNpcRepathed = false;
        waypoints = findPath(cur.roomId, { x: selfEnt.x, y: selfEnt.y }, { x: nx, y: ny });
        if (!hasMovedOnce && waypoints.length > 0) {
          hasMovedOnce = true;
          cur.onFirstMove?.();
        }
      }
    };

    const handleResize = () => {
      dpr = window.devicePixelRatio || 1;
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (previewMode || isTypingInField()) return;
      const key = e.key.toLowerCase();
      if (getRoomDefinition(propsRef.current.roomId).combatEnabled) {
        if ((key === '1' || key === '2' || key === '3' || key === '4') && !e.repeat) {
          const { selfId, onCombatCast } = propsRef.current;
          if (onCombatCast) {
            e.preventDefault();
            const selfEnt = selfId ? entities.get(selfId) : null;
            let aimX = 600;
            let aimY = 400;
            if (hoverWorld) {
              aimX = hoverWorld.x;
              aimY = hoverWorld.y;
            } else if (selfEnt) {
              const nearest = findNearestEnemy(selfEnt.x, selfEnt.y, 320);
              if (nearest) {
                aimX = nearest.x;
                aimY = nearest.y;
              } else {
                const dir = directionToVector(selfEnt.facing);
                aimX = selfEnt.x + dir.x * 120;
                aimY = selfEnt.y + dir.y * 120;
              }
            }
            if (selfEnt) {
              const dx = aimX - selfEnt.x;
              const dy = aimY - selfEnt.y;
              if (dx * dx + dy * dy > 1) {
                selfEnt.facing = vectorToDirection(dx, dy);
              }
            }
            onCombatCast((Number(key) - 1) as 0 | 1 | 2 | 3, aimX, aimY);
            return;
          }
        }
        if (e.code === 'Space' && !e.repeat) {
          const { selfId, onCombatDodge } = propsRef.current;
          if (onCombatDodge) {
            e.preventDefault();
            let dx = 0;
            let dy = 0;
            if (pressedKeys.has('w') || pressedKeys.has('arrowup')) dy -= 1;
            if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) dy += 1;
            if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) dx -= 1;
            if (pressedKeys.has('d') || pressedKeys.has('arrowright')) dx += 1;
            if (dx === 0 && dy === 0) {
              const selfEnt = selfId ? entities.get(selfId) : null;
              const dir = directionToVector(selfEnt?.facing ?? 'down');
              dx = dir.x;
              dy = dir.y;
            }
            onCombatDodge(dx, dy);
            return;
          }
        }
      }
      if (key === 'e' && !e.repeat) {
        const {
          selfId,
          roomId,
          players,
          onPropInteract,
          onSelectPlayer,
          onInteractNpc,
          onMove,
        } = propsRef.current;
        const selfEnt = selfId ? entities.get(selfId) : null;
        if (selfEnt) {
          const prop = findInteractableNearestProp(roomId, selfEnt.x, selfEnt.y);
          if (prop) {
            e.preventDefault();
            onPropInteract?.(prop);
            return;
          }
          const nearNpc = findNearestNpc(selfEnt, players);
          if (nearNpc) {
            e.preventDefault();
            const npcEnt = entities.get(nearNpc.id);
            const nx = npcEnt?.x ?? nearNpc.x;
            const ny = npcEnt?.y ?? nearNpc.y;
            if (Math.hypot(nx - selfEnt.x, ny - selfEnt.y) > 0.1) {
              selfEnt.facing = vectorToDirection(nx - selfEnt.x, ny - selfEnt.y);
              onMove(selfEnt.x, selfEnt.y, selfEnt.facing, selfEnt.seated);
              lastSendTime = performance.now();
            }
            onSelectPlayer?.(nearNpc);
            onInteractNpc?.(nearNpc);
            return;
          }
        }
      }
      if (MOVE_KEYS.has(key)) {
        if (propsRef.current.jamMode && (key === 'a' || key === 's' || key === 'd')) {
          return;
        }
        pressedKeys.add(key);
        waypoints = [];
        pendingNpcInteractId = null;
        pendingNpcRepathed = false;
        pendingPropInteractId = null;
        pendingStallMatId = null;
        if (propsRef.current.followTargetId) propsRef.current.onStopFollow?.();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => pressedKeys.delete(e.key.toLowerCase());
    const handleBlur = () => pressedKeys.clear();

    const handlePointerDown = (e: PointerEvent) => {
      if (previewMode || e.button !== 0) return;
      const {
        selfId,
        roomId,
        stalls,
        onSelectPlayer,
        onPropInteract,
        onFirstMove,
        onCombatCast,
      } = propsRef.current;
      const worldPt = screenToWorld(e.clientX, e.clientY);

      if (getRoomDefinition(roomId).combatEnabled && onCombatCast) {
        const hitEnemy = findEnemyAt(worldPt);
        if (hitEnemy) {
          const aim = propsRef.current.aimRef?.current;
          if (aim) {
            aim.x = hitEnemy.x;
            aim.y = hitEnemy.y;
          }
          const selfEnt = selfId ? entities.get(selfId) : null;
          if (selfEnt) {
            const dx = hitEnemy.x - selfEnt.x;
            const dy = hitEnemy.y - selfEnt.y;
            if (dx * dx + dy * dy > 1) {
              selfEnt.facing = vectorToDirection(dx, dy);
              propsRef.current.onMove(selfEnt.x, selfEnt.y, selfEnt.facing, selfEnt.seated);
              lastSendTime = performance.now();
            }
          }
          onCombatCast(0, hitEnemy.x, hitEnemy.y);
          return;
        }
      }

      const clickedStall = findStallAt(worldPt, stalls);
      if (clickedStall && isPointOnStallSign(worldPt, clickedStall)) {
        initiateStallInteract(clickedStall);
        return;
      }

      const hitAvatar = findAvatarAt(worldPt);
      if (hitAvatar) {
        pendingStallMatId = null;
        onSelectPlayer?.(hitAvatar);
        if (hitAvatar.provider === 'npc') {
          initiateNpcInteract(hitAvatar);
        }
        return;
      }

      if (clickedStall) {
        initiateStallInteract(clickedStall);
        return;
      }

      const clickedProp = findPropAt(worldPt, roomId);
      if (clickedProp) {
        onSelectPlayer?.(null);
        if (propsRef.current.followTargetId) propsRef.current.onStopFollow?.();
        pendingNpcInteractId = null;
        pendingNpcRepathed = false;
        pendingStallMatId = null;

        const selfEnt = selfId ? entities.get(selfId) : null;
        if (
          selfEnt &&
          Math.hypot(selfEnt.x - clickedProp.x, selfEnt.y - clickedProp.y) <= clickedProp.radius
        ) {
          pendingPropInteractId = null;
          waypoints = [];
          onPropInteract?.(clickedProp);
        } else if (selfEnt) {
          pendingPropInteractId = clickedProp.id;
          waypoints = findPath(
            roomId,
            { x: selfEnt.x, y: selfEnt.y },
            { x: clickedProp.x, y: clickedProp.y }
          );
          const dest = waypoints[waypoints.length - 1];
          if (dest) {
            ripples.push({ x: dest.x, y: dest.y, createdAt: performance.now() });
          }
          if (!hasMovedOnce && waypoints.length > 0) {
            hasMovedOnce = true;
            onFirstMove?.();
          }
        }
        return;
      }

      pendingNpcInteractId = null;
      pendingNpcRepathed = false;
      pendingPropInteractId = null;
      pendingStallMatId = null;
      onSelectPlayer?.(null);
      if (propsRef.current.followTargetId) propsRef.current.onStopFollow?.();
      const selfEnt = selfId ? entities.get(selfId) : null;
      const path = selfEnt
        ? findPath(roomId, { x: selfEnt.x, y: selfEnt.y }, worldPt)
        : [resolveCollisions(worldPt.x, worldPt.y, PLAYER_RADIUS, roomId)];
      waypoints = path;
      const dest = path[path.length - 1];
      if (dest) {
        ripples.push({ x: dest.x, y: dest.y, createdAt: performance.now() });
      }
      if (!hasMovedOnce && path.length > 0) {
        hasMovedOnce = true;
        onFirstMove?.();
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (previewMode) return;
      const hit = findAvatarAt(screenToWorld(e.clientX, e.clientY));
      if (hit) {
        e.preventDefault();
        propsRef.current.onSelectPlayer?.(hit);
        propsRef.current.onContextMenuPlayer?.(hit, e.clientX, e.clientY);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!previewMode) {
        hoverWorld = screenToWorld(e.clientX, e.clientY);
        const aim = propsRef.current.aimRef?.current;
        if (aim) {
          aim.x = hoverWorld.x;
          aim.y = hoverWorld.y;
        }
      }
    };
    const handlePointerLeave = () => {
      hoverWorld = null;
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('contextmenu', handleContextMenu);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerleave', handlePointerLeave);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
      lastFrameTime = now;

      const cur = propsRef.current;
      if (cur.roomId !== lastRoomId) {
        lastRoomId = cur.roomId;
        entities.clear();
        waypoints = [];
        ripples.length = 0;
        pendingNpcInteractId = null;
        pendingNpcRepathed = false;
        pendingPropInteractId = null;
        pendingStallMatId = null;
        portalCooldownUntil = now + 1500;
      }

      const activePlayers =
        previewMode && cur.players.length === 0 ? PREVIEW_NPCS : cur.players;

      // Sync render entities with roster + zero-React-churn liveCoordsRef
      const liveCoords = cur.liveCoordsRef?.current;
      const liveIds = new Set<string>();
      for (const p of activePlayers) {
        liveIds.add(p.id);
        const live = liveCoords?.get(p.id);
        const existing = entities.get(p.id);
        if (!existing) {
          const sx = live?.x ?? p.x;
          const sy = live?.y ?? p.y;
          entities.set(p.id, {
            x: sx,
            y: sy,
            targetX: sx,
            targetY: sy,
            facing: live?.facing ?? p.facing,
            walkPhase: 0,
            isMoving: false,
            seated: live?.seated ?? Boolean(p.seated),
          });
        } else if (p.id !== cur.selfId) {
          existing.targetX = live?.x ?? p.x;
          existing.targetY = live?.y ?? p.y;
          existing.facing = live?.facing ?? p.facing;
          existing.seated = live?.seated ?? Boolean(p.seated);
        } else if (live?.reconcileNonce && live.reconcileNonce !== lastReconcileNonce) {
          lastReconcileNonce = live.reconcileNonce;
          existing.x = live.x;
          existing.y = live.y;
          existing.facing = live.facing;
          existing.seated = live.seated;
          waypoints = [];
        }
      }
      for (const id of entities.keys()) {
        if (!liveIds.has(id)) entities.delete(id);
      }

      // Local player movement, sitting, props & portals
      const selfEntity = !previewMode && cur.selfId ? entities.get(cur.selfId) : undefined;
      if (selfEntity) {
        if (cur.sitRequest && cur.sitRequest.nonce !== lastHandledSitNonce) {
          lastHandledSitNonce = cur.sitRequest.nonce;
          waypoints = [];
          pendingNpcInteractId = null;
          pendingNpcRepathed = false;
          pendingPropInteractId = null;
          pendingStallMatId = null;
          selfEntity.x = cur.sitRequest.x;
          selfEntity.y = cur.sitRequest.y;
          selfEntity.facing = cur.sitRequest.facing;
          selfEntity.isMoving = false;
          selfEntity.seated = true;
          cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, true);
          lastSendTime = now;
        }

        if (
          cur.walkToNpcRequest &&
          cur.walkToNpcRequest.nonce !== lastHandledWalkNpcNonce
        ) {
          lastHandledWalkNpcNonce = cur.walkToNpcRequest.nonce;
          const npc = activePlayers.find((p) => p.id === cur.walkToNpcRequest!.npcId);
          if (npc) {
            initiateNpcInteract(npc);
          }
        }

        let moveX = 0;
        let moveY = 0;
        if (pressedKeys.has('w') || pressedKeys.has('arrowup')) moveY -= 1;
        if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) moveY += 1;
        if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) moveX -= 1;
        if (pressedKeys.has('d') || pressedKeys.has('arrowright')) moveX += 1;

        let isMoving = false;
        if (moveX !== 0 || moveY !== 0) {
          selfEntity.seated = false;
          const len = Math.hypot(moveX, moveY) || 1;
          const next = resolveCollisions(
            selfEntity.x + (moveX / len) * PLAYER_SPEED * dt,
            selfEntity.y + (moveY / len) * PLAYER_SPEED * dt,
            PLAYER_RADIUS,
            cur.roomId
          );
          selfEntity.x = next.x;
          selfEntity.y = next.y;
          selfEntity.facing = vectorToDirection(moveX, moveY);
          isMoving = true;
          if (!hasMovedOnce) {
            hasMovedOnce = true;
            cur.onFirstMove?.();
          }
        } else if (waypoints.length > 0) {
          selfEntity.seated = false;
          let remaining = PLAYER_SPEED * dt;
          while (waypoints.length > 0 && remaining > 0) {
            const target = waypoints[0]!;
            const dx = target.x - selfEntity.x;
            const dy = target.y - selfEntity.y;
            const dist = Math.hypot(dx, dy);

            if (dist <= Math.max(4, remaining)) {
              const snapped = resolveCollisions(target.x, target.y, PLAYER_RADIUS, cur.roomId);
              selfEntity.x = snapped.x;
              selfEntity.y = snapped.y;
              if (dist > 0.1) selfEntity.facing = vectorToDirection(dx, dy);
              waypoints.shift();
              remaining -= dist;
              isMoving = true;
            } else {
              const prevX = selfEntity.x;
              const prevY = selfEntity.y;
              const next = resolveCollisions(
                selfEntity.x + (dx / dist) * remaining,
                selfEntity.y + (dy / dist) * remaining,
                PLAYER_RADIUS,
                cur.roomId
              );
              selfEntity.x = next.x;
              selfEntity.y = next.y;
              selfEntity.facing = vectorToDirection(dx, dy);
              isMoving = true;
              if (Math.hypot(next.x - prevX, next.y - prevY) < remaining * 0.12) {
                waypoints = [];
              }
              break;
            }
          }
          if (waypoints.length === 0) {
            cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
            lastSendTime = now;
          }
        } else if (cur.followTargetId) {
          const targetEnt = entities.get(cur.followTargetId);
          if (targetEnt) {
            const dx = targetEnt.x - selfEntity.x;
            const dy = targetEnt.y - selfEntity.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 44) {
              selfEntity.seated = false;
              const step = Math.min(dist - 38, PLAYER_SPEED * dt);
              const next = resolveCollisions(
                selfEntity.x + (dx / dist) * step,
                selfEntity.y + (dy / dist) * step,
                PLAYER_RADIUS,
                cur.roomId
              );
              selfEntity.x = next.x;
              selfEntity.y = next.y;
              selfEntity.facing = vectorToDirection(dx, dy);
              isMoving = true;
            }
          }
        }

        const wasMoving = selfEntity.isMoving;
        selfEntity.isMoving = isMoving;
        if (isMoving) {
          selfEntity.walkPhase += dt * 13;
          if (now - lastSendTime > 55) {
            cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
            lastSendTime = now;
          }
        } else if (wasMoving) {
          cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
          lastSendTime = now;
        }

        if (pendingNpcInteractId) {
          const targetNpc = activePlayers.find((p) => p.id === pendingNpcInteractId);
          if (!targetNpc) {
            pendingNpcInteractId = null;
            pendingNpcRepathed = false;
          } else {
            const npcEnt = entities.get(targetNpc.id);
            const nx = npcEnt?.x ?? targetNpc.x;
            const ny = npcEnt?.y ?? targetNpc.y;
            const dist = Math.hypot(selfEntity.x - nx, selfEntity.y - ny);
            if (dist <= NPC_INTERACT_RANGE) {
              pendingNpcInteractId = null;
              pendingNpcRepathed = false;
              waypoints = [];
              selfEntity.isMoving = false;
              if (dist > 0.1) {
                selfEntity.facing = vectorToDirection(nx - selfEntity.x, ny - selfEntity.y);
              }
              cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
              lastSendTime = now;
              cur.onInteractNpc?.(targetNpc);
            } else if (waypoints.length === 0) {
              if (!pendingNpcRepathed) {
                pendingNpcRepathed = true;
                waypoints = findPath(
                  cur.roomId,
                  { x: selfEntity.x, y: selfEntity.y },
                  { x: nx, y: ny }
                );
                if (waypoints.length === 0) {
                  pendingNpcInteractId = null;
                  pendingNpcRepathed = false;
                }
              } else {
                pendingNpcInteractId = null;
                pendingNpcRepathed = false;
              }
            }
          }
        }

        if (pendingPropInteractId) {
          const targetProp = getRoomDefinition(cur.roomId).props.find(
            (pr) => pr.id === pendingPropInteractId
          );
          if (
            !targetProp ||
            (targetProp.kind === 'club_decor_slot' && !clubLoungeRef.current?.canDecorate)
          ) {
            pendingPropInteractId = null;
          } else if (
            Math.hypot(selfEntity.x - targetProp.x, selfEntity.y - targetProp.y) <=
            targetProp.radius
          ) {
            pendingPropInteractId = null;
            waypoints = [];
            selfEntity.isMoving = false;
            cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
            lastSendTime = now;
            cur.onPropInteract?.(targetProp);
          } else if (waypoints.length === 0) {
            pendingPropInteractId = null;
          }
        }

        if (pendingStallMatId) {
          let targetStall: MarketStallState | null = null;
          const stallsList = cur.stalls;
          if (stallsList) {
            for (let i = 0; i < stallsList.length; i++) {
              const s = stallsList[i]!;
              if (s.matId === pendingStallMatId) {
                targetStall = s;
                break;
              }
            }
          }
          if (!targetStall) {
            pendingStallMatId = null;
          } else {
            const dist = Math.hypot(selfEntity.x - targetStall.x, selfEntity.y - targetStall.y);
            if (dist <= 92) {
              pendingStallMatId = null;
              waypoints = [];
              selfEntity.isMoving = false;
              if (dist > 0.1) {
                selfEntity.facing = vectorToDirection(
                  targetStall.x - selfEntity.x,
                  targetStall.y - selfEntity.y
                );
              }
              cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
              lastSendTime = now;
              cur.onSelectStall?.(targetStall);
            } else if (waypoints.length === 0) {
              pendingStallMatId = null;
            }
          }
        }

        if (cur.activeNpcDialogueId) {
          const dlgEnt = entities.get(cur.activeNpcDialogueId);
          const dlgPlayer = dlgEnt
            ? null
            : activePlayers.find((p) => p.id === cur.activeNpcDialogueId);
          const nx = dlgEnt?.x ?? dlgPlayer?.x;
          const ny = dlgEnt?.y ?? dlgPlayer?.y;
          if (
            nx === undefined ||
            ny === undefined ||
            Math.hypot(selfEntity.x - nx, selfEntity.y - ny) > NPC_DIALOGUE_DISMISS_RANGE
          ) {
            cur.onCloseNpcDialogue?.();
          }
        }

        const nearProp = findInteractableNearestProp(cur.roomId, selfEntity.x, selfEntity.y);
        const nearPropId = nearProp?.id ?? null;
        if (nearPropId !== lastNearbyPropId) {
          lastNearbyPropId = nearPropId;
          cur.onNearbyPropChange?.(nearProp);
        }

        const nearNpc = findNearestNpc(selfEntity, activePlayers);
        const nearNpcId = nearNpc?.id ?? null;
        if (nearNpcId !== lastNearbyNpcId) {
          lastNearbyNpcId = nearNpcId;
          cur.onNearbyNpcChange?.(nearNpc);
        }

        if (now >= portalCooldownUntil) {
          const portal = findTriggeredPortal(cur.roomId, selfEntity.x, selfEntity.y);
          if (portal) {
            portalCooldownUntil = now + 2000;
            waypoints = [];
            cur.onSwitchRoom(portal.targetRoomId, { x: portal.spawnX, y: portal.spawnY });
          }
        }
      }

      // Smooth interpolation for remote players & NPCs
      const lerpFactor = 1 - Math.exp(-9 * dt);
      for (const [id, ent] of entities.entries()) {
        if (id === cur.selfId) continue;
        const dx = ent.targetX - ent.x;
        const dy = ent.targetY - ent.y;
        if (dx * dx + dy * dy > 0.64) {
          ent.x += dx * lerpFactor;
          ent.y += dy * lerpFactor;
          ent.isMoving = true;
          ent.walkPhase += dt * 11;
        } else {
          ent.x = ent.targetX;
          ent.y = ent.targetY;
          ent.isMoving = false;
        }
      }

      // Smooth camera tracking
      let camX = previewMode
        ? WORLD_WIDTH / 2 + Math.sin(now * 0.00025) * 90
        : (selfEntity?.x ?? WORLD_WIDTH / 2);
      let camY = previewMode
        ? WORLD_HEIGHT / 2 + Math.cos(now * 0.0002) * 55
        : (selfEntity?.y ?? WORLD_HEIGHT / 2);

      camX =
        viewW < WORLD_WIDTH
          ? Math.max(viewW / 2, Math.min(WORLD_WIDTH - viewW / 2, camX))
          : WORLD_WIDTH / 2;
      camY =
        viewH < WORLD_HEIGHT
          ? Math.max(viewH / 2, Math.min(WORLD_HEIGHT - viewH / 2, camY))
          : WORLD_HEIGHT / 2;

      const camSmooth = 1 - Math.exp(-7 * dt);
      camera.x += (camX - camera.x) * camSmooth;
      camera.y += (camY - camera.y) * camSmooth;

      const hoveredEnemy =
        !previewMode && hoverWorld && getRoomDefinition(cur.roomId).combatEnabled
          ? findEnemyAt(hoverWorld)
          : null;
      const rawHoveredStall =
        !previewMode && hoverWorld ? findStallAt(hoverWorld, cur.stalls) : null;
      const hoveringStallSign =
        rawHoveredStall !== null &&
        hoverWorld !== null &&
        isPointOnStallSign(hoverWorld, rawHoveredStall);
      const hoveredAvatar =
        !previewMode && hoverWorld && !hoveringStallSign ? findAvatarAt(hoverWorld) : null;
      const hoveredStall = hoveredAvatar ? null : rawHoveredStall;
      const rawHoveredProp =
        !previewMode && hoverWorld && !hoveredAvatar && !hoveredStall && !hoveredEnemy
          ? findPropAt(hoverWorld, cur.roomId)
          : null;
      let hoveredProp = rawHoveredProp;
      if (hoveredProp && cur.stalls && cur.stalls.length > 0) {
        for (let i = 0; i < cur.stalls.length; i++) {
          if (cur.stalls[i]!.matId === hoveredProp.id) {
            hoveredProp = null;
            break;
          }
        }
      }
      const nextCursor =
        !previewMode && (hoveredEnemy || hoveredAvatar || hoveredProp || hoveredStall)
          ? 'pointer'
          : 'default';
      if (nextCursor !== lastCursor) {
        lastCursor = nextCursor;
        canvas.style.cursor = nextCursor;
      }

      // Render pass
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = getRoomDefinition(cur.roomId).backdropColor;
      ctx.fillRect(0, 0, viewW, viewH);

      const { offsetX, offsetY } = getOffset();
      const wallNow = Date.now();
      drawOptions.brews = cur.brews;
      drawOptions.brewEvents = cur.brewEvents;
      drawOptions.jamNotes = cur.jamNotes;
      drawOptions.tabletops = cur.tabletops;
      drawOptions.sketch = cur.sketch;
      drawOptions.tileFlip = cur.tileFlip;
      drawOptions.combatState = cur.combatState;
      drawOptions.combatVfx = cur.combatVfx;
      drawOptions.dungeon = cur.dungeon;
      drawOptions.clubLounge = clubLoungeRef.current;
      drawOptions.hoveredPropId = hoveredProp?.id ?? null;
      drawOptions.wallNow = wallNow;

      ctx.save();
      ctx.translate(offsetX, offsetY);

      drawRoomGround(ctx, now, cur.roomId, drawOptions);

      // Lantern Market pop-up stall counters (ground layer, beneath avatars)
      if (cur.stalls && cur.stalls.length > 0) {
        for (let i = 0; i < cur.stalls.length; i++) {
          const stall = cur.stalls[i]!;
          drawMarketStallCounter(ctx, stall, hoveredStall?.matId === stall.matId);
        }
      }

      // Proximity chat earshot ring
      if (!previewMode && cur.chatScope === 'nearby' && selfEntity) {
        ctx.save();
        ctx.fillStyle = 'rgba(129, 140, 248, 0.08)';
        ctx.strokeStyle = 'rgba(165, 180, 252, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(selfEntity.x, selfEntity.y, PROXIMITY_CHAT_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Hover reticle (open ground only)
      if (
        !previewMode &&
        hoverWorld &&
        !hoveredEnemy &&
        !hoveredAvatar &&
        !hoveredProp &&
        !hoveredStall &&
        hoverWorld.x > 20 &&
        hoverWorld.x < WORLD_WIDTH - 20 &&
        hoverWorld.y > 20 &&
        hoverWorld.y < WORLD_HEIGHT - 20
      ) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(hoverWorld.x, hoverWorld.y, 12, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Interactive prop luminous hover ring
      if (hoveredProp) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
        const ringRx = 24 + pulse * 3;
        const ringRy = 12 + pulse * 1.6;
        ctx.save();
        ctx.fillStyle = `rgba(254, 240, 138, ${0.1 + pulse * 0.07})`;
        ctx.beginPath();
        ctx.ellipse(hoveredProp.x, hoveredProp.y + 4, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(254, 243, 199, ${0.62 + pulse * 0.28})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(hoveredProp.x, hoveredProp.y + 4, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Click ripples & target dot
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rip = ripples[i]!;
        const age = now - rip.createdAt;
        if (age > 550) {
          ripples.splice(i, 1);
          continue;
        }
        const progress = age / 550;
        ctx.strokeStyle = `rgba(254, 240, 138, ${1 - progress})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(rip.x, rip.y, 8 + progress * 22, 4 + progress * 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (!previewMode && waypoints.length > 0 && selfEntity) {
        ctx.save();
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(selfEntity.x, selfEntity.y + 8);
        for (const wp of waypoints) {
          ctx.lineTo(wp.x, wp.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        const dest = waypoints[waypoints.length - 1]!;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
        ctx.beginPath();
        ctx.ellipse(dest.x, dest.y, 5, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!previewMode && cur.followTargetId && selfEntity) {
        const targetEnt = entities.get(cur.followTargetId);
        if (targetEnt) {
          ctx.save();
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.moveTo(selfEntity.x, selfEntity.y + 8);
          ctx.lineTo(targetEnt.x, targetEnt.y + 8);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      // Y-sorted avatars
      const sorted = [...activePlayers].sort(
        (a, b) => (entities.get(a.id)?.y ?? a.y) - (entities.get(b.id)?.y ?? b.y)
      );

      for (const p of sorted) {
        if (p.id !== cur.selfId && cur.hiddenPlayerIds?.has(p.id)) continue;
        const ent = entities.get(p.id);
        if (!ent) continue;

        const isMuted = Boolean(cur.mutedPlayerIds?.has(p.id));
        const speech =
          !isMuted && p.lastMessage && wallNow - p.lastMessage.timestamp < 7500
            ? {
              text: p.lastMessage.text,
              ageMs: wallNow - p.lastMessage.timestamp,
              scope: p.lastMessage.scope,
            }
            : null;
        const emote =
          !isMuted && p.lastEmote && wallNow - p.lastEmote.timestamp < 3200
            ? { emote: p.lastEmote.emote, ageMs: wallNow - p.lastEmote.timestamp }
            : null;

        const errandBadge =
          cur.activeErrandNpcId === p.id
            ? 'active'
            : cur.availableErrandNpcIds?.has(p.id)
              ? 'available'
              : null;

        const combatPlayer = cur.combatState?.players.find((cp) => cp.connectionId === p.id);
        const cloakColor = combatPlayer
          ? (getCombatGearDef(combatPlayer.loadout.cloakId)?.cloakColor ?? null)
          : null;
        const weaponTrailColor = combatPlayer
          ? (getCombatGearDef(combatPlayer.loadout.weaponId)?.weaponTrailColor ??
              getCombatGearDef(combatPlayer.loadout.cloakId)?.weaponTrailColor ??
              null)
          : null;
        const dodgeGlow = Boolean(combatPlayer && combatPlayer.dodgeIframeUntil > wallNow);

        drawAvatarSprite(ctx, {
          x: ent.x,
          y: ent.y,
          avatarId: p.avatarId,
          avatarCustom: p.avatarCustom,
          facing: ent.facing,
          walkPhase: ent.walkPhase,
          isMoving: ent.isMoving,
          seated: ent.seated,
          time: now,
          username: p.username,
          statusText: p.statusText,
          nameColor: p.nameColor,
          provider: p.provider,
          isSelf: p.id === cur.selfId,
          isHovered: hoveredAvatar?.id === p.id,
          isTargeted: cur.selectedTargetId === p.id,
          heldItemId: p.heldItemId,
          errandBadge,
          speech,
          emote,
          cloakColor,
          weaponTrailColor,
          dodgeGlow,
          clubBadge: p.clubBadge ?? null,
        });
      }

      // Fishing rods, lines, bobbers & social +Luck aura
      const luckRadiusSq = FISHING_LUCK_RADIUS * FISHING_LUCK_RADIUS;
      for (let i = 0; i < sorted.length; i++) {
        const p = sorted[i]!;
        if (!p.fishing) continue;
        if (p.id !== cur.selfId && cur.hiddenPlayerIds?.has(p.id)) continue;
        const ent = entities.get(p.id);
        if (!ent) continue;

        let hasLuckAura = false;
        const pBaseId = p.id.split('#')[0] ?? p.id;
        for (let j = 0; j < sorted.length; j++) {
          const other = sorted[j]!;
          if (other.id === p.id || other.provider === 'npc') continue;
          if ((other.id.split('#')[0] ?? other.id) === pBaseId) continue;
          if (other.id !== cur.selfId && cur.hiddenPlayerIds?.has(other.id)) continue;
          const otherEnt = entities.get(other.id);
          if (!otherEnt) continue;
          const dx = otherEnt.x - ent.x;
          const dy = otherEnt.y - ent.y;
          if (dx * dx + dy * dy <= luckRadiusSq) {
            hasLuckAura = true;
            break;
          }
        }

        if (hasLuckAura) {
          const shimmer = 0.55 + 0.45 * Math.sin(now * 0.005 + i);
          const rx = 23 + shimmer * 3;
          const ry = 10.5 + shimmer * 1.4;
          ctx.save();
          ctx.fillStyle = `rgba(250, 204, 21, ${0.12 * shimmer})`;
          ctx.beginPath();
          ctx.ellipse(ent.x, ent.y + 12, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(253, 224, 71, ${0.55 + shimmer * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(ent.x, ent.y + 12, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#fef9c3';
          for (let k = 0; k < 3; k++) {
            const ang = now * 0.0022 + k * ((Math.PI * 2) / 3);
            ctx.beginPath();
            ctx.arc(
              ent.x + Math.cos(ang) * rx,
              ent.y + 12 + Math.sin(ang) * ry,
              2,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
          ctx.restore();
        }

        drawFishingLineAndBobber(ctx, ent.x, ent.y, p.fishing, now);
      }

      // Lantern Market pop-up stall floating overhead signs (above avatars, before foreground)
      if (cur.stalls && cur.stalls.length > 0) {
        for (let i = 0; i < cur.stalls.length; i++) {
          const stall = cur.stalls[i]!;
          drawMarketStallSign(ctx, stall, now, hoveredStall?.matId === stall.matId);
        }
      }

      // Active Treat Gifting bursts (expanding warm golden/pink ring + rising treat emoji)
      if (cur.treatEvents && cur.treatEvents.length > 0) {
        for (const ev of cur.treatEvents) {
          const age = wallNow - ev.timestamp;
          if (age < 0 || age >= 3400) continue;
          const progress = age / 3400;
          const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
          const emoji = TREAT_DEFS[ev.treat]?.emoji ?? (ev.treat === 'blossom' ? '🌸' : '☕');
          const isBlossom = ev.treat === 'blossom';

          for (let side = 0; side < 2; side++) {
            const targetId = side === 0 ? ev.fromId : ev.toId;
            if (side === 1 && targetId === ev.fromId) continue;
            const ent = entities.get(targetId);
            if (!ent) continue;

            // Warm expanding golden/pink ring at avatar's feet
            const ringProgress = Math.min(1, progress * 1.45);
            const ringAlpha = (1 - ringProgress) * 0.85;
            if (ringAlpha > 0.01) {
              ctx.save();
              ctx.strokeStyle = isBlossom
                ? `rgba(244, 114, 182, ${ringAlpha})`
                : `rgba(250, 204, 21, ${ringAlpha})`;
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.ellipse(
                ent.x,
                ent.y + 12,
                16 + ringProgress * 28,
                7.5 + ringProgress * 13,
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();

              ctx.strokeStyle = isBlossom
                ? `rgba(250, 204, 21, ${ringAlpha * 0.7})`
                : `rgba(244, 114, 182, ${ringAlpha * 0.7})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.ellipse(
                ent.x,
                ent.y + 12,
                11 + ringProgress * 20,
                5 + ringProgress * 9.5,
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();
              ctx.restore();
            }

            // Rising floating treat emoji with gentle fade-out
            const rise = progress * 38;
            const swayX = Math.sin(progress * Math.PI * 3 + side) * 5;
            const popScale = progress < 0.12 ? 0.55 + (progress / 0.12) * 0.55 : 1.05;

            ctx.save();
            ctx.globalAlpha = Math.max(0, alpha);
            ctx.translate(ent.x + swayX, ent.y - 34 - rise);
            ctx.scale(popScale, popScale);

            ctx.fillStyle = isBlossom
              ? 'rgba(253, 242, 248, 0.94)'
              : 'rgba(254, 252, 232, 0.94)';
            ctx.beginPath();
            ctx.arc(0, 0, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = isBlossom
              ? 'rgba(244, 114, 182, 0.65)'
              : 'rgba(250, 204, 21, 0.75)';
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.font = '17px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(emoji, 0, 1);
            ctx.restore();
          }
        }
      }

      drawRoomForegroundEffects(
        ctx,
        now,
        cur.roomId,
        Boolean(cur.celebrationEndsAt && wallNow < cur.celebrationEndsAt),
        drawOptions
      );

      // Crisp floating micro-label pill above hovered interactive prop
      if (hoveredProp) {
        ctx.save();
        ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
        const label = hoveredProp.label;
        const pillW = ctx.measureText(label).width + 14;
        const pillH = 20;
        const pillX = hoveredProp.x - pillW / 2;
        const pillY = hoveredProp.y - 44;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        roundRectPath(ctx, pillX, pillY, pillW, pillH, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#fef9c3';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, hoveredProp.x, pillY + pillH / 2 + 0.5);
        ctx.restore();
      }
      ctx.restore();

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('contextmenu', handleContextMenu);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [previewMode]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 block touch-none select-none cursor-default"
      aria-label="PixelPlaza 2D hangout world"
    />
  );
}
