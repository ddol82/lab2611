import {
  ONE,
  ZERO,
  add,
  compare,
  divide,
  fromNumber,
  multiply,
  power,
  subtract,
  toNumber,
  type Big,
} from './bigNumber.ts'
import type { Hit } from './combat.ts'

/** 레벨 1 의 체력 */
export const DUMMY2_BASE_HEALTH = 100
/** 레벨이 오를 때마다 늘어나는 체력 */
export const DUMMY2_STEP = 9

/** 레벨 level(큰 수, 1 이상의 정수)의 체력: 100 + 증가량 × (level − 1) */
export function dummy2Health(level: Big): Big {
  return add(multiply(fromNumber(DUMMY2_STEP), level), fromNumber(DUMMY2_BASE_HEALTH - DUMMY2_STEP))
}

/** 큰 수를 정수로 내림한다. 1e15 이상은 가수가 정수 아래 자리를 담지 못하니 이미 정수로 본다 */
function floorBig(x: Big): Big {
  if (x.exponent >= 5) return x
  return fromNumber(Math.floor(toNumber(x)))
}

/** 남은 값이 총피해의 이 비율 이하이면 계산 오차로 본다(큰 수의 가수는 16자리쯤만 정확하다) */
const RESULT_NOISE = 1e-12

/** 체력이 health 인 레벨부터 count 개 레벨을 클리어하는 데 드는 피해(증가량 s): health + (health+s) + … = (s/2)·count² + (health − s/2)·count */
function clearedDamage(health: Big, count: Big): Big {
  const half = DUMMY2_STEP / 2
  return add(
    multiply(fromNumber(half), multiply(count, count)),
    multiply(subtract(health, fromNumber(half)), count),
  )
}

/**
 * 레벨 level 에서 이미 taken 만큼 입힌 더미2 에 damage 를 더 입힌 결과.
 * 체력을 넘은 피해는 다음 레벨로 이월되어 여러 레벨이 한꺼번에 오를 수 있다.
 * 올라가는 레벨 수 k 는 반복하지 않고 이차방정식 (s/2)k² + (h − s/2)k = 총피해 의 해로 한 번에 구한다(s = 증가량).
 * 근의 공식 (−b + √(b² + 2sD)) ÷ s 는 b 가 클 때 빼기에서 값이 사라지므로 같은 식인 2D ÷ (b + √(b² + 2sD)) 를 쓴다(b = h − s/2).
 * 레벨이 1e16 을 넘으면 `level + k` 가 값을 못 바꾸고 남은 값도 근사라서, 결과는 항상 0 이상으로만 막는다.
 * 딱 경계에서 k 가 1 어긋나도 따로 바로잡지 않는다(다음 타에서 사라짐).
 * 레벨이 클수록 합 공식의 오차가 커져서 남은 값이 음수이거나 새 레벨의 체력 이상으로 나올 수 있다(총피해의 1e-16 배쯤이 오차).
 * 그런 값은 믿을 수 없으니 0 으로 둔다(자세한 조건은 아래 `unknown`).
 */
export function applyDamage2(level: Big, taken: Big, damage: Big): { level: Big; taken: Big } {
  const health = dummy2Health(level)
  const total = add(taken, damage)
  if (compare(total, health) < 0) return { level, taken: total }

  const b = subtract(health, fromNumber(DUMMY2_STEP / 2))
  const root = power(add(multiply(b, b), multiply(fromNumber(2 * DUMMY2_STEP), total)), 0.5)
  const k = divide(multiply(fromNumber(2), total), add(b, root))
  const floored = floorBig(k)
  const count = compare(floored, ONE) < 0 ? ONE : floored
  const rest = subtract(total, clearedDamage(health, count))
  const next = add(level, count)
  // 남은 값이 0 미만이거나, 새 레벨의 체력 이상인데 총피해 대비 계산 오차 수준(NOISE)이면 믿을 수 없으니 0,
  // 즉 새 레벨의 체력이 가득 찬 것으로 둔다. 체력 이상이어도 오차보다 크면(k 가 1 모자라게 나온 경계) 그대로 둔다 — 다음 타가 처리한다
  const noise = multiply(total, fromNumber(RESULT_NOISE))
  const unknown =
    compare(rest, ZERO) < 0 || (compare(rest, dummy2Health(next)) >= 0 && compare(rest, noise) <= 0)
  return { level: next, taken: unknown ? ZERO : rest }
}

export interface Dummy2 {
  /** 큰 수 레벨 (1 이상) */
  level: Big
  /** 이번 레벨에서 이미 입힌 피해 */
  taken: Big
  totalDamage: Big
  hits: number
  last: Hit | null
}

export function newDummy2(): Dummy2 {
  return { level: ONE, taken: ZERO, totalDamage: ZERO, hits: 0, last: null }
}

/** 한 타를 맞은 더미2. 원래 값은 바꾸지 않는다 */
export function hitDummy2(dummy: Dummy2, hit: Hit): Dummy2 {
  const next = applyDamage2(dummy.level, dummy.taken, hit.damage)
  return {
    level: next.level,
    taken: next.taken,
    totalDamage: add(dummy.totalDamage, hit.damage),
    hits: dummy.hits + 1,
    last: hit,
  }
}
