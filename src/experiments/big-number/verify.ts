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
import { AMOUNTS, DEFAULT_AMOUNT, STATS, type StatSpec } from './config.ts'
import { formatBig, formatBigParts } from './format.ts'
import {
  HOLD_DELAY_MS,
  HOLD_INTERVAL_MS,
  nextRepeatDelay,
  purchasesAfterHold,
} from './holdRepeat.ts'
import { parseAmount, readUnit } from './parseInput.ts'
import { costOf, levelCap, planPurchase, stepCost } from './upgrade.ts'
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
check('units: 한계는 Z 11개 = 26¹+…+26¹¹', () => {
  equal(UNIT_LETTERS, 11)
  let sum = 0
  for (let i = 1; i <= UNIT_LETTERS; i++) sum += 26 ** i
  equal(MAX_EXPONENT, sum)
  equal(MAX_EXPONENT, 3_817_158_266_467_286)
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
  equal(unitName(MAX_EXPONENT), 'Z'.repeat(11))
})

check('units: 범위 밖 지수는 RangeError', () => {
  throws(() => unitName(0.5), RangeError, '소수')
  throws(() => unitName(-1), RangeError, '음수')
  throws(() => unitName(MAX_EXPONENT + 1), RangeError, '한계 초과')
  throws(() => unitName(Number.NaN), RangeError, 'NaN')
})

check('units: unitIndex 읽기와 잘못된 입력', () => {
  equal(unitIndex('ZZZZZZZZZZZ'), MAX_EXPONENT)
  equal(unitIndex(''), 0)
  equal(unitIndex('A'), 1)
  equal(unitIndex('AA'), 27)
  equal(unitIndex('AAAAAAAAAAAA'), null, '12글자')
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
  assert(near(log10Big(LIMIT), 1.145147479940186e16), '한계')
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
  equal(formatBig(LIMIT), '999.99ZZZZZZZZZZZ')
  equal(formatBig(negate(LIMIT)), '-999.99ZZZZZZZZZZZ')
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
    [LIMIT, '999.99', 'ZZZZZZZZZZZ'],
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
  assert(
    result.ok,
    `'${mantissaText}' + '${unitText}' 는 성공해야 함: ${result.ok ? '' : result.error}`,
  )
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
  same(parsedValue('1', 'ZZZZZZZZZZZ').value, 1, MAX_EXPONENT)
  same(parsedValue('999999', 'ZZZZZZZZZZZ').value, MAX_MANTISSA, MAX_EXPONENT) // 한계 보정
})

check('parseAmount: 읽은 단위의 지수를 함께 돌려줌', () => {
  equal(parsedValue('4.2', 'B').unitExponent, 2)
  equal(parsedValue('4.2', 'b').unitExponent, 2)
  equal(parsedValue('4.2', '').unitExponent, 0)
  equal(parsedValue('1', 'AA').unitExponent, 27)
  equal(parsedValue('1', 'ZZZZZZZZZZZ').unitExponent, MAX_EXPONENT)
})

check('parseAmount: 잘못된 입력은 던지지 않고 오류 문구만 돌려줌', () => {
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
  const badUnits = ['AAAAAAAAAAAA', 'A1', '가', 'A B', '-', 'ß']
  for (const text of badMantissas) {
    const result = parseAmount(text, 'A')
    assert(!result.ok && result.error !== '', `숫자 칸 '${text}' 는 오류여야 함`)
  }
  for (const text of badUnits) {
    const result = parseAmount('1', text)
    assert(!result.ok && result.error !== '', `단위 칸 '${text}' 는 오류여야 함`)
  }
})

check('readUnit: 단위 칸 글자를 지수로 읽음 (화면의 미리보기와 parseAmount 가 같이 씀)', () => {
  equal(readUnit('B'), 2)
  equal(readUnit(' b '), 2)
  equal(readUnit(''), 0)
  equal(readUnit('   '), 0)
  equal(readUnit('zzzzzzzzzzz'), MAX_EXPONENT)
  equal(readUnit('A1'), null)
  equal(readUnit('ß'), null)
  equal(readUnit('AAAAAAAAAAAA'), null)
})

