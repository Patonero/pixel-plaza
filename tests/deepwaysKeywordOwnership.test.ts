import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProfileStore } from '../server/db';
import { KEYWORDS, STARTER_KEYWORD_IDS, isValidKeywordId } from '../shared/keywords';

describe('Deepways keyword ownership (#388)', () => {
  let dir: string;
  let file: string;
  let store: ProfileStore;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-keywords-'));
    file = path.join(dir, 'kw.sqlite');
    store = new ProfileStore(file);
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('starter ids are known keywords', () => {
    expect(STARTER_KEYWORD_IDS.every(isValidKeywordId)).toBe(true);
  });

  it('grant is idempotent', () => {
    const id = KEYWORDS.find((k) => !STARTER_KEYWORD_IDS.includes(k.id))!.id;
    expect(store.grantKeyword('u1', id, 'chest')).toBe(true);
    expect(store.grantKeyword('u1', id, 'idol')).toBe(false);
    expect(store.listKeywords('u1')).toEqual([id]);
    expect(store.listKeywords('u2')).toEqual([]);
  });

  it('rejects unknown ids and drops unknown stored rows', () => {
    expect(store.grantKeyword('u1', 'not-a-word', 'chest')).toBe(false);
    store.close();
    const raw = new DatabaseSync(file);
    raw.prepare('INSERT INTO user_keywords (user_id, keyword_id, acquired_at, source) VALUES (?, ?, ?, ?)').run('u1', 'retired', 0, 'chest');
    raw.close();
    store = new ProfileStore(file);
    expect(store.listKeywords('u1')).toEqual([]);
    expect(store.getCombatProgress('u1').keywords).toEqual([]);
  });

  it('grants the starter set once', () => {
    expect(store.grantStarterKeywords('u1').sort()).toEqual([...STARTER_KEYWORD_IDS].sort());
    expect(store.grantStarterKeywords('u1')).toEqual([]);
    const owned = store.getCombatProgress('u1').keywords;
    expect(owned).toHaveLength(STARTER_KEYWORD_IDS.length);
    // Catalogue order, so the client can render without sorting
    expect(owned).toEqual(KEYWORDS.filter((k) => owned.includes(k.id)).map((k) => k.id));
  });

  it('starter grant skips keywords already earned', () => {
    store.grantKeyword('u1', STARTER_KEYWORD_IDS[0]!, 'chest');
    expect(store.grantStarterKeywords('u1')).toEqual(STARTER_KEYWORD_IDS.slice(1));
  });
});
