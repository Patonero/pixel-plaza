import type { PlayerState } from '@shared/protocol';
import {
  Eye,
  EyeOff,
  Footprints,
  Hand,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';

interface PlayerCardProps {
  player: PlayerState;
  canAddFriend: boolean;
  isFriend: boolean;
  isFollowing: boolean;
  isMuted: boolean;
  isHidden: boolean;
  onWave: () => void;
  onToggleFriend: () => void;
  onToggleFollow: () => void;
  onToggleMute: () => void;
  onToggleHide: () => void;
  onClose: () => void;
}

export function PlayerCard({
  player,
  canAddFriend,
  isFriend,
  isFollowing,
  isMuted,
  isHidden,
  onWave,
  onToggleFriend,
  onToggleFollow,
  onToggleMute,
  onToggleHide,
  onClose,
}: PlayerCardProps) {
  const providerLabel =
    player.provider === 'discord'
      ? 'Discord'
      : player.provider === 'npc'
        ? 'Resident'
        : 'Guest';

  return (
    <div className="pointer-events-auto fixed left-1/2 top-20 z-25 w-76 -translate-x-1/2 rounded-2xl border border-white/15 bg-slate-900/95 p-3.5 shadow-2xl shadow-black/50 backdrop-blur-xl">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10">
            <AvatarPortrait
              avatarId={player.avatarId}
              avatarCustom={player.avatarCustom}
              size={46}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-bold text-white">{player.username}</p>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  player.provider === 'discord'
                    ? 'bg-[#5865F2]/30 text-indigo-200'
                    : player.provider === 'npc'
                      ? 'bg-amber-400/20 text-amber-200'
                      : 'bg-white/10 text-slate-300'
                }`}
              >
                {providerLabel}
              </span>
            </div>
            <p className="truncate text-xs text-slate-400">
              {player.statusText || 'Hanging out in the plaza'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player card"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Primary social row: Wave, Friend, Follow */}
      <div className="mt-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            onWave();
            onClose();
          }}
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
        >
          <Hand className="h-3.5 w-3.5" />
          Wave
        </button>

        {canAddFriend && (
          <button
            type="button"
            onClick={onToggleFriend}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              isFriend
                ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-white/8 text-slate-200 hover:bg-white/15'
            }`}
          >
            {isFriend ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            {isFriend ? 'Friend' : 'Add'}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onToggleFollow();
            onClose();
          }}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            isFollowing
              ? 'border-amber-300/50 bg-amber-300/20 text-amber-200'
              : 'border-white/15 bg-white/8 text-slate-200 hover:bg-white/15'
          }`}
        >
          <Footprints className="h-3.5 w-3.5" />
          {isFollowing ? 'Unfollow' : 'Follow'}
        </button>
      </div>

      {/* Quiet local moderation row */}
      <div className="mt-2 flex items-center gap-1.5 border-t border-white/10 pt-2">
        <button
          type="button"
          onClick={onToggleMute}
          title={isMuted ? 'Unmute player chat' : 'Mute player chat locally'}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
            isMuted
              ? 'border-amber-300/40 bg-amber-300/15 text-amber-200'
              : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
          }`}
        >
          {isMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
          {isMuted ? 'Muted' : 'Mute'}
        </button>

        {player.provider !== 'npc' && (
          <button
            type="button"
            onClick={onToggleHide}
            title={isHidden ? 'Show avatar' : 'Hide avatar locally'}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
              isHidden
                ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
                : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            {isHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {isHidden ? 'Hidden' : 'Hide'}
          </button>
        )}
      </div>
    </div>
  );
}