check('parseAmount: 숫자 칸과 단위 칸의 오류 문구가 구별됨', () => {
  const mantissaError = parseAmount('abc', 'A')
  const unitError = parseAmount('1', 'A1')
  assert(!mantissaError.ok && !unitError.ok, '둘 다 오류')
  assert(mantissaError.error !== unitError.error, '문구가 같음')
  assert(mantissaError.error.includes('숫자'), `숫자 칸 문구: ${mantissaError.error}`)
  assert(unitError.error.includes('단위'), `단위 칸 문구: ${unitError.error}`)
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

/** 최대 레벨이 N+1 이 되도록 만든 시험용 스탯: 한 단계 비용이 N+0.5 레벨에서 한계에 닿는다 */
const EDGE_N = 4e13
const edgeStat: StatSpec = {
  id: 'edge',
  name: '경계',
  baseCost: ONE,
  ratio: 10 ** (log10Big(LIMIT) / (EDGE_N + 0.5)),
}

check('upgrade: 설정된 스탯 3개', () => {
  equal(STATS.length, 3)
  equal(STATS[0].name, '공격력')
  equal(STATS[0].ratio, 1.15)
  same(STATS[0].baseCost, 10, 0)
  equal(STATS[1].name, '방어력')
  equal(STATS[1].ratio, 1.5)
  same(STATS[1].baseCost, 1, 1) // 1.00A
  equal(STATS[2].name, '체력')
  equal(STATS[2].ratio, 2)
  same(STATS[2].baseCost, 1, 2) // 1.00B
})

check('upgrade: 비용 예시 (공격력·방어력)', () => {
  same(costOf(STATS[0], 0, 1), 10, 0)
  equal(formatBig(stepCost(STATS[0], 10)), '40.45')
  equal(formatBig(costOf(STATS[0], 0, 10)), '203.03')
  equal(formatBig(costOf(STATS[0], 0, 100)), '78.28B')
  equal(formatBig(costOf(STATS[0], 0, 1000)), '332.46T')
  equal(formatBig(costOf(STATS[1], 0, 10)), '113.33A')
  throws(() => costOf(STATS[0], 0, 0), RangeError, '0단계')
  throws(() => costOf(STATS[0], 0, 1.5), RangeError, '소수 단계')
})

check('upgrade: 총비용이 정확한 합과 상대 1e-11 이내 (스탯·레벨·단계 임의 150개)', () => {
  const rng = mulberry32(9)
  for (let n = 0; n < 150; n++) {
    const statIndex = Math.floor(rng() * 3)
    const level = Math.floor(rng() * 501)
    const count = 1 + Math.floor(rng() * 1000)
    const cost = costOf(STATS[statIndex], level, count)
    assertNormalized(cost, `스탯 ${statIndex} 레벨 ${level} +${count}`)
    const error = relativeError(cost, exactCost(statIndex, level, count))
    assert(error <= 1e-11, `스탯 ${statIndex} 레벨 ${level} +${count} 오차 ${error}`)
  }
})

check('upgrade: 공식이 한 단계씩 더한 합과 같음 (임의 60개)', () => {
  const rng = mulberry32(10)
  for (let n = 0; n < 60; n++) {
    const stat = STATS[Math.floor(rng() * 3)]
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
  equal(levelCap(STATS[0]), Number.MAX_SAFE_INTEGER) // 비용 한계 레벨(약 1.9e17)이 더 커서 정수 한계가 먼저
  equal(levelCap(edgeStat), EDGE_N + 1)
  assert(isLimit(stepCost(edgeStat, EDGE_N + 3)), '최대 레벨을 넘으면 한 단계 비용이 한계')
  assert(!isLimit(stepCost(edgeStat, EDGE_N - 2)), '최대 레벨 바로 아래는 한계가 아님')
})

check('upgrade: 구매 — 재화가 모자라면 아무것도 사지 않음 (전부 아니면 아예 안 사기)', () => {
  const attack = STATS[0]
  const poor = planPurchase(attack, 0, 1, fromNumber(5))
  assert(!poor.ok && poor.reason === 'insufficient', '재화 5 로 +1')
  const partial = planPurchase(attack, 0, 10, fromNumber(25))
  assert(!partial.ok && partial.reason === 'insufficient', '재화 25 로 +10 (+1 은 살 수 있어도)')
})

check('upgrade: 구매 — 딱 맞으면 재화 0, 넉넉하면 비용만큼 줄고 레벨이 오름', () => {
  const exact = planPurchase(STATS[0], 0, 1, fromNumber(10))
  assert(exact.ok, '재화 10 으로 +1')
  equal(exact.count, 1)
  equal(exact.level, 1)
  same(exact.balance, 0, 0)
  same(exact.cost, 10, 0)

  const rich = planPurchase(STATS[0], 0, 10, fromNumber(1000))
  assert(rich.ok, '재화 1000 으로 +10')
  equal(rich.count, 10)
  equal(rich.level, 10)
  equal(formatBig(rich.balance), '796.96')
  equal(formatBig(rich.cost), '203.03')
})

check('upgrade: 구매 — 최대 레벨이면 막고, 남은 단계보다 많이 요청하면 남은 만큼으로 줄임', () => {
  const maxed = planPurchase(STATS[0], Number.MAX_SAFE_INTEGER, 1, LIMIT)
  assert(!maxed.ok && maxed.reason === 'maxed', '최대 레벨')

  const cap = levelCap(edgeStat)
  const adjusted = planPurchase(edgeStat, cap - 2, 1000, LIMIT)
  assert(adjusted.ok, '남은 2단계는 살 수 있음')
  equal(adjusted.count, 2)
  equal(adjusted.level, cap)
  const after = planPurchase(edgeStat, adjusted.level, 1, LIMIT)
  assert(!after.ok && after.reason === 'maxed', '최대 레벨에 닿으면 막힘')
})

check('upgrade: 구매 — 비용이 한계에 닿으면 재화가 한계값이어도 사지 않음', () => {
  const tight: StatSpec = {
    id: 'tight',
    name: '빠듯',
    baseCost: fromParts(500, MAX_EXPONENT),
    ratio: 1.5,
  }
  equal(levelCap(tight), 2)
  const both = planPurchase(tight, 0, 2, LIMIT)
  assert(!both.ok && both.reason === 'limit', '두 단계 합계가 한계를 넘음')
  const one = planPurchase(tight, 0, 1, LIMIT)
  assert(one.ok, '한 단계는 살 수 있음')
  equal(one.balance.exponent, MAX_EXPONENT)
  assert(
    Math.abs(one.balance.mantissa - (MAX_MANTISSA - 500)) < 1e-9,
    `남은 재화 ${one.balance.mantissa}`,
  )
})

check('upgrade: 임의의 구매 800번 뒤에도 재화는 음수가 아니고 레벨은 최대를 넘지 않음', () => {
  const rng = mulberry32(11)
  let balance = fromParts(1, 30)
  const levels = [0, 0, 0]
  let bought = 0
  let rejected = 0
  for (let n = 0; n < 800; n++) {
    const statIndex = Math.floor(rng() * 3)
    const requested = [1, 10, 100, 1000][Math.floor(rng() * 4)]
    const result = planPurchase(STATS[statIndex], levels[statIndex], requested, balance)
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
    assert(result.level <= levelCap(STATS[statIndex]), '최대 레벨 초과')
  }
  assert(
    bought > 50 && rejected > 50,
    `구매 ${bought}번, 거절 ${rejected}번: 두 경우 모두 충분히 나와야 함`,
  )
})

// ---- Task 9: 강화 배율과 롱터치 시점 ----
check('config: 강화 배율 선택지는 +1 · +10 · +100 · +1000 · +10000 이고 기본은 +1', () => {
  equal(JSON.stringify(AMOUNTS), JSON.stringify([1, 10, 100, 1000, 10000]))
  equal(DEFAULT_AMOUNT, 1)
  assert(AMOUNTS.includes(DEFAULT_AMOUNT), '기본 배율이 선택지 안에 있음')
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

report()
