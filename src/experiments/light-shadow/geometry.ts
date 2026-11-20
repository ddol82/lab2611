export interface Point {
  x: number
  y: number
}

/** 선분(벽). 그림자 계산에는 굵기 없이 이 가운데 선분만 쓴다 */
export interface Segment {
  a: Point
  b: Point
}

/** 이보다 짧게 끝난 드래그는 벽을 만들지 않는다 (px) */
export const MIN_WALL_LENGTH = 4
/** 벽의 최대 개수 (기본 벽 포함) */
export const MAX_WALLS = 50
/** 클릭한 자리가 벽으로 인정되는 거리 (px). 벽 굵기의 절반 + 여유 */
export const HIT_TOLERANCE = 6

/** 두 벡터의 외적(z 성분) */
function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx
}

/** 선분 s 위에서 점 p 와 가장 가까운 점. 길이 0 인 선분은 그 한 점 */
export function closestPoint(p: Point, s: Segment): Point {
  const dx = s.b.x - s.a.x
  const dy = s.b.y - s.a.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return { x: s.a.x, y: s.a.y }
  const t = Math.min(1, Math.max(0, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / lengthSquared))
  return { x: s.a.x + t * dx, y: s.a.y + t * dy }
}

/** 점 p 에서 선분 s 까지의 가장 짧은 거리. 길이 0 인 선분은 한 점으로 본다 */
export function distanceToSegment(p: Point, s: Segment): number {
  const c = closestPoint(p, s)
  return Math.hypot(p.x - c.x, p.y - c.y)
}

/** 끝점 근처의 계산 오차를 받아 주는 선분 위치(0~1)의 여유 */
const END_SLACK = 1e-12

/**
 * 원점에서 방향 벡터로 쏜 반직선이 선분과 만나는 곳. 방향 벡터의 몇 배(`t ≥ 0`)인지를 돌려준다.
 * 안 만나거나 평행이거나 길이 0 인 선분이면 `null`. 선분의 끝점에 닿는 것도 만난 것으로 본다.
 */
export function rayHit(origin: Point, direction: Point, s: Segment): number | null {
  const qx = s.b.x - s.a.x
  const qy = s.b.y - s.a.y
  const denominator = cross(direction.x, direction.y, qx, qy)
  if (denominator === 0) return null
  const wx = s.a.x - origin.x
  const wy = s.a.y - origin.y
  const t = cross(wx, wy, qx, qy) / denominator
  const u = cross(wx, wy, direction.x, direction.y) / denominator
  if (t < 0 || u < -END_SLACK || u > 1 + END_SLACK) return null
  return t
}

/**
 * 두 선분이 만나는 점. 끝점이 닿는 것도 만난 것으로 본다.
 * 평행(겹치는 경우 포함)이거나 길이 0 이거나 안 닿으면 `null`.
 */
export function segmentIntersection(s: Segment, t: Segment): Point | null {
  const rx = s.b.x - s.a.x
  const ry = s.b.y - s.a.y
  const qx = t.b.x - t.a.x
  const qy = t.b.y - t.a.y
  const denominator = cross(rx, ry, qx, qy)
  if (denominator === 0) return null
  const wx = t.a.x - s.a.x
  const wy = t.a.y - s.a.y
  const u = cross(wx, wy, qx, qy) / denominator
  const v = cross(wx, wy, rx, ry) / denominator
  if (u < -END_SLACK || u > 1 + END_SLACK || v < -END_SLACK || v > 1 + END_SLACK) return null
  return { x: s.a.x + u * rx, y: s.a.y + u * ry }
}

/** 점 p 에서 톨러런스 안에 있는 가장 가까운 벽의 번호. 없으면 -1. 거리가 같으면 앞 번호 */
export function wallAt(walls: readonly Segment[], p: Point, tolerance = HIT_TOLERANCE): number {
  let best = -1
  let bestDistance = Infinity
  walls.forEach((wall, index) => {
    const distance = distanceToSegment(p, wall)
    if (distance <= tolerance && distance < bestDistance) {
      best = index
      bestDistance = distance
    }
  })
  return best
}

/** 그릴 수 있는 모양. 선은 벽 1개, 사각형은 네 변(벽 4개) */
export type DrawShape = 'line' | 'rect'

/** 모양 하나를 그리는 데 필요한 벽(칸)의 수 */
export function wallsNeeded(shape: DrawShape): number {
  return shape === 'rect' ? 4 : 1
}

