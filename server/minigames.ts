import { COMBAT_TUNING } from '../shared/combatTuning.js';
import {
  DUEL_ELEMENTS,
  SKETCH_DRAW_REWARD,
  SKETCH_GUESS_REWARD,
  SKETCH_HINT_AT_MS,
  SKETCH_MAX_PLAYERS,
  SKETCH_REVEAL_MS,
  SKETCH_ROUND_MS,
  SKETCH_WORDS,
  TABLETOP_PARTICIPATION_REWARD,
  TABLETOP_TURN_MS,
  TABLETOP_WIN_REWARD,
  TILE_FLIP_DURATION_MS,
  TILE_FLIP_PARTICIPANT_REWARD,
  TILE_FLIP_TILE_RADIUS,
  TILE_FLIP_WIN_REWARD,
  checkConnect4Winner,
  createConnect4Board,
  createFountainTilePads,
  dropConnect4Disc,
  maskSketchWord,
  matchesSketchGuess,
  pickConnect4BotMove,
  resolveElementDuel,
  type DuelElement,
  type SketchSessionState,
  type SketchStrokeSegment,
  type TabletopGameId,
  type TabletopSessionState,
  type TileFlipPad,
  type TileFlipState,
} from '../shared/minigames.js';
import type { ServerMessage } from '../shared/protocol.js';
import type { InteractiveProp, RoomId } from '../shared/world.js';

export interface MinigameControllerOptions {
  roomId: RoomId;
  getProp: (propId: string) => InteractiveProp | undefined;
  sendToClient: (connectionId: string, payload: ServerMessage) => void;
  broadcast: (payload: ServerMessage) => void;
  onRewardUser: (userId: string, baseSunbeams: number, toast: string) => void;
}

interface InternalTabletop {
  state: TabletopSessionState;
  seatUserIds: [string | null, string | null];
  duelPicks: [DuelElement | null, DuelElement | null];
  turnTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
}

interface InternalSketch {
  state: SketchSessionState;
  playerUserIds: Map<string, string>;
  secretWord: string | null;
  lastWord: string | null;
  /** Unused prompts for this session; refilled when empty (#192) */
  wordBag: string[];
  /** players[] index of the last drawer; -1 before the first round */
  drawerIdx: number;
  /** Letter indexes shown in wordHint this round */
  revealed: number[];
  /** Round timeout while drawing; queued next round during round_end */
  roundTimer: ReturnType<typeof setTimeout> | null;
  hintTimer: ReturnType<typeof setTimeout> | null;
}

interface InternalTileFlip {
  state: TileFlipState;
  scoreUserIds: Map<string, string>;
  refreshInterval: ReturnType<typeof setInterval> | null;
  endTimer: ReturnType<typeof setTimeout> | null;
}

const MAX_SKETCH_STROKES = 400;

/** Pops the next prompt from a per-session shuffle bag; no repeats until every prompt was used. */
export function drawSketchWord(
  bag: string[],
  lastWord: string | null,
  words: readonly string[] = SKETCH_WORDS,
  rng: () => number = Math.random
): string {
  if (bag.length === 0) {
    bag.push(...words);
    for (let i = bag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [bag[i], bag[j]] = [bag[j]!, bag[i]!];
    }
    // Avoid a back-to-back repeat across the refill boundary
    if (bag.length > 1 && bag[bag.length - 1] === lastWord) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1]!, bag[0]!];
  }
  return bag.pop()!;
}
const BOT_MOVE_DELAY_MS = 450;
const TILE_FLIP_REFRESH_MS = 2400;
const TILE_FLIP_HIT_RADIUS = TILE_FLIP_TILE_RADIUS + 14;

function randomDuelElement(): DuelElement {
  return DUEL_ELEMENTS[Math.floor(Math.random() * DUEL_ELEMENTS.length)]!;
}

function cloneTabletopState(state: TabletopSessionState): TabletopSessionState {
  return {
    ...state,
    seats: [
      state.seats[0] ? { ...state.seats[0] } : null,
      state.seats[1] ? { ...state.seats[1] } : null,
    ],
    ...(state.board ? { board: [...state.board] } : {}),
    ...(state.duelScores ? { duelScores: [state.duelScores[0], state.duelScores[1]] } : {}),
    ...(state.duelLocked ? { duelLocked: [state.duelLocked[0], state.duelLocked[1]] } : {}),
    ...(state.duelLastReveal !== undefined
      ? {
          duelLastReveal: state.duelLastReveal
            ? {
                round: state.duelLastReveal.round,
                picks: [state.duelLastReveal.picks[0], state.duelLastReveal.picks[1]],
                winner: state.duelLastReveal.winner,
              }
            : null,
        }
      : {}),
  };
}

