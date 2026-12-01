import type { StatSpec } from './config.ts'
import { segmentOf } from './upgrade.ts'

/** 티어 하나의 모양 */
export interface Tier {
  /** 로마 숫자(`I` ~ `XI`). 접근성 이름에 쓴다 */
  numeral: string
  /** 칸 왼쪽 띠의 배경(CSS `background` 값). null 이면 띠를 그리지 않는다 */
  band: string | null
  /** 이름 위의 별 줄에 쓰는 글자 그대로. 비어 있으면 빈 줄 */
  stars: string
}

/** 위아래로 끝은 `end`, 가운데는 `center` 인 띠 배경 */
const gradient = (end: string, center: string) =>
  `linear-gradient(180deg, ${end} 0%, ${center} 50%, ${end} 100%)`

/**
 * 티어 표: 티어 I~XI 의 모양을 한 곳에 모아 둔다. 띠 색과 별을 바꾸려면 이 표의 그 줄만 고치면 된다(검사: verify.ts 의 `tiers:`).
 * - 띠: 티어 I 은 없음, II~VII 은 한 색(회색, 흰색, 연두색, 파란색, 밝은 보라색, 빨간색), VIII~XI 은 위아래 끝이 색이고
 *   가운데가 흰색(금색, 하늘색) 또는 그 색에 가까운 어두운 검정(보라색, 루비색)인 그라데이션.
 * - 별(금색 고정, 다섯 칸 안): 티어 II~VI 은 빈 별(☆)을 하나씩 채워 VI 에서 다섯 개, VII~XI 은 맨 앞 ☆ 부터 ★ 로 바꿔 XI 에서 ★★★★★.
 */
export const TIERS: readonly Tier[] = [
  { numeral: 'I', band: null, stars: '' },
  { numeral: 'II', band: '#5f6472', stars: '☆' },
  { numeral: 'III', band: '#f4f5f9', stars: '☆☆' },
  { numeral: 'IV', band: '#8be04e', stars: '☆☆☆' },
  { numeral: 'V', band: '#3d7bff', stars: '☆☆☆☆' },
  { numeral: 'VI', band: '#b794ff', stars: '☆☆☆☆☆' },
  { numeral: 'VII', band: '#ff4d4d', stars: '★☆☆☆☆' },
  { numeral: 'VIII', band: gradient('#f5c451', '#ffffff'), stars: '★★☆☆☆' },
  { numeral: 'IX', band: gradient('#4fc3ff', '#ffffff'), stars: '★★★☆☆' },
  { numeral: 'X', band: gradient('#9b4dff', '#1c0a33'), stars: '★★★★☆' },
  { numeral: 'XI', band: gradient('#e0115f', '#2e0614'), stars: '★★★★★' },
]

/** 가장 높은 티어 (티어 XI) */
export const MAX_TIER = TIERS.length

/** 티어 번호(1 = 티어 I)에 맞는 표의 한 줄. 1 미만이나 숫자가 아니면 티어 I, 11 을 넘으면 티어 XI, 소수는 내린다 */
export function tierInfo(tier: number): Tier {
  if (!(tier >= 1)) return TIERS[0]
  return TIERS[Math.min(MAX_TIER, Math.floor(tier)) - 1]
}

/**
 * 스탯의 지금 티어(1 = 티어 I). 티어가 있는 스탯은 레벨이 속한 구간의 번호이고(초급 = 티어 I, 숙련 = 티어 II),
 * 앞 티어를 최대 레벨까지 올리면 다음 티어가 된다. 마지막 티어를 최대까지 올려도 그 위 티어는 아직 없다.
 * 티어가 없는 스탯은 `fixedTier` 가 있으면 늘 그 티어이고, 없으면 티어 I.
 */
export function tierOf(stat: StatSpec, level: number): number {
  if (stat.tiers === undefined) return stat.fixedTier ?? 1
  return segmentOf(stat, level).index + 1
}
