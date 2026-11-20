import { closestPoint, type Point, type Segment } from './geometry.ts'
import type { Bounds } from './visibility.ts'

/** 구체의 가장 작은 반지름 (px). 광원 크기가 이보다 작으면 이 크기로 그린다 */
export const MIN_ORB_RADIUS = 7
/** 벽 굵기(6px)의 절반 (px). 구체는 벽의 가운데 선분에서 이만큼 더 떨어진다 */
export const WALL_HALF_THICKNESS = 3

/** 한 걸음의 최대 거리 (px). 충돌 반지름(최소 10)보다 작아서 얇은 벽을 건너뛸 수 없다 */
const STEP = 3
/** 한 번의 이동에서 걷는 최대 걸음 수 */
const MAX_STEPS = 2000
/** 한 걸음에 실제로 이만큼도 못 움직이면(벽에 밀려 제자리) 막힌 것으로 보고 멈춘다 (px) */
const MIN_MOVE = 1e-7
/** 겹침을 푸는 최대 반복 횟수. 하나를 풀면 다른 벽과 겹칠 수 있고, 벽 둘이 뾰족하게 만나는 곳에서는 천천히 맞춰져서 넉넉히 둔다(밀 게 없으면 바로 끝남) */
const MAX_PUSH_ITERATIONS = 128
/** 이만큼 이내의 겹침은 계산 오차로 보고 밀지 않는다 (px) */
const OVERLAP_SLACK = 1e-9

/** 보이는 구체의 반지름: 광원 크기, 단 `MIN_ORB_RADIUS` 보다 작을 수 없다 */
export function orbRadius(lightSize: number): number {
  return Math.max(MIN_ORB_RADIUS, lightSize)
}

/** 추가 광원끼리 구체가 맞닿지 않도록 더 두는 간격 (px). 번지는 빛(글로우)이 붙어 보이지 않게 한다 */
export const ORB_GAP = 7

/** 같은 크기의 두 구체 중심 사이의 최소 거리: 구체 지름 + `ORB_GAP` */
export function lightsApart(lightSize: number): number {
  return 2 * orbRadius(lightSize) + ORB_GAP
}

/**
 * 벽 그리기를 끝낼 때 시작점에 있던 기본 광원을 끝점의 반대쪽으로 미는 거리 (px). 가장 작은 광원이 벽에서 떨어져야
 * 하는 거리(구체 반지름 7 + 벽 두께의 절반 3)와 같다. 사각형의 시작 모서리에서는 대각선 바깥으로 이만큼 가면 벽과
 * 겹치지 않고, 더 큰 광원은 모자란 만큼 `pushOut` 이 같은 쪽으로 마저 민다.
 */
export const RELEASE_NUDGE = MIN_ORB_RADIUS + WALL_HALF_THICKNESS

/**
 * `position` 을 `from` 에서 멀어지는 쪽으로 `distance` 만큼 민 자리. 벽을 그리고 놓을 때 시작점에 서 있는 광원을 끝점의
 * 반대쪽으로 밀어 사각형·선 바깥에 두려는 것이다(벽 위에 정확히 걸치면 `pushOut` 이 어느 쪽으로 밀지 정할 수 없어서
 * 사각형 안쪽으로 밀려 갇힐 수 있다). 두 점이 같거나 숫자가 아니면 방향이 없으니 그대로 둔다.
 */
export function nudgeAway(position: Point, from: Point, distance = RELEASE_NUDGE): Point {
  const dx = position.x - from.x
  const dy = position.y - from.y
  const length = Math.hypot(dx, dy)
  if (!(length > 1e-9)) return { x: position.x, y: position.y }
  return { x: position.x + (dx / length) * distance, y: position.y + (dy / length) * distance }
}

/** 구체 중심이 벽의 가운데 선분에서 떨어져야 하는 거리 */
function reachOf(lightSize: number): number {
  return orbRadius(lightSize) + WALL_HALF_THICKNESS
}

