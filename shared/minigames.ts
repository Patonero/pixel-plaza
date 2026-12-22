export const ARCADE_GAMES = [
  { id: 'star-catch', name: 'Star Catch', emoji: '✨', durationSec: 15 },
  { id: 'meteor-dodge', name: 'Meteor Dodge', emoji: '☄️', durationSec: 20 },
  { id: 'synth-tap', name: 'Synth Tap', emoji: '🎹', durationSec: 20 },
] as const;

export type ArcadeGameId = (typeof ARCADE_GAMES)[number]['id'];

export const ARCADE_GAME_IDS = ARCADE_GAMES.map((g) => g.id) as [
  ArcadeGameId,
  ...ArcadeGameId[],
];

export type TabletopGameId = 'connect4' | 'card-duel';
export const TABLETOP_GAME_IDS = ['connect4', 'card-duel'] as const;
export const TABLETOP_TURN_MS = 20_000;
export const TABLETOP_WIN_REWARD = 8;
export const TABLETOP_PARTICIPATION_REWARD = 4;

export type DuelElement = 'sun' | 'frost' | 'ember';
export const DUEL_ELEMENTS = ['sun', 'frost', 'ember'] as const;

/** Sun > Frost > Ember > Sun */
export function resolveElementDuel(a: DuelElement, b: DuelElement): 0 | 1 | 2 {
  if (a === b) return 0;
  if (
    (a === 'sun' && b === 'frost') ||
    (a === 'frost' && b === 'ember') ||
    (a === 'ember' && b === 'sun')
  ) {
    return 1;
  }
  return 2;
}

export const CONNECT4_COLS = 7;
export const CONNECT4_ROWS = 6;

export function createConnect4Board(): number[] {
  return Array.from({ length: CONNECT4_COLS * CONNECT4_ROWS }, () => 0);
}

/** Drops a disc (1 or 2) into `col` (0..6); returns row index placed or -1 if full/invalid. */
export function dropConnect4Disc(board: number[], col: number, playerNum: 1 | 2): number {
  if (col < 0 || col >= CONNECT4_COLS) return -1;
  for (let row = CONNECT4_ROWS - 1; row >= 0; row -= 1) {
    const idx = row * CONNECT4_COLS + col;
    if (board[idx] === 0) {
      board[idx] = playerNum;
      return row;
    }
  }
  return -1;
}

/** Returns 1, 2 for winner, 0 for ongoing, or -1 for draw. */
export function checkConnect4Winner(board: readonly number[]): -1 | 0 | 1 | 2 {
  const dirs: readonly [number, number][] = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < CONNECT4_ROWS; r += 1) {
    for (let c = 0; c < CONNECT4_COLS; c += 1) {
      const cell = board[r * CONNECT4_COLS + c];
      if (cell !== 1 && cell !== 2) continue;
      for (const [dc, dr] of dirs) {
        let count = 1;
        for (let step = 1; step < 4; step += 1) {
          const nc = c + dc * step;
          const nr = r + dr * step;
          if (nc < 0 || nc >= CONNECT4_COLS || nr < 0 || nr >= CONNECT4_ROWS) break;
          if (board[nr * CONNECT4_COLS + nc] !== cell) break;
          count += 1;
        }
        if (count >= 4) return cell;
      }
    }
  }
  return board.some((v) => v === 0) ? 0 : -1;
}

/** Picks a smart Connect 4 column for Café Bot (win -> block -> center preference). */
export function pickConnect4BotMove(board: readonly number[], botNum: 1 | 2 = 2): number {
  const oppNum: 1 | 2 = botNum === 2 ? 1 : 2;
  const order = [3, 2, 4, 1, 5, 0, 6];
  const validCols = order.filter((c) => board[c] === 0);
  if (validCols.length === 0) return -1;

  for (const col of validCols) {
    const copy = [...board];
    dropConnect4Disc(copy, col, botNum);
    if (checkConnect4Winner(copy) === botNum) return col;
  }
  for (const col of validCols) {
    const copy = [...board];
    dropConnect4Disc(copy, col, oppNum);
    if (checkConnect4Winner(copy) === oppNum) return col;
  }
  return validCols[0]!;
}

export interface TabletopSeat {
  connectionId: string;
  username: string;
  isBot?: boolean;
}

export interface TabletopSessionState {
  propId: string;
  gameId: TabletopGameId;
  seats: [TabletopSeat | null, TabletopSeat | null];
  status: 'waiting' | 'playing' | 'finished';
  turnIndex: 0 | 1;
  turnEndsAt: number;
  winnerIndex: -1 | 0 | 1 | null; // null ongoing, -1 draw, 0 seat0, 1 seat1
  // Connect 4 state
  board?: number[];
  // Card Duel state (best of 3)
  duelRound?: number;
  duelScores?: [number, number];
  duelLocked?: [boolean, boolean];
  duelLastReveal?: {
    round: number;
    picks: [DuelElement, DuelElement];
    winner: 0 | 1 | 2;
  } | null;
}

