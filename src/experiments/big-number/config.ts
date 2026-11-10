import { fromParts, type Big } from './bigNumber.ts'

export interface StatSpec {
  id: string
  name: string
  /** 레벨 0 에서 한 단계 올리는 비용 */
  baseCost: Big
  /** 한 단계 오를 때마다 비용에 곱해지는 비율 (1보다 큼) */
  ratio: number
}

/** 한 번에 올릴 수 있는 단계 수의 선택지. 화면 위쪽에서 하나를 골라 두면 강화 버튼이 그만큼 올린다 */
export const AMOUNTS = [1, 10, 100, 1000, 10000] as const
export type Amount = (typeof AMOUNTS)[number]
/** 처음 선택돼 있는 배율 */
export const DEFAULT_AMOUNT: Amount = 1

/** 이번 실험의 스탯. 크기 영역이 서로 다르게 보이도록 기본비용과 비율을 다르게 잡았다 */
export const STATS: readonly StatSpec[] = [
  { id: 'attack', name: '공격력', baseCost: fromParts(10), ratio: 1.15 },
  { id: 'defense', name: '방어력', baseCost: fromParts(1, 1), ratio: 1.5 }, // 1.00A
  { id: 'health', name: '체력', baseCost: fromParts(1, 2), ratio: 2 }, // 1.00B
]