/** 값을 [radius, size − radius] 로 가둔다. 캔버스가 너무 작으면 가운데, NaN 은 radius */
function confine(value: number, size: number, radius: number): number {
  if (size < 2 * radius) return size / 2
  return value > radius ? Math.min(value, size - radius) : radius
}

function confinePoint(p: Point, radius: number, bounds: Bounds): Point {
  return { x: confine(p.x, bounds.width, radius), y: confine(p.y, bounds.height, radius) }
}

/**
 * 벽과 겹친 구체를 가장 가까운 빈자리로 민다. 구체 중심은 벽의 가운데 선분에서 충돌 반지름 이상,
 * 화면 가장자리에서 구체 반지름 이상 떨어진다. 벽 위에 정확히 있으면 벽에 수직인 쪽으로 민다.
 * 길이 0 인 벽은 무시한다. 이미 빈자리면 그대로(가장자리 안으로만 가둔다).
 * `others` 는 같은 크기의 다른 구체들의 중심이다. 구체끼리도 중심이 `lightsApart`(지름 + `ORB_GAP`) 이상 떨어지도록 밀되
 * 다른 구체는 움직이지 않는다(정확히 겹치면 오른쪽으로 민다).
 */
export function pushOut(
  position: Point,
  lightSize: number,
  walls: readonly Segment[],
  bounds: Bounds,
  others: readonly Point[] = [],
): Point {
  const radius = orbRadius(lightSize)
  const reach = reachOf(lightSize)
  const apart = lightsApart(lightSize)
  let p = confinePoint(position, radius, bounds)
  for (let iteration = 0; iteration < MAX_PUSH_ITERATIONS; iteration++) {
    // 겹친 것 가운데 가장 깊이 겹친 하나만 밀고 다시 본다. 겹친 벽을 차례로 모두 밀면, 사각형 같은 볼록한
    // 모서리에서 벽 끝점 쪽 밀어내기가 면을 따라 미끄러지던 걸음을 되돌려서 모서리 앞에서 멈춰 버린다
    let deepest = 0
    let push: Point | null = null
    for (const wall of walls) {
      const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y)
      if (length === 0) continue
      const closest = closestPoint(p, wall)
      const gap = Math.hypot(p.x - closest.x, p.y - closest.y)
      if (gap >= reach - OVERLAP_SLACK) continue
      const overlap = reach - gap
      if (overlap <= deepest) continue
      // 가장 가까운 점에서 멀어지는 쪽. 거의 0 이면 벽에 수직인 쪽
      const nx = gap > 1e-9 ? (p.x - closest.x) / gap : -(wall.b.y - wall.a.y) / length
      const ny = gap > 1e-9 ? (p.y - closest.y) / gap : (wall.b.x - wall.a.x) / length
      deepest = overlap
      push = { x: nx * overlap, y: ny * overlap }
    }
    for (const other of others) {
      const gap = Math.hypot(p.x - other.x, p.y - other.y)
      if (gap >= apart - OVERLAP_SLACK) continue
      const overlap = apart - gap
      if (overlap <= deepest) continue
      const nx = gap > 1e-9 ? (p.x - other.x) / gap : 1
      const ny = gap > 1e-9 ? (p.y - other.y) / gap : 0
      deepest = overlap
      push = { x: nx * overlap, y: ny * overlap }
    }
    if (push === null) break
    p = confinePoint({ x: p.x + push.x, y: p.y + push.y }, radius, bounds)
  }
  return p
}

