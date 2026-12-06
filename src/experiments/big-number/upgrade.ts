import {
  LIMIT,
  ONE,
  ZERO,
  add,
  compare,
  divide,
  fromNumber,
  fromParts,
  isLimit,
  multiply,
  power,
  subtract,
  type Big,
} from './bigNumber.ts'
import type { Pricing, StatSpec } from './config.ts'
import { effectText } from './format.ts'

/**
 * 스탯의 최대 레벨. 한 단계 비용(기본 × 비율^레벨)이 한계에 닿기 전까지만 올릴 수 있다:
 * 올림((log10 한계 − log10 기본비용) ÷ log10 비율). 일반 정수가 정확히 다룰 수 있는 한계도 넘지 않는다.
 * 스탯에 `maxLevel` 이 있으면 그것과 위 값 중 작은 쪽.
 * 두 로그를 따로 구해 빼면 1e16 근처에서 가수 부분이 사라지므로, 지수 차이(정수)와 가수의 로그 차이를 나눠서 구한다.
 * 티어가 있는 스탯은 티어들의 최대 레벨을 모두 더한 값이다(저장 레벨 기준. 화면의 레벨은 티어마다 0 부터).
 */
export function levelCap(stat: StatSpec): number {
  if (stat.tiers !== undefined) return stat.tiers.reduce((sum, tier) => sum + tier.maxLevel, 0)
  const digitsLeft =
    3 * (LIMIT.exponent - stat.baseCost.exponent) +
    (Math.log10(LIMIT.mantissa) - Math.log10(stat.baseCost.mantissa))
  const steps = digitsLeft / Math.log10(stat.ratio)
  const byCost = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.ceil(steps)))
  return Math.min(byCost, stat.maxLevel ?? Infinity)
}

/**
 * 레벨이 속한 구간: 티어가 없는 스탯은 전체가 한 구간이고, 있는 스탯은 티어마다 한 구간이다.
 * `start`·`end` 는 저장 레벨(티어를 이어 붙인 숫자) 기준이고, 화면에 보일 레벨은 `level - start` 로 티어마다 0 부터 센다.
 */
export interface Segment extends Pricing {
  /** 몇 번째 구간인가 (0 부터. 티어 I 이 0) */
  index: number
  /** 구간이 시작하는 저장 레벨 */
  start: number
  /** 구간이 끝나는 저장 레벨. 이 레벨에 닿으면 다음 구간(티어)이 열리고 그 레벨은 0 부터 시작한다 */
  end: number
  /** 화면에 보여 줄 이름. 티어가 있으면 앞말이 붙는다 (`초급 공격력 강화`) */
  name: string
  /** 화면에 보여 줄 효과 글자. 그 구간의 레벨당 효과에서 만든다 */
  effect: string
}

/**
 * 저장 레벨 level 이 속한 구간. 구간의 끝 레벨은 다음 구간에 속한다(저장 레벨이 초급의 최대 레벨과 같으면 중급의 레벨 0).
 * 마지막 구간의 끝 레벨(최대)과 그 너머는 마지막 구간으로 본다. 입력은 바꾸지 않는다.
 */
export function segmentOf(stat: StatSpec, level: number): Segment {
  if (stat.tiers === undefined) {
    const effect = effectText(stat.effect, stat.perLevel ?? ONE)
    return { ...stat, effect, index: 0, start: 0, end: levelCap(stat) }
  }
  let start = 0
  const last = stat.tiers.length - 1
  for (let index = 0; index <= last; index++) {
    const tier = stat.tiers[index]
    const end = start + tier.maxLevel
    if (level < end || index === last) {
      const effect = effectText(stat.effect, tier.perLevel)
      return { ...tier, effect, index, start, end, name: `${tier.prefix} ${stat.name}` }
    }
    start = end
  }
  throw new Error('티어가 하나도 없는 스탯') // 타입이 막아 주므로 닿지 않는다
}

/**
 * 화면에 보일 스탯 칸: `stats` 의 번호를 보이는 순서로 돌려준다. `levels` 는 `stats` 와 같은 순서의 저장 레벨이다.
 * `replaces` 가 있는 스탯은 평소에는 숨고, 대상 스탯이 최대 레벨이 되면 대상 대신 그 자리에 나온다.
 */
export function visibleStats(stats: readonly StatSpec[], levels: readonly number[]): number[] {
  const replaces = (stat: StatSpec) => (stat.tiers === undefined ? stat.replaces : undefined)
  return stats.flatMap((stat, index) => {
    if (replaces(stat) !== undefined) return []
    const next = stats.findIndex((other) => replaces(other) === stat.id)
    return next >= 0 && levels[index] >= levelCap(stat) ? [next] : [index]
  })
}

