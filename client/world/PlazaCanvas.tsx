import { useEffect, useRef } from 'react';
import type { ChatScope, Direction, PlayerState } from '@shared/protocol';
import {
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PROXIMITY_CHAT_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  findNearestProp,
  findTriggeredPortal,
  getRoomDefinition,
  resolveCollisions,
  type InteractiveProp,
  type RoomId,
} from '@shared/world';
import { drawAvatarSprite } from './drawAvatar';
import { drawRoomForegroundEffects, drawRoomGround } from './drawPlaza';

interface PlazaCanvasProps {
  roomId: RoomId;
  chatScope?: ChatScope;
  players: PlayerState[];
  selfId: string | null;
  mutedPlayerIds?: readonly string[];
  hiddenPlayerIds?: readonly string[];
  previewMode?: boolean;
  sitRequest?: { x: number; y: number; facing: Direction; nonce: number } | null;
  onMove: (x: number, y: number, facing: Direction, seated?: boolean) => void;
  onSwitchRoom: (roomId: RoomId, spawn?: { x: number; y: number }) => void;
  onSelectPlayer?: (player: PlayerState | null) => void;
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
  {
    id: 'preview-milo',
    username: 'Milo',
    provider: 'npc',
    avatarId: 'mochi',
    x: 285,
    y: 195,
    facing: 'down',
  },
  {
    id: 'preview-pip',
    username: 'Pip',
    provider: 'npc',
    avatarId: 'sprout',
    x: 745,
    y: 320,
    facing: 'left',
  },
  {
    id: 'preview-nova',
    username: 'Nova',
    provider: 'npc',
    avatarId: 'cosmo',
    x: 335,
    y: 615,
    facing: 'left',
  },
  {
    id: 'preview-pixel',
    username: 'Pixel',
    provider: 'npc',
    avatarId: 'pixel',
    x: 920,
    y: 625,
    facing: 'up',
  },
];

function isTypingInField(): boolean {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || (active as HTMLElement).isContentEditable;
}

