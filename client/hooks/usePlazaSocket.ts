import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type {
  BrewCompletedEvent,
  BrewRecipeId,
  BrewStationState,
  JamInstrumentId,
  JamNoteEvent,
} from '@shared/activities';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import type { ClubDecorItemId, ClubLoungeState } from '@shared/clubs';
import type {
  CombatProgressionState,
  CombatSnapshotState,
  CombatVfxEvent,
  DifficultyId,
  DungeonId,
  DungeonRunState,
  GearSlot,
  StanceId,
} from '@shared/combat';
import { TREAT_DEFS, type PlayerEconomyState, type PocketItemId, type PocketSlot } from '@shared/economy';
import type {
  ArcadeGameId,
  DuelElement,
  SketchSessionState,
  SketchStrokeSegment,
  TabletopSessionState,
  TileFlipState,
} from '@shared/minigames';
import type {
  ArcadeScoreEntry,
  AuthUser,
  ChatMessage,
  ChatScope,
  ClientMessage,
  Direction,
  EmoteId,
  FishingVisualState,
  JukeboxTrackId,
  MarketStallState,
  PlayerMoveDelta,
  PlayerState,
  RoomCelebrationState,
  RoomSummary,
  ServerMessage,
  TradeInviteState,
  TradeSessionState,
  TreatGiftEvent,
} from '@shared/protocol';
import type { RoomId } from '@shared/world';
import { soundEngine } from '../audio/chimes';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface LiveEntityCoord {
  x: number;
  y: number;
  facing: Direction;
  seated: boolean;
  reconcileNonce?: number;
}

const createEmptyArcadeScores = (): Record<ArcadeGameId, ArcadeScoreEntry[]> => ({
  'star-catch': [],
  'meteor-dodge': [],
  'synth-tap': [],
});

export interface PlazaSocketState {
  status: ConnectionStatus;
  roomId: string;
  roomName: string;
  rooms: RoomSummary[];
  jukeboxTrack: JukeboxTrackId;
  arcadeHighScores: ArcadeScoreEntry[];
  arcadeScoresByGame: Record<ArcadeGameId, ArcadeScoreEntry[]>;
  celebration: RoomCelebrationState | null;
  treatEvents: TreatGiftEvent[];
  economyPush: PlayerEconomyState | null;
  stalls: MarketStallState[];
  brews: BrewStationState[];
  brewEvents: BrewCompletedEvent[];
  jamNotes: JamNoteEvent[];
  tabletops: TabletopSessionState[];
  sketch: SketchSessionState | null;
  sketchSecret: string | null;
  tileFlip: TileFlipState | null;
  combatState: CombatSnapshotState | null;
  combatVfx: CombatVfxEvent[];
  dungeon: DungeonRunState | null;
  combatProgress: CombatProgressionState | null;
  clubLounge: ClubLoungeState | null;
  pendingTradeInvite: TradeInviteState | null;
  activeTrade: TradeSessionState | null;
  selfId: string | null;
  players: PlayerState[];
  liveCoordsRef: RefObject<Map<string, LiveEntityCoord>>;
  chatMessages: ChatMessage[];
  toast: string | null;
  showToast: (message: string) => void;
  sendMove: (x: number, y: number, facing: Direction, seated?: boolean) => void;
  sendChat: (text: string, scope?: ChatScope) => void;
  sendEmote: (emote: EmoteId) => void;
  sendAvatar: (avatarId: AvatarId) => void;
  sendProfile: (patch: {
    statusText?: string;
    nameColor?: NameColorId;
    avatarCustom?: AvatarCustomization | null;
  }) => void;
  switchRoom: (roomId: RoomId, spawn?: { x: number; y: number }) => void;
  sendJukebox: (track: JukeboxTrackId) => void;
  sendArcadeScore: (score: number, gameId?: ArcadeGameId) => void;
  openStall: (
    matId: string,
    title: string,
    listings: { itemId: PocketItemId; qty: number; unitPrice: number }[]
  ) => void;
  closeStall: () => void;
  buyStallListing: (matId: string, listingId: string, qty?: number) => void;
  requestTrade: (targetId: string) => void;
  respondTrade: (tradeId: string, accept: boolean) => void;
  updateTradeOffer: (tradeId: string, items: PocketSlot[], sunbeams: number) => void;
  lockTrade: (tradeId: string) => void;
  confirmTrade: (tradeId: string) => void;
  cancelTrade: (tradeId: string) => void;
  sendFishingState: (fishing: FishingVisualState | null) => void;
  sendNpcInteract: (npcId: string | null) => void;
  startBrew: (propId: string, recipeId: BrewRecipeId) => void;
  stirBrew: (propId: string) => void;
  sendJamNote: (propId: string, instrument: JamInstrumentId, noteIndex: number) => void;
  joinTabletop: (propId: string) => void;
  leaveTabletop: (propId: string) => void;
  addTabletopBot: (propId: string) => void;
  sendTabletopMove: (propId: string, move: { col?: number; element?: DuelElement }) => void;
  joinSketch: (propId: string) => void;
  leaveSketch: (propId: string) => void;
  startSketchRound: (propId: string) => void;
  sendSketchStroke: (propId: string, stroke: SketchStrokeSegment) => void;
  clearSketch: (propId: string) => void;
  startTileFlip: (propId: string) => void;
  castAbility: (slot: 0 | 1 | 2 | 3, aimX: number, aimY: number) => void;
  dodgeRoll: (dirX: number, dirY: number) => void;
  cheerRevive: (targetId: string) => void;
  switchStance: (stance: StanceId) => void;
  equipCombatGear: (slot: GearSlot, gearId: string) => void;
  enterDungeon: (
    dungeonId: DungeonId,
    difficulty?: DifficultyId,
    partyWithNearby?: boolean
  ) => void;
  leaveDungeon: () => void;
  interactDungeonSwitch: (propId: string) => void;
  restAtDungeonCampfire: () => void;
  selectCombatTitle: (title: string | null) => void;
  enterClubLounge: (clubId: string) => void;
  leaveClubLounge: () => void;
  setClubDecor: (slotId: string, itemId: ClubDecorItemId) => void;
}

