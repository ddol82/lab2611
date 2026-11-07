import { specialTotal, type DungeonConfig, type SpecialKind } from './config.ts'
import {
  adjacencyList,
  areAdjacent,
  cellKey,
  findLoopRoomIds,
  isConnected,
  roomDistance,
} from './graph.ts'
import { findBigRoomCandidates } from './mergeBigRoom.ts'
import type { Cell, DungeonDraft, RoomKind } from './types.ts'

export interface Rule {
  name: string
  /** 위반 내용(없으면 빈 배열) */
  check(d: DungeonDraft, c: DungeonConfig): string[]
}

const cellsOfKind = (d: DungeonDraft, kind: RoomKind) =>
  d.rooms.filter((r) => r.kind === kind).reduce((sum, r) => sum + r.cells.length, 0)

/** side×side 칸이 겹침 없이 붙어서 한 정사각형을 이루는지 */
function isSquare(cells: readonly Cell[], side: number): boolean {
  if (cells.length !== side * side) return false
  const rows = cells.map((c) => c.row)
  const cols = cells.map((c) => c.col)
  // 행·열이 각각 side 칸 폭 안에 모여 있고, 칸이 서로 다르면 정사각형을 빈틈없이 채운다
  const compact = (values: number[]) => Math.max(...values) - Math.min(...values) === side - 1
  return compact(rows) && compact(cols) && new Set(cells.map(cellKey)).size === cells.length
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
    name: '구성이 허용 범위 안',
    check: (d, c) => {
      // 시드마다 달라지는 구성(variation)이 후보 안에 있는지. (정확한 개수는 '칸 수'·'종류별 개수'가 본다)
      if (c.variation === null) return []
      const messages: string[] = []
      const total = d.rooms.reduce((sum, r) => sum + r.cells.length, 0)
      if (!c.variation.totalCells.some((choice) => choice.count === total)) {
        messages.push(`총 ${total}칸은 후보 밖`)
      }
      for (const kind of Object.keys(c.variation.specials) as SpecialKind[]) {
        const got = cellsOfKind(d, kind)
        if (!c.variation.specials[kind]!.some((choice) => choice.count === got)) {
          messages.push(`${kind} ${got}칸은 후보 밖`)
        }
      }
      return messages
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
    name: '중복 연결 없음',
    check: (d) => {
      // 같은 두 방 사이의 연결은 방향과 상관없이 하나뿐이어야 한다. 겹치면 고리 판정이 틀어진다
      const seen = new Set<string>()
      const messages: string[] = []
      for (const cn of d.connections) {
        const key = `${Math.min(cn.a, cn.b)}-${Math.max(cn.a, cn.b)}`
        if (seen.has(key)) messages.push(`방 ${key} 사이 연결이 둘 이상`)
        seen.add(key)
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
    name: '막다른 방 전용 종류',
    check: (d, c) => {
      // deadEndOnly 종류(비밀방)는 연결이 하나뿐인 방이어야 한다. 길 중간에 있으면 안 보일 때 던전이 끊겨 보인다
      const deadEndKinds = new Set<RoomKind>(
        c.specials.filter((s) => s.deadEndOnly).map((s) => s.kind),
      )
      const degree = adjacencyList(d.rooms.length, d.connections).map((next) => next.length)
      return d.rooms
        .filter((room) => deadEndKinds.has(room.kind) && degree[room.id] !== 1)
        .map(
          (room) => `방 ${room.id}(${room.kind}) 의 연결이 ${degree[room.id]}개 (막다른 방은 1개)`,
        )
    },
  },
  {
    name: '떨어져 있어야 하는 종류',
    check: (d, c) => {
      // 예: 입구와 출구는 격자 거리가 minDistance 이상이어야 한다. 너무 붙으면 던전이 짧아 보인다
      const messages: string[] = []
      for (const { kinds, minDistance } of c.separations) {
        for (const a of d.rooms.filter((room) => room.kind === kinds[0])) {
          for (const b of d.rooms.filter((room) => room.kind === kinds[1])) {
            const distance = roomDistance(a.cells, b.cells)
            if (distance < minDistance) {
              messages.push(
                `방 ${a.id}(${a.kind})와 방 ${b.id}(${b.kind})의 거리가 ${distance} (최소 ${minDistance})`,
              )
            }
          }
        }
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
    check: (d, c) => {
      if (d.rooms.some((r) => r.cells.length > 1)) return []
      return findBigRoomCandidates(d, c).map(
        ({ row, col }) => `합치지 않은 2×2 고리 (${row},${col})`,
      )
    },
  },
]

/** 모든 규칙을 검사해 위반 문구를 모은다. 빈 배열이면 통과 */
export function validateDungeon(d: DungeonDraft, c: DungeonConfig): string[] {
  return DUNGEON_RULES.flatMap((rule) =>
    rule.check(d, c).map((message) => `[${rule.name}] ${message}`),
  )
}
