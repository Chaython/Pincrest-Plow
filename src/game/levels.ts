import type { LeaderboardEntry, SavedLevel, ShiftGrade } from './types';

export const MAX_LEVEL = 99;

const STORAGE_KEY = 'pinecrest.levels.v1';

// Two word lists (>= 12 each) used to build deterministic seed phrases from a shift seed.
const ADJECTIVES = [
  'frostbite',
  'silver',
  'pine',
  'iron',
  'midnight',
  'crystal',
  'ever',
  'northern',
  'ember',
  'frosted',
  'silent',
  'golden',
  'azure',
  'cobalt',
  'ivory',
  'deep',
  'winter',
  'stormy',
];

const NOUNS = [
  'harbor',
  'hollow',
  'ridge',
  'pass',
  'glen',
  'vale',
  'peak',
  'ford',
  'bluff',
  'brook',
  'marsh',
  'cove',
  'point',
  'spruce',
  'pines',
  'summit',
  'creek',
  'drift',
];

function titleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function hashChars(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) - h + text.charCodeAt(i)) | 0;
  }
  return h;
}

// Picks adjective + noun indices from the shift seed, deterministically.
function pickIndices(seed: number): [number, number] {
  let h = Math.imul(seed | 0, 0x9e3779b1);
  h ^= h >>> 16;
  const adj = ((h % ADJECTIVES.length) + ADJECTIVES.length) % ADJECTIVES.length;
  h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
  h ^= h >>> 16;
  const noun = ((h % NOUNS.length) + NOUNS.length) % NOUNS.length;
  return [adj, noun];
}

export function seedForShift(shift: number): number {
  return shift * 7919 + 20261222;
}

export function seedPhraseForShift(shift: number): string {
  const [adjIdx, nounIdx] = pickIndices(seedForShift(shift));
  return `${titleCase(ADJECTIVES[adjIdx])} ${titleCase(NOUNS[nounIdx])} \u00b7 Level ${shift}`;
}

export function phraseToShift(phrase: string): number {
  const levelMatch = phrase.match(/level\s*(\d+)/i);
  if (levelMatch) {
    return Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(levelMatch[1]))));
  }
  const pure = Number(phrase.trim());
  if (Number.isFinite(pure)) {
    return Math.max(1, Math.min(MAX_LEVEL, Math.floor(pure)));
  }
  const h = hashChars(phrase);
  return 1 + (((h % MAX_LEVEL) + MAX_LEVEL) % MAX_LEVEL);
}

function gradeRank(grade: ShiftGrade): number {
  switch (grade) {
    case 'S': return 6;
    case 'A': return 5;
    case 'B': return 4;
    case 'C': return 3;
    case 'D': return 2;
    case 'F': return 1;
  }
  return 1;
}

export function loadSavedLevels(): SavedLevel[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is SavedLevel =>
      v != null &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      typeof v.shift === 'number' && Number.isFinite(v.shift) &&
      typeof v.seed === 'number' && Number.isFinite(v.seed) &&
      typeof v.seedPhrase === 'string' &&
      typeof v.archetypeName === 'string' &&
      typeof v.patternName === 'string' &&
      (typeof v.grade === 'undefined' || typeof v.grade === 'string') &&
      (typeof v.bestScore === 'undefined' || typeof v.bestScore === 'number') &&
      typeof v.completed === 'boolean' &&
      typeof v.visits === 'number' && Number.isFinite(v.visits) &&
      typeof v.lastPlayed === 'string'
    );
  } catch {
    return [];
  }
}

export function saveSavedLevels(levels: SavedLevel[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(levels));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export function recordLevelVisit(shift: number, archetypeName: string, patternName: string): SavedLevel[] {
  const levels = loadSavedLevels();
  const seed = seedForShift(shift);
  const seedPhrase = seedPhraseForShift(shift);
  const now = new Date().toISOString();
  const existing = levels.find((l) => l.shift === shift);
  const entry: SavedLevel = existing
    ? {
        ...existing,
        seed,
        seedPhrase,
        archetypeName,
        patternName,
        visits: existing.visits + 1,
        lastPlayed: now,
      }
    : {
        shift,
        seed,
        seedPhrase,
        archetypeName,
        patternName,
        completed: false,
        visits: 1,
        lastPlayed: now,
      };
  const updated = existing ? levels.map((l) => (l.shift === shift ? entry : l)) : [...levels, entry];
  saveSavedLevels(updated);
  return updated;
}

export function recordLevelResult(shift: number, grade: ShiftGrade, score: number, archetypeName: string, patternName: string): SavedLevel[] {
  const levels = loadSavedLevels();
  const seed = seedForShift(shift);
  const seedPhrase = seedPhraseForShift(shift);
  const now = new Date().toISOString();
  const existing = levels.find((l) => l.shift === shift);
  const entry: SavedLevel = existing
    ? {
        ...existing,
        seed,
        seedPhrase,
        archetypeName,
        patternName,
        completed: true,
        grade: gradeRank(grade) > gradeRank(existing.grade ?? 'F') ? grade : existing.grade,
        bestScore: Math.max(existing.bestScore ?? 0, score),
        visits: existing.visits + 1,
        lastPlayed: now,
      }
    : {
        shift,
        seed,
        seedPhrase,
        archetypeName,
        patternName,
        grade,
        bestScore: score,
        completed: true,
        visits: 1,
        lastPlayed: now,
      };
  const updated = existing ? levels.map((l) => (l.shift === shift ? entry : l)) : [...levels, entry];
  saveSavedLevels(updated);
  return updated;
}

export function leaderboardFromLevels(levels: SavedLevel[]): LeaderboardEntry[] {
  return levels
    .filter((l) => l.completed)
    .sort((a, b) => {
      const ar = gradeRank(a.grade ?? 'F');
      const br = gradeRank(b.grade ?? 'F');
      if (br !== ar) return br - ar;
      return (b.bestScore ?? 0) - (a.bestScore ?? 0);
    })
    .map((l) => ({
      shift: l.shift,
      seedPhrase: l.seedPhrase,
      grade: l.grade ?? 'F',
      bestScore: l.bestScore ?? 0,
      archetypeName: l.archetypeName,
      patternName: l.patternName,
    }));
}
