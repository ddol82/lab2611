import type { Cell, Dungeon, Room } from './types.ts'

/** 미리보기 화면에 한 번에 보이는 칸 수(가로·세로). 방 한 칸이 이 크기다 */
export const PREVIEW_CELLS = 8
/** 벽 두께(칸). 벽은 바닥 바깥에 붙여서, 바닥 칸을 덮지 않는다 */
export const WALL = 0.4
/** 창이 보여 주는 칸 수: 바닥 8칸에 양쪽 벽 두께를 더한 값 */
export const VIEW_CELLS = PREVIEW_CELLS + 2 * WALL
/** 통로(문)의 폭. 연결된 변의 가운데 두 칸이다 */
export const DOOR_WIDTH = 2
const DOOR_START = (PREVIEW_CELLS - DOOR_WIDTH) / 2

export type Side = 'N' | 'E' | 'S' | 'W'

/** 방 둘레에 난 통로 하나 */
export interface RoomDoor {
  side: Side
  /** 그 변을 따라 문이 시작하는 칸 번호(방 격자 기준). 문은 offset 부터 DOOR_WIDTH 칸이다 */
  offset: number
  /** 비밀방으로 가는(또는 비밀방에서 나오는) 문. 화면에서는 벽처럼 보인다 */
  secret: boolean
  /** 이 방 안의 칸 */
  from: Cell
  /** 건너편 방의 칸 */
  to: Cell
  toRoom: number
}

function boundsOf(room: Room) {
  const rows = room.cells.map((c) => c.row)
  const cols = room.cells.map((c) => c.col)
  return {
    minRow: Math.min(...rows),
    minCol: Math.min(...cols),
    maxCol: Math.max(...cols),
  }
}

/**
 * 방 안쪽 격자의 한 변 길이(칸 수). 1×1 방은 8, 2×2 큰 방은 16이다.
 * 방은 정사각형이라고 본다. (2×3 같은 모양을 쓰려면 이 함수와 아래 계산을 함께 고쳐야 한다)
 */
export function roomGridSize(room: Room): number {
  const { minCol, maxCol } = boundsOf(room)
  return (maxCol - minCol + 1) * PREVIEW_CELLS
}

function sideBetween(from: Cell, to: Cell): Side {
  if (to.row < from.row) return 'N'
  if (to.row > from.row) return 'S'
  return to.col > from.col ? 'E' : 'W'
}

/** 방의 문 목록. 이 방에 닿는 연결마다 하나씩, 연결 목록 순서대로 */
export function roomDoors(dungeon: Dungeon, roomId: number): RoomDoor[] {
  const { minRow, minCol } = boundsOf(dungeon.rooms[roomId])
  const doors: RoomDoor[] = []
  for (const cn of dungeon.connections) {
    if (cn.a !== roomId && cn.b !== roomId) continue
    const mine = cn.a === roomId
    const from = mine ? cn.from : cn.to
    const to = mine ? cn.to : cn.from
    const side = sideBetween(from, to)
    const along = side === 'N' || side === 'S' ? from.col - minCol : from.row - minRow
    doors.push({
      side,
      offset: along * PREVIEW_CELLS + DOOR_START,
      secret: dungeon.rooms[cn.a].kind === 'secret' || dungeon.rooms[cn.b].kind === 'secret',
      from,
      to,
      toRoom: mine ? cn.b : cn.a,
    })
  }
  return doors
}

/**
 * 한 변에서 벽인 구간들 [시작, 끝) (칸 번호). 일반 문 자리는 비우고,
 * 비밀 문은 벽이므로 비우지 않는다.
 */
export function wallRuns(size: number, doors: readonly RoomDoor[], side: Side): [number, number][] {
  const openings = doors
    .filter((door) => door.side === side && !door.secret)
    .map((door) => door.offset)
    .sort((x, y) => x - y)
  const runs: [number, number][] = []
  let start = 0
  for (const offset of openings) {
    if (offset > start) runs.push([start, offset])
    start = offset + DOOR_WIDTH
  }
  if (start < size) runs.push([start, size])
  return runs
}

/** 칸 단위 상자. 방 바닥의 왼쪽 위 칸이 (0, 0)이다 */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** 문 자리 바닥 한 칸. row, col 은 이어지는 이웃 바닥 칸이고, shade 는 바닥 색(0: 짙은 쪽 floorA, 1: 밝은 쪽 floorB) */
export type Opening = Box & { row: number; col: number; shade: 0 | 1 }

