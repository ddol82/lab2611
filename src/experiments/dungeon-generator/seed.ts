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
