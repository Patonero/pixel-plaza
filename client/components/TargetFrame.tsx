import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TREAT_GIFT_COST, type TreatKind } from '@shared/economy';
import type { PlayerState } from '@shared/protocol';
import {
  ArrowLeftRight,
  Crown,
  Eye,
  EyeOff,
  Footprints,
  Flag,
  Hand,
  House,
  MessageCircle,
  MoreHorizontal,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useDismissible } from '../hooks/useUiHelpers';
import { AvatarPortrait } from './AvatarPortrait';

export interface TargetActionProps {
  target: PlayerState;
  sunbeams?: number;
  canAddFriend: boolean;
  isFriend: boolean;
  isFollowing: boolean;
  isMuted: boolean;
  isHidden: boolean;
  onTalkNpc?: () => void;
  onWave: () => void;
  onWhisper?: () => void;
  onInviteParty?: () => void;
  onKickParty?: () => void;
  onPromoteParty?: () => void;
  onGiftTreat?: (treat: TreatKind) => void;
  onTrade?: () => void;
  onVisitLoft?: () => void;
  onClubInvite?: () => void;
  onToggleFriend: () => void;
  onToggleFollow: () => void;
  onToggleMute: () => void;
  onToggleHide: () => void;
}

export interface TargetFrameProps extends TargetActionProps {
  contextMenuPos?: { x: number; y: number } | null;
  onCloseContextMenu?: () => void;
  onClose: () => void;
}

export type TargetMenuAction =
  | 'wave'
  | 'whisper'
  | 'gift'
  | 'trade'
  | 'clubInvite'
  | 'follow'
  | 'mute'
  | 'hide';

// Wave, Gift, Trade and Follow act inside your room. Whisper, Club Invite and Mute/Hide need a live connection.
const OTHER_ROOM_DISABLED: ReadonlySet<TargetMenuAction> = new Set(['wave', 'gift', 'trade', 'follow']);
const OFFLINE_DISABLED: ReadonlySet<TargetMenuAction> = new Set([
  ...OTHER_ROOM_DISABLED,
  'whisper',
  'clubInvite',
  'mute',
  'hide',
]);

/** Menu actions to disable for a party member who is not in your room. */
export function remoteMemberDisabledActions(online: boolean): ReadonlySet<TargetMenuAction> {
  return online ? OTHER_ROOM_DISABLED : OFFLINE_DISABLED;
}

export interface TargetContextMenuProps extends Omit<TargetActionProps, 'target'> {
  target: Pick<PlayerState, 'username' | 'provider'>;
  x: number;
  y: number;
  disabledActions?: ReadonlySet<TargetMenuAction>;
  onClose: () => void;
}

