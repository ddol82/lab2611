import type { RoomKind } from './types.ts'

export interface RoomStyle {
  label: string
  emoji: string
  color: string
}

export interface SpecialRoomSpec {
  kind: Exclude<RoomKind, 'normal'>
  count: number
  /** false 면 고리(돌아가는 길)에 들어갈 수 없다 */
  allowedInLoop: boolean
}

export interface DungeonConfig {
  size: number
  totalCells: number
  specials: SpecialRoomSpec[]
  styles: Record<RoomKind, RoomStyle>
  growth: { newestBias: number }
  loops: { minAttempts: number; maxAttempts: number }
  bigRoom: { side: number; maxCount: number }
  maxRetries: number
}

// 던전 생성의 고정값. 규칙을 바꿀 때는 여기부터 고친다. (같은 시드의 결과가 달라질 수 있음)
export const DUNGEON_CONFIG: DungeonConfig = {
  size: 8,
  totalCells: 31,
  specials: [
    { kind: 'start', count: 1, allowedInLoop: false },
    { kind: 'end', count: 1, allowedInLoop: false },
    { kind: 'boss', count: 1, allowedInLoop: false },
    { kind: 'event', count: 2, allowedInLoop: false },
    { kind: 'secret', count: 1, allowedInLoop: false },
  ],
  styles: {
    start: { label: '시작방', emoji: '🚪', color: '#2e9e5b' },
    end: { label: '도착방', emoji: '🪜', color: '#d4a017' },
    boss: { label: '중간보스방', emoji: '💀', color: '#8e44ad' },
    event: { label: '이벤트방', emoji: '🎲', color: '#2f7fd1' },
    secret: { label: '비밀방', emoji: '❓', color: '#8a94a6' },
    normal: { label: '일반방', emoji: '', color: '#8a94a6' },
  },
  growth: { newestBias: 0.5 },
  loops: { minAttempts: 0, maxAttempts: 4 },
  bigRoom: { side: 2, maxCount: 1 },
  maxRetries: 50,
}

/** 특수방 수의 합 */
export function specialTotal(config: DungeonConfig): number {
  return config.specials.reduce((sum, s) => sum + s.count, 0)
}