/** 레벨 level 에서 지금 구간 끝까지 남은 단계 수 (최대 레벨이면 0) */
export function stepsLeft(stat: StatSpec, level: number): number {
  return Math.max(0, segmentOf(stat, level).end - level)
}

/**
 * 더하는 스탯(효과 종류 add, percent, exponent)의 레벨 level 까지 올린 효과 합.
 * 티어가 있는 스탯은 티어마다 그 티어에서 올린 레벨 × 티어의 `perLevel` 을 더하고, 없는 스탯은 레벨 × `perLevel`(생략하면 1)이다.
 */
export function bonusOf(stat: StatSpec, level: number): Big {
  if (stat.tiers === undefined) return multiply(stat.perLevel ?? ONE, fromNumber(level))
  let total = ZERO
  let start = 0
  for (const tier of stat.tiers) {
    const done = Math.min(Math.max(level - start, 0), tier.maxLevel)
    total = add(total, multiply(tier.perLevel, fromNumber(done)))
    start += tier.maxLevel
  }
  return total
}

/** 더하는 값이 있는 곡선에서, 이 단계 수 이하의 총비용은 합 공식 대신 한 단계씩 더해서 구한다(오차가 작다) */
const SMALL_COUNT = 64

/**
 * 구간 안에서 local 번째(0 부터) 단계의 비용.
 * 더하는 값이 있으면 `다음 = 이전 × 비율 + 더하는 값` 의 닫힌 식 `기본 × 비율^local + 더하는 값 × (비율^local − 1) ÷ (비율 − 1)` 로 구한다.
 * (기본 + k) × 비율^local − k 꼴로 쓰면 local 이 작을 때 큰 두 수를 빼서 오차가 커지고, 처음 비용 10 이 10.000000000000009 가 된다.
 * (비율^local − 1) ÷ (비율 − 1) 은 두 쪽의 같은 오차가 서로 지워져서 local = 0 이면 정확히 0, 1 이면 정확히 1 이다.
 */
export function localCost(pricing: Pricing, local: number): Big {
  const growth = power(fromNumber(pricing.ratio), local)
  const grown = multiply(pricing.baseCost, growth)
  const added = pricing.costAdd ?? 0
  if (added === 0) return grown
  const ratio = fromNumber(pricing.ratio)
  const series = divide(subtract(growth, ONE), subtract(ratio, ONE))
  return add(grown, multiply(fromNumber(added), series))
}

/**
 * 다음 티어의 처음 비용: 앞 티어 마지막 단계(맨 끝 레벨 직전)의 비용 `last` 의 가수에 자리를 하나 더하고(0 을 붙임)
 * 값을 내려 1·10·100 으로 맞춘다. 가수가 한 자리면 10, 두 자리면 100, 세 자리면 1000(= 다음 단위의 1.00).
 * 예: 2.27V → 10.00V, 20.95B → 100.00B, 842.59F → 1.00G, 309.26G → 1.00H.
 */
export function startAfter(last: Big): Big {
  const digits = String(Math.floor(last.mantissa)).length
  return fromParts(10 ** digits, last.exponent)
}

/** 레벨 level 에서 한 단계 올리는 비용: 그 레벨이 속한 구간의 곡선에서, 구간의 처음부터 센 레벨로 구한다 */
export function stepCost(stat: StatSpec, level: number): Big {
  const segment = segmentOf(stat, level)
  return localCost(segment, level - segment.start)
}

/**
 * 레벨 level 에서 count 단계(1 이상의 정수) 올리는 총비용. 반복해서 더하지 않고 등비수열의 합 공식 한 번으로 구한다:
 * 기본 × 비율^level × (비율^count − 1) ÷ (비율 − 1). count = 1 이면 합 공식을 쓰지 않는다. (비율이 1에 가까울 때 빼기 오차를 피함)
 * 더하는 값(`costAdd`)이 있으면 (기본 + k) × 비율^level × (비율^count − 1) ÷ (비율 − 1) − k × count (k = 더하는 값 ÷ (비율 − 1)).
 * 단, 더하는 값이 있고 단계가 `SMALL_COUNT` 이하면 이 식이 큰 두 수를 빼서 오차가 커지므로 한 단계씩 더한다.
 * 티어가 있는 스탯은 한 구간 안에서만 계산한다: 구간 끝을 넘으면 RangeError(구매 쪽에서 구간 끝까지로 줄인다).
 */
