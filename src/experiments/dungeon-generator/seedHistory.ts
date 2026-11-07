import { isValidSeed } from './seed.ts'

/** 히스토리에 남기는 시드의 최대 개수 */
export const HISTORY_LIMIT = 10

const STORAGE_KEY = 'lab2611:dungeon-generator:seed-history'

/** localStorage 중 쓰는 부분만. 검증 스크립트에서는 가짜 저장소를 넣는다 */
export interface HistoryStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** 새 시드를 맨 앞에 넣고 10개를 넘으면 오래된 것부터 뺀다. 이미 있는 시드는 제자리에 그대로 둔다 */
export function addToHistory(history: readonly string[], seed: string): string[] {
  if (history.includes(seed)) return [...history]
  return [seed, ...history].slice(0, HISTORY_LIMIT)
}

/** 저장된 글자를 시드 목록으로 되돌린다. 망가졌거나 엉뚱한 값은 걸러 내고 limit 개까지만 남긴다 */
export function parseSeedList(raw: string | null, limit: number): string[] {
  if (raw === null) return []
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  const seeds = value.filter(
    (item): item is string => typeof item === 'string' && isValidSeed(item),
  )
  return [...new Set(seeds)].slice(0, limit)
}

/** 브라우저 저장소. 사생활 보호 모드 등으로 접근 자체가 막히면 null */
export function browserStorage(): HistoryStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** 저장소에서 시드 목록을 읽는다. 저장소가 없거나 읽기에 실패하면 빈 목록 */
export function loadSeedList(storage: HistoryStorage | null, key: string, limit: number): string[] {
  try {
    return parseSeedList(storage?.getItem(key) ?? null, limit)
  } catch {
    return []
  }
}

/** 저장소에 시드 목록을 쓴다. 실패해도 화면은 계속 쓸 수 있어야 하므로 조용히 넘어간다 */
export function saveSeedList(
  storage: HistoryStorage | null,
  key: string,
  seeds: readonly string[],
): void {
  try {
    storage?.setItem(key, JSON.stringify(seeds))
  } catch {
    // 저장 공간이 없거나 막힌 경우: 이번 방문 동안만 기억한다
  }
}

export const parseHistory = (raw: string | null): string[] => parseSeedList(raw, HISTORY_LIMIT)

export const loadHistory = (storage: HistoryStorage | null): string[] =>
  loadSeedList(storage, STORAGE_KEY, HISTORY_LIMIT)

export const saveHistory = (storage: HistoryStorage | null, history: readonly string[]): void =>
  saveSeedList(storage, STORAGE_KEY, history)
