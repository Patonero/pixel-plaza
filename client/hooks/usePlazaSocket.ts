import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import type { RunBuffId } from '@shared/dungeons';
import { noteServerTime, serverNow } from '../serverClock';
import type {
  BrewCompletedEvent,
  BrewRecipeId,
  BrewStationState,
  JamInstrumentId,
  JamNoteEvent,
} from '@shared/activities';
import type { AvatarCustomization, AvatarId, NameColorId } from '@shared/avatars';
import type { ClubGridItem, ClubLoungeState } from '@shared/clubs';
import {
  type LoftDoor,
  type LoftLayoutItem,
  type LoftState,
  type OpenLoftEntry,
} from '@shared/lofts';
import type {
  AbilitySlot,
  CombatBuild,
  CombatProgressionState,
  CombatSnapshotState,
  CombatVfxEvent,
  DifficultyId,
  DungeonId,
  DungeonRunState,
  GearSlot,
  StanceId,
} from '@shared/combat';
import { WEAPON_ABILITIES } from '@shared/combat';
import { applyTuningOverrides, resetTuning } from '@shared/combatTuning';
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
  PartyDungeonPromptState,
  PartyInviteState,
  PartyState,
  PlayerMoveDelta,
  PlayerState,
  RoomCelebrationState,
  RoomSummary,
  ServerMessage,
  TradeInviteState,
  ClubInviteState,
  TradeSessionState,
  TreatGiftEvent,
  WorldPing,
  DungeonAdminCmd,
} from '@shared/protocol';
import { WS_CLOSE_REPLACED, WS_CLOSE_SIGNED_OUT } from '@shared/protocol';
import {
  applyRoomDefinition,
  clearDungeonArena,
  clearInstanceDecor,
  setInstanceDecor,
  syncDungeonArena,
  type RoomId,
} from '@shared/world';
import { loadMap } from '@shared/mapSchema';
import { invalidateStaticRoom } from '../world/drawPlaza';
import { soundEngine } from '../audio/chimes';