export function usePlazaSocket(
  user: AuthUser | null,
  initialRoom: RoomId = 'sunbeam-plaza'
): PlazaSocketState {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [roomId, setRoomId] = useState<string>(initialRoom);
  const [roomName, setRoomName] = useState('Sunbeam Plaza');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [jukeboxTrack, setJukeboxTrack] = useState<JukeboxTrackId>('off');
  const [arcadeHighScores, setArcadeHighScores] = useState<ArcadeScoreEntry[]>([]);
  const [arcadeScoresByGame, setArcadeScoresByGame] = useState<
    Record<ArcadeGameId, ArcadeScoreEntry[]>
  >(createEmptyArcadeScores);
  const [celebration, setCelebration] = useState<RoomCelebrationState | null>(null);
  const [treatEvents, setTreatEvents] = useState<TreatGiftEvent[]>([]);
  const [economyPush, setEconomyPush] = useState<PlayerEconomyState | null>(null);
  const [stalls, setStalls] = useState<MarketStallState[]>([]);
  const [brews, setBrews] = useState<BrewStationState[]>([]);
  const [brewEvents, setBrewEvents] = useState<BrewCompletedEvent[]>([]);
  const [jamNotes, setJamNotes] = useState<JamNoteEvent[]>([]);
  const [tabletops, setTabletops] = useState<TabletopSessionState[]>([]);
  const [sketch, setSketch] = useState<SketchSessionState | null>(null);
  const [sketchSecret, setSketchSecret] = useState<string | null>(null);
  const [tileFlip, setTileFlip] = useState<TileFlipState | null>(null);
  const [combatState, setCombatState] = useState<CombatSnapshotState | null>(null);
  const [combatVfx, setCombatVfx] = useState<CombatVfxEvent[]>([]);
  const [dungeon, setDungeon] = useState<DungeonRunState | null>(null);
  const [combatProgress, setCombatProgress] = useState<CombatProgressionState | null>(null);
  const [clubLounge, setClubLounge] = useState<ClubLoungeState | null>(null);
  const [pendingTradeInvite, setPendingTradeInvite] = useState<TradeInviteState | null>(null);
  const [activeTrade, setActiveTrade] = useState<TradeSessionState | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const currentRoomRef = useRef<string>(initialRoom);
  const dungeonStageRef = useRef<string | null>(null);
  const liveCoordsRef = useRef<Map<string, LiveEntityCoord>>(new Map());
  const reconcileCounterRef = useRef(0);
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
      setCelebration(null);
      setTreatEvents([]);
      setEconomyPush(null);
      setStalls([]);
      setBrews([]);
      setBrewEvents([]);
      setJamNotes([]);
      setArcadeHighScores([]);
      setArcadeScoresByGame(createEmptyArcadeScores());
      setTabletops([]);
      setSketch(null);
      setSketchSecret(null);
      setTileFlip(null);
      setCombatState(null);
      setCombatVfx([]);
      setDungeon(null);
      dungeonStageRef.current = null;
      setCombatProgress(null);
      setClubLounge(null);
      setPendingTradeInvite(null);
      setActiveTrade(null);
      return;
    }

    let cancelled = false;
    const patchPlayer = (id: string, patch: Partial<PlayerState>) =>
      setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));

    const applyMoveDelta = (m: PlayerMoveDelta) => {
      const isSelfReconcile = m.id === selfIdRef.current;
      liveCoordsRef.current.set(m.id, {
        x: m.x,
        y: m.y,
        facing: m.facing,
        seated: Boolean(m.seated),
        ...(isSelfReconcile ? { reconcileNonce: ++reconcileCounterRef.current } : {}),
      });
    };

    const connect = (isReconnect = false) => {
      if (cancelled) return;
      setStatus(isReconnect ? 'reconnecting' : 'connecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const targetRoom = encodeURIComponent(currentRoomRef.current);
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws?room=${targetRoom}`);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        if (!cancelled) setStatus('connected');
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
            currentRoomRef.current = msg.roomId;
            liveCoordsRef.current.clear();
            for (const p of msg.players) {
              liveCoordsRef.current.set(p.id, {
                x: p.x,
                y: p.y,
                facing: p.facing,
                seated: Boolean(p.seated),
              });
            }
            setRoomId(msg.roomId);
            setRoomName(msg.roomName);
            setRooms(msg.rooms);
            setJukeboxTrack(msg.jukeboxTrack ?? 'off');
            soundEngine.setJukeboxTrack(msg.jukeboxTrack ?? 'off');
            setArcadeHighScores(msg.arcadeHighScores ?? []);
            setArcadeScoresByGame(
              msg.arcadeScoresByGame ?? {
                ...createEmptyArcadeScores(),
                'star-catch': msg.arcadeHighScores ?? [],
              }
            );
            setCelebration(
              msg.celebration && msg.celebration.endsAt > Date.now() ? msg.celebration : null
            );
            setTreatEvents([]);
            setStalls(msg.stalls ?? []);
            setBrews(msg.brews ?? []);
            setBrewEvents([]);
            setJamNotes([]);
            setTabletops(msg.tabletops ?? []);
            setSketch(msg.sketch ?? null);
            setSketchSecret(null);
            setTileFlip(msg.tileFlip ?? null);
            setCombatState(msg.combat ?? null);
            setCombatVfx([]);
            dungeonStageRef.current = msg.dungeon?.stage ?? null;
            setDungeon(msg.dungeon ?? null);
            setCombatProgress(msg.combatProgress ?? null);
            setClubLounge(msg.clubLounge ?? null);
            setPendingTradeInvite(null);
            setActiveTrade(null);
            setSelfId(msg.selfId);
            setPlayers(msg.players);
            setChatMessages(msg.chatHistory);
            break;
          case 'rooms_update':
            setRooms(msg.rooms);
            break;
          case 'room_jukebox':
            setJukeboxTrack(msg.track);
            soundEngine.setJukeboxTrack(msg.track);
            showToast(
              msg.track === 'off'
                ? `${msg.changedBy} paused the jukebox`
                : `${msg.changedBy} put on ${msg.track.replace('-', ' ')}`
            );
            break;
          case 'arcade_leaderboard':
            if (!msg.gameId || msg.gameId === 'star-catch') {
              setArcadeHighScores(msg.scores);
            }
            if (msg.scoresByGame) {
              setArcadeScoresByGame(msg.scoresByGame);
            } else {
              const gameId: ArcadeGameId = msg.gameId ?? 'star-catch';
              setArcadeScoresByGame((prev) => ({ ...prev, [gameId]: msg.scores }));
            }
            break;
          case 'player_join':
            if (msg.player.provider !== 'npc') soundEngine.playJoinChime();
            liveCoordsRef.current.set(msg.player.id, {
              x: msg.player.x,
              y: msg.player.y,
              facing: msg.player.facing,
              seated: Boolean(msg.player.seated),
            });
            setPlayers((prev) => [...prev.filter((p) => p.id !== msg.player.id), msg.player]);
            break;
          case 'player_leave':
            liveCoordsRef.current.delete(msg.id);
            setPlayers((prev) => prev.filter((p) => p.id !== msg.id));
            break;
          case 'player_move':
            applyMoveDelta(msg);
            break;
          case 'player_moves':
            for (const delta of msg.moves) {
              applyMoveDelta(delta);
            }
            break;
          case 'player_avatar':
            patchPlayer(msg.id, { avatarId: msg.avatarId, avatarCustom: null });
            break;
          case 'player_profile':
            patchPlayer(msg.id, {
              statusText: msg.statusText,
              nameColor: msg.nameColor,
              ...(msg.avatarCustom !== undefined ? { avatarCustom: msg.avatarCustom } : {}),
            });
            break;
          case 'chat':
            soundEngine.playChatPop(msg.message.playerId === selfIdRef.current);
            setChatMessages((prev) => [...prev.slice(-49), msg.message]);
            patchPlayer(msg.message.playerId, {
              lastMessage: {
                text: msg.message.text,
                timestamp: msg.message.timestamp,
                scope: msg.message.scope,
              },
            });
            break;
          case 'emote':
            soundEngine.playEmoteChime();
            patchPlayer(msg.id, {
              lastEmote: { emote: msg.emote, timestamp: msg.timestamp },
            });
            break;
          case 'player_held_item':
            patchPlayer(msg.id, { heldItemId: msg.heldItemId });
            break;
          case 'player_fishing':
            patchPlayer(msg.id, { fishing: msg.fishing });
            break;
          case 'economy_update':
            setEconomyPush(msg.economy);
            if (msg.toast) {
              soundEngine.playRewardChime();
              showToast(msg.toast);
            }
            break;
          case 'room_celebration':
            setCelebration(msg.celebration);
            soundEngine.playCelebrationChime();
            showToast(`✨ ${msg.celebration.wishedBy} made a Fountain Wish!`);
            break;
          case 'treat_gifted': {
            const now = Date.now();
            const cutoff = now - 4000;
            const localEvent: TreatGiftEvent = { ...msg.event, timestamp: now };
            setTreatEvents((prev) => [...prev.filter((e) => e.timestamp > cutoff), localEvent]);
            soundEngine.playCelebrationChime();
            const def = TREAT_DEFS[msg.event.treat];
            showToast(`${def.emoji} ${msg.event.fromName} ${def.verb} ${msg.event.toName}!`);
            break;
          }
          case 'room_stalls':
            setStalls(msg.stalls);
            break;
          case 'room_brews':
            setBrews(msg.brews);
            break;
          case 'brew_completed': {
            const now = Date.now();
            const cutoff = now - 3000;
            const localEvent: BrewCompletedEvent = { ...msg.event, timestamp: now };
            soundEngine.playRewardChime();
            setBrewEvents((prev) => [...prev.filter((e) => e.timestamp > cutoff), localEvent]);
            break;
          }
          case 'jam_note': {
            const now = Date.now();
            const cutoff = now - 3000;
            const localNote: JamNoteEvent = { ...msg.note, timestamp: now };
            soundEngine.playJamNote(msg.note.instrument, msg.note.noteIndex);
            setJamNotes((prev) =>
              [...prev.filter((n) => n.timestamp > cutoff), localNote].slice(-24)
            );
            break;
          }
          case 'room_tabletops':
            setTabletops(msg.tabletops);
            break;
          case 'sketch_state':
            setSketch(msg.sketch);
            if (msg.sketch.status !== 'drawing') setSketchSecret(null);
            break;
          case 'sketch_secret':
            setSketchSecret(msg.word);
            break;
          case 'tile_flip_state':
            setTileFlip(msg.tileFlip);
            if (!msg.tileFlip.active && msg.tileFlip.winnerName) {
              soundEngine.playRewardChime();
              showToast(`⚡ Tile-Flip Winner: ${msg.tileFlip.winnerName}!`);
            }
            break;
          case 'combat_state':
            setCombatState(msg.state);
            break;
          case 'combat_vfx': {
            if (msg.events.length === 0) break;
            const now = Date.now();
            const cutoff = now - 1200;
            let playedParry = false;
            let playedDodge = false;
            let playedHeal = false;
            let playedHit = false;
            const incoming: CombatVfxEvent[] = [];
            for (const ev of msg.events) {
              incoming.push({ ...ev, timestamp: now });
              if (ev.kind === 'parry' && !playedParry) {
                playedParry = true;
                soundEngine.playParryClang();
              } else if (ev.kind === 'dodge' && !playedDodge) {
                playedDodge = true;
                soundEngine.playDodgeWhoosh();
              } else if ((ev.kind === 'heal' || ev.kind === 'revive') && !playedHeal) {
                playedHeal = true;
                soundEngine.playCombatHeal();
              } else if (ev.kind === 'damage' && !playedHit) {
                playedHit = true;
                soundEngine.playCombatHit();
              }
            }
            setCombatVfx((prev) =>
              [...prev.filter((e) => e.timestamp > cutoff), ...incoming].slice(-36)
            );
            break;
          }
          case 'dungeon_state':
            if (msg.dungeon.stage === 'cleared' && dungeonStageRef.current !== 'cleared') {
              soundEngine.playCelebrationChime();
            }
            dungeonStageRef.current = msg.dungeon.stage;
            setDungeon(msg.dungeon);
            break;
          case 'combat_progress':
            setCombatProgress(msg.progress);
            break;
          case 'club_lounge_state':
            setClubLounge(msg.lounge);
            break;
          case 'player_club_badge':
            patchPlayer(msg.id, { clubBadge: msg.clubBadge });
            break;
          case 'trade_invite':
            soundEngine.playJoinChime();
            setPendingTradeInvite(msg.invite);
            break;
          case 'trade_state':
            setPendingTradeInvite(null);
            setActiveTrade(msg.trade);
            break;
          case 'trade_closed':
            setPendingTradeInvite((prev) => (prev?.tradeId === msg.tradeId ? null : prev));
            setActiveTrade((prev) => (prev?.id === msg.tradeId ? null : prev));
            if (msg.reason === 'completed') soundEngine.playRewardChime();
            if (msg.message) showToast(msg.message);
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
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
      soundEngine.setJukeboxTrack('off');
    };
  }, [user?.id, showToast]);

  const actions = useMemo(() => {
    const send = (payload: ClientMessage) => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    };
    return {
      sendMove: (x: number, y: number, facing: Direction, seated = false) =>
        send({ type: 'move', x, y, facing, seated }),
      sendChat: (text: string, scope: ChatScope = 'room') => {
        const trimmed = text.trim();
        if (trimmed) send({ type: 'chat', text: trimmed.slice(0, 160), scope });
      },
      sendEmote: (emote: EmoteId) => send({ type: 'emote', emote }),
      sendAvatar: (avatarId: AvatarId) => send({ type: 'avatar', avatarId }),
      sendProfile: (patch: {
        statusText?: string;
        nameColor?: NameColorId;
        avatarCustom?: AvatarCustomization | null;
      }) => send({ type: 'profile', ...patch }),
      switchRoom: (targetRoomId: RoomId, spawn?: { x: number; y: number }) =>
        send({ type: 'switch_room', roomId: targetRoomId, spawnX: spawn?.x, spawnY: spawn?.y }),
      sendJukebox: (track: JukeboxTrackId) => send({ type: 'jukebox', track }),
      sendArcadeScore: (score: number, gameId?: ArcadeGameId) =>
        send({ type: 'arcade_score', score, ...(gameId ? { gameId } : {}) }),
      openStall: (
        matId: string,
        title: string,
        listings: { itemId: PocketItemId; qty: number; unitPrice: number }[]
      ) => send({ type: 'stall_open', matId, title, listings }),
      closeStall: () => send({ type: 'stall_close' }),
      buyStallListing: (matId: string, listingId: string, qty = 1) =>
        send({ type: 'stall_buy', matId, listingId, qty }),
      requestTrade: (targetId: string) => send({ type: 'trade_request', targetId }),
      respondTrade: (tradeId: string, accept: boolean) => {
        setPendingTradeInvite((prev) => (prev?.tradeId === tradeId ? null : prev));
        send({ type: 'trade_respond', tradeId, accept });
      },
      updateTradeOffer: (tradeId: string, items: PocketSlot[], sunbeams: number) =>
        send({ type: 'trade_update', tradeId, items, sunbeams }),
      lockTrade: (tradeId: string) => send({ type: 'trade_lock', tradeId }),
      confirmTrade: (tradeId: string) => send({ type: 'trade_confirm', tradeId }),
      cancelTrade: (tradeId: string) => send({ type: 'trade_cancel', tradeId }),
      sendFishingState: (fishing: FishingVisualState | null) =>
        send({ type: 'fishing_state', fishing }),
      sendNpcInteract: (npcId: string | null) => send({ type: 'npc_interact', npcId }),
      startBrew: (propId: string, recipeId: BrewRecipeId) =>
        send({ type: 'brew_start', propId, recipeId }),
      stirBrew: (propId: string) => {
        soundEngine.playBrewStir();
        send({ type: 'brew_stir', propId });
      },
      sendJamNote: (propId: string, instrument: JamInstrumentId, noteIndex: number) =>
        send({ type: 'jam_note', propId, instrument, noteIndex }),
      joinTabletop: (propId: string) => send({ type: 'tabletop_join', propId }),
      leaveTabletop: (propId: string) => send({ type: 'tabletop_leave', propId }),
      addTabletopBot: (propId: string) => send({ type: 'tabletop_add_bot', propId }),
      sendTabletopMove: (propId: string, move: { col?: number; element?: DuelElement }) =>
        send({ type: 'tabletop_move', propId, ...move }),
      joinSketch: (propId: string) => send({ type: 'sketch_join', propId }),
      leaveSketch: (propId: string) => send({ type: 'sketch_leave', propId }),
      startSketchRound: (propId: string) => send({ type: 'sketch_start', propId }),
      sendSketchStroke: (propId: string, stroke: SketchStrokeSegment) =>
        send({ type: 'sketch_stroke', propId, ...stroke }),
      clearSketch: (propId: string) => send({ type: 'sketch_clear', propId }),
      startTileFlip: (propId: string) => send({ type: 'tile_flip_start', propId }),
      castAbility: (slot: 0 | 1 | 2 | 3, aimX: number, aimY: number) =>
        send({ type: 'combat_cast', slot, aimX, aimY }),
      dodgeRoll: (dirX: number, dirY: number) => send({ type: 'combat_dodge', dirX, dirY }),
      cheerRevive: (targetId: string) => send({ type: 'combat_cheer_revive', targetId }),
      switchStance: (stance: StanceId) => send({ type: 'combat_stance', stance }),
      equipCombatGear: (slot: GearSlot, gearId: string) =>
        send({ type: 'combat_equip', slot, gearId }),
      enterDungeon: (
        dungeonId: DungeonId,
        difficulty?: DifficultyId,
        partyWithNearby?: boolean
      ) =>
        send({
          type: 'dungeon_enter',
          dungeonId,
          ...(difficulty ? { difficulty } : {}),
          ...(partyWithNearby ? { partyWithNearby } : {}),
        }),
      leaveDungeon: () => send({ type: 'dungeon_leave' }),
      interactDungeonSwitch: (propId: string) =>
        send({ type: 'dungeon_interact_switch', propId }),
      restAtDungeonCampfire: () => send({ type: 'dungeon_campfire_rest' }),
      selectCombatTitle: (title: string | null) =>
        send({ type: 'combat_select_title', title }),
      enterClubLounge: (clubId: string) =>
        send({ type: 'club_enter_lounge', clubId }),
      leaveClubLounge: () => send({ type: 'club_leave_lounge' }),
      setClubDecor: (slotId: string, itemId: ClubDecorItemId) =>
        send({ type: 'club_set_decor', slotId, itemId }),
    };
  }, []);

  return {
    status,
    roomId,
    roomName,
    rooms,
    jukeboxTrack,
    arcadeHighScores,
    arcadeScoresByGame,
    celebration,
    treatEvents,
    economyPush,
    stalls,
    brews,
    brewEvents,
    jamNotes,
    tabletops,
    sketch,
    sketchSecret,
    tileFlip,
    combatState,
    combatVfx,
    dungeon,
    combatProgress,
    clubLounge,
    pendingTradeInvite,
    activeTrade,
    selfId,
    players,
    liveCoordsRef,
    chatMessages,
    toast,
    showToast,
    ...actions,
  };
}