export function TargetContextMenu({
  target,
  x,
  y,
  sunbeams,
  canAddFriend,
  isFriend,
  isFollowing,
  isMuted,
  isHidden,
  onTalkNpc,
  onWave,
  onWhisper,
  onInviteParty,
  onKickParty,
  onPromoteParty,
  onGiftTreat,
  onTrade,
  onVisitLoft,
  onClubInvite,
  onToggleFriend,
  onToggleFollow,
  onToggleMute,
  onToggleHide,
  disabledActions,
  onClose,
}: TargetContextMenuProps) {
  const off = (action: TargetMenuAction) => disabledActions?.has(action) ?? false;
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissible(menuRef, true, onClose);

  const isNpc = target.provider === 'npc';
  const canAffordTreat = (sunbeams ?? 0) >= TREAT_GIFT_COST;
  const canGift = canAffordTreat && !off('gift');

  const [pos, setPos] = useState<{ left: number; top: number }>(() => {
    const pad = 8;
    const estWidth = 176;
    const estHeight = isNpc ? 104 : 280;
    const maxX = Math.max(pad, window.innerWidth - estWidth - pad);
    const maxY = Math.max(pad, window.innerHeight - estHeight - pad);
    return {
      left: Math.max(pad, Math.min(x, maxX)),
      top: Math.max(pad, Math.min(y, maxY)),
    };
  });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const pad = 8;
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxY = Math.max(pad, window.innerHeight - rect.height - pad);
    const nextLeft = Math.max(pad, Math.min(x, maxX));
    const nextTop = Math.max(pad, Math.min(y, maxY));
    setPos((prev) =>
      prev.left === nextLeft && prev.top === nextTop
        ? prev
        : { left: nextLeft, top: nextTop }
    );
  }, [
    x,
    y,
    isNpc,
    canAddFriend,
    Boolean(onInviteParty),
    Boolean(onPromoteParty),
    Boolean(onKickParty),
  ]);

  const itemBtnClass =
    'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-200';

  return (
    <div
      ref={menuRef}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top }}
      className="pointer-events-auto fixed z-50 w-44 rounded-xl border border-white/15 bg-slate-900/95 p-1 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      <div className="mb-1 border-b border-white/10 px-2.5 py-1">
        <p className="truncate text-[11px] font-bold text-slate-400">{target.username}</p>
      </div>

      {isNpc ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onTalkNpc?.();
              onClose();
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-amber-200 transition hover:bg-amber-400/15 hover:text-amber-100"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span>Talk</span>
          </button>

          {onGiftTreat && (
            <button
              type="button"
              role="menuitem"
              disabled={!canAffordTreat}
              onClick={() => {
                onGiftTreat('cocoa');
                onClose();
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold tabular-nums transition ${
                canAffordTreat
                  ? 'cursor-pointer text-amber-200 hover:bg-amber-400/15 hover:text-amber-100'
                  : 'cursor-not-allowed text-slate-500'
              }`}
            >
              <span>Gift ☕ {TREAT_GIFT_COST}☀</span>
            </button>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            disabled={off('wave')}
            onClick={() => {
              onWave();
              onClose();
            }}
            className={itemBtnClass}
          >
            <Hand className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            <span>Wave</span>
          </button>

          {onWhisper && (
            <button
              type="button"
              role="menuitem"
              disabled={off('whisper')}
              onClick={() => {
                onWhisper();
                onClose();
              }}
              className={itemBtnClass}
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0 text-fuchsia-300" />
              <span>Whisper</span>
            </button>
          )}

          {onInviteParty && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onInviteParty();
                onClose();
              }}
              className={itemBtnClass}
            >
              <Users className="h-3.5 w-3.5 shrink-0 text-sky-300" />
              <span>Invite</span>
            </button>
          )}

          {onPromoteParty && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onPromoteParty();
                onClose();
              }}
              className={itemBtnClass}
            >
              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>Promote</span>
            </button>
          )}

          {onKickParty && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onKickParty();
                onClose();
              }}
              className={itemBtnClass}
            >
              <UserMinus className="h-3.5 w-3.5 shrink-0 text-rose-300" />
              <span>Kick</span>
            </button>
          )}

          {onGiftTreat && (
            <button
              type="button"
              role="menuitem"
              disabled={!canGift}
              onClick={() => {
                onGiftTreat('cocoa');
                onClose();
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold tabular-nums transition ${
                canGift
                  ? 'cursor-pointer text-amber-200 hover:bg-amber-400/15 hover:text-amber-100'
                  : 'cursor-not-allowed text-slate-500'
              }`}
            >
              <span>Gift ☕ {TREAT_GIFT_COST}☀</span>
            </button>
          )}

          {onTrade && (
            <button
              type="button"
              role="menuitem"
              disabled={off('trade')}
              onClick={() => {
                onTrade();
                onClose();
              }}
              className={itemBtnClass}
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>Trade</span>
            </button>
          )}

          {onVisitLoft && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onVisitLoft();
                onClose();
              }}
              className={itemBtnClass}
            >
              <House className="h-3.5 w-3.5 shrink-0 text-amber-200" />
              <span>Visit Loft</span>
            </button>
          )}

          {onClubInvite && (
            <button
              type="button"
              role="menuitem"
              disabled={off('clubInvite')}
              onClick={() => {
                onClubInvite();
                onClose();
              }}
              className={itemBtnClass}
            >
              <Flag className="h-3.5 w-3.5 shrink-0 text-sky-300" />
              <span>Club Invite</span>
            </button>
          )}

          {canAddFriend && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleFriend();
                onClose();
              }}
              className={itemBtnClass}
            >
              {isFriend ? (
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              ) : (
                <UserPlus className="h-3.5 w-3.5 shrink-0 text-slate-300" />
              )}
              <span>{isFriend ? 'Remove Friend' : 'Add Friend'}</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            disabled={off('follow')}
            onClick={() => {
              onToggleFollow();
              onClose();
            }}
            className={itemBtnClass}
          >
            <Footprints className="h-3.5 w-3.5 shrink-0 text-amber-200" />
            <span>{isFollowing ? 'Unfollow' : 'Follow'}</span>
          </button>

          <div className="my-1 border-t border-white/10" />

          <button
            type="button"
            role="menuitem"
            disabled={off('mute')}
            onClick={() => {
              onToggleMute();
              onClose();
            }}
            className={itemBtnClass}
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <span>{isMuted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={off('hide')}
            onClick={() => {
              onToggleHide();
              onClose();
            }}
            className={itemBtnClass}
          >
            {isHidden ? (
              <EyeOff className="h-3.5 w-3.5 shrink-0 text-rose-300" />
            ) : (
              <Eye className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <span>{isHidden ? 'Show' : 'Hide'}</span>
          </button>
        </>
      )}
    </div>
  );
}

