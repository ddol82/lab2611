import type { DungeonConfig } from './config.ts'
import { cellKey } from './graph.ts'
import type { Rng } from './rng.ts'
import type { Cell, DungeonDraft, Room } from './types.ts'

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

function assertSupported(config: DungeonConfig) {
  if (config.bigRoom.side !== 2) {
    throw new Error(`큰 방은 2×2 만 지원합니다 (bigRoom.side=${config.bigRoom.side})`)
  }
}

/**
 * 큰 방 후보 2×2 의 좌상단 칸(행·열 순).
 * 한 칸짜리 일반방 4개가 2×2 로 놓이고 그 둘레의 연결 4개가 모두 있는 곳이다.
 */
export function findBigRoomCandidates(draft: DungeonDraft, config: DungeonConfig): Cell[] {
  assertSupported(config)
  const roomAt = new Map<string, Room>()
  for (const room of draft.rooms) {
    if (room.cells.length === 1 && room.kind === 'normal') roomAt.set(cellKey(room.cells[0]), room)
  }
  const linked = new Set(draft.connections.map((cn) => pairKey(cn.a, cn.b)))

  const candidates: Cell[] = []
  for (let row = 0; row < draft.size - 1; row++) {
    for (let col = 0; col < draft.size - 1; col++) {
      // 좌상 → 우상 → 우하 → 좌하 순서로 둘레를 한 바퀴
      const ring = [
        roomAt.get(cellKey({ row, col })),
        roomAt.get(cellKey({ row, col: col + 1 })),
        roomAt.get(cellKey({ row: row + 1, col: col + 1 })),
        roomAt.get(cellKey({ row: row + 1, col })),
      ]
      if (ring.some((room) => room === undefined)) continue
      const ids = ring.map((room) => room!.id)
      if (ids.every((id, i) => linked.has(pairKey(id, ids[(i + 1) % 4])))) {
        candidates.push({ row, col })
      }
    }
  }
  return candidates
}

/** 좌상단이 topLeft 인 2×2 방 4개를 하나로 합치고 방 번호를 0부터 다시 매긴다 */
function mergeBlock(draft: DungeonDraft, topLeft: Cell): DungeonDraft {
  const { row, col } = topLeft
  const block: Cell[] = [
    { row, col },
    { row, col: col + 1 },
    { row: row + 1, col },
    { row: row + 1, col: col + 1 },
  ] // 좌상·우상·좌하·우하
  const owner = new Map<string, number>()
  for (const room of draft.rooms) for (const cell of room.cells) owner.set(cellKey(cell), room.id)
  const ids = new Set(block.map((cell) => owner.get(cellKey(cell))!))
  const keep = Math.min(...ids)
  const remap = (id: number) => (ids.has(id) ? keep : id)

  const merged: Room = { id: keep, kind: 'normal', cells: block }
  const rooms = draft.rooms
    .filter((room) => room.id === keep || !ids.has(room.id))
    .map((room) => (room.id === keep ? merged : room))
  const renumbered = new Map(rooms.map((room, i) => [room.id, i]))

  return {
    size: draft.size,
    rooms: rooms.map((room, i) => ({ ...room, id: i })),
    connections: draft.connections
      .filter((cn) => !(ids.has(cn.a) && ids.has(cn.b))) // 큰 방 안쪽 연결은 없앤다
      .map((cn) => ({ ...cn, a: renumbered.get(remap(cn.a))!, b: renumbered.get(remap(cn.b))! })),
  }
}

/**
 * ④ 큰 방 합치기. 던전을 다 만든 뒤 후보를 모두 찾고, 후보가 있으면 하나를 골라 합친다.
 * 후보가 없으면 입력 그대로 돌려준다. 최대 bigRoom.maxCount 개까지 합친다.
 */
export function mergeBigRoom(rng: Rng, draft: DungeonDraft, config: DungeonConfig): DungeonDraft {
  assertSupported(config)
  let result = draft
  for (let i = 0; i < config.bigRoom.maxCount; i++) {
    const candidates = findBigRoomCandidates(result, config)
    if (candidates.length === 0) break
    result = mergeBlock(result, rng.pick(candidates))
  }
  return result
}
