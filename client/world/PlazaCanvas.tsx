import { useEffect, useRef, type RefObject } from 'react';
import type { ChatScope, Direction, PlayerState } from '@shared/protocol';
import type { LiveEntityCoord } from '../hooks/usePlazaSocket';
import {
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PROXIMITY_CHAT_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  findNearestProp,
  findPath,
  findTriggeredPortal,
  getRoomDefinition,
  resolveCollisions,
  type InteractiveProp,
  type RoomId,
  type WorldPoint,
} from '@shared/world';
import { vectorToDirection } from './canvasUtils';
import { drawAvatarSprite } from './drawAvatar';
import { drawRoomForegroundEffects, drawRoomGround } from './drawPlaza';

interface PlazaCanvasProps {
  roomId: RoomId;
  chatScope?: ChatScope;
  players: PlayerState[];
  liveCoordsRef?: RefObject<Map<string, LiveEntityCoord>>;
  selfId: string | null;
  mutedPlayerIds?: ReadonlySet<string>;
  hiddenPlayerIds?: ReadonlySet<string>;
  followTargetId?: string | null;
  previewMode?: boolean;
  sitRequest?: { x: number; y: number; facing: Direction; nonce: number } | null;
  onMove: (x: number, y: number, facing: Direction, seated?: boolean) => void;
  onSwitchRoom: (roomId: RoomId, spawn?: { x: number; y: number }) => void;
  onSelectPlayer?: (player: PlayerState | null) => void;
  onStopFollow?: () => void;
  onNearbyPropChange?: (prop: InteractiveProp | null) => void;
  onPropInteract?: (prop: InteractiveProp) => void;
  onFirstMove?: () => void;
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

export function PlazaCanvas(props: PlazaCanvasProps) {
  const { previewMode = false } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const entities = new Map<string, RenderEntity>();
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
    let lastRoomId: RoomId = propsRef.current.roomId;
    let lastNearbyPropId: string | null = null;
    let lastHandledSitNonce = -1;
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
      if (key === 'e' && !e.repeat) {
        const { selfId, roomId, onPropInteract } = propsRef.current;
        const selfEnt = selfId ? entities.get(selfId) : null;
        const prop = selfEnt ? findNearestProp(roomId, selfEnt.x, selfEnt.y) : null;
        if (prop) {
          e.preventDefault();
          onPropInteract?.(prop);
          return;
        }
      }
      if (MOVE_KEYS.has(key)) {
        pressedKeys.add(key);
        waypoints = [];
        if (propsRef.current.followTargetId) propsRef.current.onStopFollow?.();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => pressedKeys.delete(e.key.toLowerCase());
    const handleBlur = () => pressedKeys.clear();

    const handlePointerDown = (e: PointerEvent) => {
      if (previewMode || e.button !== 0) return;
      const { players, selfId, hiddenPlayerIds, roomId, onSelectPlayer, onFirstMove } =
        propsRef.current;
      const worldPt = screenToWorld(e.clientX, e.clientY);

      for (const p of players) {
        if (p.id === selfId || hiddenPlayerIds?.has(p.id)) continue;
        const ent = entities.get(p.id);
        const px = ent?.x ?? p.x;
        const py = (ent?.y ?? p.y) - 6;
        if (Math.hypot(worldPt.x - px, worldPt.y - py) <= 24) {
          onSelectPlayer?.(p);
          return;
        }
      }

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

    const handlePointerMove = (e: PointerEvent) => {
      if (!previewMode) hoverWorld = screenToWorld(e.clientX, e.clientY);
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
          selfEntity.x = cur.sitRequest.x;
          selfEntity.y = cur.sitRequest.y;
          selfEntity.facing = cur.sitRequest.facing;
          selfEntity.isMoving = false;
          selfEntity.seated = true;
          cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, true);
          lastSendTime = now;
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

        const nearProp = findNearestProp(cur.roomId, selfEntity.x, selfEntity.y);
        const nearPropId = nearProp?.id ?? null;
        if (nearPropId !== lastNearbyPropId) {
          lastNearbyPropId = nearPropId;
          cur.onNearbyPropChange?.(nearProp);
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

      // Render pass
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = getRoomDefinition(cur.roomId).backdropColor;
      ctx.fillRect(0, 0, viewW, viewH);

      const { offsetX, offsetY } = getOffset();
      ctx.save();
      ctx.translate(offsetX, offsetY);

      drawRoomGround(ctx, now, cur.roomId);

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

      // Hover reticle
      if (
        !previewMode &&
        hoverWorld &&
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
      const wallNow = Date.now();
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
          speech,
          emote,
        });
      }

      drawRoomForegroundEffects(ctx, now, cur.roomId);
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
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [previewMode]);

  return (
    <canvas
      ref={canvasRef}
      className={`fixed inset-0 block touch-none select-none ${
        previewMode ? 'cursor-default' : 'cursor-pointer'
      }`}
      aria-label="PixelPlaza 2D hangout world"
    />
  );
}
