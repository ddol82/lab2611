import type { RoomKind } from './types.ts'

export interface RoomStyle {
  label: string
  emoji: string
  color: string
}

export type SpecialKind = Exclude<RoomKind, 'normal'>

/** 후보 개수 하나와 뽑힐 가중치. 가중치의 합 대비 비율이 확률이다 (20, 80 이면 20%, 80%) */
export interface CountChoice {
  count: number
  weight: number
}

/** min~max 의 모든 개수가 같은 확률인 후보 목록 */
export function uniformChoices(min: number, max: number): CountChoice[] {
  return Array.from({ length: max - min + 1 }, (_, i) => ({ count: min + i, weight: 1 }))
}

/** 시드마다 달라지는 구성: 총 칸 수와 종류별 개수의 후보. 여기 없는 종류는 specials 의 count 로 고정 */
export interface Variation {
  totalCells: CountChoice[]
  specials: Partial<Record<SpecialKind, CountChoice[]>>
}

export interface SpecialRoomSpec {
  kind: SpecialKind
  count: number
  /** false 면 고리(돌아가는 길)에 들어갈 수 없다 */
  allowedInLoop: boolean
  /** true 면 연결이 하나뿐인 막다른 방에만 놓는다. (비밀방이 길 중간에 있으면 안 보일 때 던전이 끊겨 보임) */
  deadEndOnly?: boolean
}

/** 서로 일정 거리 이상 떨어져 있어야 하는 두 종류 (격자 맨해튼 거리) */
export interface SeparationSpec {
  kinds: [Exclude<RoomKind, 'normal'>, Exclude<RoomKind, 'normal'>]
  minDistance: number
}

export interface DungeonConfig {
  size: number
  /** 총 칸 수. variation 이 있으면 시드마다 그 후보 중에서 정해진 값으로 바뀐다(composition.ts) */
  totalCells: number
  /** 종류별 칸 수. variation 에 있는 종류는 시드마다 정해진 값으로 바뀐다 */
  specials: SpecialRoomSpec[]
  /** 시드마다 달라지는 구성. null 이면 totalCells 와 specials 의 count 그대로 쓴다 */
  variation: Variation | null
  separations: SeparationSpec[]
  styles: Record<RoomKind, RoomStyle>
  growth: {
    /** 가장 최근 방을 이어 늘릴 확률. 높을수록 긴 복도 */
    newestBias: number
    /** 이미 있는 방(부모 제외)과 닿는 칸에 새 방을 놓을 확률. 낮을수록 방이 퍼지고, 0 이면 고리와 큰 방이 생기지 않는다 */
    touchChance: number
  }
  loops: { minAttempts: number; maxAttempts: number }
  bigRoom: { side: number; maxCount: number }
  maxRetries: number
}

// 시드마다 정해지는 구성의 후보와 확률.
// 방 개수 20~28칸은 모두 같은 확률, 중간 보스는 0·1개가 반반, 이벤트방은 1개 20%·2개 80%.
export const DUNGEON_VARIATION: Variation = {
  totalCells: uniformChoices(20, 28),
  specials: {
    boss: uniformChoices(0, 1),
    event: [
      { count: 1, weight: 20 },
      { count: 2, weight: 80 },
    ],
  },
}

// 던전 생성의 고정값. 규칙을 바꿀 때는 여기부터 고친다. (같은 시드의 결과가 달라질 수 있음)
// totalCells 와 보스·이벤트의 count 는 variation 이 없을 때 쓰는 값이다. (variation 이 있으면 시드마다 바뀜)
export const DUNGEON_CONFIG: DungeonConfig = {
  size: 8,
  totalCells: 24,
  variation: DUNGEON_VARIATION,
  specials: [
    // 입구와 출구는 던전의 끝자락(막다른 방)에 두고, 아래 separations 로 서로 멀리 떨어뜨린다
    { kind: 'start', count: 1, allowedInLoop: false, deadEndOnly: true },
    { kind: 'end', count: 1, allowedInLoop: false, deadEndOnly: true },
    { kind: 'boss', count: 1, allowedInLoop: false },
    { kind: 'event', count: 2, allowedInLoop: false },
    { kind: 'secret', count: 1, allowedInLoop: false, deadEndOnly: true },
  ],
  separations: [{ kinds: ['start', 'end'], minDistance: 6 }],
  styles: {
    start: { label: '시작방', emoji: '🚪', color: '#2e9e5b' },
    end: { label: '도착방', emoji: '🪜', color: '#d4a017' },
    boss: { label: '중간보스방', emoji: '💀', color: '#8e44ad' },
    event: { label: '이벤트방', emoji: '🎲', color: '#2f7fd1' },
    secret: { label: '비밀방', emoji: '❓', color: '#8a94a6' },
    normal: { label: '일반방', emoji: '', color: '#8a94a6' },
  },
  growth: { newestBias: 0.5, touchChance: 0.15 },
  loops: { minAttempts: 0, maxAttempts: 4 },
  bigRoom: { side: 2, maxCount: 1 },
  maxRetries: 50,
}

/** 특수방 수의 합 */
export function specialTotal(config: DungeonConfig): number {
  return config.specials.reduce((sum, s) => sum + s.count, 0)
}
