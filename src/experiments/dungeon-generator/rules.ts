import { specialTotal, type DungeonConfig } from './config.ts'
import { areAdjacent, cellKey, findLoopRoomIds, isConnected } from './graph.ts'
import type { Cell, DungeonDraft, RoomKind } from './types.ts'

export interface Rule {
  name: string
  /** 위반 내용(없으면 빈 배열) */
  check(d: DungeonDraft, c: DungeonConfig): string[]
}

const cellsOfKind = (d: DungeonDraft, kind: RoomKind) =>
  d.rooms.filter((r) => r.kind === kind).reduce((sum, r) => sum + r.cells.length, 0)

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

function isSquare(cells: readonly Cell[], side: number): boolean {
  if (cells.length !== side * side) return false
  const rows = new Set(cells.map((c) => c.row))
  const cols = new Set(cells.map((c) => c.col))
  const keys = new Set(cells.map(cellKey))
  return rows.size === side && cols.size === side && keys.size === cells.length
}

export const DUNGEON_RULES: readonly Rule[] = [
  {
    name: '칸 수',
    check: (d, c) => {
      const total = d.rooms.reduce((sum, r) => sum + r.cells.length, 0)
      return total === c.totalCells ? [] : [`칸이 ${total}개 (기대 ${c.totalCells}개)`]
    },
  },
  {
    name: '종류별 개수',
    check: (d, c) => {
      const messages: string[] = []
      for (const spec of c.specials) {
        const got = cellsOfKind(d, spec.kind)
        if (got !== spec.count) messages.push(`${spec.kind} ${got}칸 (기대 ${spec.count}칸)`)
      }
      const normalExpected = c.totalCells - specialTotal(c)
      const normal = cellsOfKind(d, 'normal')
      if (normal !== normalExpected) messages.push(`normal ${normal}칸 (기대 ${normalExpected}칸)`)
      return messages
    },
  },
  {
    name: '격자 안·칸 겹침 없음',
    check: (d) => {
      const messages: string[] = []
      const seen = new Set<string>()
      d.rooms.forEach((room, i) => {
        if (room.id !== i) messages.push(`rooms[${i}].id 가 ${room.id}`)
        for (const cell of room.cells) {
          if (cell.row < 0 || cell.row >= d.size || cell.col < 0 || cell.col >= d.size) {
            messages.push(`방 ${i} 의 칸 ${cellKey(cell)} 이 격자 밖`)
          }
          if (seen.has(cellKey(cell))) messages.push(`칸 ${cellKey(cell)} 이 겹침`)
          seen.add(cellKey(cell))
        }
      })
      return messages
    },
  },
  {
    name: '연결은 이웃한 칸끼리',
    check: (d) => {
      const messages: string[] = []
      for (const cn of d.connections) {
        const roomA = d.rooms[cn.a]
        const roomB = d.rooms[cn.b]
        if (!roomA || !roomB || cn.a === cn.b) {
          messages.push(`연결 ${cn.a}-${cn.b} 의 방이 올바르지 않음`)
          continue
        }
        const inA = roomA.cells.some((cell) => cellKey(cell) === cellKey(cn.from))
        const inB = roomB.cells.some((cell) => cellKey(cell) === cellKey(cn.to))
        if (!inA || !inB) messages.push(`연결 ${cn.a}-${cn.b} 의 칸이 방에 속하지 않음`)
        else if (!areAdjacent(cn.from, cn.to)) {
          messages.push(
            `연결 ${cn.a}-${cn.b} 가 이웃하지 않은 칸 ${cellKey(cn.from)}-${cellKey(cn.to)}`,
          )
        }
      }
      return messages
    },
  },
  {
    name: '모든 방이 이어짐',
    check: (d) => (isConnected(d.rooms.length, d.connections) ? [] : ['떨어진 방이 있음']),
  },
  {
    name: '고리에는 허용된 방만',
    check: (d, c) => {
      const messages: string[] = []
      for (const id of findLoopRoomIds(d.rooms.length, d.connections)) {
        const room = d.rooms[id]
        const allowed =
          room.kind === 'normal' ||
          (c.specials.find((s) => s.kind === room.kind)?.allowedInLoop ?? false)
        if (!allowed) messages.push(`방 ${id}(${room.kind}) 가 고리 안에 있음`)
      }
      return messages
    },
  },
  {
    name: '큰 방 모양과 개수',
    check: (d, c) => {
      const messages: string[] = []
      const bigRooms = d.rooms.filter((r) => r.cells.length > 1)
      if (bigRooms.length > c.bigRoom.maxCount) {
        messages.push(`큰 방이 ${bigRooms.length}개 (최대 ${c.bigRoom.maxCount}개)`)
      }
      for (const room of bigRooms) {
        if (room.kind !== 'normal') messages.push(`큰 방 ${room.id} 가 일반방이 아님`)
        if (!isSquare(room.cells, c.bigRoom.side)) {
          messages.push(`큰 방 ${room.id} 가 ${c.bigRoom.side}×${c.bigRoom.side} 정사각형이 아님`)
        }
      }
      return messages
    },
  },
  {
    name: '큰 방 없이 2×2 고리 없음',
    check: (d) => {
      if (d.rooms.some((r) => r.cells.length > 1)) return []
      const roomAt = new Map<string, number>()
      for (const room of d.rooms) for (const cell of room.cells) roomAt.set(cellKey(cell), room.id)
      const linked = new Set(d.connections.map((cn) => pairKey(cn.a, cn.b)))
      const messages: string[] = []
      for (let row = 0; row < d.size - 1; row++) {
        for (let col = 0; col < d.size - 1; col++) {
          // 좌상 → 우상 → 우하 → 좌하 순서로 둘레를 한 바퀴
          const ring = [
            roomAt.get(cellKey({ row, col })),
            roomAt.get(cellKey({ row, col: col + 1 })),
            roomAt.get(cellKey({ row: row + 1, col: col + 1 })),
            roomAt.get(cellKey({ row: row + 1, col })),
          ]
          if (ring.some((id) => id === undefined)) continue
          const ids = ring as number[]
          if (ids.every((id, i) => linked.has(pairKey(id, ids[(i + 1) % 4])))) {
            messages.push(`합치지 않은 2×2 고리 (${row},${col})`)
          }
        }
      }
      return messages
    },
  },
]

/** 모든 규칙을 검사해 위반 문구를 모은다. 빈 배열이면 통과 */
export function validateDungeon(d: DungeonDraft, c: DungeonConfig): string[] {
  return DUNGEON_RULES.flatMap((rule) =>
    rule.check(d, c).map((message) => `[${rule.name}] ${message}`),
  )
}
