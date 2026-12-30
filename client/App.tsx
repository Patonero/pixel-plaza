import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import {
  getClubGrid,
  type ClubBadge,
  type ClubDetail,
  type ClubSummary,
} from '@shared/clubs';
import {
  getSpeciesDef,
  type CodexOverviewState,
  type SpeciesDef,
  type SpeciesId,
} from '@shared/codex';
import type { CombatVfxEvent } from '@shared/combat';
import { COMBAT_TUNING } from '@shared/combatTuning';
import { isMerchantKind } from '@shared/dungeons';
import {
  listErrands,
  getErrandDef,
  getErrandForNpc,
  type PlayerEconomyState,
  type PocketItemId,
  type TreatKind,
} from '@shared/economy';
import { LOFT_GRID, LOFT_TILE, validateGridLayout, type DecorGrid, type GridLayoutItem } from '@shared/lofts';
import type { ArcadeGameId } from '@shared/minigames';
import {
  JUKEBOX_TRACKS,
  isPersistentProvider,
  parseSlashCommand,
  type AuthUser,
  type ChatScope,
  type Direction,
  type FriendEntry,
  type MarketStallState,
  type PartyMemberState,
  type PlayerState,
} from '@shared/protocol';
import { findFreeSeat, getRoomDefinition, isCampfireLit, isValidRoomId, type InteractiveProp, type RoomId } from '@shared/world';
import { soundEngine } from './audio/chimes';
import { PlazaCanvas } from './world/PlazaCanvas';
import { buildLoftCandidate, findLoftItemAt, snapLoftCell, type LoftPlacing } from './world/loftEdit';
import { usePlazaSocket } from './hooks/usePlazaSocket';
import { useStoredIdSet } from './hooks/useUiHelpers';
import { LandingOverlay } from './components/LandingOverlay';
import { ChatHud } from './components/ChatHud';
import { CombatBar, type LocalCombatHudState } from './components/CombatBar';
import { ArcadeModal } from './components/ArcadeModal';
import { BrewOverlay } from './components/BrewOverlay';
import { CombatTuningPanel } from './components/CombatTuningPanel';
import { ClubModal } from './components/ClubModal';
import { DistrictAtlasModal } from './components/DistrictAtlasModal';
import { DungeonGateModal } from './components/DungeonGateModal';
import { KeywordPickerModal } from './components/KeywordPickerModal';
import { DungeonIntroBanner } from './components/DungeonIntroBanner';
import { DungeonMerchantModal } from './components/DungeonMerchantModal';
import { DungeonSummaryModal } from './components/DungeonSummaryModal';
import { ArmoryModal } from './components/ArmoryModal';
import { FeedbackModal } from './components/FeedbackModal';
import { SettingsModal } from './components/SettingsModal';
import {
  readLanguageFilter,
  writeLanguageFilter,
} from './socialSettings';
import { maskProfanity } from '@shared/names';
import {
  FishingOverlay,
  type FishingAttemptInfo,
  type FishingCatchResult,
} from './components/FishingOverlay';
import { GuestbookModal } from './components/GuestbookModal';
import { JamOverlay } from './components/JamOverlay';
import { LoftHud } from './components/LoftHud';
import { MuseumModal } from './components/MuseumModal';
import { NpcDialogueModal } from './components/NpcDialogueModal';
import { QuestJournalModal } from './components/QuestJournalModal';
import { SketchModal } from './components/SketchModal';
import { StallModal } from './components/StallModal';
import { TabletopModal } from './components/TabletopModal';
import { TargetContextMenu, TargetFrame, remoteMemberDisabledActions } from './components/TargetFrame';
import { TradeModal } from './components/TradeModal';

interface GridEditTarget {
  layout: readonly GridLayoutItem[];
  grid: DecorGrid;
  // Method syntax: each grid passes its own narrower item type
  setLayout(layout: GridLayoutItem[]): void;
}

const AUTH_NOTICES: Record<string, string> = {
  discord_not_configured: 'Discord sign-in unavailable.',
  discord_failed: 'Discord sign-in failed.',
  banned: 'Account banned.',
};

/** POST JSON; returns the server's error text, or null on success. */
const postJson = async (url: string, body: unknown = {}) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) return 'Network error';
  if (res.ok) return null;
  return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Failed';
};

const EMPTY_COMBAT_VFX: readonly CombatVfxEvent[] = [];
const EMPTY_KEYWORDS: readonly string[] = [];

function getInitialRoomFromUrl(): RoomId {
  const r = new URLSearchParams(window.location.search).get('room');
  return r && isValidRoomId(r) ? r : 'sunbeam-plaza';
}

function getBobberPoint(prop: InteractiveProp): { x: number; y: number } {
  if (prop.id === 'plaza-fountain-fish') return { x: 582, y: 400 };
  if (prop.id === 'meadow-pond-fish') return { x: 354, y: 580 };
  return { x: prop.x, y: prop.y + 62 };
}