/** Quick-Sketch Easel (2–4p, guesses inline or via Plaza Chat) */
export const SKETCH_MAX_PLAYERS = 4;
export const SKETCH_ROUND_MS = 45_000;
export const SKETCH_GUESS_REWARD = 10;
export const SKETCH_DRAW_REWARD = 8;
/** Word reveal between rounds before the next drawer auto-starts (#192) */
export const SKETCH_REVEAL_MS = 5_000;
/** Elapsed round time at which one more letter is revealed; never the last 2 hidden letters */
export const SKETCH_HINT_AT_MS = [20_000, 32_000] as const;

export const SKETCH_WORDS = [
  'sun',
  'cat',
  'coffee',
  'fish',
  'tree',
  'star',
  'boat',
  'book',
  'flower',
  'cake',
  'moon',
  'crown',
  'heart',
  'house',
  'mushroom',
  'lantern',
  'apple',
  'banana',
  'cherry',
  'pizza',
  'donut',
  'cookie',
  'cupcake',
  'teapot',
  'sandwich',
  'carrot',
  'strawberry',
  'pineapple',
  'dog',
  'bunny',
  'frog',
  'duck',
  'owl',
  'turtle',
  'snail',
  'bee',
  'butterfly',
  'snake',
  'penguin',
  'whale',
  'octopus',
  'mouse',
  'fox',
  'bear',
  'cloud',
  'rainbow',
  'umbrella',
  'snowman',
  'leaf',
  'cactus',
  'volcano',
  'island',
  'mountain',
  'wave',
  'guitar',
  'drum',
  'piano',
  'bell',
  'kite',
  'balloon',
  'gift',
  'candle',
  'clock',
  'key',
  'lamp',
  'chair',
  'bed',
  'door',
  'window',
  'ladder',
  'bicycle',
  'car',
  'train',
  'rocket',
  'airplane',
  'anchor',
  'tent',
  'bridge',
  'castle',
  'lighthouse',
  'windmill',
  'hat',
  'sock',
  'glasses',
  'shoe',
  'ring',
  'scarf',
  'pencil',
  'scissors',
  'camera',
  'envelope',
  'backpack',
  'bucket',
  'broom',
  'sailboat',
  'campfire',
  'treasure map',
  'hot air balloon',
  'fishing rod',
  'watering can',
  'spider web',
  'paper plane',
  'mug',
  'ice cream',
] as const;

export interface SketchStrokeSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  size: number;
}

export interface SketchPlayer {
  connectionId: string;
  username: string;
}

export interface SketchSessionState {
  propId: string;
  players: SketchPlayer[];
  status: 'lobby' | 'drawing' | 'round_end';
  drawerConnectionId: string | null;
  drawerName: string | null;
  wordHint: string | null; // e.g. "_ _ _ _" while drawing, revealed word on round_end
  /** Round deadline while drawing; next-round start during round_end; 0 otherwise */
  roundEndsAt: number;
  lastWinnerName: string | null;
  strokes: SketchStrokeSegment[];
}

export function maskSketchWord(word: string, revealed: readonly number[] = []): string {
  return word
    .split('')
    .map((ch, i) => (ch === ' ' || revealed.includes(i) ? ch : '_'))
    .join(' ');
}

export function matchesSketchGuess(chatText: string, secretWord: string): boolean {
  const cleanWord = secretWord.trim().toLowerCase();
  if (!cleanWord) return false;
  const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, 'i').test(chatText);
}

/** 30s Live-Canvas Fountain Tile-Flip Mini-GATE */
export const TILE_FLIP_DURATION_MS = 30_000;
export const TILE_FLIP_TILE_RADIUS = 26;
export const TILE_FLIP_WIN_REWARD = 10;
export const TILE_FLIP_PARTICIPANT_REWARD = 6;

export interface TileFlipPad {
  id: number;
  x: number;
  y: number;
  state: 'idle' | 'gold' | 'star';
  flippedByName?: string | null;
}

export interface TileFlipScore {
  connectionId: string;
  username: string;
  score: number;
}

export interface TileFlipState {
  active: boolean;
  propId: string;
  startedAt: number;
  endsAt: number;
  tiles: TileFlipPad[];
  scores: TileFlipScore[];
  winnerName?: string | null;
}

/** 8 walkable pads arranged in an octagon ring around Sunbeam Fountain (600, 400) */
export function createFountainTilePads(): TileFlipPad[] {
  const cx = 600;
  const cy = 400;
  const radius = 98;
  return Array.from({ length: 8 }, (_, i) => {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    return {
      id: i,
      x: Math.round(cx + Math.cos(angle) * radius),
      y: Math.round(cy + Math.sin(angle) * radius),
      state: 'idle' as const,
      flippedByName: null,
    };
  });
}
