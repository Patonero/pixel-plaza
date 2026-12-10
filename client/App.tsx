import { useCallback, useEffect, useState } from 'react';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import { JUKEBOX_TRACKS, type AuthUser, type ChatScope, type Direction } from '@shared/protocol';
import type { InteractiveProp, RoomId } from '@shared/world';
import { soundEngine } from './audio/chimes';
import { PlazaCanvas } from './world/PlazaCanvas';
import { usePlazaSocket } from './hooks/usePlazaSocket';
import { LandingOverlay } from './components/LandingOverlay';
import { ChatHud } from './components/ChatHud';
import { ArcadeModal } from './components/ArcadeModal';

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
  const [chatScope, setChatScope] = useState<ChatScope>('room');
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [nearbyProp, setNearbyProp] = useState<InteractiveProp | null>(null);
  const [arcadeOpen, setArcadeOpen] = useState(false);
  const [sitRequest, setSitRequest] = useState<{
    x: number;
    y: number;
    facing: Direction;
    nonce: number;
  } | null>(null);

  const socket = usePlazaSocket(user);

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
      window.history.replaceState({}, '', '/');
    } else if (authParam === 'discord_failed') {
      setAuthNotice('Discord sign-in was cancelled or failed. Try again or enter as Guest.');
      window.history.replaceState({}, '', '/');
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

  const handleLogout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  const handleFirstMove = useCallback(() => {
    window.setTimeout(() => setShowControlsHint(false), 1800);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950 font-sans">
      {/* Live 2D world is always rendered — acts as a live preview behind login */}
      <PlazaCanvas
        roomId={socket.roomId}
        chatScope={chatScope}
        players={socket.players}
        selfId={socket.selfId}
        previewMode={!user}
        sitRequest={sitRequest}
        onMove={socket.sendMove}
        onSwitchRoom={handleSwitchRoom}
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
          chatMessages={socket.chatMessages}
          chatScope={chatScope}
          muted={muted}
          jukeboxTrack={socket.jukeboxTrack}
          nearbyProp={nearbyProp}
          showControlsHint={showControlsHint}
          toast={socket.toast}
          onSendChat={handleSendChat}
          onToggleChatScope={handleToggleChatScope}
          onToggleMute={handleToggleMute}
          onPropInteract={handlePropInteract}
          onCycleJukebox={handleCycleJukebox}
          onSendEmote={socket.sendEmote}
          onSelectAvatar={handleSelectAvatar}
          onUpdateProfile={handleUpdateProfile}
          onSwitchRoom={handleSwitchRoom}
          onLogout={handleLogout}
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
