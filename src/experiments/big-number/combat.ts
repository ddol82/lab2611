import {
  ONE,
  add,
  divide,
  fromNumber,
  multiply,
  power,
  subtract,
  toNumber,
  type Big,
} from './bigNumber.ts'
import { STATS, type StatSpec } from './config.ts'
import { bonusOf } from './upgrade.ts'

/** 스탯 레벨을 id 로 묶은 것. 키는 `STATS` 의 id 와 같다 */
export interface Levels {
  attack: number
  amplify: number
  critChance: number
  critDamage: number
  infinite: number
  ultimate: number
  attackSpeed: number
}

/** 스탯 레벨을 `STATS` 와 같은 순서로 담은 배열을 id 로 묶는다 */
export function levelsOf(levels: readonly number[]): Levels {
  const at = (id: keyof Levels) => levels[STATS.findIndex((s) => s.id === id)]
  return {
    attack: at('attack'),
    amplify: at('amplify'),
    critChance: at('critChance'),
    critDamage: at('critDamage'),
    infinite: at('infinite'),
    ultimate: at('ultimate'),
    attackSpeed: at('attackSpeed'),
  }
}

export const BASE_ATTACK = 10

/** id 로 `STATS` 의 스탯을 찾는다. 없으면 설정 오류라 바로 던진다 */
function statById(id: string): StatSpec {
  const found = STATS.find((stat) => stat.id === id)
  if (found === undefined) throw new Error(`STATS 에 '${id}' 이 없음`)
  return found
}

const ATTACK_STAT = statById('attack')
const AMPLIFY_STAT = statById('amplify')
const CRIT_CHANCE_STAT = statById('critChance')
const CRIT_DAMAGE_STAT = statById('critDamage')
const PIERCE_STAT = statById('ultimate')
const ATTACK_SPEED_STAT = statById('attackSpeed')
const INFINITE_STAT = statById('infinite')
if (INFINITE_STAT.tiers !== undefined) throw new Error("'infinite' 은 티어 없는 스탯이어야 함")
/** 무한 공격력 한 레벨이 곱하는 배율 */
const INFINITE_STEP = INFINITE_STAT.perLevel ?? ONE

/** 강화 전의 공격속도 (초당 공격 횟수) */
export const ATTACK_SPEED_BASE = 1

/** 공격속도(초당 공격 횟수) = 처음 값 + 공격속도 강화 레벨 × 레벨당 증가량 */
export function attackSpeedOf(l: Levels): number {
  return ATTACK_SPEED_BASE + toNumber(bonusOf(ATTACK_SPEED_STAT, l.attackSpeed))
}

/** 공격 한 번에서 다음 공격까지의 간격(초): 1 ÷ 공격속도 */
export function attackIntervalSeconds(speed: number): number {
  return 1 / speed
}

/** 관통을 반영해 올린다: 값 ^ (1 + 관통 지수). 관통 지수는 티어마다 올린 레벨 × 레벨당 지수를 모두 더한 값이다(`bonusOf`) */
function pierced(value: Big, l: Levels): Big {
  const exponent = 1 + toNumber(bonusOf(PIERCE_STAT, l.ultimate))
  // 지수가 1 이면 거듭제곱 계산의 미세한 오차 없이 값을 그대로 쓴다
  return exponent === 1 ? value : power(value, exponent)
}

/**
 * 공격력(치명타가 없을 때의 한 타) = ((10 + 강화) × (1 + 증폭 ÷ 100)) ^ (1 + 관통 지수) × 무한. 크기는 모두 `config.ts` 의 `perLevel` 에서 온다.
 * - 강화: 티어마다 올린 레벨 × 레벨당 공격력을 더한 값(`bonusOf`)
 * - 증폭: 티어마다 올린 레벨 × 레벨당 %를 모두 더한 값(`bonusOf`)
 * - 관통 지수: 0 이면 강화 × 증폭 그대로다(`pierced`)
 * - 무한: `레벨당 배율 ^ 레벨`. 지수 밖에서 곱한다
 * 치명타가 들어가면 증폭 다음(지수 안)에 치명타 배율이 곱해진다(`critStatsOf`).
 * 거듭제곱은 반복해서 곱하지 않고 공식 한 번으로 구한다.
 */
export function attackOf(l: Levels): Big {
  const flat = add(fromNumber(BASE_ATTACK), bonusOf(ATTACK_STAT, l.attack))
  const amplify = divide(add(fromNumber(100), bonusOf(AMPLIFY_STAT, l.amplify)), fromNumber(100))
  return multiply(pierced(multiply(flat, amplify), l), power(INFINITE_STEP, l.infinite))
}

