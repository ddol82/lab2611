import { fromParts, type Big } from './bigNumber.ts'
import { localCost, startAfter } from './upgrade.ts'

/**
 * 레벨당 효과의 종류. 화면의 효과 글자(`effectText`)와 계산 방식이 여기에 맞는다.
 * - add: 더하는 값 (`공격력 +20`)
 * - percent: 더하는 퍼센트 (`공격력 +1%`)
 * - multiply: 레벨마다 곱하는 배율 (`공격력 ×1.007`)
 * - exponent: 더하는 지수 (`공격력 지수 +0.001`). 모두 더한 값 p 로 `(강화 × 증폭) ^ (1 + p)` 를 구한다
 */
export type EffectKind = 'add' | 'percent' | 'multiply' | 'exponent'

/** 스탯의 효과. 크기는 스탯(티어)의 `perLevel` 이고, 화면의 글자는 여기의 이름과 종류로 만든다 */
export interface Effect {
  label: string
  kind: EffectKind
}

/** 비용을 정하는 값. 한 스탯이거나(티어가 없을 때) 티어 하나의 것 */
export interface Pricing {
  /** 레벨 0 에서 한 단계 올리는 비용 */
  baseCost: Big
  /** 한 단계 오를 때마다 비용에 곱해지는 비율 (1보다 큼) */
  ratio: number
  /**
   * 곱한 뒤에 더하는 값. 있으면 비용이 `다음 = 이전 × 비율 + costAdd` 로 오른다(생략하면 0 이라 `기본 × 비율^레벨`).
   * 닫힌 식으로 쓰면 (기본 + costAdd ÷ (비율 − 1)) × 비율^레벨 − costAdd ÷ (비율 − 1)
   */
  costAdd?: number
  /** 올릴 수 있는 최대 레벨. 없으면 비용이 한계에 닿는 레벨까지 */
  maxLevel?: number
}

/** 티어 하나: 같은 스탯이 티어마다 이름 앞말, 레벨당 효과, 비용 곡선이 달라진다. 앞 티어를 최대 레벨까지 올리면 다음 티어가 열리고 그 레벨은 0 부터 시작한다 */
export interface TierSpec extends Pricing {
  /** 스탯 이름 앞에 붙는 말 (예: `초급` → `초급 공격력 강화`) */
  prefix: string
  /** 이 티어에서 올릴 수 있는 레벨 수 (티어마다 처음부터 센다) */
  maxLevel: number
  /**
   * 이 티어의 레벨 하나가 올리는 효과의 크기. 뜻은 스탯의 효과 종류를 따른다(더하는 값, 퍼센트, 곱하는 배율, 지수).
   * 큰 수라서 일반 정수의 한계를 넘는 값도 적는다
   */
  perLevel: Big
}

interface StatBase {
  id: string
  name: string
  effect: Effect
}

/** 티어가 없는 스탯 */
export interface PlainStat extends StatBase, Pricing {
  /** 레벨 하나가 올리는 효과의 크기. 뜻은 효과 종류를 따른다. 생략하면 1 이다 */
  perLevel?: Big
  /** 이 스탯이 대신 나오는 스탯의 id. 평소에는 숨고, 그 스탯이 최대 레벨이 되면 그 자리에 나온다(`visibleStats`) */
  replaces?: string
  /** 티어는 없지만 정해진 티어의 띠와 별(`tiers.ts`)을 보여 줄 때의 티어 번호 */
  fixedTier?: number
  tiers?: undefined
}

/**
 * 티어가 있는 스탯: 앞 티어를 최대 레벨까지 올리면 다음 티어가 열리고, 화면에 보이는 레벨은 티어마다 0 부터 그 티어의 최대 레벨까지 다시 센다.
 * 비용과 효과는 티어마다 `tiers` 에서 정하고, 화면에는 티어 별 줄과 왼쪽 띠(`tiers.ts`)가 생긴다.
 * 저장하는 레벨(`levels`)은 구현상 티어를 이어 붙인 한 숫자(초급 구간 다음에 중급 구간이 이어진다)이고, 티어별 레벨은 `segmentOf` 로 구한다.
 */
