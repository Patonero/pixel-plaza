import { useCallback, useEffect, useState } from 'react';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import {
  JUKEBOX_TRACKS,
  isPersistentProvider,
  type AuthUser,
  type ChatScope,
  type Direction,
  type FriendEntry,
  type PlayerState,
} from '@shared/protocol';
import { isValidRoomId, type InteractiveProp, type RoomId } from '@shared/world';
import { soundEngine } from './audio/chimes';
import { PlazaCanvas } from './world/PlazaCanvas';
import { usePlazaSocket } from './hooks/usePlazaSocket';
import { useStoredIdSet } from './hooks/useUiHelpers';
import { LandingOverlay } from './components/LandingOverlay';
import { ChatHud } from './components/ChatHud';
import { ArcadeModal } from './components/ArcadeModal';
import { DistrictAtlasModal } from './components/DistrictAtlasModal';
import { GuestbookModal } from './components/GuestbookModal';
import { PlayerCard } from './components/PlayerCard';

const AUTH_NOTICES: Record<string, string> = {
  discord_not_configured:
    'Discord OAuth is not configured in .env yet — you can jump in as a Guest right now!',
  discord_failed:
    'Discord sign-in was cancelled or failed. Try again or enter as Guest.',
};

function getInitialRoomFromUrl(): RoomId {
  const r = new URLSearchParams(window.location.search).get('room');
  return r && isValidRoomId(r) ? r : 'sunbeam-plaza';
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
  const [showControlsHint, setShowControlsHint] = useState(true);
  const [roomFading, setRoomFading] = useState(false);
  const [initialRoom] = useState<RoomId>(getInitialRoomFromUrl);
  const [chatScope, setChatScope] = useState<ChatScope>('room');
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [nearbyProp, setNearbyProp] = useState<InteractiveProp | null>(null);
  const [loreBanner, setLoreBanner] = useState<string | null>(null);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [arcadeOpen, setArcadeOpen] = useState(false);
  const [guestbookOpen, setGuestbookOpen] = useState(false);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [followTargetId, setFollowTargetId] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [sitRequest, setSitRequest] = useState<{
    x: number;
    y: number;
    facing: Direction;
    nonce: number;
  } | null>(null);

  const mutedPlayers = useStoredIdSet('pp_muted_players');
  const hiddenPlayers = useStoredIdSet('pp_hidden_players');
  const socket = usePlazaSocket(user, initialRoom);

  useEffect(() => {
    if (!user) return;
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
      .catch(() => setAuthNotice('Could not reach the PixelPlaza server yet.'))
      .finally(() => setLoadingAuth(false));
  }, []);

  const handleGuestLogin = useCallback(async (username: string, avatarId: AvatarId) => {
    const res = await fetch('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username || undefined, avatarId }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { user: AuthUser };
    setUser(data.user);
    setAuthNotice(null);
    setShowControlsHint(true);
  }, []);

  const handleSelectAvatar = useCallback(
    async (avatarId: AvatarId) => {
      setUser((prev) => (prev ? { ...prev, avatarId, avatarCustom: null } : prev));
      socket.sendAvatar(avatarId);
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
      socket.sendProfile(patch);
      await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => {});
    },
    [socket]
  );

  const handleSwitchRoom = useCallback(
    (targetRoomId: RoomId, spawn?: { x: number; y: number }) => {
      if (targetRoomId === socket.roomId) return;
      soundEngine.playPortalWhoosh();
      setRoomFading(true);
      window.setTimeout(() => {
        socket.switchRoom(targetRoomId, spawn);
        window.setTimeout(() => setRoomFading(false), 180);
      }, 150);
    },
    [socket]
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
  }, [user, refreshFriends]);

  const handleToggleFriend = useCallback(
    async (player: PlayerState) => {
      if (!user || !isPersistentProvider(user.provider) || !isPersistentProvider(player.provider)) {
        return;
      }
      const baseId = player.id.split('#')[0] ?? player.id;
      const exists = friends.some((f) => f.friendId === baseId);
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
      const spawn =
        friend.x !== undefined && friend.y !== undefined
          ? { x: friend.x + 36, y: friend.y }
          : undefined;
      handleSwitchRoom(friend.roomId, spawn);
    },
    [handleSwitchRoom]
  );

  const handlePropInteract = useCallback(
    (prop: InteractiveProp) => {
      if (prop.kind === 'seat' && prop.seatX !== undefined && prop.seatY !== undefined) {
        setSitRequest({
          x: prop.seatX,
          y: prop.seatY,
          facing: prop.seatFacing ?? 'down',
          nonce: Date.now(),
        });
      } else if (prop.kind === 'jukebox') {
        handleCycleJukebox();
      } else if (prop.kind === 'arcade') {
        setArcadeOpen(true);
      } else if (prop.kind === 'landmark' && prop.loreLine) {
        setLoreBanner(prop.loreLine);
      } else if (prop.kind === 'guestbook') {
        setGuestbookOpen(true);
      }
    },
    [handleCycleJukebox]
  );

  const handleNearbyPropChange = useCallback((prop: InteractiveProp | null) => {
    setNearbyProp(prop);
    if (!prop || prop.kind !== 'landmark') {
      setLoreBanner(null);
    }
  }, []);

  const handleResetModeration = useCallback(() => {
    mutedPlayers.clear();
    hiddenPlayers.clear();
  }, [mutedPlayers, hiddenPlayers]);

  const handleSelectPlayer = useCallback(
    (player: PlayerState | null) => setSelectedPlayerId(player?.id ?? null),
    []
  );

  const handleLogout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  const handleFirstMove = useCallback(
    () => window.setTimeout(() => setShowControlsHint(false), 1800),
    []
  );

  const visibleChatMessages = socket.chatMessages.filter(
    (m) => !mutedPlayers.ids.has(m.playerId) && !hiddenPlayers.ids.has(m.playerId)
  );
  const selectedPlayer = selectedPlayerId
    ? (socket.players.find((p) => p.id === selectedPlayerId) ?? null)
    : null;
  const followingName = followTargetId
    ? (socket.players.find((p) => p.id === followTargetId)?.username ?? null)
    : null;
  const moderatedCount = new Set([...mutedPlayers.ids, ...hiddenPlayers.ids]).size;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950 font-sans">
      <PlazaCanvas
        roomId={socket.roomId}
        chatScope={chatScope}
        players={socket.players}
        liveCoordsRef={socket.liveCoordsRef}
        selfId={socket.selfId}
        mutedPlayerIds={mutedPlayers.ids}
        hiddenPlayerIds={hiddenPlayers.ids}
        followTargetId={followTargetId}
        previewMode={!user}
        sitRequest={sitRequest}
        onMove={socket.sendMove}
        onSwitchRoom={handleSwitchRoom}
        onSelectPlayer={handleSelectPlayer}
        onStopFollow={() => setFollowTargetId(null)}
        onNearbyPropChange={handleNearbyPropChange}
        onPropInteract={handlePropInteract}
        onFirstMove={handleFirstMove}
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
          roomId={socket.roomId}
          roomName={socket.roomName}
          rooms={socket.rooms}
          friends={friends}
          followingName={followingName}
          onlineCount={socket.players.length}
          status={socket.status}
          chatMessages={visibleChatMessages}
          chatScope={chatScope}
          muted={muted}
          jukeboxTrack={socket.jukeboxTrack}
          nearbyProp={nearbyProp}
          loreBanner={loreBanner}
          moderatedCount={moderatedCount}
          showControlsHint={showControlsHint}
          toast={socket.toast}
          onSendChat={(text) => socket.sendChat(text, chatScope)}
          onToggleChatScope={() => setChatScope((p) => (p === 'room' ? 'nearby' : 'room'))}
          onToggleMute={handleToggleMute}
          onPropInteract={handlePropInteract}
          onCycleJukebox={handleCycleJukebox}
          onOpenAtlas={() => setAtlasOpen((prev) => !prev)}
          onJoinFriend={handleJoinFriend}
          onRefreshFriends={refreshFriends}
          onStopFollow={() => setFollowTargetId(null)}
          onResetModeration={handleResetModeration}
          onSendEmote={socket.sendEmote}
          onSelectAvatar={handleSelectAvatar}
          onUpdateProfile={handleUpdateProfile}
          onSwitchRoom={handleSwitchRoom}
          onLogout={handleLogout}
        />
      )}

      {user && selectedPlayer && (
        <PlayerCard
          player={selectedPlayer}
          canAddFriend={
            isPersistentProvider(user.provider) && isPersistentProvider(selectedPlayer.provider)
          }
          isFriend={friends.some(
            (f) => f.friendId === (selectedPlayer.id.split('#')[0] ?? selectedPlayer.id)
          )}
          isFollowing={followTargetId === selectedPlayer.id}
          isMuted={mutedPlayers.ids.has(selectedPlayer.id)}
          isHidden={hiddenPlayers.ids.has(selectedPlayer.id)}
          onWave={() => socket.sendEmote('wave')}
          onToggleFriend={() => handleToggleFriend(selectedPlayer)}
          onToggleFollow={() =>
            setFollowTargetId((prev) => (prev === selectedPlayer.id ? null : selectedPlayer.id))
          }
          onToggleMute={() => mutedPlayers.toggle(selectedPlayer.id)}
          onToggleHide={() => hiddenPlayers.toggle(selectedPlayer.id)}
          onClose={() => setSelectedPlayerId(null)}
        />
      )}

      {user && arcadeOpen && (
        <ArcadeModal
          highScores={socket.arcadeHighScores}
          onSubmitScore={socket.sendArcadeScore}
          onClose={() => setArcadeOpen(false)}
        />
      )}

      {user && atlasOpen && (
        <DistrictAtlasModal
          currentRoomId={socket.roomId}
          rooms={socket.rooms}
          onSelectRoom={(id) => handleSwitchRoom(id)}
          onClose={() => setAtlasOpen(false)}
        />
      )}

      {user && guestbookOpen && (
        <GuestbookModal
          roomId={socket.roomId}
          roomName={socket.roomName}
          onClose={() => setGuestbookOpen(false)}
        />
      )}
    </main>
  );
}