/** 강화 전의 치명타 피해 (%) */
export const CRIT_DAMAGE_BASE_PERCENT = 150

/** 치명타 확률(1000분율, 1 이 0.1%). 티어마다 올린 %를 더한 값이고 100%(1000)를 넘을 수 있다 */
export function critChancePermille(l: Levels): number {
  // 레벨당 값이 0.1% 단위라서, 큰 수 계산의 미세한 오차는 반올림으로 없앤다
  return Math.round(toNumber(bonusOf(CRIT_CHANCE_STAT, l.critChance)) * 10)
}

/** 치명타 피해(%). 기본 150% 에 티어마다 올린 %를 더한다 */
export function critDamagePercentOf(l: Levels): Big {
  return add(fromNumber(CRIT_DAMAGE_BASE_PERCENT), bonusOf(CRIT_DAMAGE_STAT, l.critDamage))
}

/** 한 타를 계산하는 능력치 */
export interface CritStats {
  attack: Big
  /** 치명타 확률(1000분율) */
  chancePermille: number
  /** 치명타 한 번이 한 타의 피해에 곱하는 배율 */
  multiplier: Big
}

/**
 * 레벨에서 한 타를 계산하는 능력치를 구한다.
 * 치명타가 n 번인 한 타는 `((10 + 강화) × (1 + 증폭 ÷ 100) × 치명타 배율^n) ^ (1 + 관통 지수) × 무한` 이고,
 * 이것은 `공격력 × (치명타 배율 ^ (1 + 관통 지수))^n` 과 같다. 그래서 치명타 한 번의 배율에 관통을 반영해서 돌려준다.
 */
export function critStatsOf(l: Levels): CritStats {
  const damageRatio = divide(critDamagePercentOf(l), fromNumber(100))
  return {
    attack: attackOf(l),
    chancePermille: critChancePermille(l),
    multiplier: pierced(damageRatio, l),
  }
}

/** 확률 1000분율을 확정 치명타 횟수(1000 마다 1번)와 한 번 더 들어갈 확률(1000분율, 0 이상 1000 미만)로 나눈다 */
function splitChance(permille: number): { sure: number; extra: number } {
  const sure = Math.floor(permille / 1000)
  return { sure, extra: permille - sure * 1000 }
}

/**
 * 한 타의 기대 피해 = 공격력 × 배율^확정 × (1 + 한 번 더 확률 × (배율 − 1)).
 * 확률이 100% 이하면 확정 0번이라 공격력 × (1 + 확률 × (배율 − 1)) 과 같다.
 */
export function expectedDamage(stats: CritStats): Big {
  const { sure, extra } = splitChance(stats.chancePermille)
  const guaranteed = power(stats.multiplier, sure)
  const more = add(ONE, multiply(fromNumber(extra / 1000), subtract(stats.multiplier, ONE)))
  return multiply(multiply(stats.attack, guaranteed), more)
}

export function expectedDamageOf(l: Levels): Big {
  return expectedDamage(critStatsOf(l))
}

/** 전투력 = 한 타의 기대 피해 × 공격속도(초당 공격 횟수). 1초 동안 주는 피해의 기댓값이다 */
export function combatPowerOf(l: Levels): Big {
  return multiply(expectedDamageOf(l), fromNumber(attackSpeedOf(l)))
}

export interface Hit {
  damage: Big
  /** 이번 타에 들어간 치명타 횟수 (0 이면 치명타 아님) */
  crits: number
}

/**
 * 한 타. `rng()` 는 0 이상 1 미만의 난수이고 한 타에 한 번만 쓴다.
 * 확률 c(1000분율)에서 `floor(c ÷ 1000)` 번은 확정 치명타이고,
 * 나머지 확률로 한 번 더 들어간다(`rng() × 1000 < 나머지`). 치명타가 n 번이면 피해는
 * 공격력 × `stats.multiplier`^n 이다.
 */
export function rollDamage(stats: CritStats, rng: () => number): Hit {
  const { sure, extra } = splitChance(stats.chancePermille)
  const crits = sure + (rng() * 1000 < extra ? 1 : 0)
  if (crits === 0) return { damage: stats.attack, crits }
  return { damage: multiply(stats.attack, power(stats.multiplier, crits)), crits }
}

export function rollHit(l: Levels, rng: () => number): Hit {
  return rollDamage(critStatsOf(l), rng)
}
