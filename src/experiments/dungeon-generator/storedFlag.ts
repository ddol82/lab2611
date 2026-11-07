import type { HistoryStorage } from './seedHistory.ts'

/** 저장된 글자를 true/false 로 되돌린다. "true"/"false" 가 아니면 없는 값(null) */
export function parseFlag(raw: string | null): boolean | null {
  if (raw === 'true') return true
  if (raw === 'false') return false
  return null
}

/** 저장소에서 true/false 설정을 읽는다. 저장소가 없거나 읽기에 실패하거나 값이 망가졌으면 없는 값(null) */
export function loadFlag(storage: HistoryStorage | null, key: string): boolean | null {
  try {
    return parseFlag(storage?.getItem(key) ?? null)
  } catch {
    return null
  }
}

/** true/false 설정을 저장한다. 실패해도 화면은 계속 쓸 수 있어야 하므로 조용히 넘어간다 */
export function saveFlag(storage: HistoryStorage | null, key: string, value: boolean): void {
  try {
    storage?.setItem(key, String(value))
  } catch {
    // 저장 공간이 없거나 막힌 경우: 이번 방문 동안만 기억한다
  }
}
