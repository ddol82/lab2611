import { add, fromNumber, multiply, power, toNumber, type Big } from './bigNumber.ts'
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
const ATTACK_SPEED_STAT = statById('attackSpeed')

/** 공격속도 계수의 처음 값 (공격속도 강화 레벨 0) */
export const ATTACK_SPEED_BASE = 1
/** 공격 간격(초) = 이 값 ÷ (이 값 + 공격속도 계수) */
export const ATTACK_INTERVAL_NUMERATOR = 4000

/** 공격속도 계수 = 처음 값 + 공격속도 강화가 티어마다 올린 계수의 합. 계수는 정수라서 큰 수 계산의 미세한 오차는 반올림으로 없앤다 */
export function attackSpeedCoefOf(l: Levels): number {
  return ATTACK_SPEED_BASE + Math.round(toNumber(bonusOf(ATTACK_SPEED_STAT, l.attackSpeed)))
}

/** 공격 한 번에서 다음 공격까지의 간격(초): 4000 ÷ (4000 + 공격속도 계수). 계수가 클수록 짧다 */
export function attackIntervalSeconds(coef: number): number {
  return ATTACK_INTERVAL_NUMERATOR / (ATTACK_INTERVAL_NUMERATOR + coef)
}

/** 무한 공격력 한 레벨마다 공격력에 곱해지는 비율 */
export const INFINITE_GROWTH = 1.003
/** 궁극 공격력 강화 한 레벨마다 공격력에 곱해지는 비율 */
export const ULTIMATE_GROWTH = 1.1

/**
 * 공격력 = (10 + 강화 + 무한) × (1 + (증폭 + 무한) ÷ 100) × 1.003^무한 × 1.1^궁극.
 * 강화는 티어마다 올린 레벨 × 티어의 레벨당 공격력(`config.ts` 의 `perLevel`)을 더한 값이다(`bonusOf`).
 * 무한 공격력은 +1, +1%(증폭과 더해짐), ×1.003 이 한 레벨에 한꺼번에 들어간다.
 * 앞의 두 항은 정수에서 한 번만 나누고, 거듭제곱은 반복해서 곱하지 않고 공식 한 번으로 구한다.
 */
export function attackOf(l: Levels): Big {
  const flat = add(fromNumber(BASE_ATTACK + l.infinite), bonusOf(ATTACK_STAT, l.attack))
  const amplify = fromNumber((100 + l.amplify + l.infinite) / 100)
  const infinite = power(fromNumber(INFINITE_GROWTH), l.infinite)
  const ultimate = power(fromNumber(ULTIMATE_GROWTH), l.ultimate)
  return multiply(multiply(multiply(flat, amplify), infinite), ultimate)
}

/** 치명타 확률(1000분율). 레벨 하나가 0.1% 이고 100%(1000)를 넘을 수 있다 */
export function critChancePermille(l: Levels): number {
  return l.critChance
}

/** 치명타 배율(1000분율). 기본 150% 에 레벨 하나가 0.1% */
export function critMultiplierPermille(l: Levels): number {
  return 1500 + l.critDamage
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
export function expectedDamageOf(l: Levels): Big {
  const { sure, extra } = splitChance(critChancePermille(l))
  const multiplier = critMultiplierPermille(l) / 1000
  const guaranteed = power(fromNumber(multiplier), sure)
  const more = fromNumber(1 + (extra / 1000) * (multiplier - 1))
  return multiply(multiply(attackOf(l), guaranteed), more)
}

export interface Hit {
  damage: Big
  /** 이번 타에 들어간 치명타 횟수 (0 이면 치명타 아님) */
  crits: number
}

/**
 * 한 타. `rng()` 는 0 이상 1 미만의 난수이고 한 타에 한 번만 쓴다.
 * 확률 레벨 c(1000분율)에서 `floor(c ÷ 1000)` 번은 확정 치명타이고,
 * 나머지 확률로 한 번 더 들어간다(`rng() × 1000 < 나머지`). 치명타가 n 번이면 피해는
 * 증폭이 적용된 최종 공격력 × 치명타 배율^n 이다.
 */
export function rollHit(l: Levels, rng: () => number): Hit {
  const attack = attackOf(l)
  const { sure, extra } = splitChance(critChancePermille(l))
  const crits = sure + (rng() * 1000 < extra ? 1 : 0)
  if (crits === 0) return { damage: attack, crits }
  return {
    damage: multiply(attack, power(fromNumber(critMultiplierPermille(l) / 1000), crits)),
    crits,
  }
}
