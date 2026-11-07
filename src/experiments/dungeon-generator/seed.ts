export const SEED_LENGTH = 8

const SEED_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const VALID_SEED = new RegExp(`^[0-9A-Z]{${SEED_LENGTH}}$`)

// 영문 소문자만 대문자로 바꾼다. (toUpperCase 는 'ß'→'SS' 처럼 다른 문자에서 허용 문자를 만들 수 있음)
const upperAscii = (s: string) => s.replace(/[a-z]/g, (c) => c.toUpperCase())

/** 대문자로 바꾸고 숫자·대문자만 남긴 뒤 8자로 자른다 */
export function normalizeSeedInput(raw: string): string {
  return upperAscii(raw)
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, SEED_LENGTH)
}

/**
 * 입력 내용을 정리하면서 커서 위치도 같이 옮긴다. caret 은 정리 전 글자 기준의 위치이고,
 * 정리된 값에서 그 앞에 남은 글자 수가 새 커서 위치가 된다.
 */
export function normalizeSeedWithCaret(
  raw: string,
  caret: number,
): { value: string; caret: number } {
  const value = normalizeSeedInput(raw)
  const before = normalizeSeedInput(raw.slice(0, caret)).length
  return { value, caret: Math.min(before, value.length) }
}

/**
 * 키보드로 한 글자를 칠 때 받아 줄지 판단한다. 허용되지 않는 문자이거나,
 * 선택한 글자를 바꾸고도 8자를 넘으면 막는다. (넘치는 입력이 끝 글자를 조용히 밀어내지 않게)
 */
export function canTypeIntoSeed(
  current: string,
  selectionStart: number,
  selectionEnd: number,
  typed: string,
): boolean {
  const accepted = normalizeSeedInput(typed).length
  if (accepted === 0) return false
  const remaining = current.length - (selectionEnd - selectionStart)
  return remaining + accepted <= SEED_LENGTH
}

export function isValidSeed(s: string): boolean {
  return VALID_SEED.test(s)
}

/** 주소의 seed 값 처리: 대문자로 바꿔 유효하면 그 값, 아니면 null */
export function resolveSeedParam(raw: string | null): string | null {
  if (raw === null) return null
  const upper = upperAscii(raw)
  return isValidSeed(upper) ? upper : null
}

/** 새 랜덤 시드. 던전 생성 로직이 아니라 사용자가 시드를 고를 때만 쓴다 */
export function randomSeed(): string {
  let seed = ''
  for (let i = 0; i < SEED_LENGTH; i++) {
    seed += SEED_CHARS[Math.floor(Math.random() * SEED_CHARS.length)]
  }
  return seed
}
