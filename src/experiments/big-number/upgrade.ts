import {
  LIMIT,
  ONE,
  ZERO,
  compare,
  divide,
  fromNumber,
  isLimit,
  multiply,
  power,
  subtract,
  type Big,
} from './bigNumber.ts'
import type { StatSpec } from './config.ts'

/**
 * 스탯의 최대 레벨. 한 단계 비용(기본 × 비율^레벨)이 한계에 닿기 전까지만 올릴 수 있다:
 * 올림((log10 한계 − log10 기본비용) ÷ log10 비율). 일반 정수가 정확히 다룰 수 있는 한계도 넘지 않는다.
 * 스탯에 `maxLevel` 이 있으면 그것과 위 값 중 작은 쪽.
 * 두 로그를 따로 구해 빼면 1e16 근처에서 가수 부분이 사라지므로, 지수 차이(정수)와 가수의 로그 차이를 나눠서 구한다.
 */
export function levelCap(stat: StatSpec): number {
  const digitsLeft =
    3 * (LIMIT.exponent - stat.baseCost.exponent) +
    (Math.log10(LIMIT.mantissa) - Math.log10(stat.baseCost.mantissa))
  const steps = digitsLeft / Math.log10(stat.ratio)
  const byCost = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.ceil(steps)))
  return Math.min(byCost, stat.maxLevel ?? Infinity)
}

/** 레벨 level 에서 한 단계 올리는 비용: 기본 × 비율^level */
export function stepCost(stat: StatSpec, level: number): Big {
  return multiply(stat.baseCost, power(fromNumber(stat.ratio), level))
}

/**
 * 레벨 level 에서 count 단계(1 이상의 정수) 올리는 총비용. 반복해서 더하지 않고 등비수열의 합 공식 한 번으로 구한다:
 * 기본 × 비율^level × (비율^count − 1) ÷ (비율 − 1). count = 1 이면 합 공식을 쓰지 않는다. (비율이 1에 가까울 때 빼기 오차를 피함)
 */
export function costOf(stat: StatSpec, level: number, count: number): Big {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`올릴 단계는 1 이상의 정수여야 함: ${count}`)
  }
  const first = stepCost(stat, level)
  if (count === 1) return first
  const ratio = fromNumber(stat.ratio)
  const series = divide(subtract(power(ratio, count), ONE), subtract(ratio, ONE))
  return multiply(first, series)
}

export type Purchase =
  | { ok: true; count: number; cost: Big; balance: Big; level: number }
  | { ok: false; reason: 'maxed' | 'limit' | 'insufficient' }

/**
 * 구매 요청(requested 단계, 1 이상의 정수)을 판단한다. 전부 아니면 아예 사지 않는다.
 * 1. 최대 레벨이면 거절('maxed')
 * 2. 최대 레벨까지 남은 단계보다 많이 요청했으면 남은 단계만큼으로 줄인다
 * 3. 총비용이 한계에 닿았으면 거절('limit') — 보정된 비용이 재화와 같아져 통과하는 것을 막는다
 * 4. 재화에서 비용을 뺀 결과가 0 미만이면 거절('insufficient'), 딱 0 이면 구매된다
 */
export function planPurchase(
  stat: StatSpec,
  level: number,
  requested: number,
  balance: Big,
): Purchase {
  const cap = levelCap(stat)
  if (level >= cap) return { ok: false, reason: 'maxed' }
  const count = Math.min(requested, cap - level)
  const cost = costOf(stat, level, count)
  if (isLimit(cost)) return { ok: false, reason: 'limit' }
  const remaining = subtract(balance, cost)
  if (compare(remaining, ZERO) < 0) return { ok: false, reason: 'insufficient' }
  return { ok: true, count, cost, balance: remaining, level: level + count }
}

/** 티어 칸에 칠할 색: 티어 색이 정해진 스탯이 최대 레벨(`levelCap`)까지 올랐을 때만 그 색, 아니면 null */
export function tierColorOf(stat: StatSpec, level: number): string | null {
  if (stat.tierColor === undefined) return null
  return level >= levelCap(stat) ? stat.tierColor : null
}
