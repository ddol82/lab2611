import { fromParts, type Big } from './bigNumber.ts'
import { localCost, startAfter } from './upgrade.ts'

/** 비용과 효과를 정하는 값. 한 스탯이거나(티어가 없을 때) 티어 하나의 것 */
export interface Pricing {
  /** 레벨 하나당 효과 설명 (화면에 보여 줌) */
  effect: string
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

/** 티어 하나: 같은 스탯이 티어마다 이름 앞말, 효과, 비용 곡선이 달라진다. 앞 티어를 최대 레벨까지 올리면 다음 티어가 열리고 그 레벨은 0 부터 시작한다 */
export interface TierSpec extends Pricing {
  /** 스탯 이름 앞에 붙는 말 (예: `초급` → `초급 공격력 강화`) */
  prefix: string
  /** 이 티어에서 올릴 수 있는 레벨 수 (티어마다 처음부터 센다) */
  maxLevel: number
  /**
   * 이 티어의 레벨 하나가 올리는 효과의 크기(스탯마다 뜻이 다르다: 공격력 강화는 고정 공격력, 공격속도 강화는 공격속도 계수).
   * 큰 수라서 일반 정수의 한계를 넘는 값도 적는다. 공격속도 계수는 정수여야 한다
   */
  perLevel: Big
}

interface StatBase {
  id: string
  name: string
}

/** 티어가 없는 스탯 */
export interface PlainStat extends StatBase, Pricing {
  tiers?: undefined
}

/**
 * 티어가 있는 스탯: 앞 티어를 최대 레벨까지 올리면 다음 티어가 열리고, 화면에 보이는 레벨은 티어마다 0 부터 다시 센다(초급 0~1000, 중급 0~2000, …).
 * 비용과 효과는 티어마다 `tiers` 에서 정하고, 화면에는 티어 별 줄과 왼쪽 띠(`tiers.ts`)가 생긴다.
 * 저장하는 레벨(`levels`)은 구현상 티어를 이어 붙인 한 숫자(초급 0~1000 다음이 중급 1000~3000)이고, 티어별 레벨은 `segmentOf` 로 구한다.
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
  return { id, name, tiers: [first, ...rest] }
}

/** 한 번에 올릴 수 있는 단계 수의 선택지. 화면 위쪽에서 하나를 골라 두면 강화 버튼이 그만큼 올린다 */
export const AMOUNTS = [1, 10, 100, 1000, 10000, 100000] as const
export type Amount = (typeof AMOUNTS)[number]
/** 처음 선택돼 있는 배율 */
export const DEFAULT_AMOUNT: Amount = 1

/**
 * 이번 실험의 스탯. id 는 combat.ts 의 `Levels` 키와 맞춰야 하고, 화면에는 이 순서로 나온다.
 * 크기 영역이 서로 다르게 보이도록 기본비용과 비율을 다르게 잡았다.
 */
export const STATS: readonly StatSpec[] = [
  tieredStat('attack', '공격력 강화', [
    {
      prefix: '초급',
      effect: '공격력 +1',
      baseCost: fromParts(10),
      ratio: 1.01,
      costAdd: 5,
      maxLevel: 1000,
      perLevel: fromParts(1),
    },
    {
      prefix: '중급',
      effect: '공격력 +20',
      ratio: 1.02,
      maxLevel: 1200,
      perLevel: fromParts(20),
    },
    {
      prefix: '상급',
      effect: '공격력 +400',
      ratio: 1.028,
      maxLevel: 1400,
      perLevel: fromParts(400),
    },
    {
      prefix: '숙련',
      effect: '공격력 +8.00A',
      ratio: 1.035,
      maxLevel: 1600,
      perLevel: fromParts(8, 1), // 8.00A
    },
    {
      prefix: '정예',
      effect: '공격력 +160.00A',
      ratio: 1.041,
      maxLevel: 1800,
      perLevel: fromParts(160, 1), // 160.00A
    },
    {
      prefix: '달인',
      effect: '공격력 +3.20B',
      ratio: 1.047,
      maxLevel: 2000,
      perLevel: fromParts(3.2, 2), // 3.20B
    },
    {
      prefix: '영웅',
      effect: '공격력 +128.00B',
      ratio: 1.051,
      maxLevel: 3000,
      perLevel: fromParts(128, 2), // 128.00B
    },
    {
      prefix: '전설',
      effect: '공격력 +51.20C',
      ratio: 1.053,
      maxLevel: 4000,
      perLevel: fromParts(51.2, 3), // 51.20C
    },
    {
      prefix: '신화',
      effect: '공격력 +2.04D',
      ratio: 1.055,
      maxLevel: 5000,
      perLevel: fromParts(2.048, 4), // 2.04D
    },
    {
      prefix: '태고',
      effect: '공격력 +1.63E',
      ratio: 1.056,
      maxLevel: 10000,
      perLevel: fromParts(1.6384, 5), // 1.63E
    },
    {
      prefix: '초월',
      effect: '공격력 +1.31F',
      ratio: 1.06,
      maxLevel: 100000,
      perLevel: fromParts(1.31072, 6), // 1.31F
    },
  ]),
  {
    id: 'amplify',
    name: '공격력 증폭',
    effect: '공격력 +1%',
    baseCost: fromParts(1, 1), // 1.00A
    ratio: 1.3,
    maxLevel: 10000,
  },
  {
    id: 'critChance',
    name: '치명타 확률 강화',
    effect: '치명타 확률 +0.1%',
    baseCost: fromParts(1, 3), // 1.00C
    ratio: 2,
    maxLevel: 10000,
  },
  {
    id: 'critDamage',
    name: '치명타 피해 강화',
    effect: '치명타 피해 +0.1%',
    baseCost: fromParts(1, 2), // 1.00B
    ratio: 1.7,
    maxLevel: 10000,
  },
  {
    id: 'ultimate',
    name: '관통 강화',
    effect: '공격력 ×1.1',
    baseCost: fromParts(1, 5), // 1.00E
    ratio: 1.7,
    maxLevel: 100000,
  },
  // 공격속도 강화(임시 값: 티어마다 나중에 조절): 티어 N 은 레벨당 공격속도 계수 +N, 1000레벨. 처음 비용은 100, 티어 I 은 ×1.02 + 50, 이후 ×1.02
  tieredStat('attackSpeed', '공격속도 강화', [
    {
      prefix: '초급',
      effect: '공격속도 계수 +1',
      baseCost: fromParts(100),
      ratio: 1.02,
      costAdd: 50,
      maxLevel: 1000,
      perLevel: fromParts(1),
    },
    {
      prefix: '중급',
      effect: '공격속도 계수 +2',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(2),
    },
    {
      prefix: '상급',
      effect: '공격속도 계수 +3',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(3),
    },
    {
      prefix: '숙련',
      effect: '공격속도 계수 +4',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(4),
    },
    {
      prefix: '정예',
      effect: '공격속도 계수 +5',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(5),
    },
    {
      prefix: '달인',
      effect: '공격속도 계수 +6',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(6),
    },
    {
      prefix: '영웅',
      effect: '공격속도 계수 +7',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(7),
    },
    {
      prefix: '전설',
      effect: '공격속도 계수 +8',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(8),
    },
    {
      prefix: '신화',
      effect: '공격속도 계수 +9',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(9),
    },
    {
      prefix: '태고',
      effect: '공격속도 계수 +10',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(10),
    },
    {
      prefix: '초월',
      effect: '공격속도 계수 +11',
      ratio: 1.02,
      maxLevel: 1000,
      perLevel: fromParts(11),
    },
  ]),
  {
    id: 'infinite',
    name: '무한 공격력',
    effect: '공격력 +1, 공격력 +1%, 공격력 ×1.003',
    baseCost: fromParts(1, 703), // 1.00AAA
    ratio: 1.15,
  },
]
