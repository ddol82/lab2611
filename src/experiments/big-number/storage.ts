/** localStorage 중 쓰는 부분만. 검증 스크립트에서는 가짜 저장소를 넣는다 */
export interface GameStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** 브라우저 저장소. 사생활 보호 모드 등으로 접근 자체가 막히면 null */
export function browserStorage(): GameStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}
