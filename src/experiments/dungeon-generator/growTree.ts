import type { DungeonConfig } from './config.ts'
import { cellKey, neighborsOf } from './graph.ts'
import type { Rng } from './rng.ts'
import type { Connection, DungeonDraft, Room } from './types.ts'

/**
 * ① 가지 나무 키우기. 격자 한 칸에서 시작해 이미 만든 방의 이웃 빈 칸에 방과 길을 하나씩 늘려
 * totalCells 칸을 만든다. 모든 방이 이어져 있고 고리는 없다. 막혀서 못 채우면 null.
 * 가장 최근 방을 이어 늘리면(newestBias) 긴 복도, 아무 방이나 늘리면 가지가 많아진다.
 */
export function growTree(rng: Rng, config: DungeonConfig): DungeonDraft | null {
  const { size, totalCells, growth } = config
  const rooms: Room[] = []
  const connections: Connection[] = []
  const occupied = new Set<string>()

  const addRoom = (row: number, col: number): Room => {
    const room: Room = { id: rooms.length, kind: 'normal', cells: [{ row, col }] }
    rooms.push(room)
    occupied.add(cellKey(room.cells[0]))
    return room
  }

  const active = [addRoom(rng.int(size), rng.int(size)).id]
  while (rooms.length < totalCells) {
    if (active.length === 0) return null
    const index = rng.chance(growth.newestBias) ? active.length - 1 : rng.int(active.length)
    const parent = rooms[active[index]]
    const from = parent.cells[0]
    const free = neighborsOf(from, size).filter((cell) => !occupied.has(cellKey(cell)))
    if (free.length === 0) {
      active.splice(index, 1)
      continue
    }
    const to = rng.pick(free)
    const child = addRoom(to.row, to.col)
    connections.push({ a: parent.id, b: child.id, from, to })
    active.push(child.id)
  }
  return { size, rooms, connections }
}
