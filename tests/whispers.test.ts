import { describe, expect, it } from 'vitest';
import { RoomManager } from '../server/room.js';
import { parseSlashCommand, type AuthUser, type ServerMessage } from '../shared/protocol.js';

function setup() {
  const rm = new RoomManager({ enableNpcLoop: false, isProduction: false });
  const add = (id: string, username: string, roomId: 'sunbeam-plaza' | 'cozy-library' = 'sunbeam-plaza') => {
    const inbox: ServerMessage[] = [];
    const user: AuthUser = {
      id,
      username,
      provider: 'guest',
      avatarId: 'cosmo',
      avatarCustom: null,
      statusText: null,
      nameColor: 'default',
    };
    const connId = rm.addPlayer(user, (m) => inbox.push(m), roomId);
    inbox.length = 0;
    return { connId, inbox };
  };
  const send = (connId: string, msg: object) => rm.handleClientRawMessage(connId, JSON.stringify(msg));
  const whispers = (inbox: ServerMessage[]) =>
    inbox.flatMap((m) => (m.type === 'chat' && m.message.scope === 'whisper' ? [m.message] : []));
  const errors = (inbox: ServerMessage[]) => inbox.flatMap((m) => (m.type === 'error' ? [m.message] : []));
  return { rm, add, send, whispers, errors };
}

describe('Whispers (#193)', () => {
  it('parses /w, /whisper and /r', () => {
    expect(parseSlashCommand('/w Bob hi there')).toEqual({ kind: 'whisper', targetName: 'Bob', text: 'hi there' });
    expect(parseSlashCommand('  /WHISPER  bob_2   yo  ')).toEqual({ kind: 'whisper', targetName: 'bob_2', text: 'yo' });
    expect(parseSlashCommand('/w Bob')).toEqual({ kind: 'error', message: 'Usage: /w name message' });
    expect(parseSlashCommand('/w')).toEqual({ kind: 'error', message: 'Usage: /w name message' });
    expect(parseSlashCommand('/r thanks  a lot')).toEqual({ kind: 'reply', text: 'thanks a lot' });
    expect(parseSlashCommand('/r')).toEqual({ kind: 'error', message: 'Usage: /r message' });
  });

  it('delivers across rooms by case-insensitive name, echoes to sender, never to bystanders or history', () => {
    const { rm, add, send, whispers } = setup();
    const a = add('guest-a', 'Alice');
    const bystander = add('guest-c', 'Carol');
    const b = add('guest-b', 'Bob', 'cozy-library');

    send(a.connId, { type: 'whisper', targetName: 'bOB', text: 'secret' });

    const got = whispers(b.inbox);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ playerId: a.connId, username: 'Alice', toName: 'Bob', text: 'secret' });
    expect(whispers(a.inbox)).toHaveLength(1);
    expect(bystander.inbox.some((m) => m.type === 'chat')).toBe(false);
    expect(rm.getRoom('sunbeam-plaza').getChatHistory().some((m) => m.text === 'secret')).toBe(false);
    expect(rm.getRoom('cozy-library').getChatHistory().some((m) => m.text === 'secret')).toBe(false);
    rm.stopAll();
  });

  it('reply goes back to the whisperer (client /r sends a whisper to message.username)', () => {
    const { rm, add, send, whispers } = setup();
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob', 'cozy-library');
    send(a.connId, { type: 'whisper', targetName: 'Bob', text: 'ping' });
    const from = whispers(b.inbox)[0];
    send(b.connId, { type: 'whisper', targetName: from?.username ?? '', text: 'pong' });
    expect(whispers(a.inbox).map((m) => m.text)).toEqual(['ping', 'pong']);
    rm.stopAll();
  });

  it('offline or unknown recipient and self get a short error', () => {
    const { rm, add, send, whispers, errors } = setup();
    const a = add('guest-a', 'Alice');
    send(a.connId, { type: 'whisper', targetName: 'Nobody', text: 'hello' });
    send(a.connId, { type: 'whisper', targetName: 'alice', text: 'hello' });
    expect(errors(a.inbox)).toEqual(['Not online', 'Cannot whisper yourself']);
    expect(whispers(a.inbox)).toHaveLength(0);
    rm.stopAll();
  });

  it('applies the chat censor, length cap and shared chat rate limit', () => {
    const { rm, add, send, whispers, errors } = setup();
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');

    // Severe terms masked server-side; mild profanity left for the client Language Filter (#194)
    send(a.connId, { type: 'whisper', targetName: 'Bob', text: 'oh shit you bitch' });
    expect(whispers(b.inbox)[0]?.text).toBe('oh shit you *****');

    send(a.connId, { type: 'whisper', targetName: 'Bob', text: 'x'.repeat(161) });
    expect(whispers(b.inbox)).toHaveLength(1);

    // 1 whisper + 4 room chats fill the 5-per-window bucket
    for (let i = 0; i < 4; i++) send(a.connId, { type: 'chat', text: `hi ${i}` });
    send(a.connId, { type: 'whisper', targetName: 'Bob', text: 'one more' });
    expect(errors(a.inbox)).toContain('Slow down a tiny bit!');
    expect(whispers(b.inbox)).toHaveLength(1);
    rm.stopAll();
  });
});
