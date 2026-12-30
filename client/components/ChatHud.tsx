import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { BrewStationState } from '@shared/activities';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import type { ClubBadge, ClubLoungeState } from '@shared/clubs';
import type { CombatProgressionState, CombatSnapshotState, DungeonRunState } from '@shared/combat';
import { MUTATOR_LABELS, NODE_KIND_LABELS, ROOM_EVENT_LABELS, type RoomEventId } from '@shared/dungeons';
import { BossBar } from './BossBar';
import { RunBoonsShelf } from './RunBoonsShelf';
import { RunMap } from './RunMap';
import type { TileFlipState } from '@shared/minigames';
import { serverNow } from '../serverClock';
import {
  FOUNTAIN_WISH_COST,
  getErrandDef,
  type PlayerEconomyState,
  type PocketItemId,
} from '@shared/economy';
import {
  EMOTES,
  JUKEBOX_TRACKS,
  isPersistentProvider,
  type AuthUser,
  type ChatMessage,
  type ChatScope,
  type EmoteId,
  type FriendEntry,
  type JukeboxTrackId,
  type MarketStallState,
  type PartyDungeonPromptState,
  type PartyInviteState,
  type PartyMemberState,
  type PartyState,
  type PlayerState,
  type RoomCelebrationState,
  type RoomSummary,
  type TradeInviteState,
  type ClubInviteState,
} from '@shared/protocol';
import type { InteractiveProp, RoomId } from '@shared/world';
import {
  Armchair,
  Backpack,
  BookHeart,
  BookOpen,
  Check,
  ChevronDown,
  CircleDot,
  Coffee,
  Compass,
  Crosshair,
  Fish,
  Flame,
  Flower2,
  Footprints,
  Gamepad2,
  Gem,
  Globe,
  Hourglass,
  Link2,
  Map as MapIcon,
  MessageCircle,
  MessageSquarePlus,
  Settings,
  Music,
  Palette,
  Pencil,
  Radio,
  ScrollText,
  Send,
  Shield,
  Smile,
  Sparkles,
  Sprout,
  Store,
  Sun,
  Swords,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { ConnectionStatus } from '../hooks/usePlazaSocket';
import { useDismissible } from '../hooks/useUiHelpers';
import { AvatarPortrait } from './AvatarPortrait';
import { AvatarPickerPopover } from './AvatarPickerPopover';
import { ClubEmblemIcon } from './ClubEmblemIcon';
import { PartyFrame } from './PartyFrame';
import { PocketPopover } from './PocketPopover';


// [E] prompts hide while an ability tooltip is open: both sit just above the combat bar (#68)
const PROMPT_CLASS =
  'pointer-events-auto mx-auto mb-1 [body:has(.ability-tip:hover,.ability-tip:focus-within)_&]:invisible';
interface ChatHudProps {
  user: AuthUser;
  roomId: RoomId;
  roomName: string;
  rooms: RoomSummary[];
  friends: FriendEntry[];
  followingName: string | null;
  onlineCount: number;
  status: ConnectionStatus;
  chatMessages: ChatMessage[];
  chatScope: ChatScope;
  muted: boolean;
  jukeboxTrack: JukeboxTrackId;
  nearbyProp: InteractiveProp | null;
  nearbyNpc?: PlayerState | null;
  loreBanner: string | null;
  moderatedCount: number;
  showControlsHint?: boolean;
  toast: string | null;
  onSendChat: (text: string) => void;
  /** New nonce replaces the draft and focuses the input */
  chatPrefill?: { text: string; nonce: number } | null;
  onToggleChatScope: () => void;
  onToggleMute: () => void;
  onPropInteract: (prop: InteractiveProp) => void;
  onInteractNpc?: (npc: PlayerState) => void;
  onCycleJukebox: () => void;
  onOpenAtlas: () => void;
  onOpenQuestJournal?: () => void;
  onOpenCodex?: () => void;
  onOpenFeedback?: () => void;
  onOpenSettings?: () => void;
  onJoinFriend: (friend: FriendEntry) => void;
  onAnswerFriend: (friend: FriendEntry, accept: boolean) => void;
  onRefreshFriends: () => void;
  onStopFollow: () => void;
  onResetModeration: () => void;
  onSendEmote: (emote: EmoteId) => void;
  onSelectAvatar: (avatarId: AvatarId) => void;
  onUpdateProfile: (patch: {
    statusText?: string;
    nameColor?: NameColorId;
    avatarCustom?: AvatarCustomization | null;
  }) => void;
  onRename: (username: string) => Promise<string | null>;
  onSwitchRoom: (roomId: RoomId) => void;
  onLogout: () => void;
  onOpenMyLoft?: () => void;
  economy?: PlayerEconomyState | null;
  celebration?: RoomCelebrationState | null;
  onUsePocketItem?: (itemId: PocketItemId) => void;
  onBuyShopItem?: (itemId: PocketItemId) => void;
  onAbandonErrand?: () => void;
  stalls?: readonly MarketStallState[];
  brews?: readonly BrewStationState[];
  tileFlip?: TileFlipState | null;
  selfId?: string | null;
  pendingTradeInvite?: TradeInviteState | null;
  onRespondTradeInvite?: (tradeId: string, accept: boolean) => void;
  pendingClubInvite?: ClubInviteState | null;
  onRespondClubInvite?: (clubId: string, accept: boolean) => void;
  onManageOwnStall?: (stall: MarketStallState) => void;
  onCloseOwnStall?: () => void;
  isCombatRoom?: boolean;
  dungeon?: DungeonRunState | null;
  onLeaveDungeon?: () => void;
  myClubBadge?: ClubBadge | null;
  clubLounge?: ClubLoungeState | null;
  onOpenClubModal?: () => void;
  onLeaveClubLounge?: () => void;
  loungeEditing?: boolean;
  onToggleLoungeEdit?: () => void;
  roomPlayers?: readonly PlayerState[];
  party?: PartyState | null;
  pendingPartyInvite?: PartyInviteState | null;
  pendingDungeonPrompt?: PartyDungeonPromptState | null;
  dungeonPromptDismissed?: boolean;
  combatState?: CombatSnapshotState | null;
  combatProgress?: CombatProgressionState | null;
  onInviteToParty?: (target: { targetId?: string; targetName?: string }) => void;
  onRespondPartyInvite?: (partyId: string, accept: boolean) => void;
  onJoinPartyDungeon?: (instanceId: string) => void;
  onDismissDungeonPrompt?: () => void;
  onLeaveParty?: () => void;
  onKickFromParty?: (targetId: string) => void;
  onPromotePartyLeader?: (targetId: string) => void;
  onPartyMemberContextMenu?: (member: PartyMemberState, clientX: number, clientY: number) => void;
}

export function ChatHud({
  user,
  roomId,
  roomName,
  rooms,
  friends,
  onAnswerFriend,
  followingName,
  onlineCount,
  status,
  chatMessages,
  chatScope,
  muted,
  jukeboxTrack,
  nearbyProp,
  nearbyNpc,
  loreBanner,
  moderatedCount,
  toast,
  onSendChat,
  chatPrefill,
  onToggleChatScope,
  onToggleMute,
  onPropInteract,
  onInteractNpc,
  onCycleJukebox,
  onOpenAtlas,
  onOpenQuestJournal,
  onOpenCodex,
  onOpenFeedback,
  onOpenSettings,
  onJoinFriend,
  onRefreshFriends,
  onStopFollow,
  onResetModeration,
  onSendEmote,
  onSelectAvatar,
  onUpdateProfile,
  onRename,
  onSwitchRoom,
  onLogout,
  onOpenMyLoft,
  economy,
  celebration,
  onUsePocketItem,
  onBuyShopItem,
  onAbandonErrand,
  stalls,
  brews,
  tileFlip,
  selfId,
  pendingTradeInvite,
  onRespondTradeInvite,
  pendingClubInvite,
  onRespondClubInvite,
  onManageOwnStall,
  onCloseOwnStall,
  isCombatRoom = false,
  dungeon,
  onLeaveDungeon,
  myClubBadge,
  clubLounge,
  onOpenClubModal,
  onLeaveClubLounge,
  loungeEditing = false,
  onToggleLoungeEdit,
  roomPlayers,
  party,
  pendingPartyInvite,
  pendingDungeonPrompt,
  dungeonPromptDismissed,
  combatState,
  combatProgress,
  onInviteToParty,
  onRespondPartyInvite,
  onJoinPartyDungeon,
  onDismissDungeonPrompt,
  onLeaveParty,
  onKickFromParty,
  onPromotePartyLeader,
  onPartyMemberContextMenu,
}: ChatHudProps) {
  const [draft, setDraft] = useState('');
  const [runMapOpen, setRunMapOpen] = useState(false);
  // The full route map only opens where nobody is fighting: the intro line-up and the rest room (#166)
  // Deepways runs carry doorMask (#390): the floor map opens in any cleared room
  const deepwayRun = dungeon?.doorMask !== undefined;
  const runMapAllowed = Boolean(
    dungeon &&
      (dungeon.lifecycle === 'INTRO' ||
        (dungeon.lifecycle === 'ACTIVE' && (dungeon.roomKind === 'rest' || (deepwayRun && dungeon.roomState === 'CLEARED'))))
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pocketOpen, setPocketOpen] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [navTab, setNavTab] = useState<'rooms' | 'friends'>('rooms');
  const [chatOpen, setChatOpen] = useState(true);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [celebrationVisible, setCelebrationVisible] = useState(() =>
    Boolean(celebration && celebration.endsAt > Date.now())
  );
  const [tileFlipSecsLeft, setTileFlipSecsLeft] = useState(() =>
    tileFlip?.active ? Math.max(0, Math.ceil((tileFlip.endsAt - Date.now()) / 1000)) : 0
  );

  useEffect(() => {
    if (!tileFlip?.active) {
      setTileFlipSecsLeft(0);
      return;
    }
    const update = () => {
      setTileFlipSecsLeft(Math.max(0, Math.ceil((tileFlip.endsAt - Date.now()) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [tileFlip?.active, tileFlip?.endsAt]);

  useEffect(() => {
    if (!celebration) {
      setCelebrationVisible(false);
      return;
    }
    const remaining = celebration.endsAt - Date.now();
    if (remaining <= 0) {
      setCelebrationVisible(false);
      return;
    }
    setCelebrationVisible(true);
    const timer = window.setTimeout(() => setCelebrationVisible(false), remaining);
    return () => window.clearTimeout(timer);
  }, [celebration]);

  const activeErrandDef = economy?.activeErrand
    ? getErrandDef(economy.activeErrand.errandId)
    : null;

  const ownStall =
    selfId && stalls
      ? stalls.find((s) => s.ownerConnectionId === selfId) ?? null
      : null;

  const occupyingNearbyStall =
    nearbyProp?.kind === 'market_mat' && stalls
      ? stalls.find((s) => s.matId === nearbyProp.id) ?? null
      : null;
  const isOwnNearbyStall = Boolean(
    occupyingNearbyStall && selfId && occupyingNearbyStall.ownerConnectionId === selfId
  );

  const nearbyBrew =
    nearbyProp?.kind === 'brew_station' && brews
      ? brews.find((b) => b.propId === nearbyProp.id) ?? null
      : null;
  const canHelpStirNearbyBrew = Boolean(
    nearbyBrew && nearbyBrew.hostConnectionId !== selfId
  );

  const topTileScores = tileFlip?.active
    ? [...tileFlip.scores].sort((a, b) => b.score - a.score).slice(0, 3)
    : [];

  const visibleNearbyProp = nearbyProp?.kind === 'club_decor_slot' ? null : nearbyProp;

  const selfPublicId = selfId?.split('#')[0] ?? user.id;
  const canInviteToParty = Boolean(
    onInviteToParty && (!party || party.leaderId === selfPublicId)
  );
  const invitableRoomPlayers = canInviteToParty && roomPlayers
    ? roomPlayers.filter((p) => {
        if (p.provider === 'npc') return false;
        const baseId = p.id.split('#')[0] ?? p.id;
        if (p.id === selfId || baseId === selfPublicId) return false;
        if (party?.members.some((m) => m.userId === baseId)) return false;
        return true;
      })
    : [];

  const handleCopyInvite = async () => {
    const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins; URL is already synced in address bar
    }
    setInviteCopied(true);
    window.setTimeout(() => setInviteCopied(false), 1800);
  };
  const inputRef = useRef<HTMLInputElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const roomMenuRef = useRef<HTMLDivElement | null>(null);
  const emoteMenuRef = useRef<HTMLDivElement | null>(null);

  useDismissible(roomMenuRef, roomsOpen, () => setRoomsOpen(false));
  useDismissible(emoteMenuRef, emoteOpen, () => setEmoteOpen(false));

  // Auto-collapse chat log on narrow viewports in combat so it clears the centered Combat Dock
  useEffect(() => {
    if (isCombatRoom && typeof window !== 'undefined' && window.innerWidth < 1024) {
      setChatOpen(false);
    }
  }, [isCombatRoom]);

  useEffect(() => {
    if (!chatPrefill) return;
    setChatOpen(true);
    setDraft(chatPrefill.text);
    inputRef.current?.focus();
  }, [chatPrefill]);

  // Auto-scroll chat drawer when new messages arrive
  useEffect(() => {
    if (chatOpen) {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, chatOpen]);

  // Krug goodwill: Enter focuses chat; 1-5 triggers quick emotes when not typing
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const isTyping =
        active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA';

      if (e.key === 'Enter' && !isTyping) {
        e.preventDefault();
        setChatOpen(true);
        inputRef.current?.focus();
        return;
      }

      if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key.toLowerCase() === 'm') {
          e.preventDefault();
          if (runMapAllowed) setRunMapOpen((open) => !open);
          else onOpenAtlas();
          return;
        }
        if (e.key.toLowerCase() === 'l' && onOpenQuestJournal) {
          e.preventDefault();
          onOpenQuestJournal();
          return;
        }
        if (!isCombatRoom) {
          const match = EMOTES.find((em) => em.shortcut === e.key);
          if (match) {
            onSendEmote(match.id);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [onSendEmote, onOpenAtlas, onOpenQuestJournal, isCombatRoom, runMapAllowed]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) {
      inputRef.current?.blur();
      return;
    }
    onSendChat(draft);
    setDraft('');
    inputRef.current?.blur();
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-end p-3">
      {/* SLEEK GLASS TOP UTILITY BAR (#295) */}
      <header className="pointer-events-auto fixed inset-x-0 top-0 z-20 flex h-11 items-center justify-between gap-2 border-b border-slate-700/40 bg-[#131722]/85 px-3 backdrop-blur-md">
        {/* Left Controls */}
        <div ref={roomMenuRef} className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !roomsOpen;
              setRoomsOpen(next);
              if (next) onRefreshFriends();
            }}
            title="Rooms & Friends"
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/50 bg-[#1b2130]/90 px-2.5 py-1 text-xs font-semibold text-slate-100 transition-colors hover:bg-[#252d40]"
          >
            <span
              className={`h-2 w-2 rounded-full ${status === 'connected'
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                : 'animate-pulse bg-amber-400'
                }`}
            />
            <span>{roomName}</span>
            <span className="text-slate-500">·</span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Users className="h-3 w-3" />
              {onlineCount}
            </span>
            <ChevronDown
              className={`h-3 w-3 text-slate-400 transition ${roomsOpen ? 'rotate-180' : ''
                }`}
            />
          </button>

          <button
            type="button"
            onClick={onOpenAtlas}
            title="Map (M)"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700/40 bg-[#1b2130]/75 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-[#252d40] hover:text-white"
          >
            <MapIcon className="h-3.5 w-3.5 text-emerald-300" />
            <span className="hidden sm:inline">Map</span>
          </button>

          {economy && onOpenQuestJournal && (
            <button
              type="button"
              onClick={onOpenQuestJournal}
              title="Quests (L)"
              className="relative inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700/40 bg-[#1b2130]/75 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-[#252d40] hover:text-white"
            >
              <ScrollText className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden sm:inline">Quests</span>
              {activeErrandDef && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
              )}
            </button>
          )}

          {onOpenClubModal && (
            <button
              type="button"
              onClick={onOpenClubModal}
              title="Clubs"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-[#252d40] ${
                myClubBadge
                  ? 'border-sky-500/30 bg-[#1b2130]/75 text-sky-300'
                  : 'border-slate-700/40 bg-[#1b2130]/75 text-slate-200'
              }`}
            >
              {myClubBadge ? (
                <>
                  <ClubEmblemIcon emblemId={myClubBadge.emblemId} size={14} />
                  <span className="font-bold text-amber-200">[{myClubBadge.tag}]</span>
                </>
              ) : (
                <>
                  <Shield className="h-3.5 w-3.5 text-amber-300" />
                  <span className="hidden sm:inline">Club</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyInvite}
            title="Copy invite link"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${inviteCopied
              ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-700/40 bg-[#1b2130]/75 text-slate-200 hover:bg-[#252d40] hover:text-white'
              }`}
          >
            {inviteCopied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Invite</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenFeedback?.()}
            aria-label="Feedback"
            title="Feedback"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-700/40 bg-[#1b2130]/75 text-slate-300 transition-colors hover:bg-[#252d40] hover:text-white"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </button>

          {roomsOpen && (
            <div className="absolute left-0 top-full z-20 mt-2 w-72 rounded-2xl border border-white/15 bg-slate-900/95 p-2.5 shadow-2xl shadow-black/50 backdrop-blur-xl">
              <div className="mb-2 flex items-center justify-between">
                <div className="inline-flex rounded-xl bg-white/8 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setNavTab('rooms')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 transition ${navTab === 'rooms'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                      }`}
                  >
                    <Compass className="h-3 w-3" />
                    Rooms
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNavTab('friends');
                      onRefreshFriends();
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 transition ${navTab === 'friends'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                      }`}
                  >
                    <Users className="h-3 w-3" />
                    Friends ({friends.filter((f) => f.status === 'friend').length})
                    {friends.some((f) => f.status === 'incoming') && (
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-label="Friend request" />
                    )}
                  </button>
                </div>
              </div>

              {navTab === 'rooms' ? (
                <div>
                  <div className="max-h-56 space-y-1 overflow-y-auto">
                    {rooms.map((r) => {
                      const isCurrent = r.id === roomId;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setRoomsOpen(false);
                            if (!isCurrent) onSwitchRoom(r.id);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left transition ${isCurrent
                            ? 'bg-emerald-400/15 text-white ring-1 ring-emerald-400/40'
                            : 'text-slate-200 hover:bg-white/10'
                            }`}
                        >
                          <div>
                            <p className="text-xs font-bold">{r.name}</p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-200">
                            <Users className="h-3 w-3" />
                            {r.onlineCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {invitableRoomPlayers.length > 0 && onInviteToParty && (
                    <div className="mt-2 border-t border-white/10 pt-2">
                      <p className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Here
                      </p>
                      <div className="max-h-28 space-y-1 overflow-y-auto">
                        {invitableRoomPlayers.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-2.5 py-1.5"
                          >
                            <span className="truncate text-xs font-semibold text-white">
                              {p.username}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onInviteToParty({ targetId: p.id });
                                setRoomsOpen(false);
                              }}
                              aria-label={`Party invite ${p.username}`}
                              className="shrink-0 cursor-pointer rounded-lg bg-sky-500/20 px-2 py-0.5 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/35 hover:text-white"
                            >
                              + Party
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : !isPersistentProvider(user.provider) ? (
                <div className="space-y-2.5 px-2 py-3 text-center">
                  <p className="text-xs text-slate-300">
                    Sign in to add friends
                  </p>
                  <a
                    href="/api/auth/discord"
                    className="inline-flex w-full items-center justify-center rounded-xl bg-[#5865F2] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#4752C4]"
                  >
                    Sign in with Discord
                  </a>
                </div>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto">
                  {friends.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-slate-400">
                      No friends yet
                    </p>
                  ) : (
                    friends.map((f) => (
                      <div
                        key={f.friendId}
                        className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-2.5 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${f.online ? 'bg-emerald-400' : 'bg-slate-600'
                              }`}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">{f.username}</p>
                            <p className="truncate text-[10px] text-slate-400">
                              {f.status === 'incoming'
                                ? 'Request'
                                : f.status === 'outgoing'
                                  ? 'Pending'
                                  : f.online
                                    ? f.roomName
                                    : 'Offline'}
                            </p>
                          </div>
                        </div>
                        {f.status === 'incoming' && (
                          <div className="flex shrink-0 gap-1">
                            <button
                              type="button"
                              onClick={() => onAnswerFriend(f, true)}
                              aria-label={`Accept ${f.username}`}
                              className="cursor-pointer rounded-lg bg-emerald-500 px-2 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-emerald-400"
                            >
                              ✓
                            </button>
                            <button
                              type="button"
                              onClick={() => onAnswerFriend(f, false)}
                              aria-label={`Decline ${f.username}`}
                              className="cursor-pointer rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 transition hover:bg-white/20"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                        {f.online && f.roomId && (
                          <button
                            type="button"
                            onClick={() => {
                              setRoomsOpen(false);
                              onJoinFriend(f);
                            }}
                            className="shrink-0 cursor-pointer rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-emerald-400"
                          >
                            Join
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
          </div>

        {/* Right Controls */}
        <div className="relative flex shrink-0 items-center gap-1.5">
          {economy && (
            <>
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setRoomsOpen(false);
                  setPickerOpen(false);
                  setPocketOpen((prev) => !prev);
                }}
                title="Sunbeams"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums transition-colors ${pocketOpen
                  ? 'border-amber-300/60 bg-amber-500/20 text-amber-100'
                  : 'border-amber-400/25 bg-[#1b2130]/90 text-amber-300 hover:bg-[#252d40]'
                  }`}
              >
                <Sun className="h-3.5 w-3.5 text-amber-300" />
                <span>{economy.sunbeams}</span>
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setRoomsOpen(false);
                  setPickerOpen(false);
                  setPocketOpen((prev) => !prev);
                }}
                aria-label="Pocket"
                title="Pocket"
                className={`relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors ${pocketOpen
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700/40 bg-[#1b2130]/75 text-slate-300 hover:bg-[#252d40] hover:text-white'
                  }`}
              >
                <Backpack className="h-3.5 w-3.5" />
                {economy.equippedItemId && (
                  <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
                )}
              </button>
            </>
          )}
          {jukeboxTrack !== 'off' && (
            <button
              type="button"
              onClick={onCycleJukebox}
              title="Next track"
              className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-400/30 bg-indigo-950/80 px-2.5 py-1 text-xs font-semibold text-indigo-200 transition-colors hover:bg-indigo-900/80 sm:inline-flex"
            >
              <Music className="h-3.5 w-3.5 text-indigo-300" />
              {JUKEBOX_TRACKS.find((t) => t.id === jukeboxTrack)?.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenSettings?.()}
            aria-label="Settings"
            title="Settings"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-700/40 bg-[#1b2130]/75 text-slate-300 transition-colors hover:bg-[#252d40] hover:text-white"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute' : 'Mute'}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors ${muted
              ? 'border-slate-700/40 bg-[#1b2130]/60 text-slate-400 hover:bg-[#252d40] hover:text-white'
              : 'border-slate-700/40 bg-[#1b2130]/75 text-emerald-300 hover:bg-[#252d40]'
              }`}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => {
              setRoomsOpen(false);
              setPocketOpen(false);
              setPickerOpen((prev) => !prev);
            }}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600/50 bg-[#1b2130]/90 py-1 pl-1.5 pr-2.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-[#252d40]"
          >
            <div className="flex h-5 w-5 items-center justify-center overflow-hidden rounded-full bg-white/10">
              <AvatarPortrait
                avatarId={user.avatarId}
                avatarCustom={user.avatarCustom}
                size={20}
              />
            </div>
            <span className="max-w-[110px] truncate">{user.username}</span>
            <ChevronDown
              className={`h-3 w-3 text-slate-400 transition ${pickerOpen ? 'rotate-180' : ''
                }`}
            />
          </button>

          {pocketOpen && economy && onUsePocketItem && onBuyShopItem && (
            <div className="absolute right-0 top-full z-30 mt-2">
              <PocketPopover
                economy={economy}
                onUseItem={onUsePocketItem}
                onBuyItem={onBuyShopItem}
                onOpenCodex={onOpenCodex}
                onClose={() => setPocketOpen(false)}
              />
            </div>
          )}

          {pickerOpen && (
            <div className="absolute right-0 top-full z-30 mt-2">
              <AvatarPickerPopover
                user={user}
                combatProgress={combatProgress}
                onSelectAvatar={(id) => {
                  onSelectAvatar(id);
                }}
                onUpdateProfile={onUpdateProfile}
                onRename={onRename}
                onLogout={onLogout}
                onOpenMyLoft={onOpenMyLoft}
                onClose={() => setPickerOpen(false)}
              />
            </div>
          )}
        </div>
      </header>

      {/* Top-Left Contextual Stack: Pinned Quest Chip + Party Frame */}
      {((activeErrandDef && economy?.activeErrand) ||
        (party && onLeaveParty && onKickFromParty && onPromotePartyLeader)) && (
        <div className="pointer-events-none fixed left-3 top-14 z-20 flex flex-col items-start gap-2 *:pointer-events-auto">
          {activeErrandDef && economy?.activeErrand && (
            <div className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-[#131722]/88 py-1 pl-2.5 pr-1.5 text-[11px] font-semibold text-amber-100 shadow-lg backdrop-blur-md transition hover:border-amber-300/60">
              <button
                type="button"
                onClick={() => onOpenQuestJournal?.()}
                title="Quests (L)"
                className="inline-flex cursor-pointer items-center gap-1.5 text-left hover:text-white"
              >
                <span>
                  ☀ {activeErrandDef.chipLabel} · {economy.activeErrand.progress}/
                  {activeErrandDef.objective.targetCount}
                </span>
                <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-amber-200">
                  +{activeErrandDef.rewardSunbeams}☀
                </span>
              </button>
              <button
                type="button"
                onClick={() => onAbandonErrand?.()}
                aria-label="Abandon errand"
                title="Abandon errand"
                className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {party && onLeaveParty && onKickFromParty && onPromotePartyLeader && (
            <PartyFrame
              party={party}
              selfUserId={selfPublicId}
              combatState={combatState}
              roomPlayers={roomPlayers}
              onLeave={onLeaveParty}
              onKick={onKickFromParty}
              onPromote={onPromotePartyLeader}
              onMemberContextMenu={onPartyMemberContextMenu}
              onRejoin={pendingDungeonPrompt ? () => onJoinPartyDungeon?.(pendingDungeonPrompt.instanceId) : undefined}
            />
          )}
        </div>
      )}

      {/* Top-Center: Reconnecting & Celebration Pills */}
      {(status === 'reconnecting' || status === 'replaced' || (celebrationVisible && celebration)) && (
        <div className="pointer-events-none fixed left-1/2 top-14 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
          {status === 'reconnecting' && (
            <div
              role="status"
              className="inline-flex items-center gap-2 rounded-full border border-amber-300/45 bg-amber-950/85 px-3.5 py-1.5 text-xs font-semibold text-amber-100 shadow-lg shadow-amber-500/15 backdrop-blur-md"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              <span>Reconnecting…</span>
            </div>
          )}
          {status === 'replaced' && (
            <div
              role="status"
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-300/40 bg-slate-950/90 py-1 pl-3.5 pr-1 text-xs font-semibold text-slate-100 shadow-lg backdrop-blur-md"
            >
              <span>Open in another tab</span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="cursor-pointer rounded-full bg-amber-400 px-2.5 py-0.5 font-bold text-slate-950 transition hover:bg-amber-300"
              >
                Play here
              </button>
            </div>
          )}
          {celebrationVisible && celebration && (
            <div className="rounded-full border border-amber-300/45 bg-amber-950/85 px-3.5 py-1.5 text-xs font-semibold text-amber-100 shadow-lg shadow-amber-500/15 backdrop-blur-md">
              ✨ {celebration.wishedBy}&apos;s Wish
            </div>
          )}
        </div>
      )}

      {/* Live Tile-Flip Mini-GATE Pill (non-blocking) */}
      {tileFlip?.active && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-20 -translate-x-1/2">
          <div className="inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-amber-300/45 bg-slate-900/90 px-3.5 py-1.5 text-xs font-bold text-amber-100 shadow-xl shadow-black/40 backdrop-blur-md">
            <span className="shrink-0 font-extrabold text-amber-200">⚡ Tile-Flip</span>
            <span className="shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-black tabular-nums text-amber-200">
              {tileFlipSecsLeft}s
            </span>
            {topTileScores.length > 0 && (
              <span className="truncate text-[11px] font-semibold text-slate-200">
                {topTileScores.map((s) => `${s.username} ${s.score}`).join(' · ')}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Top-right Dungeon Shelf: Run Boons + Route Map (#166, #294) stacked cleanly with zero overlap */}
      {(() => {
        const selfCombat =
          selfId && combatState
            ? combatState.players.find((p) => p.connectionId === selfId) ?? null
            : null;
        const showMap = Boolean(dungeon && dungeon.lifecycle !== 'SUMMARY' && dungeon.map.length > 0);
        const hasBoons = Boolean(
          selfCombat?.runBuffs &&
            Object.values(selfCombat.runBuffs).some((n) => typeof n === 'number' && n > 0)
        );
        if (!showMap && !hasBoons) return null;
        return (
          <div className="pointer-events-none fixed right-4 top-16 z-20 flex flex-col items-end gap-2">
            {hasBoons && <RunBoonsShelf runBuffs={selfCombat?.runBuffs} />}
            {showMap && dungeon && (
              <RunMap
                map={dungeon.map}
                pathNodeIds={dungeon.pathNodeIds}
                nodeId={dungeon.nodeId}
                expanded={runMapOpen && runMapAllowed}
                grid={deepwayRun}
              />
            )}
          </div>
        );
      })()}

      {/* Top-Center Unified Dungeon Strip & Boss Bar (#294) */}
      {(() => {
        const activeBoss = combatState?.enemies.find((e) => {
          if (!e.alive) return false;
          if (dungeon) {
            return (
              e.kind === 'boss' ||
              (e.kind === 'miniboss' && (dungeon.roomKind === 'boss' || dungeon.roomKind === 'elite'))
            );
          }
          // In overworld combat zones (e.g. Lantern Grove), show boss bar only once engaged
          return (e.kind === 'boss' || e.kind === 'miniboss') && (e.hp < e.maxHp || e.lastHitAt > 0);
        }) ?? null;

        if (!dungeon && !activeBoss) return null;

        const elapsedSecs = dungeon ? Math.max(0, Math.floor(dungeon.activeElapsedMs / 1000)) : 0;
        const elapsedText = `${String(Math.floor(elapsedSecs / 60)).padStart(2, '0')}:${String(elapsedSecs % 60).padStart(2, '0')}`;

        return (
          <section
            id="dungeon-boss-strip"
            className="pointer-events-none fixed left-1/2 top-14 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5"
          >
            {dungeon && (
              <div
                className={`pointer-events-auto inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border bg-[#131722]/90 py-1 pl-3.5 pr-1.5 text-xs font-bold shadow-xl shadow-black/45 backdrop-blur-md ${
                  dungeon.outcome === 'DEFEAT'
                    ? 'border-rose-300/55 text-rose-100'
                    : dungeon.lifecycle === 'SUMMARY'
                    ? 'border-emerald-300/55 text-emerald-100'
                    : dungeon.difficulty === 'starlit-hard'
                      ? 'border-violet-300/50 text-violet-100'
                      : 'border-sky-300/45 text-sky-100'
                }`}
              >
                <Swords className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span className="shrink-0 font-extrabold text-white">
                  {dungeon.dungeonName}
                </span>
                {dungeon.difficulty === 'starlit-hard' && (
                  <span className="shrink-0 rounded-full bg-violet-500/30 px-2 py-0.5 text-[10px] font-extrabold text-violet-200 ring-1 ring-violet-300/40">
                    ★ Hard
                  </span>
                )}
                <span className="text-white/25">·</span>
                <span
                  className={`truncate text-[11px] font-bold ${
                    dungeon.outcome === 'DEFEAT'
                      ? 'text-rose-300'
                      : dungeon.lifecycle === 'SUMMARY' || dungeon.roomState === 'CLEARED'
                      ? 'text-emerald-300'
                      : dungeon.roomKind === 'boss'
                        ? 'text-amber-200'
                        : 'text-slate-200'
                  }`}
                >
                  {dungeon.stageLabel}
                </span>
                {dungeon.lifecycle === 'ACTIVE' && dungeon.roomState === 'LOCKED_COMBAT' && dungeon.roomEvent && (
                  <RoomEventChip dungeon={dungeon} event={dungeon.roomEvent} />
                )}
                {dungeon.lifecycle === 'ACTIVE' && (dungeon.roomKind === 'treasure' || dungeon.roomKind === 'event' || dungeon.roomKind === 'shop') && (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-200 ring-1 ring-amber-300/40">
                    {NODE_KIND_LABELS[dungeon.roomKind]}
                  </span>
                )}
                {dungeon.lifecycle === 'ACTIVE' && dungeon.roomState === 'LOCKED_COMBAT' && dungeon.mutator && (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-rose-400/15 px-2 py-0.5 text-[10px] font-extrabold text-rose-200 ring-1 ring-rose-300/40">
                    <Sparkles className="h-3 w-3" />
                    {MUTATOR_LABELS[dungeon.mutator]}
                  </span>
                )}
                {dungeon.lifecycle === 'ACTIVE' && (
                  <span
                    className={`shrink-0 tabular-nums text-[11px] font-extrabold ${
                      dungeon.livesRemaining > 0 ? 'text-rose-200' : 'text-slate-500'
                    }`}
                    title="Shared lives"
                  >
                    ♥ {dungeon.livesRemaining}
                  </span>
                )}
                {dungeon.lifecycle === 'ACTIVE' && (
                  <span className="shrink-0 tabular-nums text-[11px] font-extrabold text-orange-300" title="Ember Shards">
                    ◆ {dungeon.emberShards}
                  </span>
                )}
                {dungeon.lifecycle === 'ACTIVE' && (
                  <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-300" title="Elapsed">
                    {elapsedText}
                  </span>
                )}
                {onLeaveDungeon && (
                  <button
                    type="button"
                    onClick={onLeaveDungeon}
                    className="ml-1 shrink-0 cursor-pointer rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-rose-500/25 hover:text-rose-100"
                  >
                    Exit
                  </button>
                )}
              </div>
            )}

            {activeBoss && <BossBar enemy={activeBoss} selfId={selfId} />}
          </section>
        );
      })()}

      {/* Live Club Lounge HUD Pill (non-blocking) */}
      {clubLounge && (
        <div className="pointer-events-auto fixed left-1/2 top-16 z-20 -translate-x-1/2">
          <div className="inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-amber-300/45 bg-slate-900/92 py-1 pl-3 pr-1.5 text-xs font-bold text-amber-100 shadow-xl shadow-black/45 backdrop-blur-md">
            <ClubEmblemIcon emblemId={clubLounge.emblemId} size={15} className="shrink-0" />
            <span className="truncate font-extrabold text-white">{clubLounge.name}</span>
            <span className="shrink-0 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
              [{clubLounge.tag}]
            </span>
            <span className="text-white/25">·</span>
            <span className="shrink-0 text-[11px] font-bold tabular-nums text-amber-200">
              🔥 {clubLounge.vibeTier.label} · {clubLounge.vibePoints}
            </span>
            {clubLounge.canDecorate && onToggleLoungeEdit && (
              <button
                type="button"
                aria-label="Edit lounge"
                aria-pressed={loungeEditing}
                onClick={onToggleLoungeEdit}
                className={`ml-1 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                  loungeEditing
                    ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {loungeEditing ? <Check className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                {loungeEditing ? 'Done' : 'Edit'}
              </button>
            )}
            {onLeaveClubLounge && (
              <button
                type="button"
                onClick={onLeaveClubLounge}
                className="ml-1 shrink-0 cursor-pointer rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-rose-500/25 hover:text-rose-100"
              >
                Exit
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom-Center Contextual Stack (reclaims bottom-center canvas in peaceful zones) */}
      <div
        className={`pointer-events-none fixed left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1.5 ${
          isCombatRoom ? 'bottom-36' : 'bottom-5'
        }`}
      >
        {/* Transient non-blocking toast or 1-line Landmark Lore banner */}
        {(toast || loreBanner) && (
          <div className="max-w-md rounded-2xl border border-amber-300/35 bg-slate-900/92 px-4 py-2 text-center text-xs font-medium text-amber-100 shadow-xl backdrop-blur-md">
            {toast ?? loreBanner}
          </div>
        )}

      {/* Incoming Trade Invite pill (bottom-center stack so TargetFrame never occludes it) */}
      {pendingTradeInvite && (
        <div className="pointer-events-auto mx-auto mb-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/45 bg-slate-900/95 py-1 pl-3 pr-1.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
            <span className="max-w-[160px] truncate text-amber-100">
              ⇄ {pendingTradeInvite.fromName}
            </span>
            <button
              type="button"
              onClick={() => onRespondTradeInvite?.(pendingTradeInvite.tradeId, true)}
              className="cursor-pointer rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => onRespondTradeInvite?.(pendingTradeInvite.tradeId, false)}
              className="cursor-pointer rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {pendingClubInvite && (
        <div className="pointer-events-auto mx-auto mb-1" data-club-invite>
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-300/45 bg-slate-900/95 py-1 pl-3 pr-1.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
            <span className="max-w-[200px] truncate text-sky-100">
              ⚑ {pendingClubInvite.clubName}
            </span>
            <button
              type="button"
              onClick={() => onRespondClubInvite?.(pendingClubInvite.clubId, true)}
              className="cursor-pointer rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => onRespondClubInvite?.(pendingClubInvite.clubId, false)}
              className="cursor-pointer rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Incoming Party Invite pill */}
      {pendingPartyInvite && (
        <div role="region" aria-label="Party invite" className="pointer-events-auto mx-auto mb-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-300/45 bg-slate-900/95 py-1 pl-3 pr-1.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
            <Users className="h-3.5 w-3.5 text-sky-300" />
            <span className="max-w-[160px] truncate text-sky-100">
              Party · {pendingPartyInvite.fromName}
            </span>
            <button
              type="button"
              onClick={() => onRespondPartyInvite?.(pendingPartyInvite.partyId, true)}
              className="cursor-pointer rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => onRespondPartyInvite?.(pendingPartyInvite.partyId, false)}
              className="cursor-pointer rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Incoming Party Dungeon Join pill */}
      {pendingDungeonPrompt && !dungeonPromptDismissed && (
        <div
          role="region"
          aria-label="Party dungeon prompt"
          className="pointer-events-auto mx-auto mb-1"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-300/45 bg-slate-900/95 py-1 pl-3 pr-1.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
            <Swords className="h-3.5 w-3.5 text-sky-300" />
            <span className="max-w-[180px] truncate text-sky-100">
              {pendingDungeonPrompt.dungeonName}
            </span>
            <button
              type="button"
              onClick={() => onJoinPartyDungeon?.(pendingDungeonPrompt.instanceId)}
              className="cursor-pointer rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              Join
            </button>
            <button
              type="button"
              onClick={() => onDismissDungeonPrompt?.()}
              className="cursor-pointer rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Active Follow Tether pill */}
      {followingName && (
        <div className="pointer-events-auto mx-auto mb-1">
          <button
            type="button"
            onClick={onStopFollow}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-300/40 bg-slate-900/90 px-3.5 py-1.5 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur-md transition hover:bg-slate-800"
          >
            <Footprints className="h-3.5 w-3.5" />
            <span>Following {followingName}</span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-200">
              Stop
            </span>
          </button>
        </div>
      )}

      {/* Active Stall Pill */}
      {ownStall && (
        <div className="pointer-events-auto mx-auto mb-1">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-slate-900/92 py-1 pl-3 pr-1.5 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md">
            <span className="max-w-[180px] truncate">🏪 {ownStall.title}</span>
            <button
              type="button"
              onClick={() => onManageOwnStall?.(ownStall)}
              className="cursor-pointer rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-400/30 hover:text-amber-100"
            >
              Manage
            </button>
            <button
              type="button"
              onClick={() => onCloseOwnStall?.()}
              className="cursor-pointer rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300 transition hover:bg-rose-500/25 hover:text-rose-200"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Contextual [E] Prompt (Interactive Prop or Nearby NPC) */}
      {visibleNearbyProp ? (
        <div className={PROMPT_CLASS}>
          <button
            type="button"
            onClick={() => onPropInteract(visibleNearbyProp)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-amber-300/45 bg-slate-900/92 px-4 py-2 text-xs font-bold text-amber-100 shadow-xl shadow-black/40 backdrop-blur-md transition hover:scale-[1.02] hover:border-amber-300 hover:bg-slate-800"
          >
            <span className="rounded bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300">
              E
            </span>
            {visibleNearbyProp.kind === 'seat' && (
              <>
                <Armchair className="h-3.5 w-3.5 text-amber-300" />
                <span>Sit on {visibleNearbyProp.label}</span>
              </>
            )}
            {visibleNearbyProp.kind === 'jukebox' && (
              <>
                <Music className="h-3.5 w-3.5 text-indigo-300" />
                <span>
                  {visibleNearbyProp.label}:{' '}
                  {JUKEBOX_TRACKS.find((t) => t.id === jukeboxTrack)?.label ?? 'Off'}
                </span>
              </>
            )}
            {visibleNearbyProp.kind === 'arcade' && (
              <>
                <Gamepad2 className="h-3.5 w-3.5 text-cyan-300" />
                <span>Play {visibleNearbyProp.label}</span>
              </>
            )}
            {visibleNearbyProp.kind === 'landmark' && (
              <>
                <BookOpen className="h-3.5 w-3.5 text-amber-300" />
                <span>Inspect {visibleNearbyProp.label}</span>
              </>
            )}
            {visibleNearbyProp.kind === 'guestbook' && (
              <>
                <BookHeart className="h-3.5 w-3.5 text-rose-300" />
                <span>Sign {visibleNearbyProp.label}</span>
              </>
            )}
            {visibleNearbyProp.kind === 'wish_fountain' && (
              <>
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>Make a Wish ({FOUNTAIN_WISH_COST} ☀)</span>
              </>
            )}
            {visibleNearbyProp.kind === 'market_mat' && (
              <>
                <Store className="h-3.5 w-3.5 text-amber-300" />
                <span>
                  {occupyingNearbyStall
                    ? isOwnNearbyStall
                      ? 'Manage Stall'
                      : `Browse ${occupyingNearbyStall.title}`
                    : 'Open Stall'}
                </span>
              </>
            )}
            {visibleNearbyProp.kind === 'fishing_spot' && (
              <>
                <Fish className="h-3.5 w-3.5 text-sky-300" />
                <span>Fish · {visibleNearbyProp.label}</span>
              </>
            )}
            {visibleNearbyProp.kind === 'forage_spot' && (
              <>
                <Flower2 className="h-3.5 w-3.5 text-emerald-300" />
                <span>Forage</span>
              </>
            )}
            {visibleNearbyProp.kind === 'planter_box' && (
              <>
                <Sprout className="h-3.5 w-3.5 text-lime-300" />
                <span>Tend Planter</span>
              </>
            )}
            {visibleNearbyProp.kind === 'museum_case' && (
              <>
                <BookOpen className="h-3.5 w-3.5 text-amber-300" />
                <span>Museum</span>
              </>
            )}
            {visibleNearbyProp.kind === 'brew_station' && (
              <>
                <Coffee
                  className={`h-3.5 w-3.5 ${
                    canHelpStirNearbyBrew ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                />
                <span>{canHelpStirNearbyBrew ? 'Help Stir' : 'Brew'}</span>
              </>
            )}
            {visibleNearbyProp.kind === 'jam_circle' && (
              <>
                <Music className="h-3.5 w-3.5 text-violet-300" />
                <span>Jam</span>
              </>
            )}
            {visibleNearbyProp.kind === 'tabletop' && (
              <>
                <Gamepad2 className="h-3.5 w-3.5 text-amber-300" />
                <span>Play</span>
              </>
            )}
            {visibleNearbyProp.kind === 'sketch_easel' && (
              <>
                <Palette className="h-3.5 w-3.5 text-cyan-300" />
                <span>Sketch</span>
              </>
            )}
            {visibleNearbyProp.kind === 'tile_flip' && (
              <>
                <Zap className="h-3.5 w-3.5 text-amber-300" />
                <span>Tile-Flip</span>
              </>
            )}
            {visibleNearbyProp.kind === 'dungeon_gate' && (
              <>
                <Swords className="h-3.5 w-3.5 text-sky-300" />
                <span>Enter Gate</span>
              </>
            )}
            {visibleNearbyProp.kind === 'deepway_gate' && (
              <>
                <Swords className="h-3.5 w-3.5 text-amber-300" />
                <span>Deepway Gate</span>
              </>
            )}
            {visibleNearbyProp.kind === 'armory' && (
              <>
                <Swords className="h-3.5 w-3.5 text-amber-300" />
                <span>Armory</span>
              </>
            )}
            {visibleNearbyProp.kind === 'dungeon_campfire' && (
              <>
                <Flame className="h-3.5 w-3.5 text-amber-300" />
                <span>Rest at Fire</span>
              </>
            )}
            {visibleNearbyProp.kind === 'dungeon_merchant' && (
              <>
                <Gem className="h-3.5 w-3.5 text-orange-300" />
                <span>Merchant</span>
              </>
            )}
            {visibleNearbyProp.kind === 'dungeon_shrine' && (
              <>
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>Shrine</span>
              </>
            )}
            {visibleNearbyProp.kind === 'club_hearth' && (
              <>
                <Flame className="h-3.5 w-3.5 text-amber-300" />
                <span>Club Hearth</span>
              </>
            )}
          </button>
        </div>
      ) : nearbyNpc ? (
        <div className={PROMPT_CLASS}>
          <button
            type="button"
            onClick={() => onInteractNpc?.(nearbyNpc)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-amber-300/45 bg-slate-900/92 px-4 py-2 text-xs font-bold text-amber-100 shadow-xl shadow-black/40 backdrop-blur-md transition hover:scale-[1.02] hover:border-amber-300 hover:bg-slate-800"
          >
            <span className="rounded bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300">
              E
            </span>
            <MessageCircle className="h-3.5 w-3.5 text-amber-300" />
            <span>Talk to {nearbyNpc.username}</span>
          </button>
        </div>
      ) : null}
      </div>

      {/* BOTTOM-LEFT SINGLETON CHAT DOCK (global across all zones) */}
      <div className="flex flex-col items-start">
        <div
          id="chat-dock"
          className={`pointer-events-auto relative w-[260px] rounded-xl border border-slate-700/60 bg-[#131722]/90 shadow-xl backdrop-blur-md transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100 sm:w-[290px] ${
            emoteOpen ? 'opacity-100' : 'opacity-55'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
              Chat
              {!chatOpen && chatMessages.length > 0 && (
                <span className="font-mono text-[10px] font-semibold text-slate-400">
                  ({chatMessages.length})
                </span>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              {moderatedCount > 0 && (
                <button
                  type="button"
                  onClick={onResetModeration}
                  title="Clear filters"
                  className="cursor-pointer rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 transition hover:bg-amber-400/25"
                >
                  {moderatedCount} filtered · Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setChatOpen((v) => !v)}
                className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                {chatOpen ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {/* Collapsible Message Log */}
          {chatOpen && (
            <div className="h-24 space-y-1.5 overflow-y-auto px-2.5 py-2 text-xs">
              {chatMessages.map((msg) =>
                msg.scope === 'whisper' ? (
                  <div key={msg.id} className="leading-snug text-fuchsia-200">
                    <span className="mr-1.5 font-bold text-fuchsia-300">
                      {msg.playerId === selfId ? `To ${msg.toName ?? '?'}` : `From ${msg.username}`}:
                    </span>
                    <span className="break-words">{msg.text}</span>
                  </div>
                ) : (
                  <div key={msg.id} className="leading-snug text-slate-100">
                    {msg.scope === 'nearby' && (
                      <span className="mr-1 rounded bg-indigo-500/30 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-indigo-200">
                        Nearby
                      </span>
                    )}
                    <span
                      className={`mr-1.5 font-bold ${
                        msg.provider === 'discord'
                          ? 'text-indigo-300'
                          : msg.provider === 'npc'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                      }`}
                    >
                      {msg.username}:
                    </span>
                    <span className="break-words text-slate-200">{msg.text}</span>
                  </div>
                )
              )}
              <div ref={logEndRef} />
            </div>
          )}

          {/* Docked Input Bar + Emote Popover */}
          <form
            onSubmit={handleSubmit}
            className={`flex items-center gap-1.5 px-2 py-1.5 ${chatOpen ? 'border-t border-white/10' : ''}`}
          >
            <button
              type="button"
              onClick={onToggleChatScope}
              title={chatScope === 'nearby' ? 'Nearby chat' : 'Room chat'}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition ${
                chatScope === 'nearby'
                  ? 'bg-indigo-500/30 text-indigo-200 ring-1 ring-indigo-400/50 hover:bg-indigo-500/40'
                  : 'bg-white/10 text-slate-300 hover:bg-white/15 hover:text-white'
              }`}
            >
              {chatScope === 'nearby' ? (
                <>
                  <Radio className="h-3 w-3" />
                  Nearby
                </>
              ) : (
                <>
                  <Globe className="h-3 w-3" />
                  Room
                </>
              )}
            </button>
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  inputRef.current?.blur();
                }
              }}
              maxLength={160}
              placeholder={chatScope === 'nearby' ? 'Message nearby…' : 'Message room…'}
              className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
            />
            <div ref={emoteMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-label="Emotes"
                aria-expanded={emoteOpen}
                onClick={() => setEmoteOpen((v) => !v)}
                className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition ${
                  emoteOpen
                    ? 'bg-white/15 text-amber-300'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Smile className="h-3.5 w-3.5" />
              </button>
              {emoteOpen && (
                <div
                  id="emote-popover"
                  className="absolute bottom-full right-0 z-50 mb-2 flex items-center gap-1 rounded-xl border border-slate-700/70 bg-[#131722]/95 p-1 shadow-xl backdrop-blur-md"
                >
                  {EMOTES.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => {
                        onSendEmote(em.id);
                        setEmoteOpen(false);
                      }}
                      title={isCombatRoom ? em.label : `${em.label} (${em.shortcut})`}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-sm transition hover:scale-110 hover:bg-white/15 active:scale-95"
                    >
                      {em.emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="submit"
              aria-label="Send chat message"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md bg-emerald-500 text-slate-950 transition hover:bg-emerald-400"
            >
              <Send className="h-3 w-3" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

const ROOM_EVENT_ICONS: Record<RoomEventId, typeof Zap> = {
  'rune-pulse': Zap,
  survive: Hourglass,
  'priority-target': Crosshair,
  'hold-plates': CircleDot,
  'brazier-order': Flame,
};

const fmtClock = (ms: number) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

/** Room event chip (#158, #159): label, countdown, or objective counter. */
function RoomEventChip({ dungeon, event }: { dungeon: DungeonRunState; event: RoomEventId }) {
  const endsAt = dungeon.eventEndsAt;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [endsAt]);
  const Icon = ROOM_EVENT_ICONS[event];
  let text = ROOM_EVENT_LABELS[event];
  const clockMs = endsAt !== null ? endsAt - serverNow() : dungeon.eventRemainingMs;
  if (clockMs !== null) text = fmtClock(clockMs);
  if (dungeon.eventProgress) {
    const count = `${dungeon.eventProgress.done}/${dungeon.eventProgress.need}`;
    text = clockMs !== null ? `${count} · ${text}` : count;
  }
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-amber-200 ring-1 ring-amber-300/40">
      <Icon className="h-3 w-3" />
      {text}
    </span>
  );
}
