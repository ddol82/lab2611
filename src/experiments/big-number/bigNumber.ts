import { MAX_EXPONENT } from './units.ts'

/**
 * 큰 수: 가수 × 1000^지수. 지수가 곧 알파벳 단위(A = 1)이고, 한 번 만든 값은 바꾸지 않는다.
 * 정규화 규칙 (모든 연산의 결과가 지킨다)
 * - 0 은 가수 +0, 지수 0
 * - 지수 0: |가수| < 1000 (1 미만의 소수도 그대로)
 * - 지수 1 이상: 1 ≤ |가수| < 1000
 * - 지수는 0 ~ MAX_EXPONENT 의 정수
 */
export interface Big {
  readonly mantissa: number
  readonly exponent: number
}

export const ZERO: Big = { mantissa: 0, exponent: 0 }
export const ONE: Big = { mantissa: 1, exponent: 0 }

/** 가수가 가질 수 있는 가장 큰 값 = 1000 바로 아래의 number */
export const MAX_MANTISSA = 1000 - 2 ** -43

/** 한계값 (양수 쪽). 이보다 큰 결과는 모두 이 값으로 보정한다 */
export const LIMIT: Big = { mantissa: MAX_MANTISSA, exponent: MAX_EXPONENT }

/** 이 값(1e-300)보다 작은 절댓값은 0 으로 본다 */
const UNDERFLOW = 1e-300

/** m × 1000^k. 10 의 거듭제곱이 number 범위를 넘지 않게 100 단위씩 나눠서 곱하거나 나눈다 */
function scale(m: number, k: number): number {
  let value = m
  let rest = k
  while (rest > 100) {
    value *= 1e300
    rest -= 100
  }
  while (rest < -100) {
    value /= 1e300
    rest += 100
  }
  return rest >= 0 ? value * 10 ** (3 * rest) : value / 10 ** (-3 * rest)
}

/**
 * 가수와 지수를 받아 정규화한 큰 수를 만든다. 한계를 넘으면 ±한계값, 너무 작으면 0 이다.
 * 지수는 음수여도 되고(연산 중간 값), 소수 부분이 가수로 흡수된다.
 */
export function fromParts(mantissa: number, exponent: number = 0): Big {
  if (!Number.isFinite(mantissa)) throw new RangeError(`가수가 유한하지 않음: ${mantissa}`)
  if (!Number.isInteger(exponent)) throw new RangeError(`지수가 정수가 아님: ${exponent}`)
  if (mantissa === 0) return ZERO

  const sign = mantissa < 0 ? -1 : 1
  let m = Math.abs(mantissa)
  let e = exponent
  // 가수를 [1, 1000) 로 옮긴다. log10 은 어림이라, 경계에서 틀리면 아래 반복이 바로잡는다
  const shift = Math.floor(Math.log10(m) / 3)
  m = scale(m, -shift)
  e += shift
  while (m >= 1000) {
    m /= 1000
    e += 1
  }
  while (m < 1) {
    m *= 1000
    e -= 1
  }

  if (e > MAX_EXPONENT) return sign > 0 ? LIMIT : negate(LIMIT)
  if (e <= 0) {
    // 값이 1000^(e+1) 미만이라 e ≤ -101 이면 1e-300 아래다. 이때 scale 을 부르면 지수가 클수록 오래 걸린다
    if (e <= -101) return ZERO
    // 1000 미만: 지수 0 에서 가수가 소수가 될 수 있다
    const small = scale(m, e)
    if (small < UNDERFLOW) return ZERO
    return { mantissa: sign * small, exponent: 0 }
  }
  return { mantissa: sign * m, exponent: e }
}

/** 일반 수 → 큰 수. 유한하지 않은 수는 거부한다 */
export function fromNumber(n: number): Big {
  if (!Number.isFinite(n)) throw new RangeError(`유한하지 않은 수: ${n}`)
  return fromParts(n, 0)
}

/** 큰 수 → 일반 수. number 에 담기지 않으면 ±Infinity */
export function toNumber(x: Big): number {
  return x.mantissa * 10 ** (3 * x.exponent)
}

export function negate(x: Big): Big {
  return x.mantissa === 0 ? ZERO : { mantissa: -x.mantissa, exponent: x.exponent }
}

