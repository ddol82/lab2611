/** 입자 수의 최솟값 */
export const MIN_COUNT = 10
/** 입자 수의 최댓값 (처음 화면에 있던 수) */
export const MAX_COUNT = 400

/** 옵션 패널 슬라이더의 간격 (개). `MIN_COUNT` 와 `MAX_COUNT` 모두 이 간격에 맞아서 양 끝까지 갈 수 있다 */
export const COUNT_STEP = 10

/** 입자 수를 `MIN_COUNT`~`MAX_COUNT` 정수로 맞춘다. 숫자가 아니면 전부(`MAX_COUNT`) */
export function clampCount(count: number): number {
  if (Number.isNaN(count)) return MAX_COUNT
  return Math.min(MAX_COUNT, Math.max(MIN_COUNT, Math.round(count)))
}

/**
 * 입자 목록을 `count` 개(`clampCount` 로 맞춘 수)로 늘리거나 줄인 새 목록. 줄이면 앞쪽 입자를 그대로 두고
 * 뒤를 버리고, 늘리면 기존 입자는 그대로 두고 `create` 로 만든 새 입자만 뒤에 더한다. 입력은 바꾸지 않는다.
 */
export function resizeParticles<T>(items: readonly T[], count: number, create: () => T): T[] {
  const target = clampCount(count)
  if (items.length >= target) return items.slice(0, target)
  const grown = [...items]
  while (grown.length < target) grown.push(create())
  return grown
}
