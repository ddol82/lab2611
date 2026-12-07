// 큰 수 연산 검증 스크립트. `npm run verify:big-number` 로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
import {
  ADD_GAP,
  LIMIT,
  MAX_MANTISSA,
  ONE,
  ZERO,
  add,
  compare,
  fromNumber,
  fromParts,
  isLimit,
  isZero,
  divide,
  log10Big,
  multiply,
  negate,
  power,
  subtract,
  toNumber,
  type Big,
} from './bigNumber.ts'
import {
  ATTACK_SPEED_BASE,
  attackIntervalSeconds,
  attackOf,
  attackSpeedOf,
  critChancePermille,
  critDamagePercentOf,
  critStatsOf,
  expectedDamage,
  rollDamage,
  type CritStats,
  combatPowerOf,
  expectedDamageOf,
  levelsOf,
  rollHit,
  type Hit,
  type Levels,
} from './combat.ts'
import {
  AMOUNTS,
  DEFAULT_AMOUNT,
  MAX_AMOUNT,
  STATS,
  tieredStat,
  type StatSpec,
  type TierInput,
} from './config.ts'
import {
  DUMMY2_BASE_HEALTH,
  DUMMY2_STEP,
  applyDamage2,
  dummy2Health,
  dummy2Reward,
  hitDummy2,
  hitDummy2WithReward,
  newDummy2,
} from './dummy2.ts'
import {
  DUMMY_BASE_HEALTH,
  DUMMY_GROWTH,
  DUMMY_GROWTH_RATE,
  applyDamage,
  dummyHealth,
  dummyReward,
  hitDummy,
  hitDummyWithReward,
  newDummy,
} from './dummy.ts'
import {
  formatBig,
  formatCount,
  formatBigParts,
  formatInternalParts,
  formatPermille,
  effectText,
  formatPercent,
  formatPercentParts,
  formatSpeed,
} from './format.ts'
import {
  HOLD_CANCEL_DISTANCE_PX,
  HOLD_DELAY_MS,
  HOLD_INTERVAL_MS,
  distanceToRect,
  isHoldBroken,
  nextRepeatDelay,
  purchasesAfterHold,
} from './holdRepeat.ts'
import { MANTISSA_MAX_LENGTH, parseAmount, readUnit } from './parseInput.ts'
import {
  affordableCount,
  costOf,
  levelCap,
  planPurchase,
  bonusOf,
  previewPurchase,
  segmentOf,
  stepsLeft,
  startAfter,
  stepCost,
  visibleStats,
} from './upgrade.ts'
import { MAX_TIER, TIERS, tierInfo, tierOf } from './tiers.ts'
import {
  GAUGE_DRAIN_PER_SECOND,
  TRAIL_DRAIN_PER_SECOND,
  flashesAfter,
  stepGauge,
  stepTrail,
  trailAfterChange,
} from './gauge.ts'
import { fxAfter, startFx, type Fx } from './upgradeFx.ts'
import { newGame, type Game } from './game.ts'
import { AUTOSAVE_DELAY_MS, createAutosave, type Timers } from './autosave.ts'
import { SAVE_KEY, loadGame, parseGame, saveGame, serializeGame } from './save.ts'
import type { GameStorage } from './storage.ts'
import { MAX_EXPONENT, UNIT_LETTERS, unitIndex, unitName } from './units.ts'

const results: { name: string; error?: string }[] = []

