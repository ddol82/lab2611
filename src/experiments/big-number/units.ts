/** 단위 글자 수의 한계. 이 값 하나로 숫자의 최대 크기가 정해진다 */
export const UNIT_LETTERS = 11

/** 가장 큰 지수 = `ZZZZZZZZZZZ`. 1글자부터 UNIT_LETTERS 글자까지 가능한 단위 개수의 합(26¹ + … + 26¹¹) */
export const MAX_EXPONENT = (() => {
  let sum = 0
  for (let i = 1; i <= UNIT_LETTERS; i++) sum += 26 ** i
  return sum
})()

const UNIT_PATTERN = new RegExp(`^[A-Z]{1,${UNIT_LETTERS}}$`)
const CODE_A = 'A'.charCodeAt(0)

/**
 * 지수 → 단위 글자. 0 은 단위가 없어 빈 글자이고, 1 → A, 26 → Z, 27 → AA, 702 → ZZ, 703 → AAA 로 간다.
 * 0 이 없는 26진수라서 자리마다 1 을 빼고 나눈다.
 */
export function unitName(exponent: number): string {
  if (!Number.isInteger(exponent) || exponent < 0 || exponent > MAX_EXPONENT) {
    throw new RangeError(`단위로 바꿀 수 없는 지수: ${exponent}`)
  }
  let rest = exponent
  let name = ''
  while (rest > 0) {
    rest -= 1
    name = String.fromCharCode(CODE_A + (rest % 26)) + name
    rest = Math.floor(rest / 26)
  }
  return name
}

/** 단위 글자 → 지수. 빈 글자는 0, 대문자 1~UNIT_LETTERS 글자가 아니면 null */
export function unitIndex(name: string): number | null {
  if (name === '') return 0
  if (!UNIT_PATTERN.test(name)) return null
  let exponent = 0
  for (const letter of name) exponent = exponent * 26 + (letter.charCodeAt(0) - CODE_A + 1)
  return exponent
}