export interface TieredStat extends StatBase {
  tiers: readonly [TierSpec, ...TierSpec[]]
}

export type StatSpec = PlainStat | TieredStat

/** 티어 입력: 처음 비용(`baseCost`)은 첫 티어만 꼭 적고, 나머지는 생략하면 규칙으로 정해진다(적으면 그 값을 쓴다) */
export type TierInput = Omit<TierSpec, 'baseCost'> & { baseCost?: Big }

/**
 * 티어가 있는 스탯을 만든다. 처음 비용(`baseCost`)을 생략한 티어는 앞 티어 마지막 단계(맨 끝 레벨 직전)의 비용에서 `startAfter` 규칙으로 정한다:
 * 가수에 자리를 하나 더하고 1·10·100 으로 맞춘다. 티어에 `baseCost` 를 적으면 그 값이 쓰이고, 그다음 티어부터는 그 티어에서 이어서 계산한다.
 * 앞 티어의 배율이나 최대 레벨을 바꾸면 뒤 티어의 처음 비용도 따라 바뀐다.
 */
export function tieredStat(
  id: string,
  name: string,
  effect: Effect,
  inputs: readonly [TierInput & { baseCost: Big }, ...TierInput[]],
): TieredStat {
  const tiers: TierSpec[] = []
  for (const input of inputs) {
    const previous = tiers[tiers.length - 1]
    if (previous === undefined && input.baseCost === undefined) {
      throw new Error(`${name}: 첫 티어(${input.prefix})에는 처음 비용(baseCost)이 필요함`)
    }
    const baseCost =
      input.baseCost ??
      startAfter(localCost(previous as TierSpec, (previous as TierSpec).maxLevel - 1))
    tiers.push({ ...input, baseCost })
  }
  const [first, ...rest] = tiers
  if (first === undefined) throw new Error(`${name}: 티어가 하나도 없음`)
  return { id, name, effect, tiers: [first, ...rest] }
}

/** MAX 배율: 재화로 살 수 있는 만큼 전부. 요청 단계 수를 가장 큰 안전한 정수로 두면, 재화·티어 끝·레벨 상한 중 먼저 닿는 곳까지만 산다 */
export const MAX_AMOUNT = Number.MAX_SAFE_INTEGER

/** 한 번에 올릴 수 있는 단계 수의 선택지. 화면 위쪽에서 하나를 골라 두면 강화 버튼이 그만큼 올린다 */
export const AMOUNTS = [1, 10, 100, 1000, MAX_AMOUNT] as const
export type Amount = (typeof AMOUNTS)[number]
/** 처음 선택돼 있는 배율 */
export const DEFAULT_AMOUNT: Amount = 1

/**
 * 이번 실험의 스탯. id 는 combat.ts 의 `Levels` 키와 맞춰야 하고, 화면에는 이 순서로 나온다.
 * 크기 영역이 서로 다르게 보이도록 기본비용과 비율을 다르게 잡았다.
 */