/** 벽이 `count` 개일 때 그 모양을 더 그릴 수 있는지 (최대 `MAX_WALLS` 개) */
export function canDraw(count: number, shape: DrawShape): boolean {
  return count + wallsNeeded(shape) <= MAX_WALLS
}

/**
 * 드래그 시작점과 끝점으로 만들 선분들. 선은 한 개, 사각형은 시작점이 한 꼭짓점이고 끝점이 반대
 * 꼭짓점인 네 변이다(시작점에서 가로로 먼저 가서 한 바퀴 돌아 시작점으로 돌아온다).
 * 너무 짧은지는 따지지 않는다. 그리는 중의 미리보기에도 쓴다.
 */
export function dragSegments(shape: DrawShape, from: Point, to: Point): Segment[] {
  if (shape === 'line') return [{ a: from, b: to }]
  const corners = [from, { x: to.x, y: from.y }, to, { x: from.x, y: to.y }]
  return corners.map((a, i) => ({ a, b: corners[(i + 1) % 4] }))
}

/**
 * 그리기가 끝났을 때의 새 벽 목록. 모양이 너무 짧거나(선은 길이, 사각형은 가로·세로 모두
 * `MIN_WALL_LENGTH` 미만) 벽 칸이 모자라면 아무것도 더하지 않는다. 입력은 바꾸지 않는다.
 */
export function finishDraw(
  walls: readonly Segment[],
  shape: DrawShape,
  from: Point,
  to: Point,
): Segment[] {
  const width = Math.abs(to.x - from.x)
  const height = Math.abs(to.y - from.y)
  const longEnough =
    shape === 'rect'
      ? width >= MIN_WALL_LENGTH && height >= MIN_WALL_LENGTH
      : Math.hypot(width, height) >= MIN_WALL_LENGTH
  if (!longEnough || !canDraw(walls.length, shape)) return [...walls]
  return [...walls, ...dragSegments(shape, from, to)]
}

/** 점 p 자리의 벽 하나를 지운 새 벽 목록 (삭제 도구). 그 자리에 벽이 없으면 그대로. 입력은 바꾸지 않는다 */
export function eraseAt(walls: readonly Segment[], p: Point): Segment[] {
  const hit = wallAt(walls, p)
  return walls.filter((_, index) => index !== hit)
}

/**
 * 벽을 그리기 시작하거나 끝내는 점이 기존 벽에 이만큼(px) 이내면 그 벽에 붙인다. 벽 굵기(6px)의 절반에 1px 을 더한 값으로,
 * 이보다 떨어진 벽은 눈으로도 따로 있는 벽으로 보인다. 벽의 가운데 선분만 그림자를 만들기 때문에 1px 만 떨어져도 그 틈으로 빛이 샌다.
 */
export const SNAP_RADIUS = 4

/**
 * 그리는 점 `point` 를 기존 벽에 붙인 자리. 반경 안에 벽의 끝점이 있으면 가장 가까운 끝점(거리가 같으면 앞 번호의 벽)에 정확히 붙고(좌표가
 * 같아야 빛이 안 샌다), 끝점이 없으면 반경 안의 가장 가까운 벽 위의 점에 붙는다. 어느 벽에서도 반경 밖이면 그대로다.
 * 끝점이 몸통보다 먼저라서, 끝점 근처에서는 벽을 따라 끝점으로 끌려간다. 새 점을 돌려주고 넘겨준 점과 벽은 바꾸지 않는다.
 */
export function snapToWalls(point: Point, walls: readonly Segment[], radius = SNAP_RADIUS): Point {
  let nearest: Point | null = null
  let nearestDistance = Infinity
  for (const wall of walls) {
    for (const end of [wall.a, wall.b]) {
      const distance = Math.hypot(point.x - end.x, point.y - end.y)
      if (distance <= radius && distance < nearestDistance) {
        nearest = end
        nearestDistance = distance
      }
    }
  }
  if (nearest === null) {
    for (const wall of walls) {
      const foot = closestPoint(point, wall)
      const distance = Math.hypot(point.x - foot.x, point.y - foot.y)
      if (distance <= radius && distance < nearestDistance) {
        nearest = foot
        nearestDistance = distance
      }
    }
  }
  return nearest === null ? { x: point.x, y: point.y } : { x: nearest.x, y: nearest.y }
}