/** 겹침을 풀어도 이만큼(px) 넘게 벽·다른 구체와 겹쳐 있으면 설 자리가 없는(갇힌) 것으로 본다. 뾰족하게 만나는 벽 사이에 남는 0.1px 남짓의 오차보다 크게 잡는다 */
export const TRAPPED_OVERLAP = 1
/** 갇힌 구체가 빈자리를 찾을 때 반지름을 이만큼(px)씩 넓혀 간다 */
const ESCAPE_RING_STEP = 4
/** 반지름마다 둘레의 이만큼의 방향을 살핀다 */
const ESCAPE_DIRECTIONS = 24
/** 빈자리로 보는 겹침의 한도 (px). 겹침이 전혀 없는 자리만 빈자리다 */
const FREE_OVERLAP = 1e-6

/** 중심이 `p` 인 구체가 벽·다른 구체와 가장 깊게 겹친 길이 (겹치지 않으면 0) */
function deepestOverlap(
  p: Point,
  lightSize: number,
  walls: readonly Segment[],
  others: readonly Point[],
): number {
  const reach = reachOf(lightSize)
  const apart = lightsApart(lightSize)
  let deepest = 0
  for (const wall of walls) {
    if (wall.a.x === wall.b.x && wall.a.y === wall.b.y) continue // 길이 0 인 벽은 무시
    const closest = closestPoint(p, wall)
    deepest = Math.max(deepest, reach - Math.hypot(p.x - closest.x, p.y - closest.y))
  }
  for (const other of others) {
    deepest = Math.max(deepest, apart - Math.hypot(p.x - other.x, p.y - other.y))
  }
  return deepest
}

/**
 * 구체를 `pushOut` 으로 벽·다른 구체와 안 겹치게 민다. 그래도 겹쳐 있으면(`TRAPPED_OVERLAP` 초과: 벽 사이가 구체보다
 * 좁아서 설 자리가 없는 갇힌 구체) 그 둘레를 반지름 `ESCAPE_RING_STEP` 씩 넓혀 가며 겹침이 전혀 없는 가장 가까운 빈자리를
 * 찾아 그리로 옮긴다(벽을 건너 나온다). 화면 어디에도 빈자리가 없으면 `pushOut` 결과를 그대로 돌려준다.
 * 가운데 선분이 아니라 닿는 지점만 보기 때문에 사각형 안에 갇혔으면 사각형 바로 바깥으로 나온다.
 */
export function escapeTrap(
  position: Point,
  lightSize: number,
  walls: readonly Segment[],
  bounds: Bounds,
  others: readonly Point[] = [],
): Point {
  const pushed = pushOut(position, lightSize, walls, bounds, others)
  if (deepestOverlap(pushed, lightSize, walls, others) <= TRAPPED_OVERLAP) return pushed
  const radius = orbRadius(lightSize)
  const farthest = Math.hypot(bounds.width, bounds.height)
  for (let ring = ESCAPE_RING_STEP; ring <= farthest; ring += ESCAPE_RING_STEP) {
    let best: Point | null = null
    let bestDistance = Infinity
    // 반지름이 바뀔 때마다 방향을 반 칸씩 비껴서, 늘 같은 방향만 살피지 않게 한다
    const offset = (ring / ESCAPE_RING_STEP) % 2 === 0 ? 0.5 : 0
    for (let k = 0; k < ESCAPE_DIRECTIONS; k++) {
      const angle = ((k + offset) / ESCAPE_DIRECTIONS) * 2 * Math.PI
      const candidate = confinePoint(
        { x: pushed.x + Math.cos(angle) * ring, y: pushed.y + Math.sin(angle) * ring },
        radius,
        bounds,
      )
      if (deepestOverlap(candidate, lightSize, walls, others) > FREE_OVERLAP) continue
      const distance = Math.hypot(candidate.x - pushed.x, candidate.y - pushed.y)
      if (distance < bestDistance) {
        best = candidate
        bestDistance = distance
      }
    }
    if (best !== null) return best
  }
  return pushed
}

/** 이만큼의 걸음마다 오간 길이와 실제로 나아간 거리를 비교한다 */
const OSCILLATION_WINDOW = 8
/** 한 창에서 나아간 거리가 오간 길이의 이 비율보다 작으면 제자리를 오가는 것으로 보고 멈춘다. 벽을 따라 미끄러질 때는 길과 거리가 거의 같다 */
const OSCILLATION_RATIO = 0.25

