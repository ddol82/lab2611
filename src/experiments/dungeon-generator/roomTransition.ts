import { roomIdAt, type Exploration } from './exploration.ts'
import { WALL, entryOffset, roomDoors, roomGridSize, type RoomDoor } from './roomView.ts'
import type { Dungeon } from './types.ts'

/** 연출 중 두 방의 바닥 사이 간격. 벽이 바닥 바깥에 붙어 있어서 두 방의 벽이 서로 닿으려면 벽 두께의 2배가 필요하다 */
export const ROOM_GAP = 2 * WALL

/** 통로로 옆 방에 갈 때 카메라가 움직이는 시간 */
export const SLIDE_MS = 500
/** 순간이동 때 투명해지는 시간. 나타나는 시간도 같다(총 2배) */
export const FADE_MS = 500

/** 미리보기에서 보여 줄 연출 */
export type Move = { kind: 'slide'; door: RoomDoor } | { kind: 'fade' }

/** 방을 옮긴 방법 */
export type Via = { kind: 'step'; door: RoomDoor } | { kind: 'jump' }

/** 연출이 끝날 때까지 걸리는 시간(ms). 이 동안 입력을 무시한다 */
export function moveDuration(move: Move): number {
  return move.kind === 'slide' ? SLIDE_MS : FADE_MS * 2
}

/**
 * 방을 옮겼을 때 보여 줄 연출. 같은 방 안에서 칸만 옮겼거나 움직임 줄이기가 켜져 있으면 연출이 없다(null).
 * 문을 지난 이동은 슬라이드, 지도에서 누른 순간이동은 페이드다.
 */
export function planMove(
  dungeon: Dungeon,
  from: Exploration,
  to: Exploration,
  via: Via,
  reducedMotion: boolean,
): Move | null {
  if (reducedMotion) return null
  if (roomIdAt(dungeon, from.at) === roomIdAt(dungeon, to.at)) return null
  return via.kind === 'step' ? { kind: 'slide', door: via.door } : { kind: 'fade' }
}

export interface Point {
  x: number
  y: number
}

/**
 * 통로 이동 연출을 그릴 때 쓰는 계획. 지금 방의 왼쪽 위를 (0, 0)으로 하는 한 장의 판 위에서 칸 단위로 말한다.
 * - to: 새 방 바닥의 왼쪽 위 자리. 문이 난 변에서 지금 방과 ROOM_GAP 만큼 떨어지고(두 방의 벽이 그 사이에서 닿는다),
 *   문 두 칸이 같은 자리에서 이어진다.
 * - camera: 8×8 창의 왼쪽 위가 지나갈 길. from 은 지금 보던 자리, to 는 새 방에서 들어온 칸이 있는 쪽 끝이다.
 *   길은 ㄱ자다. 먼저 문을 따라 가는 방향(axis)으로 맞추고(지금 방 안에서만 움직임), 그다음 문을 지나는 방향으로 곧게 간다.
 *   끝 자리의 맞춘 방향 값은 두 방이 맞닿은 폭 안이라서, 문을 지나는 동안 창이 방 밖을 비추지 않는다.
 * - axis: 문을 따라 가는 방향. 위·아래 문이면 'x', 왼쪽·오른쪽 문이면 'y'.
 * - split: 전체 시간 중 문을 따라 맞추는 데 쓰는 몫(0~1). 맞출 것이 없으면 0.
 */
export interface SlidePlan {
  to: Point
  size: { from: number; to: number }
  camera: { from: Point; to: Point }
  axis: 'x' | 'y'
  split: number
}

/** 연출의 진행(0~1)에 따른 카메라 자리. 시간에 따라 선형이다(부드럽게 하는 것은 화면의 몫) */
export function cameraAt(plan: SlidePlan, progress: number): Point {
  const { from, to } = plan.camera
  const across = plan.axis === 'x' ? 'y' : 'x'
  const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))
  const alongT = plan.split === 0 ? 1 : progress / plan.split
  const acrossT = plan.split === 1 ? 1 : (progress - plan.split) / (1 - plan.split)
  const point = { x: from.x, y: from.y }
  point[plan.axis] = lerp(from[plan.axis], to[plan.axis], alongT)
  point[across] = lerp(from[across], to[across], acrossT)
  return point
}

export function slidePlan(dungeon: Dungeon, door: RoomDoor, fromOffset: Point): SlidePlan {
  const fromRoom = dungeon.rooms[roomIdAt(dungeon, door.from)]
  const toRoom = dungeon.rooms[door.toRoom]
  const fromSize = roomGridSize(fromRoom)
  const toSize = roomGridSize(toRoom)
  // 건너편 방에서 같은 통로를 되돌아가는 문. 두 문의 위치를 맞춰 방을 이어 붙인다
  const mirror = roomDoors(dungeon, toRoom.id).find(
    (m) =>
      m.toRoom === fromRoom.id &&
      m.from.row === door.to.row &&
      m.from.col === door.to.col &&
      m.to.row === door.from.row &&
      m.to.col === door.from.col,
  )
  if (mirror === undefined)
    throw new Error(`방 ${fromRoom.id}→${toRoom.id} 통로의 반대쪽 문이 없음`)

  const along = door.offset - mirror.offset
  const to: Point =
    door.side === 'N'
      ? { x: along, y: -toSize - ROOM_GAP }
      : door.side === 'S'
        ? { x: along, y: fromSize + ROOM_GAP }
        : door.side === 'W'
          ? { x: -toSize - ROOM_GAP, y: along }
          : { x: fromSize + ROOM_GAP, y: along }
  const entry = entryOffset(toRoom, door.to)
  const camera = { from: { ...fromOffset }, to: { x: to.x + entry.x, y: to.y + entry.y } }
  const axis = door.side === 'N' || door.side === 'S' ? 'x' : 'y'
  const across = axis === 'x' ? 'y' : 'x'
  const alongDistance = Math.abs(camera.to[axis] - camera.from[axis])
  const acrossDistance = Math.abs(camera.to[across] - camera.from[across])
  const total = alongDistance + acrossDistance
  return {
    to,
    size: { from: fromSize, to: toSize },
    camera,
    axis,
    split: total === 0 ? 0 : alongDistance / total,
  }
}
