import { fromNumber, multiply, power, type Big } from './bigNumber.ts'
import { STATS } from './config.ts'

/** 스탯 레벨을 id 로 묶은 것. 키는 `STATS` 의 id 와 같다 */
export interface Levels {
  attack: number
  amplify: number
  critChance: number
  critDamage: number
  infinite: number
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
  }
}

export const BASE_ATTACK = 10

/** 무한 공격력 한 레벨마다 공격력에 곱해지는 비율 */
export const INFINITE_GROWTH = 1.003

/**
 * 공격력 = (10 + 강화) × (1 + 증폭 ÷ 1000) × 1.003^무한.
 * 앞의 두 항은 정수에서 한 번만 나누고, 무한 공격력은 반복해서 곱하지 않고 거듭제곱 공식 한 번으로 구한다.
 */
export function attackOf(l: Levels): Big {
  const plain = multiply(fromNumber(BASE_ATTACK + l.attack), fromNumber((1000 + l.amplify) / 1000))
  return multiply(plain, power(fromNumber(INFINITE_GROWTH), l.infinite))
}

/** 치명타 확률(1000분율). 레벨 하나가 0.1% */
export function critChancePermille(l: Levels): number {
  return l.critChance
}

/** 치명타 배율(1000분율). 기본 150% 에 레벨 하나가 0.1% */
export function critMultiplierPermille(l: Levels): number {
  return 1500 + l.critDamage
}

/** 한 타의 기대 피해 = 공격력 × (1 + 확률 × (배율 − 1)) */
export function expectedDamageOf(l: Levels): Big {
  const chance = critChancePermille(l) / 1000
  const multiplier = critMultiplierPermille(l) / 1000
  return multiply(attackOf(l), fromNumber(1 + chance * (multiplier - 1)))
}

export interface Hit {
  damage: Big
  crit: boolean
}

/**
 * 한 타. `rng()` 는 0 이상 1 미만의 난수이고 `rng() × 1000 < 치명타 확률 레벨` 이면 치명타다.
 * 치명타 피해는 증폭이 적용된 최종 공격력 × 치명타 배율.
 */
export function rollHit(l: Levels, rng: () => number): Hit {
  const attack = attackOf(l)
  const crit = rng() * 1000 < critChancePermille(l)
  if (!crit) return { damage: attack, crit }
  return { damage: multiply(attack, fromNumber(critMultiplierPermille(l) / 1000)), crit }
}