function check(name: string, fn: () => void) {
  try {
    fn()
    results.push({ name })
    console.log(`✓ ${name}`)
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    results.push({ name, error })
    console.log(`✗ ${name}\n    ${error}`)
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function equal<T>(actual: T, expected: T, label = '') {
  if (actual !== expected) {
    throw new Error(
      `${label} 기대 ${JSON.stringify(expected)}, 실제 ${JSON.stringify(actual)}`.trim(),
    )
  }
}

function throws(fn: () => unknown, kind: new (...args: never[]) => Error, label = '') {
  try {
    fn()
  } catch (e) {
    if (e instanceof kind) return
    throw new Error(`${label} ${kind.name} 이(가) 아니라 ${String(e)} 가 던져짐`.trim(), {
      cause: e,
    })
  }
  throw new Error(`${label} ${kind.name} 이(가) 던져져야 하는데 그냥 끝남`.trim())
}

function report() {
  const failed = results.filter((r) => r.error)
  console.log(`\n${results.length - failed.length}/${results.length} 통과`)
  if (failed.length > 0) throw new Error(`${failed.length}개 검사가 실패했습니다`)
}

// 검증용 고정 난수. (생성 로직과 상관없이 검사 입력만 만든다)
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 정규화 규칙(설계 문서 "숫자형")을 모두 지키는지 본다. 이후 모든 연산 검사가 결과에 쓴다 */
function assertNormalized(x: Big, label = '') {
  const { mantissa: m, exponent: e } = x
  assert(Number.isFinite(m), `${label} 가수가 유한하지 않음: ${m}`)
  assert(Number.isInteger(e), `${label} 지수가 정수가 아님: ${e}`)
  assert(e >= 0 && e <= MAX_EXPONENT, `${label} 지수가 범위 밖: ${e}`)
  if (m === 0) {
    assert(Object.is(m, 0) && e === 0, `${label} 0 은 가수 +0, 지수 0 이어야 함: ${m}, ${e}`)
    return
  }
  const size = Math.abs(m)
  assert(size < 1000, `${label} 가수가 1000 이상: ${m}`)
  if (e >= 1) assert(size >= 1, `${label} 지수 ${e} 인데 가수가 1 미만: ${m}`)
}

function same(actual: Big, mantissa: number, exponent: number, label = '') {
  assertNormalized(actual, label)
  equal(actual.mantissa, mantissa, `${label} 가수`)
  equal(actual.exponent, exponent, `${label} 지수`)
}

/** 기대 값: 양의 정수 digits × 10^shift10 (BigInt 로 구한 정확한 값) */
interface Expected {
  digits: bigint
  shift10: number
}

/** i × 1000^e 를 정확히 구한다 */
function exactValue(i: bigint, e: number): bigint {
  return i * 1000n ** BigInt(e)
}

/** 앞 자리(1 이상 10 미만)와 십진 지수로 나타낸 크기 */
function decimalOf(x: Big): { lead: number; exp10: number } {
  const size = Math.abs(x.mantissa)
  const k = Math.floor(Math.log10(size))
  return { lead: size / 10 ** k, exp10: 3 * x.exponent + k }
}

function decimalOfExpected(ex: Expected): { lead: number; exp10: number } {
  const text = ex.digits.toString()
  return {
    lead: Number(`${text[0]}.${text.slice(1, 17) || '0'}`),
    exp10: text.length - 1 + ex.shift10,
  }
}

/** 큰 수의 크기와 기대 값의 상대 오차. 크기가 3자리 넘게 다르면 Infinity */
function relativeError(actual: Big, expected: Expected): number {
  if (expected.digits === 0n) return actual.mantissa === 0 ? 0 : Infinity
  if (actual.mantissa === 0) return Infinity
  const a = decimalOf(actual)
  const b = decimalOfExpected(expected)
  const gap = a.exp10 - b.exp10
  if (Math.abs(gap) > 3) return Infinity
  return Math.abs((a.lead * 10 ** gap) / b.lead - 1)
}

/** 1~15자리 정수 × 1000^(0..2000) 꼴의 임의 피연산자. 값이 정확하게 알려진다 */
function randomOperand(rng: () => number, exponent?: number) {
  const digits = 1 + Math.floor(rng() * 15)
  const i = BigInt(1 + Math.floor(rng() * (10 ** digits - 1)))
  const e = exponent ?? Math.floor(rng() * 2001)
  return { i, e, big: fromParts(Number(i), e) }
}

/** (p ÷ q)^n 의 정확한 값을 기대 값으로 만든다 (몫이 40자리 이상 나오게 10^k 배) */
function exactRatioPower(p: bigint, q: bigint, n: number): Expected {
  const numerator = p ** BigInt(n)
  const denominator = q ** BigInt(n)
  const k = Math.max(0, denominator.toString().length - numerator.toString().length) + 40
  return { digits: (numerator * 10n ** BigInt(k)) / denominator, shift10: -k }
}

// ---- Task 1: 단위 ----
check('units: 한계는 Z 10개 = 26¹+…+26¹⁰', () => {
  equal(UNIT_LETTERS, 10)
  let sum = 0
  for (let i = 1; i <= UNIT_LETTERS; i++) sum += 26 ** i
  equal(MAX_EXPONENT, sum)
  equal(MAX_EXPONENT, 146_813_779_479_510)
})

check('units: unitName 경계 값', () => {
  equal(unitName(0), '')
  equal(unitName(1), 'A')
  equal(unitName(2), 'B')
  equal(unitName(26), 'Z')
  equal(unitName(27), 'AA')
  equal(unitName(28), 'AB')
  equal(unitName(52), 'AZ')
  equal(unitName(53), 'BA')
  equal(unitName(702), 'ZZ')
  equal(unitName(703), 'AAA')
  equal(unitName(MAX_EXPONENT), 'Z'.repeat(10))
})

check('units: 범위 밖 지수는 RangeError', () => {
  throws(() => unitName(0.5), RangeError, '소수')
  throws(() => unitName(-1), RangeError, '음수')
  throws(() => unitName(MAX_EXPONENT + 1), RangeError, '한계 초과')
  throws(() => unitName(Number.NaN), RangeError, 'NaN')
})

check('units: unitIndex 읽기와 잘못된 입력', () => {
  equal(unitIndex('ZZZZZZZZZZ'), MAX_EXPONENT)
  equal(unitIndex('ZZZZZZZZZZZ'), null, '11글자')
  equal(unitIndex(''), 0)
  equal(unitIndex('A'), 1)
  equal(unitIndex('AA'), 27)
  equal(unitIndex('AAAAAAAAAAA'), null, '11글자')
  equal(unitIndex('a'), null, '소문자')
  equal(unitIndex('A1'), null, '숫자')
  equal(unitIndex(' A'), null, '공백')
  equal(unitIndex('가'), null, '한글')
})

check('units: unitIndex(unitName(e)) 되돌리기', () => {
  const rng = mulberry32(1)
  const samples = [1, 2, 25, 26, 27, 702, 703, 18278, 18279, MAX_EXPONENT - 1, MAX_EXPONENT]
  for (let i = 0; i < 1000; i++) samples.push(1 + Math.floor(rng() * MAX_EXPONENT))
  for (const e of samples) equal(unitIndex(unitName(e)), e, `e=${e}`)
})

// ---- Task 2: 숫자형 핵심 ----
check('bigNumber: 가수 최댓값은 1000 바로 아래, 한계값은 그 가수와 최대 지수', () => {
  assert(MAX_MANTISSA < 1000, '1000 미만')
  equal(MAX_MANTISSA + 2 ** -43, 1000, '다음 값이 1000')
  same(LIMIT, MAX_MANTISSA, MAX_EXPONENT)
  same(ZERO, 0, 0)
  same(ONE, 1, 0)
})

check('bigNumber: fromParts 정규화 예시', () => {
  same(fromParts(4200, 2), 4.2, 3)
  same(fromParts(0.0001, 0), 0.0001, 0)
  same(fromParts(0.5, 1), 500, 0)
  same(fromParts(0.0005, 1), 0.5, 0)
  same(fromParts(1500, 0), 1.5, 1)
  same(fromParts(-4200, 2), -4.2, 3)
  same(fromParts(0, 9), 0, 0)
  same(fromParts(-0, 3), 0, 0)
  same(fromParts(7), 7, 0)
})

check('bigNumber: fromParts 한계와 언더플로', () => {
  same(fromParts(1, MAX_EXPONENT + 1), MAX_MANTISSA, MAX_EXPONENT)
  same(fromParts(-1, MAX_EXPONENT + 1), -MAX_MANTISSA, MAX_EXPONENT)
  same(fromParts(5e300, MAX_EXPONENT), MAX_MANTISSA, MAX_EXPONENT)
  same(fromParts(1, -200), 0, 0)
  same(fromParts(1e-310, 0), 0, 0)
  same(fromParts(1, MAX_EXPONENT), 1, MAX_EXPONENT)
})

check('bigNumber: 아주 작은 지수도 오래 걸리지 않고 0 (나누기로 생길 수 있는 값)', () => {
  same(fromParts(1, -1e15), 0, 0)
  same(fromParts(5, -MAX_EXPONENT), 0, 0)
  same(fromParts(999, -101), 0, 0)
})

check('bigNumber: fromParts 는 유한하지 않은 가수와 정수가 아닌 지수를 거부', () => {
  throws(() => fromParts(Number.NaN, 0), RangeError, 'NaN')
  throws(() => fromParts(Number.POSITIVE_INFINITY, 0), RangeError, 'Infinity')
  throws(() => fromParts(1, 0.5), RangeError, '소수 지수')
  throws(() => fromParts(1, Number.NaN), RangeError, 'NaN 지수')
})

check('bigNumber: fromNumber 와 toNumber', () => {
  same(fromNumber(1000), 1, 1)
  same(fromNumber(999), 999, 0)
  same(fromNumber(1e300), 1, 100)
  same(fromNumber(0), 0, 0)
  same(fromNumber(1e15), 1, 5)
  same(fromNumber(-9_876_543_210), -9.87654321, 3)
  throws(() => fromNumber(Number.NaN), RangeError, 'NaN')
  throws(() => fromNumber(Number.POSITIVE_INFINITY), RangeError, 'Infinity')
  equal(toNumber(ZERO), 0)
  equal(toNumber(LIMIT), Number.POSITIVE_INFINITY)
  equal(toNumber(negate(LIMIT)), Number.NEGATIVE_INFINITY)
})

check('bigNumber: fromNumber → toNumber 되돌리기 (임의 300개, 상대 1e-15)', () => {
  const rng = mulberry32(2)
  for (let i = 0; i < 300; i++) {
    const x = (rng() < 0.5 ? -1 : 1) * 10 ** (rng() * 600 - 300)
    const back = toNumber(fromNumber(x))
    assert(Math.abs(back - x) <= Math.abs(x) * 1e-15, `x=${x} back=${back}`)
  }
})

check('bigNumber: fromParts 는 임의의 입력에서 정규화를 지키고 값을 보존 (임의 500개)', () => {
  const rng = mulberry32(3)
  for (let i = 0; i < 500; i++) {
    const m = (rng() < 0.5 ? -1 : 1) * 10 ** (rng() * 400 - 200)
    const e = Math.floor(rng() * 260) - 60
    const x = fromParts(m, e)
    assertNormalized(x, `m=${m} e=${e}`)
    if (isZero(x)) {
      const sizeLog = Math.log10(Math.abs(m)) + 3 * e
      assert(sizeLog < -299.5, `0 이 되면 안 되는 값: m=${m} e=${e}`)
      continue
    }
    equal(Math.sign(x.mantissa), Math.sign(m), `부호 m=${m} e=${e}`)
    const diff = log10Big(fromParts(Math.abs(m), e)) - (Math.log10(Math.abs(m)) + 3 * e)
    assert(Math.abs(diff) < 1e-9, `값이 바뀜 m=${m} e=${e} diff=${diff}`)
  }
})

check('bigNumber: 1000의 거듭제곱 바로 아래·위 값도 정규화 (log10 어림 오차 대비)', () => {
  for (let k = -99; k <= 102; k++) {
    for (const factor of [1 - 1.1e-16, 1 - 2.2e-16, 1, 1 + 2.2e-16, 999.9999999999999]) {
      const m = factor * 10 ** (3 * k)
      if (!Number.isFinite(m) || m === 0) continue
      const x = fromParts(m, 0)
      assertNormalized(x, `k=${k} factor=${factor}`)
      if (isZero(x)) continue
      const diff = log10Big(x) - Math.log10(m)
      assert(Math.abs(diff) < 1e-9, `값이 바뀜 k=${k} factor=${factor} diff=${diff}`)
    }
  }
})

check('bigNumber: compare 는 정해진 오름차순과 일치', () => {
  const ascending = [
    negate(LIMIT),
    fromParts(-5, 3),
    fromNumber(-5),
    ZERO,
    fromNumber(0.5),
    fromNumber(5),
    fromParts(1, 1),
    fromParts(999, 1),
    fromParts(1, 2),
    LIMIT,
  ]
  for (let i = 0; i < ascending.length; i++) {
    for (let j = 0; j < ascending.length; j++) {
      const want = i < j ? -1 : i > j ? 1 : 0
      equal(compare(ascending[i], ascending[j]), want, `compare(${i}, ${j})`)
    }
  }
})

check('bigNumber: negate 는 부호만 뒤집고 0 은 -0 이 되지 않음', () => {
  same(negate(fromParts(4.2, 2)), -4.2, 2)
  same(negate(fromParts(-4.2, 2)), 4.2, 2)
  same(negate(ZERO), 0, 0)
})

check('bigNumber: isZero · isLimit', () => {
  assert(isZero(ZERO), 'ZERO')
  assert(!isZero(fromNumber(0.0001)), '0.0001')
  assert(isLimit(LIMIT), 'LIMIT')
  assert(isLimit(negate(LIMIT)), '-LIMIT')
  assert(!isLimit(fromParts(1, MAX_EXPONENT)), '지수만 최대')
  assert(!isLimit(fromParts(MAX_MANTISSA, MAX_EXPONENT - 1)), '가수만 최대')
})

check('bigNumber: log10Big', () => {
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.abs(b) * 1e-15
  assert(near(log10Big(fromNumber(1000)), 3), '1000')
  assert(near(log10Big(fromNumber(1)), 0) || log10Big(ONE) === 0, '1')
  assert(near(log10Big(fromParts(1, 2)), 6), '1.00B')
  assert(near(log10Big(LIMIT), 3 * MAX_EXPONENT + 3), '한계: 3 × 지수 + 가수의 로그(약 3)')
  throws(() => log10Big(ZERO), RangeError, '0')
  throws(() => log10Big(fromNumber(-5)), RangeError, '음수')
})

// ---- Task 3: 표기 ----
check('format: 설계 문서의 예시와 1000 미만', () => {
  const table: [Big, string][] = [
    [fromNumber(1000), '1.00A'],
    [fromNumber(10_000), '10.00A'],
    [fromNumber(100_000), '100.00A'],
    [fromNumber(4_200_000), '4.20B'],
    [fromNumber(9_876_543_210), '9.87C'],
    [fromNumber(-9_876_543_210), '-9.87C'],
    [fromNumber(0), '0'],
    [fromNumber(5), '5'],
    [fromNumber(999), '999'],
    [fromNumber(5.25), '5.25'],
    [fromNumber(0.5), '0.50'],
    [fromNumber(-5), '-5'],
  ]
  for (const [value, text] of table) equal(formatBig(value), text, `${text}`)
})

check('format: formatInternalParts — 내부 값을 가수 글자와 10 의 거듭제곱 글자로 나눔', () => {
  const parts = (x: Big) => JSON.stringify(formatInternalParts(x))
  // 값 = 가수 × 1000^지수 = 가수 × 10^(3 × 지수)
  equal(parts(fromParts(4.2, 2)), JSON.stringify({ mantissa: '4.2', multiple: '10^6' }))
  equal(parts(fromParts(0, 0)), JSON.stringify({ mantissa: '0', multiple: '10^0' }))
  equal(parts(fromParts(999, 0)), JSON.stringify({ mantissa: '999', multiple: '10^0' }))
  equal(parts(fromParts(1, 1)), JSON.stringify({ mantissa: '1', multiple: '10^3' }))
  equal(
    parts(fromParts(4200, 2)),
    JSON.stringify({ mantissa: '4.2', multiple: '10^9' }),
    '정규화한 뒤의 값',
  )
  equal(
    formatInternalParts(fromParts(1, MAX_EXPONENT)).multiple,
    `10^${3 * MAX_EXPONENT}`,
    '가장 큰 지수',
  )
  // 가수는 버림 없이 저장된 그대로 (큰 수 표기와 달리 소수점을 줄이지 않는다)
  equal(formatInternalParts(fromParts(1.23456789, 1)).mantissa, '1.23456789')
})

check('format: 둘째 자리 아래는 반올림 없이 버리고, 0 이 되면 부호도 없앰', () => {
  equal(formatBig(fromNumber(0.0001)), '0.00')
  equal(formatBig(fromNumber(-0.0001)), '0.00')
  equal(formatBig(fromNumber(5.001)), '5.00')
  equal(formatBig(fromNumber(-5.999)), '-5.99')
  equal(formatBig(fromParts(999.999, 0)), '999.99')
  equal(formatBig(fromParts(999.999, 1)), '999.99A')
  equal(formatBig(fromParts(9.8765, 3)), '9.87C')
  equal(formatBig(fromParts(-9.8765, 3)), '-9.87C')
})

check('format: 사람이 쓴 값이 내부 오차 때문에 한 칸 낮게 보이지 않음', () => {
  equal(formatBig(fromParts(4.35, 1)), '4.35A') // 4.35 × 100 = 434.99999999999994
  equal(formatBig(fromParts(0.57, 0)), '0.57') // 0.57 × 100 = 56.99999999999999
  equal(formatBig(fromParts(9.87, 3)), '9.87C')
  equal(formatBig(fromParts(9.879999, 3)), '9.87C') // 보정 범위(1e-9) 밖은 그대로 버림
})

check('format: 한계값은 999.99 로 끝나고 1000.00 으로 올라가지 않음', () => {
  equal(formatBig(LIMIT), '999.99ZZZZZZZZZZ')
  equal(formatBig(negate(LIMIT)), '-999.99ZZZZZZZZZZ')
  equal(formatBig(fromParts(999.9999999999999, 0)), '999.99')
})

check('format: 소수 둘째 자리까지의 값은 그대로 읽힘 (임의 2000개)', () => {
  const rng = mulberry32(4)
  for (let i = 0; i < 2000; i++) {
    const hundredths = 100 + Math.floor(rng() * 99_900) // 1.00 ~ 999.99
    const e = 1 + Math.floor(rng() * 50)
    const sign = rng() < 0.5 ? -1 : 1
    const text = (hundredths / 100).toFixed(2)
    equal(
      formatBig(fromParts((sign * hundredths) / 100, e)),
      `${sign < 0 ? '-' : ''}${text}${unitName(e)}`,
    )
    if (hundredths % 100 !== 0) {
      equal(formatBig(fromParts(hundredths / 100, 0)), text)
    }
  }
})

check('format: 숫자 부분과 단위 부분을 나눠서 줌 (단위만 다른 색으로 쓰기 위함)', () => {
  const table: [Big, string, string][] = [
    [fromNumber(4_200_000), '4.20', 'B'],
    [fromNumber(-9_876_543_210), '-9.87', 'C'],
    [fromNumber(1000), '1.00', 'A'],
    [fromNumber(5), '5', ''],
    [fromNumber(0), '0', ''],
    [fromNumber(0.5), '0.50', ''],
    [fromNumber(-0.0001), '0.00', ''],
    [LIMIT, '999.99', 'ZZZZZZZZZZ'],
    [fromParts(1, 27), '1.00', 'AA'],
  ]
  for (const [value, number, unit] of table) {
    const parts = formatBigParts(value)
    equal(parts.number, number, `${number}${unit} 숫자`)
    equal(parts.unit, unit, `${number}${unit} 단위`)
    equal(formatBig(value), `${number}${unit}`, `${number}${unit} 이어 붙인 글자`)
  }
})

check('format: 표기는 내부 값을 바꾸지 않음', () => {
  const x = fromParts(4.35, 1)
  const before = [x.mantissa, x.exponent]
  formatBig(x)
  equal(x.mantissa, before[0])
  equal(x.exponent, before[1])
})

// ---- Task 4: 곱하기와 나누기 ----
check('multiply · divide: 예시', () => {
  same(multiply(fromParts(1, 1), fromParts(1, 1)), 1, 2) // 1.00A × 1.00A = 1.00B
  same(multiply(fromParts(4.2, 2), fromNumber(2)), 8.4, 2)
  same(multiply(fromNumber(500), fromNumber(4)), 2, 1)
  same(multiply(fromNumber(0.5), fromNumber(0.5)), 0.25, 0)
  same(divide(fromParts(1, 2), fromParts(1, 1)), 1, 1) // 1.00B ÷ 1.00A = 1.00A
  same(divide(fromNumber(7), fromNumber(2)), 3.5, 0)
  same(divide(fromParts(1, 1), fromNumber(4)), 250, 0)
  assert(relativeErrorOfNumber(divide(ONE, fromNumber(3)), 1 / 3) < 1e-15, '1 ÷ 3')
})

function relativeErrorOfNumber(x: Big, expected: number): number {
  return Math.abs(toNumber(x) / expected - 1)
}

check('multiply · divide: 부호, 0', () => {
  same(multiply(fromNumber(-3), fromNumber(4)), -12, 0)
  same(multiply(fromNumber(-3), fromNumber(-4)), 12, 0)
  same(multiply(fromNumber(3), fromNumber(-4)), -12, 0)
  same(divide(fromNumber(-12), fromNumber(4)), -3, 0)
  same(divide(fromNumber(-12), fromNumber(-4)), 3, 0)
  same(multiply(ZERO, fromParts(5, 7)), 0, 0)
  same(multiply(fromNumber(-1), ZERO), 0, 0) // -0 이 되지 않음
  same(divide(ZERO, fromParts(5, 7)), 0, 0)
  same(divide(ZERO, fromNumber(-5)), 0, 0)
  throws(() => divide(fromNumber(5), ZERO), RangeError, '0 으로 나누기')
})

check('multiply · divide: 한계를 넘으면 한계값, 너무 작으면 0', () => {
  assert(isLimit(multiply(LIMIT, fromNumber(2))), 'LIMIT × 2')
  assert(isLimit(multiply(LIMIT, LIMIT)), 'LIMIT × LIMIT')
  assert(isLimit(divide(LIMIT, fromNumber(0.5))), 'LIMIT ÷ 0.5')
  equal(compare(multiply(negate(LIMIT), fromNumber(2)), negate(LIMIT)), 0, '-LIMIT × 2')
  equal(compare(multiply(LIMIT, fromNumber(-2)), negate(LIMIT)), 0, 'LIMIT × -2')
  same(divide(ONE, LIMIT), 0, 0)
  same(divide(fromParts(1, 1), fromParts(1, MAX_EXPONENT)), 0, 0)
  same(multiply(fromNumber(1e-200), fromNumber(1e-200)), 0, 0)
})

check('multiply: 임의의 쌍 300개가 정확한 값과 상대 1e-13 이내', () => {
  const rng = mulberry32(5)
  for (let n = 0; n < 300; n++) {
    const a = randomOperand(rng)
    const b = randomOperand(rng)
    const product = multiply(a.big, b.big)
    assertNormalized(product, `${a.i}e${a.e} × ${b.i}e${b.e}`)
    const error = relativeError(product, {
      digits: exactValue(a.i, a.e) * exactValue(b.i, b.e),
      shift10: 0,
    })
    assert(error <= 1e-13, `${a.i}e${a.e} × ${b.i}e${b.e} 오차 ${error}`)
  }
})

check('divide: 임의의 쌍 300개가 정확한 값과 상대 1e-13 이내 (너무 작으면 0)', () => {
  const rng = mulberry32(6)
  let compared = 0
  for (let n = 0; n < 300; n++) {
    const a = randomOperand(rng)
    const closeExponent = Math.max(0, a.e + Math.floor(rng() * 41) - 20)
    const b = n % 2 === 0 ? randomOperand(rng) : randomOperand(rng, closeExponent)
    const quotient = divide(a.big, b.big)
    assertNormalized(quotient, `${a.i}e${a.e} ÷ ${b.i}e${b.e}`)
    const numerator = exactValue(a.i, a.e)
    const denominator = exactValue(b.i, b.e)
    const k = Math.max(0, denominator.toString().length - numerator.toString().length) + 40
    const expected = { digits: (numerator * 10n ** BigInt(k)) / denominator, shift10: -k }
    const exp10 = expected.digits.toString().length - 1 - k
    if (exp10 < -302) {
      same(quotient, 0, 0, `${a.i}e${a.e} ÷ ${b.i}e${b.e} 는 0`)
    } else if (exp10 > -298) {
      const error = relativeError(quotient, expected)
      assert(error <= 1e-13, `${a.i}e${a.e} ÷ ${b.i}e${b.e} 오차 ${error}`)
      compared += 1
    }
  }
  assert(compared >= 100, `비교한 쌍이 너무 적음: ${compared}`)
})

// ---- Task 5: 더하기와 빼기 ----
/** 기준 지수 E 의 단위(1000^E)로 나눈 값. 기준보다 훨씬 작은 값은 0 에 가까워진다 */
function scaledBig(x: Big, base: number): number {
  return x.mantissa * 1000 ** (x.exponent - base)
}

function scaledExact(value: bigint, base: number): number {
  return Number((value * 10n ** 30n) / 1000n ** BigInt(base)) / 1e30
}

function nearNumber(x: Big, expected: number, tolerance: number, label = '') {
  assertNormalized(x, label)
  const error = Math.abs(toNumber(x) - expected)
  assert(error <= Math.abs(expected) * tolerance, `${label} 기대 ${expected}, 실제 ${toNumber(x)}`)
}

check('add · subtract: 예시', () => {
  same(add(fromParts(1, 1), fromParts(1, 1)), 2, 1) // 1.00A + 1.00A = 2.00A
  same(add(fromNumber(999), fromNumber(1)), 1, 1) // 자릿수가 올라감
  same(add(fromNumber(0.25), fromNumber(0.5)), 0.75, 0)
  same(subtract(fromNumber(5), fromNumber(7)), -2, 0)
  same(subtract(fromNumber(-5), fromNumber(-7)), 2, 0)
  same(add(ZERO, fromParts(5, 7)), 5, 7)
  same(add(fromParts(5, 7), ZERO), 5, 7)
  same(subtract(fromParts(4.2, 5), fromParts(4.2, 5)), 0, 0) // 정확히 0, -0 아님
  same(add(fromParts(4.2, 5), negate(fromParts(4.2, 5))), 0, 0)
})

check('subtract: 상쇄되면 지수를 내려서 다시 정규화', () => {
  nearNumber(subtract(fromParts(1, 1), fromNumber(999)), 1, 1e-12, '1.00A − 999')
  nearNumber(subtract(fromParts(1, 1), fromParts(0.99, 1)), 10, 1e-12, '1.00A − 0.99A')
  nearNumber(subtract(fromParts(1.5, 5), fromParts(1.4999, 5)), 1.5e15 - 1.4999e15, 1e-9, '근접')
  const tiny = subtract(fromParts(1, 3), fromParts(0.9999999999, 3))
  assertNormalized(tiny, '매우 근접')
  assert(tiny.mantissa >= 0 && toNumber(tiny) < 1e3, '결과가 작고 음수가 아님')
})

check('add: 지수 차이가 ADD_GAP 이상이면 작은 쪽을 버림', () => {
  equal(ADD_GAP, 7)
  const nearGap = add(fromParts(1, ADD_GAP - 1), fromNumber(999))
  assertNormalized(nearGap)
  assert(nearGap.mantissa > 1 && nearGap.exponent === ADD_GAP - 1, '간격 6 은 더해짐')
  const atGap = add(fromParts(1, ADD_GAP), fromNumber(999))
  same(atGap, 1, ADD_GAP, '간격 7')
  same(add(fromNumber(999), fromParts(1, ADD_GAP)), 1, ADD_GAP, '순서 반대')
  same(add(fromParts(-1, ADD_GAP), fromNumber(999)), -1, ADD_GAP, '음수')
  same(add(fromParts(1, ADD_GAP), fromNumber(-999)), 1, ADD_GAP, '작은 쪽이 음수')
  same(add(fromParts(1, 50), fromParts(1, 2)), 1, 50, '아주 큰 간격')
})

check('add · subtract: 한계에서 깨지지 않음', () => {
  assert(isLimit(add(LIMIT, LIMIT)), 'LIMIT + LIMIT')
  assert(isLimit(add(LIMIT, fromNumber(1))), 'LIMIT + 1')
  assert(isLimit(subtract(LIMIT, negate(LIMIT))), 'LIMIT − (−LIMIT)')
  equal(compare(subtract(negate(LIMIT), LIMIT), negate(LIMIT)), 0, '−LIMIT − LIMIT')
  same(subtract(LIMIT, LIMIT), 0, 0)
  same(add(LIMIT, negate(LIMIT)), 0, 0)
})

check('add · subtract: 임의의 쌍이 정확한 값과 맞음 (부호·간격 섞어 600개)', () => {
  const rng = mulberry32(7)
  for (let n = 0; n < 600; n++) {
    const a = randomOperand(rng)
    const delta = Math.floor(rng() * 21) - 10
    const b = randomOperand(rng, Math.max(0, a.e + delta))
    const signA = rng() < 0.5 ? -1n : 1n
    const signB = rng() < 0.5 ? -1n : 1n
    const bigA = signA < 0n ? negate(a.big) : a.big
    const bigB = signB < 0n ? negate(b.big) : b.big
    const exactA = signA * exactValue(a.i, a.e)
    const exactB = signB * exactValue(b.i, b.e)
    const label = `${signA * a.i}e${a.e} + ${signB * b.i}e${b.e}`

    const sum = add(bigA, bigB)
    assertNormalized(sum, label)
    const base = Math.max(a.e, b.e)
    const larger = Math.max(
      Math.abs(scaledExact(exactA, base)),
      Math.abs(scaledExact(exactB, base)),
    )
    const sumError = Math.abs(scaledBig(sum, base) - scaledExact(exactA + exactB, base))
    assert(sumError <= larger * 1e-14, `${label} 더하기 오차 ${sumError / larger}`)
    if (signA === signB) {
      const error = relativeError(sum, { digits: signA * (exactA + exactB), shift10: 0 })
      assert(error <= 1e-13, `${label} 같은 부호 상대 오차 ${error}`)
    }

    const difference = subtract(bigA, bigB)
    assertNormalized(difference, label)
    const diffError = Math.abs(scaledBig(difference, base) - scaledExact(exactA - exactB, base))
    assert(diffError <= larger * 1e-14, `${label} 빼기 오차 ${diffError / larger}`)
  }
})

check('add · subtract: 거의 같은 두 수를 빼도 규칙 안 (임의 300개)', () => {
  const rng = mulberry32(8)
  for (let n = 0; n < 300; n++) {
    const a = randomOperand(rng)
    const nudge = BigInt(Math.floor(rng() * 2001) - 1000)
    const j = a.i + nudge > 0n ? a.i + nudge : a.i
    const b = { i: j, e: a.e, big: fromParts(Number(j), a.e) }
    const difference = subtract(a.big, b.big)
    assertNormalized(difference, `${a.i}e${a.e} − ${j}e${a.e}`)
    const larger = Math.max(
      scaledExact(exactValue(a.i, a.e), a.e),
      scaledExact(exactValue(j, a.e), a.e),
    )
    const error = Math.abs(
      scaledBig(difference, a.e) - scaledExact(exactValue(a.i, a.e) - exactValue(j, a.e), a.e),
    )
    assert(error <= larger * 1e-14, `${a.i} − ${j} (e=${a.e}) 오차 ${error / larger}`)
    same(subtract(a.big, a.big), 0, 0)
  }
})

// ---- Task 6: 거듭제곱 ----
check('power: 예시', () => {
  nearNumber(power(fromNumber(2), 10), 1024, 1e-12, '2^10')
  nearNumber(power(fromNumber(2), 0.5), Math.SQRT2, 1e-12, '2^0.5')
  nearNumber(power(fromNumber(0.5), 3), 0.125, 1e-12, '0.5^3')
  nearNumber(power(fromNumber(1000), 2), 1e6, 1e-12, '1000^2')
  same(power(fromNumber(5), 0), 1, 0)
  same(power(ZERO, 3), 0, 0)
  same(power(ZERO, 0), 1, 0)
  same(power(ONE, 1e15), 1, 0)
  same(power(fromNumber(0.5), 2000), 0, 0)
})

check('power: 비율 1.15 · 1.5 · 2 의 레벨 0~1000 이 정확한 값과 상대 1e-12 이내', () => {
  const ratios: [number, bigint, bigint][] = [
    [1.15, 115n, 100n],
    [1.5, 3n, 2n],
    [2, 2n, 1n],
  ]
  for (const [ratio, p, q] of ratios) {
    for (const n of [0, 1, 2, 10, 100, 500, 1000]) {
      const x = power(fromNumber(ratio), n)
      assertNormalized(x, `${ratio}^${n}`)
      const error = relativeError(x, exactRatioPower(p, q, n))
      assert(error <= 1e-12, `${ratio}^${n} 오차 ${error}`)
    }
  }
})

check('power: 레벨이 커질수록 계속 커지고 매번 정규화 (0~5000)', () => {
  let previous = power(fromNumber(1.15), 0)
  for (let n = 1; n <= 5000; n++) {
    const current = power(fromNumber(1.15), n)
    assertNormalized(current, `1.15^${n}`)
    equal(compare(previous, current), -1, `1.15^${n - 1} < 1.15^${n}`)
    previous = current
  }
})

check('power: 아주 큰 레벨에서도 깨지지 않고 한계를 넘으면 한계값', () => {
  const huge = power(fromNumber(1.15), 1e15)
  assertNormalized(huge, '1.15^1e15')
  assert(huge.exponent > 2.0e13 && huge.exponent < 2.05e13, `지수 ${huge.exponent}`)
  assert(isLimit(power(fromNumber(1000), 1e16)), '1000^1e16')
  assert(isLimit(power(LIMIT, 2)), 'LIMIT^2')
  assert(isLimit(power(fromNumber(2), 1e300)), '2^1e300')
  same(power(fromNumber(0.5), 1e300), 0, 0)
})

check('power: 범위 밖 입력은 RangeError', () => {
  throws(() => power(fromNumber(-2), 2), RangeError, '음수 밑')
  throws(() => power(fromNumber(2), -1), RangeError, '음수 지수')
  throws(() => power(fromNumber(2), Number.NaN), RangeError, 'NaN')
  throws(() => power(fromNumber(2), Number.POSITIVE_INFINITY), RangeError, 'Infinity')
})

// ---- Task 7: 재화 입력 해석 ----
function parsedValue(mantissaText: string, unitText: string): { value: Big; unitExponent: number } {
  const result = parseAmount(mantissaText, unitText)
  assert(result.ok, `'${mantissaText}' + '${unitText}' 는 성공해야 함`)
  assertNormalized(result.value, `'${mantissaText}' + '${unitText}'`)
  return result
}

check('parseAmount: 성공', () => {
  same(parsedValue('4.2', 'B').value, 4.2, 2)
  same(parsedValue('4200', 'B').value, 4.2, 3) // 숫자 칸이 1~999 가 아니어도 정규화
  same(parsedValue('0', 'B').value, 0, 0)
  same(parsedValue('5', '').value, 5, 0)
  same(parsedValue('0.5', '').value, 0.5, 0)
  same(parsedValue(' 4.2 ', 'b').value, 4.2, 2)
  same(parsedValue('1', 'ZZZZZZZZZZ').value, 1, MAX_EXPONENT)
  same(parsedValue('999999', 'ZZZZZZZZZZ').value, MAX_MANTISSA, MAX_EXPONENT) // 한계 보정
})

check('parseAmount: 읽은 단위의 지수를 함께 돌려줌', () => {
  equal(parsedValue('4.2', 'B').unitExponent, 2)
  equal(parsedValue('4.2', 'b').unitExponent, 2)
  equal(parsedValue('4.2', '').unitExponent, 0)
  equal(parsedValue('1', 'AA').unitExponent, 27)
  equal(parsedValue('1', 'ZZZZZZZZZZ').unitExponent, MAX_EXPONENT)
})

check('parseAmount: 잘못된 입력은 던지지 않고 오류 문구 없이 실패만 돌려줌', () => {
  const badMantissas = [
    '',
    ' ',
    'abc',
    '-1',
    '1e5',
    '1,000',
    '.5',
    '4.2.1',
    '4.',
    '+3',
    '9'.repeat(400),
  ]
  const badUnits = ['AAAAAAAAAAA', 'A1', '가', 'A B', '-', 'ß']
  for (const text of badMantissas) {
    const result = parseAmount(text, 'A')
    assert(!result.ok, `숫자 칸 '${text}' 는 실패여야 함`)
    assert(!('error' in result), `숫자 칸 '${text}': 안내 문구를 돌려주지 않아야 함`)
  }
  for (const text of badUnits) {
    const result = parseAmount('1', text)
    assert(!result.ok, `단위 칸 '${text}' 는 실패여야 함`)
    assert(!('error' in result), `단위 칸 '${text}': 안내 문구를 돌려주지 않아야 함`)
  }
})

check('입력 글자 수 제한: 숫자 칸 11글자, 단위 칸 10글자', () => {
  equal(MANTISSA_MAX_LENGTH, 11, '숫자 칸')
  equal(UNIT_LETTERS, 10, '단위 칸')
  // 한도 글자 수의 입력은 그대로 읽는다 (칸이 막아 주지만, 읽기도 같은 한도를 받아들인다)
  same(
    parsedValue('9'.repeat(MANTISSA_MAX_LENGTH), 'Z'.repeat(UNIT_LETTERS)).value,
    MAX_MANTISSA,
    MAX_EXPONENT,
  )
})

check('readUnit: 단위 칸 글자를 지수로 읽음 (화면의 미리보기와 parseAmount 가 같이 씀)', () => {
  equal(readUnit('B'), 2)
  equal(readUnit(' b '), 2)
  equal(readUnit(''), 0)
  equal(readUnit('   '), 0)
  equal(readUnit('zzzzzzzzzz'), MAX_EXPONENT)
  equal(readUnit('zzzzzzzzzzz'), null)
  equal(readUnit('A1'), null)
  equal(readUnit('ß'), null)
  equal(readUnit('AAAAAAAAAAA'), null)
})

// ---- Task 8: 스탯 강화 로직 ----
// STATS 의 비율을 분수로 쓴 것 (정확한 기준 값용): 1.15 = 115/100, 1.5 = 3/2, 2 = 2/1
const STAT_FRACTIONS: [bigint, bigint, bigint][] = [
  [10n, 115n, 100n],
  [1000n, 3n, 2n],
  [1_000_000n, 2n, 1n],
]

/** 레벨 level 에서 count 단계 올리는 총비용의 정확한 값: Σ 기본 × (p÷q)^i */
function exactCost(statIndex: number, level: number, count: number): Expected {
  const [base, p, q] = STAT_FRACTIONS[statIndex]
  const last = level + count - 1
  let numerator = base * p ** BigInt(level)
  for (let i = level + 1; i <= last; i++) numerator = numerator * q + base * p ** BigInt(i)
  const denominator = q ** BigInt(last)
  const k = Math.max(0, denominator.toString().length - numerator.toString().length) + 40
  return { digits: (numerator * 10n ** BigInt(k)) / denominator, shift10: -k }
}

/** 시험용 스탯의 효과: 계산 검사에는 쓰지 않는다 */
const TEST_EFFECT = { label: '시험', kind: 'add' } as const

/** 최대 레벨이 N+1 이 되도록 만든 시험용 스탯: 한 단계 비용이 N+0.5 레벨에서 한계에 닿는다 */
const EDGE_N = 4e13
const edgeStat: StatSpec = {
  id: 'edge',
  name: '경계',
  effect: TEST_EFFECT,
  baseCost: ONE,
  ratio: 10 ** (log10Big(LIMIT) / (EDGE_N + 0.5)),
}

/** 일반 구매 로직 검사에 쓰는 옛 3개 스탯. 게임 설정(STATS)이 바뀌어도 이 검사의 기대값은 그대로 */
const TEST_STATS: readonly StatSpec[] = [
  { id: 'a', name: '공격력', effect: TEST_EFFECT, baseCost: fromParts(10), ratio: 1.15 },
  { id: 'b', name: '방어력', effect: TEST_EFFECT, baseCost: fromParts(1, 1), ratio: 1.5 }, // 1.00A
  { id: 'c', name: '체력', effect: TEST_EFFECT, baseCost: fromParts(1, 2), ratio: 2 }, // 1.00B
]

/** 티어 없는 스탯만 꺼낸다 (티어가 있으면 검사가 실패) */
function plain(stat: StatSpec) {
  assert(stat.tiers === undefined, `${stat.name} 은 티어를 쓰지 않는 스탯`)
  return stat
}

check('config: 스탯 7개의 이름, 순서, 효과 종류', () => {
  equal(STATS.length, 7)
  equal(
    STATS.map((s) => s.id).join(','),
    'attack,amplify,critChance,critDamage,ultimate,attackSpeed,infinite',
  )
  equal(
    STATS.map((s) => s.name).join(','),
    '공격력 강화,공격력 증폭,치명타 확률 강화,치명타 피해 강화,관통 강화,공격속도 강화,무한 공격력',
  )
  equal(
    STATS.map((s) => `${s.effect.label}:${s.effect.kind}`).join(','),
    '공격력:add,공격력:percent,치명타 확률:percent,치명타 피해:percent,공격력 지수:exponent,공격속도:add,공격력:multiply',
  )
})

check(
  'config: 티어를 쓰는 다섯 강화 — 공격력 강화는 태고까지 열 단계, 나머지는 초월까지 열한 단계이고, 값은 규칙만 확인',
  () => {
    const tiered = STATS.filter((stat) => stat.tiers !== undefined)
    equal(tiered.map((stat) => stat.id).join(','), 'attack,amplify,critChance,critDamage,ultimate')
    const ten = '초급,중급,상급,숙련,정예,달인,영웅,전설,신화,태고'
    for (const stat of tiered) {
      const tiers = stat.tiers ?? []
      // 공격력 강화의 열 티어를 모두 올리면 바로 무한 공격력(티어 XI)으로 넘어간다
      const expected = stat.id === 'attack' ? ten : `${ten},초월`
      equal(tiers.map((tier) => tier.prefix).join(','), expected, stat.name)
      let start = 0
      for (const tier of tiers) {
        const label = `${tier.prefix} ${stat.name}`
        assert(
          Number.isInteger(tier.maxLevel) && tier.maxLevel >= 1,
          `${label} 최대 레벨 ${tier.maxLevel}`,
        )
        assert(tier.ratio > 1, `${label} 비용 배율 ${tier.ratio}`)
        assert(tier.perLevel.mantissa > 0, `${label} 레벨당 효과는 양수`)
        start += tier.maxLevel
        assert(!isLimit(stepCost(stat, start - 1)), `${label} 마지막 단계도 한계가 아님`)
      }
    }
  },
)

check('config: 치명타 확률의 레벨당 값은 0.1% 단위 (확률을 1000분율 정수로 계산)', () => {
  const stat = STATS[2]
  assert(stat.tiers !== undefined, '티어가 있는 스탯')
  for (const tier of stat.tiers) {
    const tenths = toNumber(tier.perLevel) * 10
    assert(
      Math.abs(tenths - Math.round(tenths)) < 1e-9,
      `${tier.prefix}: ${toNumber(tier.perLevel)}% 는 0.1% 단위가 아님`,
    )
  }
})

check('config: 공격속도 강화 — 관통 강화 바로 아래의 티어 없는 스탯이고, 값은 규칙만 확인', () => {
  const index = STATS.findIndex((stat) => stat.id === 'attackSpeed')
  equal(index, 5, '관통 강화(4) 바로 아래, 무한 공격력(6) 위')
  const stat = plain(STATS[index])
  const { maxLevel, perLevel } = stat
  assert(
    maxLevel !== undefined && Number.isInteger(maxLevel) && maxLevel >= 1,
    `최대 레벨 ${maxLevel}`,
  )
  assert(stat.ratio > 1, `배율 ${stat.ratio}`)
  // 레벨당 효과는 초당 공격 횟수의 증가량이라 소수여도 된다
  assert(perLevel !== undefined && perLevel.mantissa > 0, '레벨당 증가량이 있음')
  // 마지막 단계 비용도 한계 아래라서 최대 레벨까지 살 수 있다
  equal(levelCap(stat), maxLevel)
  assert(!isLimit(stepCost(stat, maxLevel - 1)), '마지막 단계 비용이 한계 아래')
})

check('config: 무한 공격력 — 레벨마다 곱하는 티어 없는 스탯(최대 레벨은 값이 아주 큼)', () => {
  const stat = plain(STATS[6])
  equal(stat.maxLevel, 7_256_293_401_416_415)
  assert(stat.ratio > 1, `비용 배율 ${stat.ratio}`)
  assert(stat.perLevel !== undefined && compare(stat.perLevel, ONE) > 0, '레벨당 배율은 1 보다 큼')
  // 평소에는 숨고 공격력 강화를 모두 올리면 그 자리에 나온다. 티어는 없지만 가장 높은 티어의 모양을 쓴다
  equal(stat.replaces, 'attack')
  equal(stat.fixedTier, MAX_TIER)
})

check(
  'upgrade: startAfter — 앞 티어 마지막 비용의 가수에 자리를 하나 더하고 1·10·100 으로 맞춤',
  () => {
    same(startAfter(fromParts(2.27, 22)), 10, 22, '2.27V → 10.00V')
    same(startAfter(fromParts(20.95, 2)), 100, 2, '20.95B → 100.00B')
    same(startAfter(fromParts(842.59, 6)), 1, 7, '842.59F → 1000F = 1.00G')
    same(startAfter(fromParts(309.26, 7)), 1, 8, '309.26G → 1.00H')
    same(startAfter(fromParts(1, 5)), 10, 5, '1.00E → 10.00E')
    same(startAfter(fromParts(10, 5)), 100, 5, '가수 10 은 두 자리 → 100')
    same(startAfter(fromParts(99.99, 5)), 100, 5, '가수 99.99 → 100')
    same(startAfter(fromParts(100, 5)), 1, 6, '가수 100 은 세 자리 → 1000 = 다음 단위의 1')
    same(startAfter(fromParts(999.99, 5)), 1, 6, '가수 999.99 → 다음 단위의 1')
    same(startAfter(fromParts(5)), 10, 0, '단위 없는 수도 같은 규칙')
    assert(isLimit(startAfter(fromParts(500, MAX_EXPONENT))), '가장 큰 단위에서 올리면 한계값')
  },
)

/** 비용 곡선만 있는 시험용 티어 입력: 효과 글자와 공격력은 쓰지 않는다. 처음 비용을 주면 그 값이 담긴다 */
function input(
  prefix: string,
  ratio: number,
  maxLevel: number,
  baseCost: Big,
): TierInput & { baseCost: Big }
function input(prefix: string, ratio: number, maxLevel: number): TierInput
function input(prefix: string, ratio: number, maxLevel: number, baseCost?: Big): TierInput {
  const tier: TierInput = { prefix, ratio, maxLevel, perLevel: ONE }
  return baseCost === undefined ? tier : { ...tier, baseCost }
}

check('config: tieredStat — 첫 티어만 처음 비용을 적고 다음 티어부터는 규칙으로 정함', () => {
  const stat = tieredStat('t', '시험', TEST_EFFECT, [
    input('가', 2, 10, fromParts(10)),
    input('나', 3, 5),
    input('다', 1.5, 7),
  ])
  assert(stat.tiers !== undefined, '티어가 있는 스탯')
  equal(stat.id, 't')
  equal(stat.name, '시험')
  equal(stat.tiers.length, 3)
  same(stat.tiers[0].baseCost, 10, 0, '첫 티어')
  // 가: 10 × 2^9 = 5120 = 5.12A → 가수 한 자리 → 10.00A
  same(stat.tiers[1].baseCost, 10, 1, '나의 처음 비용')
  // 나: 10A × 3^4 = 810A → 가수 세 자리 → 1000A = 1.00B
  same(stat.tiers[2].baseCost, 1, 2, '다의 처음 비용')
  equal(stat.tiers[1].prefix, '나', '나머지 값은 그대로')
  equal(stat.tiers[1].ratio, 3)
  equal(stat.tiers[1].maxLevel, 5)
})

check(
  'config: tieredStat — 처음 비용을 적은 티어는 그 값을 쓰고, 그다음부터는 그 티어에서 이어서 계산',
  () => {
    const stat = tieredStat('t', '시험', TEST_EFFECT, [
      input('가', 2, 10, fromParts(10)),
      input('나', 3, 5, fromParts(1, 3)), // 1.00C 로 덮어쓴다
      input('다', 1.5, 7),
    ])
    assert(stat.tiers !== undefined, '티어가 있는 스탯')
    same(stat.tiers[1].baseCost, 1, 3, '덮어쓴 값')
    // 나: 1.00C × 3^4 = 81.00C → 두 자리 → 100.00C (가가 아니라 덮어쓴 나에서 이어짐)
    same(stat.tiers[2].baseCost, 100, 3, '다의 처음 비용')
  },
)

check('config: tieredStat — 더하는 값(costAdd)이 있는 티어의 마지막 단계도 반영해서 이어감', () => {
  const stat = tieredStat('t', '시험', TEST_EFFECT, [
    { ...input('가', 1.5, 3, fromParts(10)), costAdd: 10 },
    input('나', 2, 2),
  ])
  assert(stat.tiers !== undefined, '티어가 있는 스탯')
  // 가: 10, 25, 47.5 → 마지막 47.5 → 두 자리 → 100
  same(stat.tiers[1].baseCost, 100, 0, '나의 처음 비용')
})

check('config: tieredStat — 첫 티어에 처음 비용이 없으면 오류', () => {
  // @ts-expect-error 첫 티어의 처음 비용을 빼면 타입도 막아 준다
  throws(() => tieredStat('t', '시험', TEST_EFFECT, [input('가', 2, 10)]), Error, '첫 티어')
})

check('upgrade: startAfter 와 자동 계산한 처음 비용이 공격력 강화의 모든 티어에서 맞음', () => {
  const tiers = STATS[0].tiers
  assert(tiers !== undefined, '티어가 있는 스탯')
  let start = 0
  tiers.forEach((tier, i) => {
    if (i > 0) {
      const last = stepCost(STATS[0], start - 1)
      const expected = startAfter(last)
      equal(tier.baseCost.exponent, expected.exponent, `${tier.prefix} 처음 비용의 단위`)
      equal(tier.baseCost.mantissa, expected.mantissa, `${tier.prefix} 처음 비용의 가수`)
    }
    start += tier.maxLevel
  })
})

check(
  'upgrade: 무한 공격력의 최대 레벨은 최대 재화로 레벨 0 에서 MAX 를 눌러 살 수 있는 마지막 레벨',
  () => {
    const infinite = STATS.find((stat) => stat.id === 'infinite')
    assert(infinite !== undefined, '무한 공격력 스탯')
    equal(levelCap(infinite), 7_256_293_401_416_415)
    const reachable = affordableCount(infinite, 0, Number.MAX_SAFE_INTEGER, LIMIT)
    equal(reachable, levelCap(infinite), '한계 재화로 살 수 있는 만큼이 최대 레벨과 같음')
    assert(isLimit(costOf(infinite, 0, reachable + 1)), '한 단계 더는 총비용이 한계에 닿음')
    assert(!isLimit(stepCost(infinite, levelCap(infinite))), '최대 레벨의 한 단계 비용은 한계 아래')
  },
)

check('upgrade: 최대 레벨은 maxLevel 과 비용 한계 중 작은 값', () => {
  for (const stat of STATS) {
    if (stat.tiers !== undefined) {
      const sum = stat.tiers.reduce((total, tier) => total + tier.maxLevel, 0)
      equal(levelCap(stat), sum, `${stat.name} 은 티어들의 최대 레벨 합`)
    } else if (stat.maxLevel !== undefined) {
      equal(levelCap(stat), stat.maxLevel, `${stat.name} 은 maxLevel`)
    }
  }
  equal(levelCap(STATS[6]), 7_256_293_401_416_415) // 최대가 없으면 비용 한계까지: 한계값(Z 10개)에 닿기 직전의 레벨
  equal(levelCap(TEST_STATS[0]), 7_256_293_401_422_886) // 비용 한계 레벨이 정수 한계보다 작아서 비용 한계가 먼저
})

check(
  'upgrade: visibleStats — 대신 나오는 스탯은 숨어 있다가 대상이 최대 레벨이면 그 자리에 나옴',
  () => {
    const ids = (levels: number[]) =>
      visibleStats(STATS, levels)
        .map((i) => STATS[i].id)
        .join(',')
    const usual = 'attack,amplify,critChance,critDamage,ultimate,attackSpeed'
    const swapped = 'infinite,amplify,critChance,critDamage,ultimate,attackSpeed'
    const zero = STATS.map(() => 0)
    const withAttack = (level: number) => zero.map((value, i) => (i === 0 ? level : value))
    const cap = levelCap(STATS[0])
    equal(ids(zero), usual, '처음')
    equal(ids(withAttack(cap - 1)), usual, '최대 직전')
    equal(ids(withAttack(cap)), swapped, '공격력 강화 최대')
    // 다른 스탯을 모두 올려도 공격력 강화가 최대가 아니면 나오지 않는다
    const others = STATS.map((stat, i) => (i === 0 || i === 6 ? 0 : levelCap(stat)))
    equal(ids(others), usual, '다른 스탯만 최대')
    // 대신 나오는 것이 없는 목록은 순서 그대로
    equal(visibleStats(TEST_STATS, [0, 0, 0]).join(','), '0,1,2')
  },
)

// ---- 티어 ----
const gradient = (end: string, center: string) =>
  `linear-gradient(180deg, ${end} 0%, ${center} 50%, ${end} 100%)`

check('tiers: 티어 표 — 11단계, 로마 숫자', () => {
  equal(MAX_TIER, 11)
  equal(TIERS.length, 11)
  equal(TIERS.map((t) => t.numeral).join(' '), 'I II III IV V VI VII VIII IX X XI')
})

check('tiers: 띠 — 티어 I 은 띠 없음, II~VII 은 한 색, VIII~XI 은 가운데가 다른 그라데이션', () => {
  equal(TIERS[0].band, null, '티어 I')
  const solid = ['#5f6472', '#f4f5f9', '#8be04e', '#3d7bff', '#b794ff', '#ff4d4d']
  solid.forEach((color, i) => equal(TIERS[i + 1].band, color, `티어 ${TIERS[i + 1].numeral}`))
  equal(TIERS[7].band, gradient('#f5c451', '#ffffff'), '티어 VIII 금색+흰색')
  equal(TIERS[8].band, gradient('#4fc3ff', '#ffffff'), '티어 IX 하늘색+흰색')
  equal(TIERS[9].band, gradient('#9b4dff', '#1c0a33'), '티어 X 보라색+어두운 보라빛 검정')
  equal(TIERS[10].band, gradient('#e0115f', '#2e0614'), '티어 XI 루비색+어두운 적갈색 검정')
  const bands = TIERS.slice(1).map((t) => t.band)
  equal(new Set(bands).size, MAX_TIER - 1, '티어마다 다른 색')
})

check('tiers: 별 — 티어 I 은 비고, II~VI 은 ☆ 를 채우고, VII~XI 은 앞에서부터 ★ 로 바꿈', () => {
  const expected = [
    '',
    '☆',
    '☆☆',
    '☆☆☆',
    '☆☆☆☆',
    '☆☆☆☆☆',
    '★☆☆☆☆',
    '★★☆☆☆',
    '★★★☆☆',
    '★★★★☆',
    '★★★★★',
  ]
  expected.forEach((stars, i) => equal(TIERS[i].stars, stars, `티어 ${TIERS[i].numeral}`))
  // 표를 고칠 때 생길 수 있는 실수를 잡는 규칙
  TIERS.forEach(({ numeral, stars }, i) => {
    const chars = [...stars]
    assert(
      chars.length <= 5 && chars.every((s) => s === '☆' || s === '★'),
      `티어 ${numeral}: ${stars}`,
    )
    const filled = chars.filter((s) => s === '★').length
    assert(
      chars.slice(0, filled).every((s) => s === '★'),
      `티어 ${numeral}: ★ 는 맨 앞부터`,
    )
    if (i >= 1 && i <= 5) equal(chars.length, i, `티어 ${numeral}: ☆ 는 티어마다 하나씩 늘어남`)
    if (i >= 6) equal(filled, i - 5, `티어 ${numeral}: ★ 는 티어마다 하나씩 늘어남`)
    if (i >= 5) equal(chars.length, 5, `티어 ${numeral}: VI 부터는 별 다섯 칸`)
  })
  equal(new Set(TIERS.map((t) => t.stars)).size, MAX_TIER, '티어마다 다른 별')
})

check('tiers: tierInfo — 범위를 맞춰 표의 한 줄을 꺼냄', () => {
  equal(tierInfo(1), TIERS[0])
  equal(tierInfo(2), TIERS[1])
  equal(tierInfo(11), TIERS[10])
  equal(tierInfo(0), TIERS[0], '0 은 티어 I')
  equal(tierInfo(-5), TIERS[0], '음수는 티어 I')
  equal(tierInfo(Number.NaN), TIERS[0], 'NaN 은 티어 I')
  equal(tierInfo(12), TIERS[10], '최대를 넘으면 티어 XI')
  equal(tierInfo(1000), TIERS[10], '아주 큰 값')
  equal(tierInfo(2.9), TIERS[1], '소수는 내림')
})

/** 공격력 강화의 티어마다 끝나는 저장 레벨(티어를 이어 붙여 센 값): 설정(`STATS`)을 따라간다 */
const ATTACK_TIERS = STATS[0].tiers ?? []
/** 공격력 강화의 i 번째(0 부터) 티어 */
function attackTier(i: number) {
  const tier = ATTACK_TIERS[i]
  assert(tier !== undefined, `티어 ${i + 1} 이 없음`)
  return tier
}
const TIER_ENDS: number[] = []
ATTACK_TIERS.reduce((end, tier) => {
  TIER_ENDS.push(end + tier.maxLevel)
  return end + tier.maxLevel
}, 0)

check('tiers: tierOf — 레벨이 속한 티어 (초급 I, 중급 II, … 초월 XI)', () => {
  const attack = STATS[0]
  equal(tierOf(attack, 0), 1, '처음')
  TIER_ENDS.forEach((end, i) => {
    const name = ATTACK_TIERS[i].prefix
    equal(tierOf(attack, end - 1), i + 1, `${name} 마지막 직전`)
    equal(tierOf(attack, end), Math.min(i + 2, TIER_ENDS.length), `${name} 최대 = 다음 티어 시작`)
  })
  equal(tierOf(STATS[5], 500), 1, '티어를 쓰지 않는 스탯은 티어 I')
  for (const level of [0, 1, 10000]) {
    equal(tierOf(STATS[6], level), MAX_TIER, `정해진 티어가 있는 스탯은 늘 그 티어 (${level})`)
  }
})

check('upgrade: segmentOf — 레벨이 속한 구간과 그 이름·범위', () => {
  const attack = STATS[0]
  let start = 0
  ATTACK_TIERS.forEach((tier, i) => {
    const end = TIER_ENDS[i]
    for (const level of [start, end - 1]) {
      const seg = segmentOf(attack, level)
      equal(seg.index, i, `${tier.prefix} 레벨 ${level}`)
      equal(seg.name, `${tier.prefix} 공격력 강화`)
      equal(seg.start, start)
      equal(seg.end, end)
      equal(seg.effect, effectText(attack.effect, tier.perLevel))
    }
    start = end
  })
  const last = TIER_ENDS.length - 1
  equal(segmentOf(attack, TIER_ENDS[last]).index, last, '최대에서도 마지막 구간')
  equal(segmentOf(attack, TIER_ENDS[last]).name, `${ATTACK_TIERS[last].prefix} 공격력 강화`)
  const speed = segmentOf(STATS[5], 5)
  equal(speed.index, 0)
  equal(speed.name, '공격속도 강화', '티어 없는 스탯은 이름 그대로')
  equal(speed.start, 0)
  equal(speed.end, plain(STATS[5]).maxLevel)
})

check('upgrade: 구간의 효과 글자는 그 구간의 레벨당 효과에서 만듦 (모든 스탯)', () => {
  for (const stat of STATS) {
    if (stat.tiers === undefined) {
      equal(segmentOf(stat, 0).effect, effectText(stat.effect, stat.perLevel ?? ONE), stat.name)
      continue
    }
    let start = 0
    for (const tier of stat.tiers) {
      equal(
        segmentOf(stat, start).effect,
        effectText(stat.effect, tier.perLevel),
        `${tier.prefix} ${stat.name}`,
      )
      start += tier.maxLevel
    }
  }
})

check(
  'upgrade: 초급 공격력 강화 비용은 다음 = 이전 × 배율 + 더하는 값 (처음 비용부터, 설정 값을 따름)',
  () => {
    const attack = STATS[0]
    const first = attackTier(0)
    const add = first.costAdd ?? 0
    // 처음 비용은 오차 없이 정확해야 한다(내부 오차로 10 이 9.99 로 보이지 않게)
    same(stepCost(attack, 0), first.baseCost.mantissa, first.baseCost.exponent, '처음 비용')
    let expected = toNumber(first.baseCost)
    for (let level = 0; level < first.maxLevel; level++) {
      nearly(stepCost(attack, level), expected, 1e-11, `초급 ${level}`)
      expected = expected * first.ratio + add
    }
  },
)

check('upgrade: 중급 공격력 강화 비용은 처음 비용에서 레벨마다 × 배율 (설정 값을 따름)', () => {
  const attack = STATS[0]
  const second = attackTier(1)
  const start = toNumber(stepCost(attack, TIER_ENDS[0]))
  const span = second.maxLevel
  for (const local of [0, 1, 10, 100, span - 1]) {
    nearly(
      stepCost(attack, TIER_ENDS[0] + local),
      start * second.ratio ** local,
      1e-11,
      `중급 ${local}`,
    )
  }
  assert(!isLimit(stepCost(attack, TIER_ENDS[1] - 1)), '중급 마지막 단계도 한계가 아님')
})

check('upgrade: 티어 구간의 총비용이 한 단계씩 더한 합과 같음 (임의 80개)', () => {
  const rng = mulberry32(2611)
  const attack = STATS[0]
  for (let i = 0; i < 80; i++) {
    const second = rng() < 0.5
    const start = second ? TIER_ENDS[0] : 0
    const span = second ? attackTier(1).maxLevel : attackTier(0).maxLevel
    const level = start + Math.floor(rng() * (span - 1))
    const count = 1 + Math.floor(rng() * Math.min(300, start + span - level))
    let sum = 0
    for (let k = 0; k < count; k++) sum += toNumber(stepCost(attack, level + k))
    nearly(costOf(attack, level, count), sum, 1e-10, `레벨 ${level} +${count}`)
  }
})

check(
  'upgrade: 초급의 적은 단계 총비용은 한 단계씩 더한 합과 상대 1e-15 이내 (레벨 0~60, 1~60단계)',
  () => {
    const attack = STATS[0]
    for (let level = 0; level <= 60; level++) {
      let sum = ZERO
      for (let count = 1; count <= 60; count++) {
        sum = add(sum, stepCost(attack, level + count - 1))
        const error = Math.abs(toNumber(costOf(attack, level, count)) / toNumber(sum) - 1)
        assert(error <= 1e-15, `레벨 ${level} +${count}: 오차 ${error}`)
      }
    }
  },
)

check('upgrade: 한 번에 두 구간에 걸치는 총비용은 거부', () => {
  throws(() => costOf(STATS[0], 995, 10), RangeError, '초급 끝을 넘음')
  throws(() => costOf(STATS[0], TIER_ENDS[1] - 5, 10), RangeError, '중급 끝을 넘음')
  costOf(STATS[0], 990, 10) // 구간 끝까지는 가능
})

check('upgrade: 구간 끝에서는 남은 단계만 사고, 다음 구매는 다음 티어', () => {
  const attack = STATS[0]
  const first = planPurchase(attack, 995, 10000, LIMIT)
  assert(first.ok, '초급 995 → +10000')
  equal(first.count, 5, '초급 끝까지만')
  equal(first.level, 1000)
  const next = planPurchase(attack, 1000, 10, LIMIT)
  assert(next.ok, '중급 시작')
  equal(next.count, 10)
  equal(next.level, 1010)
  const last = planPurchase(attack, TIER_ENDS[1] - 10, 10000, LIMIT)
  assert(last.ok, '중급 끝 10단계 전 → +10000')
  equal(last.count, 10)
  equal(last.level, TIER_ENDS[1])
  const third = planPurchase(attack, TIER_ENDS[1], 1, LIMIT)
  assert(third.ok, '중급을 끝내면 상급이 열림')
  const top = TIER_ENDS[TIER_ENDS.length - 1]
  const end = planPurchase(attack, top - 10, 100000, LIMIT)
  assert(end.ok, '마지막 티어 끝')
  equal(end.count, 10)
  equal(end.level, top)
  const done = planPurchase(attack, top, 1, LIMIT)
  assert(!done.ok && done.reason === 'maxed', '마지막 티어 최대')
  const poor = planPurchase(attack, 1000, 1, fromParts(90, 2))
  assert(!poor.ok && poor.reason === 'insufficient', '재화가 중급 처음 비용 100.00B 보다 적음')
})

/** 비교 기준: 티어마다 올린 레벨 × 레벨당 효과를 일반 수로 바꿔서 더한 값. 티어가 없으면 레벨 × 레벨당 효과 */
function plainBonus(stat: StatSpec, level: number): number {
  if (stat.tiers === undefined) return level * toNumber(stat.perLevel ?? ONE)
  let total = 0
  let start = 0
  for (const tier of stat.tiers) {
    total += Math.min(Math.max(level - start, 0), tier.maxLevel) * toNumber(tier.perLevel)
    start += tier.maxLevel
  }
  return total
}

check('combat: bonusOf — 티어마다 올린 레벨 × 그 티어의 레벨당 효과를 더함', () => {
  const attack = STATS[0]
  same(bonusOf(attack, 0), 0, 0, '레벨 0')
  same(bonusOf(TEST_STATS[0], 7), 7, 0, '티어도 레벨당 효과도 없으면 레벨 그대로')
  // 티어의 시작, 둘째 레벨, 마지막 직전, 끝
  TIER_ENDS.forEach((end, i) => {
    const start = end - attackTier(i).maxLevel
    for (const level of [start + 1, start + 2, end - 1, end]) {
      nearly(bonusOf(attack, level), plainBonus(attack, level), 1e-12, `공격력 보너스 ${level}`)
    }
  })
})

check('combat: bonusOf — 티어 없는 스탯은 레벨 × 레벨당 효과', () => {
  const stat: StatSpec = {
    id: 'p',
    name: '시험',
    effect: TEST_EFFECT,
    baseCost: ONE,
    ratio: 2,
    perLevel: fromParts(100),
  }
  same(bonusOf(stat, 0), 0, 0, '레벨 0')
  same(bonusOf(stat, 7), 700, 0, '일곱 레벨')
  nearly(bonusOf(stat, 1000), 100_000, 1e-15, '천 레벨')
})

check(
  'upgrade: 공격속도 강화 비용은 처음 비용에서 레벨마다 × 배율(더하는 값이 있으면 더함)이고, 총비용은 한 단계씩 더한 합 (설정 값을 따름)',
  () => {
    const stat = plain(STATS[5])
    const added = stat.costAdd ?? 0
    const cap = levelCap(stat)
    let expected = toNumber(stat.baseCost)
    for (let level = 0; level < cap; level++) {
      nearly(stepCost(stat, level), expected, 1e-11, `공격속도 ${level}`)
      expected = expected * stat.ratio + added
    }
    const rng = mulberry32(2611)
    for (let i = 0; i < 80; i++) {
      const level = Math.floor(rng() * (cap - 1))
      const count = 1 + Math.floor(rng() * Math.min(300, cap - level))
      let sum = 0
      for (let k = 0; k < count; k++) sum += toNumber(stepCost(stat, level + k))
      nearly(costOf(stat, level, count), sum, 1e-10, `레벨 ${level} +${count}`)
    }
    const last = planPurchase(stat, cap - 5, 100000, LIMIT)
    assert(last.ok, '최대 5단계 전 → +100000')
    equal(last.count, 5)
    equal(last.level, cap)
    const done = planPurchase(stat, cap, 1, LIMIT)
    assert(!done.ok && done.reason === 'maxed', '최대')
  },
)

check('combat: bonusOf — 레벨당 효과가 일반 수의 정수 한계나 표현 범위를 넘어도 계산', () => {
  const stat = tieredStat('t', '시험', TEST_EFFECT, [
    { ...input('가', 2, 10, fromParts(10)), perLevel: fromParts(2) },
    { ...input('나', 2, 5), perLevel: fromParts(3, 7) }, // 3.00G = 3 × 10^21
    { ...input('다', 2, 5), perLevel: fromParts(1, 200) }, // 10^600
  ])
  same(bonusOf(stat, 10), 20, 0, '첫 티어')
  nearly(bonusOf(stat, 12), 6e21, 1e-15, '정수 한계를 넘는 티어')
  same(bonusOf(stat, 18), 3, 200, 'number 에 담기지 않는 티어')
})

check('upgrade: 최대 레벨 직전에는 남은 단계만 사고 그 뒤에는 막힘', () => {
  for (const stat of STATS) {
    if (stat.id === 'infinite') continue // 최대가 없다
    const cap = levelCap(stat)
    const last = planPurchase(stat, cap - 5, 100000, LIMIT)
    assert(last.ok, `${stat.name} 최대 5단계 전 → +100000`)
    equal(last.count, 5, stat.name)
    equal(last.level, cap, stat.name)
    const done = planPurchase(stat, cap, 1, LIMIT)
    assert(!done.ok && done.reason === 'maxed', `${stat.name} 최대`)
  }
})

check('upgrade: 큰 레벨의 비용도 정확 (비율 2 와 1.7)', () => {
  const doubling: StatSpec = {
    id: 'd',
    name: '두 배',
    effect: TEST_EFFECT,
    baseCost: fromParts(1, 3), // 1.00C
    ratio: 2,
  }
  // 1.00C × 2^999 = 10^9 × 2^999
  const cost = stepCost(doubling, 999)
  assertNormalized(cost, '두 배 999')
  const error = relativeError(cost, { digits: 2n ** 999n, shift10: 9 })
  assert(error <= 1e-12, `두 배 999 비용 오차 ${error}`)
  // 1.00C × 2^9999, 약 10^3019
  const top = stepCost(doubling, 9999)
  assertNormalized(top, '두 배 9999')
  assert(!isLimit(top), '두 배 9999 는 한계가 아님')
  const topError = relativeError(top, { digits: 2n ** 9999n, shift10: 9 })
  assert(topError <= 1e-11, `두 배 9999 비용 오차 ${topError}`)
  // 1.00E × 1.7^99999 = 10^15 × (17÷10)^99999
  const steep: StatSpec = {
    id: 's',
    name: '가파름',
    effect: TEST_EFFECT,
    baseCost: fromParts(1, 5), // 1.00E
    ratio: 1.7,
  }
  const far = stepCost(steep, 99999)
  assertNormalized(far, '가파름 99999')
  assert(!isLimit(far), '가파름 99999 는 한계가 아님')
  const exact = exactRatioPower(17n, 10n, 99999)
  const farError = relativeError(far, { digits: exact.digits, shift10: exact.shift10 + 15 })
  assert(farError <= 1e-10, `가파름 99999 비용 오차 ${farError}`)
})

check('upgrade: 비용 예시 (공격력·방어력)', () => {
  same(costOf(TEST_STATS[0], 0, 1), 10, 0)
  equal(formatBig(stepCost(TEST_STATS[0], 10)), '40.45')
  equal(formatBig(costOf(TEST_STATS[0], 0, 10)), '203.03')
  equal(formatBig(costOf(TEST_STATS[0], 0, 100)), '78.28B')
  equal(formatBig(costOf(TEST_STATS[0], 0, 1000)), '332.46T')
  equal(formatBig(costOf(TEST_STATS[1], 0, 10)), '113.33A')
  throws(() => costOf(TEST_STATS[0], 0, 0), RangeError, '0단계')
  throws(() => costOf(TEST_STATS[0], 0, 1.5), RangeError, '소수 단계')
})

check('upgrade: 총비용이 정확한 합과 상대 1e-11 이내 (스탯·레벨·단계 임의 150개)', () => {
  const rng = mulberry32(9)
  for (let n = 0; n < 150; n++) {
    const statIndex = Math.floor(rng() * 3)
    const level = Math.floor(rng() * 501)
    const count = 1 + Math.floor(rng() * 1000)
    const cost = costOf(TEST_STATS[statIndex], level, count)
    assertNormalized(cost, `스탯 ${statIndex} 레벨 ${level} +${count}`)
    const error = relativeError(cost, exactCost(statIndex, level, count))
    assert(error <= 1e-11, `스탯 ${statIndex} 레벨 ${level} +${count} 오차 ${error}`)
  }
})

check('upgrade: 공식이 한 단계씩 더한 합과 같음 (임의 60개)', () => {
  const rng = mulberry32(10)
  for (let n = 0; n < 60; n++) {
    const stat = TEST_STATS[Math.floor(rng() * 3)]
    const level = Math.floor(rng() * 300)
    const count = 1 + Math.floor(rng() * 200)
    let sum = ZERO
    for (let i = 0; i < count; i++) sum = add(sum, stepCost(stat, level + i))
    const error = relativeErrorBetween(costOf(stat, level, count), sum)
    assert(error <= 1e-11, `${stat.name} 레벨 ${level} +${count} 오차 ${error}`)
  }
})

function relativeErrorBetween(a: Big, b: Big): number {
  return Math.abs(toNumber(a) / toNumber(b) - 1)
}

check('upgrade: 최대 레벨', () => {
  equal(levelCap(TEST_STATS[0]), 7_256_293_401_422_886) // 한 단계 비용이 한계에 닿는 레벨
  equal(levelCap(edgeStat), EDGE_N + 1)
  assert(isLimit(stepCost(edgeStat, EDGE_N + 3)), '최대 레벨을 넘으면 한 단계 비용이 한계')
  assert(!isLimit(stepCost(edgeStat, EDGE_N - 2)), '최대 레벨 바로 아래는 한계가 아님')
})

check('upgrade: 구매 — 1단계도 못 사면 거절, 요청보다 모자라면 살 수 있는 만큼만 삼', () => {
  const attack = TEST_STATS[0]
  const poor = planPurchase(attack, 0, 1, fromNumber(5))
  assert(!poor.ok && poor.reason === 'insufficient', '재화 5 로 +1')
  const none = planPurchase(attack, 0, 10, fromNumber(9))
  assert(!none.ok && none.reason === 'insufficient', '재화 9 로 +10 (+1 도 못 삼)')
  // 비용: 10, 11.5, 13.225, … → 누적 10, 21.5, 34.725
  const partial = planPurchase(attack, 0, 10, fromNumber(25))
  assert(partial.ok, '재화 25 로 +10 은 +2 까지 살 수 있음')
  equal(partial.count, 2)
  equal(partial.level, 2)
  equal(formatBig(partial.cost), '21.50')
  equal(formatBig(partial.balance), '3.50')
})

check('upgrade: affordableCount — 재화로 살 수 있는 가장 큰 단계 수', () => {
  const attack = TEST_STATS[0]
  equal(affordableCount(attack, 0, 10, fromNumber(9)), 0, '1단계도 못 삼')
  equal(affordableCount(attack, 0, 10, fromNumber(10)), 1, '딱 1단계 비용')
  equal(affordableCount(attack, 0, 10, fromNumber(21.4)), 1, '2단계 비용에서 0.1 모자람')
  equal(affordableCount(attack, 0, 10, fromNumber(21.5)), 2, '딱 2단계 비용')
  equal(affordableCount(attack, 0, 10, LIMIT), 10, '넉넉하면 요청한 만큼')
  equal(affordableCount(attack, 0, 1, LIMIT), 1)
  const exact = costOf(attack, 3, 7)
  equal(affordableCount(attack, 3, 100, exact), 7, '딱 맞는 재화')
  equal(affordableCount(attack, 3, 100, subtract(exact, fromNumber(0.01))), 6, '조금 모자란 재화')
  equal(affordableCount(attack, Number.MAX_SAFE_INTEGER, 5, LIMIT), 0, '최대 레벨')
})

check(
  'upgrade: affordableCount — 티어 끝에서 남은 단계까지만, 총비용이 한계에 닿는 단계 수는 뺌',
  () => {
    const attack = STATS[0]
    equal(affordableCount(attack, 995, 10000, LIMIT), 5, '초급 끝까지 5단계')
    equal(affordableCount(attack, 1000, 10, LIMIT), 10, '중급은 새로 시작')
    equal(affordableCount(attack, levelCap(attack), 10, LIMIT), 0, '최대 레벨')
    const tight: StatSpec = {
      id: 'tight',
      name: '빠듯',
      effect: TEST_EFFECT,
      baseCost: fromParts(500, MAX_EXPONENT),
      ratio: 1.5,
    }
    equal(affordableCount(tight, 0, 2, LIMIT), 1, '두 단계 합계는 한계라 한 단계만')
    equal(affordableCount(tight, 1, 1, LIMIT), 1, '두 번째 단계 하나는 한계 아래')
  },
)

check(
  'upgrade: affordableCount 는 하나씩 늘려 가며 찾은 값과 같음 (스탯·레벨·재화 임의 300개)',
  () => {
    const rng = mulberry32(2612)
    const stats: readonly StatSpec[] = [...TEST_STATS, STATS[0], STATS[1]]
    for (let i = 0; i < 300; i++) {
      const stat = stats[Math.floor(rng() * stats.length)]
      const level = Math.floor(rng() * 1500)
      const requested = [1, 10, 100, 1000, 10000][Math.floor(rng() * 5)]
      const room = Math.min(requested, Math.max(0, segmentOf(stat, level).end - level))
      // 재화: room 단계 총비용의 0 ~ 1.2 배 사이의 임의 값 (큰 수 그대로 곱해서 일반 숫자로 넘치지 않게)
      const balance = multiply(costOf(stat, level, Math.max(1, room)), fromNumber(rng() * 1.2))
      let expected = 0
      for (let count = 1; count <= room && count <= 1000; count++) {
        if (compare(costOf(stat, level, count), balance) > 0) break
        expected = count
      }
      if (room > 1000 && expected === 1000) continue // 하나씩 찾는 쪽은 1000 에서 멈춘다
      equal(
        affordableCount(stat, level, requested, balance),
        expected,
        `${stat.id} 레벨 ${level} +${requested}`,
      )
    }
  },
)

check('upgrade: previewPurchase — 버튼에 보일 단계 수와 비용', () => {
  const attack = TEST_STATS[0]
  const rich = previewPurchase(attack, 0, 10, LIMIT)
  assert(rich !== null && rich.affordable, '넉넉함')
  equal(rich.count, 10)
  equal(formatBig(rich.cost), '203.03')
  const partial = previewPurchase(attack, 0, 10, fromNumber(25))
  assert(partial !== null && partial.affordable, '일부만 살 수 있음')
  equal(partial.count, 2)
  equal(formatBig(partial.cost), '21.50')
  const poor = previewPurchase(attack, 0, 10, fromNumber(5))
  assert(poor !== null && !poor.affordable, '1단계도 못 삼')
  equal(poor.count, 1, '못 살 때는 1단계로 보여 줌')
  equal(formatBig(poor.cost), '10', '1단계 비용')
  equal(previewPurchase(attack, Number.MAX_SAFE_INTEGER, 10, LIMIT), null, '최대 레벨')
  const near = previewPurchase(STATS[0], 995, 10000, LIMIT)
  assert(near !== null && near.affordable, '티어 끝 근처')
  equal(near.count, 5, '티어 끝까지 남은 단계')
  const tight: StatSpec = {
    id: 'tight',
    name: '빠듯',
    effect: TEST_EFFECT,
    baseCost: fromParts(500, MAX_EXPONENT),
    ratio: 1.5,
  }
  const second = previewPurchase(tight, 1, 1, LIMIT)
  assert(second !== null && second.affordable, '두 번째 단계 하나는 살 수 있음')
})

check('upgrade: 구매 — 딱 맞으면 재화 0, 넉넉하면 비용만큼 줄고 레벨이 오름', () => {
  const exact = planPurchase(TEST_STATS[0], 0, 1, fromNumber(10))
  assert(exact.ok, '재화 10 으로 +1')
  equal(exact.count, 1)
  equal(exact.level, 1)
  same(exact.balance, 0, 0)
  same(exact.cost, 10, 0)

  const rich = planPurchase(TEST_STATS[0], 0, 10, fromNumber(1000))
  assert(rich.ok, '재화 1000 으로 +10')
  equal(rich.count, 10)
  equal(rich.level, 10)
  equal(formatBig(rich.balance), '796.96')
  equal(formatBig(rich.cost), '203.03')
})

check('upgrade: 구매 — 최대 레벨이면 막고, 남은 단계보다 많이 요청하면 남은 만큼으로 줄임', () => {
  const maxed = planPurchase(TEST_STATS[0], Number.MAX_SAFE_INTEGER, 1, LIMIT)
  assert(!maxed.ok && maxed.reason === 'maxed', '최대 레벨')

  const cap = levelCap(edgeStat)
  const adjusted = planPurchase(edgeStat, cap - 2, 1000, LIMIT)
  assert(adjusted.ok, '남은 2단계는 살 수 있음')
  equal(adjusted.count, 2)
  equal(adjusted.level, cap)
  const after = planPurchase(edgeStat, adjusted.level, 1, LIMIT)
  assert(!after.ok && after.reason === 'maxed', '최대 레벨에 닿으면 막힘')
})

check('upgrade: 구매 — 비용이 한계에 닿으면 재화가 한계값이어도 그 단계는 사지 않음', () => {
  const tight: StatSpec = {
    id: 'tight',
    name: '빠듯',
    effect: TEST_EFFECT,
    baseCost: fromParts(500, MAX_EXPONENT),
    ratio: 1.5,
  }
  equal(levelCap(tight), 2)
  const both = planPurchase(tight, 0, 2, LIMIT)
  assert(both.ok, '두 단계 합계는 한계를 넘지만 한 단계는 살 수 있음')
  equal(both.count, 1, '한계에 닿지 않는 만큼만')
  equal(both.balance.exponent, MAX_EXPONENT)
  assert(
    Math.abs(both.balance.mantissa - (MAX_MANTISSA - 500)) < 1e-9,
    `남은 재화 ${both.balance.mantissa}`,
  )
  const second = planPurchase(tight, 1, 1, both.balance)
  assert(
    !second.ok && second.reason === 'insufficient',
    '첫 단계를 사고 남은 재화로는 두 번째를 못 삼',
  )
})

check('upgrade: 임의의 구매 800번 뒤에도 재화는 음수가 아니고 레벨은 최대를 넘지 않음', () => {
  const rng = mulberry32(11)
  let balance = fromParts(1, 2)
  const levels = [0, 0, 0]
  let bought = 0
  let rejected = 0
  for (let n = 0; n < 800; n++) {
    const statIndex = Math.floor(rng() * 3)
    const requested = [1, 10, 100, 1000][Math.floor(rng() * 4)]
    // 재화가 금방 바닥나지 않게 가끔 임의의 수입을 더한다
    if (rng() < 0.3)
      balance = add(balance, fromParts(1 + Math.floor(rng() * 900), Math.floor(rng() * 12)))
    const result = planPurchase(TEST_STATS[statIndex], levels[statIndex], requested, balance)
    if (!result.ok) {
      rejected += 1
      continue
    }
    bought += 1
    const drop = toNumber(balance) - toNumber(result.balance)
    assert(
      Math.abs(drop - toNumber(result.cost)) <= toNumber(balance) * 1e-12,
      `비용만큼 줄어야 함: 줄어든 ${drop}, 비용 ${toNumber(result.cost)}`,
    )
    balance = result.balance
    assertNormalized(balance)
    assert(compare(balance, ZERO) >= 0, '재화가 음수')
    equal(result.level, levels[statIndex] + result.count, '레벨 증가량')
    levels[statIndex] = result.level
    assert(result.level <= levelCap(TEST_STATS[statIndex]), '최대 레벨 초과')
  }
  assert(
    bought > 50 && rejected > 50,
    `구매 ${bought}번, 거절 ${rejected}번: 두 경우 모두 충분히 나와야 함`,
  )
})

// ---- Task 9: 강화 배율과 롱터치 시점 ----
check('config: 강화 배율 선택지는 +1 · +10 · +100 · +1000 · MAX 이고 기본은 +1', () => {
  equal(JSON.stringify(AMOUNTS), JSON.stringify([1, 10, 100, 1000, MAX_AMOUNT]))
  equal(
    MAX_AMOUNT,
    Number.MAX_SAFE_INTEGER,
    'MAX 는 가장 큰 안전한 정수(단계 수는 레벨 상한을 못 넘음)',
  )
  equal(DEFAULT_AMOUNT, 1)
  assert(AMOUNTS.includes(DEFAULT_AMOUNT), '기본 배율이 선택지 안에 있음')
})

check('MAX 배율: 재화로 살 수 있는 만큼 사고, 한 단계 더는 못 산다 (무한 공격력)', () => {
  const infinite = STATS.find((stat) => stat.id === 'infinite')
  assert(infinite !== undefined, '무한 공격력 스탯')
  for (const balance of [
    fromParts(1, 131),
    fromParts(5, 140),
    fromParts(1, 200),
    fromParts(7.7, 600),
    fromParts(9, 1000),
  ]) {
    const preview = previewPurchase(infinite, 0, MAX_AMOUNT, balance)
    assert(preview !== null && preview.affordable, '살 수 있음')
    assert(preview.count >= 1, '1단계 이상')
    assert(compare(preview.cost, balance) <= 0, '비용이 재화 이하')
    assert(compare(costOf(infinite, 0, preview.count + 1), balance) > 0, '한 단계 더는 못 삼')
    const plan = planPurchase(infinite, 0, MAX_AMOUNT, balance)
    assert(plan.ok, '구매됨')
    equal(plan.count, preview.count, '미리보기와 실제 구매 단계 수가 같음')
  }
})

check(
  'MAX 배율: 단계 수가 2^53 근처로 커도 탐색이 끝나고 정확하다 (재화를 단위 ZZZZZZZZZZ 로 설정)',
  () => {
    const infinite = STATS.find((stat) => stat.id === 'infinite')
    assert(infinite !== undefined, '무한 공격력 스탯')
    const unitOf = (letters: string) => {
      const exponent = readUnit(letters)
      assert(exponent !== null, `단위 ${letters}`)
      return exponent
    }
    for (const letters of ['ZZZZZZZZZZ', 'ZZZZZZZZZ', 'ZZZZZZZZ', 'ZZZZZZ', 'ZZZ']) {
      for (const mantissa of [1, 5.5, 999.99]) {
        const balance = fromParts(mantissa, unitOf(letters))
        const count = affordableCount(infinite, 0, MAX_AMOUNT, balance)
        assert(count >= 1, `${mantissa}${letters}: 살 수 있음`)
        assert(
          !isLimit(costOf(infinite, 0, count)),
          `${mantissa}${letters}: 비용이 한계에 닿지 않음`,
        )
        assert(
          compare(costOf(infinite, 0, count), balance) <= 0,
          `${mantissa}${letters}: 비용 ≤ 재화`,
        )
        const room = stepsLeft(infinite, 0)
        assert(
          count === room ||
            isLimit(costOf(infinite, 0, count + 1)) ||
            compare(costOf(infinite, 0, count + 1), balance) > 0,
          `${mantissa}${letters}: 한 단계 더는 못 삼`,
        )
      }
    }
  },
)

check('MAX 배율: 일반 스탯은 티어 끝까지만, 재화가 모자라면 못 사는 1단계를 흐리게 보여 줌', () => {
  const attack = STATS[0]
  const rich = previewPurchase(attack, 0, MAX_AMOUNT, LIMIT)
  assert(rich !== null, '미리보기')
  equal(rich.count, stepsLeft(attack, 0), '티어 끝까지')
  const poor = previewPurchase(attack, 0, MAX_AMOUNT, ZERO)
  assert(poor !== null && !poor.affordable && poor.count === 1, '못 살 때는 1단계')
})

check('formatCount: 1000 미만은 정수 그대로, 1000 이상은 큰 수 단위로 쓴다', () => {
  equal(formatCount(0), '0')
  equal(formatCount(7), '7')
  equal(formatCount(999), '999')
  equal(formatCount(1000), '1.00A')
  equal(formatCount(1234), '1.23A')
  equal(formatCount(1_234_567), '1.23B')
  equal(formatCount(Number.MAX_SAFE_INTEGER), '9.00E', '가장 큰 단계 수도 쓸 수 있음')
})

// 간격은 손으로 조정하는 값이라, 검사는 상수에서 기댓값을 계산한다
check('holdRepeat: 누른 시간별 구매 횟수 (누른 순간 1회 포함)', () => {
  assert(HOLD_DELAY_MS > 0 && HOLD_INTERVAL_MS > 0, '시간은 양수')
  const table: [number, number][] = [
    [0, 1],
    [HOLD_DELAY_MS - 1, 1],
    [HOLD_DELAY_MS, 2],
    [HOLD_DELAY_MS + HOLD_INTERVAL_MS - 1, 2],
    [HOLD_DELAY_MS + HOLD_INTERVAL_MS, 3],
    [HOLD_DELAY_MS + 10 * HOLD_INTERVAL_MS, 12],
  ]
  for (const [heldMs, count] of table) equal(purchasesAfterHold(heldMs), count, `${heldMs}ms`)
  equal(purchasesAfterHold(-50), 1, '음수 시간')
})

check('holdRepeat: 다음 구매까지의 시간을 누적하면 누른 시간별 횟수와 맞음', () => {
  equal(nextRepeatDelay(1), HOLD_DELAY_MS)
  equal(nextRepeatDelay(2), HOLD_INTERVAL_MS)
  equal(nextRepeatDelay(30), HOLD_INTERVAL_MS)
  let at = 0 // k 번째 구매가 일어나는 시각
  for (let k = 1; k <= 50; k++) {
    equal(purchasesAfterHold(at), k, `${k}번째 구매 시각 ${at}ms`)
    if (k >= 2) equal(purchasesAfterHold(at - 1), k - 1, `${k}번째 구매 직전 ${at - 1}ms`)
    at += nextRepeatDelay(k)
  }
})

// ---- 롱터치가 끊기는 거리 ----
const BUTTON = { left: 100, top: 50, right: 200, bottom: 90 }

check('holdRepeat: 버튼 가장자리까지의 거리 (안쪽은 0)', () => {
  equal(distanceToRect(150, 70, BUTTON), 0, '안쪽')
  equal(distanceToRect(100, 70, BUTTON), 0, '왼쪽 가장자리 위')
  equal(distanceToRect(200, 90, BUTTON), 0, '오른쪽 아래 모서리 위')
  equal(distanceToRect(90, 70, BUTTON), 10, '왼쪽으로 10')
  equal(distanceToRect(260, 60, BUTTON), 60, '오른쪽으로 60')
  equal(distanceToRect(150, 20, BUTTON), 30, '위로 30')
  equal(distanceToRect(150, 100, BUTTON), 10, '아래로 10')
  equal(distanceToRect(97, 46, BUTTON), 5, '모서리에서 대각선 (3, 4)')
})

// 끊는 거리는 손으로 조정하는 값이라, 검사는 상수에서 기댓값을 계산한다
check('holdRepeat: 끊는 거리까지는 이어지고 넘으면 끊김', () => {
  const D = HOLD_CANCEL_DISTANCE_PX
  assert(D > 0, '끊는 거리는 양수')
  const midY = (BUTTON.top + BUTTON.bottom) / 2
  assert(!isHoldBroken(150, 70, BUTTON), '버튼 안')
  assert(!isHoldBroken(BUTTON.right + D, midY, BUTTON), '오른쪽으로 딱 D')
  assert(isHoldBroken(BUTTON.right + D + 1, midY, BUTTON), '오른쪽으로 D + 1')
  assert(!isHoldBroken(BUTTON.left - D, midY, BUTTON), '왼쪽으로 딱 D')
  assert(isHoldBroken(BUTTON.left - D - 1, midY, BUTTON), '왼쪽으로 D + 1')
  assert(!isHoldBroken(150, BUTTON.top - D, BUTTON), '위로 딱 D')
  assert(isHoldBroken(150, BUTTON.bottom + D + 1, BUTTON), '아래로 D + 1')
  // 대각선은 모서리에서 직선거리로 잰다: 축마다 D 보다 작아도 직선거리가 D 를 넘으면 끊김
  const axis = D * 0.8
  assert(isHoldBroken(BUTTON.right + axis, BUTTON.bottom + axis, BUTTON), '대각선 0.8D, 0.8D')
})

// ---- 능력치와 한 타의 피해 ----
/** 안 쓴 레벨은 0 으로 채운 Levels */
function lv(partial: Partial<Levels>): Levels {
  return {
    attack: 0,
    amplify: 0,
    critChance: 0,
    critDamage: 0,
    infinite: 0,
    ultimate: 0,
    attackSpeed: 0,
    ...partial,
  }
}

function nearly(actual: Big, expected: number, tolerance: number, label = '') {
  assertNormalized(actual, label)
  const error = Math.abs(toNumber(actual) / expected - 1)
  assert(error <= tolerance, `${label} 기대 ${expected}, 실제 ${toNumber(actual)} (오차 ${error})`)
}

/** 티어를 앞에서부터 count 개 모두 올린 저장 레벨 */
function tierEnd(stat: StatSpec, count: number): number {
  return (stat.tiers ?? []).slice(0, count).reduce((sum, tier) => sum + tier.maxLevel, 0)
}

/**
 * 비교 기준: 공격력의 상용로그.
 * log10((10 + 강화) × (1 + 증폭 ÷ 100)) × (1 + 관통 지수) + 무한 레벨 × log10(레벨당 배율)
 */
function plainAttackLog(l: Levels): number {
  const [attack, amplify, , , pierce] = STATS
  const base =
    Math.log10(10 + plainBonus(attack, l.attack)) +
    Math.log10(1 + plainBonus(amplify, l.amplify) / 100)
  const exponent = 1 + plainBonus(pierce, l.ultimate)
  return base * exponent + l.infinite * infiniteStepLog()
}

/** 무한 공격력 한 레벨이 곱하는 배율의 상용로그 */
function infiniteStepLog(): number {
  return log10Big(plain(STATS[6]).perLevel ?? ONE)
}

/** 큰 수의 상용로그가 기댓값과 같은지 본다 (일반 수에 담기지 않는 값도 비교할 수 있다) */
function nearlyLog(actual: Big, expected: number, label = '') {
  assertNormalized(actual, label)
  assert(!isLimit(actual), `${label} 이 한계값`)
  const error = Math.abs(log10Big(actual) - expected)
  assert(
    error <= 1e-12 * Math.max(1, Math.abs(expected)),
    `${label} 상용로그 기대 ${expected}, 실제 ${log10Big(actual)}`,
  )
}

check('combat: 레벨 0 의 능력치', () => {
  const zero = lv({})
  equal(formatBig(attackOf(zero)), '10')
  equal(critChancePermille(zero), 0)
  same(critDamagePercentOf(zero), 150, 0)
  equal(formatBig(expectedDamageOf(zero)), '10')
})

check(
  'combat: 공격력 = ((10 + 강화) × (1 + 증폭 ÷ 100)) ^ (1 + 관통 지수) × 무한 (설정 값을 따름)',
  () => {
    const [attack, amplify, , , pierce] = STATS
    const samples = [
      lv({ attack: 5, amplify: 7, ultimate: 2, infinite: 3 }),
      lv({
        attack: tierEnd(attack, 1) + 5,
        amplify: tierEnd(amplify, 1) + 3,
        ultimate: tierEnd(pierce, 2) + 4,
        infinite: 100,
      }),
      lv({
        attack: levelCap(attack),
        amplify: levelCap(amplify),
        ultimate: levelCap(pierce),
        infinite: 10000,
      }),
    ]
    for (const l of samples) nearlyLog(attackOf(l), plainAttackLog(l), JSON.stringify(l))
  },
)

check('combat: 관통 0 이면 강화 × 증폭 그대로이고, 오차 없는 값이 나옴', () => {
  const l = lv({ attack: 5, amplify: 100 })
  const expected = (10 + plainBonus(STATS[0], 5)) * (1 + plainBonus(STATS[1], 100) / 100)
  nearly(attackOf(l), expected, 1e-14, '지수 1')
  same(attackOf(lv({})), 10, 0, '처음 공격력은 정확히 10')
})

check('combat: 관통은 한 레벨마다 지수를 그 티어의 레벨당 값만큼 올림 (설정 값을 따름)', () => {
  const pierce = STATS[4]
  assert(pierce.tiers !== undefined, '관통은 티어를 씀')
  const base = { attack: 100, amplify: 50 }
  const baseLog = log10Big(attackOf(lv(base)))
  pierce.tiers.forEach((tier, i) => {
    const start = tierEnd(pierce, i)
    const gain =
      log10Big(attackOf(lv({ ...base, ultimate: start + 1 }))) -
      log10Big(attackOf(lv({ ...base, ultimate: start })))
    const expected = toNumber(tier.perLevel) * baseLog
    assert(
      Math.abs(gain / expected - 1) <= 1e-8,
      `${tier.prefix} 관통 한 레벨: 기대 ${expected}, 실제 ${gain}`,
    )
  })
})

check('combat: 관통은 강화와 증폭이 클수록 한 레벨의 배율이 커짐', () => {
  const gain = (attack: number, amplify: number) =>
    log10Big(attackOf(lv({ attack, amplify, ultimate: 1 }))) -
    log10Big(attackOf(lv({ attack, amplify })))
  assert(gain(1000, 0) > gain(0, 0), '강화가 크면 배율이 큼')
  assert(gain(0, 1000) > gain(0, 0), '증폭이 크면 배율이 큼')
})

check('combat: 무한 공격력은 지수 밖에서 레벨마다 곱함', () => {
  for (const level of [1, 2, 10, 100, 1000, 10000]) {
    nearlyLog(attackOf(lv({ infinite: level })), 1 + level * infiniteStepLog(), `무한 ${level}`)
  }
  const both = attackOf(lv({ ultimate: 7, infinite: 11 }))
  const expected = log10Big(attackOf(lv({ ultimate: 7 }))) + 11 * infiniteStepLog()
  nearlyLog(both, expected, '관통 7 × 무한 11')
})

check('combat: 큰 무한·관통 레벨에서도 유한하고 정규화', () => {
  const pierce = STATS[4]
  for (const level of [1e15, Number.MAX_SAFE_INTEGER]) {
    const huge = lv({ infinite: level, ultimate: levelCap(pierce) })
    nearlyLog(attackOf(huge), plainAttackLog(huge), `무한 ${level}`)
    assertNormalized(expectedDamageOf(huge), '기대 피해')
    assert(!isLimit(expectedDamageOf(huge)), '기대 피해가 한계값')
  }
})

/** 1000 분의 1 단위의 정수를 화면 글자로 쓴 기준값 (끝의 0 은 지움) */
function thousandthsText(thousandths: number): string {
  const whole = Math.floor(thousandths / 1000)
  const fraction = String(thousandths % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '')
  return fraction === '' ? String(whole) : `${whole}.${fraction}`
}

check(
  'combat: 공격속도(초당 공격 횟수) — 처음 1, 공격속도 강화 레벨마다 레벨당 증가량을 더함',
  () => {
    const stat = plain(STATS[5])
    equal(ATTACK_SPEED_BASE, 1)
    equal(attackSpeedOf(lv({})), 1, '처음')
    assert(stat.perLevel !== undefined, '레벨당 증가량이 있음')
    // 증가량을 백만 분의 1 단위의 정수로 바꿔 정수로 계산한 값과 비교한다
    const millionths = Math.round(toNumber(stat.perLevel) * 1e6)
    const top = levelCap(stat)
    for (let level = 0; level <= top; level++) {
      const expected = 1_000_000 + level * millionths
      const speed = attackSpeedOf(lv({ attackSpeed: level }))
      assert(Math.abs(speed - expected / 1e6) <= 1e-9, `레벨 ${level}: ${speed}`)
      equal(formatSpeed(speed), thousandthsText(Math.floor(expected / 1000)), `레벨 ${level} 글자`)
    }
  },
)

check('combat: 공격 간격(초) = 1 ÷ 공격속도', () => {
  equal(attackIntervalSeconds(1), 1)
  equal(attackIntervalSeconds(2), 0.5)
  equal(attackIntervalSeconds(4), 0.25)
  equal(attackIntervalSeconds(30), 1 / 30)
  let previous = Infinity
  for (const speed of [1, 1.029, 2, 15.5, 30, 60, 1000]) {
    const seconds = attackIntervalSeconds(speed)
    assert(seconds > 0 && seconds < previous, `공격속도 ${speed} 의 간격 ${seconds}`)
    previous = seconds
  }
})

check('format: formatSpeed — 소수점 3자리까지 버림, 끝의 0 은 지우고 단위는 안 붙임', () => {
  const table: [number, string][] = [
    [1, '1'],
    [1.029, '1.029'], // 1.029 × 1000 = 1028.9999999999998 (보정이 없으면 1.028)
    [3.9, '3.9'],
    [15.5, '15.5'],
    [29.999999999999996, '30'],
    [30.000000000000004, '30'],
    [1.005, '1.005'], // 1.005 × 1000 = 1004.9999999999999
    [4.35, '4.35'],
    [1.9999, '1.999'],
    [0.029, '0.029'],
    [0.0005, '0'],
    [0, '0'],
  ]
  for (const [speed, text] of table) equal(formatSpeed(speed), text, `${speed}`)
})

check('format: formatSpeed 는 정수 계산으로 버림한 값과 같음 (0~200 임의 2000개)', () => {
  const rng = mulberry32(2625)
  for (let i = 0; i < 2000; i++) {
    const millionths = Math.floor(rng() * 200_000_000)
    equal(
      formatSpeed(millionths / 1e6),
      thousandthsText(Math.floor(millionths / 1000)),
      `${millionths} / 1e6`,
    )
  }
})

// ---- 자동 공격 게이지 ----
check('gauge: 올려 둔 동안 시간 ÷ 간격 만큼 차고, 1 이 되기 전에는 치지 않음', () => {
  const step = stepGauge(0, 0.25, true, 1)
  equal(step.hit, false)
  assert(Math.abs(step.gauge - 0.25) < 1e-12, `게이지 ${step.gauge}`)
  const half = stepGauge(0.25, 0.1, true, 0.4) // 0.25 + 0.25
  equal(half.hit, false)
  assert(Math.abs(half.gauge - 0.5) < 1e-12, `게이지 ${half.gauge}`)
})

check('gauge: 가득 차면 한 타를 치고 1 을 빼며, 넘친 만큼은 다음으로 넘김', () => {
  const exact = stepGauge(0.5, 0.5, true, 1)
  equal(exact.hit, true)
  assert(Math.abs(exact.gauge) < 1e-12, `딱 1 이면 0: ${exact.gauge}`)
  const over = stepGauge(0.9, 0.3, true, 1) // 1.2
  equal(over.hit, true)
  assert(Math.abs(over.gauge - 0.2) < 1e-12, `넘친 0.2: ${over.gauge}`)
})

check('gauge: 한 프레임에는 아무리 오래 걸려도 한 타까지만, 밀린 타는 쌓이지 않음', () => {
  const long = stepGauge(0, 10, true, 1) // 간격의 10배가 지나도
  equal(long.hit, true)
  assert(Math.abs(long.gauge) < 1e-12, `한 간격만 차서 한 타: ${long.gauge}`)
  const carry = stepGauge(0.5, 10, true, 1) // 0.5 + 1 = 1.5
  equal(carry.hit, true)
  assert(Math.abs(carry.gauge - 0.5) < 1e-12, `남는 값 ${carry.gauge}`)
  assert(carry.gauge < 1, '남는 값은 늘 1 미만')
})

check('gauge: 포인터가 나가면 초당 1.0 씩(1초에 100%) 줄고 0 아래로 안 내려가며 치지 않음', () => {
  equal(GAUGE_DRAIN_PER_SECOND, 1)
  const quarter = stepGauge(0.7, 0.25, false, 0.5)
  equal(quarter.hit, false)
  assert(Math.abs(quarter.gauge - 0.45) < 1e-12, `0.25초 뒤 ${quarter.gauge}`)
  equal(stepGauge(0.7, 1, false, 0.5).gauge, 0, '1초면 가득 찬 것도 다 빠짐')
  equal(stepGauge(0.2, 5, false, 0.5).gauge, 0, '0 아래로는 안 내려감')
  equal(stepGauge(0, 1, false, 0.5).gauge, 0)
  // 간격이 아무리 짧아도 빠지는 속도는 같다
  assert(Math.abs(stepGauge(0.9, 0.5, false, 0.01).gauge - 0.4) < 1e-12, '간격과 무관')
})

check('gauge: 시간이 0 이하이거나 숫자가 아니면 그대로', () => {
  for (const dt of [0, -1, Number.NaN]) {
    for (const hovering of [true, false]) {
      const result = stepGauge(0.4, dt, hovering, 1)
      equal(result.gauge, 0.4, `dt ${dt} hovering ${hovering}`)
      equal(result.hit, false)
    }
  }
})

check(
  'gauge: 60프레임 시뮬레이션 — 한 프레임 최대 한 타이고, 올려 둔 시간 ÷ 간격 만큼 쳐짐',
  () => {
    const frame = 1 / 60
    for (const interval of [0.999, 0.5, 0.057, 0.02]) {
      let gauge = 0
      let hits = 0
      for (let i = 0; i < 600; i++) {
        // 10초
        const step = stepGauge(gauge, frame, true, interval)
        assert(step.gauge >= 0 && step.gauge < 1, `게이지 범위 ${step.gauge}`)
        if (step.hit) hits += 1
        gauge = step.gauge
      }
      // 프레임보다 간격이 짧으면 한 프레임에 한 타라서 프레임 수가 상한이다
      const expected = Math.min(600, Math.floor(10 / interval))
      assert(Math.abs(hits - expected) <= 1, `간격 ${interval}: 기대 ${expected}, 실제 ${hits}`)
    }
  },
)

check('gauge: 올렸다 빼기를 반복해도 공짜 타가 나오지 않음 (게이지는 서서히 빠짐)', () => {
  const frame = 1 / 60
  let gauge = 0
  let hits = 0
  // 0.5초 올리고 0.5초 빼기를 20번: 올릴 때 차는 양 0.5 ÷ 간격(1) = 0.5, 뺄 때 0.5 → 계속 0 근처
  for (let round = 0; round < 20; round++) {
    for (let i = 0; i < 30; i++) {
      const step = stepGauge(gauge, frame, true, 1)
      gauge = step.gauge
      if (step.hit) hits += 1
    }
    for (let i = 0; i < 30; i++) gauge = stepGauge(gauge, frame, false, 1).gauge
  }
  equal(hits, 0, '한 번도 가득 차지 못함')
})

// ---- 체력 줄어드는 흰 막대 ----
check(
  'trail: 체력이 줄면 흰 막대는 초당 1.0(1초에 100%)씩 따라 내려오고 체력 아래로는 안 내려감',
  () => {
    equal(TRAIL_DRAIN_PER_SECOND, 1)
    assert(Math.abs(stepTrail(1, 0, 0.25) - 0.75) < 1e-12, '0.25초에 25%')
    assert(Math.abs(stepTrail(1, 0, 0.5) - 0.5) < 1e-12, '0.5초에 50%')
    equal(stepTrail(1, 0, 1), 0, '1초에 모두')
    equal(stepTrail(1, 0, 3), 0, '0 아래로는 안 내려감')
    equal(stepTrail(0.9, 0.8, 0.5), 0.8, '체력 선에서 멈춤')
    assert(Math.abs(stepTrail(0.9, 0.2, 0.05) - 0.85) < 1e-12, '체력이 한참 아래여도 속도는 같음')
  },
)

check('trail: stepTrail 은 체력이 같거나 더 높으면 체력 선에 맞추고 그 아래로는 안 내려감', () => {
  equal(stepTrail(0.5, 0.5, 0.1), 0.5, '같음')
  equal(stepTrail(0.3, 1, 0.016), 1, '체력이 더 높으면 체력 선으로')
  equal(stepTrail(0, 0.7, 0), 0.7, '시간이 0 이어도')
})

check('trail: 레벨이 바뀌면(체력 비율이 올라가든 내려가든) 흰 막대는 100% 에서 다시 시작', () => {
  // 이월된 피해로 새 레벨의 체력이 이전보다 더 낮은 비율에서 시작해도 100% 에서 시작해야 한다
  equal(trailAfterChange(0.9, 0.9, 0.5, true), 1, '레벨을 깼는데 체력 비율은 90% → 50%')
  equal(trailAfterChange(0.05, 0.05, 0.8, true), 1, '5% → 80%')
  equal(trailAfterChange(0.3, 0.3, 1, true), 1, '가득 참')
  equal(trailAfterChange(0.4, 0.4, 0.4, true), 1, '비율이 같아도 레벨이 바뀌면')
})

check(
  'trail: 레벨은 그대로인데 체력 비율이 올라가면(더미 초기화) 100%, 줄거나 같으면 그대로',
  () => {
    equal(trailAfterChange(0.9, 0.2, 0.25, false), 1, '올라감')
    equal(
      trailAfterChange(0.7, 0.9, 0.6, false),
      0.7,
      '체력이 줄면 흰 막대는 그대로(내려오는 건 stepTrail)',
    )
    equal(trailAfterChange(0.4, 0.4, 0.4, false), 0.4, '같으면 그대로')
  },
)

check('trail: 시간이 0 이하이거나 숫자가 아니면 내려오지 않음', () => {
  for (const dt of [0, -1, Number.NaN]) equal(stepTrail(0.9, 0.2, dt), 0.9, `dt ${dt}`)
})

check(
  'trail: 60프레임으로 1초 동안 내려오면 100%에서 0 까지, 중간에 체력이 더 줄어도 이어서 내려옴',
  () => {
    let trail = 1
    for (let i = 0; i < 60; i++) trail = stepTrail(trail, 0, 1 / 60)
    assert(trail < 1e-9, `1초 뒤 ${trail}`)
    // 흰 막대 0.8 → 체력이 0.6 으로 줄었다가 0.3 으로 더 줄면 현재 위치에서 계속 내려옴
    let t = 0.8
    for (let i = 0; i < 6; i++) t = stepTrail(t, 0.6, 1 / 60) // 0.1초: 0.7
    assert(Math.abs(t - 0.7) < 1e-9, `0.1초 뒤 ${t}`)
    for (let i = 0; i < 6; i++) t = stepTrail(t, 0.3, 1 / 60) // 0.1초 더: 0.6
    assert(Math.abs(t - 0.6) < 1e-9, `0.2초 뒤 ${t}`)
  },
)

check('combat: 능력치는 레벨이 오를수록 줄지 않음', () => {
  const keys = ['attack', 'amplify', 'critChance', 'critDamage', 'infinite', 'ultimate'] as const
  const base = attackOf(lv({}))
  for (const key of keys) {
    const next = attackOf(lv({ [key]: 1 }))
    assert(compare(next, base) >= 0, `${key} 1 레벨에서 줄어듦`)
    const raises = key !== 'critChance' && key !== 'critDamage'
    assert(raises ? compare(next, base) > 0 : compare(next, base) === 0, `${key} 의 공격력 영향`)
  }
})

const MAX_ROLL = 0.9999999999999999

/** 치명타 계산 검사용 능력치: 확률(1000분율), 배율, 공격력 */
function crit(chancePermille: number, multiplier = 1.5, attack = 10): CritStats {
  return { attack: fromNumber(attack), chancePermille, multiplier: fromNumber(multiplier) }
}

check('combat: 치명타 횟수 경계 (100% 이하는 0번 또는 1번)', () => {
  const crits = (permille: number, roll: number) => rollDamage(crit(permille), () => roll).crits
  equal(crits(0, 0), 0, '0%, 난수 0')
  equal(crits(1, 0), 1, '0.1%, 난수 0')
  equal(crits(1, 0.0009999), 1, '0.1%, 1/1000 바로 아래')
  equal(crits(1, 0.001), 0, '0.1%, 난수 1/1000')
  equal(crits(1000, MAX_ROLL), 1, '100%, 가장 큰 난수')
  equal(crits(500, 0.4999), 1, '50%, 0.4999')
  equal(crits(500, 0.5), 0, '50%, 0.5')
})

check('combat: 확률이 100% 를 넘으면 확정 횟수 + 초과분 확률로 한 번 더', () => {
  const crits = (permille: number, roll: number) => rollDamage(crit(permille), () => roll).crits
  equal(crits(1500, 0.4999), 2, '150%, 0.4999 → 확정 1 + 한 번 더')
  equal(crits(1500, 0.5), 1, '150%, 0.5 → 확정만')
  equal(crits(1500, 0), 2, '150%, 난수 0')
  equal(crits(2000, 0), 2, '200%, 난수 0')
  equal(crits(2000, MAX_ROLL), 2, '200%, 가장 큰 난수: 확정 2번')
  equal(crits(2500, 0.4999), 3, '250%, 0.4999')
  equal(crits(2500, 0.5), 2, '250%, 0.5')
  equal(crits(1001, 0), 2, '100.1%, 난수 0')
  equal(crits(1001, 0.001), 1, '100.1%, 난수 1/1000')
  equal(crits(10000, MAX_ROLL), 10, '1000%, 가장 큰 난수: 확정 10번')
  equal(crits(10000, 0), 10, '1000%, 난수 0')
})

check('combat: 치명타 피해는 최종 공격력에 배율을 곱함', () => {
  const hit = rollDamage(crit(1000, 2, 15), () => 0)
  equal(hit.crits, 1, '치명타 1번이어야 함')
  nearly(hit.damage, 15 * 2, 1e-14, '공격력 15 × 2.0')
  const never = rollDamage(crit(0, 2, 15), () => 0)
  equal(never.crits, 0, '확률 0')
  nearly(never.damage, 15, 1e-14, '일반 피해')
})

check('combat: 치명타가 여러 번이면 배율이 곱해짐', () => {
  nearly(rollDamage(crit(2000), () => 0).damage, 10 * 1.5 ** 2, 1e-14, '200%: 1.5²')
  nearly(rollDamage(crit(2500), () => 0).damage, 10 * 1.5 ** 3, 1e-14, '250%, 난수 0: 1.5³')
  nearly(rollDamage(crit(2500), () => MAX_ROLL).damage, 10 * 1.5 ** 2, 1e-14, '250%, 큰 난수: 1.5²')
  const top = rollDamage(crit(10000, 11.5), () => MAX_ROLL)
  equal(top.crits, 10)
  nearly(top.damage, 10 * 11.5 ** 10, 1e-12, '1000%, 배율 11.5: 11.5¹⁰')
  // 배율이 일반 수에 담기지 않을 만큼 커도 계산한다
  const huge = rollDamage({ ...crit(2000), multiplier: fromParts(1, 100) }, () => MAX_ROLL)
  same(huge.damage, 10, 200, '10 × (10^300)²')
})

check('combat: 기대 피해', () => {
  nearly(expectedDamage(crit(500)), 12.5, 1e-14, '확률 50%')
  nearly(expectedDamage(crit(1000, 2.5)), 25, 1e-14, '확률 100%')
})

check('combat: 기대 피해는 난수 두 끝의 결과를 확률로 섞은 값 (100% 초과 포함)', () => {
  for (const multiplier of [1.5, 2, 11.5]) {
    for (const permille of [0, 1, 500, 999, 1000, 1001, 1500, 2500, 5555, 9999, 10000]) {
      const stats = crit(permille, multiplier, 23)
      const p = (permille % 1000) / 1000
      const without = toNumber(rollDamage(stats, () => MAX_ROLL).damage)
      const withExtra = toNumber(rollDamage(stats, () => 0).damage)
      const expected = (1 - p) * without + p * withExtra
      nearly(expectedDamage(stats), expected, 1e-12, `확률 ${permille}, 배율 ${multiplier}`)
    }
  }
})

check(
  'combat: 치명타 확률과 피해는 티어마다 올린 레벨 × 레벨당 퍼센트를 더함 (설정 값을 따름)',
  () => {
    const chance = STATS[2]
    const damage = STATS[3]
    assert(chance.tiers !== undefined, '치명타 확률은 티어를 씀')
    // 확률은 모든 레벨에서 1000분율 정수가 정확해야 한다
    const cap = levelCap(chance)
    let expected = 0
    let level = 0
    for (const tier of chance.tiers) {
      const step = Math.round(toNumber(tier.perLevel) * 10)
      for (let i = 0; i < tier.maxLevel; i++) {
        equal(critChancePermille(lv({ critChance: level })), expected, `치명타 확률 ${level}`)
        expected += step
        level += 1
      }
    }
    equal(critChancePermille(lv({ critChance: cap })), expected, '최대')
    for (const at of [0, 1, tierEnd(damage, 1) + 3, tierEnd(damage, 5), levelCap(damage)]) {
      nearly(
        critDamagePercentOf(lv({ critDamage: at })),
        150 + plainBonus(damage, at),
        1e-12,
        `치명타 피해 ${at}`,
      )
    }
  },
)

check('combat: 치명타 배율은 증폭 다음, 관통 지수 안에서 곱해짐 (설정 값을 따름)', () => {
  // 한 타 = ((10 + 강화) × (1 + 증폭 ÷ 100) × 치명타 배율^횟수) ^ (1 + 관통 지수) × 무한
  const [attack, amplify, chance, damage, pierce] = STATS
  const samples = [
    lv({ attack: 100, amplify: 50, critChance: 1000, critDamage: 500 }),
    lv({ attack: 100, amplify: 50, critChance: 1000, critDamage: 500, ultimate: 1000 }),
    lv({ attack: 5, critChance: levelCap(chance), ultimate: tierEnd(pierce, 3), infinite: 20 }),
    lv({
      attack: levelCap(attack),
      amplify: levelCap(amplify),
      critChance: levelCap(chance),
      critDamage: levelCap(damage),
      ultimate: levelCap(pierce),
      infinite: 100,
    }),
  ]
  for (const l of samples) {
    const multiplierLog = Math.log10((150 + plainBonus(damage, l.critDamage)) / 100)
    const exponent = 1 + plainBonus(pierce, l.ultimate)
    for (const roll of [0, MAX_ROLL]) {
      const hit = rollHit(l, () => roll)
      const expected = plainAttackLog(l) + hit.crits * multiplierLog * exponent
      nearlyLog(hit.damage, expected, `치명타 ${hit.crits}회 ${JSON.stringify(l)}`)
    }
    assert(rollHit(l, () => 0).crits >= 1, '표본은 치명타가 들어가야 함')
  }
})

check('combat: 관통이 있어도 기대 피해는 난수 두 끝의 결과를 확률로 섞은 값', () => {
  const l = lv({ attack: 7, amplify: 30, critChance: 1500, critDamage: 500, ultimate: 1000 })
  const q = (critChancePermille(l) % 1000) / 1000
  const without = toNumber(rollHit(l, () => MAX_ROLL).damage)
  const withExtra = toNumber(rollHit(l, () => 0).damage)
  nearly(expectedDamageOf(l), (1 - q) * without + q * withExtra, 1e-11, '섞은 값')
})

check('combat: 전투력 = 한 타의 기대 피해 × 공격속도', () => {
  same(combatPowerOf(lv({})), 10, 0, '처음: 10 × 1')
  // 공격속도만 올리면 전투력이 공격속도만큼 곱해진다
  for (const level of [1, 2, 500, levelCap(STATS[5])]) {
    const l = lv({ attackSpeed: level })
    nearly(combatPowerOf(l), 10 * attackSpeedOf(l), 1e-14, `공격속도 강화 ${level}`)
  }
  // 치명타와 관통이 있어도 기대 피해에 공격속도를 곱한다
  const l = lv({
    attack: 100,
    amplify: 50,
    critChance: 1500,
    critDamage: 500,
    ultimate: 1000,
    infinite: 20,
    attackSpeed: 300,
  })
  nearlyLog(
    combatPowerOf(l),
    log10Big(expectedDamageOf(l)) + Math.log10(attackSpeedOf(l)),
    '모두 올린 상태',
  )
})

check('combat: rollHit 과 expectedDamageOf 는 레벨에서 구한 능력치(critStatsOf)를 씀', () => {
  const l = lv({ attack: 7, amplify: 30, critChance: 1500, critDamage: 500, ultimate: 1000 })
  const stats = critStatsOf(l)
  equal(formatBig(stats.attack), formatBig(attackOf(l)), '공격력')
  equal(stats.chancePermille, critChancePermille(l), '확률')
  // 치명타 한 번이 최종 피해에 곱하는 배율: 치명타 피해 배율 ^ (1 + 관통 지수)
  const exponent = 1 + plainBonus(STATS[4], l.ultimate)
  const multiplierLog = Math.log10(toNumber(critDamagePercentOf(l)) / 100)
  nearlyLog(stats.multiplier, multiplierLog * exponent, '배율')
  for (const roll of [0, MAX_ROLL]) {
    const hit = rollHit(l, () => roll)
    const direct = rollDamage(stats, () => roll)
    equal(hit.crits, direct.crits)
    same(hit.damage, direct.damage.mantissa, direct.damage.exponent)
  }
  const mixed = expectedDamage(stats)
  same(expectedDamageOf(l), mixed.mantissa, mixed.exponent)
})

check('combat: levelsOf 는 STATS 순서의 배열을 id 로 묶음', () => {
  equal(
    JSON.stringify(levelsOf([1, 2, 3, 4, 5, 6, 7])), // STATS 순서: ... 관통 5, 공격속도 6, 무한 7
    JSON.stringify({
      attack: 1,
      amplify: 2,
      critChance: 3,
      critDamage: 4,
      infinite: 7,
      ultimate: 5,
      attackSpeed: 6,
    }),
  )
})

check('format: 퍼센트 표기', () => {
  const table: [number, string][] = [
    [0, '0.0%'],
    [1, '0.1%'],
    [123, '12.3%'],
    [1000, '100.0%'],
    [1500, '150.0%'],
    [2500, '250.0%'],
  ]
  for (const [permille, text] of table) equal(formatPermille(permille), text, `${permille}`)
})

check('format: formatPercent — 1000 미만은 소수 한 자리, 그 위는 큰 수 표기', () => {
  const table: [Big, string][] = [
    [fromNumber(0), '0.0%'],
    [fromNumber(150), '150.0%'],
    [fromNumber(150 + 3 * 0.1), '150.3%'],
    [fromNumber(999.9), '999.9%'],
    [fromParts(1.5, 1), '1.50A%'],
    [fromParts(2, 7), '2.00G%'],
  ]
  for (const [value, text] of table) equal(formatPercent(value), text, text)
})

check(
  'format: formatPercentParts — 숫자와 단위를 나눠 줌 (단위만 다른 색으로 쓰기 위함, 글자는 formatPercent 와 같음)',
  () => {
    const parts = (x: Big) => JSON.stringify(formatPercentParts(x))
    equal(parts(fromNumber(150.3)), JSON.stringify({ number: '150.3', unit: '' }))
    equal(parts(fromNumber(0)), JSON.stringify({ number: '0.0', unit: '' }))
    equal(parts(fromParts(1.5, 1)), JSON.stringify({ number: '1.50', unit: 'A' }))
    equal(parts(fromParts(2, 7)), JSON.stringify({ number: '2.00', unit: 'G' }))
    for (const value of [fromNumber(999.9), fromParts(1.5, 1), fromParts(7.77, 40), LIMIT]) {
      const { number, unit } = formatPercentParts(value)
      equal(`${number}${unit}%`, formatPercent(value), '이어 붙이면 formatPercent')
    }
  },
)

check('format: effectText — 레벨당 효과의 글자를 값에서 만듦', () => {
  const add = { label: '공격력', kind: 'add' } as const
  equal(effectText(add, fromParts(1)), '공격력 +1')
  equal(effectText(add, fromParts(400)), '공격력 +400')
  equal(effectText(add, fromParts(8, 1)), '공격력 +8.00A')
  equal(effectText(add, fromParts(104.8576, 5)), '공격력 +104.85E')
  equal(effectText({ label: '공격속도', kind: 'add' }, fromParts(0.029)), '공격속도 +0.029')
  const percent = { label: '치명타 확률', kind: 'percent' } as const
  equal(effectText(percent, fromParts(0.1)), '치명타 확률 +0.1%')
  equal(effectText(percent, fromParts(25)), '치명타 확률 +25%')
  equal(effectText(percent, fromParts(5, 1)), '치명타 확률 +5.00A%')
  const exponent = { label: '공격력 지수', kind: 'exponent' } as const
  equal(effectText(exponent, fromParts(0.001)), '공격력 지수 +0.001')
  equal(effectText(exponent, fromParts(0.0018)), '공격력 지수 +0.0018')
  equal(effectText(exponent, fromParts(0.000015)), '공격력 지수 +0.000015')
  equal(effectText(exponent, fromParts(2, 1)), '공격력 지수 +2.00A')
  const times = { label: '공격력', kind: 'multiply' } as const
  equal(effectText(times, fromParts(1.1)), '공격력 ×1.1')
  equal(effectText(times, fromParts(1.007)), '공격력 ×1.007')
  equal(effectText(times, fromParts(1.000015)), '공격력 ×1.000015')
  equal(effectText(times, fromParts(3)), '공격력 ×3')
  equal(effectText(times, fromParts(2, 1)), '공격력 ×2.00A')
})

// ---- 더미 ----
/** 기준 구현(검증 안에서만 씀): 레벨을 하나씩 클리어하며 반복한다. 일반 숫자라 피해가 아주 크면 쓸 수 없다 */
// 성장 비율은 손으로 조정하는 값이라, 검사는 상수에서 기댓값을 계산한다
const G = DUMMY_GROWTH
const healthAt = (level: number) => DUMMY_BASE_HEALTH * G ** (level - 1)

function referenceApply(level: number, taken: number, damage: number) {
  let health = healthAt(level)
  let total = taken + damage
  while (total >= health) {
    total -= health
    health *= G
    level += 1
  }
  return { level, taken: total, health }
}

function hitOf(damage: number, crits = 0): Hit {
  return { damage: fromNumber(damage), crits }
}

check('dummy: 성장 비율 상수 두 개가 서로 맞음', () => {
  assert(DUMMY_GROWTH > 1, '성장 비율은 1 보다 큼')
  assert(
    Math.abs(DUMMY_GROWTH - 1 - DUMMY_GROWTH_RATE) < 1e-12,
    '비율 − 1 이 따로 적힌 값과 같아야 함',
  )
})

check('dummy: 체력 = 기본 체력 × 성장^(레벨−1)', () => {
  equal(formatBig(dummyHealth(1)), formatBig(fromNumber(DUMMY_BASE_HEALTH)))
  for (const level of [2, 3, 10, 100]) {
    nearly(dummyHealth(level), healthAt(level), 1e-12, `레벨 ${level}`)
  }
})

check('dummy: 클리어 못 하면 쌓이기만 함', () => {
  const first = applyDamage(1, ZERO, fromNumber(DUMMY_BASE_HEALTH - 0.01))
  equal(first.level, 1)
  nearly(first.taken, DUMMY_BASE_HEALTH - 0.01, 1e-15, '체력보다 0.01 모자란 피해')
  const again = applyDamage(first.level, first.taken, ZERO)
  equal(again.level, 1)
  nearly(again.taken, DUMMY_BASE_HEALTH - 0.01, 1e-15, '피해 0')
})

check('dummy: 체력만큼이면 클리어(남는 피해 0)', () => {
  const exact = applyDamage(1, ZERO, fromNumber(DUMMY_BASE_HEALTH))
  equal(exact.level, 2)
  same(exact.taken, 0, 0)
  const rest = applyDamage(1, fromNumber(DUMMY_BASE_HEALTH - 0.5), fromNumber(0.5))
  equal(rest.level, 2)
  same(rest.taken, 0, 0)
})

check('dummy: 이월되어 여러 레벨이 한 번에 오름', () => {
  const h1 = healthAt(1)
  const h2 = healthAt(2)
  const h3 = healthAt(3)
  const two = applyDamage(1, ZERO, fromNumber(h1 + 0.5 * h2))
  equal(two.level, 2)
  nearly(two.taken, 0.5 * h2, 1e-12, '레벨 1 을 넘어 레벨 2 의 절반')
  const three = applyDamage(1, ZERO, fromNumber(h1 + h2 + 0.25 * h3))
  equal(three.level, 3)
  nearly(three.taken, 0.25 * h3, 1e-12, '레벨 1, 2 를 넘어 레벨 3 의 4분의 1')
})

check('dummy: 경계 — 여러 레벨의 합과 정확히 같은 피해는 같은 위치로 읽힘', () => {
  const result = applyDamage(1, ZERO, fromNumber(healthAt(1) + healthAt(2))) // 레벨 1, 2 를 딱 채움
  const taken = toNumber(result.taken)
  // 부동소수 오차로 "레벨 3 의 시작"을 "레벨 2 의 끝"으로 읽을 수 있다
  const asStart = result.level === 3 && Math.abs(taken) <= healthAt(3) * 1e-9
  const asEnd = result.level === 2 && Math.abs(taken - healthAt(2)) <= healthAt(2) * 1e-9
  assert(asStart || asEnd, `레벨 ${result.level}, taken ${taken}`)
})

check('dummy: 임의의 피해 400개가 기준 구현과 같음', () => {
  const rng = mulberry32(21)
  let compared = 0
  for (let n = 0; n < 400; n++) {
    const level = 1 + Math.floor(rng() * 50)
    const health = healthAt(level)
    const taken = health * rng() * 0.99
    const damage = 10 ** (rng() * 25)
    const expected = referenceApply(level, taken, damage)
    // 클리어 경계에서 먼 경우만 비교한다(경계에서는 ±1 레벨 어긋남이 같은 위치의 다른 표기)
    if (expected.taken < expected.health * 1e-6 || expected.taken > expected.health * (1 - 1e-6))
      continue
    compared += 1
    const actual = applyDamage(level, fromNumber(taken), fromNumber(damage))
    equal(actual.level, expected.level, `레벨 ${level} taken ${taken} 피해 ${damage}`)
    assertNormalized(actual.taken, '남은 값')
    const error = Math.abs(toNumber(actual.taken) - expected.taken) / expected.health
    assert(error <= 1e-11, `레벨 ${level} 피해 ${damage}: taken 오차 ${error}`)
    assert(compare(actual.taken, dummyHealth(actual.level)) < 0, 'taken 이 체력 이상')
  }
  assert(compared > 300, `비교한 경우가 너무 적음: ${compared}`)
})

check('dummy: 큰 피해도 한 번에 계산', () => {
  const damage = 1e30
  const result = applyDamage(1, ZERO, fromNumber(damage))
  const estimate = Math.floor(Math.log(1 + (damage * (G - 1)) / DUMMY_BASE_HEALTH) / Math.log(G))
  assert(Math.abs(result.level - 1 - estimate) <= 1, `레벨 ${result.level}, 예상 ${estimate + 1}`)
  assertNormalized(result.taken, '남은 값')
  assert(compare(result.taken, ZERO) >= 0, 'taken 이 음수')
  assert(compare(result.taken, dummyHealth(result.level)) < 0, 'taken 이 체력 이상')
})

check('dummy: 상태 갱신', () => {
  const H = DUMMY_BASE_HEALTH
  const fresh = newDummy()
  equal(fresh.level, 1)
  equal(fresh.last, null)
  const first = hitOf(H) // 레벨 1 의 체력만큼
  const once = hitDummy(fresh, first)
  equal(once.level, 2)
  equal(once.last, first, '마지막 타')
  const twice = hitDummy(once, hitOf(50, 1))
  assert(twice.last !== null && twice.last.crits === 1, '마지막이 치명타 1번')
  equal(fresh.level, 1) // 입력은 바뀌지 않음
  equal(fresh.last, null)
  equal(once.last, first)
})

check(
  'dummy: 타수·누적 피해·평균 피해는 따로 기록하지 않는다 (레벨, 입힌 피해, 마지막 타뿐)',
  () => {
    const keys = (o: object) => Object.keys(o).sort().join()
    equal(keys(newDummy()), 'last,level,taken', '더미1')
    equal(keys(hitDummy(newDummy(), hitOf(5))), 'last,level,taken', '더미1 을 친 뒤')
    equal(keys(newDummy2()), 'last,level,taken', '더미2')
    equal(keys(hitDummy2(newDummy2(), hitOf(5))), 'last,level,taken', '더미2 를 친 뒤')
  },
)

// ---- 더미2 (체력이 레벨마다 일정하게 늘고, 레벨이 큰 수) ----
// 체력 증가량은 손으로 조정하는 값이라, 검사는 상수에서 기댓값을 계산한다
const S2 = DUMMY2_STEP
/** 레벨 level(일반 숫자)의 체력 */
const hp2 = (level: number) => DUMMY2_BASE_HEALTH + S2 * (level - 1)
/** 체력이 health 인 레벨부터 k 개 레벨을 클리어하는 데 드는 피해 (일반 숫자) */
const cost2 = (health: number, k: number) => (S2 / 2) * k * k + (health - S2 / 2) * k
/** 기준 구현(검증 안에서만 씀): 레벨을 하나씩 클리어하며 반복한다. 일반 숫자라 피해가 아주 크면 쓸 수 없다 */
function referenceApply2(level: number, taken: number, damage: number) {
  let health = hp2(level)
  let total = taken + damage
  while (total >= health) {
    total -= health
    health += S2
    level += 1
  }
  return { level, taken: total, health }
}

check('dummy2: 체력 = 100 + 증가량 × (레벨−1)', () => {
  same(dummy2Health(ONE), 100, 0)
  nearly(dummy2Health(fromNumber(2)), hp2(2), 1e-15, '레벨 2')
  nearly(dummy2Health(fromNumber(3)), hp2(3), 1e-15, '레벨 3')
  nearly(dummy2Health(fromNumber(1e12)), hp2(1e12), 1e-14, '레벨 1e12')
})

check('dummy2: 클리어 못 하면 쌓이기만 함', () => {
  const first = applyDamage2(ONE, ZERO, fromNumber(99.99))
  same(first.level, 1, 0)
  nearly(first.taken, 99.99, 1e-15, '99.99')
  const again = applyDamage2(first.level, first.taken, ZERO)
  same(again.level, 1, 0)
  nearly(again.taken, 99.99, 1e-15, '피해 0')
})

check('dummy2: 체력만큼이면 클리어(남는 피해 0)', () => {
  const exact = applyDamage2(ONE, ZERO, fromNumber(100))
  same(exact.level, 2, 0)
  same(exact.taken, 0, 0)
  const rest = applyDamage2(ONE, fromNumber(99.5), fromNumber(0.5))
  same(rest.level, 2, 0)
  same(rest.taken, 0, 0)
})

check('dummy2: 이월되어 여러 레벨이 한 번에 오름', () => {
  const three = applyDamage2(ONE, ZERO, fromNumber(hp2(1) + hp2(2) + 60))
  same(three.level, 3, 0)
  nearly(three.taken, 60, 1e-12, '레벨 1, 2 를 넘어 60')
  // 경계: 레벨 1, 2 를 딱 채움 → "레벨 3 의 시작" 이거나 "레벨 2 의 끝"
  const edge = applyDamage2(ONE, ZERO, fromNumber(hp2(1) + hp2(2)))
  const taken = toNumber(edge.taken)
  const asStart = toNumber(edge.level) === 3 && Math.abs(taken) <= hp2(3) * 1e-9
  const asEnd = toNumber(edge.level) === 2 && Math.abs(taken - hp2(2)) <= hp2(2) * 1e-9
  assert(asStart || asEnd, `레벨 ${toNumber(edge.level)}, taken ${taken}`)
})

check('dummy2: 임의의 피해 400개가 기준 구현과 같음', () => {
  const rng = mulberry32(31)
  let compared = 0
  for (let n = 0; n < 400; n++) {
    const level = 1 + Math.floor(rng() * 5000)
    const health = hp2(level)
    const taken = health * rng() * 0.99
    const damage = 10 ** (rng() * 12)
    const expected = referenceApply2(level, taken, damage)
    if (expected.taken < expected.health * 1e-6 || expected.taken > expected.health * (1 - 1e-6))
      continue
    compared += 1
    const actual = applyDamage2(fromNumber(level), fromNumber(taken), fromNumber(damage))
    assertNormalized(actual.level, '레벨')
    assertNormalized(actual.taken, '남은 값')
    // 큰 수는 1000 이상의 정수를 정확히 담지 못한다(4087 = 4.087 × 1000). 반올림한 레벨이 같고 오차가 1e-12 이내면 같은 레벨
    const levelNow = toNumber(actual.level)
    const where = `레벨 ${level} taken ${taken} 피해 ${damage}`
    equal(Math.round(levelNow), expected.level, where)
    assert(Math.abs(levelNow - expected.level) <= expected.level * 1e-12, `${where}: 레벨 오차`)
    const error = Math.abs(toNumber(actual.taken) - expected.taken) / expected.health
    assert(error <= 1e-9, `레벨 ${level} 피해 ${damage}: taken 오차 ${error}`)
    assert(compare(actual.taken, dummy2Health(actual.level)) < 0, 'taken 이 체력 이상')
  }
  assert(compared > 300, `비교한 경우가 너무 적음: ${compared}`)
})

check('dummy2: 큰 수 레벨 (피해 1e40, 1e300)', () => {
  for (const damage of [1e40, 1e300]) {
    const result = applyDamage2(ONE, ZERO, fromNumber(damage))
    assertNormalized(result.level, `피해 ${damage} 레벨`)
    assertNormalized(result.taken, `피해 ${damage} 남은 값`)
    assert(!isLimit(result.level), `피해 ${damage}: 레벨이 한계값`)
    assert(compare(result.taken, ZERO) >= 0, `피해 ${damage}: taken 이 음수`)
    // 남은 값이 정밀도 밖으로 커지면(레벨 1e2000 대) 새 레벨의 체력이 가득 찬 것으로 둔다 — 체력 이상의 남은 값은 없다
    assert(
      compare(result.taken, dummy2Health(result.level)) < 0,
      `피해 ${damage}: taken 이 새 체력 이상`,
    )
    // k 는 대략 √(피해 ÷ (증가량 ÷ 2))
    const expectedLog = (Math.log10(damage) - Math.log10(S2 / 2)) / 2
    const error = Math.abs(log10Big(result.level) / expectedLog - 1)
    assert(error <= 1e-9, `피해 ${damage}: 레벨 상용로그 오차 ${error}`)
  }
  let previous = ONE
  for (const damage of [1e3, 1e6, 1e12, 1e40, 1e300]) {
    const level = applyDamage2(ONE, ZERO, fromNumber(damage)).level
    assert(compare(level, previous) >= 0, `피해 ${damage}: 레벨이 줄어듦`)
    previous = level
  }
})

check('dummy2: 레벨이 10^16 을 넘어 더해도 변하지 않는 구간에서 깨지지 않음', () => {
  const start = fromParts(100, 6) // 1e20
  const result = applyDamage2(start, ZERO, fromNumber(1e22))
  assertNormalized(result.level, '레벨')
  assertNormalized(result.taken, '남은 값')
  assert(compare(result.level, start) >= 0, '레벨이 줄어듦')
  assert(compare(result.taken, ZERO) >= 0, 'taken 이 음수')
})

check('dummy2: 레벨이 아주 커도(1e17) 체력의 5.5 배 피해는 5 레벨 클리어로 계산됨', () => {
  // 레벨 1e17 에서는 b² + 20·피해 의 피해 몫이 가수 밖으로 밀려난다. 안정한 식(2D ÷ (b+√…))만 k 를 제대로 구한다
  const start = fromParts(100, 5) // 1e17
  const health = dummy2Health(start)
  const result = applyDamage2(start, ZERO, multiply(health, fromNumber(5.5)))
  assertNormalized(result.taken, '남은 값')
  const error = Math.abs(toNumber(result.taken) / toNumber(health) - 0.5)
  assert(error <= 1e-9, `남은 값이 체력의 0.5 배여야 함: 오차 ${error}`)
})

check('dummy2: 여러 레벨의 합과 딱 같은 피해 (시작 레벨 × 레벨 수 조합)', () => {
  for (const level of [1, 7, 123, 4086, 99999]) {
    for (const k of [1, 2, 3, 10, 50]) {
      const health = hp2(level)
      const total = cost2(health, k) // 레벨 k 개를 딱 채우는 피해
      const result = applyDamage2(fromNumber(level), ZERO, fromNumber(total))
      const got = Math.round(toNumber(result.level))
      const taken = toNumber(result.taken)
      const nextHealth = hp2(level + k)
      const lastHealth = hp2(level + k - 1)
      // "레벨 level+k 의 시작" 이거나 오차로 "레벨 level+k−1 의 끝"
      const asStart = got === level + k && Math.abs(taken) <= nextHealth * 1e-9
      const asEnd = got === level + k - 1 && Math.abs(taken - lastHealth) <= lastHealth * 1e-9
      assert(asStart || asEnd, `레벨 ${level} + ${k} 레벨: 레벨 ${got}, taken ${taken}`)
      assert(compare(result.taken, ZERO) >= 0, `레벨 ${level} + ${k}: taken 이 음수`)
      // 한 레벨이 정확히 체력만큼이면 남는 피해는 정확히 0
      if (k === 1) same(result.taken, 0, 0, `레벨 ${level} 에서 체력만큼`)
    }
  }
})

check(
  'dummy2: 아주 큰 레벨에서 여러 레벨의 합 근처 피해에도 남은 값이 음수가 되지 않음 (임의 2000개)',
  () => {
    // 레벨이 클수록 합 공식의 오차 때문에 k 레벨을 딱 채우는 피해에서 남은 값이 아주 조금 음수로 나올 수 있다 — 0 으로 막아야 한다
    const rng = mulberry32(41)
    for (let n = 0; n < 2000; n++) {
      const level = fromNumber(10 ** (14 + rng() * 80))
      const health = toNumber(dummy2Health(level))
      const k = 2 + Math.floor(rng() * 200)
      const total = cost2(health, k) * (rng() < 0.5 ? 1 : 1 - rng() * 1e-12)
      const result = applyDamage2(level, ZERO, fromNumber(total))
      assertNormalized(result.level, `레벨 ${n}`)
      assertNormalized(result.taken, `남은 값 ${n}`)
      assert(compare(result.taken, ZERO) >= 0, `레벨 ${n}, k ${k}: 남은 값이 음수`)
      // k 가 1 모자라게 나온 경계에서는 남은 값이 새 레벨의 체력 그대로일 수 있다(다음 타가 처리). 그 이상은 없다
      assert(
        toNumber(result.taken) <= toNumber(dummy2Health(result.level)) * (1 + 1e-9),
        `레벨 ${n}, k ${k}: 남은 값이 새 체력을 넘음`,
      )
    }
  },
)

check('dummy2: 상태 갱신', () => {
  const fresh = newDummy2()
  same(fresh.level, 1, 0)
  equal(fresh.last, null)
  const first = hitOf(100)
  const once = hitDummy2(fresh, first)
  same(once.level, 2, 0)
  equal(once.last, first, '마지막 타')
  const twice = hitDummy2(once, hitOf(50, 1))
  assert(twice.last !== null && twice.last.crits === 1, '마지막이 치명타 1번')
  same(fresh.level, 1, 0) // 입력은 바뀌지 않음
  equal(fresh.last, null)
  equal(once.last, first)
})

// ---- 강화 연출 ----
const FX0: Fx = { flash: 0, full: false }

check('upgradeFx: 레벨이 오르면 깜빡임이 한 번 더 일어나고, 최대가 아니면 하얗지 않음', () => {
  const up = fxAfter(FX0, 3, 4, 100)
  equal(up.flash, 1, '한 단계')
  equal(up.full, false, '최대가 아니면 일반 깜빡임')
  equal(fxAfter(up, 4, 54, 100).flash, 2, '여러 단계를 한 번에 올려도 한 번')
  equal(fxAfter(FX0, 0, 1, 100).flash, 1, '처음 강화')
})

check('upgradeFx: 레벨이 그대로거나 내려가면(초기화) 아무 연출도 없음', () => {
  const before: Fx = { flash: 5, full: true }
  equal(JSON.stringify(fxAfter(before, 7, 7, 100)), JSON.stringify(before), '그대로')
  equal(JSON.stringify(fxAfter(before, 100, 0, 100)), JSON.stringify(before), '최대에서 초기화')
  equal(JSON.stringify(fxAfter(before, 9, 8, 100)), JSON.stringify(before), '내려감')
})

check('upgradeFx: 최대 레벨에 닿는 순간의 깜빡임만 하얗게', () => {
  const reach = fxAfter(FX0, 99, 100, 100)
  equal(reach.flash, 1, '깜빡임')
  equal(reach.full, true, '99 → 100(최대)')
  equal(fxAfter(FX0, 0, 100, 100).full, true, '한 번에 최대까지')
  equal(fxAfter(reach, 100, 100, 100).flash, 1, '이미 최대면 또 하지 않음')
  equal(fxAfter(FX0, 98, 99, 100).full, false, '최대 직전')
  equal(fxAfter(FX0, 100, 101, 100).full, false, '최대를 이미 넘은 뒤에는 닿는 게 아님')
  const again = fxAfter(fxAfter(reach, 100, 0, 100), 0, 100, 100)
  equal(again.flash, 2, '초기화한 뒤 다시 최대에 닿으면 또 한 번')
  equal(again.full, true, '또 하얗게')
  equal(fxAfter(reach, 0, 5, 100).full, false, '하얗던 뒤의 일반 강화는 다시 일반 깜빡임')
})

check(
  'upgradeFx: startFx — 게임 중에 나타난 대체 칸만 나타나면서 하얗게 한 번, 나머지는 연출 없이 시작',
  () => {
    equal(JSON.stringify(startFx(true, true)), JSON.stringify({ flash: 1, full: true }), '나타남')
    // 저장된 게임을 열 때부터 있던 대체 칸은 열 때마다 번쩍이면 안 된다
    equal(JSON.stringify(startFx(true, false)), JSON.stringify(FX0), '열 때부터 있던 칸')
    equal(JSON.stringify(startFx(false, true)), JSON.stringify(FX0), '대체 칸이 아닌 칸')
    equal(JSON.stringify(startFx(false, false)), JSON.stringify(FX0), '대체 칸이 아니고 열 때부터')
  },
)

check('upgradeFx: 입력을 바꾸지 않음', () => {
  const input: Fx = { flash: 1, full: false }
  fxAfter(input, 1, 2, 2)
  equal(JSON.stringify(input), JSON.stringify({ flash: 1, full: false }))
})

// ---- 더미 보상 ----
// 보상 배율은 직접 바꿔 가며 실험하는 값이라, 아래 검사는 기본값을 고정하지 않고 인수로 값을 직접 넣어 확인한다.
check('reward: 더미1 보상 — 한 레벨은 기본 × 성장^(레벨 − 1), 여러 레벨은 합', () => {
  same(dummyReward(1, 1, 100, 1.5), 100, 0, '레벨 1')
  same(dummyReward(2, 1, 100, 1.5), 150, 0, '레벨 2')
  same(dummyReward(3, 1, 100, 1.5), 225, 0, '레벨 3')
  nearly(dummyReward(1, 3, 100, 1.5), 475, 1e-14, '레벨 1~3 합')
  same(dummyReward(5, 0, 100, 1.5), 0, 0, '넘은 레벨이 없으면 0')
  // 다른 값: 기본 7, 성장 2
  nearly(dummyReward(4, 3, 7, 2), 7 * (8 + 16 + 32), 1e-14, '기본 7 성장 2 레벨 4~6')
})

check(
  'reward: 더미1 보상 합 공식은 한 레벨씩 더한 합과 같음 (기본·성장·레벨·개수 임의 300개)',
  () => {
    const rng = mulberry32(2626)
    for (let i = 0; i < 300; i++) {
      const base = 1 + Math.floor(rng() * 1000)
      const growth = [1.01, 1.05, 1.5, 2, 3][Math.floor(rng() * 5)]
      const level = 1 + Math.floor(rng() * 200)
      const count = 1 + Math.floor(rng() * 40)
      let sum = 0
      for (let k = 0; k < count; k++) sum += base * growth ** (level + k - 1)
      nearly(
        dummyReward(level, count, base, growth),
        sum,
        1e-11,
        `기본 ${base} 성장 ${growth} 레벨 ${level} +${count}`,
      )
    }
  },
)

check('reward: 더미1 보상 — 성장이 1 이면 레벨마다 같아서 기본 × 개수', () => {
  same(dummyReward(50, 4, 25, 1), 100, 0)
  same(dummyReward(1, 1, 25, 1), 25, 0)
})

check('reward: 더미2 보상 — 레벨 체력 × 비율, 여러 레벨은 체력의 합 × 비율', () => {
  const hp = (level: number) => DUMMY2_BASE_HEALTH + DUMMY2_STEP * (level - 1)
  nearly(dummy2Reward(ONE, ONE, 0.4), 0.4 * hp(1), 1e-14, '레벨 1')
  nearly(dummy2Reward(fromNumber(3), fromNumber(2), 0.4), 0.4 * (hp(3) + hp(4)), 1e-14, '레벨 3~4')
  same(dummy2Reward(fromNumber(9), ZERO, 0.4), 0, 0, '넘은 레벨이 없으면 0')
  nearly(dummy2Reward(ONE, ONE, 2.5), 2.5 * hp(1), 1e-14, '비율 2.5')
})

check('reward: 더미2 보상은 한 레벨씩 더한 합과 같음 (레벨·개수·비율 임의 300개)', () => {
  const hp = (level: number) => DUMMY2_BASE_HEALTH + DUMMY2_STEP * (level - 1)
  const rng = mulberry32(2627)
  for (let i = 0; i < 300; i++) {
    const level = 1 + Math.floor(rng() * 1e6)
    const count = 1 + Math.floor(rng() * 50)
    const rate = [0.1, 0.4, 1, 3][Math.floor(rng() * 4)]
    let sum = 0
    for (let k = 0; k < count; k++) sum += hp(level + k)
    nearly(
      dummy2Reward(fromNumber(level), fromNumber(count), rate),
      sum * rate,
      1e-12,
      `레벨 ${level} +${count} 비율 ${rate}`,
    )
  }
})

check('reward: 더미1 — 체력을 다 깎아 레벨이 오를 때 보상, 못 깎으면 0', () => {
  // 체력은 실제 설정(DUMMY_BASE_HEALTH)을 따르고, 보상은 인수로 값을 직접 넣는다
  const H = DUMMY_BASE_HEALTH
  const fresh = newDummy()
  const miss = hitDummyWithReward(fresh, hitOf(H - 1), 100, 1.5)
  equal(miss.dummy.level, 1)
  same(miss.reward, 0, 0, '체력이 남으면 보상 없음')
  const clear = hitDummyWithReward(fresh, hitOf(H), 100, 1.5)
  equal(clear.dummy.level, 2)
  nearly(clear.reward, 100, 1e-14, '레벨 1 을 깸')
  // 이미 H − 0.5 입은 더미에 0.5 → 레벨 1 을 깸
  const almost = { ...fresh, taken: fromNumber(H - 0.5) }
  nearly(
    hitDummyWithReward(almost, hitOf(0.5), 100, 1.5).reward,
    100,
    1e-14,
    '남은 체력을 마저 깎음',
  )
  // 한 타로 여러 레벨: 레벨 1·2 체력 합 이상이면 100 + 150
  const h1 = toNumber(dummyHealth(1))
  const h2 = toNumber(dummyHealth(2))
  const two = hitDummyWithReward(fresh, hitOf(h1 + h2 + 0.01), 100, 1.5)
  equal(two.dummy.level, 3)
  nearly(two.reward, 250, 1e-13, '레벨 1, 2 를 한꺼번에 깸')
  // hitDummy 와 같은 더미 상태
  const plain = hitDummy(fresh, hitOf(H))
  equal(clear.dummy.level, plain.level)
  equal(JSON.stringify(clear.dummy.last), JSON.stringify(plain.last), '같은 마지막 타')
  equal(fresh.level, 1, '입력은 바뀌지 않음')
})

check('reward: 더미2 — 체력을 다 깎아 레벨이 오를 때 보상, 못 깎으면 0', () => {
  // 체력은 실제 설정(기본 체력과 증가량)을 따르고, 보상 비율은 인수로 값을 직접 넣는다
  const hp = (level: number) => DUMMY2_BASE_HEALTH + DUMMY2_STEP * (level - 1)
  const fresh = newDummy2()
  const miss = hitDummy2WithReward(fresh, hitOf(hp(1) - 1), 0.4)
  same(miss.reward, 0, 0, '체력이 남으면 보상 없음')
  const clear = hitDummy2WithReward(fresh, hitOf(hp(1)), 0.4)
  nearly(clear.dummy.level, 2, 1e-15)
  nearly(clear.reward, 0.4 * hp(1), 1e-14, '레벨 1 체력 × 0.4')
  const two = hitDummy2WithReward(fresh, hitOf(hp(1) + hp(2) + 1), 0.4) // 레벨 1, 2 를 깸
  nearly(two.dummy.level, 3, 1e-15)
  nearly(two.reward, 0.4 * (hp(1) + hp(2)), 1e-13, '레벨 1, 2 를 한꺼번에 깸')
  const plain = hitDummy2(fresh, hitOf(hp(1)))
  assert(compare(clear.dummy.level, plain.level) === 0, '같은 더미 상태')
})

check('reward: 현재 설정의 보상은 한 타가 한 레벨을 깰 때 양수이고 한계 아래', () => {
  const one = hitDummyWithReward(newDummy(), hitOf(100))
  assert(compare(one.reward, ZERO) > 0 && !isLimit(one.reward), '더미1')
  const two = hitDummy2WithReward(newDummy2(), hitOf(100))
  assert(compare(two.reward, ZERO) > 0 && !isLimit(two.reward), '더미2')
})

// ---- 맞은 번쩍임: 화면이 열린 뒤에 새 타가 들어올 때만 일어난다 (저장된 더미를 불러올 때는 없음) ----
check('flash: 새 타가 들어올 때마다 번쩍임 횟수가 한 번 오른다', () => {
  const a = hitOf(5)
  const b = hitOf(5) // 같은 값이어도 다른 타
  equal(flashesAfter(0, null, a), 1, '첫 타')
  equal(flashesAfter(1, a, b), 2, '다음 타')
  equal(flashesAfter(7, a, b), 8, '이미 타가 있던 더미의 다음 타')
})

check('flash: 마지막 타가 그대로이거나 없어지면(더미 초기화) 오르지 않는다', () => {
  const a = hitOf(5)
  equal(flashesAfter(0, a, a), 0, '그대로: 불러온 직후')
  equal(flashesAfter(3, a, a), 3, '그대로')
  equal(flashesAfter(3, a, null), 3, '더미 초기화')
  equal(flashesAfter(0, null, null), 0, '둘 다 없음')
})

check('flash: 불러온 더미는 번쩍임 0 에서 시작해 첫 타부터 일어난다', () => {
  // 마지막 타가 있는 저장된 더미를 열었다: 열린 순간의 번쩍임 횟수는 0 (그리지 않음)
  const loaded = hitOf(12)
  let flashes = 0
  equal(flashesAfter(flashes, loaded, loaded), 0, '열린 직후 같은 타가 다시 들어와도')
  const next = hitOf(13)
  flashes = flashesAfter(flashes, loaded, next)
  equal(flashes, 1, '첫 타')
  // 초기화 뒤 다시 치기 시작해도 일어난다
  flashes = flashesAfter(flashes, next, null)
  flashes = flashesAfter(flashes, null, hitOf(1))
  equal(flashes, 2, '초기화 뒤 첫 타')
})

// ---- 저장: 재화, 스탯 레벨, 더미 현황을 이 브라우저에 남긴다 ----
/** 몇 번 친 뒤의 게임: 재화가 있고, 스탯 레벨이 다 다르고, 두 더미가 레벨이 오르고 치명타 기록까지 있다 */
function playedGame(): Game {
  const first = hitDummyWithReward(newDummy(), hitOf(30, 1))
  const second = hitDummyWithReward(first.dummy, hitOf(5e6))
  const third = hitDummy2WithReward(newDummy2(), hitOf(4e9, 2))
  return {
    balance: fromParts(123.456, 3),
    levels: STATS.map((stat, i) => Math.min(i + 3, levelCap(stat))),
    dummy: second.dummy,
    dummy2: third.dummy,
  }
}

function memoryStorage(initial: Record<string, string> = {}, broken = false): GameStorage {
  const data = { ...initial }
  return {
    getItem: (key) => {
      if (broken) throw new Error('저장소를 읽을 수 없음')
      return data[key] ?? null
    },
    setItem: (key, value) => {
      if (broken) throw new Error('저장소가 가득 참')
      data[key] = value
    },
  }
}

/** 저장된 JSON 의 모양. 검사에서 값을 마음대로 망가뜨릴 수 있게 값 칸은 unknown 으로 둔다 */
interface SavedShape {
  version: unknown
  balance: unknown
  levels: unknown[]
  dummy: Record<string, unknown>
  dummy2?: Record<string, unknown>
}

/** 저장한 글자를 객체로 풀어 한 곳을 고쳐 다시 글자로 만든다. 망가진 저장값을 만드는 데 쓴다 */
function tampered(change: (saved: SavedShape) => void): string {
  const saved = JSON.parse(serializeGame(playedGame())) as SavedShape
  change(saved)
  return JSON.stringify(saved)
}

check('save: 저장했다가 읽으면 같은 게임 (재화·스탯·두 더미의 모든 값, 마지막 타까지)', () => {
  const game = playedGame()
  assert(game.dummy.level > 1 && game.dummy.last !== null, '검사용 게임에 진행이 있어야 함')
  const loaded = parseGame(serializeGame(game))
  assert(loaded !== null, '읽혀야 함')
  equal(JSON.stringify(loaded), JSON.stringify(game), '게임')
  equal(JSON.stringify(parseGame(serializeGame(newGame()))), JSON.stringify(newGame()), '새 게임')
})

check('save: 없거나 망가진 저장값은 null (새로 시작)', () => {
  for (const raw of [null, '', 'not json', '[]', '{}', 'null', '3']) {
    equal(parseGame(raw), null, `${raw}`)
  }
  equal(parseGame(tampered((s) => (s.version = 999))), null, '모르는 버전')
  equal(parseGame(tampered((s) => delete s.dummy2)), null, '더미2 없음')
  equal(parseGame(tampered((s) => (s.balance = 'a lot'))), null, '재화가 글자')
})

check('save: 스탯 레벨이 틀렸으면 null (개수, 음수, 소수, 최대 레벨 초과)', () => {
  equal(parseGame(tampered((s) => s.levels.pop())), null, '개수가 모자람')
  equal(parseGame(tampered((s) => s.levels.push(1))), null, '개수가 넘침')
  equal(parseGame(tampered((s) => (s.levels[0] = -1))), null, '음수')
  equal(parseGame(tampered((s) => (s.levels[0] = 1.5))), null, '소수')
  equal(parseGame(tampered((s) => (s.levels[0] = null))), null, '숫자가 아님')
  equal(parseGame(tampered((s) => (s.levels[0] = levelCap(STATS[0]) + 1))), null, '최대 레벨 초과')
})

check('save: 큰 수가 틀렸으면 null (음수 재화, 지수 범위, 정수가 아닌 지수)', () => {
  equal(parseGame(tampered((s) => (s.balance = { mantissa: -1, exponent: 0 }))), null, '음수 재화')
  equal(
    parseGame(tampered((s) => (s.balance = { mantissa: 1, exponent: MAX_EXPONENT + 1 }))),
    null,
    '지수가 큼',
  )
  equal(
    parseGame(tampered((s) => (s.balance = { mantissa: 1, exponent: 1.5 }))),
    null,
    '지수가 소수',
  )
  equal(
    parseGame(tampered((s) => (s.balance = { mantissa: null, exponent: 1 }))),
    null,
    '가수가 null',
  )
  equal(
    parseGame(tampered((s) => (s.dummy.taken = { mantissa: -5, exponent: 0 }))),
    null,
    '음수 입힌 피해',
  )
})

check('save: 타수·누적 피해는 저장하지 않고, 예전에 저장된 그 값들이 남아 있어도 읽힌다', () => {
  const saved = JSON.parse(serializeGame(playedGame())) as SavedShape
  equal('hits' in saved.dummy || 'totalDamage' in saved.dummy, false, '더미1')
  equal('hits' in (saved.dummy2 ?? {}) || 'totalDamage' in (saved.dummy2 ?? {}), false, '더미2')
  const withOld = tampered((s) => {
    s.dummy.hits = 5
    s.dummy.totalDamage = { mantissa: 1, exponent: 0 }
  })
  equal(parseGame(withOld) !== null, true, '남은 값은 무시하고 읽음')
})

check('save: 큰 수는 읽을 때 정규화 규칙에 맞게 다시 맞춘다', () => {
  const loaded = parseGame(tampered((s) => (s.balance = { mantissa: 5000, exponent: 1 })))
  assert(loaded !== null, '읽혀야 함')
  same(loaded.balance, 5, 2, '5000 × 1000^1')
})

check('save: 더미 값이 틀렸으면 null (레벨 1 미만, 소수, 마지막 타)', () => {
  equal(parseGame(tampered((s) => (s.dummy.level = 0))), null, '더미1 레벨 0')
  equal(parseGame(tampered((s) => (s.dummy.level = 2.5))), null, '더미1 레벨 소수')
  equal(
    parseGame(tampered((s) => (s.dummy2 = { ...s.dummy2, level: { mantissa: 0, exponent: 0 } }))),
    null,
    '더미2 레벨 0',
  )
  equal(parseGame(tampered((s) => (s.dummy.last = { damage: 'x', crits: 0 }))), null, '마지막 타')
  equal(
    parseGame(
      tampered((s) => (s.dummy.last = { damage: { mantissa: 1, exponent: 0 }, crits: -1 })),
    ),
    null,
    '치명타 횟수 음수',
  )
  equal(parseGame(tampered((s) => (s.dummy.last = null))) !== null, true, '마지막 타 없음은 정상')
})

check('save: 저장소에 남기고 불러온다. 없거나 막힌 저장소에서도 던지지 않음', () => {
  const storage = memoryStorage()
  equal(loadGame(storage), null, '비어 있음')
  const game = playedGame()
  saveGame(storage, game)
  equal(JSON.stringify(loadGame(storage)), JSON.stringify(game), '저장 뒤 읽기')
  equal(storage.getItem(SAVE_KEY) !== null, true, '정해진 키에 저장')
  saveGame(storage, newGame()) // 덮어쓴다
  equal(JSON.stringify(loadGame(storage)), JSON.stringify(newGame()), '덮어쓴 뒤 읽기')
  const broken = memoryStorage({}, true)
  equal(loadGame(broken), null, '읽기가 막힘')
  saveGame(broken, game) // 던지면 검사 실패
  equal(loadGame(null), null, '저장소가 없는 환경')
  saveGame(null, game)
  equal(loadGame(memoryStorage({ [SAVE_KEY]: 'garbage' })), null, '망가진 저장값')
})

// ---- 자동 저장: 바뀔 때마다 쓰지 않고, 처음 바뀐 뒤 AUTOSAVE_DELAY_MS 가 지나면 한 번 쓴다 ----
/** 검사용 가짜 시계: advance 로 시간을 흘리면 그 사이에 올 예약을 시간순으로 실행한다 */
function fakeClock() {
  let now = 0
  let nextId = 1
  const jobs = new Map<number, { at: number; run: () => void }>()
  const timers: Timers = {
    set: (run, ms) => {
      const id = nextId++
      jobs.set(id, { at: now + ms, run })
      return id
    },
    clear: (id) => {
      jobs.delete(id as number)
    },
  }
  function advance(ms: number) {
    const end = now + ms
    for (;;) {
      const due = [...jobs.entries()]
        .filter(([, job]) => job.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0]
      if (due === undefined) break
      jobs.delete(due[0])
      now = due[1].at
      due[1].run()
    }
    now = end
  }
  return { timers, advance, pending: () => jobs.size }
}

/** 쓰기를 세고 마지막으로 쓴 글자를 기억하는 저장소 */
function countingStorage() {
  const state = { writes: 0, last: null as string | null }
  const storage: GameStorage = {
    getItem: () => state.last,
    setItem: (_key, value) => {
      state.writes += 1
      state.last = value
    },
  }
  return { storage, state }
}

/** 재화만 다른 게임들 */
const gameWith = (m: number): Game => ({ ...newGame(), balance: fromNumber(m) })
const balanceSaved = (last: string | null) => parseGame(last)?.balance.mantissa

check('autosave: 바뀐 직후에는 쓰지 않고, 기다린 시간이 지나면 가장 최근 값을 한 번 쓴다', () => {
  const clock = fakeClock()
  const { storage, state } = countingStorage()
  const autosave = createAutosave(storage, AUTOSAVE_DELAY_MS, clock.timers)
  equal(AUTOSAVE_DELAY_MS, 500, '기다리는 시간')
  autosave.request(gameWith(1))
  autosave.request(gameWith(2))
  autosave.request(gameWith(3))
  equal(state.writes, 0, '바로는 안 씀')
  clock.advance(AUTOSAVE_DELAY_MS - 1)
  equal(state.writes, 0, '시간이 차기 직전')
  clock.advance(1)
  equal(state.writes, 1, '한 번만 씀')
  equal(balanceSaved(state.last), 3, '가장 최근 값')
  clock.advance(5000)
  equal(state.writes, 1, '더 바뀌지 않으면 더 쓰지 않음')
})

check('autosave: 계속 이어지는 변경에도 기다린 시간마다 쓴다 (미루기만 하지 않음)', () => {
  const clock = fakeClock()
  const { storage, state } = countingStorage()
  const autosave = createAutosave(storage, AUTOSAVE_DELAY_MS, clock.timers)
  // 100ms 마다 3초 동안 바뀐다 (강화를 꾹 누르거나 빠르게 치는 경우)
  for (let i = 1; i <= 30; i++) {
    autosave.request(gameWith(i))
    clock.advance(100)
  }
  assert(state.writes >= 5 && state.writes <= 6, `3초에 5~6번 써야 하는데 ${state.writes}번`)
  assert(Number(balanceSaved(state.last)) >= 25, '마지막에 가까운 값까지 저장됨')
})

check('autosave: flush 는 아직 안 쓴 값을 바로 쓰고 예약을 지운다', () => {
  const clock = fakeClock()
  const { storage, state } = countingStorage()
  const autosave = createAutosave(storage, AUTOSAVE_DELAY_MS, clock.timers)
  autosave.request(gameWith(7))
  autosave.flush()
  equal(state.writes, 1, '바로 씀')
  equal(balanceSaved(state.last), 7, '값')
  equal(clock.pending(), 0, '예약이 지워짐')
  clock.advance(5000)
  equal(state.writes, 1, '예약된 쓰기가 다시 일어나지 않음')
  autosave.flush()
  equal(state.writes, 1, '쓸 것이 없으면 쓰지 않음')
})

check('autosave: saveNow 는 기다리지 않고 바로 쓴다 (초기화처럼 한 번에 끝나는 동작)', () => {
  const clock = fakeClock()
  const { storage, state } = countingStorage()
  const autosave = createAutosave(storage, AUTOSAVE_DELAY_MS, clock.timers)
  autosave.request(gameWith(5)) // 아직 안 쓴 값이 있어도
  autosave.saveNow(gameWith(0))
  equal(state.writes, 1, '한 번')
  equal(balanceSaved(state.last), 0, '새로 준 값이 남음')
  clock.advance(5000)
  equal(state.writes, 1, '예전 값이 뒤늦게 덮어쓰지 않음')
})

check('autosave: 쓴 뒤에 바뀌면 새로 기다린다. 저장소가 막혀도 던지지 않음', () => {
  const clock = fakeClock()
  const { storage, state } = countingStorage()
  const autosave = createAutosave(storage, AUTOSAVE_DELAY_MS, clock.timers)
  autosave.request(gameWith(1))
  clock.advance(AUTOSAVE_DELAY_MS)
  autosave.request(gameWith(2))
  clock.advance(AUTOSAVE_DELAY_MS - 1)
  equal(state.writes, 1, '새 기다림 중')
  clock.advance(1)
  equal(state.writes, 2, '새 기다림이 끝남')
  equal(balanceSaved(state.last), 2, '값')
  const broken = createAutosave(memoryStorage({}, true), AUTOSAVE_DELAY_MS, clock.timers)
  broken.request(gameWith(1))
  clock.advance(AUTOSAVE_DELAY_MS) // 던지면 검사 실패
  broken.flush()
  createAutosave(null, AUTOSAVE_DELAY_MS, clock.timers).saveNow(gameWith(1))
})

report()