/**
 * 구체를 목표 쪽으로 최대한 옮긴다. 3px 이하의 걸음으로 나눠 걸으며 걸음마다 겹침을 푼다
 * (그래서 벽에 막혀 벽을 따라 미끄러지고, 빠른 이동에서도 얇은 벽을 건너뛰지 않는다).
 * 한 걸음에 거의 못 움직이면(벽에 밀려 제자리) 막힌 것이니 멈춘다. 마우스를 따라다니는 구체라서 프레임마다 부른다.
 * `others`(다른 구체들의 중심)에도 벽처럼 막혀 둘레를 따라 미끄러진다.
 *
 * 걸어서는 설 수 없는 자리(겹침이 풀어도 `TRAPPED_OVERLAP` 초과)로 들어가지 않고 그 앞에서 멈춘다. 걸어 들어가게 두면 거의 평행한
 * 좁은 길에서 구체가 지름보다 좁은 곳까지 파고들어 끼는데, 그러면 벽을 새로 그린 것처럼 갇힌 것으로 보이기 때문이다.
 * 이미 설 수 있는 자리(겹침이 `TRAPPED_OVERLAP` 이하)에서는 출발 자리를 다시 밀지 않는다: 꽉 끼는 곳에서 프레임마다 밀리며 떨리지 않게 한다.
 * 겹침이 심해 설 수 없는 자리에서 부르면 겹침만 풀어 두고(`pushOut`) 걷지 않는다. 설 자리가 없는데 걸으면 매 걸음 겹침을 못 풀어
 * 최대 걸음 수를 다 쓰고 프레임이 크게 느려진다. 벽이 바뀌는 등으로 설 자리를 잃은 구체를 빈자리로 내보내는 것은 `escapeTrap` 이다.
 * 걸음만 이어지고 나아가지 못하면(좁은 틈에서 두 자리를 오감) 그 걸음들을 시작한 자리에서 멈춘다: 프레임마다 같은 자리에 서서 떨리지 않는다.
 */
export function moveOrb(
  from: Point,
  target: Point,
  lightSize: number,
  walls: readonly Segment[],
  bounds: Bounds,
  others: readonly Point[] = [],
): Point {
  const inBounds = confinePoint(from, orbRadius(lightSize), bounds)
  const standing =
    inBounds.x === from.x &&
    inBounds.y === from.y &&
    deepestOverlap(from, lightSize, walls, others) <= TRAPPED_OVERLAP
  let p = standing ? { x: from.x, y: from.y } : pushOut(from, lightSize, walls, bounds, others)
  if (deepestOverlap(p, lightSize, walls, others) > TRAPPED_OVERLAP) return p
  let windowStart = p
  let path = 0
  let walked = 0
  for (let i = 0; i < MAX_STEPS; i++) {
    const dx = target.x - p.x
    const dy = target.y - p.y
    const distance = Math.hypot(dx, dy)
    if (!(distance > 1e-9)) break
    const step = Math.min(STEP, distance)
    const next = pushOut(
      { x: p.x + (dx / distance) * step, y: p.y + (dy / distance) * step },
      lightSize,
      walls,
      bounds,
      others,
    )
    if (deepestOverlap(next, lightSize, walls, others) > TRAPPED_OVERLAP) break
    const moved = Math.hypot(next.x - p.x, next.y - p.y)
    p = next
    if (moved < MIN_MOVE) break
    path += moved
    if (++walked === OSCILLATION_WINDOW) {
      const net = Math.hypot(p.x - windowStart.x, p.y - windowStart.y)
      if (net < OSCILLATION_RATIO * path) return windowStart
      windowStart = p
      path = 0
      walked = 0
    }
  }
  return p
}
