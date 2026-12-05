import { loadFlag, saveFlag } from './storedFlag.ts'
import type { HistoryStorage } from './seedHistory.ts'

/**
 * 옵션 "강조 효과": 방 미리보기의 문과 지도의 막다른 길 안내에 깜박이는 강조를 줄지.
 * 끄면 문은 마우스를 올릴 때만 강조되고, 지도에는 안내가 나오지 않는다.
 */
export const HIGHLIGHT_KEY = 'lab2611:dungeon-generator:highlight'

/** 저장된 값을 읽는다. 값이 없거나 읽을 수 없으면 켜짐 */
export function loadHighlight(storage: HistoryStorage | null): boolean {
  return loadFlag(storage, HIGHLIGHT_KEY) ?? true
}

export function saveHighlight(storage: HistoryStorage | null, value: boolean): void {
  saveFlag(storage, HIGHLIGHT_KEY, value)
}
