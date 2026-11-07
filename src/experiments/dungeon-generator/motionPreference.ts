import { loadFlag, parseFlag, saveFlag } from './storedFlag.ts'
import type { HistoryStorage } from './seedHistory.ts'

export const REDUCED_MOTION_KEY = 'lab2611:dungeon-generator:reduced-motion'

/** 저장된 글자를 값으로 되돌린다. "true"/"false" 가 아니면 없는 값(null) */
export const parseReducedMotion = parseFlag

/** 직접 고른 값이 있으면 그 값, 없으면 컴퓨터의 "움직임 줄이기" 설정을 따른다 */
export function resolveReducedMotion(stored: boolean | null, systemPrefers: boolean): boolean {
  return stored ?? systemPrefers
}

/** 저장소에서 직접 고른 값을 읽는다. 저장소가 없거나 읽기에 실패하면 없는 값 */
export function loadReducedMotion(storage: HistoryStorage | null): boolean | null {
  return loadFlag(storage, REDUCED_MOTION_KEY)
}

/** 직접 고른 값을 저장한다. 실패해도 화면은 계속 쓸 수 있어야 하므로 조용히 넘어간다 */
export function saveReducedMotion(storage: HistoryStorage | null, value: boolean): void {
  saveFlag(storage, REDUCED_MOTION_KEY, value)
}

/** 컴퓨터(브라우저)에 "움직임 줄이기"가 켜져 있는지. 알 수 없으면 false */
export function systemPrefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  } catch {
    return false
  }
}
