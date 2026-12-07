import { fromNumber, toNumber, type Big } from './bigNumber.ts'
import type { Effect } from './config.ts'
import { unitName } from './units.ts'

/** 자르기 직전에 더하는 상대 보정. 사람이 9.87 로 읽는 값이 내부 오차(9.869999…)로 9.86 이 되지 않게 한다 */
const CORRECTION = 1e-9
/** 둘째 자리까지 쓴 가수의 최댓값(×100). 보정으로 1000.00 으로 올라가지 않게 막는다 */
const MAX_HUNDREDTHS = 99_999

/** 0 이상의 수를 소수 둘째 자리까지 버림해서 글자로 쓴다 */
function truncate2(size: number): { text: string; zero: boolean } {
  const hundredths = Math.min(MAX_HUNDREDTHS, Math.floor(size * 100 * (1 + CORRECTION)))
  const whole = Math.floor(hundredths / 100)
  const fraction = String(hundredths % 100).padStart(2, '0')
  return { text: `${whole}.${fraction}`, zero: hundredths === 0 }
}

/**
 * 화면에 쓰는 글자.
 * - 지수 1 이상: 가수를 소수 둘째 자리까지 버림해서 단위를 붙인다 (`4.20B`).
 * - 1000 미만: 정수면 그대로(`5`), 소수가 섞이면 둘째 자리까지(`0.50`, 둘째 자리 아래만 있으면 `0.00`).
 * - 음수도 0 쪽으로 버리고, 버린 결과가 0 이면 부호를 붙이지 않는다.
 * 보정과 버림은 글자에만 쓰고 값은 바꾸지 않는다.
 */
export function formatBig(x: Big): string {
  const { number, unit } = formatBigParts(x)
  return `${number}${unit}`
}

/** 강화 버튼의 단계 수 글자: 1000 미만은 정수 그대로, 1000 이상은 큰 수 단위로 쓴다(`1.23A`) */
export function formatCount(count: number): string {
  return count >= 1000 ? formatBig(fromNumber(count)) : String(count)
}

/** 1000분율을 퍼센트 글자로 쓴다. 정수라 소수 첫째 자리까지 항상 정확하다 (`123` → `12.3%`) */
export function formatPermille(permille: number): string {
  return `${(permille / 10).toFixed(1)}%`
}

/** 공격속도 글자의 보정: 사람이 1.029 로 읽는 값이 내부 오차(1.028999…)로 1.028 이 되지 않게 한다 */
const SPEED_CORRECTION = 1e-12

/**
 * 공격속도(초당 공격 횟수)를 소수점 셋째 자리까지 버림해서 글자로 쓴다. 끝의 0 은 지우고 단위는 붙이지 않는다(`1`, `1.029`, `30`).
 * 0 이상의 값만 쓴다.
 */
export function formatSpeed(speed: number): string {
  const thousandths = Math.floor(speed * 1000 * (1 + SPEED_CORRECTION))
  const whole = Math.floor(thousandths / 1000)
  const fraction = String(thousandths % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '')
  return fraction === '' ? String(whole) : `${whole}.${fraction}`
}

/**
 * 퍼센트 값(`150` = 150%)의 글자를 숫자 부분과 단위 부분으로 나눈다(`%` 는 붙이지 않는다). 1000 미만은 소수 첫째 자리까지(`150.3`), 그 위는 큰 수 표기(`1.50`, `A`).
 * 단위만 다른 색으로 쓰려고 나눈다.
 */
export function formatPercentParts(percent: Big): { number: string; unit: string } {
  if (percent.exponent === 0) return { number: toNumber(percent).toFixed(1), unit: '' }
  return formatBigParts(percent)
}

/** 퍼센트 값(`150` = 150%)을 글자로 쓴다. 1000 미만은 소수 첫째 자리까지(`150.3%`), 그 위는 큰 수 표기에 `%` 를 붙인다 */
export function formatPercent(percent: Big): string {
  const { number, unit } = formatPercentParts(percent)
  return `${number}${unit}%`
}

/** 효과 글자에 쓰는 크기: 1000 미만은 소수 셋째 자리까지 버리고 끝의 0 을 지우며(`1`, `0.029`), 그 위는 큰 수 표기 */
function formatAmount(amount: Big): string {
  return amount.exponent === 0 ? formatSpeed(toNumber(amount)) : formatBig(amount)
}

/** 곱하는 배율과 지수의 글자: 작은 차이가 보이도록 1000 미만은 소수 여섯째 자리까지 쓰고 끝의 0 을 지운다(`1.1`, `1.000015`) */
function formatFactor(factor: Big): string {
  return factor.exponent === 0 ? String(Number(toNumber(factor).toFixed(6))) : formatBig(factor)
}

/** 화면의 효과 글자. 레벨당 효과의 값에서 만들어서 값과 글자가 어긋나지 않는다 */
export function effectText(effect: Effect, perLevel: Big): string {
  if (effect.kind === 'multiply') return `${effect.label} ×${formatFactor(perLevel)}`
  if (effect.kind === 'exponent') return `${effect.label} +${formatFactor(perLevel)}`
  const percent = effect.kind === 'percent' ? '%' : ''
  return `${effect.label} +${formatAmount(perLevel)}${percent}`
}

/** `formatBig` 의 글자를 숫자 부분(부호 포함)과 단위 부분으로 나눈다. 1000 미만이면 단위는 빈 글자 */
export function formatBigParts(x: Big): { number: string; unit: string } {
  if (x.mantissa === 0) return { number: '0', unit: '' }
  const size = Math.abs(x.mantissa)
  const sign = x.mantissa < 0 ? '-' : ''
  if (x.exponent >= 1) {
    return { number: `${sign}${truncate2(size).text}`, unit: unitName(x.exponent) }
  }

  const nearest = Math.round(size)
  if (nearest >= 1 && nearest < 1000 && Math.abs(size - nearest) <= size * CORRECTION) {
    return { number: `${sign}${nearest}`, unit: '' }
  }
  const { text, zero } = truncate2(size)
  return { number: `${zero ? '' : sign}${text}`, unit: '' }
}

/**
 * 큰 수의 내부 값을 두 글자로 나눈다: 가수 `4.2` 와 곱하는 수 `10^6` (값 = 가수 × 1000^지수 = 가수 × 10^(3 × 지수)).
 * 가수는 버림·보정 없이 저장된 그대로다. 화면의 폭이 좁아서 한 줄로 잇지 않고 따로 돌려준다.
 */
export function formatInternalParts(x: Big): { mantissa: string; multiple: string } {
  return { mantissa: String(x.mantissa), multiple: `10^${3 * x.exponent}` }
}