export function PlazaCanvas({
  roomId,
  chatScope = 'room',
  players,
  selfId,
  mutedPlayerIds = [],
  hiddenPlayerIds = [],
  previewMode = false,
  sitRequest = null,
  onMove,
  onSwitchRoom,
  onSelectPlayer,
  onNearbyPropChange,
  onPropInteract,
  onFirstMove,
}: PlazaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const roomIdRef = useRef<RoomId>(roomId);
  const chatScopeRef = useRef<ChatScope>(chatScope);
  const playersRef = useRef<PlayerState[]>(players);
  const selfIdRef = useRef<string | null>(selfId);
  const mutedIdsRef = useRef<readonly string[]>(mutedPlayerIds);
  const hiddenIdsRef = useRef<readonly string[]>(hiddenPlayerIds);
  const sitRequestRef = useRef(sitRequest);
  const onMoveRef = useRef(onMove);
  const onSwitchRoomRef = useRef(onSwitchRoom);
  const onSelectPlayerRef = useRef(onSelectPlayer);
  const onNearbyPropChangeRef = useRef(onNearbyPropChange);
  const onPropInteractRef = useRef(onPropInteract);
  const onFirstMoveRef = useRef(onFirstMove);

  roomIdRef.current = roomId;
  chatScopeRef.current = chatScope;
  playersRef.current = players;
  selfIdRef.current = selfId;
  mutedIdsRef.current = mutedPlayerIds;
  hiddenIdsRef.current = hiddenPlayerIds;
  sitRequestRef.current = sitRequest;
  onMoveRef.current = onMove;
  onSwitchRoomRef.current = onSwitchRoom;
  onSelectPlayerRef.current = onSelectPlayer;
  onNearbyPropChangeRef.current = onNearbyPropChange;
  onPropInteractRef.current = onPropInteract;
  onFirstMoveRef.current = onFirstMove;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const entities = new Map<string, RenderEntity>();
    const pressedKeys = new Set<string>();
    let clickTarget: { x: number; y: number } | null = null;
    let hoverWorld: { x: number; y: number } | null = null;
    const ripples: ClickRipple[] = [];
    const camera = { x: 600, y: 400 };
    let lastSendTime = 0;
    let portalCooldownUntil = performance.now() + 900;
    let lastRoomId: RoomId = roomIdRef.current;
    let lastNearbyPropId: string | null = null;
    let lastHandledSitNonce = -1;
    let hasMovedOnce = false;
    let animId = 0;
    let lastFrameTime = performance.now();

    const getCanvasTransform = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const offsetX = Math.round(width / 2 - camera.x);
      const offsetY = Math.round(height / 2 - camera.y);
      return { width, height, offsetX, offsetY };
    };

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const { offsetX, offsetY } = getCanvasTransform();
      return {
        x: clientX - rect.left - offsetX,
        y: clientY - rect.top - offsetY,
      };
    };

    const handleResize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (previewMode || isTypingInField()) return;
      const key = e.key.toLowerCase();
      if (key === 'e' && !e.repeat) {
        const selfEnt = selfIdRef.current ? entities.get(selfIdRef.current) : null;
        if (selfEnt) {
          const prop = findNearestProp(roomIdRef.current, selfEnt.x, selfEnt.y);
          if (prop) {
            e.preventDefault();
            onPropInteractRef.current?.(prop);
            return;
          }
        }
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        pressedKeys.add(key);
        clickTarget = null;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    };

    const handleBlur = () => {
      pressedKeys.clear();
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (previewMode || e.button !== 0) return;
      const worldPt = screenToWorld(e.clientX, e.clientY);

      // Hit-test clicking another avatar -> open compact Player Card instead of walking
      for (const p of playersRef.current) {
        if (p.id === selfIdRef.current) continue;
        if (hiddenIdsRef.current.includes(p.id)) continue;
        const ent = entities.get(p.id);
        const px = ent?.x ?? p.x;
        const py = (ent?.y ?? p.y) - 6;
        if (Math.hypot(worldPt.x - px, worldPt.y - py) <= 24) {
          onSelectPlayerRef.current?.(p);
          return;
        }
      }

      onSelectPlayerRef.current?.(null);
      const resolved = resolveCollisions(
        worldPt.x,
        worldPt.y,
        PLAYER_RADIUS,
        roomIdRef.current
      );
      clickTarget = resolved;
      ripples.push({ x: resolved.x, y: resolved.y, createdAt: performance.now() });
      if (!hasMovedOnce) {
        hasMovedOnce = true;
        onFirstMoveRef.current?.();
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (previewMode) return;
      hoverWorld = screenToWorld(e.clientX, e.clientY);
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

      const currentRoomId = roomIdRef.current;
      if (currentRoomId !== lastRoomId) {
        lastRoomId = currentRoomId;
        entities.clear();
        clickTarget = null;
        ripples.length = 0;
        portalCooldownUntil = now + 1500;
      }

      const activePlayers =
        previewMode && playersRef.current.length === 0
          ? PREVIEW_NPCS
          : playersRef.current;

      // Sync render entity map with latest player roster
      const liveIds = new Set<string>();
      for (const p of activePlayers) {
        liveIds.add(p.id);
        const existing = entities.get(p.id);
        if (!existing) {
          entities.set(p.id, {
            x: p.x,
            y: p.y,
            targetX: p.x,
            targetY: p.y,
            facing: p.facing,
            walkPhase: 0,
            isMoving: false,
            seated: Boolean(p.seated),
          });
        } else if (p.id !== selfIdRef.current) {
          existing.targetX = p.x;
          existing.targetY = p.y;
          existing.facing = p.facing;
          existing.seated = Boolean(p.seated);
        }
      }
      for (const id of entities.keys()) {
        if (!liveIds.has(id)) {
          entities.delete(id);
        }
      }

      // Update local player movement (WASD or click-to-walk)
      const currentSelfId = selfIdRef.current;
      if (!previewMode && currentSelfId) {
        const selfEntity = entities.get(currentSelfId);
        if (selfEntity) {
          // Handle explicit sit request from HUD button or [E] key
          const sitReq = sitRequestRef.current;
          if (sitReq && sitReq.nonce !== lastHandledSitNonce) {
            lastHandledSitNonce = sitReq.nonce;
            clickTarget = null;
            selfEntity.x = sitReq.x;
            selfEntity.y = sitReq.y;
            selfEntity.facing = sitReq.facing;
            selfEntity.isMoving = false;
            selfEntity.seated = true;
            onMoveRef.current(selfEntity.x, selfEntity.y, selfEntity.facing, true);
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
            const nx = moveX / len;
            const ny = moveY / len;
            const next = resolveCollisions(
              selfEntity.x + nx * PLAYER_SPEED * dt,
              selfEntity.y + ny * PLAYER_SPEED * dt,
              PLAYER_RADIUS,
              currentRoomId
            );
            selfEntity.x = next.x;
            selfEntity.y = next.y;
            selfEntity.facing =
              Math.abs(nx) > Math.abs(ny)
                ? nx > 0
                  ? 'right'
                  : 'left'
                : ny > 0
                  ? 'down'
                  : 'up';
            isMoving = true;
            if (!hasMovedOnce) {
              hasMovedOnce = true;
              onFirstMoveRef.current?.();
            }
          } else if (clickTarget) {
            selfEntity.seated = false;
            const dx = clickTarget.x - selfEntity.x;
            const dy = clickTarget.y - selfEntity.y;
            const dist = Math.hypot(dx, dy);
            const step = PLAYER_SPEED * dt;

            if (dist <= Math.max(4, step)) {
              const finalPos = resolveCollisions(
                clickTarget.x,
                clickTarget.y,
                PLAYER_RADIUS,
                currentRoomId
              );
              selfEntity.x = finalPos.x;
              selfEntity.y = finalPos.y;
              clickTarget = null;
              onMoveRef.current(selfEntity.x, selfEntity.y, selfEntity.facing, false);
              lastSendTime = now;
            } else {
              const nx = dx / dist;
              const ny = dy / dist;
              const prevX = selfEntity.x;
              const prevY = selfEntity.y;
              const next = resolveCollisions(
                selfEntity.x + nx * step,
                selfEntity.y + ny * step,
                PLAYER_RADIUS,
                currentRoomId
              );
              selfEntity.x = next.x;
              selfEntity.y = next.y;
              selfEntity.facing =
                Math.abs(nx) > Math.abs(ny)
                  ? nx > 0
                    ? 'right'
                    : 'left'
                  : ny > 0
                    ? 'down'
                    : 'up';
              isMoving = true;

              // Stop click-to-walk if blocked tightly against an obstacle
              if (Math.hypot(next.x - prevX, next.y - prevY) < step * 0.15) {
                clickTarget = null;
              }
            }
          }

          const wasMoving = selfEntity.isMoving;
          selfEntity.isMoving = isMoving;
          if (isMoving) {
            selfEntity.walkPhase += dt * 13;
            if (now - lastSendTime > 55) {
              onMoveRef.current(selfEntity.x, selfEntity.y, selfEntity.facing, false);
              lastSendTime = now;
            }
          } else if (wasMoving) {
            onMoveRef.current(selfEntity.x, selfEntity.y, selfEntity.facing, false);
            lastSendTime = now;
          }

          // Track contextual nearby interactive prop
          const nearProp = findNearestProp(currentRoomId, selfEntity.x, selfEntity.y);
          const nearPropId = nearProp?.id ?? null;
          if (nearPropId !== lastNearbyPropId) {
            lastNearbyPropId = nearPropId;
            onNearbyPropChangeRef.current?.(nearProp);
          }

          // Check walkable room portals (Krug: walk right through, zero confirmation modals)
          if (now >= portalCooldownUntil) {
            const portal = findTriggeredPortal(currentRoomId, selfEntity.x, selfEntity.y);
            if (portal) {
              portalCooldownUntil = now + 2000;
              clickTarget = null;
              onSwitchRoomRef.current(portal.targetRoomId, {
                x: portal.spawnX,
                y: portal.spawnY,
              });
            }
          }
        }
      }

      // Smoothly interpolate remote players & NPCs
      for (const [id, ent] of entities.entries()) {
        if (id === currentSelfId) continue;
        const dx = ent.targetX - ent.x;
        const dy = ent.targetY - ent.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.8) {
          const factor = 1 - Math.exp(-9 * dt);
          ent.x += dx * factor;
          ent.y += dy * factor;
          ent.isMoving = true;
          ent.walkPhase += dt * 11;
        } else {
          ent.x = ent.targetX;
          ent.y = ent.targetY;
          ent.isMoving = false;
        }
      }

      // Update camera smoothly
      const viewW = window.innerWidth;
      const viewH = window.innerHeight;
      let camTargetX = WORLD_WIDTH / 2;
      let camTargetY = WORLD_HEIGHT / 2;

      if (previewMode) {
        camTargetX = WORLD_WIDTH / 2 + Math.sin(now * 0.00025) * 90;
        camTargetY = WORLD_HEIGHT / 2 + Math.cos(now * 0.0002) * 55;
      } else if (currentSelfId) {
        const selfEnt = entities.get(currentSelfId);
        if (selfEnt) {
          camTargetX = selfEnt.x;
          camTargetY = selfEnt.y;
        }
      }

      if (viewW < WORLD_WIDTH) {
        camTargetX = Math.max(viewW / 2, Math.min(WORLD_WIDTH - viewW / 2, camTargetX));
      } else {
        camTargetX = WORLD_WIDTH / 2;
      }
      if (viewH < WORLD_HEIGHT) {
        camTargetY = Math.max(viewH / 2, Math.min(WORLD_HEIGHT - viewH / 2, camTargetY));
      } else {
        camTargetY = WORLD_HEIGHT / 2;
      }

      const camSmooth = 1 - Math.exp(-7 * dt);
      camera.x += (camTargetX - camera.x) * camSmooth;
      camera.y += (camTargetY - camera.y) * camSmooth;

      // Render pass
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Room-matched outer backdrop
      ctx.fillStyle = getRoomDefinition(currentRoomId).backdropColor;
      ctx.fillRect(0, 0, viewW, viewH);

      const { offsetX, offsetY } = getCanvasTransform();
      ctx.save();
      ctx.translate(offsetX, offsetY);

      drawRoomGround(ctx, now, currentRoomId);

      // Subtle proximity chat earshot ring when Nearby chat mode is active
      if (!previewMode && chatScopeRef.current === 'nearby' && currentSelfId) {
        const selfEnt = entities.get(currentSelfId);
        if (selfEnt) {
          ctx.save();
          ctx.fillStyle = 'rgba(129, 140, 248, 0.08)';
          ctx.strokeStyle = 'rgba(165, 180, 252, 0.55)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.arc(selfEnt.x, selfEnt.y, PROXIMITY_CHAT_RADIUS, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      // Subtle hover target reticle (Krug: unmistakable click affordance)
      if (!previewMode && hoverWorld) {
        if (
          hoverWorld.x > 20 &&
          hoverWorld.x < WORLD_WIDTH - 20 &&
          hoverWorld.y > 20 &&
          hoverWorld.y < WORLD_HEIGHT - 20
        ) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(hoverWorld.x, hoverWorld.y, 12, 6, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Click-to-walk ripple feedback
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rip = ripples[i];
        if (!rip) continue;
        const age = now - rip.createdAt;
        if (age > 550) {
          ripples.splice(i, 1);
          continue;
        }
        const progress = age / 550;
        ctx.save();
        ctx.strokeStyle = `rgba(254, 240, 138, ${1 - progress})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(
          rip.x,
          rip.y,
          8 + progress * 22,
          4 + progress * 11,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
        ctx.restore();
      }

      // Active walk destination dot
      if (!previewMode && clickTarget) {
        ctx.save();
        ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
        ctx.beginPath();
        ctx.ellipse(clickTarget.x, clickTarget.y, 5, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Depth-sorted avatars (painter's algorithm by Y)
      const wallNow = Date.now();
      const sortedPlayers = [...activePlayers].sort((a, b) => {
        const ea = entities.get(a.id);
        const eb = entities.get(b.id);
        return (ea?.y ?? a.y) - (eb?.y ?? b.y);
      });

      for (const p of sortedPlayers) {
        if (p.id !== currentSelfId && hiddenIdsRef.current.includes(p.id)) continue;
        const ent = entities.get(p.id);
        if (!ent) continue;

        const isMutedPlayer = mutedIdsRef.current.includes(p.id);
        const speech =
          !isMutedPlayer && p.lastMessage && wallNow - p.lastMessage.timestamp < 7500
            ? {
                text: p.lastMessage.text,
                ageMs: wallNow - p.lastMessage.timestamp,
                scope: p.lastMessage.scope,
              }
            : null;
        const emote =
          !isMutedPlayer && p.lastEmote && wallNow - p.lastEmote.timestamp < 3200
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
          isSelf: p.id === currentSelfId,
          speech,
          emote,
        });
      }

      drawRoomForegroundEffects(ctx, now, currentRoomId);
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
      aria-label="Sunbeam Plaza 2D hangout world"
    />
  );
}
