/**
 * 랜덤 연출: 새 랜덤 시드를 입력칸에 한 글자씩 "쳐 넣는" 일정.
 * 글자 수만큼 단계가 있고, 전체가 RANDOM_REVEAL_MS 안에 균등하게 나뉜다.
 * 첫 글자는 바로 들어가고, 연출이 끝나는 시각(RANDOM_REVEAL_MS)에 입력칸을 비우고 시드를 바꾼다.
 */

/** 연출 전체 시간(ms) */
export const RANDOM_REVEAL_MS = 500

export interface RevealStep {
  /** 이 시각(ms, 연출 시작부터)에 입력칸에 보여 줄 글자 */
  text: string
  atMs: number
}

/** 시드를 한 글자씩 입력하는 단계들. 빈 시드는 단계가 없다 */
export function revealSteps(seed: string, totalMs: number = RANDOM_REVEAL_MS): RevealStep[] {
  const interval = totalMs / seed.length
  return Array.from(seed, (_, index) => ({
    text: seed.slice(0, index + 1),
    atMs: index * interval,
  }))
}
