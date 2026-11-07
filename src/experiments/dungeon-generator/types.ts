export type RoomKind = 'start' | 'end' | 'boss' | 'event' | 'secret' | 'normal'

export interface Cell {
  row: number
  col: number
}

/** cells: 보통 1칸, 큰 방은 4칸(좌상·우상·좌하·우하) */
export interface Room {
  id: number
  kind: RoomKind
  cells: Cell[]
}

/** from 은 a 방의 칸, to 는 b 방의 칸이며 서로 이웃한 칸이다 */
export interface Connection {
  a: number
  b: number
  from: Cell
  to: Cell
}

/** rooms[i].id === i */
export interface DungeonDraft {
  size: number
  rooms: Room[]
  connections: Connection[]
}

export interface Dungeon extends DungeonDraft {
  seed: string
  attempts: number
}
