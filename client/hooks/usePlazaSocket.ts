import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import type {
  AuthUser,
  ChatMessage,
  ChatScope,
  ClientMessage,
  Direction,
  EmoteId,
  PlayerState,
  RoomSummary,
  ServerMessage,
} from '@shared/protocol';
import type { RoomId } from '@shared/world';
import { soundEngine } from '../audio/chimes';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface PlazaSocketState {
  status: ConnectionStatus;
  roomId: RoomId;
  roomName: string;
  rooms: RoomSummary[];
  selfId: string | null;
  players: PlayerState[];
  chatMessages: ChatMessage[];
  toast: string | null;
  sendMove: (x: number, y: number, facing: Direction) => void;
  sendChat: (text: string, scope?: ChatScope) => void;
  sendEmote: (emote: EmoteId) => void;
  sendAvatar: (avatarId: AvatarId) => void;
  sendProfile: (patch: {
    statusText?: string;
    nameColor?: NameColorId;
    avatarCustom?: AvatarCustomization | null;
  }) => void;
  switchRoom: (roomId: RoomId, spawn?: { x: number; y: number }) => void;
}

export function usePlazaSocket(user: AuthUser | null): PlazaSocketState {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [roomId, setRoomId] = useState<RoomId>('sunbeam-plaza');
  const [roomName, setRoomName] = useState('Sunbeam Plaza');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    if (!user) {
      setStatus('disconnected');
      setSelfId(null);
      setPlayers([]);
      setChatMessages([]);
      return;
    }

    let cancelled = false;

    const connect = (isReconnect = false) => {
      if (cancelled) return;
      setStatus(isReconnect ? 'reconnecting' : 'connecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        if (cancelled) return;
        setStatus('connected');
      });

      ws.addEventListener('message', (event) => {
        if (cancelled) return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'welcome':
            selfIdRef.current = msg.selfId;
            setRoomId(msg.roomId);
            setRoomName(msg.roomName);
            setRooms(msg.rooms);
            setSelfId(msg.selfId);
            setPlayers(msg.players);
            setChatMessages(msg.chatHistory);
            break;
          case 'rooms_update':
            setRooms(msg.rooms);
            break;
          case 'player_join':
            if (msg.player.provider !== 'npc') {
              soundEngine.playJoinChime();
            }
            setPlayers((prev) => {
              const filtered = prev.filter((p) => p.id !== msg.player.id);
              return [...filtered, msg.player];
            });
            break;
          case 'player_leave':
            setPlayers((prev) => prev.filter((p) => p.id !== msg.id));
            break;
          case 'player_move':
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === msg.id
                  ? { ...p, x: msg.x, y: msg.y, facing: msg.facing }
                  : p
              )
            );
            break;
          case 'player_avatar':
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === msg.id
                  ? { ...p, avatarId: msg.avatarId, avatarCustom: null }
                  : p
              )
            );
            break;
          case 'player_profile':
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === msg.id
                  ? {
                      ...p,
                      statusText: msg.statusText,
                      nameColor: msg.nameColor,
                      avatarCustom:
                        msg.avatarCustom !== undefined
                          ? msg.avatarCustom
                          : p.avatarCustom,
                    }
                  : p
              )
            );
            break;
          case 'chat':
            soundEngine.playChatPop(msg.message.playerId === selfIdRef.current);
            setChatMessages((prev) => [...prev.slice(-49), msg.message]);
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === msg.message.playerId
                  ? {
                      ...p,
                      lastMessage: {
                        text: msg.message.text,
                        timestamp: msg.message.timestamp,
                        scope: msg.message.scope,
                      },
                    }
                  : p
              )
            );
            break;
          case 'emote':
            soundEngine.playEmoteChime();
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === msg.id
                  ? {
                      ...p,
                      lastEmote: {
                        emote: msg.emote,
                        timestamp: msg.timestamp,
                      },
                    }
                  : p
              )
            );
            break;
          case 'error':
            showToast(msg.message);
            break;
        }
      });

      ws.addEventListener('close', () => {
        if (cancelled) return;
        wsRef.current = null;
        setStatus('reconnecting');
        reconnectTimerRef.current = window.setTimeout(() => connect(true), 1800);
      });
    };

    connect(false);

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user?.id, showToast]);

  const sendRaw = useCallback((payload: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const sendMove = useCallback(
    (x: number, y: number, facing: Direction) => {
      sendRaw({ type: 'move', x, y, facing });
    },
    [sendRaw]
  );

  const sendChat = useCallback(
    (text: string, scope: ChatScope = 'room') => {
      const trimmed = text.trim();
      if (!trimmed) return;
      sendRaw({ type: 'chat', text: trimmed.slice(0, 160), scope });
    },
    [sendRaw]
  );

  const sendEmote = useCallback(
    (emote: EmoteId) => {
      sendRaw({ type: 'emote', emote });
    },
    [sendRaw]
  );

  const sendAvatar = useCallback(
    (avatarId: AvatarId) => {
      sendRaw({ type: 'avatar', avatarId });
    },
    [sendRaw]
  );

  const sendProfile = useCallback(
    (patch: {
      statusText?: string;
      nameColor?: NameColorId;
      avatarCustom?: AvatarCustomization | null;
    }) => {
      sendRaw({
        type: 'profile',
        statusText: patch.statusText,
        nameColor: patch.nameColor,
        avatarCustom: patch.avatarCustom,
      });
    },
    [sendRaw]
  );

  const switchRoom = useCallback(
    (targetRoomId: RoomId, spawn?: { x: number; y: number }) => {
      sendRaw({
        type: 'switch_room',
        roomId: targetRoomId,
        spawnX: spawn?.x,
        spawnY: spawn?.y,
      });
    },
    [sendRaw]
  );

  return {
    status,
    roomId,
    roomName,
    rooms,
    selfId,
    players,
    chatMessages,
    toast,
    sendMove,
    sendChat,
    sendEmote,
    sendAvatar,
    sendProfile,
    switchRoom,
  };
}
