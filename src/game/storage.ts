import { formatShortHash } from './fixed';
import { LOOM_IMPORT_TICKS, ReplayTape, encodeTapeToken } from './replay';

export interface HighScoreEntry {
  id: string;
  score: number;
  seed: number;
  scenario: number;
  ticks: number;
  victory: boolean;
  sector: number;
  kills: number;
  clutches: number;
  maxCombo: number;
  hashHex: string;
  tapeToken: string;
  createdAt: number;
}

const SCORES_KEY = 'ticklock_platformer_scores_v2';
const MUTE_KEY = 'ticklock_muted_v2';
const MAX_ENTRIES = 25;
const MAX_PER_COURSE = 5;

function sortedCourseScores(entries: HighScoreEntry[]): HighScoreEntry[] {
  const counts = new Map<number, number>();
  return entries
    .sort((a, b) => b.score - a.score || a.ticks - b.ticks)
    .filter((entry) => {
      const course = entry.scenario ?? 0;
      const count = counts.get(course) ?? 0;
      if (count >= MAX_PER_COURSE) return false;
      counts.set(course, count + 1);
      return true;
    })
    .slice(0, MAX_ENTRIES);
}

export function loadHighScores(): HighScoreEntry[] {
  try {
    const raw = localStorage.getItem(SCORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortedCourseScores(parsed
      .filter(
        (item): item is HighScoreEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.score === 'number' &&
          typeof item.tapeToken === 'string'
      ));
  } catch {
    return [];
  }
}

export function saveHighScoreFromTape(tape: ReplayTape): {
  entries: HighScoreEntry[];
  entryId: string;
  isNewBest: boolean;
  rank: number;
} {
  const existing = loadHighScores();
  const prevBest = Math.max(0, ...existing.filter((e) => (e.scenario ?? 0) === tape.scenario).map((e) => e.score));
  const entryId = `${Date.now()}-${tape.seed}-${tape.finalTick}`;

  let token = '';
  try {
    const encoded = encodeTapeToken(tape);
    if (tape.scenario === 12) {
      if (tape.finalTick <= LOOM_IMPORT_TICKS && encoded.length <= 120000) token = encoded;
    } else if (encoded.length <= 7000) token = encoded;
  } catch {
    token = '';
  }

  const nextEntry: HighScoreEntry = {
    id: entryId,
    score: tape.score,
    seed: tape.seed,
    scenario: tape.scenario,
    ticks: tape.finalTick,
    victory: tape.victory,
    sector: tape.sector,
    kills: tape.kills,
    clutches: tape.clutchMoments.length,
    maxCombo: tape.maxCombo,
    hashHex: formatShortHash(tape.finalHash),
    tapeToken: token,
    createdAt: Date.now(),
  };

  const merged = sortedCourseScores([...existing, nextEntry]);

  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota issues gracefully.
  }

  return {
    entries: merged,
    entryId,
    isNewBest: tape.score > 0 && tape.score > prevBest,
    rank: merged.findIndex((e) => e.id === entryId),
  };
}

export function clearHighScores(): void {
  try {
    localStorage.removeItem(SCORES_KEY);
  } catch {
    // Ignore
  }
}

export function loadMutedPref(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMutedPref(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore
  }
}
