import { MAX_WALLS, type Point, type Segment } from '../light-shadow/geometry.ts'

/** 셰이더에 넘기는 선분 칸의 수. 벽은 최대 `MAX_WALLS` 개라서 그만큼이면 충분하다 */
export const SEGMENT_SLOTS = MAX_WALLS

/**
 * 벽 목록을 셰이더 유니폼(`vec4[SEGMENT_SLOTS]`)에 넣을 데이터로 만든다. 칸마다 `[ax, ay, bx, by]`.
 * 남는 칸은 0(길이 0 선분)이라 아무것도 막지 않는다. 20개를 넘는 벽은 무시한다. 입력은 바꾸지 않는다.
 */
export function packSegments(walls: readonly Segment[]): Float32Array {
  const data = new Float32Array(SEGMENT_SLOTS * 4)
  walls.slice(0, SEGMENT_SLOTS).forEach((wall, i) => {
    data.set([wall.a.x, wall.a.y, wall.b.x, wall.b.y], i * 4)
  })
  return data
}

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx
}

/**
 * 선분 from→to 가 벽을 가로지르는지 (셰이더의 `blocked` 와 같은 식).
 * from + t·(to−from) = a + u·(b−a) 의 t, u 를 외적으로 구해서 t 가 (0,1) 안, u 가 [0,1] 안이면 막힌 것이다.
 * 평행(외적 0)이거나 길이가 0 이면 안 막힌 것으로 본다.
 */
export function segmentBlocks(from: Point, to: Point, wall: Segment): boolean {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const ex = wall.b.x - wall.a.x
  const ey = wall.b.y - wall.a.y
  const denominator = cross(dx, dy, ex, ey)
  if (denominator === 0) return false
  const wx = wall.a.x - from.x
  const wy = wall.a.y - from.y
  const t = cross(wx, wy, ex, ey) / denominator
  const u = cross(wx, wy, dx, dy) / denominator
  return t > 0 && t < 1 && u >= 0 && u <= 1
}

/**
 * 픽셀 p 에 광원 점들 가운데 막힘없이 닿는 점의 비율(0~1). 셰이더가 픽셀마다 하는 계산이다.
 * 광원 점이 하나도 없으면 0.
 */
export function shadowFraction(
  p: Point,
  samples: readonly Point[],
  walls: readonly Segment[],
): number {
  if (samples.length === 0) return 0
  let visible = 0
  for (const sample of samples) {
    if (!walls.some((wall) => segmentBlocks(sample, p, wall))) visible++
  }
  return visible / samples.length
}