export function TargetFrame({
  contextMenuPos,
  onCloseContextMenu,
  onClose,
  ...actionProps
}: TargetFrameProps) {
  const { target, onTalkNpc, onWave } = actionProps;
  const frameRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setMenuPos(null);
  }, [target.id]);

  const activeMenuPos = contextMenuPos ?? menuPos;
  const closeMenu = () => {
    setMenuPos(null);
    onCloseContextMenu?.();
  };

  const isNpc = target.provider === 'npc';
  const statusText = target.statusText?.trim() || '';

  const openMenuBeneath = () => {
    if (activeMenuPos) {
      closeMenu();
      return;
    }
    onCloseContextMenu?.();
    const rect = frameRef.current?.getBoundingClientRect();
    if (rect) {
      setMenuPos({ x: rect.right - 176, y: rect.bottom + 6 });
    } else {
      setMenuPos({ x: window.innerWidth / 2 - 88, y: 68 });
    }
  };

  return (
    <>
      <div
        ref={frameRef}
        onContextMenu={(e) => {
          e.preventDefault();
          onCloseContextMenu?.();
          setMenuPos({ x: e.clientX, y: e.clientY });
        }}
        className={`pointer-events-auto fixed left-1/2 top-3.5 z-25 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-2xl border bg-slate-900/92 py-1.5 pl-2 pr-2 shadow-2xl shadow-black/50 backdrop-blur-xl ${
          isNpc ? 'border-amber-300/35' : 'border-white/15'
        }`}
      >
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            isNpc
              ? 'bg-amber-400/12 ring-1 ring-amber-300/45'
              : 'bg-white/10 ring-1 ring-slate-300/25'
          }`}
        >
          <AvatarPortrait
            avatarId={target.avatarId}
            avatarCustom={target.avatarCustom}
            size={36}
          />
        </div>

        <div className="min-w-0 max-w-[165px]">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-xs font-extrabold text-white">{target.username}</p>
            {target.provider === 'npc' ? (
              <span className="shrink-0 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-200">
                NPC
              </span>
            ) : target.provider === 'discord' ? (
              <span className="shrink-0 rounded-full bg-[#5865F2]/30 px-1.5 py-0.5 text-[9px] font-bold text-indigo-200">
                Discord
              </span>
            ) : (
              <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                Guest
              </span>
            )}
          </div>
          {statusText && (
            <p className="truncate text-[11px] leading-tight text-slate-400">{statusText}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 pl-1">
          {isNpc ? (
            <button
              type="button"
              onClick={() => onTalkNpc?.()}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-xl bg-amber-400 px-2.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-amber-300"
            >
              <MessageCircle className="h-3 w-3" />
              <span>Talk</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onWave}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-xl bg-emerald-500 px-2.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              <Hand className="h-3 w-3" />
              <span>Wave</span>
            </button>
          )}

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={openMenuBeneath}
            aria-label="Target actions"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl bg-white/8 text-slate-300 transition hover:bg-white/15 hover:text-white"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Clear target"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl bg-white/8 text-slate-400 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {activeMenuPos && (
        <TargetContextMenu
          {...actionProps}
          x={activeMenuPos.x}
          y={activeMenuPos.y}
          onClose={closeMenu}
        />
      )}
    </>
  );
}