/** Live room maps (#247): swap the bundled definition and rebuild the room's static layer. */
function applyMapOverrides(maps: readonly unknown[] | undefined): void {
  for (const raw of maps ?? []) {
    try {
      const def = loadMap(raw);
      applyRoomDefinition(def);
      invalidateStaticRoom(def.id);
    } catch (err) {
      console.warn('map override rejected', err);
    }
  }
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'replaced';

export interface LiveEntityCoord {
  x: number;
  y: number;
  facing: Direction;
  seated: boolean;
  reconcileNonce?: number;
  /** Enemy push (#223) on the local player: slide to (x, y) over durMs */
  push?: { x: number; y: number; durMs: number; seq: number };
}

const createEmptyArcadeScores = (): Record<ArcadeGameId, ArcadeScoreEntry[]> => ({
  'star-catch': [],
  'meteor-dodge': [],
  'synth-tap': [],
});

const COMBAT_HUD_SYNC_INTERVAL_MS = 100;

export interface SketchGuessEvent {
  id: number;
  playerId: string;
  username: string;
  text: string;
}
const SKETCH_GUESS_FEED_MAX = 5;
let sketchGuessSeq = 0;
/** Changes on every run lifecycle, room or room-state step. */
const dungeonStageKey = (d: DungeonRunState): string => `${d.lifecycle}:${d.roomIndex}:${d.roomState}`;

function shouldFlushCombatHud(
  prev: CombatSnapshotState | null,
  next: CombatSnapshotState,
  selfId: string | null
): boolean {
  if (!prev || prev.roomId !== next.roomId) return true;
  if (!selfId) return false;
  const prevSelf = prev.players.find((p) => p.connectionId === selfId) ?? null;
  const nextSelf = next.players.find((p) => p.connectionId === selfId) ?? null;
  if (!prevSelf || !nextSelf) return prevSelf !== nextSelf;
  return (
    prevSelf.hp !== nextSelf.hp ||
    prevSelf.maxHp !== nextSelf.maxHp ||
    prevSelf.shield !== nextSelf.shield ||
    prevSelf.shieldHp !== nextSelf.shieldHp ||
    prevSelf.shieldMaxHp !== nextSelf.shieldMaxHp ||
    prevSelf.shieldActive !== nextSelf.shieldActive ||
    prevSelf.shieldBrokenUntil !== nextSelf.shieldBrokenUntil ||
    prevSelf.stance !== nextSelf.stance ||
    prevSelf.fainted !== nextSelf.fainted ||
    prevSelf.comboStep !== nextSelf.comboStep ||
    prevSelf.ammo !== nextSelf.ammo ||
    prevSelf.reloadingUntil !== nextSelf.reloadingUntil ||
    prevSelf.chargingSince !== nextSelf.chargingSince ||
    prevSelf.dodgeReadyAt !== nextSelf.dodgeReadyAt ||
    prevSelf.abilityCooldownEndsAt[0] !== nextSelf.abilityCooldownEndsAt[0] ||
    prevSelf.abilityCooldownEndsAt[1] !== nextSelf.abilityCooldownEndsAt[1] ||    prevSelf.loadout.weaponId !== nextSelf.loadout.weaponId ||
    prevSelf.loadout.charmId !== nextSelf.loadout.charmId ||
    prevSelf.loadout.cloakId !== nextSelf.loadout.cloakId
  );
}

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
  sketchGuesses: SketchGuessEvent[];
  tileFlip: TileFlipState | null;
  combatState: CombatSnapshotState | null;
  combatStateRef: RefObject<CombatSnapshotState | null>;
  combatVfx: CombatVfxEvent[];
  combatVfxRef: RefObject<CombatVfxEvent[]>;
  dungeon: DungeonRunState | null;
  combatProgress: CombatProgressionState | null;
  /** DEEPWAYS flag allows this player (#389) */
  deepways: boolean;
  combatTuningRev: number;
  clubLounge: ClubLoungeState | null;
  loft: LoftState | null;
  openLofts: OpenLoftEntry[];
  pendingTradeInvite: TradeInviteState | null;
  pendingClubInvite: ClubInviteState | null;
  clearClubInvite: () => void;
  activeTrade: TradeSessionState | null;
  party: PartyState | null;
  pendingPartyInvite: PartyInviteState | null;
  pendingDungeonPrompt: PartyDungeonPromptState | null;
  /** The popup was closed; the party frame still offers Rejoin (#260) */
  dungeonPromptDismissed: boolean;
  selfId: string | null;
  players: PlayerState[];
  liveCoordsRef: RefObject<Map<string, LiveEntityCoord>>;
  pingsRef: MutableRefObject<WorldPing[]>;
  chatMessages: ChatMessage[];
  /** Latest whisper received from another player, for /r */
  lastWhisper: ChatMessage | null;
  toast: string | null;
  showToast: (message: string) => void;
  sendMove: (x: number, y: number, facing: Direction, seated?: boolean) => void;
  sendChat: (text: string, scope?: ChatScope) => void;
  sendWhisper: (targetName: string, text: string) => void;
  sendEmote: (emote: EmoteId) => void;
  sendPing: (x: number, y: number, kind?: 'alert' | 'enemy', targetId?: string) => void;
  sendAvatar: (avatarId: AvatarId) => void;
  sendProfile: (patch: {
    statusText?: string;
    nameColor?: NameColorId;
    avatarCustom?: AvatarCustomization | null;
    username?: string;
  }) => void;
  switchRoom: (roomId: RoomId, spawn?: { x: number; y: number }) => void;
  sendJukebox: (track: JukeboxTrackId) => void;
  sendArcadeStart: (gameId: ArcadeGameId) => void;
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
  inviteToParty: (target: { targetId?: string; targetName?: string }) => void;
  respondPartyInvite: (partyId: string, accept: boolean) => void;
  leaveParty: () => void;
  kickFromParty: (targetId: string) => void;
  promotePartyLeader: (targetId: string) => void;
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
  friendsVersion: number;
  clearSketch: (propId: string) => void;
  sendSketchGuess: (propId: string, text: string) => void;
  startTileFlip: (propId: string) => void;
  attackPrimary: (aimX: number, aimY: number, castNonce?: string) => void;
  startCharge: (aimX: number, aimY: number) => void;
  releaseCharge: (aimX: number, aimY: number, castNonce?: string) => void;
  cancelCharge: () => void;
  setShield: (active: boolean, aimX?: number, aimY?: number) => void;
  dodgeRoll: (dirX: number, dirY: number) => void;
  cheerRevive: (targetId: string) => void;
  reviveChannel: (targetId: string | null) => void;
  skipIntro: () => void;
  buyRunBuff: (buffId: RunBuffId) => void;
  takeShrineBuff: (buffId: RunBuffId) => void;
  adminCommand: (cmd: DungeonAdminCmd, arg?: string) => void;
  dungeonPostAction: (action: 'again' | 'replay') => void;
  switchStance: (stance: StanceId) => void;
  /** Q = slot 0, E = slot 1 of the active weapon */
  castWeaponAbility: (slot: AbilitySlot, aimX: number, aimY: number, castNonce?: string) => void;
  /** Rejected inside combat rooms; the result arrives as combat_progress (or an error toast) */
  setCombatBuild: (build: CombatBuild) => void;
  equipCombatGear: (slot: GearSlot, gearId: string) => void;
  enterDungeon: (dungeonId: DungeonId, difficulty?: DifficultyId) => void;
  openDeepways: () => void;
  enterDeepway: (keywords: string[]) => void;
  joinPartyDungeon: (instanceId: string) => void;
  dismissDungeonPrompt: () => void;
  leaveDungeon: () => void;
  restAtDungeonCampfire: () => void;
  selectCombatTitle: (title: string | null) => void;
  enterClubLounge: (clubId: string) => void;
  leaveClubLounge: () => void;
  /** Optimistic; the next club_lounge_state (or an error) restores server truth */
  setClubLayout: (layout: ClubGridItem[]) => void;
  enterLoft: (ownerId: string) => void;
  /** Optimistic; the next loft_state (or an error) restores server truth */
  setLoftLayout: (layout: LoftLayoutItem[]) => void;
  setLoftDoor: (door: LoftDoor) => void;
  sendCombatTuning: (overrides: Record<string, number>, reset?: boolean) => void;
  saveCombatTuning: () => void;
}

