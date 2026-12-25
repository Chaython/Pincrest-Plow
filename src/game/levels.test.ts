import test from 'node:test';
import assert from 'node:assert/strict';
import {
  leaderboardFromLevels,
  loadSavedLevels,
  phraseToShift,
  recordLevelResult,
  recordLevelVisit,
  saveSavedLevels,
  seedPhraseForShift,
} from './levels';
import type { SavedLevel } from './types';

const store = new Map<string, string>();
const g = globalThis as {
  window?: { localStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void } };
};
g.window = {
  localStorage: {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  },
};

function validEntry(shift: number, over: Partial<SavedLevel> = {}): SavedLevel {
  return {
    shift,
    seed: shift * 7919 + 20261222,
    seedPhrase: seedPhraseForShift(shift),
    archetypeName: 'Suburban',
    patternName: 'Flurries',
    completed: false,
    visits: 1,
    lastPlayed: '2026-12-25T00:00:00.000Z',
    ...over,
  };
}

test('loadSavedLevels rejects entries missing required fields even when optional fields look valid', () => {
  const malformed = { grade: 'S', bestScore: 100, completed: true, visits: 2, lastPlayed: '2026-12-25T00:00:00.000Z' };
  store.set('pinecrest.levels.v1', JSON.stringify([malformed, validEntry(3)]));
  const loaded = loadSavedLevels();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].shift, 3);
});

test('saveSavedLevels and loadSavedLevels round-trip and tolerate corrupt storage', () => {
  store.clear();
  saveSavedLevels([validEntry(1), validEntry(2, { completed: true, grade: 'A', bestScore: 420 })]);
  const loaded = loadSavedLevels();
  assert.equal(loaded.length, 2);
  assert.equal(loaded[1].grade, 'A');
  store.set('pinecrest.levels.v1', '{not json');
  assert.deepEqual(loadSavedLevels(), []);
  store.set('pinecrest.levels.v1', JSON.stringify({ nope: true }));
  assert.deepEqual(loadSavedLevels(), []);
});

test('recordLevelVisit increments visits without marking completion', () => {
  store.clear();
  recordLevelVisit(4, 'Harbor', 'Snow');
  const after = recordLevelVisit(4, 'Harbor', 'Snow');
  assert.equal(after.length, 1);
  assert.equal(after[0].visits, 2);
  assert.equal(after[0].completed, false);
  assert.equal(after[0].seedPhrase, seedPhraseForShift(4));
});

test('recordLevelResult keeps the best grade and score across replays', () => {
  store.clear();
  recordLevelResult(5, 'S', 500, 'Ridge', 'Flurries');
  const after = recordLevelResult(5, 'A', 400, 'Ridge', 'Flurries');
  assert.equal(after.length, 1);
  assert.equal(after[0].grade, 'S');
  assert.equal(after[0].bestScore, 500);
  assert.equal(after[0].completed, true);
  assert.equal(after[0].visits, 2);
});

test('leaderboardFromLevels ranks completed levels by grade then score', () => {
  const board = leaderboardFromLevels([
    validEntry(1, { completed: true, grade: 'B', bestScore: 900 }),
    validEntry(2, { completed: false, grade: 'S', bestScore: 999 }),
    validEntry(3, { completed: true, grade: 'S', bestScore: 100 }),
    validEntry(4, { completed: true, grade: 'A', bestScore: 500 }),
  ]);
  assert.deepEqual(board.map((e) => e.shift), [3, 4, 1]);
  assert.equal(board[0].grade, 'S');
});

test('seed phrases are deterministic and phraseToShift clamps to 1..99', () => {
  assert.equal(seedPhraseForShift(7), seedPhraseForShift(7));
  assert.match(seedPhraseForShift(7), /Level 7$/);
  assert.equal(phraseToShift('Frostbite Ridge · Level 7'), 7);
  assert.equal(phraseToShift('Level 999'), 99);
  assert.equal(phraseToShift('Level 0'), 1);
  assert.equal(phraseToShift('12'), 12);
});