import { fromParts, type Big } from './bigNumber.ts'
import { UNIT_LETTERS, unitIndex } from './units.ts'

export type ParsedAmount =
  { ok: true; value: Big; unitExponent: number } | { ok: false; error: string }

const PLAIN_DECIMAL = /^\d+(\.\d+)?$/

// 영문 소문자만 대문자로 바꾼다. (toUpperCase 는 'ß'→'SS' 처럼 다른 글자에서 허용 글자를 만들 수 있음)
const upperAscii = (s: string) => s.replace(/[a-z]/g, (c) => c.toUpperCase())

/** 단위 칸의 글자를 지수로 읽는다. 앞뒤 공백은 무시하고 소문자는 대문자로 본다. 비우면 0, 잘못된 글자면 null */
export function readUnit(unitText: string): number | null {
  return unitIndex(upperAscii(unitText.trim()))
}

/**
 * 재화 입력 두 칸을 큰 수로 읽는다. 값은 `숫자 × 1000^단위의 지수`이고 정규화한다.
 * - 숫자 칸: 앞뒤 공백을 지운 0 이상의 일반 소수(`4.2`, `4200`). `1e5`, `1,000`, 음수는 받지 않는다.
 * - 단위 칸: 알파벳 0~UNIT_LETTERS 글자. 비우면 단위 없음(지수 0), 소문자는 대문자로 바꾼다.
 * 한계를 넘는 값은 한계값으로 보정되고, 잘못된 입력은 던지지 않고 오류 문구를 돌려준다.
 */
export function parseAmount(mantissaText: string, unitText: string): ParsedAmount {
  const digits = mantissaText.trim()
  if (!PLAIN_DECIMAL.test(digits)) {
    return { ok: false, error: '숫자 칸에는 0 이상의 숫자만 쓸 수 있어요. 예: 4.2' }
  }
  const mantissa = Number(digits)
  if (!Number.isFinite(mantissa)) {
    return { ok: false, error: '숫자 칸의 숫자가 너무 커요.' }
  }
  const unitExponent = readUnit(unitText)
  if (unitExponent === null) {
    return {
      ok: false,
      error: `단위 칸에는 알파벳 ${UNIT_LETTERS}글자까지만 쓸 수 있어요. 예: B, AA`,
    }
  }
  return { ok: true, value: fromParts(mantissa, unitExponent), unitExponent }
}
