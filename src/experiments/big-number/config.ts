import { fromParts, type Big } from './bigNumber.ts'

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
  /** 이 티어의 레벨 하나가 올리는 공격력(고정값). `공격력 강화` 계열만 쓴다 */
  power: number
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
  {
    id: 'attack',
    name: '공격력 강화',
    // 티어가 오를 때의 처음 비용: 앞 티어 마지막 단계(맨 끝 레벨 직전) 비용의 가수에 자리를 하나 더하고(0 을 붙임) 값을 내려 1·10·100 으로 맞춘다
    tiers: [
      {
        prefix: '초급',
        effect: '공격력 +1',
        baseCost: fromParts(10),
        ratio: 1.01,
        costAdd: 10,
        maxLevel: 1000,
        power: 1,
      },
      {
        prefix: '중급',
        effect: '공격력 +2',
        baseCost: fromParts(100, 2), // 100.00B: 초급 마지막 단계 20.95B → 209.5B → 100B
        ratio: 1.012,
        maxLevel: 1000,
        power: 2,
      },
      {
        prefix: '상급',
        effect: '공격력 +4',
        baseCost: fromParts(100, 4), // 100.00D: 중급 마지막 단계 14.97D → 149.7D → 100D
        ratio: 1.014,
        maxLevel: 2000,
        power: 4,
      },
      {
        prefix: '숙련',
        effect: '공격력 +10',
        baseCost: fromParts(1, 9), // 1.00I: 상급 마지막 단계 117.45H → 1174.5H → 1000H
        ratio: 1.016,
        maxLevel: 3000,
        power: 10,
      },
      {
        prefix: '정예',
        effect: '공격력 +25',
        baseCost: fromParts(1, 16), // 1.00P: 숙련 마지막 단계 472.31O → 4723.1O → 1000O
        ratio: 1.018,
        maxLevel: 5000,
        power: 25,
      },
      {
        prefix: '달인',
        effect: '공격력 +60',
        baseCost: fromParts(1, 29), // 1.00AC: 정예 마지막 단계 538.44AB → 5384.4AB → 1000AB
        ratio: 1.019,
        maxLevel: 8000,
        power: 60,
      },
      {
        prefix: '영웅',
        effect: '공격력 +150',
        baseCost: fromParts(1, 51), // 1.00AY: 달인 마지막 단계 242.82AX → 2428.2AX → 1000AX
        ratio: 1.02,
        maxLevel: 13000,
        power: 150,
      },
      {
        prefix: '전설',
        effect: '공격력 +500',
        baseCost: fromParts(10, 88), // 10.00CJ: 영웅 마지막 단계 6.21CJ → 62.1CJ → 10CJ
        ratio: 1.021,
        maxLevel: 21000,
        power: 500,
      },
      {
        prefix: '신화',
        effect: '공격력 +2200',
        baseCost: fromParts(100, 151), // 100.00EU: 전설 마지막 단계 34.00EU → 340.0EU → 100EU
        ratio: 1.022,
        maxLevel: 34000,
        power: 2200,
      },
      {
        prefix: '태고',
        effect: '공격력 +9000',
        baseCost: fromParts(1, 259), // 1.00IY: 신화 마지막 단계 209.41IX → 2094.1IX → 1000IX
        ratio: 1.024,
        maxLevel: 55000,
        power: 9000,
      },
      {
        prefix: '초월',
        effect: '공격력 +50000',
        baseCost: fromParts(1, 448), // 1.00QF: 태고 마지막 단계 307.12QE → 3071.2QE → 1000QE
        ratio: 1.027,
        maxLevel: 100000,
        power: 50000,
      },
    ],
  },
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
  {
    id: 'infinite',
    name: '무한 공격력',
    effect: '공격력 +1, 공격력 +1%, 공격력 ×1.003',
    baseCost: fromParts(1, 703), // 1.00AAA
    ratio: 1.15,
  },
]
