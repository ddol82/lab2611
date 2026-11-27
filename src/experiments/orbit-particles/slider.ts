/** 막대(range input)의 값이 전체에서 차지하는 자리(0~1). 채운 구간과 고를 수 없는 구간을 칠할 때 쓴다 */
export function rangeFraction(value: number, min: number, max: number): number {
  if (max <= min) return 0
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}