function cloneSketchState(state: SketchSessionState): SketchSessionState {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p })),
    strokes: state.strokes.map((s) => ({ ...s })),
  };
}

function cloneTileFlipState(state: TileFlipState): TileFlipState {
  return {
    ...state,
    tiles: state.tiles.map((t) => ({ ...t })),
    scores: state.scores.map((s) => ({ ...s })),
  };
}

export class RoomMinigameController {
  readonly roomId: RoomId;
  private getProp: (propId: string) => InteractiveProp | undefined;
  private sendToClient: (connectionId: string, payload: ServerMessage) => void;
  private broadcast: (payload: ServerMessage) => void;
  private onRewardUser: (userId: string, baseSunbeams: number, toast: string) => void;
  // shortcut: per room, not per user across rooms; fine while one room has tabletops
  private lastBotRewardAt = new Map<string, number>();

  private tabletops = new Map<string, InternalTabletop>();
  private sketch: InternalSketch | null = null;
  private tileFlip: InternalTileFlip | null = null;

  constructor(options: MinigameControllerOptions) {
    this.roomId = options.roomId;
    this.getProp = options.getProp;
    this.sendToClient = options.sendToClient;
    this.broadcast = options.broadcast;
    this.onRewardUser = options.onRewardUser;
  }

  getTabletops(): TabletopSessionState[] {
    return Array.from(this.tabletops.values(), (t) => cloneTabletopState(t.state));
  }

  getSketch(): SketchSessionState | null {
    return this.sketch ? cloneSketchState(this.sketch.state) : null;
  }

  getTileFlip(): TileFlipState | null {
    return this.tileFlip ? cloneTileFlipState(this.tileFlip.state) : null;
  }

  handleDisconnect(connId: string): void {
    this.leaveTabletop(connId);
    this.leaveSketch(connId);
  }

