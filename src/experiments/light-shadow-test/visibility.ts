import {
  distanceToSegment,
  rayHit,
  segmentIntersection,
  type Point,
  type Segment,
} from './geometry.ts'

/** 캔버스 크기 (CSS 픽셀). 왼쪽 위가 (0, 0) */
export interface Bounds {
  width: number
  height: number
}

/**
 * 광원 원판 위에서 그림자를 구할 점의 개수.
 * 화면에서 점마다 같은 정수 밝기(255 ÷ 개수)를 더해서 합이 정확히 255 가 되도록 255 의 약수(51 = 3 × 17)로 한다.
 */
export const SAMPLE_COUNT = 51

/** 끝점 방향 양옆으로 하나씩 더 쏘는 광선의 각도 차 (rad) */
const ANGLE_OFFSET = 1e-5
/** 광원이 이 거리 안으로 닿은 벽은 투명하게 본다 (px) */
const TOUCH_DISTANCE = 1e-9
/** 광원 원판 위 점의 나선 배치에 쓰는 황금각 (rad) */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** 캔버스 경계 네 변. 빛은 화면 밖으로 나가지 않는다 */
export function boundsWalls({ width, height }: Bounds): Segment[] {
  return [
    { a: { x: 0, y: 0 }, b: { x: width, y: 0 } },
    { a: { x: width, y: 0 }, b: { x: width, y: height } },
    { a: { x: width, y: height }, b: { x: 0, y: height } },
    { a: { x: 0, y: height }, b: { x: 0, y: 0 } },
  ]
}

/** 광원을 캔버스 가장자리에서 띄우는 거리 (px). 가장자리에 딱 붙으면 그 경계가 투명해져 영역이 줄어든다 */
const EDGE_MARGIN = 1e-7

/** 값을 [여백, max − 여백] 안으로 가둔다. NaN 은 여백 */
function clamp(value: number, max: number): number {
  return value > EDGE_MARGIN ? Math.min(value, max - EDGE_MARGIN) : EDGE_MARGIN
}

/** 각도를 (−π, π] 로 맞춘다 */
function wrapAngle(angle: number): number {
  if (angle > Math.PI) return angle - 2 * Math.PI
  if (angle <= -Math.PI) return angle + 2 * Math.PI
  return angle
}

/**
 * 광원에서 보이는 영역의 다각형. 광원을 캔버스 안으로 가둔 뒤, 모든 선분 끝점의 방향(과 그 양옆)으로 광선을 쏴서
 * 가장 가까운 교점을 각도 순으로 이은 꼭짓점 목록을 돌려준다. 벽이 없으면 캔버스 전체다.
 * 광원에 닿아 있는 벽(광원이 벽 위나 끝점에 있는 경우)은 투명하게 본다. 길이 0 인 벽은 없는 것으로 본다.
 */
export function visibilityPolygon(
  light: Point,
  walls: readonly Segment[],
  bounds: Bounds,
): Point[] {
  const origin = { x: clamp(light.x, bounds.width), y: clamp(light.y, bounds.height) }
  const segments = [...boundsWalls(bounds), ...walls].filter(
    (s) => (s.a.x !== s.b.x || s.a.y !== s.b.y) && distanceToSegment(origin, s) > TOUCH_DISTANCE,
  )

  // 광선을 쏠 방향: 모든 끝점, 그리고 벽끼리(경계 포함) 가로지르는 점.
  // 가장 가까운 벽이 바뀌는 곳은 끝점이거나 두 벽의 교점이라서 둘 다 필요하다
  const targets: Point[] = []
  segments.forEach((segment, i) => {
    targets.push(segment.a, segment.b)
    for (let j = i + 1; j < segments.length; j++) {
      const crossing = segmentIntersection(segment, segments[j])
      if (crossing !== null) targets.push(crossing)
    }
  })

  const vertices: { angle: number; point: Point }[] = []
  for (const target of targets) {
    const base = Math.atan2(target.y - origin.y, target.x - origin.x)
    for (const offset of [-ANGLE_OFFSET, 0, ANGLE_OFFSET]) {
      const angle = wrapAngle(base + offset)
      const direction = { x: Math.cos(angle), y: Math.sin(angle) }
      let nearest: number | null = null
      for (const other of segments) {
        const t = rayHit(origin, direction, other)
        if (t !== null && (nearest === null || t < nearest)) nearest = t
      }
      if (nearest !== null) {
        vertices.push({
          angle,
          point: { x: origin.x + direction.x * nearest, y: origin.y + direction.y * nearest },
        })
      }
    }
  }
  vertices.sort((p, q) => p.angle - q.angle)
  return vertices.map((v) => v.point)
}

/**
 * 반지름 radius 인 광원 원판 위의 count 개 점. 나선(황금각)으로 고르게 퍼지고 위치는 항상 같다.
 * radius 가 0 이면 전부 center 다.
 */
export function lightSamples(center: Point, radius: number, count = SAMPLE_COUNT): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const distance = radius * Math.sqrt((i + 0.5) / count)
    const angle = i * GOLDEN_ANGLE
    return {
      x: center.x + distance * Math.cos(angle),
      y: center.y + distance * Math.sin(angle),
    }
  })
}