export const STATS: readonly StatSpec[] = [
  tieredStat('attack', '공격력 강화', { label: '공격력', kind: 'add' }, [
    {
      prefix: '초급',
      baseCost: fromParts(10),
      ratio: 1.01,
      costAdd: 5,
      maxLevel: 1000,
      perLevel: fromParts(1),
    },
    {
      prefix: '중급',
      ratio: 1.02,
      maxLevel: 1200,
      perLevel: fromParts(20),
    },
    {
      prefix: '상급',
      ratio: 1.029,
      maxLevel: 1400,
      perLevel: fromParts(400),
    },
    {
      prefix: '숙련',
      ratio: 1.037,
      maxLevel: 1600,
      perLevel: fromParts(8, 1), // 8.00A
    },
    {
      prefix: '정예',
      ratio: 1.044,
      maxLevel: 1800,
      perLevel: fromParts(160, 1), // 160.00A
    },
    {
      prefix: '달인',
      ratio: 1.05,
      maxLevel: 2000,
      perLevel: fromParts(3.2, 2), // 3.20B
    },
    {
      prefix: '영웅',
      ratio: 1.055,
      maxLevel: 2200,
      perLevel: fromParts(128, 2), // 128.00B
    },
    {
      prefix: '전설',
      ratio: 1.058,
      maxLevel: 2400,
      perLevel: fromParts(51.2, 3), // 51.20C
    },
    {
      prefix: '신화',
      ratio: 1.061,
      maxLevel: 2600,
      perLevel: fromParts(2.048, 4), // 2.04D
    },
    {
      prefix: '태고',
      ratio: 1.063,
      maxLevel: 2800,
      perLevel: fromParts(163.84, 4), // 163.84D
    },
  ]),
  // 공격력 증폭(임시 값: 티어마다 조절): 레벨당 perLevel %. 모든 티어의 %를 더해서 공격력에 곱한다
  tieredStat('amplify', '공격력 증폭', { label: '공격력', kind: 'percent' }, [
    {
      prefix: '초급',
      baseCost: fromParts(100),
      ratio: 1.05,
      maxLevel: 1000,
      perLevel: fromParts(10),
    },
    {
      prefix: '중급',
      ratio: 1.06,
      maxLevel: 1000,
      perLevel: fromParts(20),
    },
    {
      prefix: '상급',
      ratio: 1.07,
      maxLevel: 1000,
      perLevel: fromParts(40),
    },
    {
      prefix: '숙련',
      ratio: 1.08,
      maxLevel: 1000,
      perLevel: fromParts(80),
    },
    {
      prefix: '정예',
      ratio: 1.09,
      maxLevel: 1000,
      perLevel: fromParts(16, 1),
    },
    {
      prefix: '달인',
      ratio: 1.1,
      maxLevel: 1000,
      perLevel: fromParts(320, 1),
    },
    {
      prefix: '영웅',
      ratio: 1.12,
      maxLevel: 1000,
      perLevel: fromParts(64, 2),
    },
    {
      prefix: '전설',
      ratio: 1.14,
      maxLevel: 1000,
      perLevel: fromParts(12.8, 3),
    },
    {
      prefix: '신화',
      ratio: 1.16,
      maxLevel: 1000,
      perLevel: fromParts(25.6, 4),
    },
    {
      prefix: '태고',
      ratio: 1.18,
      maxLevel: 1000,
      perLevel: fromParts(512, 5),
    },
    {
      prefix: '초월',
      ratio: 1.2,
      maxLevel: 1000,
      perLevel: fromParts(10.24, 7),
    },
  ]),
  // 치명타 확률 강화(임시 값): 레벨당 perLevel %. 0.1% 단위로 적는다
  tieredStat('critChance', '치명타 확률 강화', { label: '치명타 확률', kind: 'percent' }, [
    {
      prefix: '초급',
      baseCost: fromParts(1, 3), // 1.00C
      ratio: 1.5,
      maxLevel: 100,
      perLevel: fromParts(1),
    },
    {
      prefix: '중급',
      ratio: 1.55,
      maxLevel: 100,
      perLevel: fromParts(1),
    },
    {
      prefix: '상급',
      ratio: 1.6,
      maxLevel: 100,
      perLevel: fromParts(1),
    },
    {
      prefix: '숙련',
      ratio: 1.62,
      maxLevel: 200,
      perLevel: fromParts(0.5),
    },
    {
      prefix: '정예',
      ratio: 1.64,
      maxLevel: 200,
      perLevel: fromParts(0.5),
    },
    {
      prefix: '달인',
      ratio: 1.66,
      maxLevel: 200,
      perLevel: fromParts(0.5),
    },
    {
      prefix: '영웅',
      ratio: 1.69,
      maxLevel: 250,
      perLevel: fromParts(0.4),
    },
    {
      prefix: '전설',
      ratio: 1.72,
      maxLevel: 250,
      perLevel: fromParts(0.4),
    },
    {
      prefix: '신화',
      ratio: 1.76,
      maxLevel: 250,
      perLevel: fromParts(0.4),
    },
    {
      prefix: '태고',
      ratio: 1.81,
      maxLevel: 500,
      perLevel: fromParts(0.2),
    },
    {
      prefix: '초월',
      ratio: 1.86,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
  ]),
  // 치명타 피해 강화(임시 값): 레벨당 perLevel %. 기본 150% 에 모든 티어의 %를 더한다
  tieredStat('critDamage', '치명타 피해 강화', { label: '치명타 피해', kind: 'percent' }, [
    {
      prefix: '초급',
      baseCost: fromParts(1, 1), // 1.00A
      ratio: 1.03,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '중급',
      ratio: 1.04,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '상급',
      ratio: 1.05,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '숙련',
      ratio: 1.07,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '정예',
      ratio: 1.09,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '달인',
      ratio: 1.12,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '영웅',
      ratio: 1.15,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '전설',
      ratio: 1.19,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '신화',
      ratio: 1.23,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '태고',
      ratio: 1.26,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
    {
      prefix: '초월',
      ratio: 1.28,
      maxLevel: 1000,
      perLevel: fromParts(0.1),
    },
  ]),
  // 관통 강화(임시 값): perLevel 은 레벨당 공격력 지수의 증가량. 모든 티어의 값을 더한 p 로 (강화 × 증폭) ^ (1 + p) 가 된다
  tieredStat('ultimate', '관통 강화', { label: '공격력 지수', kind: 'exponent' }, [
    {
      prefix: '초급',
      baseCost: fromParts(1, 3), // 1.00C
      ratio: 3.5,
      maxLevel: 10,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '중급',
      ratio: 3.3,
      maxLevel: 20,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '상급',
      ratio: 3.1,
      maxLevel: 40,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '숙련',
      ratio: 2.9,
      maxLevel: 60,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '정예',
      ratio: 2.7,
      maxLevel: 100,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '달인',
      ratio: 2.6,
      maxLevel: 150,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '영웅',
      ratio: 2.6,
      maxLevel: 250,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '전설',
      ratio: 2.7,
      maxLevel: 400,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '신화',
      ratio: 2.8,
      maxLevel: 450,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '태고',
      ratio: 2.9,
      maxLevel: 500,
      perLevel: fromParts(0.001),
    },
    {
      prefix: '초월',
      ratio: 2.95,
      maxLevel: 1000,
      perLevel: fromParts(0.001),
    },
  ]),
  // 공격속도 강화: 레벨당 공격속도(초당 공격 횟수) +0.029 라서 1000레벨에서 30. 비용은 처음 1.00A, 레벨마다 × 1.85
  {
    id: 'attackSpeed',
    name: '공격속도 강화',
    effect: { label: '공격속도', kind: 'add' },
    baseCost: fromParts(1, 1), // 1.00A
    ratio: 1.85,
    maxLevel: 1000,
    perLevel: fromParts(0.029),
  },
  // 무한 공격력: 레벨마다 공격력 × perLevel. 관통과 따로 곱한다. 최대 레벨 없음.
  // 공격력 강화를 모두 올리면 그 자리에 나오고, 티어는 없지만 티어 XI 의 띠와 별을 쓴다
  {
    id: 'infinite',
    name: '무한 공격력',
    effect: { label: '공격력', kind: 'multiply' },
    baseCost: fromParts(1, 131), // 1.00EA
    ratio: 1.15,
    perLevel: fromParts(1.007),
    // 한계 재화(`999.99ZZZZZZZZZZ`)로 레벨 0 에서 MAX 를 눌러 살 수 있는 마지막 레벨. 총비용이 한계에 닿는 레벨은 살 수 없으므로,
    // 한 단계 비용이 한계에 닿는 레벨(비용 공식으로 구한 값)이 아니라 이 값이 최대다. 큰 수의 한계(`UNIT_LETTERS`)를 바꾸면 같이 다시 구한다
    maxLevel: 7_256_293_401_416_415,
    replaces: 'attack',
    fixedTier: 11,
  },
]
