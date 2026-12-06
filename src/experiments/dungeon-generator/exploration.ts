import type { RoomDoor } from './roomView.ts'
import type { Cell, Dungeon } from './types.ts'

/** 탐색 상태: 지금 서 있는 칸과 들어가 본 방. 저장하지 않으므로 새로고침하면 처음부터다 */
export interface Exploration {
  at: Cell
  visited: ReadonlySet<number>
}

/** 지도에서 방이 어떻게 보이는지 */
export type RoomView = 'current' | 'visited' | 'adjacent' | 'unknown'

export interface Reveal {
  /** 방 번호별 상태 */
  views: RoomView[]
  /** 방 번호별 실루엣으로 보이는 칸. 인접한 방만 값이 있고, 큰 방도 연결된 칸만 나온다 */
  silhouette: Cell[][]
  /** 연결 번호별로 지도에 길을 그리는지 */
  connectionShown: boolean[]
}

/** 칸이 속한 방 번호. 방이 없으면 -1 */
export function roomIdAt(dungeon: Dungeon, cell: Cell): number {
  const room = dungeon.rooms.find((r) =>
    r.cells.some((c) => c.row === cell.row && c.col === cell.col),
  )
  return room === undefined ? -1 : room.id
}

/** 입구방에서 시작한다 */
export function startExploration(dungeon: Dungeon): Exploration {
  const start = dungeon.rooms.find((room) => room.kind === 'start')!
  return { at: start.cells[0], visited: new Set([start.id]) }
}

/** 지금 방의 문을 지나 건너편 칸으로 간다. 지금 방의 문이 아니면 그대로 */
export function stepThrough(dungeon: Dungeon, exp: Exploration, door: RoomDoor): Exploration {
  if (roomIdAt(dungeon, door.from) !== roomIdAt(dungeon, exp.at)) return exp
  if (roomIdAt(dungeon, door.to) !== door.toRoom) return exp
  return { at: door.to, visited: new Set([...exp.visited, door.toRoom]) }
}

/** 들어가 본 방의 칸으로 곧바로 옮겨 간다. 아직 가 보지 않은 방이나 빈 칸이면 그대로 */
export function teleportTo(dungeon: Dungeon, exp: Exploration, cell: Cell): Exploration {
  const id = roomIdAt(dungeon, cell)
  if (id < 0 || !exp.visited.has(id)) return exp
  return { at: cell, visited: exp.visited }
}

/**
 * 탐색 상태에서 지도에 무엇이 보이는지 정한다.
 * 길은 한쪽 끝이라도 들어가 본 방이어야 보이고, 들어가 보지 않은 비밀방으로 가는 길은 숨긴다.
 * 길이 보이면 들어가 보지 않은 쪽 방은 인접(실루엣)이 되고, 비밀방은 방문 전까지 인접도 되지 않는다.
 */
export function revealOf(dungeon: Dungeon, exp: Exploration): Reveal {
  const current = roomIdAt(dungeon, exp.at)
  const views: RoomView[] = dungeon.rooms.map((room) =>
    exp.visited.has(room.id) ? (room.id === current ? 'current' : 'visited') : 'unknown',
  )
  const silhouette: Cell[][] = dungeon.rooms.map(() => [])
  const connectionShown = dungeon.connections.map((cn) => {
    const ends = [
      { id: cn.a, cell: cn.from },
      { id: cn.b, cell: cn.to },
    ]
    const seen = ends.some((end) => exp.visited.has(end.id))
    const hidden = ends.some(
      (end) => !exp.visited.has(end.id) && dungeon.rooms[end.id].kind === 'secret',
    )
    if (!seen || hidden) return false
    for (const end of ends) {
      if (exp.visited.has(end.id)) continue
      views[end.id] = 'adjacent'
      silhouette[end.id].push(end.cell)
    }
    return true
  })
  return { views, silhouette, connectionShown }
}

/**
 * 맵의 끝(막다른 길)인지: 지금 방에 이어진 연결이 하나뿐일 때다. 입구 방도 해당한다.
 * 출구 방은 던전의 끝이라 따로 안내할 필요가 없어서 제외한다.
 * 이웃을 가 봤는지는 따지지 않는다. 다만 아직 들어가 보지 않은 비밀방으로 가는 숨은 통로는
 * 플레이어에게 보이지 않는 길이라 세지 않는다(지도에 길이 그려지는 기준과 같다).
 */
export function isDeadEnd(dungeon: Dungeon, exp: Exploration): boolean {
  const current = roomIdAt(dungeon, exp.at)
  if (dungeon.rooms[current].kind === 'end') return false
  const visibleLinks = dungeon.connections.filter((cn) => {
    if (cn.a !== current && cn.b !== current) return false
    const other = dungeon.rooms[cn.a === current ? cn.b : cn.a]
    return other.kind !== 'secret' || exp.visited.has(other.id)
  })
  return visibleLinks.length === 1
}