export function costOf(stat: StatSpec, level: number, count: number): Big {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`올릴 단계는 1 이상의 정수여야 함: ${count}`)
  }
  const segment = segmentOf(stat, level)
  if (stat.tiers !== undefined && level + count > segment.end) {
    throw new RangeError(
      `한 구간(${segment.name}) 끝을 넘는 강화: ${level} + ${count} > ${segment.end}`,
    )
  }
  const first = stepCost(stat, level)
  if (count === 1) return first
  const added = segment.costAdd ?? 0
  if (added !== 0 && count <= SMALL_COUNT) {
    // 더하는 값이 있는 곡선의 적은 단계: 합 공식은 큰 두 수를 빼서 오차가 커지므로 한 단계씩 더한다
    let total = first
    for (let step = 1; step < count; step++) total = add(total, stepCost(stat, level + step))
    return total
  }
  const ratio = fromNumber(segment.ratio)
  const local = level - segment.start
  const series = divide(subtract(power(ratio, count), ONE), subtract(ratio, ONE))
  if (added === 0) return multiply(first, series)
  const k = fromNumber(added / (segment.ratio - 1))
  const grown = multiply(multiply(add(segment.baseCost, k), power(ratio, local)), series)
  return subtract(grown, multiply(k, fromNumber(count)))
}

/**
 * 재화로 살 수 있는 가장 큰 단계 수. 요청(requested, 1 이상의 정수)과 지금 구간(티어)의 끝까지 남은 단계 중 작은 쪽 안에서 찾는다.
 * 총비용이 한계에 닿지 않고 재화 이하여야 살 수 있다(딱 같아도 됨). 1단계도 못 사거나 최대 레벨이면 0.
 * 총비용은 단계가 늘수록 커지므로 이분 탐색으로 찾는다: 요청 전부를 살 수 있으면 바로 끝나고, 아니면 `costOf` 를 몇 번만 더 부른다.
 */
export function affordableCount(
  stat: StatSpec,
  level: number,
  requested: number,
  balance: Big,
): number {
  const room = Math.min(requested, stepsLeft(stat, level))
  if (!(room >= 1)) return 0
  const fits = (count: number) => {
    const cost = costOf(stat, level, count)
    return !isLimit(cost) && compare(cost, balance) <= 0
  }
  if (fits(room)) return room
  if (!fits(1)) return 0
  let low = 1 // 살 수 있음
  let high = room - 1 // room 은 못 삼
  while (low < high) {
    // low + high 는 2^53 을 넘으면 정밀도를 잃어 mid 가 low 와 같아지고 탐색이 끝나지 않는다(MAX 는 단계 수가 9e15 까지 간다). 차이로 구한다
    const mid = low + Math.ceil((high - low) / 2)
    if (fits(mid)) low = mid
    else high = mid - 1
  }
  return low
}

export type Purchase =
  | { ok: true; count: number; cost: Big; balance: Big; level: number }
  | { ok: false; reason: 'maxed' | 'limit' | 'insufficient' }

/**
 * 구매 요청(requested 단계, 1 이상의 정수)을 판단한다. 재화가 모자라면 살 수 있는 만큼만 산다(`affordableCount`).
 * 1. 최대 레벨이면 거절('maxed')
 * 2. 1단계도 못 사면 거절: 한 단계 비용이 한계에 닿았으면 'limit', 재화가 모자라면 'insufficient'
 * 3. 그 밖에는 요청, 지금 구간(티어)의 끝까지 남은 단계, 재화로 살 수 있는 단계 중 가장 작은 만큼 산다
 *    (총비용이 한계에 닿는 단계 수는 제외하고, 비용이 재화와 딱 같으면 재화가 0 이 된다)
 */
export function planPurchase(
  stat: StatSpec,
  level: number,
  requested: number,
  balance: Big,
): Purchase {
  if (level >= levelCap(stat)) return { ok: false, reason: 'maxed' }
  const count = affordableCount(stat, level, requested, balance)
  if (count === 0) {
    return { ok: false, reason: isLimit(stepCost(stat, level)) ? 'limit' : 'insufficient' }
  }
  const cost = costOf(stat, level, count)
  return { ok: true, count, cost, balance: subtract(balance, cost), level: level + count }
}

/** 강화 버튼에 보일 것 */
export interface Preview {
  /** 버튼 글자의 단계 수. 못 살 때는 1 */
  count: number
  /** 그 단계 수의 총비용 */
  cost: Big
  /** 누르면 실제로 사지는가 (1단계도 못 사면 false) */
  affordable: boolean
}

/**
 * 강화 버튼에 보일 단계 수와 비용. 살 수 있으면 살 수 있는 만큼(요청보다 작을 수 있음), 1단계도 못 사면 1단계와 그 비용(흐리게 보이게).
 * 최대 레벨이거나 한 단계 비용이 한계에 닿았으면 버튼을 막으므로 null.
 */
export function previewPurchase(
  stat: StatSpec,
  level: number,
  requested: number,
  balance: Big,
): Preview | null {
  if (level >= levelCap(stat) || isLimit(stepCost(stat, level))) return null
  const count = affordableCount(stat, level, requested, balance)
  if (count === 0) return { count: 1, cost: stepCost(stat, level), affordable: false }
  return { count, cost: costOf(stat, level, count), affordable: true }
}
