import { sys } from 'cc';

export interface SavedGame { bestScore: number; musicEnabled: boolean; sfxEnabled: boolean }
export const SAVE_KEY = 'flying-bajie.save.v1';

export function normalizeSavedGame(value: unknown): SavedGame {
  const data = value && typeof value === 'object' ? value as Partial<SavedGame> : {};
  return {
    bestScore: typeof data.bestScore === 'number' && Number.isFinite(data.bestScore)
      ? Math.max(0, Math.min(1_000_000_000, Math.floor(data.bestScore))) : 0,
    musicEnabled: typeof data.musicEnabled === 'boolean' ? data.musicEnabled : true,
    sfxEnabled: typeof data.sfxEnabled === 'boolean' ? data.sfxEnabled : true,
  };
}

export function loadSavedGame(): SavedGame {
  try {
    const text = sys.localStorage.getItem(SAVE_KEY);
    return normalizeSavedGame(text ? JSON.parse(text) : null);
  } catch { return normalizeSavedGame(null); }
}

export function saveGame(value: SavedGame): boolean {
  try {
    sys.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, ...normalizeSavedGame(value) }));
    return true;
  } catch { return false; } // Storage failures must not interrupt gameplay.
}
