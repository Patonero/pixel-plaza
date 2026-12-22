import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomMinigameController, drawSketchWord } from '../server/minigames.js';
import { SKETCH_HINT_AT_MS, SKETCH_REVEAL_MS, SKETCH_ROUND_MS, SKETCH_WORDS, maskSketchWord } from '../shared/minigames.js';
import { ClientMessageSchema, type ServerMessage } from '../shared/protocol.js';
import type { InteractiveProp } from '../shared/world.js';

const PROP = { id: 'easel', kind: 'sketch_easel' } as InteractiveProp;

function setup() {
  const sent: { to: string; msg: ServerMessage }[] = [];
  const broadcasts: ServerMessage[] = [];
  const rewards: string[] = [];
  const ctl = new RoomMinigameController({
    roomId: 'plaza',
    getProp: (id) => (id === PROP.id ? PROP : undefined),
    sendToClient: (to, msg) => sent.push({ to, msg }),
    broadcast: (msg) => broadcasts.push(msg),
    onRewardUser: (userId) => rewards.push(userId),
  });
  const drawer = () => ctl.getSketch()?.drawerConnectionId;
  return { ctl, sent, broadcasts, rewards, drawer };
}

afterEach(() => vi.useRealTimers());

describe('Sketch Easel (#192)', () => {
  it('has a large unique prompt bank', () => {
    expect(SKETCH_WORDS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(SKETCH_WORDS).size).toBe(SKETCH_WORDS.length);
    for (const w of SKETCH_WORDS) expect(w).toMatch(/^[a-z]+( [a-z]+)*$/);
  });

  it('shuffle bag never repeats until exhausted, and not back-to-back across refills', () => {
    const bag: string[] = [];
    let last: string | null = null;
    for (let cycle = 0; cycle < 5; cycle += 1) {
      const seen = new Set<string>();
      for (let i = 0; i < SKETCH_WORDS.length; i += 1) {
        const w = drawSketchWord(bag, last);
        if (i === 0) expect(w).not.toBe(last);
        expect(seen.has(w)).toBe(false);
        seen.add(w);
        last = w;
      }
      expect(seen.size).toBe(SKETCH_WORDS.length);
    }
  });

  it('rotates the drawer round-robin and skips players who left', () => {
    vi.useFakeTimers();
    const { ctl, drawer, sent } = setup();
    for (const id of ['a', 'b', 'c', 'd']) ctl.joinSketch(id, `u-${id}`, id, PROP.id);

    // First round: the starter draws
    ctl.startSketchRound('b', 'u-b', 'b', PROP.id);
    expect(drawer()).toBe('b');
    expect(sent.at(-1)).toMatchObject({ to: 'b', msg: { type: 'sketch_secret' } });

    // Drawer skips: reveal, then the next seat auto-starts
    ctl.startSketchRound('b', 'u-b', 'b', PROP.id);
    vi.advanceTimersByTime(SKETCH_REVEAL_MS);
    expect(drawer()).toBe('c');
    expect(sent.at(-1)).toMatchObject({ to: 'c', msg: { type: 'sketch_secret' } });

    // Current drawer leaves: next player in line draws
    ctl.leaveSketch('c');
    vi.advanceTimersByTime(SKETCH_REVEAL_MS);
    expect(drawer()).toBe('d');

    // A player before the cursor leaves: order continues and wraps
    ctl.leaveSketch('a');
    ctl.startSketchRound('d', 'u-d', 'd', PROP.id);
    vi.advanceTimersByTime(SKETCH_REVEAL_MS);
    expect(drawer()).toBe('b');
    ctl.startSketchRound('b', 'u-b', 'b', PROP.id);
    vi.advanceTimersByTime(SKETCH_REVEAL_MS);
    expect(drawer()).toBe('d');
    ctl.stopAllTimers();
  });

  it('only the drawer can end a round mid-draw; nobody can jump the queued next round', () => {
    vi.useFakeTimers();
    const { ctl, drawer } = setup();
    for (const id of ['a', 'b', 'c']) ctl.joinSketch(id, `u-${id}`, id, PROP.id);
    ctl.startSketchRound('a', 'u-a', 'a', PROP.id);

    ctl.startSketchRound('b', 'u-b', 'b', PROP.id);
    expect(ctl.getSketch()).toMatchObject({ status: 'drawing', drawerConnectionId: 'a' });

    ctl.startSketchRound('a', 'u-a', 'a', PROP.id);
    const reveal = ctl.getSketch()!;
    expect(reveal.status).toBe('round_end');
    expect(reveal.lastWinnerName).toBeNull();
    expect(reveal.roundEndsAt).toBe(Date.now() + SKETCH_REVEAL_MS);

    // Presses during the reveal are ignored; the timer starts the next drawer
    ctl.startSketchRound('c', 'u-c', 'c', PROP.id);
    expect(ctl.getSketch()?.status).toBe('round_end');
    vi.advanceTimersByTime(SKETCH_REVEAL_MS);
    expect(ctl.getSketch()?.status).toBe('drawing');
    expect(drawer()).toBe('b');
    ctl.stopAllTimers();
  });

  it('auto-advances after a timeout with a drawing, stops on a blank canvas or a lone player', () => {
    vi.useFakeTimers();
    const { ctl, drawer } = setup();
    ctl.joinSketch('a', 'u-a', 'a', PROP.id);
    ctl.joinSketch('b', 'u-b', 'b', PROP.id);
    ctl.startSketchRound('a', 'u-a', 'a', PROP.id);
    ctl.addStroke('a', PROP.id, { x1: 0, y1: 0, x2: 1, y2: 1, color: '#fff', size: 4 });
    vi.advanceTimersByTime(SKETCH_ROUND_MS);
    expect(ctl.getSketch()?.status).toBe('round_end');
    vi.advanceTimersByTime(SKETCH_REVEAL_MS);
    expect(drawer()).toBe('b');

    // Idle drawer: no strokes at timeout -> reveal without a queued round
    vi.advanceTimersByTime(SKETCH_ROUND_MS);
    expect(ctl.getSketch()).toMatchObject({ status: 'round_end', roundEndsAt: 0 });
    ctl.startSketchRound('b', 'u-b', 'b', PROP.id);
    expect(drawer()).toBe('a');

    // Guesser leaves during the reveal -> no next round for a lone player
    ctl.startSketchRound('a', 'u-a', 'a', PROP.id);
    ctl.leaveSketch('b');
    vi.advanceTimersByTime(SKETCH_REVEAL_MS);
    expect(ctl.getSketch()).toMatchObject({ status: 'round_end', roundEndsAt: 0 });
    ctl.stopAllTimers();
  });

  it('reveals letters at the hint marks but keeps at least two hidden', () => {
    vi.useFakeTimers();
    const { ctl, sent } = setup();
    ctl.joinSketch('a', 'u-a', 'a', PROP.id);
    ctl.joinSketch('b', 'u-b', 'b', PROP.id);
    ctl.startSketchRound('a', 'u-a', 'a', PROP.id);
    const word = (sent.find((s) => s.msg.type === 'sketch_secret')!.msg as { word: string }).word;
    const hidden = () => (ctl.getSketch()!.wordHint!.match(/_/g) ?? []).length;
    const letters = word.replace(/ /g, '').length;
    expect(hidden()).toBe(letters);

    let t = 0;
    for (let i = 0; i < SKETCH_HINT_AT_MS.length; i += 1) {
      vi.advanceTimersByTime(SKETCH_HINT_AT_MS[i]! - t);
      t = SKETCH_HINT_AT_MS[i]!;
      expect(hidden()).toBe(letters <= 2 ? letters : Math.max(2, letters - (i + 1)));
    }
    ctl.stopAllTimers();
  });

  it('masks only unrevealed letters', () => {
    expect(maskSketchWord('hot tea', [0, 4])).toBe('h _ _   t _ _');
    expect(maskSketchWord('cat')).toBe('_ _ _');
  });

  it('inline guesses: wrong ones go to easel players only, a correct one ends the round', () => {
    vi.useFakeTimers();
    const { ctl, sent, rewards } = setup();
    ctl.joinSketch('a', 'u-a', 'a', PROP.id);
    ctl.joinSketch('b', 'u-b', 'b', PROP.id);
    ctl.startSketchRound('a', 'u-a', 'a', PROP.id);
    const secret = sent.find((s) => s.msg.type === 'sketch_secret')!.msg as { word: string };
    sent.length = 0;

    ctl.handleSketchGuess('b', 'u-b', 'b', PROP.id, 'zzzz');
    expect(sent.map((s) => s.to).sort()).toEqual(['a', 'b']);
    expect(sent[0]!.msg).toEqual({ type: 'sketch_guess', propId: PROP.id, playerId: 'b', username: 'b', text: 'zzzz' });

    // Non-participants and the drawer cannot guess
    sent.length = 0;
    ctl.handleSketchGuess('x', 'u-x', 'x', PROP.id, secret.word);
    ctl.handleSketchGuess('a', 'u-a', 'a', PROP.id, secret.word);
    expect(sent).toHaveLength(0);
    expect(ctl.getSketch()?.status).toBe('drawing');

    // Correct guess is never echoed into the feed
    ctl.handleSketchGuess('b', 'u-b', 'b', PROP.id, secret.word);
    expect(sent.some((s) => s.msg.type === 'sketch_guess')).toBe(false);
    expect(ctl.getSketch()).toMatchObject({ status: 'round_end', lastWinnerName: 'b' });
    expect(rewards).toEqual(['u-b', 'u-a']);
  });

  it('validates sketch_guess messages', () => {
    const ok = ClientMessageSchema.safeParse({ type: 'sketch_guess', propId: 'easel', text: '  cat ' });
    expect(ok.success && ok.data.type === 'sketch_guess' && ok.data.text).toBe('cat');
    expect(ClientMessageSchema.safeParse({ type: 'sketch_guess', propId: 'easel', text: '   ' }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: 'sketch_guess', propId: 'easel', text: 'x'.repeat(41) }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: 'sketch_guess', text: 'cat' }).success).toBe(false);
  });
});
