import { useCallback, useEffect, useState } from 'react';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import { JUKEBOX_TRACKS, type AuthUser, type ChatScope, type Direction, type PlayerState } from '@shared/protocol';
import { isValidRoomId, type InteractiveProp, type RoomId } from '@shared/world';
import { soundEngine } from './audio/chimes';
import { PlazaCanvas } from './world/PlazaCanvas';
import { usePlazaSocket } from './hooks/usePlazaSocket';
import { LandingOverlay } from './components/LandingOverlay';
import { ChatHud } from './components/ChatHud';
import { ArcadeModal } from './components/ArcadeModal';
import { PlayerCard } from './components/PlayerCard';

function readStoredList(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getInitialRoomFromUrl(): RoomId {
  const params = new URLSearchParams(window.location.search);
  const r = params.get('room');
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
  const [initialRoom] = useState<RoomId>(() => getInitialRoomFromUrl());
  const [chatScope, setChatScope] = useState<ChatScope>('room');
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [nearbyProp, setNearbyProp] = useState<InteractiveProp | null>(null);
  const [arcadeOpen, setArcadeOpen] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [mutedPlayerIds, setMutedPlayerIds] = useState<string[]>(() =>
    readStoredList('pp_muted_players')
  );
  const [hiddenPlayerIds, setHiddenPlayerIds] = useState<string[]>(() =>
    readStoredList('pp_hidden_players')
  );
  const [sitRequest, setSitRequest] = useState<{
    x: number;
    y: number;
    facing: Direction;
    nonce: number;
  } | null>(null);

  const socket = usePlazaSocket(user, initialRoom);

  // Sync URL ?room= parameter cleanly so browser URL always doubles as an invite link
  useEffect(() => {
    if (!user) return;
    const desired =
      socket.roomId === 'sunbeam-plaza' ? '/' : `/?room=${encodeURIComponent(socket.roomId)}`;
    if (`${window.location.pathname}${window.location.search}` !== desired) {
      window.history.replaceState({}, '', desired);
    }
  }, [user, socket.roomId]);

  // Unlock Web Audio cleanly on first pointer or keyboard gesture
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
    const authParam = params.get('auth');
    if (authParam === 'discord_not_configured') {
      setAuthNotice(
        'Discord OAuth is not configured in .env yet — you can jump in as a Guest right now!'
      );
      params.delete('auth');
      const nextSearch = params.toString();
      window.history.replaceState({}, '', nextSearch ? `/?${nextSearch}` : '/');
    } else if (authParam === 'discord_failed') {
      setAuthNotice('Discord sign-in was cancelled or failed. Try again or enter as Guest.');
      params.delete('auth');
      const nextSearch = params.toString();
      window.history.replaceState({}, '', nextSearch ? `/?${nextSearch}` : '/');
    }

    fetch('/api/auth/me')
      .then((res) => res.json() as Promise<MeResponse>)
      .then((data) => {
        setUser(data.user);
        setDiscordConfigured(Boolean(data.discordConfigured));
      })
      .catch(() => {
        setAuthNotice('Could not reach the PixelPlaza server yet.');
      })
      .finally(() => {
        setLoadingAuth(false);
      });
  }, []);

  const handleGuestLogin = useCallback(async (username: string, avatarId: AvatarId) => {
    const res = await fetch('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username || undefined,
        avatarId,
      }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { user: AuthUser };
    setUser(data.user);
    setAuthNotice(null);
    setShowControlsHint(true);
  }, []);

  const handleSelectAvatar = useCallback(
    async (avatarId: AvatarId) => {
      setUser((prev) =>
        prev ? { ...prev, avatarId, avatarCustom: null } : prev
      );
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
                patch.avatarCustom !== undefined
                  ? patch.avatarCustom
                  : prev.avatarCustom,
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

  const handleToggleChatScope = useCallback(() => {
    setChatScope((prev) => (prev === 'room' ? 'nearby' : 'room'));
  }, []);

  const handleSendChat = useCallback(
    (text: string) => {
      socket.sendChat(text, chatScope);
    },
    [socket, chatScope]
  );

  const handleCycleJukebox = useCallback(() => {
    soundEngine.unlock();
    const idx = JUKEBOX_TRACKS.findIndex((t) => t.id === socket.jukeboxTrack);
    const next = JUKEBOX_TRACKS[(idx + 1) % JUKEBOX_TRACKS.length] ?? JUKEBOX_TRACKS[0];
    socket.sendJukebox(next.id);
  }, [socket]);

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
      }
    },
    [handleCycleJukebox]
  );

  const handleToggleMutePlayer = useCallback((playerId: string) => {
    setMutedPlayerIds((prev) => {
      const next = prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId];
      try {
        window.localStorage.setItem('pp_muted_players', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const handleToggleHidePlayer = useCallback((playerId: string) => {
    setHiddenPlayerIds((prev) => {
      const next = prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId];
      try {
        window.localStorage.setItem('pp_hidden_players', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const handleResetModeration = useCallback(() => {
    setMutedPlayerIds([]);
    setHiddenPlayerIds([]);
    try {
      window.localStorage.removeItem('pp_muted_players');
      window.localStorage.removeItem('pp_hidden_players');
    } catch {}
  }, []);

  const handleSelectPlayer = useCallback((player: PlayerState | null) => {
    setSelectedPlayerId(player?.id ?? null);
  }, []);

  const handleLogout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  const handleFirstMove = useCallback(() => {
    window.setTimeout(() => setShowControlsHint(false), 1800);
  }, []);

  const visibleChatMessages = socket.chatMessages.filter(
    (m) => !mutedPlayerIds.includes(m.playerId) && !hiddenPlayerIds.includes(m.playerId)
  );
  const selectedPlayer = selectedPlayerId
    ? (socket.players.find((p) => p.id === selectedPlayerId) ?? null)
    : null;
  const moderatedCount = new Set([...mutedPlayerIds, ...hiddenPlayerIds]).size;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950 font-sans">
      {/* Live 2D world is always rendered — acts as a live preview behind login */}
      <PlazaCanvas
        roomId={socket.roomId}
        chatScope={chatScope}
        players={socket.players}
        selfId={socket.selfId}
        mutedPlayerIds={mutedPlayerIds}
        hiddenPlayerIds={hiddenPlayerIds}
        previewMode={!user}
        sitRequest={sitRequest}
        onMove={socket.sendMove}
        onSwitchRoom={handleSwitchRoom}
        onSelectPlayer={handleSelectPlayer}
        onNearbyPropChange={setNearbyProp}
        onPropInteract={handlePropInteract}
        onFirstMove={handleFirstMove}
      />

      {/* Smooth fade transition when walking through portals or switching rooms */}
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
          onlineCount={socket.players.length}
          status={socket.status}
          chatMessages={visibleChatMessages}
          chatScope={chatScope}
          muted={muted}
          jukeboxTrack={socket.jukeboxTrack}
          nearbyProp={nearbyProp}
          moderatedCount={moderatedCount}
          showControlsHint={showControlsHint}
          toast={socket.toast}
          onSendChat={handleSendChat}
          onToggleChatScope={handleToggleChatScope}
          onToggleMute={handleToggleMute}
          onPropInteract={handlePropInteract}
          onCycleJukebox={handleCycleJukebox}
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
          isMuted={mutedPlayerIds.includes(selectedPlayer.id)}
          isHidden={hiddenPlayerIds.includes(selectedPlayer.id)}
          onWave={() => socket.sendEmote('wave')}
          onToggleMute={() => handleToggleMutePlayer(selectedPlayer.id)}
          onToggleHide={() => handleToggleHidePlayer(selectedPlayer.id)}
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
    </main>
  );
}
