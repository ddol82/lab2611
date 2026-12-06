import { ONE, compare, fromParts, type Big } from './bigNumber.ts'
import type { Hit } from './combat.ts'
import { STATS } from './config.ts'
import type { Game } from './game.ts'
import type { Dummy } from './dummy.ts'
import type { Dummy2 } from './dummy2.ts'
import type { GameStorage } from './storage.ts'
import { levelCap } from './upgrade.ts'
import { MAX_EXPONENT } from './units.ts'

export const SAVE_KEY = 'lab2611:big-number:save'

/** 저장 형식의 버전. 모양이 바뀌면 올리고, 모르는 버전은 새 게임으로 시작한다 */
const VERSION = 1

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 0 이상의 정수 */
function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/**
 * 저장된 큰 수 {mantissa, exponent}. 0 이상이어야 하고(재화·피해·레벨에는 음수가 없다),
 * 지수가 범위 안의 정수가 아니면 없는 값이다. 정규화 규칙에 맞게 다시 맞춰서 돌려준다.
 */
function readBig(value: unknown): Big | null {
  if (!isObject(value)) return null
  const { mantissa, exponent } = value
  if (typeof mantissa !== 'number' || !Number.isFinite(mantissa) || mantissa < 0) return null
  if (typeof exponent !== 'number' || !Number.isInteger(exponent)) return null
  if (exponent < 0 || exponent > MAX_EXPONENT) return null
  return fromParts(mantissa, exponent)
}

function readHit(value: unknown): Hit | null | undefined {
  if (value === null) return null
  if (!isObject(value)) return undefined
  const damage = readBig(value.damage)
  if (damage === null || !isCount(value.crits)) return undefined
  return { damage, crits: value.crits }
}

/** 더미 둘이 같이 가진 값: 입힌 피해, 총 피해, 타수, 마지막 타. 하나라도 틀리면 null */
function readCommon(value: Json) {
  const taken = readBig(value.taken)
  const totalDamage = readBig(value.totalDamage)
  const last = readHit(value.last)
  if (taken === null || totalDamage === null || last === undefined) return null
  if (!isCount(value.hits)) return null
  return { taken, totalDamage, hits: value.hits, last }
}

function readDummy(value: unknown): Dummy | null {
  if (!isObject(value)) return null
  const common = readCommon(value)
  if (common === null) return null
  const { level } = value
  if (!isCount(level) || level < 1) return null
  return { level, ...common }
}

function readDummy2(value: unknown): Dummy2 | null {
  if (!isObject(value)) return null
  const common = readCommon(value)
  const level = readBig(value.level)
  if (common === null || level === null) return null
  if (compare(level, ONE) < 0) return null // 레벨은 1 이상
  return { level, ...common }
}

function readLevels(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== STATS.length) return null
  const levels: number[] = []
  for (const [i, level] of value.entries()) {
    if (!isCount(level) || level > levelCap(STATS[i])) return null
    levels.push(level)
  }
  return levels
}

/** 게임을 저장할 글자로 바꾼다 */
export function serializeGame(game: Game): string {
  return JSON.stringify({ version: VERSION, ...game })
}

/**
 * 저장된 글자를 게임으로 되돌린다. 없거나 망가졌거나 값이 이치에 안 맞으면 null 이라서,
 * 부르는 쪽이 새 게임으로 시작한다. 일부만 고쳐 쓰면 앞뒤가 안 맞는 상태가 되니 통째로 버린다.
 */
export function parseGame(raw: string | null): Game | null {
  if (raw === null) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isObject(value) || value.version !== VERSION) return null
  const balance = readBig(value.balance)
  const levels = readLevels(value.levels)
  const dummy = readDummy(value.dummy)
  const dummy2 = readDummy2(value.dummy2)
  if (balance === null || levels === null || dummy === null || dummy2 === null) return null
  return { balance, levels, dummy, dummy2 }
}

/** 저장소에서 게임을 읽는다. 저장소가 없거나 읽기에 실패하거나 값이 망가졌으면 null */
export function loadGame(storage: GameStorage | null): Game | null {
  try {
    return parseGame(storage?.getItem(SAVE_KEY) ?? null)
  } catch {
    return null
  }
}

/** 저장소에 게임을 쓴다. 실패해도 화면은 계속 쓸 수 있어야 하므로 조용히 넘어간다 */
export function saveGame(storage: GameStorage | null, game: Game): void {
  try {
    storage?.setItem(SAVE_KEY, serializeGame(game))
  } catch {
    // 저장 공간이 없거나 막힌 경우: 이번 방문 동안만 기억한다
  }
}
