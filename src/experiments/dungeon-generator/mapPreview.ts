import { loadFlag, saveFlag } from './storedFlag.ts'
import type { HistoryStorage } from './seedHistory.ts'

/**
 * 임시 옵션 "맵 미리보기": 켜면 아직 모르는 방과 길도 아주 투명하게 전부 보여 준다(시드 테스트용).
 * 나중에 이 옵션과 지도의 임시 표시를 함께 지운다.
 */
export const MAP_PREVIEW_KEY = 'lab2611:dungeon-generator:map-preview'

/** 저장된 값을 읽는다. 값이 없거나 읽을 수 없으면 켜짐(지금까지와 같은 동작) */
export function loadMapPreview(storage: HistoryStorage | null): boolean {
  return loadFlag(storage, MAP_PREVIEW_KEY) ?? true
}

export function saveMapPreview(storage: HistoryStorage | null, value: boolean): void {
  saveFlag(storage, MAP_PREVIEW_KEY, value)
}