/**
 * 바닥 바깥 둘레(벽 두께만큼의 고리)를 이루는 상자들.
 * - walls: 벽. 모서리 네 개와 변마다 문을 뺀 구간들. 비밀 문 자리는 벽이다.
 * - secretWalls: 비밀 문 자리(두 칸). walls 위에 색만 다르게 덧씌운다.
 * - openings: 일반 문 자리. 벽 대신 이웃한 바닥 칸(row, col)에서 벽 바깥 가장자리까지 바닥을 이어서 칠한다. 문마다 한 칸씩 두 개.
 *   색(shade 0/1)은 이웃한 바닥 칸과 번갈아 놓이게 정한다. (바닥은 (행+열)이 짝수면 0, 홀수면 1)
 * 벽과 문 바닥은 고리를 겹침 없이 정확히 채운다.
 */
export function ringBoxes(
  size: number,
  doors: readonly RoomDoor[],
): { walls: Box[]; secretWalls: Box[]; openings: Opening[] } {
  const wallBox = (side: Side, from: number, to: number): Box => {
    switch (side) {
      case 'N':
        return { x: from, y: -WALL, width: to - from, height: WALL }
      case 'S':
        return { x: from, y: size, width: to - from, height: WALL }
      case 'W':
        return { x: -WALL, y: from, width: WALL, height: to - from }
      case 'E':
        return { x: size, y: from, width: WALL, height: to - from }
    }
  }
  const walls: Box[] = [
    { x: -WALL, y: -WALL, width: WALL, height: WALL },
    { x: size, y: -WALL, width: WALL, height: WALL },
    { x: -WALL, y: size, width: WALL, height: WALL },
    { x: size, y: size, width: WALL, height: WALL },
  ]
  for (const side of ['N', 'E', 'S', 'W'] as const) {
    for (const [from, to] of wallRuns(size, doors, side)) walls.push(wallBox(side, from, to))
  }
  const secretWalls = doors
    .filter((door) => door.secret)
    .map((door) => wallBox(door.side, door.offset, door.offset + DOOR_WIDTH))
  const openings: Opening[] = []
  for (const door of doors) {
    if (door.secret) continue
    for (let k = 0; k < DOOR_WIDTH; k++) {
      const at = door.offset + k
      const box = wallBox(door.side, at, at + 1)
      const row = door.side === 'N' ? 0 : door.side === 'S' ? size - 1 : at
      const col = door.side === 'W' ? 0 : door.side === 'E' ? size - 1 : at
      openings.push({ ...box, row, col, shade: (row + col + 1) % 2 === 0 ? 0 : 1 })
    }
  }
  return { walls, secretWalls, openings }
}

/** 출구의 한 변 길이(칸). 출구 방 바닥 가운데에 이 크기의 정사각형으로 놓인다 */
export const EXIT_SIZE = 2

/** 출구 방 가운데의 2×2 칸 자리(방 바닥 기준). 출구 방이 아니면 null */
export function exitBox(room: Room): Box | null {
  if (room.kind !== 'end') return null
  const start = (roomGridSize(room) - EXIT_SIZE) / 2
  return { x: start, y: start, width: EXIT_SIZE, height: EXIT_SIZE }
}

/**
 * 마우스 위치(화면 안, 칸 단위 0~8)에 따른 스크롤 위치(칸 단위).
 * 첫째·둘째 칸 사이 선에서 0, 일곱째·여덟째 칸 사이 선에서 최대이고 그 사이는 선형이다.
 * 방이 화면과 같은 크기(1×1)면 스크롤할 곳이 없어 늘 0이다.
 */
export function scrollOffset(pointer: number, roomSize: number): number {
  const range = roomSize - PREVIEW_CELLS
  if (range <= 0) return 0
  const ratio = (pointer - 1) / (PREVIEW_CELLS - 2)
  return Math.min(1, Math.max(0, ratio)) * range
}

/** 방에 들어온 직후의 스크롤 위치: 들어온 칸이 있는 쪽 끝 */
export function entryOffset(room: Room, cell: Cell): { x: number; y: number } {
  const { minRow, minCol } = boundsOf(room)
  const max = roomGridSize(room) - PREVIEW_CELLS
  return {
    x: Math.min(max, (cell.col - minCol) * PREVIEW_CELLS),
    y: Math.min(max, (cell.row - minRow) * PREVIEW_CELLS),
  }
}