/** 부호 → 지수 → 가수 순서로 비교한다. 둘 다 음수면 크기가 반대다 */
export function compare(a: Big, b: Big): -1 | 0 | 1 {
  const signA = Math.sign(a.mantissa)
  const signB = Math.sign(b.mantissa)
  if (signA !== signB) return signA < signB ? -1 : 1
  if (signA === 0) return 0
  let size: -1 | 0 | 1
  if (a.exponent !== b.exponent) size = a.exponent < b.exponent ? -1 : 1
  else {
    const ma = Math.abs(a.mantissa)
    const mb = Math.abs(b.mantissa)
    size = ma < mb ? -1 : ma > mb ? 1 : 0
  }
  return signA > 0 ? size : (-size as -1 | 0 | 1)
}

/** 곱하기: 가수끼리 곱하고 지수끼리 더한 뒤 정규화한다 */
export function multiply(a: Big, b: Big): Big {
  return fromParts(a.mantissa * b.mantissa, a.exponent + b.exponent)
}

/** 나누기: 가수끼리 나누고 지수끼리 뺀 뒤 정규화한다. 0 으로 나누면 RangeError */
export function divide(a: Big, b: Big): Big {
  if (b.mantissa === 0) throw new RangeError('0 으로 나눌 수 없음')
  return fromParts(a.mantissa / b.mantissa, a.exponent - b.exponent)
}

/** 지수 차이가 이만큼 이상이면 더할 때 작은 쪽을 버린다. 작은 쪽이 큰 쪽의 1e-18 이하라 가수의 약 16자리 안에서 구별되지 않는다 */
export const ADD_GAP = 7

/**
 * 더하기: 지수를 맞춰 가수끼리 더한 뒤 정규화한다. 지수 차이가 ADD_GAP 이상이면 큰 쪽을 그대로 돌려준다.
 * 거의 같은 수를 빼서 상쇄되면 결과 가수가 작아지는데, 정규화가 지수를 내려서 다시 맞춘다.
 */
export function add(a: Big, b: Big): Big {
  if (a.mantissa === 0) return b
  if (b.mantissa === 0) return a
  const [large, small] = a.exponent >= b.exponent ? [a, b] : [b, a]
  const gap = large.exponent - small.exponent
  if (gap >= ADD_GAP) return large
  return fromParts(large.mantissa + small.mantissa / 1000 ** gap, large.exponent)
}

/** 빼기: 부호를 뒤집은 더하기 */
export function subtract(a: Big, b: Big): Big {
  return add(a, negate(b))
}

/**
 * 거듭제곱 `base ^ n`. base 는 0 이상, n 은 유한한 0 이상의 수이고 아니면 RangeError. 0^0 은 1 이다.
 * 반복해서 곱하지 않고 단위 수로 계산한다: (m × 1000^e)^n = 1000^(n·e + n·log₁₀₀₀ m).
 * 큰 지수에서 소수 부분이 깨지지 않게, 정수 부분(지수)과 소수 부분(가수)을 따로 모아서 합친다.
 */
export function power(base: Big, n: number): Big {
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`거듭제곱의 지수가 잘못됨: ${n}`)
  if (base.mantissa < 0) throw new RangeError('음수의 거듭제곱은 지원하지 않음')
  if (n === 0) return ONE
  if (base.mantissa === 0) return ZERO

  const fromExponent = n * base.exponent
  const fromMantissa = (n * Math.log10(base.mantissa)) / 3
  const total = fromExponent + fromMantissa
  if (!(total < MAX_EXPONENT + 2)) return LIMIT
  if (total < -102) return ZERO

  const whole = Math.floor(fromExponent) + Math.floor(fromMantissa)
  // 소수 부분의 합은 0 이상 2 미만이라 1000^fraction 이 1000 을 넘을 수 있고, fromParts 가 정규화한다
  const fraction =
    fromExponent - Math.floor(fromExponent) + (fromMantissa - Math.floor(fromMantissa))
  return fromParts(1000 ** fraction, whole)
}

export function isZero(x: Big): boolean {
  return x.mantissa === 0
}

/** 절댓값이 한계값인가. 보정으로 나온 값과 우연히 같은 값도 모두 "한계에 닿음"으로 본다 */
export function isLimit(x: Big): boolean {
  return x.exponent === MAX_EXPONENT && Math.abs(x.mantissa) === MAX_MANTISSA
}

/** 양수 x 의 상용로그 (3 × 지수 + log10 가수). 양수가 아니면 RangeError */
export function log10Big(x: Big): number {
  if (!(x.mantissa > 0)) throw new RangeError('양수가 아닌 값의 로그는 구할 수 없음')
  return 3 * x.exponent + Math.log10(x.mantissa)
}