  stopAllTimers(): void {
    for (const session of this.tabletops.values()) {
      this.clearTabletopTimers(session);
    }
    this.tabletops.clear();

    this.clearSketchTimers();

    if (this.tileFlip) {
      if (this.tileFlip.refreshInterval) {
        clearInterval(this.tileFlip.refreshInterval);
        this.tileFlip.refreshInterval = null;
      }
      if (this.tileFlip.endTimer) {
        clearTimeout(this.tileFlip.endTimer);
        this.tileFlip.endTimer = null;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Café Tabletops (Connect 4 & 3-Element Card Duel)
  // ---------------------------------------------------------------------------

  joinTabletop(connId: string, userId: string, username: string, propId: string): void {
    const prop = this.getProp(propId);
    if (!prop || prop.kind !== 'tabletop') return;

    const gameId: TabletopGameId = prop.tabletopGame ?? 'connect4';

    // Leave any other tabletop this connection is seated at
    for (const otherPropId of Array.from(this.tabletops.keys())) {
      if (otherPropId !== propId) {
        const other = this.tabletops.get(otherPropId);
        if (
          other &&
          (other.state.seats[0]?.connectionId === connId ||
            other.state.seats[1]?.connectionId === connId)
        ) {
          this.leaveTabletop(connId, otherPropId);
        }
      }
    }

    let session = this.tabletops.get(propId);
    if (session && session.state.status === 'finished') {
      this.clearTabletopTimers(session);
      this.tabletops.delete(propId);
      session = undefined;
    }

    if (!session) {
      session = {
        state: {
          propId,
          gameId,
          seats: [{ connectionId: connId, username }, null],
          status: 'waiting',
          turnIndex: 0,
          turnEndsAt: 0,
          winnerIndex: null,
        },
        seatUserIds: [userId, null],
        duelPicks: [null, null],
        turnTimer: null,
        botTimer: null,
      };
      this.tabletops.set(propId, session);
      this.broadcastTabletops();
      return;
    }

    // Already seated at this table
    if (
      session.state.seats[0]?.connectionId === connId ||
      session.state.seats[1]?.connectionId === connId
    ) {
      this.broadcastTabletops();
      return;
    }

    if (session.state.seats[0] === null) {
      session.state.seats[0] = { connectionId: connId, username };
      session.seatUserIds[0] = userId;
    } else if (session.state.seats[1] === null) {
      session.state.seats[1] = { connectionId: connId, username };
      session.seatUserIds[1] = userId;
    } else {
      this.sendToClient(connId, { type: 'error', message: 'Table is full.' });
      return;
    }

    if (
      session.state.status === 'waiting' &&
      session.state.seats[0] !== null &&
      session.state.seats[1] !== null
    ) {
      this.startTabletopMatch(session);
    }

    this.broadcastTabletops();
  }

  addBot(connId: string, propId: string): void {
    const session = this.tabletops.get(propId);
    if (!session || session.state.status !== 'waiting') return;
    if (!session.state.seats[0] || session.state.seats[1] !== null) return;
    if (session.state.seats[0].connectionId !== connId) return;

    session.state.seats[1] = {
      connectionId: 'bot-cafe',
      username: 'Café Bot',
      isBot: true,
    };
    session.seatUserIds[1] = null;
    this.startTabletopMatch(session);
    this.broadcastTabletops();
  }

  leaveTabletop(connId: string, propId?: string): void {
    const targetIds = propId ? [propId] : Array.from(this.tabletops.keys());
    let changed = false;

    for (const id of targetIds) {
      const session = this.tabletops.get(id);
      if (!session) continue;

      const seatIdx: 0 | 1 | -1 =
        session.state.seats[0]?.connectionId === connId
          ? 0
          : session.state.seats[1]?.connectionId === connId
            ? 1
            : -1;
      if (seatIdx === -1) continue;

      changed = true;
      const otherIdx: 0 | 1 = seatIdx === 0 ? 1 : 0;
      const otherSeat = session.state.seats[otherIdx];
      this.clearTabletopTimers(session);

      if (session.state.status === 'playing') {
        if (otherSeat && !otherSeat.isBot) {
          session.state.seats[seatIdx] = null;
          session.seatUserIds[seatIdx] = null;
          session.state.status = 'finished';
          session.state.winnerIndex = otherIdx;
          session.state.turnEndsAt = 0;

          const winnerUserId = session.seatUserIds[otherIdx];
          if (winnerUserId) {
            const gameLabel =
              session.state.gameId === 'connect4' ? 'Connect 4' : 'Element Duel';
            this.onRewardUser(winnerUserId, TABLETOP_WIN_REWARD, `🏆 Won ${gameLabel}!`);
          }
        } else {
          this.tabletops.delete(id);
        }
      } else {
        session.state.seats[seatIdx] = null;
        session.seatUserIds[seatIdx] = null;

        if (!otherSeat || otherSeat.isBot) {
          this.tabletops.delete(id);
        } else if (session.state.status === 'waiting' && seatIdx === 0) {
          // Shift waiting player to seat 0 so addBot stays available
          session.state.seats[0] = otherSeat;
          session.seatUserIds[0] = session.seatUserIds[1];
          session.state.seats[1] = null;
          session.seatUserIds[1] = null;
        }
      }
    }

    if (changed) {
      this.broadcastTabletops();
    }
  }

  handleMove(
    connId: string,
    propId: string,
    move: { col?: number; element?: DuelElement }
  ): void {
    const session = this.tabletops.get(propId);
    if (!session || session.state.status !== 'playing') return;

    const seatIdx: 0 | 1 | -1 =
      session.state.seats[0]?.connectionId === connId
        ? 0
        : session.state.seats[1]?.connectionId === connId
          ? 1
          : -1;
    if (seatIdx === -1) return;

    if (session.state.gameId === 'connect4') {
      if (session.state.turnIndex !== seatIdx) return;
      if (typeof move.col !== 'number' || !session.state.board) return;
      this.applyConnect4Move(session, seatIdx, move.col);
      return;
    }

    // Card Duel
    if (!move.element || !DUEL_ELEMENTS.includes(move.element)) return;
    if (!session.state.duelLocked || session.state.duelLocked[seatIdx]) return;

    session.duelPicks[seatIdx] = move.element;
    session.state.duelLocked[seatIdx] = true;

    const otherIdx: 0 | 1 = seatIdx === 0 ? 1 : 0;
    if (session.state.seats[otherIdx]?.isBot && !session.state.duelLocked[otherIdx]) {
      session.duelPicks[otherIdx] = randomDuelElement();
      session.state.duelLocked[otherIdx] = true;
    }

    if (session.state.duelLocked[0] && session.state.duelLocked[1]) {
      this.resolveCardDuelRound(session);
    } else {
      this.broadcastTabletops();
    }
  }

  private clearTabletopTimers(session: InternalTabletop): void {
    if (session.turnTimer) {
      clearTimeout(session.turnTimer);
      session.turnTimer = null;
    }
    if (session.botTimer) {
      clearTimeout(session.botTimer);
      session.botTimer = null;
    }
  }

  private startTabletopMatch(session: InternalTabletop): void {
    this.clearTabletopTimers(session);
    session.state.status = 'playing';
    session.state.turnIndex = 0;
    session.state.winnerIndex = null;
    session.duelPicks = [null, null];

    if (session.state.gameId === 'connect4') {
      session.state.board = createConnect4Board();
      delete session.state.duelRound;
      delete session.state.duelScores;
      delete session.state.duelLocked;
      delete session.state.duelLastReveal;
    } else {
      delete session.state.board;
      session.state.duelRound = 1;
      session.state.duelScores = [0, 0];
      session.state.duelLocked = [false, false];
      session.state.duelLastReveal = null;
    }

    this.resetTabletopTurnTimer(session);
  }

  private resetTabletopTurnTimer(session: InternalTabletop): void {
    if (session.turnTimer) {
      clearTimeout(session.turnTimer);
      session.turnTimer = null;
    }
    session.state.turnEndsAt = Date.now() + TABLETOP_TURN_MS;
    const propId = session.state.propId;
    session.turnTimer = setTimeout(() => {
      this.handleTabletopTurnTimeout(propId);
    }, TABLETOP_TURN_MS);
  }

  private handleTabletopTurnTimeout(propId: string): void {
    const session = this.tabletops.get(propId);
    if (!session || session.state.status !== 'playing') return;
    session.turnTimer = null;

    if (session.state.gameId === 'connect4') {
      if (!session.state.board) return;
      const turnIdx = session.state.turnIndex;
      const botCol = pickConnect4BotMove(session.state.board, turnIdx === 0 ? 1 : 2);
      if (botCol >= 0) {
        this.applyConnect4Move(session, turnIdx, botCol);
      } else {
        this.finishTabletopMatch(session, -1);
      }
      return;
    }

    // Card Duel: auto-pick random element for any unlocked seat so matches never stall
    if (!session.state.duelLocked) {
      session.state.duelLocked = [false, false];
    }
    for (const idx of [0, 1] as const) {
      if (!session.state.duelLocked[idx]) {
        session.duelPicks[idx] = randomDuelElement();
        session.state.duelLocked[idx] = true;
      }
    }
    this.resolveCardDuelRound(session);
  }

  private applyConnect4Move(session: InternalTabletop, seatIdx: 0 | 1, col: number): void {
    const board = session.state.board;
    if (!board) return;
    const playerNum: 1 | 2 = seatIdx === 0 ? 1 : 2;
    const placedRow = dropConnect4Disc(board, col, playerNum);
    if (placedRow === -1) return;

    this.clearTabletopTimers(session);

    const outcome = checkConnect4Winner(board);
    if (outcome === 1 || outcome === 2) {
      this.finishTabletopMatch(session, outcome === 1 ? 0 : 1);
      return;
    }
    if (outcome === -1) {
      this.finishTabletopMatch(session, -1);
      return;
    }

    const nextTurn: 0 | 1 = seatIdx === 0 ? 1 : 0;
    session.state.turnIndex = nextTurn;
    this.resetTabletopTurnTimer(session);
    this.broadcastTabletops();

    if (session.state.seats[nextTurn]?.isBot) {
      const propId = session.state.propId;
      session.botTimer = setTimeout(() => {
        const current = this.tabletops.get(propId);
        if (!current || current.state.status !== 'playing' || current.state.turnIndex !== nextTurn) {
          return;
        }
        current.botTimer = null;
        if (!current.state.board) return;
        const botCol = pickConnect4BotMove(current.state.board, nextTurn === 0 ? 1 : 2);
        if (botCol >= 0) {
          this.applyConnect4Move(current, nextTurn, botCol);
        }
      }, BOT_MOVE_DELAY_MS);
    }
  }

  private resolveCardDuelRound(session: InternalTabletop): void {
    this.clearTabletopTimers(session);
    const pick0 = session.duelPicks[0] ?? randomDuelElement();
    const pick1 = session.duelPicks[1] ?? randomDuelElement();
    const round = session.state.duelRound ?? 1;
    const scores: [number, number] = session.state.duelScores ?? [0, 0];

    const winner = resolveElementDuel(pick0, pick1);
    if (winner === 1) scores[0] += 1;
    else if (winner === 2) scores[1] += 1;

    session.state.duelScores = scores;
    session.state.duelLastReveal = {
      round,
      picks: [pick0, pick1],
      winner,
    };

    if (scores[0] >= 2 || scores[1] >= 2 || round >= 3) {
      const winnerIndex: -1 | 0 | 1 =
        scores[0] > scores[1] ? 0 : scores[1] > scores[0] ? 1 : -1;
      this.finishTabletopMatch(session, winnerIndex);
      return;
    }

    session.state.duelRound = round + 1;
    session.state.duelLocked = [false, false];
    session.duelPicks = [null, null];
    this.resetTabletopTurnTimer(session);
    this.broadcastTabletops();
  }

  private finishTabletopMatch(session: InternalTabletop, winnerIndex: -1 | 0 | 1): void {
    this.clearTabletopTimers(session);
    session.state.status = 'finished';
    session.state.winnerIndex = winnerIndex;
    session.state.turnEndsAt = 0;
    this.broadcastTabletops();

    const gameLabel = session.state.gameId === 'connect4' ? 'Connect 4' : 'Element Duel';
    const vsBot = session.state.seats.some((s) => s?.isBot);
    const now = Date.now();
    for (const idx of [0, 1] as const) {
      const seat = session.state.seats[idx];
      const userId = session.seatUserIds[idx];
      if (!seat || seat.isBot || !userId) continue;
      if (vsBot) {
        if (now - (this.lastBotRewardAt.get(userId) ?? -Infinity) < COMBAT_TUNING.economy.botRewardCooldownMs) continue;
        this.lastBotRewardAt.set(userId, now);
      }

      if (winnerIndex === idx) {
        this.onRewardUser(userId, TABLETOP_WIN_REWARD, `🏆 Won ${gameLabel}!`);
      } else {
        const label = winnerIndex === -1 ? `🤝 Tied ${gameLabel}!` : `🎲 Played ${gameLabel}!`;
        this.onRewardUser(userId, TABLETOP_PARTICIPATION_REWARD, label);
      }
    }
  }

  private broadcastTabletops(): void {
    this.broadcast({
      type: 'room_tabletops',
      tabletops: this.getTabletops(),
    });
  }

  // ---------------------------------------------------------------------------
  // Quick-Sketch Easel (2–4p, guesses inline or via Plaza Chat)
  // ---------------------------------------------------------------------------

  joinSketch(connId: string, userId: string, username: string, propId: string): void {
    const prop = this.getProp(propId);
    if (!prop || prop.kind !== 'sketch_easel') return;

    if (!this.sketch || this.sketch.state.propId !== propId) {
      this.clearSketchTimers();
      this.sketch = {
        state: {
          propId,
          players: [],
          status: 'lobby',
          drawerConnectionId: null,
          drawerName: null,
          wordHint: null,
          roundEndsAt: 0,
          lastWinnerName: null,
          strokes: [],
        },
        playerUserIds: new Map(),
        secretWord: null,
        lastWord: null,
        wordBag: [],
        drawerIdx: -1,
        revealed: [],
        roundTimer: null,
        hintTimer: null,
      };
    }

    const existing = this.sketch.state.players.find((p) => p.connectionId === connId);
    if (existing) {
      this.broadcastSketch();
      if (
        this.sketch.state.status === 'drawing' &&
        this.sketch.state.drawerConnectionId === connId &&
        this.sketch.secretWord
      ) {
        this.sendToClient(connId, {
          type: 'sketch_secret',
          propId,
          word: this.sketch.secretWord,
        });
      }
      return;
    }

    if (this.sketch.state.players.length >= SKETCH_MAX_PLAYERS) {
      this.sendToClient(connId, { type: 'error', message: 'Sketch easel is full.' });
      return;
    }

    this.sketch.state.players.push({ connectionId: connId, username });
    this.sketch.playerUserIds.set(connId, userId);
    this.broadcastSketch();
  }

  leaveSketch(connId: string, propId?: string): void {
    if (!this.sketch) return;
    if (propId && this.sketch.state.propId !== propId) return;

    const idx = this.sketch.state.players.findIndex((p) => p.connectionId === connId);
    if (idx === -1) return;

    this.sketch.state.players.splice(idx, 1);
    this.sketch.playerUserIds.delete(connId);
    // Keep the rotation cursor on the same seat so the next player in line draws
    if (idx <= this.sketch.drawerIdx) this.sketch.drawerIdx -= 1;

    if (
      this.sketch.state.status === 'drawing' &&
      this.sketch.state.drawerConnectionId === connId
    ) {
      this.endSketchRound(null, true);
      this.sketch.state.drawerConnectionId = null;
      this.sketch.state.drawerName = null;
    }

    if (this.sketch.state.players.length === 0) {
      this.clearSketchTimers();
      this.sketch.state.status = 'lobby';
      this.sketch.state.drawerConnectionId = null;
      this.sketch.state.drawerName = null;
      this.sketch.state.wordHint = null;
      this.sketch.state.roundEndsAt = 0;
      this.sketch.state.lastWinnerName = null;
      this.sketch.state.strokes = [];
      this.sketch.secretWord = null;
      this.broadcastSketch();
      this.sketch = null;
      return;
    }

    this.broadcastSketch();
  }

  startSketchRound(connId: string, userId: string, username: string, propId: string): void {
    const prop = this.getProp(propId);
    if (!prop || prop.kind !== 'sketch_easel') return;

    if (!this.sketch || this.sketch.state.propId !== propId) {
      this.joinSketch(connId, userId, username, propId);
    }
    if (!this.sketch) return;

    if (!this.sketch.state.players.some((p) => p.connectionId === connId)) {
      if (this.sketch.state.players.length >= SKETCH_MAX_PLAYERS) {
        this.sendToClient(connId, { type: 'error', message: 'Sketch easel is full.' });
        return;
      }
      this.sketch.state.players.push({ connectionId: connId, username });
      this.sketch.playerUserIds.set(connId, userId);
    }

    if (this.sketch.state.status === 'drawing') {
      // Mid-round only the drawer may press: it skips the word and passes the turn (#192)
      if (this.sketch.state.drawerConnectionId === connId) {
        this.endSketchRound(null, true);
        this.broadcastSketch();
      }
      return;
    }
    if (this.sketch.roundTimer) return; // next round already queued

    this.beginSketchRound(connId);
  }

  private beginSketchRound(starterId: string | null): void {
    const sketch = this.sketch;
    if (!sketch) return;
    this.clearSketchTimers();

    const word = drawSketchWord(sketch.wordBag, sketch.lastWord);
    const players = sketch.state.players;
    // First round: the starter draws; later rounds rotate round-robin by join order (#192)
    sketch.drawerIdx =
      sketch.drawerIdx < 0
        ? Math.max(0, players.findIndex((p) => p.connectionId === starterId))
        : (sketch.drawerIdx + 1) % players.length;
    const drawer = players[sketch.drawerIdx]!;

    sketch.secretWord = word;
    sketch.lastWord = word;
    sketch.revealed = [];
    sketch.state.status = 'drawing';
    sketch.state.drawerConnectionId = drawer.connectionId;
    sketch.state.drawerName = drawer.username;
    sketch.state.wordHint = maskSketchWord(word);
    sketch.state.strokes = [];
    sketch.state.lastWinnerName = null;
    sketch.state.roundEndsAt = Date.now() + SKETCH_ROUND_MS;

    this.sendToClient(drawer.connectionId, {
      type: 'sketch_secret',
      propId: sketch.state.propId,
      word,
    });
    this.broadcastSketch();

    sketch.roundTimer = setTimeout(() => {
      this.handleSketchRoundTimeout();
    }, SKETCH_ROUND_MS);
    this.scheduleSketchHint(0);
  }

  /** Reveals one more hidden letter at each SKETCH_HINT_AT_MS mark */
  private scheduleSketchHint(i: number): void {
    const sketch = this.sketch;
    const at = SKETCH_HINT_AT_MS[i];
    if (!sketch || at === undefined) return;
    sketch.hintTimer = setTimeout(() => {
      sketch.hintTimer = null;
      const word = sketch.secretWord;
      if (this.sketch !== sketch || sketch.state.status !== 'drawing' || !word) return;
      const hidden: number[] = [];
      for (let j = 0; j < word.length; j += 1) {
        if (word[j] !== ' ' && !sketch.revealed.includes(j)) hidden.push(j);
      }
      if (hidden.length <= 2) return;
      sketch.revealed.push(hidden[Math.floor(Math.random() * hidden.length)]!);
      sketch.state.wordHint = maskSketchWord(word, sketch.revealed);
      this.broadcastSketch();
      this.scheduleSketchHint(i + 1);
    }, at - (i > 0 ? SKETCH_HINT_AT_MS[i - 1]! : 0));
  }

  /** Shows the word; with `advance` and 2+ players the next drawer starts after SKETCH_REVEAL_MS. Caller broadcasts. */
  private endSketchRound(winnerName: string | null, advance: boolean): void {
    const sketch = this.sketch;
    if (!sketch) return;
    this.clearSketchTimers();
    sketch.state.status = 'round_end';
    sketch.state.wordHint = sketch.secretWord;
    sketch.state.lastWinnerName = winnerName;
    sketch.secretWord = null;
    sketch.state.roundEndsAt = 0;
    if (!advance || sketch.state.players.length < 2) return;
    sketch.state.roundEndsAt = Date.now() + SKETCH_REVEAL_MS;
    sketch.roundTimer = setTimeout(() => {
      sketch.roundTimer = null;
      if (this.sketch !== sketch || sketch.state.status !== 'round_end') return;
      if (sketch.state.players.length >= 2) {
        this.beginSketchRound(null);
        return;
      }
      sketch.state.roundEndsAt = 0;
      this.broadcastSketch();
    }, SKETCH_REVEAL_MS);
  }

  private clearSketchTimers(): void {
    if (!this.sketch) return;
    if (this.sketch.roundTimer) clearTimeout(this.sketch.roundTimer);
    if (this.sketch.hintTimer) clearTimeout(this.sketch.hintTimer);
    this.sketch.roundTimer = null;
    this.sketch.hintTimer = null;
  }

  addStroke(connId: string, propId: string, stroke: SketchStrokeSegment): void {
    if (!this.sketch) return;
    if (this.sketch.state.propId !== propId) return;
    if (this.sketch.state.status !== 'drawing') return;
    if (this.sketch.state.drawerConnectionId !== connId) return;
    if (this.sketch.state.strokes.length >= MAX_SKETCH_STROKES) return;

    const seg = {
      x1: stroke.x1,
      y1: stroke.y1,
      x2: stroke.x2,
      y2: stroke.y2,
      color: stroke.color,
      size: stroke.size,
    };
    this.sketch.state.strokes.push(seg);
    this.broadcast({ type: 'sketch_stroke', propId, stroke: seg });
  }

  clearSketch(connId: string, propId: string): void {
    if (!this.sketch) return;
    if (this.sketch.state.propId !== propId) return;
    if (this.sketch.state.status !== 'drawing') return;
    if (this.sketch.state.drawerConnectionId !== connId) return;

    this.sketch.state.strokes = [];
    this.broadcastSketch();
  }

  handleChatGuess(connId: string, userId: string, username: string, text: string): boolean {
    if (!this.sketch) return false;
    if (this.sketch.state.status !== 'drawing' || !this.sketch.secretWord) return false;
    if (connId === this.sketch.state.drawerConnectionId) return false;
    if (!matchesSketchGuess(text, this.sketch.secretWord)) return false;

    const secretWord = this.sketch.secretWord;
    const drawerConnId = this.sketch.state.drawerConnectionId;
    const drawerUserId = drawerConnId ? this.sketch.playerUserIds.get(drawerConnId) : undefined;

    this.endSketchRound(username, true);
    this.broadcastSketch();

    this.onRewardUser(userId, SKETCH_GUESS_REWARD, `🎨 Guessed "${secretWord}"!`);
    if (drawerUserId && drawerUserId !== userId) {
      this.onRewardUser(
        drawerUserId,
        SKETCH_DRAW_REWARD,
        `🎨 ${username} guessed "${secretWord}"!`
      );
    }

    return true;
  }

  /** Inline guess from the Sketch modal: correct ends the round, wrong goes to the easel feed only */
  handleSketchGuess(connId: string, userId: string, username: string, propId: string, text: string): void {
    if (!this.sketch || this.sketch.state.propId !== propId) return;
    if (!this.sketch.state.players.some((p) => p.connectionId === connId)) return;
    if (this.handleChatGuess(connId, userId, username, text)) return;
    if (this.sketch.state.status !== 'drawing' || connId === this.sketch.state.drawerConnectionId) return;
    for (const p of this.sketch.state.players) {
      this.sendToClient(p.connectionId, { type: 'sketch_guess', propId, playerId: connId, username, text });
    }
  }

  private handleSketchRoundTimeout(): void {
    if (!this.sketch || this.sketch.state.status !== 'drawing') return;
    this.sketch.roundTimer = null;
    // A blank canvas at timeout means an idle drawer: stop the auto-advance loop
    this.endSketchRound(null, this.sketch.state.strokes.length > 0);
    this.broadcastSketch();
  }

  private broadcastSketch(): void {
    if (!this.sketch) return;
    this.broadcast({
      type: 'sketch_state',
      sketch: cloneSketchState(this.sketch.state),
    });
  }

  // ---------------------------------------------------------------------------
  // 30s Live-Canvas Fountain Tile-Flip Mini-GATE
  // ---------------------------------------------------------------------------

  startTileFlip(propId: string): void {
    const prop = this.getProp(propId);
    if (!prop || prop.kind !== 'tile_flip') return;
    if (this.tileFlip?.state.active) return;

    if (this.tileFlip) {
      if (this.tileFlip.refreshInterval) clearInterval(this.tileFlip.refreshInterval);
      if (this.tileFlip.endTimer) clearTimeout(this.tileFlip.endTimer);
    }

    const tiles = createFountainTilePads();
    this.lightRandomTile(tiles, 'gold');
    this.lightRandomTile(tiles, 'gold');
    this.lightRandomTile(tiles, 'star');

    const now = Date.now();
    this.tileFlip = {
      state: {
        active: true,
        propId,
        startedAt: now,
        endsAt: now + TILE_FLIP_DURATION_MS,
        tiles,
        scores: [],
        winnerName: null,
      },
      scoreUserIds: new Map(),
      refreshInterval: setInterval(() => {
        this.refreshTileFlipTiles();
      }, TILE_FLIP_REFRESH_MS),
      endTimer: setTimeout(() => {
        this.finishTileFlip();
      }, TILE_FLIP_DURATION_MS),
    };

    this.broadcastTileFlip();
  }

  handlePlayerStep(
    connId: string,
    userId: string,
    username: string,
    x: number,
    y: number
  ): void {
    if (!this.tileFlip || !this.tileFlip.state.active) return;

    const rSq = TILE_FLIP_HIT_RADIUS * TILE_FLIP_HIT_RADIUS;
    let changed = false;

    for (const tile of this.tileFlip.state.tiles) {
      if (tile.state === 'idle') continue;
      const dx = x - tile.x;
      const dy = y - tile.y;
      if (dx * dx + dy * dy > rSq) continue;

      const points = tile.state === 'star' ? 2 : 1;
      const wasStar = tile.state === 'star';
      tile.state = 'idle';
      tile.flippedByName = username;

      let entry = this.tileFlip.state.scores.find((s) => s.connectionId === connId);
      if (!entry) {
        entry = { connectionId: connId, username, score: 0 };
        this.tileFlip.state.scores.push(entry);
      }
      entry.username = username;
      entry.score += points;
      this.tileFlip.scoreUserIds.set(connId, userId);

      const hasStar = this.tileFlip.state.tiles.some((t) => t.state === 'star');
      this.lightRandomTile(
        this.tileFlip.state.tiles,
        wasStar || !hasStar ? 'star' : 'gold',
        tile.id
      );
      changed = true;
    }

    if (changed) {
      this.tileFlip.state.scores.sort((a, b) => b.score - a.score);
      this.broadcastTileFlip();
    }
  }

  private lightRandomTile(
    tiles: TileFlipPad[],
    kind: 'gold' | 'star',
    excludeId?: number
  ): boolean {
    const candidates = tiles.filter((t) => t.state === 'idle' && t.id !== excludeId);
    const pool = candidates.length > 0 ? candidates : tiles.filter((t) => t.state === 'idle');
    if (pool.length === 0) return false;
    const chosen = pool[Math.floor(Math.random() * pool.length)]!;
    chosen.state = kind;
    chosen.flippedByName = null;
    return true;
  }

  private refreshTileFlipTiles(): void {
    if (!this.tileFlip || !this.tileFlip.state.active) return;
    const tiles = this.tileFlip.state.tiles;
    let litCount = tiles.filter((t) => t.state !== 'idle').length;
    let changed = false;

    while (litCount < 3) {
      const hasStar = tiles.some((t) => t.state === 'star');
      if (!this.lightRandomTile(tiles, hasStar ? 'gold' : 'star')) break;
      litCount += 1;
      changed = true;
    }

    if (changed) {
      this.broadcastTileFlip();
    }
  }

  private finishTileFlip(): void {
    if (!this.tileFlip || !this.tileFlip.state.active) return;

    if (this.tileFlip.refreshInterval) {
      clearInterval(this.tileFlip.refreshInterval);
      this.tileFlip.refreshInterval = null;
    }
    if (this.tileFlip.endTimer) {
      clearTimeout(this.tileFlip.endTimer);
      this.tileFlip.endTimer = null;
    }

    this.tileFlip.state.active = false;
    for (const tile of this.tileFlip.state.tiles) {
      tile.state = 'idle';
    }
    this.tileFlip.state.scores.sort((a, b) => b.score - a.score);

    const scorers = this.tileFlip.state.scores.filter((s) => s.score > 0);
    const topScorer = scorers[0] ?? null;
    this.tileFlip.state.winnerName = topScorer ? topScorer.username : null;

    this.broadcastTileFlip();

    const rewardedUsers = new Set<string>();
    if (topScorer) {
      const winnerUserId = this.tileFlip.scoreUserIds.get(topScorer.connectionId);
      if (winnerUserId) {
        rewardedUsers.add(winnerUserId);
        this.onRewardUser(winnerUserId, TILE_FLIP_WIN_REWARD, '✨ Tile-Flip Champion!');
      }
    }

    for (const scorer of scorers) {
      const participantUserId = this.tileFlip.scoreUserIds.get(scorer.connectionId);
      if (participantUserId && !rewardedUsers.has(participantUserId)) {
        rewardedUsers.add(participantUserId);
        this.onRewardUser(
          participantUserId,
          TILE_FLIP_PARTICIPANT_REWARD,
          '✨ Tile-Flip Finish!'
        );
      }
    }
  }

  private broadcastTileFlip(): void {
    if (!this.tileFlip) return;
    this.broadcast({
      type: 'tile_flip_state',
      tileFlip: cloneTileFlipState(this.tileFlip.state),
    });
  }
}
