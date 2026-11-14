export interface Point {
  x: number
  y: number
}

/** 선분(벽). 그림자 계산에는 굵기 없이 이 가운데 선분만 쓴다 */
export interface Segment {
  a: Point
  b: Point
}

/** 이보다 짧게 끝난 드래그는 벽을 만들지 않고 클릭으로 본다 (px) */
export const MIN_WALL_LENGTH = 4
/** 벽의 최대 개수 (기본 벽 포함) */
export const MAX_WALLS = 20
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

/**
 * 드래그가 끝났을 때의 새 벽 목록. 시작점에서 끝점까지가 `MIN_WALL_LENGTH` 이상이면 그 벽을 더하되
 * 벽이 이미 `MAX_WALLS` 개 이상이면 더하지 않고, 더 짧으면 클릭으로 보고
 * 끝점 자리의 벽 하나를 지운다(없으면 그대로). 입력은 바꾸지 않는다.
 */
export function finishDrag(walls: readonly Segment[], from: Point, to: Point): Segment[] {
  if (Math.hypot(to.x - from.x, to.y - from.y) >= MIN_WALL_LENGTH) {
    return walls.length >= MAX_WALLS ? [...walls] : [...walls, { a: from, b: to }]
  }
  const hit = wallAt(walls, to)
  return walls.filter((_, index) => index !== hit)
}
