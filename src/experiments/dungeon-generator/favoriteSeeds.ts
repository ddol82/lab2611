import { loadSeedList, saveSeedList, type HistoryStorage } from './seedHistory.ts'

/** 관심 시드로 남길 수 있는 최대 개수 */
export const FAVORITE_LIMIT = 10

const STORAGE_KEY = 'lab2611:dungeon-generator:favorite-seeds'

/**
 * 관심 시드를 넣거나 뺀다. 이미 있으면 빼고, 없으면 맨 앞에 넣는다.
 * 가득 찬 목록에는 새 시드를 넣지 않는다. (직접 고른 시드를 말없이 밀어내지 않기 위해)
 */
export function toggleFavorite(favorites: readonly string[], seed: string): string[] {
  if (favorites.includes(seed)) return favorites.filter((item) => item !== seed)
  if (favorites.length >= FAVORITE_LIMIT) return [...favorites]
  return [seed, ...favorites]
}

/** 토글이 실제로 바꿀 수 있는지. 가득 찬 목록에 새 시드를 넣는 경우만 false */
export function canToggleFavorite(favorites: readonly string[], seed: string): boolean {
  return favorites.includes(seed) || favorites.length < FAVORITE_LIMIT
}

export const loadFavorites = (storage: HistoryStorage | null): string[] =>
  loadSeedList(storage, STORAGE_KEY, FAVORITE_LIMIT)

export const saveFavorites = (storage: HistoryStorage | null, favorites: readonly string[]): void =>
  saveSeedList(storage, STORAGE_KEY, favorites)