export interface SelfProfileSync {
  avatarId?: AvatarId;
  statusText?: string | null;
  nameColor?: NameColorId;
  avatarCustom?: AvatarCustomization | null;
  username?: string;
}

export function usePlazaSocket(
  user: AuthUser | null,
  initialRoom: RoomId = 'sunbeam-plaza',
  onSelfProfile?: (profile: SelfProfileSync) => void
): PlazaSocketState {
  const onSelfProfileRef = useRef(onSelfProfile);
  onSelfProfileRef.current = onSelfProfile;
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [roomId, setRoomId] = useState<string>(initialRoom);
  const [roomName, setRoomName] = useState('Sunbeam Plaza');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [jukeboxTrack, setJukeboxTrack] = useState<JukeboxTrackId>('off');
  /** Bumps when the server says the friend list changed */
  const [friendsVersion, setFriendsVersion] = useState(0);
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
  const [sketchGuesses, setSketchGuesses] = useState<SketchGuessEvent[]>([]);
  const [tileFlip, setTileFlip] = useState<TileFlipState | null>(null);
  const [combatState, setCombatState] = useState<CombatSnapshotState | null>(null);
  const [combatVfx, setCombatVfx] = useState<CombatVfxEvent[]>([]);
  const [dungeon, setDungeon] = useState<DungeonRunState | null>(null);
  const [combatProgress, setCombatProgress] = useState<CombatProgressionState | null>(null);
  const [deepways, setDeepways] = useState(false);
  const [combatTuningRev, setCombatTuningRev] = useState(0);
  const [clubLounge, setClubLoungeState] = useState<ClubLoungeState | null>(null);
  const serverClubRef = useRef<ClubLoungeState | null>(null);
  const setClubLounge = useCallback((next: ClubLoungeState | null) => {
    serverClubRef.current = next;
    setClubLoungeState(next);
  }, []);
  const [loft, setLoftState] = useState<LoftState | null>(null);
  const [openLofts, setOpenLofts] = useState<OpenLoftEntry[]>([]);
  const serverLoftRef = useRef<LoftState | null>(null);
  const loftRoomRef = useRef<string | null>(null);
  // Registry drives collisions/pathing/hover via getRoomDefinition
  const arenaRoomRef = useRef<string | null>(null);
  const applyLoft = useCallback((roomKey: string | null, next: LoftState | null) => {
    if (loftRoomRef.current && loftRoomRef.current !== roomKey) {
      clearInstanceDecor(loftRoomRef.current);
    }
    loftRoomRef.current = next && roomKey ? roomKey : null;
    if (next && roomKey) setInstanceDecor(roomKey, next.layout);
    setLoftState(next);
  }, []);
  const [pendingTradeInvite, setPendingTradeInvite] = useState<TradeInviteState | null>(null);
  const [pendingClubInvite, setPendingClubInvite] = useState<ClubInviteState | null>(null);
  const clearClubInvite = useCallback(() => setPendingClubInvite(null), []);
  useEffect(() => {
    if (!pendingClubInvite) return;
    const timer = window.setTimeout(clearClubInvite, Math.max(0, pendingClubInvite.expiresAt - serverNow()));
    return () => window.clearTimeout(timer);
  }, [pendingClubInvite, clearClubInvite]);
  const [activeTrade, setActiveTrade] = useState<TradeSessionState | null>(null);
  const [party, setParty] = useState<PartyState | null>(null);
  const [pendingPartyInvite, setPendingPartyInvite] = useState<PartyInviteState | null>(null);
  const [pendingDungeonPrompt, setPendingDungeonPrompt] =
    useState<PartyDungeonPromptState | null>(null);
  const [dungeonPromptDismissed, setDungeonPromptDismissed] = useState(false);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [lastWhisper, setLastWhisper] = useState<ChatMessage | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const currentRoomRef = useRef<string>(initialRoom);

  // Lounge furniture colliders and seats, compiled like a loft's (#191)
  useEffect(() => {
    if (!clubLounge || !roomId.startsWith('club:')) return;
    setInstanceDecor(roomId, clubLounge.layout);
    return () => clearInstanceDecor(roomId);
  }, [roomId, clubLounge]);
  const dungeonStageRef = useRef<string | null>(null);
  const liveCoordsRef = useRef<Map<string, LiveEntityCoord>>(new Map());
  const pingsRef = useRef<WorldPing[]>([]);
  const combatStateRef = useRef<CombatSnapshotState | null>(null);
  const combatVfxRef = useRef<CombatVfxEvent[]>([]);
  const lastSyncedCombatRef = useRef<CombatSnapshotState | null>(null);
  const lastCombatSyncAtRef = useRef(0);
  const combatSyncTimerRef = useRef<number | null>(null);
  const lastVfxSyncAtRef = useRef(0);
  const vfxSyncTimerRef = useRef<number | null>(null);
  const reconcileCounterRef = useRef(0);
  // Enemy push (#223): moves wait until the slide ends, then carry the push seq as an ack
  const pushRef = useRef({ seq: 0, until: 0 });
  const reconnectTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    if (!pendingPartyInvite) return;
    const remaining = pendingPartyInvite.expiresAt - serverNow();
    if (remaining <= 0) {
      setPendingPartyInvite(null);
      return;
    }
    const timer = window.setTimeout(() => setPendingPartyInvite(null), remaining);
    return () => window.clearTimeout(timer);
  }, [pendingPartyInvite]);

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
      setSketchGuesses([]);
      setTileFlip(null);
      if (combatSyncTimerRef.current !== null) {
        window.clearTimeout(combatSyncTimerRef.current);
        combatSyncTimerRef.current = null;
      }
      if (vfxSyncTimerRef.current !== null) {
        window.clearTimeout(vfxSyncTimerRef.current);
        vfxSyncTimerRef.current = null;
      }
      combatStateRef.current = null;
      combatVfxRef.current = [];
      pingsRef.current = [];
      lastSyncedCombatRef.current = null;
      setCombatState(null);
      setCombatVfx([]);
      setDungeon(null);
      dungeonStageRef.current = null;
      setCombatProgress(null);
      setClubLounge(null);
      serverLoftRef.current = null;
      applyLoft(null, null);
      setOpenLofts([]);
      setPendingTradeInvite(null);
      setActiveTrade(null);
      setParty(null);
      setPendingPartyInvite(null);
      setPendingDungeonPrompt(null);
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
            // Release the old run's arena first: applying the new maps first would let that release drop a shared template
            if (arenaRoomRef.current && arenaRoomRef.current !== msg.roomId) clearDungeonArena(arenaRoomRef.current);
            applyMapOverrides(msg.mapOverrides);
            selfIdRef.current = msg.selfId;
            currentRoomRef.current = msg.roomId;
            // A new room session: the server's push seq starts over, so an ack from the old room must not cover it
            pushRef.current = { seq: 0, until: 0 };
            liveCoordsRef.current.clear();
            pingsRef.current = [];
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
            setSketchGuesses([]);
            setTileFlip(msg.tileFlip ?? null);
            if (combatSyncTimerRef.current !== null) {
              window.clearTimeout(combatSyncTimerRef.current);
              combatSyncTimerRef.current = null;
            }
            if (vfxSyncTimerRef.current !== null) {
              window.clearTimeout(vfxSyncTimerRef.current);
              vfxSyncTimerRef.current = null;
            }
            combatStateRef.current = msg.combat ?? null;
            combatVfxRef.current = [];
            lastSyncedCombatRef.current = msg.combat ?? null;
            lastCombatSyncAtRef.current = performance.now();
            setCombatState(msg.combat ?? null);
            setCombatVfx([]);
            dungeonStageRef.current = msg.dungeon ? dungeonStageKey(msg.dungeon) : null;
            arenaRoomRef.current = msg.dungeon?.arenaId ? msg.roomId : null;
            if (msg.dungeon) syncDungeonArena(msg.dungeon);
            setDungeon(msg.dungeon ?? null);
            if (msg.dungeon || msg.roomId.startsWith('dungeon:')) {
              setPendingDungeonPrompt(null);
            }
            setCombatProgress(msg.combatProgress ?? null);
            setDeepways(msg.deepways === true);
            setClubLounge(msg.clubLounge ?? null);
            serverLoftRef.current = msg.loft ?? null;
            applyLoft(msg.roomId, msg.loft ?? null);
            setPendingTradeInvite(null);
            setActiveTrade(null);
            setSelfId(msg.selfId);
            setPlayers(msg.players);
            setChatMessages(msg.chatHistory);
            break;
          case 'rooms_update':
            setRooms(msg.rooms);
            if (msg.openLofts) setOpenLofts(msg.openLofts);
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
          case 'player_pushed': {
            pushRef.current = { seq: msg.seq, until: performance.now() + msg.durMs };
            const id = selfIdRef.current;
            const live = id ? liveCoordsRef.current.get(id) : undefined;
            if (live) live.push = { x: msg.x, y: msg.y, durMs: msg.durMs, seq: msg.seq };
            break;
          }
          case 'player_avatar':
            patchPlayer(msg.id, { avatarId: msg.avatarId, avatarCustom: null });
            if (msg.id === selfIdRef.current) {
              onSelfProfileRef.current?.({ avatarId: msg.avatarId, avatarCustom: null });
            }
            break;
          case 'player_profile':
            patchPlayer(msg.id, {
              statusText: msg.statusText,
              nameColor: msg.nameColor,
              ...(msg.avatarCustom !== undefined ? { avatarCustom: msg.avatarCustom } : {}),
              ...(msg.username ? { username: msg.username } : {}),
            });
            if (msg.id === selfIdRef.current) {
              onSelfProfileRef.current?.({
                statusText: msg.statusText,
                nameColor: msg.nameColor,
                avatarCustom: msg.avatarCustom,
                username: msg.username,
              });
            }
            break;
          case 'chat':
            soundEngine.playChatPop(msg.message.playerId === selfIdRef.current);
            setChatMessages((prev) => [...prev.slice(-49), msg.message]);
            if (msg.message.scope === 'whisper') {
              // No speech bubble: a bubble reads as public speech
              if (msg.message.playerId !== selfIdRef.current) setLastWhisper(msg.message);
              break;
            }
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
          case 'ping': {
            const now = serverNow();
            pingsRef.current = [
              ...pingsRef.current.filter((p) => p.fromId !== msg.ping.fromId && p.expiresAt > now),
              msg.ping,
            ];
            break;
          }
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
            if (msg.sketch.status !== 'drawing') {
              setSketchSecret(null);
              setSketchGuesses([]);
            }
            break;
          case 'sketch_guess':
            sketchGuessSeq += 1;
            setSketchGuesses((prev) => [
              ...prev.slice(-(SKETCH_GUESS_FEED_MAX - 1)),
              { id: sketchGuessSeq, playerId: msg.playerId, username: msg.username, text: msg.text },
            ]);
            break;
          case 'sketch_stroke':
            setSketch((prev) =>
              prev && prev.propId === msg.propId
                ? { ...prev, strokes: [...prev.strokes, msg.stroke] }
                : prev
            );
            break;
          case 'friends_changed':
            setFriendsVersion((v) => v + 1);
            break;
          case 'club_invite':
            soundEngine.playJoinChime();
            setPendingClubInvite(msg.invite);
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
          case 'combat_state': {
            combatStateRef.current = msg.state;
            noteServerTime(msg.state.serverNow);
            const perfNow = performance.now();
            const urgent = shouldFlushCombatHud(
              lastSyncedCombatRef.current,
              msg.state,
              selfIdRef.current
            );
            const elapsed = perfNow - lastCombatSyncAtRef.current;
            if (urgent || elapsed >= COMBAT_HUD_SYNC_INTERVAL_MS) {
              if (combatSyncTimerRef.current !== null) {
                window.clearTimeout(combatSyncTimerRef.current);
                combatSyncTimerRef.current = null;
              }
              lastCombatSyncAtRef.current = perfNow;
              lastSyncedCombatRef.current = msg.state;
              setCombatState(msg.state);
            } else if (combatSyncTimerRef.current === null) {
              combatSyncTimerRef.current = window.setTimeout(() => {
                combatSyncTimerRef.current = null;
                if (cancelled) return;
                const latest = combatStateRef.current;
                lastCombatSyncAtRef.current = performance.now();
                lastSyncedCombatRef.current = latest;
                setCombatState(latest);
              }, Math.max(16, COMBAT_HUD_SYNC_INTERVAL_MS - elapsed));
            }
            break;
          }
          case 'combat_vfx': {
            if (msg.events.length === 0) break;
            const now = serverNow();
            const cutoff = now - 1200;
            let hasParry = false;
            let hasShieldBreak = false;
            let hasShieldBump = false;
            let hasShieldBlock = false;
            let hasExplosion = false;
            let explosionCharged = false;
            let hasFreeze = false;
            let hasDodge = false;
            let hasHeal = false;
            let hasHeartPickup = false;
            let hasCrystalPickup = false;
            let hasDamage = false;
            let damageHeavy = false;
            let glaiveZone: 'blade' | 'haft' | null = null;
            let hasBreath = false;
            let castEvent: CombatVfxEvent | null = null;

            const incoming: CombatVfxEvent[] = [];
            for (const ev of msg.events) {
              incoming.push({ ...ev, timestamp: now });
              if (ev.kind === 'parry') {
                hasParry = true;
              } else if (ev.kind === 'shield_break') {
                hasShieldBreak = true;
              } else if (ev.kind === 'shield_bump') {
                hasShieldBump = true;
              } else if (ev.kind === 'shield_block') {
                hasShieldBlock = true;
              } else if (ev.kind === 'freeze' || ev.visual === 'blizzard-orb-blast') {
                hasFreeze = true;
              } else if (ev.kind === 'explosion') {
                hasExplosion = true;
                if (ev.isCrit || (ev.radius ?? 0) >= 140 || ev.visual?.includes('charge')) {
                  explosionCharged = true;
                }
              } else if (ev.kind === 'dodge') {
                hasDodge = true;
              } else if (ev.kind === 'heal' || ev.kind === 'revive') {
                hasHeal = true;
              } else if (ev.kind === 'pickup') {
                if (
                  ev.visual === 'heart' ||
                  ev.label?.includes('♥') ||
                  ev.color === '#fb7185' ||
                  ev.color === '#f43f5e'
                ) {
                  hasHeartPickup = true;
                } else {
                  hasCrystalPickup = true;
                }
              } else if (ev.kind === 'damage') {
                hasDamage = true;
                if (ev.zone && glaiveZone !== 'blade') glaiveZone = ev.zone;
                if (ev.isCrit || ev.comboStep === 3 || (ev.value ?? 0) >= 38) {
                  damageHeavy = true;
                }
              } else if (ev.kind === 'cast' && ev.visual === 'cindermaw-breath') {
                hasBreath = true;
              } else if (ev.kind === 'cast' && !castEvent) {
                const isLocalCastEcho = Boolean(
                  ev.castNonce && ev.casterId && ev.casterId === selfIdRef.current
                );
                if (!isLocalCastEcho) {
                  castEvent = ev;
                }
              }
            }

            if (hasBreath) soundEngine.playHammerSwing('breath');
            if (hasParry) soundEngine.playParryClang();
            if (hasShieldBreak) soundEngine.playShieldShatter();
            if (hasShieldBump) soundEngine.playShieldBump();
            if (hasShieldBlock) soundEngine.playShieldClang();
            if (hasExplosion) soundEngine.playBombBoom(explosionCharged);
            if (hasFreeze) soundEngine.playFreezeShatter();
            if (hasDodge) soundEngine.playDodgeWhoosh();
            if (hasHeal) soundEngine.playCombatHeal();
            if (hasHeartPickup) soundEngine.playHeartPickup();
            if (hasCrystalPickup) soundEngine.playCrystalPickup();
            if (glaiveZone) soundEngine.playGlaiveHit(glaiveZone, damageHeavy);
            else if (hasDamage) soundEngine.playImpactCrunch(damageHeavy);
            if (castEvent) {
              const vis = castEvent.visual ?? '';
              if (WEAPON_ABILITIES[vis]) {
                // weapon ability chimes are played by combatJuice
              } else if (vis.startsWith('glaive-')) {
                soundEngine.playGlaiveSwing(
                  vis === 'glaive-shove' ? 'shove' : vis === 'glaive-dash' ? 'dash' : ((castEvent.comboStep ?? 1) as 1 | 2 | 3)
                );
              } else if (vis.startsWith('hammer-')) {
                soundEngine.playHammerSwing(
                  vis === 'hammer-ram' ? 'ram' : vis.startsWith('hammer-charge') ? 'fissure' : castEvent.comboStep === 2 ? 2 : 1
                );
              } else if (vis.startsWith('axe-')) {
                soundEngine.playAxeCleave(vis === 'axe-charge' ? 3 : castEvent.comboStep === 2 ? 2 : 1);
              } else if (vis === 'frost-bolt' || vis === 'staff-charge') {
                soundEngine.playStaffCast(vis === 'staff-charge');
              } else if (vis.includes('charge')) {
                soundEngine.playChargeRelease();
              } else if (vis.includes('bomb')) {
                soundEngine.playBombPlant();
              } else if (
                vis.includes('blaster') ||
                vis.includes('bolt') ||
                vis.includes('comet') ||
                vis.includes('star')
              ) {
                soundEngine.playBlasterPew(Boolean(castEvent.isCrit));
              } else if (vis.includes('sword') || vis.includes('slash') || castEvent.comboStep) {
                soundEngine.playSwordSlash(castEvent.comboStep ?? 1);
              } else if (vis.includes('shield') || vis.includes('parry')) {
                soundEngine.playShieldClang();
              }
            }

            const nextVfx = [
              ...combatVfxRef.current.filter((e) => e.timestamp > cutoff),
              ...incoming,
            ].slice(-48);
            combatVfxRef.current = nextVfx;

            const perfNow = performance.now();
            const vfxElapsed = perfNow - lastVfxSyncAtRef.current;
            if (vfxElapsed >= COMBAT_HUD_SYNC_INTERVAL_MS) {
              if (vfxSyncTimerRef.current !== null) {
                window.clearTimeout(vfxSyncTimerRef.current);
                vfxSyncTimerRef.current = null;
              }
              lastVfxSyncAtRef.current = perfNow;
              setCombatVfx(nextVfx);
            } else if (vfxSyncTimerRef.current === null) {
              vfxSyncTimerRef.current = window.setTimeout(() => {
                vfxSyncTimerRef.current = null;
                if (cancelled) return;
                lastVfxSyncAtRef.current = performance.now();
                setCombatVfx(combatVfxRef.current);
              }, Math.max(16, COMBAT_HUD_SYNC_INTERVAL_MS - vfxElapsed));
            }
            break;
          }
          case 'dungeon_state': {
            const stageKey = dungeonStageKey(msg.dungeon);
            const stageChanged = dungeonStageRef.current !== stageKey;
            if (msg.dungeon.outcome === 'VICTORY' && stageChanged) {
              soundEngine.playCelebrationChime();
            }
            dungeonStageRef.current = stageKey;
            syncDungeonArena(msg.dungeon);
            setDungeon(msg.dungeon);
            if (stageChanged && combatStateRef.current) {
              if (combatSyncTimerRef.current !== null) {
                window.clearTimeout(combatSyncTimerRef.current);
                combatSyncTimerRef.current = null;
              }
              lastCombatSyncAtRef.current = performance.now();
              lastSyncedCombatRef.current = combatStateRef.current;
              setCombatState(combatStateRef.current);
            }
            break;
          }
          case 'combat_progress':
            setCombatProgress(msg.progress);
            break;
          case 'combat_tuning':
            // Server copy is authoritative: defaults + its overrides
            resetTuning();
            applyTuningOverrides(msg.overrides);
            setCombatTuningRev((n) => n + 1);
            break;
          case 'club_lounge_state':
            setClubLounge(msg.lounge);
            break;
          case 'map_update':
            applyMapOverrides([msg.map]);
            break;
          case 'loft_state':
            serverLoftRef.current = msg.loft;
            applyLoft(currentRoomRef.current, msg.loft);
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
          case 'party_state':
            setParty(msg.party);
            if (!msg.party) setPendingDungeonPrompt(null);
            break;
          case 'party_invite':
            soundEngine.playJoinChime();
            setPendingPartyInvite(msg.invite);
            break;
          case 'party_invite_cleared':
            setPendingPartyInvite((prev) => (prev?.partyId === msg.partyId ? null : prev));
            break;
          case 'party_dungeon_prompt':
            soundEngine.playJoinChime();
            setPendingDungeonPrompt(msg.prompt);
            setDungeonPromptDismissed(false);
            break;
          case 'party_dungeon_cleared':
            setPendingDungeonPrompt((prev) =>
              prev?.instanceId === msg.instanceId ? null : prev
            );
            break;
          case 'admin_result':
            // Full text (dump_state JSON) goes to the console; the toast shows the start
            console.info('[admin]', msg.text);
            showToast(msg.text.length > 80 ? `${msg.text.slice(0, 80)}…` : msg.text);
            break;
          case 'error':
            // Roll back an optimistic loft / lounge edit the server refused
            if (serverLoftRef.current && loftRoomRef.current) {
              applyLoft(loftRoomRef.current, serverLoftRef.current);
            }
            setClubLoungeState(serverClubRef.current);
            showToast(msg.message);
            break;
        }
      });

      ws.addEventListener('close', (ev) => {
        if (cancelled) return;
        wsRef.current = null;
        // Another tab took over this account: reconnecting would kick it back
        if (ev.code === WS_CLOSE_REPLACED) {
          setStatus('replaced');
          return;
        }
        // Session revoked: reload to the signed-out landing page
        if (ev.code === WS_CLOSE_SIGNED_OUT) {
          window.location.reload();
          return;
        }
        setStatus('reconnecting');
        reconnectTimerRef.current = window.setTimeout(() => connect(true), 1800);
      });
    };

    connect(false);

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (combatSyncTimerRef.current !== null) {
        window.clearTimeout(combatSyncTimerRef.current);
        combatSyncTimerRef.current = null;
      }
      if (vfxSyncTimerRef.current !== null) {
        window.clearTimeout(vfxSyncTimerRef.current);
        vfxSyncTimerRef.current = null;
      }
      wsRef.current?.close();
      wsRef.current = null;
      soundEngine.setJukeboxTrack('off');
    };
  }, [user?.id, showToast, applyLoft, setClubLounge]);

  const actions = useMemo(() => {
    const send = (payload: ClientMessage) => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    };
    return {
      sendMove: (x: number, y: number, facing: Direction, seated = false) => {
        const push = pushRef.current;
        if (performance.now() < push.until) return;
        // A push the canvas has not applied yet: this position predates it
        const selfId = selfIdRef.current;
        if (selfId && liveCoordsRef.current.get(selfId)?.push) return;
        send({ type: 'move', x, y, facing, seated, ...(push.seq > 0 ? { pushAck: push.seq } : {}) });
      },
      sendChat: (text: string, scope: ChatScope = 'room') => {
        const trimmed = text.trim();
        if (trimmed) send({ type: 'chat', text: trimmed.slice(0, 160), scope });
      },
      sendWhisper: (targetName: string, text: string) =>
        send({ type: 'whisper', targetName, text: text.slice(0, 160) }),
      sendEmote: (emote: EmoteId) => send({ type: 'emote', emote }),
      sendPing: (x: number, y: number, kind?: 'alert' | 'enemy', targetId?: string) =>
        send({
          type: 'ping',
          x,
          y,
          ...(kind ? { kind } : {}),
          ...(targetId ? { targetId } : {}),
        }),
      sendAvatar: (avatarId: AvatarId) => send({ type: 'avatar', avatarId }),
      sendProfile: (patch: {
        statusText?: string;
        nameColor?: NameColorId;
        avatarCustom?: AvatarCustomization | null;
        username?: string;
      }) => send({ type: 'profile', ...patch }),
      switchRoom: (targetRoomId: RoomId, spawn?: { x: number; y: number }) =>
        send({ type: 'switch_room', roomId: targetRoomId, spawnX: spawn?.x, spawnY: spawn?.y }),
      sendJukebox: (track: JukeboxTrackId) => send({ type: 'jukebox', track }),
      sendArcadeStart: (gameId: ArcadeGameId) => send({ type: 'arcade_start', gameId }),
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
      inviteToParty: (target: { targetId?: string; targetName?: string }) =>
        send({
          type: 'party_invite',
          ...(target.targetId ? { targetId: target.targetId } : {}),
          ...(target.targetName ? { targetName: target.targetName } : {}),
        }),
      respondPartyInvite: (partyId: string, accept: boolean) => {
        setPendingPartyInvite((prev) => (prev?.partyId === partyId ? null : prev));
        send({ type: 'party_respond', partyId, accept });
      },
      leaveParty: () => send({ type: 'party_leave' }),
      kickFromParty: (targetId: string) => send({ type: 'party_kick', targetId }),
      promotePartyLeader: (targetId: string) => send({ type: 'party_promote', targetId }),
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
      sendSketchGuess: (propId: string, text: string) => send({ type: 'sketch_guess', propId, text }),
      startTileFlip: (propId: string) => send({ type: 'tile_flip_start', propId }),
      attackPrimary: (aimX: number, aimY: number, castNonce?: string) =>
        send({ type: 'combat_attack', aimX, aimY, ...(castNonce ? { castNonce } : {}) }),
      startCharge: (aimX: number, aimY: number) =>
        send({ type: 'combat_charge_start', aimX, aimY }),
      releaseCharge: (aimX: number, aimY: number, castNonce?: string) =>
        send({ type: 'combat_charge_release', aimX, aimY, ...(castNonce ? { castNonce } : {}) }),
      cancelCharge: () => send({ type: 'combat_charge_cancel' }),
      setShield: (active: boolean, aimX?: number, aimY?: number) =>
        send({
          type: 'combat_shield',
          active,
          ...(aimX !== undefined ? { aimX } : {}),
          ...(aimY !== undefined ? { aimY } : {}),
        }),
      dodgeRoll: (dirX: number, dirY: number) => send({ type: 'combat_dodge', dirX, dirY }),
      cheerRevive: (targetId: string) => send({ type: 'combat_cheer_revive', targetId }),
      reviveChannel: (targetId: string | null) => send({ type: 'dungeon_revive_channel', targetId }),
      skipIntro: () => send({ type: 'dungeon_skip_intro' }),
      buyRunBuff: (buffId: RunBuffId) => send({ type: 'dungeon_buy_buff', buffId }),
      takeShrineBuff: (buffId: RunBuffId) => send({ type: 'dungeon_shrine_take', buffId }),
      adminCommand: (cmd: DungeonAdminCmd, arg?: string) =>
        send({ type: 'dungeon_admin_cmd', cmd, ...(arg ? { arg } : {}) }),
      dungeonPostAction: (action: 'again' | 'replay') => send({ type: 'dungeon_post_action', action }),
      switchStance: (stance: StanceId) => send({ type: 'combat_stance', stance }),
      castWeaponAbility: (slot: AbilitySlot, aimX: number, aimY: number, castNonce?: string) =>
        send({ type: 'combat_ability', slot, aimX, aimY, ...(castNonce ? { castNonce } : {}) }),
      setCombatBuild: (build: CombatBuild) =>
        send({ type: 'combat_set_build', weapons: build.weapons, abilities: build.abilities }),
      equipCombatGear: (slot: GearSlot, gearId: string) =>
        send({ type: 'combat_equip', slot, gearId }),
      openDeepways: () => send({ type: 'deepways_open' }),
      enterDeepway: (keywords: string[]) => send({ type: 'deepways_enter', keywords }),
      enterDungeon: (dungeonId: DungeonId, difficulty?: DifficultyId) =>
        send({
          type: 'dungeon_enter',
          dungeonId,
          ...(difficulty ? { difficulty } : {}),
        }),
      // The prompt stays until the server confirms (welcome or party_dungeon_cleared), so a refused join can retry
      joinPartyDungeon: (instanceId: string) => send({ type: 'dungeon_join_party', instanceId }),
      dismissDungeonPrompt: () => setDungeonPromptDismissed(true),
      leaveDungeon: () => send({ type: 'dungeon_leave' }),
      restAtDungeonCampfire: () => send({ type: 'dungeon_campfire_rest' }),
      selectCombatTitle: (title: string | null) =>
        send({ type: 'combat_select_title', title }),
      enterClubLounge: (clubId: string) =>
        send({ type: 'club_enter_lounge', clubId }),
      leaveClubLounge: () => send({ type: 'club_leave_lounge' }),
      setClubLayout: (layout: ClubGridItem[]) => {
        const current = serverClubRef.current;
        if (current) setClubLoungeState({ ...current, layout });
        send({ type: 'club_set_layout', layout });
      },
      enterLoft: (ownerId: string) => send({ type: 'loft_enter', ownerId }),
      setLoftLayout: (layout: LoftLayoutItem[]) => {
        const room = loftRoomRef.current;
        const current = serverLoftRef.current;
        if (room && current) applyLoft(room, { ...current, layout });
        send({ type: 'loft_set_layout', layout });
      },
      setLoftDoor: (door: LoftDoor) => send({ type: 'loft_set_door', door }),
      sendCombatTuning: (overrides: Record<string, number>, reset = false) =>
        send({ type: 'dev_combat_tuning', overrides, ...(reset ? { reset } : {}) }),
      saveCombatTuning: () => send({ type: 'dev_combat_tuning_save' }),
    };
  }, [applyLoft]);

  return {
    status,
    friendsVersion,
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
    sketchGuesses,
    tileFlip,
    combatState,
    combatStateRef,
    combatVfx,
    combatVfxRef,
    dungeon,
    combatProgress,
    deepways,
    combatTuningRev,
    clubLounge,
    loft,
    openLofts,
    pendingTradeInvite,
    pendingClubInvite,
    clearClubInvite,
    activeTrade,
    party,
    pendingPartyInvite,
    pendingDungeonPrompt,
    dungeonPromptDismissed,
    selfId,
    players,
    liveCoordsRef,
    pingsRef,
    chatMessages,
    lastWhisper,
    toast,
    showToast,
    ...actions,
  };
}