interface MeResponse {
  user: AuthUser | null;
  discordConfigured: boolean;
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [discordConfigured, setDiscordConfigured] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [roomFading, setRoomFading] = useState(false);
  const [initialRoom] = useState<RoomId>(getInitialRoomFromUrl);
  const [chatScope, setChatScope] = useState<ChatScope>('room');
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [nearbyProp, setNearbyProp] = useState<InteractiveProp | null>(null);
  const [nearbyNpc, setNearbyNpc] = useState<PlayerState | null>(null);
  const [loreBanner, setLoreBanner] = useState<string | null>(null);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [dungeonGateOpen, setDungeonGateOpen] = useState(false);
  const [deepwayGateOpen, setDeepwayGateOpen] = useState(false);
  const [merchantOpen, setMerchantOpen] = useState(false);
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [questJournalOpen, setQuestJournalOpen] = useState(false);
  const [activeArcadeGame, setActiveArcadeGame] = useState<ArcadeGameId | null>(null);
  const [activeTabletopProp, setActiveTabletopProp] = useState<InteractiveProp | null>(null);
  const [activeSketchProp, setActiveSketchProp] = useState<InteractiveProp | null>(null);
  const [guestbookOpen, setGuestbookOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [languageFilter, setLanguageFilter] = useState(readLanguageFilter);
  const [stallModal, setStallModal] = useState<{ mode: 'setup' | 'browse'; matId: string } | null>(
    null
  );
  const [codex, setCodex] = useState<CodexOverviewState>({ discovered: [], museum: [] });
  const [museumModalMode, setMuseumModalMode] = useState<'museum' | 'codex' | null>(null);
  const [activeFishing, setActiveFishing] = useState<{
    prop: InteractiveProp;
    bobberX: number;
    bobberY: number;
    attempt: FishingAttemptInfo;
  } | null>(null);
  const [activeBrewProp, setActiveBrewProp] = useState<InteractiveProp | null>(null);
  const [activeJamProp, setActiveJamProp] = useState<InteractiveProp | null>(null);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [economy, setEconomy] = useState<PlayerEconomyState | null>(null);
  const [myClub, setMyClub] = useState<ClubDetail | null>(null);
  const [publicClubs, setPublicClubs] = useState<ClubSummary[]>([]);
  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [followTargetId, setFollowTargetId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [activeNpcDialogueId, setActiveNpcDialogueId] = useState<string | null>(null);
  const [walkToNpcRequest, setWalkToNpcRequest] = useState<{
    npcId: string;
    nonce: number;
  } | null>(null);
  const [chatPrefill, setChatPrefill] = useState<{ text: string; nonce: number } | null>(null);
  const [canvasContextMenu, setCanvasContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [partyMemberMenu, setPartyMemberMenu] = useState<{
    userId: string;
    x: number;
    y: number;
  } | null>(null);
  const [sitRequest, setSitRequest] = useState<{
    x: number;
    y: number;
    facing: Direction;
    nonce: number;
  } | null>(null);
  const [localCombatHud, setLocalCombatHud] = useState<LocalCombatHudState | null>(null);
  const [loftEditing, setLoftEditing] = useState(false);
  const [loftPlacing, setLoftPlacing] = useState<LoftPlacing | null>(null);

  const mutedPlayers = useStoredIdSet('pp_muted_players');
  const aimWorldRef = useRef({ x: 600, y: 400 });
  const userRef = useRef(user);
  userRef.current = user;
  const lastPersistedProfileRef = useRef<string | null>(null);
  const handleServerSelfProfile = useCallback(
    (profile: {
      avatarId?: AvatarId;
      statusText?: string | null;
      nameColor?: NameColorId;
      avatarCustom?: AvatarCustomization | null;
      username?: string;
    }) => {
      const prev = userRef.current;
      if (!prev) return;
      const next: AuthUser = {
        ...prev,
        ...(profile.avatarId !== undefined ? { avatarId: profile.avatarId } : {}),
        ...(profile.statusText !== undefined ? { statusText: profile.statusText } : {}),
        ...(profile.nameColor !== undefined ? { nameColor: profile.nameColor } : {}),
        ...(profile.avatarCustom !== undefined ? { avatarCustom: profile.avatarCustom } : {}),
        ...(profile.username ? { username: profile.username } : {}),
      };
      setUser(next);
      const sig = JSON.stringify([
        next.avatarId,
        next.statusText ?? null,
        next.nameColor ?? 'default',
        next.avatarCustom ?? null,
      ]);
      if (sig === lastPersistedProfileRef.current) return;
      lastPersistedProfileRef.current = sig;
      if (profile.avatarId !== undefined) {
        void fetch('/api/auth/avatar', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ avatarId: next.avatarId }),
        }).catch(() => {});
      } else {
        void fetch('/api/auth/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            statusText: next.statusText ?? '',
            nameColor: next.nameColor ?? 'default',
            avatarCustom: next.avatarCustom ?? null,
          }),
        }).catch(() => {});
      }
    },
    []
  );
  const socket = usePlazaSocket(user, initialRoom, handleServerSelfProfile);
  const isCombatRoom = Boolean(getRoomDefinition(socket.roomId).combatEnabled);
  useEffect(() => {
    if (isCombatRoom) setArmoryOpen(false);
  }, [isCombatRoom]);
  const overworldRoomId: RoomId = isValidRoomId(socket.roomId)
    ? socket.roomId
    : socket.roomId.startsWith('club:') || socket.roomId.startsWith('home:')
      ? 'sunbeam-plaza'
      : 'lantern-grove';

  useEffect(() => {
    if (
      !user ||
      socket.roomId.startsWith('club:') ||
      socket.roomId.startsWith('home:') ||
      socket.roomId.startsWith('dungeon:') ||
      !isValidRoomId(socket.roomId)
    ) {
      return;
    }
    const desired =
      socket.roomId === 'sunbeam-plaza' ? '/' : `/?room=${encodeURIComponent(socket.roomId)}`;
    if (`${window.location.pathname}${window.location.search}` !== desired) {
      window.history.replaceState({}, '', desired);
    }
  }, [user, socket.roomId]);

  useEffect(() => {
    const unlock = () => soundEngine.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const notice = AUTH_NOTICES[params.get('auth') ?? ''];
    if (notice) {
      setAuthNotice(notice);
      params.delete('auth');
      const next = params.toString();
      window.history.replaceState({}, '', next ? `/?${next}` : '/');
    }

    fetch('/api/auth/me')
      .then((res) => res.json() as Promise<MeResponse>)
      .then((data) => {
        setUser(data.user);
        setDiscordConfigured(Boolean(data.discordConfigured));
      })
      .catch(() => setAuthNotice('Server unreachable.'))
      .finally(() => setLoadingAuth(false));
  }, []);

  const handleGuestLogin = useCallback(
    async (username: string, avatarId: AvatarId): Promise<string | null> => {
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username || undefined, avatarId }),
      }).catch(() => null);
      const data = (await res?.json().catch(() => null)) as
        | { user?: AuthUser; error?: string }
        | null;
      if (!res?.ok || !data?.user) return data?.error ?? 'Try again';
      setUser(data.user);
      setAuthNotice(null);
      return null;
    },
    []
  );

  const handleSelectAvatar = useCallback(
    async (avatarId: AvatarId) => {
      setUser((prev) => (prev ? { ...prev, avatarId, avatarCustom: null } : prev));
      if (socket.status === 'connected') {
        socket.sendAvatar(avatarId);
        return;
      }
      await fetch('/api/auth/avatar', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarId }),
      }).catch(() => {});
    },
    [socket]
  );

  const handleUpdateProfile = useCallback(
    async (patch: {
      statusText?: string;
      nameColor?: NameColorId;
      avatarCustom?: AvatarCustomization | null;
    }) => {
      setUser((prev) =>
        prev
          ? {
              ...prev,
              statusText:
                patch.statusText !== undefined
                  ? patch.statusText.trim() || null
                  : prev.statusText,
              nameColor: patch.nameColor ?? prev.nameColor,
              avatarCustom:
                patch.avatarCustom !== undefined ? patch.avatarCustom : prev.avatarCustom,
            }
          : prev
      );
      if (socket.status === 'connected') {
        socket.sendProfile(patch);
        return;
      }
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => null);
      if (res && !res.ok) {
        const data = (await res.json().catch(() => null)) as { user?: AuthUser } | null;
        if (data?.user) setUser(data.user);
      }
    },
    [socket]
  );

  /** Resolves to an error label, or null on success. */
  const handleRename = useCallback(
    async (username: string): Promise<string | null> => {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      }).catch(() => null);
      const data = (await res?.json().catch(() => null)) as
        | { user?: AuthUser; error?: string }
        | null;
      if (!res?.ok || !data?.user) return data?.error ?? 'Try later';
      const saved = data.user.username;
      setUser((prev) => (prev ? { ...prev, username: saved } : prev));
      socket.sendProfile({ username: saved });
      return null;
    },
    [socket]
  );

  const handleSwitchRoom = useCallback(
    (targetRoomId: RoomId, spawn?: { x: number; y: number }) => {
      if (targetRoomId === socket.roomId) return;
      setActiveBrewProp(null);
      setActiveJamProp(null);
      setActiveArcadeGame(null);
      setDungeonGateOpen(false);
      if (activeTabletopProp) {
        socket.leaveTabletop(activeTabletopProp.id);
        setActiveTabletopProp(null);
      }
      if (activeSketchProp) {
        socket.leaveSketch(activeSketchProp.id);
        setActiveSketchProp(null);
      }
      soundEngine.playPortalWhoosh();
      setRoomFading(true);
      window.setTimeout(() => {
        socket.switchRoom(targetRoomId, spawn);
        window.setTimeout(() => setRoomFading(false), 180);
      }, 150);
    },
    [socket, activeTabletopProp, activeSketchProp]
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      if (!next) soundEngine.unlock();
      return next;
    });
  }, []);

  const handleCycleJukebox = useCallback(() => {
    soundEngine.unlock();
    const idx = JUKEBOX_TRACKS.findIndex((t) => t.id === socket.jukeboxTrack);
    const next = JUKEBOX_TRACKS[(idx + 1) % JUKEBOX_TRACKS.length] ?? JUKEBOX_TRACKS[0];
    socket.sendJukebox(next.id);
  }, [socket]);

  const refreshFriends = useCallback(() => {
    if (!user || !isPersistentProvider(user.provider)) {
      setFriends([]);
      return;
    }
    fetch('/api/social/friends')
      .then((res) => res.json() as Promise<{ friends?: FriendEntry[] }>)
      .then((data) => setFriends(data.friends ?? []))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (user && isPersistentProvider(user.provider)) refreshFriends();
    else setFriends([]);
  }, [user, refreshFriends, socket.friendsVersion]);

  useEffect(() => {
    if (!user) {
      setEconomy(null);
      return;
    }
    let cancelled = false;
    fetch('/api/economy')
      .then((res) => (res.ok ? (res.json() as Promise<{ economy: PlayerEconomyState }>) : null))
      .then((data) => {
        if (!cancelled && data?.economy) setEconomy(data.economy);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const refreshCodex = useCallback(async () => {
    try {
      const res = await fetch('/api/codex');
      if (!res.ok) return;
      const data = (await res.json()) as { codex?: CodexOverviewState };
      if (data.codex) setCodex(data.codex);
    } catch {
      // ignore transient network errors
    }
  }, []);

  const refreshClubs = useCallback(async () => {
    try {
      const res = await fetch('/api/clubs');
      if (!res.ok) return;
      const data = (await res.json()) as {
        myClub?: ClubDetail | null;
        publicClubs?: ClubSummary[];
      };
      setMyClub(data.myClub ?? null);
      setPublicClubs(data.publicClubs ?? []);
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setCodex({ discovered: [], museum: [] });
      setMyClub(null);
      setPublicClubs([]);
      setClubModalOpen(false);
      setActiveFishing(null);
      setActiveBrewProp(null);
      setActiveJamProp(null);
      setActiveArcadeGame(null);
      setActiveTabletopProp(null);
      setActiveSketchProp(null);
      setMuseumModalMode(null);
      setDungeonGateOpen(false);
      return;
    }
    void refreshCodex();
    void refreshClubs();
  }, [user?.id, refreshCodex, refreshClubs]);

  useEffect(() => {
    if (socket.economyPush) setEconomy(socket.economyPush);
  }, [socket.economyPush]);

  const showToast = socket.showToast;
  const postEconomyAction = useCallback(
    async (
      endpoint: string,
      body?: Record<string, unknown>,
      sound?: 'emote' | 'reward'
    ): Promise<void> => {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : '{}',
        });
        const data = (await res.json().catch(() => null)) as {
          action?: string;
          economy?: PlayerEconomyState;
          toast?: string;
          error?: string;
        } | null;
        if (data?.economy) setEconomy(data.economy);
        if (!res.ok) {
          if (data?.error) showToast(data.error);
          return;
        }
        // Skip local chime when consumable 'used' already triggers WS emote chime
        if (sound === 'reward') soundEngine.playRewardChime();
        else if (sound === 'emote' && data?.action !== 'used') soundEngine.playEmoteChime();
        if (data?.toast) showToast(data.toast);
      } catch {
        showToast('Action failed.');
      }
    },
    [showToast]
  );

  const handleUsePocketItem = useCallback(
    (itemId: PocketItemId) => {
      void postEconomyAction('/api/economy/pocket/use', { itemId }, 'emote');
    },
    [postEconomyAction]
  );

  const handleBuyShopItem = useCallback(
    (itemId: PocketItemId) => {
      void postEconomyAction('/api/economy/shop/buy', { itemId }, 'reward');
    },
    [postEconomyAction]
  );

  const handleAcceptErrand = useCallback(
    (errandId: string) => {
      void postEconomyAction('/api/economy/errands/accept', { errandId }, 'emote');
    },
    [postEconomyAction]
  );

  const handleAbandonErrand = useCallback(() => {
    void postEconomyAction('/api/economy/errands/abandon');
  }, [postEconomyAction]);

  const handleGiftTreat = useCallback(
    (target: PlayerState, treat: TreatKind) => {
      void postEconomyAction('/api/economy/gift', {
        targetId: target.id,
        targetName: target.username,
        treat,
      });
    },
    [postEconomyAction]
  );

  const handleToggleFriend = useCallback(
    async (player: Pick<PlayerState, 'id' | 'username' | 'avatarId' | 'provider'>) => {
      if (!user || !isPersistentProvider(user.provider) || !isPersistentProvider(player.provider)) {
        return;
      }
      const baseId = player.id.split('#')[0] ?? player.id;
      // An incoming request is accepted by adding back
      const exists = friends.some((f) => f.friendId === baseId && f.status !== 'incoming');
      if (exists) {
        await fetch(`/api/social/friends/${encodeURIComponent(baseId)}`, {
          method: 'DELETE',
        }).catch(() => {});
      } else {
        await fetch('/api/social/friends', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            friendId: baseId,
            username: player.username,
            avatarId: player.avatarId,
          }),
        }).catch(() => {});
      }
      refreshFriends();
    },
    [user, friends, refreshFriends]
  );

  const handleJoinFriend = useCallback(
    (friend: FriendEntry) => {
      if (!friend.roomId) return;
      handleSwitchRoom(friend.roomId);
    },
    [handleSwitchRoom]
  );

  const handleAnswerFriend = useCallback(
    async (friend: FriendEntry, accept: boolean) => {
      await (accept
        ? fetch('/api/social/friends', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              friendId: friend.friendId,
              username: friend.username,
              avatarId: friend.avatarId,
            }),
          })
        : fetch(`/api/social/friends/${encodeURIComponent(friend.friendId)}`, { method: 'DELETE' })
      ).catch(() => {});
      refreshFriends();
    },
    [refreshFriends]
  );

  const clearClubInvite = socket.clearClubInvite;

  const handleClubInvite = useCallback(
    async (target: Pick<PlayerState, 'id' | 'username'>) => {
      const error = await postJson('/api/clubs/invite', { targetId: target.id });
      showToast(error ?? `Club invite sent to ${target.username}`);
    },
    [showToast]
  );

  const handleRespondClubInvite = useCallback(
    async (clubId: string, accept: boolean) => {
      clearClubInvite();
      const error = await postJson(`/api/clubs/${encodeURIComponent(clubId)}/${accept ? 'join' : 'decline'}`);
      if (error) showToast(error);
      if (accept) void refreshClubs();
    },
    [clearClubInvite, showToast, refreshClubs]
  );

  const sendFishingState = socket.sendFishingState;
  const sendNpcInteract = socket.sendNpcInteract;

  // Pause NPC patrol and turn them toward the player while dialogue is open
  useEffect(() => {
    if (!user) return;
    sendNpcInteract(activeNpcDialogueId);
  }, [activeNpcDialogueId, sendNpcInteract, user]);
  const startFishing = useCallback(
    async (prop: InteractiveProp) => {
      try {
        const res = await fetch('/api/codex/fish/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spotId: prop.id }),
        });
        const data = (await res.json().catch(() => null)) as
          | (FishingAttemptInfo & { error?: string })
          | null;
        if (!res.ok || !data?.attemptId) {
          if (data?.error) showToast(data.error);
          return;
        }
        const bobber = getBobberPoint(prop);
        setActiveFishing({
          prop,
          bobberX: bobber.x,
          bobberY: bobber.y,
          attempt: {
            attemptId: data.attemptId,
            rodId: data.rodId,
            rodName: data.rodName,
            hasLuckBoost: data.hasLuckBoost,
            catcherWidth: data.catcherWidth,
            fishSpeed: data.fishSpeed,
            fishPauseMs: data.fishPauseMs,
            fillRate: data.fillRate,
            drainRate: data.drainRate,
          },
        });
        sendFishingState({
          spotId: prop.id,
          bobberX: bobber.x,
          bobberY: bobber.y,
          biting: false,
          rodId: data.rodId,
        });
      } catch {
        showToast('Action failed.');
      }
    },
    [sendFishingState, showToast]
  );

  const handleCompleteFishing = useCallback(
    async (attemptId: string, perfect: boolean): Promise<FishingCatchResult | null> => {
      sendFishingState(null);
      try {
        const res = await fetch('/api/codex/fish/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attemptId, perfect }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          species?: SpeciesDef;
          sizeCm?: number;
          sizeTier?: FishingCatchResult['sizeTier'];
          rodName?: string;
          isNewDiscovery?: boolean;
          isNewRecord?: boolean;
          granted?: number;
          economy?: PlayerEconomyState;
          codex?: CodexOverviewState;
          error?: string;
        } | null;
        if (!res.ok || !data?.species) {
          if (data?.error) showToast(data.error);
          return null;
        }
        if (data.economy) setEconomy(data.economy);
        if (data.codex) setCodex(data.codex);
        return {
          species: data.species,
          sizeCm: data.sizeCm ?? 0,
          sizeTier: data.sizeTier ?? 'normal',
          rodName: data.rodName ?? 'Bamboo Rod',
          isNewDiscovery: Boolean(data.isNewDiscovery),
          isNewRecord: Boolean(data.isNewRecord),
          granted: data.granted ?? 0,
        };
      } catch {
        showToast('Action failed.');
        return null;
      }
    },
    [sendFishingState, showToast]
  );

  const handleForage = useCallback(
    async (prop: InteractiveProp) => {
      try {
        const res = await fetch('/api/codex/forage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ propId: prop.id }),
        });
        const data = (await res.json().catch(() => null)) as {
          species?: SpeciesDef;
          isNewDiscovery?: boolean;
          granted?: number;
          economy?: PlayerEconomyState;
          codex?: CodexOverviewState;
          error?: string;
        } | null;
        if (!res.ok || !data?.species) {
          if (data?.error) showToast(data.error);
          return;
        }
        if (data.economy) setEconomy(data.economy);
        if (data.codex) setCodex(data.codex);
        soundEngine.playRewardChime();
        const badge = data.isNewDiscovery ? ' · NEW!' : '';
        showToast(`${data.species.emoji} ${data.species.name} (+${data.granted ?? 0} ☀)${badge}`);
      } catch {
        showToast('Action failed.');
      }
    },
    [showToast]
  );

  const handleDonateMuseum = useCallback(
    async (speciesId: SpeciesId) => {
      try {
        const res = await fetch('/api/codex/museum/donate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ speciesId }),
        });
        const data = (await res.json().catch(() => null)) as {
          granted?: number;
          unlockedCharm?: boolean;
          economy?: PlayerEconomyState;
          codex?: CodexOverviewState;
          error?: string;
        } | null;
        if (!res.ok) {
          if (data?.error) showToast(data.error);
          return;
        }
        if (data?.economy) setEconomy(data.economy);
        if (data?.codex) setCodex(data.codex);
        soundEngine.playCatchFanfare();
        const sp = getSpeciesDef(speciesId);
        const charmSuffix = data?.unlockedCharm ? ' · ☀️ Sunbeam Charm!' : '';
        showToast(`Donated ${sp.emoji} ${sp.name} (+${data?.granted ?? 0} ☀)${charmSuffix}`);
      } catch {
        showToast('Action failed.');
      }
    },
    [showToast]
  );

  const joinTabletop = socket.joinTabletop;
  const leaveTabletop = socket.leaveTabletop;
  const joinSketch = socket.joinSketch;
  const leaveSketch = socket.leaveSketch;
  const startTileFlip = socket.startTileFlip;
  const restAtDungeonCampfire = socket.restAtDungeonCampfire;
  const openDeepways = socket.openDeepways;

  const handlePropInteract = useCallback(
    (prop: InteractiveProp) => {
      if (prop.kind === 'brew_station') {
        setActiveJamProp(null);
        if (activeFishing) sendFishingState(null);
        setActiveFishing(null);
        if (activeTabletopProp) {
          leaveTabletop(activeTabletopProp.id);
          setActiveTabletopProp(null);
        }
        if (activeSketchProp) {
          leaveSketch(activeSketchProp.id);
          setActiveSketchProp(null);
        }
        setActiveBrewProp(prop);
        return;
      }
      if (prop.kind === 'jam_circle') {
        setActiveBrewProp(null);
        if (activeFishing) sendFishingState(null);
        setActiveFishing(null);
        if (activeTabletopProp) {
          leaveTabletop(activeTabletopProp.id);
          setActiveTabletopProp(null);
        }
        if (activeSketchProp) {
          leaveSketch(activeSketchProp.id);
          setActiveSketchProp(null);
        }
        setActiveJamProp(prop);
        return;
      }
      if (prop.kind === 'tabletop') {
        setActiveBrewProp(null);
        setActiveJamProp(null);
        if (activeFishing) sendFishingState(null);
        setActiveFishing(null);
        if (activeSketchProp) {
          leaveSketch(activeSketchProp.id);
          setActiveSketchProp(null);
        }
        if (activeTabletopProp && activeTabletopProp.id !== prop.id) {
          leaveTabletop(activeTabletopProp.id);
        }
        setActiveTabletopProp(prop);
        joinTabletop(prop.id);
        return;
      }
      if (prop.kind === 'sketch_easel') {
        setActiveBrewProp(null);
        setActiveJamProp(null);
        if (activeFishing) sendFishingState(null);
        setActiveFishing(null);
        if (activeTabletopProp) {
          leaveTabletop(activeTabletopProp.id);
          setActiveTabletopProp(null);
        }
        if (activeSketchProp && activeSketchProp.id !== prop.id) {
          leaveSketch(activeSketchProp.id);
        }
        setActiveSketchProp(prop);
        joinSketch(prop.id);
        return;
      }
      if (prop.kind === 'seat') {
        const coords = socket.liveCoordsRef.current;
        const self = socket.selfId ? coords.get(socket.selfId) : undefined;
        const others = [...coords].filter(([id]) => id !== socket.selfId).map(([, c]) => c);
        const seat = findFreeSeat(prop, self?.x ?? prop.x, self?.y ?? prop.y, others);
        if (seat) setSitRequest({ ...seat, facing: prop.seatFacing ?? 'down', nonce: Date.now() });
      } else if (prop.kind === 'jukebox') {
        handleCycleJukebox();
      } else if (prop.kind === 'arcade') {
        setActiveArcadeGame(prop.arcadeGameId ?? 'star-catch');
      } else if (prop.kind === 'tile_flip') {
        startTileFlip(prop.id);
      } else if (prop.kind === 'landmark' && prop.loreLine) {
        setLoreBanner(prop.loreLine);
      } else if (prop.kind === 'guestbook') {
        setGuestbookOpen(true);
      } else if (prop.kind === 'wish_fountain') {
        void postEconomyAction('/api/economy/wish');
      } else if (prop.kind === 'market_mat') {
        const occupied = socket.stalls.find((s) => s.matId === prop.id);
        setStallModal({ mode: occupied ? 'browse' : 'setup', matId: prop.id });
      } else if (prop.kind === 'fishing_spot') {
        setActiveBrewProp(null);
        setActiveJamProp(null);
        if (activeTabletopProp) {
          leaveTabletop(activeTabletopProp.id);
          setActiveTabletopProp(null);
        }
        if (activeSketchProp) {
          leaveSketch(activeSketchProp.id);
          setActiveSketchProp(null);
        }
        if (!activeFishing) void startFishing(prop);
      } else if (prop.kind === 'forage_spot' || prop.kind === 'planter_box') {
        void handleForage(prop);
      } else if (prop.kind === 'museum_case') {
        void refreshCodex();
        setMuseumModalMode('museum');
      } else if (prop.kind === 'dungeon_gate') {
        setDungeonGateOpen(true);
      } else if (prop.kind === 'deepway_gate') {
        openDeepways();
        setDeepwayGateOpen(true);
      } else if (prop.kind === 'armory') {
        setArmoryOpen(true);
      } else if (prop.kind === 'dungeon_merchant' || prop.kind === 'dungeon_shrine') {
        setMerchantOpen(true);
      } else if (prop.kind === 'dungeon_campfire') {
        if (!isCampfireLit(socket.roomId)) return;
        restAtDungeonCampfire();
        soundEngine.playCombatHeal();
        showToast('🔥 Rested at Campfire');
      } else if (prop.kind === 'club_hearth') {
        setLoreBanner(prop.loreLine ?? 'A warm club hearth.');
      }
    },
    [
      handleCycleJukebox,
      postEconomyAction,
      socket.stalls,
      socket.liveCoordsRef,
      socket.selfId,
      activeFishing,
      activeTabletopProp,
      activeSketchProp,
      sendFishingState,
      joinTabletop,
      leaveTabletop,
      joinSketch,
      leaveSketch,
      startTileFlip,
      restAtDungeonCampfire,
      openDeepways,
      socket.roomId,
      showToast,
      startFishing,
      handleForage,
      refreshCodex,
    ]
  );

  const sendMove = socket.sendMove;
  const handleCanvasMove = useCallback(
    (x: number, y: number, facing: Direction, seated?: boolean) => {
      sendMove(x, y, facing, seated);
      if (
        activeFishing &&
        Math.hypot(x - activeFishing.prop.x, y - activeFishing.prop.y) >
          activeFishing.prop.radius + 36
      ) {
        setActiveFishing(null);
        sendFishingState(null);
      }
      if (
        activeBrewProp &&
        Math.hypot(x - activeBrewProp.x, y - activeBrewProp.y) > activeBrewProp.radius + 48
      ) {
        setActiveBrewProp(null);
      }
      if (
        activeJamProp &&
        Math.hypot(x - activeJamProp.x, y - activeJamProp.y) > activeJamProp.radius + 48
      ) {
        setActiveJamProp(null);
      }
      if (
        activeTabletopProp &&
        Math.hypot(x - activeTabletopProp.x, y - activeTabletopProp.y) >
          activeTabletopProp.radius + 54
      ) {
        leaveTabletop(activeTabletopProp.id);
        setActiveTabletopProp(null);
      }
      if (
        activeSketchProp &&
        Math.hypot(x - activeSketchProp.x, y - activeSketchProp.y) >
          activeSketchProp.radius + 54
      ) {
        leaveSketch(activeSketchProp.id);
        setActiveSketchProp(null);
      }
    },
    [
      sendMove,
      activeFishing,
      sendFishingState,
      activeBrewProp,
      activeJamProp,
      activeTabletopProp,
      activeSketchProp,
      leaveTabletop,
      leaveSketch,
    ]
  );

  const handleSelectStall = useCallback((stall: MarketStallState) => {
    setStallModal({ mode: 'browse', matId: stall.matId });
  }, []);

  const handleNearbyPropChange = useCallback((prop: InteractiveProp | null) => {
    setNearbyProp(prop);
    if (!prop || (prop.kind !== 'landmark' && prop.kind !== 'club_hearth')) {
      setLoreBanner(null);
    }
  }, []);

  const handleResetModeration = useCallback(() => {
    mutedPlayers.clear();
  }, [mutedPlayers]);

  const handleSelectTarget = useCallback((player: PlayerState | null) => {
    setSelectedTargetId(player?.id ?? null);
    setCanvasContextMenu(null);
    if (!player) setActiveNpcDialogueId(null);
  }, []);

  const handleInteractNpc = useCallback((npc: PlayerState) => {
    setSelectedTargetId(npc.id);
    setActiveNpcDialogueId(npc.id);
    setCanvasContextMenu(null);
  }, []);

  const handleContextMenuPlayer = useCallback(
    (player: PlayerState, clientX: number, clientY: number) => {
      setSelectedTargetId(player.id);
      setCanvasContextMenu({ x: clientX, y: clientY });
    },
    []
  );

  const handlePartyMemberContextMenu = (member: PartyMemberState, x: number, y: number) => {
    const inRoom = member.connectionId
      ? socket.players.find((p) => p.id === member.connectionId)
      : undefined;
    setPartyMemberMenu(inRoom ? null : { userId: member.userId, x, y });
    if (inRoom) handleContextMenuPlayer(inRoom, x, y);
    else setCanvasContextMenu(null);
  };

  const handleSendChat = useCallback(
    (text: string) => {
      const cmd = parseSlashCommand(text);
      if (!cmd) {
        socket.sendChat(text, chatScope);
        return;
      }
      if (cmd.kind === 'invite') {
        socket.inviteToParty({ targetName: cmd.targetName });
        return;
      }
      if (cmd.kind === 'leave') {
        if (!socket.party) {
          socket.showToast('Not in a party');
        } else {
          socket.leaveParty();
        }
        return;
      }
      if (cmd.kind === 'admin') {
        socket.adminCommand(cmd.cmd, cmd.arg);
        return;
      }
      if (cmd.kind === 'whisper') {
        socket.sendWhisper(cmd.targetName, cmd.text);
        return;
      }
      if (cmd.kind === 'reply') {
        const from = socket.lastWhisper;
        if (!from || mutedPlayers.ids.has(from.playerId)) {
          socket.showToast('No one to reply to');
        } else {
          socket.sendWhisper(from.username, cmd.text);
        }
        return;
      }
      socket.showToast(cmd.message);
    },
    [socket, chatScope, mutedPlayers.ids]
  );

  // One grid editor for Personal Lofts and Club Lounges (#191)
  const { setLoftLayout, setClubLayout } = socket;
  const gridEdit = useMemo((): GridEditTarget | null => {
    if (socket.loft?.canEdit) {
      return { layout: socket.loft.layout, grid: LOFT_GRID, setLayout: setLoftLayout };
    }
    if (socket.clubLounge?.canDecorate) {
      return {
        layout: socket.clubLounge.layout,
        grid: getClubGrid(),
        setLayout: setClubLayout,
      };
    }
    return null;
  }, [socket.loft, socket.clubLounge, setLoftLayout, setClubLayout]);
  const canEditLoft = Boolean(gridEdit);
  const loftEditActive = loftEditing && canEditLoft;
  const handleLoftClick = useCallback(
    (x: number, y: number): boolean => {
      if (!gridEdit) return false;
      const { layout, grid } = gridEdit;
      if (loftPlacing) {
        const { gx, gy } = snapLoftCell(x, y, loftPlacing.itemId, loftPlacing.rot, grid);
        const next = buildLoftCandidate(layout, loftPlacing, gx, gy);
        const check = validateGridLayout(next, grid, layout);
        if (!check.ok) {
          showToast(check.error);
          return true;
        }
        gridEdit.setLayout(next);
        setLoftPlacing(null);
        return true;
      }
      const index = findLoftItemAt(layout, Math.floor(x / LOFT_TILE), Math.floor(y / LOFT_TILE), grid);
      const item = layout[index];
      if (!item) return false;
      setLoftPlacing({ itemId: item.itemId, rot: item.rot, fromIndex: index });
      return true;
    },
    [gridEdit, loftPlacing, showToast]
  );

  useEffect(() => {
    if (!canEditLoft) {
      setLoftEditing(false);
      setLoftPlacing(null);
    }
  }, [canEditLoft]);

  const enterLoft = socket.enterLoft;
  const selfId = socket.selfId;
  const handleOpenMyLoft = useCallback(() => {
    // Lofts are addressed by public id (#103); the connection id's base is ours
    if (selfId) enterLoft(selfId.split('#')[0] ?? selfId);
  }, [selfId, enterLoft]);

  const handleWalkAndTalkNpc = useCallback((npcId: string) => {
    setWalkToNpcRequest({ npcId, nonce: Date.now() });
  }, []);

  const handleLogout = useCallback(async () => {
    if (activeTabletopProp) leaveTabletop(activeTabletopProp.id);
    if (activeSketchProp) leaveSketch(activeSketchProp.id);
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, [activeTabletopProp, activeSketchProp, leaveTabletop, leaveSketch]);

  const unmutedChatMessages = socket.chatMessages.filter((m) => !mutedPlayers.ids.has(m.playerId));
  const visibleChatMessages = languageFilter
    ? unmutedChatMessages.map((m) => ({ ...m, text: maskProfanity(m.text) }))
    : unmutedChatMessages;
  const selectedTarget = selectedTargetId
    ? (socket.players.find((p) => p.id === selectedTargetId) ?? null)
    : null;
  const activeNpcDialogue = activeNpcDialogueId
    ? (socket.players.find((p) => p.id === activeNpcDialogueId && p.provider === 'npc') ?? null)
    : null;
  const selectedTargetBaseId = selectedTarget
    ? (selectedTarget.id.split('#')[0] ?? selectedTarget.id)
    : null;
  const selectedTargetPartyMember =
    selectedTarget && selectedTarget.provider !== 'npc' && socket.party
      ? (socket.party.members.find(
          (m) => m.connectionId === selectedTarget.id || m.userId === selectedTargetBaseId
        ) ?? null)
      : null;
  const selfPublicId = selfId?.split('#')[0] ?? user?.id ?? null;
  const isSelfPartyLeader = Boolean(
    socket.party && selfPublicId && socket.party.leaderId === selfPublicId
  );
  // Self is excluded at the row; a member who left the party closes the menu
  const partyMenuMember = partyMemberMenu
    ? (socket.party?.members.find((m) => m.userId === partyMemberMenu.userId) ?? null)
    : null;
  const partyMenuConnectionId = partyMenuMember?.connectionId ?? null;
  const maxPartySize = Math.max(2, Math.floor(COMBAT_TUNING.party.maxSize));
  const canInviteSelectedTarget = Boolean(
    selectedTarget &&
      selectedTarget.provider !== 'npc' &&
      !selectedTargetPartyMember &&
      (!socket.party ||
        (isSelfPartyLeader &&
          socket.party.members.length + socket.party.pendingInvites.length < maxPartySize))
  );
  const canManageSelectedMember = Boolean(
    selectedTargetPartyMember &&
      isSelfPartyLeader &&
      selfPublicId &&
      selectedTargetPartyMember.userId !== selfPublicId
  );
  const followingName = followTargetId
    ? (socket.players.find((p) => p.id === followTargetId)?.username ?? null)
    : null;
  const moderatedCount = mutedPlayers.ids.size;

  const activeErrandNpcId = useMemo(() => {
    const id = economy?.activeErrand?.errandId;
    return id ? (getErrandDef(id)?.npcId ?? null) : null;
  }, [economy?.activeErrand?.errandId]);

  const availableErrandNpcIds = useMemo(() => {
    const ids = new Set<string>();
    if (!economy) return ids;
    const completed = new Set(economy.completedErrandIds);
    const activeId = economy.activeErrand?.errandId ?? null;
    // shortcut: memo on economy only; a live map publish shows new errand markers on the next economy update
    for (const errand of listErrands()) {
      if (!completed.has(errand.id) && errand.id !== activeId) {
        ids.add(errand.npcId);
      }
    }
    return ids;
  }, [economy]);

  const activeNpcErrand = activeNpcDialogue ? getErrandForNpc(activeNpcDialogue.id) : null;
  const activeModalStall = stallModal
    ? (socket.stalls.find((s) => s.matId === stallModal.matId) ?? null)
    : null;
  const myClubBadge = useMemo<ClubBadge | null>(
    () =>
      myClub
        ? { clubId: myClub.id, tag: myClub.tag, emblemId: myClub.emblemId }
        : null,
    [myClub]
  );

  const selfCombatPlayer = useMemo(
    () =>
      isCombatRoom && socket.combatState && socket.selfId
        ? (socket.combatState.players.find((p) => p.connectionId === socket.selfId) ?? null)
        : null,
    [isCombatRoom, socket.combatState, socket.selfId]
  );
  const runRoomIndex = socket.dungeon?.roomIndex;
  useEffect(() => setMerchantOpen(false), [runRoomIndex]);

  const nearbyFaintedAlly = useMemo(() => {
    if (!isCombatRoom || !socket.combatState || !socket.selfId || selfCombatPlayer?.fainted) {
      return null;
    }
    const liveCoords = socket.liveCoordsRef.current;
    const selfPlayer = socket.players.find((p) => p.id === socket.selfId);
    const selfCoord = liveCoords.get(socket.selfId) ?? selfPlayer;
    if (!selfCoord) return null;

    let closest: { connectionId: string; username: string } | null = null;
    // Runs revive by channel within reviveRadiusPx and only while the lives pool has a life (#129)
    if (socket.dungeon && socket.dungeon.livesRemaining <= 0) return null;
    const range = COMBAT_TUNING.dungeonRun.reviveRadiusPx;
    let bestDistSq = range * range;
    for (const cp of socket.combatState.players) {
      if (!cp.fainted || cp.connectionId === socket.selfId) continue;
      const otherPlayer = socket.players.find((p) => p.id === cp.connectionId);
      const otherCoord = liveCoords.get(cp.connectionId) ?? otherPlayer;
      if (!otherCoord) continue;
      const dx = otherCoord.x - selfCoord.x;
      const dy = otherCoord.y - selfCoord.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        closest = {
          connectionId: cp.connectionId,
          username: otherPlayer?.username ?? 'Ally',
        };
      }
    }
    return closest;
  }, [
    isCombatRoom,
    selfCombatPlayer?.fainted,
    socket.combatState,
    socket.dungeon,
    socket.liveCoordsRef,
    socket.players,
    socket.selfId,
  ]);

  const activeBombCount = useMemo(() => {
    if (!isCombatRoom || !socket.combatState || !socket.selfId) return 0;
    let count = 0;
    for (const bomb of socket.combatState.bombs) {
      if (bomb.ownerId === socket.selfId) count += 1;
    }
    return count;
  }, [isCombatRoom, socket.combatState, socket.selfId]);

  const setCombatShield = socket.setShield;
  const dodgeRoll = socket.dodgeRoll;

  const handleCombatBarShield = useCallback(
    (active: boolean) => {
      setCombatShield(active, aimWorldRef.current.x, aimWorldRef.current.y);
    },
    [setCombatShield]
  );

  const handleCombatBarDodge = useCallback(() => {
    const liveCoords = socket.liveCoordsRef.current;
    const selfPlayer = socket.selfId
      ? socket.players.find((p) => p.id === socket.selfId)
      : undefined;
    const facing =
      (socket.selfId ? liveCoords.get(socket.selfId)?.facing : undefined) ??
      selfPlayer?.facing ??
      'down';
    if (facing === 'up') dodgeRoll(0, -1);
    else if (facing === 'left') dodgeRoll(-1, 0);
    else if (facing === 'right') dodgeRoll(1, 0);
    else dodgeRoll(0, 1);
  }, [dodgeRoll, socket.liveCoordsRef, socket.players, socket.selfId]);

  useEffect(() => {
    if (stallModal?.mode === 'browse' && !activeModalStall) {
      setStallModal(null);
    }
  }, [stallModal, activeModalStall]);

  useEffect(() => {
    setStallModal(null);
    setActiveFishing(null);
    setActiveBrewProp(null);
    setActiveJamProp(null);
    setActiveArcadeGame(null);
    setActiveTabletopProp(null);
    setActiveSketchProp(null);
    setDungeonGateOpen(false);
    setLocalCombatHud(null);
    setLoftEditing(false);
    setLoftPlacing(null);
    setCanvasContextMenu(null);
  }, [socket.roomId]);


  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950 font-sans">
      <PlazaCanvas
        roomId={socket.roomId}
        deepways={socket.deepways}
        chatScope={chatScope}
        players={socket.players}
        liveCoordsRef={socket.liveCoordsRef}
        selfId={socket.selfId}
        mutedPlayerIds={mutedPlayers.ids}
        languageFilter={languageFilter}
        followTargetId={followTargetId}
        selectedTargetId={selectedTargetId}
        activeNpcDialogueId={activeNpcDialogueId}
        walkToNpcRequest={walkToNpcRequest}
        celebrationEndsAt={socket.celebration?.endsAt ?? null}
        treatEvents={socket.treatEvents}
        availableErrandNpcIds={availableErrandNpcIds}
        activeErrandNpcId={activeErrandNpcId}
        stalls={socket.stalls}
        brews={socket.brews}
        brewEvents={socket.brewEvents}
        jamNotes={socket.jamNotes}
        tabletops={socket.tabletops}
        sketch={socket.sketch}
        tileFlip={socket.tileFlip}
        combatState={isCombatRoom ? socket.combatState : null}
        combatStateRef={isCombatRoom ? socket.combatStateRef : undefined}
        combatVfx={isCombatRoom ? socket.combatVfx : EMPTY_COMBAT_VFX}
        combatVfxRef={isCombatRoom ? socket.combatVfxRef : undefined}
        clubLounge={socket.clubLounge}
        loft={socket.loft}
        loftEditing={loftEditActive}
        loftPlacing={loftEditActive ? loftPlacing : null}
        onLoftClick={handleLoftClick}
        aimRef={aimWorldRef}
        jamMode={Boolean(activeJamProp || activeArcadeGame)}
        previewMode={!user}
        sitRequest={sitRequest}
        onMove={handleCanvasMove}
        onSwitchRoom={handleSwitchRoom}
        onSelectPlayer={handleSelectTarget}
        onInteractNpc={handleInteractNpc}
        onCloseNpcDialogue={() => setActiveNpcDialogueId(null)}
        onContextMenuPlayer={handleContextMenuPlayer}
        onSelectStall={handleSelectStall}
        onStopFollow={() => setFollowTargetId(null)}
        onNearbyPropChange={handleNearbyPropChange}
        onNearbyNpcChange={setNearbyNpc}
        onPropInteract={handlePropInteract}
        onCombatAttack={socket.attackPrimary}
        onCombatChargeStart={socket.startCharge}
        onCombatChargeRelease={socket.releaseCharge}
        onCombatChargeCancel={socket.cancelCharge}
        onCombatShield={socket.setShield}
        onCombatSwitchStance={socket.switchStance}
        combatBuild={socket.combatProgress?.loadout.build ?? null}
        onCombatCastAbility={socket.castWeaponAbility}
        onCombatDodge={socket.dodgeRoll}
        onReviveChannel={socket.reviveChannel}
        onLocalCombatHudUpdate={setLocalCombatHud}
        pingsRef={socket.pingsRef}
        onPing={socket.sendPing}
      />

      <div
        className={`pointer-events-none fixed inset-0 z-30 bg-slate-950 transition-opacity duration-200 ${
          roomFading ? 'opacity-90' : 'opacity-0'
        }`}
      />

      {!loadingAuth && !user && (
        <LandingOverlay
          discordConfigured={discordConfigured}
          authNotice={authNotice}
          onGuestLogin={handleGuestLogin}
        />
      )}

      {user && (
        <ChatHud
          user={user}
          roomId={overworldRoomId}
          roomName={socket.roomName}
          rooms={socket.rooms}
          isCombatRoom={isCombatRoom}
          dungeon={socket.dungeon}
          onLeaveDungeon={socket.leaveDungeon}
          myClubBadge={myClubBadge}
          clubLounge={socket.clubLounge}
          onOpenClubModal={() => setClubModalOpen((prev) => !prev)}
          onLeaveClubLounge={socket.leaveClubLounge}
          loungeEditing={loftEditActive}
          onToggleLoungeEdit={() => {
            setLoftEditing(!loftEditActive);
            setLoftPlacing(null);
          }}
          roomPlayers={socket.players}
          party={socket.party}
          pendingPartyInvite={socket.pendingPartyInvite}
          pendingDungeonPrompt={socket.pendingDungeonPrompt}
          dungeonPromptDismissed={socket.dungeonPromptDismissed}
          combatState={socket.combatState}
          combatProgress={socket.combatProgress}
          onInviteToParty={socket.inviteToParty}
          onRespondPartyInvite={socket.respondPartyInvite}
          onJoinPartyDungeon={socket.joinPartyDungeon}
          onDismissDungeonPrompt={socket.dismissDungeonPrompt}
          onLeaveParty={socket.leaveParty}
          onKickFromParty={socket.kickFromParty}
          onPromotePartyLeader={socket.promotePartyLeader}
          onPartyMemberContextMenu={handlePartyMemberContextMenu}
          friends={friends}
          followingName={followingName}
          onlineCount={socket.players.filter((p) => p.provider !== 'npc').length}
          status={socket.status}
          chatMessages={visibleChatMessages}
          chatScope={chatScope}
          muted={muted}
          jukeboxTrack={socket.jukeboxTrack}
          economy={economy}
          celebration={socket.celebration}
          stalls={socket.stalls}
          brews={socket.brews}
          tileFlip={socket.tileFlip}
          selfId={socket.selfId}
          pendingTradeInvite={socket.pendingTradeInvite}
          pendingClubInvite={socket.pendingClubInvite}
          onRespondClubInvite={handleRespondClubInvite}
          nearbyProp={
            activeFishing ||
            activeBrewProp ||
            activeJamProp ||
            activeTabletopProp ||
            activeSketchProp ||
            activeArcadeGame ||
            loftEditActive ||
            (nearbyProp?.kind === 'dungeon_campfire' && !isCampfireLit(socket.roomId))
              ? null
              : nearbyProp
          }
          nearbyNpc={
            activeFishing ||
            activeBrewProp ||
            activeJamProp ||
            activeTabletopProp ||
            activeSketchProp ||
            activeArcadeGame
              ? null
              : nearbyNpc
          }
          loreBanner={loreBanner}
          moderatedCount={moderatedCount}
          toast={socket.toast}
          onSendChat={handleSendChat}
          chatPrefill={chatPrefill}
          onToggleChatScope={() => setChatScope((p) => (p === 'room' ? 'nearby' : 'room'))}
          onToggleMute={handleToggleMute}
          onPropInteract={handlePropInteract}
          onInteractNpc={handleInteractNpc}
          onCycleJukebox={handleCycleJukebox}
          onOpenAtlas={() => setAtlasOpen((prev) => !prev)}
          onOpenQuestJournal={() => setQuestJournalOpen((prev) => !prev)}
          onOpenFeedback={() => setFeedbackOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onJoinFriend={handleJoinFriend}
          onAnswerFriend={handleAnswerFriend}
          onRefreshFriends={refreshFriends}
          onStopFollow={() => setFollowTargetId(null)}
          onResetModeration={handleResetModeration}
          onUsePocketItem={handleUsePocketItem}
          onBuyShopItem={handleBuyShopItem}
          onAbandonErrand={handleAbandonErrand}
          onOpenCodex={() => {
            void refreshCodex();
            setMuseumModalMode('codex');
          }}
          onRespondTradeInvite={socket.respondTrade}
          onManageOwnStall={handleSelectStall}
          onCloseOwnStall={socket.closeStall}
          onSendEmote={socket.sendEmote}
          onSelectAvatar={handleSelectAvatar}
          onUpdateProfile={handleUpdateProfile}
          onRename={handleRename}
          onSwitchRoom={handleSwitchRoom}
          onLogout={handleLogout}
          onOpenMyLoft={handleOpenMyLoft}
        />
      )}

      {user && gridEdit && (socket.loft || loftEditActive) && (
        <LoftHud
          loft={socket.loft ?? undefined}
          layout={gridEdit.layout}
          grid={gridEdit.grid}
          editing={loftEditActive}
          placing={loftEditActive ? loftPlacing : null}
          onSetEditing={(next) => {
            setLoftEditing(next);
            if (!next) setLoftPlacing(null);
          }}
          onSetPlacing={setLoftPlacing}
          onSetLayout={gridEdit.setLayout}
          onSetDoor={socket.setLoftDoor}
          showToast={socket.showToast}
        />
      )}

      {user && isCombatRoom && (
        <CombatBar
          combatPlayer={selfCombatPlayer}
          combatProgress={socket.combatProgress}
          localHud={localCombatHud}
          activeBombCount={activeBombCount}
          nearbyFaintedAlly={nearbyFaintedAlly}
          onShieldChange={handleCombatBarShield}
          onDodge={handleCombatBarDodge}
          onSwitchStance={socket.switchStance}
          onCastAbility={(slot) =>
            socket.castWeaponAbility(slot, aimWorldRef.current.x, aimWorldRef.current.y)
          }
          onCheerRevive={socket.reviveChannel}
          reviveLabel={socket.dungeon ? 'Revive' : 'Cheer'}
        />
      )}

      {user && selectedTarget && (
        <TargetFrame
          target={selectedTarget}
          sunbeams={economy?.sunbeams}
          canAddFriend={
            isPersistentProvider(user.provider) && isPersistentProvider(selectedTarget.provider)
          }
          isFriend={friends.some(
            (f) => f.status !== 'incoming' && f.friendId === selectedTargetBaseId
          )}
          isFollowing={followTargetId === selectedTarget.id}
          isMuted={mutedPlayers.ids.has(selectedTarget.id)}
          contextMenuPos={canvasContextMenu}
          onCloseContextMenu={() => setCanvasContextMenu(null)}
          onTalkNpc={
            selectedTarget.provider === 'npc'
              ? () => handleWalkAndTalkNpc(selectedTarget.id)
              : undefined
          }
          onWave={() => socket.sendEmote('wave')}
          onWhisper={
            selectedTarget.provider !== 'npc'
              ? () => setChatPrefill({ text: `/w ${selectedTarget.username} `, nonce: Date.now() })
              : undefined
          }
          onInviteParty={
            canInviteSelectedTarget
              ? () => socket.inviteToParty({ targetId: selectedTarget.id })
              : undefined
          }
          onPromoteParty={
            canManageSelectedMember && selectedTargetPartyMember?.online
              ? () => socket.promotePartyLeader(selectedTargetPartyMember.userId)
              : undefined
          }
          onKickParty={
            canManageSelectedMember && selectedTargetPartyMember
              ? () => socket.kickFromParty(selectedTargetPartyMember.userId)
              : undefined
          }
          onGiftTreat={(treat) => handleGiftTreat(selectedTarget, treat)}
          onTrade={
            selectedTarget.provider !== 'npc'
              ? () => {
                  socket.requestTrade(selectedTarget.id);
                  socket.showToast(`Trade sent to ${selectedTarget.username}`);
                }
              : undefined
          }
          onVisitLoft={
            selectedTarget.provider !== 'npc' && selectedTargetBaseId
              ? () => enterLoft(selectedTargetBaseId)
              : undefined
          }
          onClubInvite={
            myClub?.hostUserId === selfId?.split('#')[0] && selectedTarget.provider !== 'npc' && !selectedTarget.clubBadge
              ? () => void handleClubInvite(selectedTarget)
              : undefined
          }
          onToggleFriend={() => handleToggleFriend(selectedTarget)}
          onToggleFollow={() =>
            setFollowTargetId((prev) => (prev === selectedTarget.id ? null : selectedTarget.id))
          }
          onToggleMute={() => mutedPlayers.toggle(selectedTarget.id)}
          onClose={() => {
            setSelectedTargetId(null);
            setActiveNpcDialogueId(null);
            setCanvasContextMenu(null);
          }}
        />
      )}

      {user && partyMenuMember && partyMemberMenu && (
        <TargetContextMenu
          target={{
            username: partyMenuMember.username,
            provider: partyMenuMember.persistent ? 'discord' : 'guest',
          }}
          x={partyMemberMenu.x}
          y={partyMemberMenu.y}
          disabledActions={remoteMemberDisabledActions(partyMenuMember.online)}
          sunbeams={economy?.sunbeams}
          canAddFriend={isPersistentProvider(user.provider) && partyMenuMember.persistent}
          isFriend={friends.some(
            (f) => f.status !== 'incoming' && f.friendId === partyMenuMember.userId
          )}
          isFollowing={false}
          isMuted={Boolean(partyMenuConnectionId && mutedPlayers.ids.has(partyMenuConnectionId))}
          onWave={() => {}}
          onWhisper={() =>
            setChatPrefill({ text: `/w ${partyMenuMember.username} `, nonce: Date.now() })
          }
          onPromoteParty={
            isSelfPartyLeader && partyMenuMember.online
              ? () => socket.promotePartyLeader(partyMenuMember.userId)
              : undefined
          }
          onKickParty={
            isSelfPartyLeader ? () => socket.kickFromParty(partyMenuMember.userId) : undefined
          }
          onGiftTreat={() => {}}
          onTrade={() => {}}
          onVisitLoft={() => enterLoft(partyMenuMember.userId)}
          onClubInvite={
            myClub?.hostUserId === selfPublicId
              ? () =>
                  void handleClubInvite({
                    id: partyMenuMember.userId,
                    username: partyMenuMember.username,
                  })
              : undefined
          }
          onToggleFriend={() =>
            handleToggleFriend({
              id: partyMenuMember.userId,
              username: partyMenuMember.username,
              avatarId: partyMenuMember.avatarId,
              provider: partyMenuMember.persistent ? 'discord' : 'guest',
            })
          }
          onToggleFollow={() => {}}
          onToggleMute={() => partyMenuConnectionId && mutedPlayers.toggle(partyMenuConnectionId)}
          onClose={() => setPartyMemberMenu(null)}
        />
      )}

      {user && activeNpcDialogue && (
        <NpcDialogueModal
          npc={activeNpcDialogue}
          errand={activeNpcErrand}
          isErrandActive={Boolean(
            activeNpcErrand && economy?.activeErrand?.errandId === activeNpcErrand.id
          )}
          isErrandCompleted={Boolean(
            activeNpcErrand && economy?.completedErrandIds.includes(activeNpcErrand.id)
          )}
          errandProgress={economy?.activeErrand?.progress ?? 0}
          sunbeams={economy?.sunbeams}
          onAcceptErrand={handleAcceptErrand}
          onOpenQuestJournal={() => setQuestJournalOpen(true)}
          onGiftTreat={(treat) => handleGiftTreat(activeNpcDialogue, treat)}
          onClose={() => setActiveNpcDialogueId(null)}
        />
      )}

      {user && activeArcadeGame && (
        <ArcadeModal
          initialGameId={activeArcadeGame}
          highScores={socket.arcadeHighScores}
          scoresByGame={socket.arcadeScoresByGame}
          jukeboxTrack={socket.jukeboxTrack}
          onStartRound={socket.sendArcadeStart}
          onSubmitScore={socket.sendArcadeScore}
          onClose={() => setActiveArcadeGame(null)}
        />
      )}

      {user && activeTabletopProp && (
        <TabletopModal
          prop={activeTabletopProp}
          session={socket.tabletops.find((t) => t.propId === activeTabletopProp.id) ?? null}
          selfConnectionId={socket.selfId}
          onAddBot={socket.addTabletopBot}
          onMove={socket.sendTabletopMove}
          onRematch={socket.joinTabletop}
          onClose={() => {
            socket.leaveTabletop(activeTabletopProp.id);
            setActiveTabletopProp(null);
          }}
        />
      )}

      {user && activeSketchProp && (
        <SketchModal
          prop={activeSketchProp}
          session={
            socket.sketch && socket.sketch.propId === activeSketchProp.id ? socket.sketch : null
          }
          secretWord={socket.sketchSecret}
          selfConnectionId={socket.selfId}
          onStartRound={socket.startSketchRound}
          onStroke={socket.sendSketchStroke}
          onClear={socket.clearSketch}
          guesses={socket.sketchGuesses.filter((g) => !mutedPlayers.ids.has(g.playerId))}
          onGuess={socket.sendSketchGuess}
          onClose={() => {
            socket.leaveSketch(activeSketchProp.id);
            setActiveSketchProp(null);
          }}
        />
      )}

      {user && atlasOpen && (
        <DistrictAtlasModal
          currentRoomId={overworldRoomId}
          rooms={socket.rooms}
          openLofts={socket.openLofts}
          onSelectRoom={(id) => handleSwitchRoom(id)}
          onSelectLoft={enterLoft}
          onClose={() => setAtlasOpen(false)}
        />
      )}

      {user && socket.dungeon?.lifecycle === 'INTRO' && (
        <DungeonIntroBanner
          dungeon={socket.dungeon}
          players={socket.players}
          combat={socket.combatState}
          onSkip={socket.skipIntro}
        />
      )}

      {user && merchantOpen && socket.dungeon?.lifecycle === 'ACTIVE' && (isMerchantKind(socket.dungeon.roomKind) || socket.dungeon.roomKind === 'event') && (
        <DungeonMerchantModal
          shards={socket.dungeon.emberShards}
          offers={socket.dungeon.merchantOffers}
          stacks={selfCombatPlayer?.runBuffs}
          onBuy={socket.dungeon.roomKind === 'event' ? socket.takeShrineBuff : socket.buyRunBuff}
          onClose={() => setMerchantOpen(false)}
          shrine={
            socket.dungeon.roomKind === 'event'
              ? { costPct: COMBAT_TUNING.dungeonRun.map.shrineHpCostPct, taken: socket.dungeon.shrineTakenIds.includes(selfPublicId ?? '') }
              : undefined
          }
        />
      )}

      {user && socket.dungeon?.lifecycle === 'SUMMARY' && (
        <DungeonSummaryModal
          dungeon={socket.dungeon}
          onReturn={socket.leaveDungeon}
          onPostAction={socket.dungeonPostAction}
        />
      )}

      {user && dungeonGateOpen && (
        <DungeonGateModal
          combatProgress={socket.combatProgress}
          pendingDungeonPrompt={socket.pendingDungeonPrompt}
          onEnterDungeon={(dungeonId, difficulty) => {
            socket.enterDungeon(dungeonId, difficulty);
            setDungeonGateOpen(false);
          }}
          onJoinPartyDungeon={(instanceId) => {
            socket.joinPartyDungeon(instanceId);
            setDungeonGateOpen(false);
          }}
          onClose={() => setDungeonGateOpen(false)}
        />
      )}

      {user && deepwayGateOpen && socket.deepways && (
        <KeywordPickerModal
          keywords={socket.combatProgress?.keywords ?? EMPTY_KEYWORDS}
          onEnter={(keywords) => {
            socket.enterDeepway(keywords);
            setDeepwayGateOpen(false);
          }}
          onClose={() => setDeepwayGateOpen(false)}
        />
      )}

      {user && armoryOpen && (
        <ArmoryModal
          combatProgress={socket.combatProgress}
          onSave={socket.setCombatBuild}
          onClose={() => setArmoryOpen(false)}
        />
      )}

      {user && questJournalOpen && economy && (
        <QuestJournalModal
          economy={economy}
          currentRoomId={overworldRoomId}
          onAbandonErrand={handleAbandonErrand}
          onTravelToRoom={(id) => handleSwitchRoom(id)}
          onClose={() => setQuestJournalOpen(false)}
        />
      )}

      {user && stallModal && economy && (
        <StallModal
          mode={stallModal.mode}
          matId={stallModal.matId}
          stall={activeModalStall}
          selfConnectionId={socket.selfId}
          selfUsername={user.username}
          economy={economy}
          onOpenStall={(matId, title, listings) => {
            socket.openStall(matId, title, listings);
            setStallModal(null);
          }}
          onBuyListing={socket.buyStallListing}
          onCloseStall={socket.closeStall}
          onClose={() => setStallModal(null)}
        />
      )}

      {user && socket.activeTrade && socket.selfId && economy && (
        <TradeModal
          key={socket.activeTrade.id}
          trade={socket.activeTrade}
          selfConnectionId={socket.selfId}
          economy={economy}
          onUpdateOffer={socket.updateTradeOffer}
          onLock={socket.lockTrade}
          onConfirm={socket.confirmTrade}
          onCancel={socket.cancelTrade}
        />
      )}

      {user && activeFishing && (
        <FishingOverlay
          key={activeFishing.attempt.attemptId}
          spotLabel={activeFishing.prop.label}
          attempt={activeFishing.attempt}
          onBiteStateChange={(biting) =>
            sendFishingState({
              spotId: activeFishing.prop.id,
              bobberX: activeFishing.bobberX,
              bobberY: activeFishing.bobberY,
              biting,
              rodId: activeFishing.attempt.rodId,
            })
          }
          onComplete={handleCompleteFishing}
          onFishAgain={() => void startFishing(activeFishing.prop)}
          onClose={() => {
            setActiveFishing(null);
            sendFishingState(null);
          }}
        />
      )}

      {user && activeBrewProp && (
        <BrewOverlay
          prop={activeBrewProp}
          activeBrew={socket.brews.find((b) => b.propId === activeBrewProp.id) ?? null}
          selfConnectionId={socket.selfId}
          onStartBrew={socket.startBrew}
          onStir={socket.stirBrew}
          onClose={() => setActiveBrewProp(null)}
        />
      )}

      {user && activeJamProp && (
        <JamOverlay
          prop={activeJamProp}
          recentNotes={socket.jamNotes.filter((n) => n.propId === activeJamProp.id)}
          onPlayNote={socket.sendJamNote}
          onClose={() => setActiveJamProp(null)}
        />
      )}

      {user && museumModalMode && economy && (
        <MuseumModal
          mode={museumModalMode}
          codex={codex}
          economy={economy}
          keywords={socket.combatProgress?.keywords ?? []}
          onDonate={handleDonateMuseum}
          onClose={() => setMuseumModalMode(null)}
        />
      )}

      {user && guestbookOpen && (
        <GuestbookModal
          roomId={overworldRoomId}
          roomName={socket.roomName}
          onClose={() => setGuestbookOpen(false)}
        />
      )}

      {user && settingsOpen && (
        <SettingsModal
          muted={muted}
          languageFilter={languageFilter}
          onToggleMute={handleToggleMute}
          onToggleLanguageFilter={() =>
            setLanguageFilter((prev) => {
              writeLanguageFilter(!prev);
              return !prev;
            })
          }
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {user && feedbackOpen && (
        <FeedbackModal
          roomId={overworldRoomId}
          onSubmitted={() => socket.showToast('Thanks for the feedback!')}
          onClose={() => setFeedbackOpen(false)}
        />
      )}

      {user && clubModalOpen && (
        <ClubModal
          selfId={socket.selfId}
          myClub={myClub}
          publicClubs={publicClubs}
          activeLoungeClubId={socket.clubLounge?.clubId ?? null}
          onClubChanged={(next) => {
            setMyClub(next);
            void refreshClubs();
          }}
          onRefreshClubs={refreshClubs}
          onVisitLounge={(clubId) => {
            setClubModalOpen(false);
            socket.enterClubLounge(clubId);
          }}
          onClose={() => setClubModalOpen(false)}
        />
      )}


      {import.meta.env.DEV && user && (
        <CombatTuningPanel
          rev={socket.combatTuningRev}
          onChange={socket.sendCombatTuning}
          onSave={socket.saveCombatTuning}
        />
      )}
    </main>
  );
}
