import {
  ONE,
  ZERO,
  add,
  compare,
  divide,
  fromNumber,
  log10Big,
  multiply,
  power,
  subtract,
  type Big,
} from './bigNumber.ts'
import type { Hit } from './combat.ts'

export const DUMMY_BASE_HEALTH = 100

// ---- 보상: 더미의 체력을 모두 깎아 레벨이 오를 때 얻는 재화. 아래 두 값은 직접 바꿔 가며 실험하는 값이다 ----
/** 레벨 1 을 깼을 때의 보상 */
export const DUMMY_REWARD_BASE = 100
/** 레벨이 오를 때마다 보상에 곱해지는 비율 (1 이면 레벨마다 같다) */
export const DUMMY_REWARD_GROWTH = 1.5
/** 레벨이 오를 때마다 체력에 곱해지는 비율 */
export const DUMMY_GROWTH = 1.01
/** 비율 − 1. `DUMMY_GROWTH - 1` 로 빼면 부동소수 오차(1.05 − 1 = 0.05000000000000004)가 생겨서 값을 직접 적는다. DUMMY_GROWTH 를 바꾸면 같이 바꾼다 */
export const DUMMY_GROWTH_RATE = 0.01

/** 레벨 level(1 이상의 정수)의 체력: 100 × 성장^(level − 1) */
export function dummyHealth(level: number): Big {
  return multiply(fromNumber(DUMMY_BASE_HEALTH), power(fromNumber(DUMMY_GROWTH), level - 1))
}

/** 체력이 health 인 레벨부터 count 개 레벨을 클리어하는 데 드는 피해: health × (성장^count − 1) ÷ (성장 − 1) */
function clearedDamage(health: Big, count: number): Big {
  if (count === 1) return health // 합 공식은 성장 − 1 의 오차가 있어서 한 레벨은 그대로 쓴다
  const series = divide(
    subtract(power(fromNumber(DUMMY_GROWTH), count), ONE),
    fromNumber(DUMMY_GROWTH_RATE),
  )
  return multiply(health, series)
}

/**
 * 레벨 level 에서 이미 taken 만큼 입힌 더미에 damage 를 더 입힌 결과.
 * 체력을 넘은 피해는 다음 레벨로 이월되어 여러 레벨이 한꺼번에 오를 수 있다.
 * 올라가는 레벨 수는 반복하지 않고 등비합 공식을 뒤집어 한 번에 구한다:
 *   n = floor(log(1 + 총피해 × (성장 − 1) ÷ 체력) ÷ log 성장)
 * 딱 경계에서는 부동소수 오차로 n 이 1 어긋나 같은 위치를 다르게 쓸 수 있다(예: 레벨 3 의 시작 ↔ 레벨 2 의 끝).
 * 그 차이는 체력의 1e-9 이하이고 다음 타에서 저절로 사라지므로 따로 바로잡지 않는다.
 * 남은 값이 오차로 음수가 되면 0 으로 막는다.
 * `cleared` 는 이번에 깬 레벨 수(못 깼으면 0)이고, 보상을 셀 때 쓴다.
 */
export function applyDamage(
  level: number,
  taken: Big,
  damage: Big,
): { level: number; taken: Big; cleared: number } {
  const health = dummyHealth(level)
  const total = add(taken, damage)
  if (compare(total, health) < 0) return { level, taken: total, cleared: 0 }

  const ratio = add(ONE, divide(multiply(total, fromNumber(DUMMY_GROWTH_RATE)), health))
  const count = Math.max(1, Math.floor(log10Big(ratio) / Math.log10(DUMMY_GROWTH)))
  const rest = subtract(total, clearedDamage(health, count))
  return { level: level + count, taken: compare(rest, ZERO) < 0 ? ZERO : rest, cleared: count }
}

export interface Dummy {
  level: number
  /** 이번 레벨에서 이미 입힌 피해 */
  taken: Big
  totalDamage: Big
  hits: number
  last: Hit | null
}

export function newDummy(): Dummy {
  return { level: 1, taken: ZERO, totalDamage: ZERO, hits: 0, last: null }
}

/**
 * 깬 레벨들의 보상: `level` 부터 `count` 개 레벨, 레벨 L 의 보상은 기본 × 성장^(L − 1).
 * 여러 레벨은 반복하지 않고 등비수열의 합 공식 한 번으로 구한다: 첫 보상 × (성장^count − 1) ÷ (성장 − 1).
 * 성장이 1 이면 합 공식이 0 ÷ 0 이라 첫 보상 × count, 한 레벨은 그대로 쓴다. 깬 레벨이 없으면 0.
 * 기본과 성장은 인수로 받아서 검사가 설정 값에 묶이지 않는다(생략하면 위의 설정 값).
 */
export function dummyReward(
  level: number,
  count: number,
  base: number = DUMMY_REWARD_BASE,
  growth: number = DUMMY_REWARD_GROWTH,
): Big {
  if (!(count >= 1)) return ZERO
  const first = multiply(fromNumber(base), power(fromNumber(growth), level - 1))
  if (count === 1) return first
  if (growth === 1) return multiply(first, fromNumber(count))
  const ratio = fromNumber(growth)
  return multiply(first, divide(subtract(power(ratio, count), ONE), subtract(ratio, ONE)))
}

/** 한 타를 맞은 더미와 이번에 깬 레벨 수. 원래 값은 바꾸지 않는다 */
function strike(dummy: Dummy, hit: Hit): { dummy: Dummy; cleared: number } {
  const next = applyDamage(dummy.level, dummy.taken, hit.damage)
  return {
    dummy: {
      level: next.level,
      taken: next.taken,
      totalDamage: add(dummy.totalDamage, hit.damage),
      hits: dummy.hits + 1,
      last: hit,
    },
    cleared: next.cleared,
  }
}

/** 한 타를 맞은 더미. 원래 값은 바꾸지 않는다 */
export function hitDummy(dummy: Dummy, hit: Hit): Dummy {
  return strike(dummy, hit).dummy
}

/** 한 타를 맞은 더미와, 이번 타로 깬 레벨들의 보상(못 깼으면 0). 원래 값은 바꾸지 않는다 */
export function hitDummyWithReward(
  dummy: Dummy,
  hit: Hit,
  base: number = DUMMY_REWARD_BASE,
  growth: number = DUMMY_REWARD_GROWTH,
): { dummy: Dummy; reward: Big } {
  const { dummy: next, cleared } = strike(dummy, hit)
  return { dummy: next, reward: dummyReward(dummy.level, cleared, base, growth) }
}

/** 한 타 평균 피해. 아직 안 쳤으면 0 */
export function averageDamage(dummy: { totalDamage: Big; hits: number }): Big {
  return dummy.hits === 0 ? ZERO : divide(dummy.totalDamage, fromNumber(dummy.hits))
}
