// 빛과 그림자 (WebGL) 검증 스크립트. `npm run verify:light-shadow` 로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
// 앞부분은 이 폴더로 복사해 온 계산 파일(geometry, visibility, collision, follow, lights, walls)의 검사이고,
// 뒷부분은 셰이더를 그대로 옮긴 CPU 판(gl-data.ts)과 벤치 도우미(bench.ts)의 검사다.
// 셰이더 자체는 Node 에서 못 돌려서 화면은 브라우저에서 확인한다.
import {
  HIT_TOLERANCE,
  MAX_WALLS,
  MIN_WALL_LENGTH,
  SNAP_RADIUS,
  canDraw,
  distanceToSegment,
  dragSegments,
  eraseAt,
  finishDraw,
  rayHit,
  segmentIntersection,
  snapToWalls,
  wallAt,
  wallsNeeded,
  type Point,
  type Segment,
} from './geometry.ts'
import {
  MIN_ORB_RADIUS,
  ORB_GAP,
  RELEASE_NUDGE,
  TRAPPED_OVERLAP,
  WALL_HALF_THICKNESS,
  escapeTrap,
  lightsApart,
  moveOrb,
  nudgeAway,
  orbRadius,
  pushOut,
} from './collision.ts'
import { SNAP_DISTANCE, STUCK_MOVE, approach, targetAfterMove } from './follow.ts'
import { defaultWalls } from './walls.ts'
import { SEGMENT_SLOTS, packSegments, segmentBlocks, shadowFraction } from './gl-data.ts'
import { benchLightPosition, compareImages, summarize } from './bench.ts'
import {
  EXTRA_LIGHT_COLORS,
  GRAB_MARGIN,
  MAX_EXTRA_LIGHTS,
  addLight,
  escapeLights,
  extraLightSpot,
  pickLight,
  removeLight,
  type ExtraLight,
} from './lights.ts'
import {
  SAMPLE_COUNT,
  boundsWalls,
  lightSamples,
  visibilityPolygon,
  type Bounds,
} from './visibility.ts'

const results: { name: string; error?: string }[] = []

function check(name: string, fn: () => void) {
  try {
    fn()
    results.push({ name })
    console.log(`✓ ${name}`)
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    results.push({ name, error })
    console.log(`✗ ${name}\n    ${error}`)
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function equal<T>(actual: T, expected: T, label = '') {
  if (actual !== expected) {
    throw new Error(
      `${label} 기대 ${JSON.stringify(expected)}, 실제 ${JSON.stringify(actual)}`.trim(),
    )
  }
}

function near(actual: number, expected: number, tolerance = 1e-9, label = '') {
  assert(
    Math.abs(actual - expected) <= tolerance,
    `${label} 기대 ${expected}, 실제 ${actual} (허용 ${tolerance})`.trim(),
  )
}

function report() {
  const failed = results.filter((r) => r.error)
  console.log(`\n${results.length - failed.length}/${results.length} 통과`)
  if (failed.length > 0) throw new Error(`${failed.length}개 검사가 실패했습니다`)
}

const pt = (x: number, y: number): Point => ({ x, y })
const seg = (ax: number, ay: number, bx: number, by: number): Segment => ({
  a: pt(ax, ay),
  b: pt(bx, by),
})

// ---- 선분 계산 ----
check('geometry: 점과 선분 사이의 거리', () => {
  const s = seg(0, 0, 10, 0)
  near(distanceToSegment(pt(5, 3), s), 3, 1e-12, '가운데 위')
  near(distanceToSegment(pt(-4, 3), s), 5, 1e-12, '왼쪽 끝점까지')
  near(distanceToSegment(pt(14, -3), s), 5, 1e-12, '오른쪽 끝점까지')
  near(distanceToSegment(pt(5, 6), seg(2, 2, 2, 2)), 5, 1e-12, '길이 0 인 선분')
  near(distanceToSegment(pt(5, 0), s), 0, 1e-12, '선분 위')
})

check('geometry: 반직선과 선분이 만나는 곳', () => {
  const origin = pt(0, 0)
  const right = pt(1, 0)
  equal(rayHit(origin, right, seg(5, -1, 5, 1)), 5, '앞쪽 세로 선분')
  equal(rayHit(origin, right, seg(5, 2, 5, 3)), null, '빗나감')
  equal(rayHit(origin, right, seg(-5, -1, -5, 1)), null, '뒤쪽')
  equal(rayHit(origin, right, seg(1, 1, 9, 1)), null, '평행')
  equal(rayHit(origin, right, seg(5, 0, 5, 5)), 5, '선분 끝점에 닿음')
  equal(rayHit(origin, pt(2, 0), seg(5, -1, 5, 1)), 2.5, '방향 벡터의 길이가 곱해짐')
  equal(rayHit(origin, right, seg(5, 0, 5, 0)), null, '길이 0 인 선분')
})

check('geometry: 두 선분이 만나는 점', () => {
  const at = (p: Point | null) => (p === null ? null : `${p.x},${p.y}`)
  equal(at(segmentIntersection(seg(0, 0, 10, 10), seg(0, 10, 10, 0))), '5,5', 'X 모양')
  equal(at(segmentIntersection(seg(0, 0, 10, 0), seg(5, 0, 5, 5))), '5,0', 'T 모양(끝이 닿음)')
  equal(at(segmentIntersection(seg(0, 0, 10, 0), seg(10, 0, 10, 5))), '10,0', '끝점끼리 닿음')
  equal(at(segmentIntersection(seg(0, 0, 10, 0), seg(0, 5, 10, 5))), null, '평행')
  equal(at(segmentIntersection(seg(0, 0, 10, 0), seg(5, 1, 5, 5))), null, '닿지 않음')
  equal(at(segmentIntersection(seg(0, 0, 10, 0), seg(20, -5, 20, 5))), null, '연장선에서만 만남')
  equal(at(segmentIntersection(seg(0, 0, 10, 0), seg(3, 0, 7, 0))), null, '겹치는 평행선')
  equal(at(segmentIntersection(seg(5, 5, 5, 5), seg(0, 0, 10, 10))), null, '길이 0')
})

check('geometry: 클릭한 자리의 벽 찾기', () => {
  const walls = [seg(0, 0, 100, 0), seg(0, 10, 100, 10)]
  equal(wallAt(walls, pt(50, 2)), 0, '위쪽 벽에 가까움')
  equal(wallAt(walls, pt(50, 8)), 1, '아래쪽 벽에 가까움')
  equal(wallAt(walls, pt(50, 5), 20), 0, '같은 거리면 먼저 나온 벽')
  equal(wallAt(walls, pt(50, 50)), -1, '둘 다 멀면 없음')
  equal(wallAt([], pt(0, 0)), -1, '벽이 없음')
  equal(wallAt(walls, pt(50, -HIT_TOLERANCE)), 0, '톨러런스 경계는 포함')
  equal(wallAt(walls, pt(50, -HIT_TOLERANCE - 0.01)), -1, '톨러런스를 넘으면 없음')
})

check('geometry: 선 그리기가 끝났을 때 — 길면 벽을 더하고, 짧으면 아무것도 안 함', () => {
  const walls = [seg(0, 0, 100, 0), seg(0, 50, 100, 50)]
  const added = finishDraw(walls, 'line', pt(10, 10), pt(10 + MIN_WALL_LENGTH, 10))
  equal(added.length, 3, '길이 4 이면 벽이 늘어남')
  equal(JSON.stringify(added[2]), JSON.stringify(seg(10, 10, 10 + MIN_WALL_LENGTH, 10)), '끝점')
  const diagonal = finishDraw(walls, 'line', pt(0, 0), pt(30, 40))
  equal(diagonal.length, 3, '대각선 길이 50')
  const tooShort = finishDraw(walls, 'line', pt(300, 300), pt(300, 300 + MIN_WALL_LENGTH - 0.01))
  equal(tooShort.length, 2, '짧으면 그대로')
  const clickOnWall = finishDraw(walls, 'line', pt(50, 51), pt(50, 52))
  equal(clickOnWall.length, 2, '벽 위를 짧게 눌러도 지워지지 않음(지우기는 삭제 도구로만)')
  assert(clickOnWall !== walls, '입력과 다른 새 배열')
  equal(walls.length, 2, '입력 배열은 바뀌지 않음')
  equal(finishDraw([], 'line', pt(1, 1), pt(1, 1)).length, 0, '벽이 없는 상태에서도 안 깨짐')
})

check('geometry: 삭제 도구 — 누른 자리의 벽 하나를 지움', () => {
  const walls = [seg(0, 0, 100, 0), seg(0, 50, 100, 50)]
  const erased = eraseAt(walls, pt(50, 52))
  equal(erased.length, 1, '가까운 벽이 지워짐')
  equal(JSON.stringify(erased[0]), JSON.stringify(walls[0]), '다른 벽은 그대로')
  equal(eraseAt(walls, pt(50, 52 + HIT_TOLERANCE)).length, 2, '멀면 그대로')
  equal(eraseAt(walls, pt(50, 50 + HIT_TOLERANCE)).length, 1, '톨러런스 경계는 포함')
  equal(walls.length, 2, '입력 배열은 바뀌지 않음')
  equal(eraseAt([], pt(0, 0)).length, 0, '벽이 없어도 안 깨짐')
  const crossing = [seg(0, 0, 100, 100), seg(0, 100, 100, 0)]
  equal(eraseAt(crossing, pt(50, 50)).length, 1, '겹친 자리에서도 하나만 지움')
})

check('geometry: 사각형 — 끌어서 네 변(벽 4개)을 만들고, 어느 방향으로 끌어도 같음', () => {
  const sides = (p: Segment[]) => p.map((s) => `${s.a.x},${s.a.y}-${s.b.x},${s.b.y}`).join(' ')
  const down = finishDraw([], 'rect', pt(10, 20), pt(110, 70))
  equal(down.length, 4, '변 4개')
  equal(sides(down), '10,20-110,20 110,20-110,70 110,70-10,70 10,70-10,20', '위·오른쪽·아래·왼쪽')
  const up = finishDraw([], 'rect', pt(110, 70), pt(10, 20))
  equal(
    sides(up),
    '110,70-10,70 10,70-10,20 10,20-110,20 110,20-110,70',
    '반대 방향도 네 변이 닫힘',
  )
  const first = down[0]
  const last = down[3]
  equal(JSON.stringify(first.a), JSON.stringify(last.b), '마지막 변이 첫 변의 시작으로 돌아옴')
  const base = [seg(0, 0, 5, 5)]
  equal(finishDraw(base, 'rect', pt(0, 0), pt(50, 50)).length, 5, '기존 벽 뒤에 더해짐')
  equal(base.length, 1, '입력 배열은 바뀌지 않음')
  const flat = finishDraw(base, 'rect', pt(0, 0), pt(100, MIN_WALL_LENGTH - 0.01))
  equal(flat.length, 1, '한 변이 너무 짧으면 안 만듦')
  const narrow = finishDraw(base, 'rect', pt(0, 0), pt(MIN_WALL_LENGTH - 0.01, 100))
  equal(narrow.length, 1, '너비가 너무 짧아도 안 만듦')
  const minimal = finishDraw([], 'rect', pt(0, 0), pt(MIN_WALL_LENGTH, MIN_WALL_LENGTH))
  equal(minimal.length, 4, '두 변이 딱 최소 길이면 만들어짐')
})

check('geometry: 벽은 최대 50개 — 모자라면 못 만들고, 사각형은 4칸이 필요함', () => {
  equal(MAX_WALLS, 50)
  equal(wallsNeeded('line'), 1)
  equal(wallsNeeded('rect'), 4)
  const make = (count: number): Segment[] =>
    Array.from({ length: count }, (_, i) => seg(0, i * 30, 100, i * 30))
  const line = (walls: readonly Segment[]) => finishDraw(walls, 'line', pt(300, 300), pt(400, 300))
  const rect = (walls: readonly Segment[]) => finishDraw(walls, 'rect', pt(300, 300), pt(400, 400))
  equal(line(make(0)).length, 1, '0개 → 1개')
  equal(line(make(49)).length, 50, '49개 → 50개')
  const full = make(50)
  const kept = line(full)
  equal(kept.length, 50, '50개에서는 늘지 않음')
  equal(JSON.stringify(kept), JSON.stringify(full), '내용도 그대로')
  assert(kept !== full, '입력과 다른 새 배열')
  equal(line(make(55)).length, 55, '이미 넘친 상태에서도 늘지 않음')
  equal(rect(make(46)).length, 50, '46개 + 사각형 = 50개')
  equal(rect(make(47)).length, 47, '47개면 사각형 4개가 안 들어가서 통째로 안 만듦')
  equal(rect(make(50)).length, 50, '가득 차면 사각형도 안 만듦')
  equal(canDraw(0, 'rect'), true)
  equal(canDraw(46, 'rect'), true, '딱 맞음')
  equal(canDraw(47, 'rect'), false)
  equal(canDraw(49, 'line'), true)
  equal(canDraw(50, 'line'), false)
  equal(eraseAt(full, pt(50, 61)).length, 49, '가득 차도 삭제 도구로 지워짐')
  equal(full.length, 50, '입력 배열은 바뀌지 않음')
})

check('geometry: 붙이기 — 반경(4px) 안의 벽 끝점에 정확히 붙고, 밖이면 그대로', () => {
  equal(SNAP_RADIUS, 4)
  const walls = [
    seg(100, 100, 300, 100),
    seg(300, 100, 300, 300),
    seg(600, 100, 700, 100),
    seg(606, 100, 700, 200),
  ]
  const at = (p: Point, x: number, y: number, label: string) =>
    assert(p.x === x && p.y === y, `${label}: (${p.x}, ${p.y}) 가 아니라 (${x}, ${y}) 이어야 함`)
  at(snapToWalls(pt(301, 100.5), walls), 300, 100, '끝점 바로 옆')
  at(snapToWalls(pt(300, 100), walls), 300, 100, '이미 끝점 위')
  at(
    snapToWalls(pt(300, 104), walls),
    300,
    100,
    '반경 경계(거리 4)는 붙음 — 벽 몸통 위여도 끝점이 먼저',
  )
  at(snapToWalls(pt(310, 100), walls, 12), 300, 100, '반경을 넘겨주면 그 반경')
  at(snapToWalls(pt(603, 100), walls), 600, 100, '가까운 끝점: 같은 거리면 앞 번호')
  at(snapToWalls(pt(604, 100), walls), 606, 100, '가까운 끝점: 더 가까운 쪽')
  at(snapToWalls(pt(301, 100.5), walls, 0.5), 301, 100.5, '반경을 줄여 주면 그 반경')
  const farInput = pt(500, 500)
  const far = snapToWalls(farInput, walls)
  assert(far !== farInput, '붙지 않아도 새 점을 돌려줌')
  at(far, 500, 500, '멀면 그대로')
  const none = snapToWalls(pt(7, 9), [])
  at(none, 7, 9, '벽이 없으면 그대로')
  const input = pt(301, 100.5)
  const copy = snapToWalls(input, walls)
  assert(copy !== input && input.x === 301 && input.y === 100.5, '넘겨준 점은 안 바뀜')
})

check('geometry: 붙이기 — 끝점이 없으면 벽 몸통의 가장 가까운 점에 붙음', () => {
  const walls = [seg(100, 100, 300, 100)]
  const onBody = snapToWalls(pt(200, 102.5), walls)
  assert(
    onBody.x === 200 && onBody.y === 100,
    `몸통 위 (200, 100) 이어야 함: ${JSON.stringify(onBody)}`,
  )
  const edge = snapToWalls(pt(150, 96), walls)
  assert(edge.x === 150 && edge.y === 100, `반경 경계(거리 4)는 붙음: ${JSON.stringify(edge)}`)
  const slanted = [seg(100, 100, 300, 200)]
  const foot = snapToWalls(pt(190, 143), slanted)
  assert(distanceToSegment(foot, slanted[0]) < 1e-9, '비스듬한 벽에서도 벽 위의 점')
  assert(Math.hypot(foot.x - 190, foot.y - 143) <= SNAP_RADIUS, '반경 안에서만 움직임')
  const out = snapToWalls(pt(200, 105), walls)
  assert(out.x === 200 && out.y === 105, '반경 밖은 그대로')
})

check('geometry: 붙이기 — 1px 떨어져 새던 틈이 붙이면 막힘', () => {
  const box: Bounds = { width: 400, height: 400 }
  const horizontal = seg(100, 100, 300, 100)
  const light = pt(320, 80)
  const behind = pt(251.75, 150.875) // 빛에서 1px 틈(가로 벽 끝 (300, 100) 과 세로 벽 시작 (301, 100.5) 사이의 가운데)을 지나 닿는 자리
  const drawn = pt(301, 100.5) // 가로 벽의 끝(300, 100)에 붙이려다 1px 어긋난 시작점
  const leaking = [horizontal, { a: drawn, b: pt(301, 300) }]
  assert(
    pointInPolygon(behind, visibilityPolygon(light, leaking, box)),
    '붙이기 전에는 틈으로 빛이 샘',
  )
  const snapped = snapToWalls(drawn, [horizontal])
  const sealed = [horizontal, { a: snapped, b: pt(301, 300) }]
  assert(!pointInPolygon(behind, visibilityPolygon(light, sealed, box)), '붙이면 빛이 안 샘')
})

check('geometry: 그리는 중에 보여 줄 선분 — 선은 1개, 사각형은 4개', () => {
  const line = dragSegments('line', pt(1, 2), pt(30, 40))
  equal(line.length, 1)
  equal(JSON.stringify(line[0]), JSON.stringify(seg(1, 2, 30, 40)))
  const tiny = dragSegments('line', pt(5, 5), pt(5, 5))
  equal(tiny.length, 1, '아직 안 움직여도 선분 하나(길이 0)')
  const rect = dragSegments('rect', pt(10, 20), pt(110, 70))
  equal(
    JSON.stringify(rect),
    JSON.stringify(finishDraw([], 'rect', pt(10, 20), pt(110, 70))),
    '완성될 사각형과 같음',
  )
  equal(dragSegments('rect', pt(5, 5), pt(5, 5)).length, 4, '아직 안 움직여도 변 4개(길이 0)')
})

// ---- 가시 영역 다각형 ----
/** 고정 난수: 같은 시드는 같은 수열 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function polygonArea(polygon: readonly Point[]): number {
  let sum = 0
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length]
    sum += p.x * q.y - q.x * p.y
  })
  return Math.abs(sum) / 2
}

/** 짝수-홀수 규칙으로 점이 다각형 안인지 */
function pointInPolygon(p: Point, polygon: readonly Point[]): boolean {
  let inside = false
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  })
  return inside
}

/** 기준 구현: 광원에서 점까지의 선분이 어떤 벽과도 안 만나면 보인다 (정의 그대로, 느림) */
function visibleByDefinition(light: Point, target: Point, walls: readonly Segment[]): boolean {
  const direction = pt(target.x - light.x, target.y - light.y)
  return walls.every((wall) => {
    const t = rayHit(light, direction, wall)
    return t === null || t >= 1
  })
}

/** 기준 비교에서 빼는 점: 그림자 경계에 너무 가까워 어느 쪽이든 맞다고 할 수 있는 점 */
function nearBoundary(light: Point, target: Point, walls: readonly Segment[]): boolean {
  if (Math.hypot(target.x - light.x, target.y - light.y) < 1e-3) return true
  const angle = Math.atan2(target.y - light.y, target.x - light.x)
  return walls.some((wall) => {
    if (distanceToSegment(target, wall) < 1e-3) return true
    return [wall.a, wall.b].some((end) => {
      const endAngle = Math.atan2(end.y - light.y, end.x - light.x)
      const diff = Math.abs(Math.atan2(Math.sin(angle - endAngle), Math.cos(angle - endAngle)))
      return diff < 1e-3
    })
  })
}

const BOX: Bounds = { width: 200, height: 100 }

check('visibility: 벽이 없으면 다각형은 캔버스 전체', () => {
  const polygon = visibilityPolygon(pt(30, 40), [], BOX)
  near(polygonArea(polygon), 200 * 100, 1e-6, '넓이')
  for (const p of polygon) {
    assert(
      p.x >= -1e-9 && p.x <= 200 + 1e-9 && p.y >= -1e-9 && p.y <= 100 + 1e-9,
      '캔버스 밖 꼭짓점',
    )
  }
  equal(boundsWalls(BOX).length, 4, '경계는 선분 4개')
})

check('visibility: 벽 하나 — 벽 뒤는 그림자, 경계는 벽 끝점을 지남', () => {
  const light = pt(50, 50)
  const wall = seg(100, 30, 100, 70)
  const polygon = visibilityPolygon(light, [wall], BOX)
  assert(!pointInPolygon(pt(150, 50), polygon), '벽 바로 뒤는 그림자')
  assert(pointInPolygon(pt(90, 50), polygon), '벽 앞은 밝음')
  assert(pointInPolygon(pt(150, 5), polygon), '벽 위쪽 옆은 밝음')
  assert(pointInPolygon(pt(150, 95), polygon), '벽 아래쪽 옆은 밝음')
  // 광원에서 끝점 (100,30) 을 지나는 반직선(방향 (50,-20))이 위 경계 y=0 과 만나는 곳.
  // 끝점 양옆으로 1e-5 rad 비껴 쏜 광선이라 그 자리에서 거리 × 1e-5 (약 1.3e-3) 안쪽으로 어긋날 수 있다
  assert(
    polygon.some((p) => Math.abs(p.x - 175) < 0.01 && Math.abs(p.y) < 0.01),
    '그림자 경계가 위 경계의 (175,0) 에 닿음',
  )
})

check('visibility: ㄱ자 벽의 모서리 둘레에서 빛이 새지 않음', () => {
  const box: Bounds = { width: 200, height: 120 }
  const walls = [seg(100, 20, 100, 60), seg(100, 60, 140, 60)]
  const polygon = visibilityPolygon(pt(60, 100), walls, box)
  assert(!pointInPolygon(pt(120, 50), polygon), '모서리 안쪽은 가려짐')
  assert(pointInPolygon(pt(120, 90), polygon), '아래쪽은 보임')
  assert(!pointInPolygon(pt(150, 50), polygon), '가로 벽(100~140)에 막힘')
  assert(pointInPolygon(pt(170, 50), polygon), '가로 벽 끝을 돌아 들어온 빛')
  assert(!pointInPolygon(pt(100.5, 40), polygon), '세로 벽 바로 뒤')
})

check('visibility: 서로 가로지르는 벽(X 모양)에서도 그림자가 맞음', () => {
  const walls = [seg(80, 20, 140, 80), seg(80, 80, 140, 20)]
  const light = pt(30, 50)
  const polygon = visibilityPolygon(light, walls, BOX)
  for (const target of [
    pt(105, 50),
    pt(115, 50),
    pt(150, 50),
    pt(100, 45),
    pt(100, 55),
    pt(100, 50),
    pt(120, 30),
  ]) {
    equal(
      pointInPolygon(target, polygon),
      visibleByDefinition(light, target, walls),
      `${target.x},${target.y}`,
    )
  }
  assert(pointInPolygon(pt(90, 50), polygon), 'X 의 열린 쪽은 밝음')
  assert(!pointInPolygon(pt(120, 50), polygon), 'X 의 교점 뒤는 그림자')
})

check(
  'visibility: 임의의 벽·광원·점 — 다각형 안인 것과 정의대로 보이는 것이 같음 (300가지)',
  () => {
    const rng = mulberry32(2026)
    let compared = 0
    for (let c = 0; c < 300; c++) {
      const box: Bounds = { width: 100 + rng() * 300, height: 100 + rng() * 200 }
      const at = () => pt(rng() * box.width, rng() * box.height)
      const walls = Array.from({ length: 1 + Math.floor(rng() * 8) }, () => ({ a: at(), b: at() }))
      const light = at()
      const polygon = visibilityPolygon(light, walls, box)
      for (let i = 0; i < 40; i++) {
        const target = at()
        if (nearBoundary(light, target, walls)) continue
        compared++
        equal(
          pointInPolygon(target, polygon),
          visibleByDefinition(light, target, walls),
          `케이스 ${c} 점 (${target.x.toFixed(3)}, ${target.y.toFixed(3)}) 광원 (${light.x.toFixed(3)}, ${light.y.toFixed(3)})`,
        )
      }
    }
    assert(compared > 10000, `비교한 점이 너무 적음: ${compared}`)
  },
)

check('visibility: 깨지지 않음 — 광원이 벽 위·끝점·캔버스 밖, 길이 0·일직선·밖으로 나간 벽', () => {
  const full = 200 * 100
  const finite = (polygon: readonly Point[], label: string) => {
    assert(polygon.length >= 3, `${label}: 꼭짓점이 3개 미만`)
    for (const p of polygon) {
      assert(Number.isFinite(p.x) && Number.isFinite(p.y), `${label}: 유한하지 않음`)
    }
  }
  // 광원이 벽 위나 끝점에 있으면 그 벽은 투명하게 본다 (그리던 벽의 끝에 마우스가 있는 경우)
  const wall = seg(80, 30, 120, 70)
  for (const [label, light] of [
    ['벽 가운데', pt(100, 50)],
    ['벽 끝점', pt(80, 30)],
  ] as const) {
    const polygon = visibilityPolygon(light, [wall], BOX)
    finite(polygon, label)
    near(polygonArea(polygon), full, 1e-6, `${label}: 그 벽만 있으면 전체가 밝음`)
  }
  // 광원이 만지는 벽만 투명하다: 다른 벽은 그대로 그림자를 만든다
  const touched = visibilityPolygon(pt(100, 50), [wall, seg(150, 20, 150, 80)], BOX)
  assert(!pointInPolygon(pt(180, 50), touched), '다른 벽 뒤는 그림자')
  // 길이 0 인 벽은 없는 것과 같다
  near(polygonArea(visibilityPolygon(pt(30, 40), [seg(70, 50, 70, 50)], BOX)), full, 1e-6, '길이 0')
  // 광원과 일직선인 벽(옆에서 본 벽)은 거의 그림자를 만들지 않는다
  const edgeOn = polygonArea(visibilityPolygon(pt(50, 50), [seg(80, 50, 120, 50)], BOX))
  assert(edgeOn <= full && edgeOn >= full - 1, `일직선 벽의 넓이 ${edgeOn}`)
  // 캔버스 밖 벽은 영향이 없고, 경계를 가로지르는 벽은 그림자를 만든다
  const outside = visibilityPolygon(pt(30, 40), [seg(300, 300, 400, 400)], BOX)
  near(polygonArea(outside), full, 1e-6, '밖')
  const crossing = visibilityPolygon(
    pt(30, 50),
    [seg(150, 20, 250, 20), seg(150, 20, 150, 80)],
    BOX,
  )
  finite(crossing, '경계를 가로지름')
  assert(polygonArea(crossing) < full, '경계를 가로지르는 벽은 그림자를 만듦')
  // 광원이 캔버스 밖이면 안으로 가둔다
  for (const light of [pt(-10, -10), pt(1e6, 1e6), pt(100, -5), pt(NaN, 50)]) {
    const polygon = visibilityPolygon(light, [], BOX)
    finite(polygon, `광원 (${light.x}, ${light.y})`)
    near(polygonArea(polygon), full, 1e-3, '캔버스 밖 광원')
  }
  // 경계에 딱 붙은 광원
  near(polygonArea(visibilityPolygon(pt(0, 50), [], BOX)), full, 1e-3, '왼쪽 경계 위')
  near(polygonArea(visibilityPolygon(pt(200, 100), [], BOX)), full, 1e-3, '오른쪽 아래 모서리')
})

check('visibility: 광원 점 개수는 255 의 약수 — 점마다 정수 밝기를 더해 합이 정확히 255', () => {
  // 화면에서 점마다 같은 정수(255 ÷ 개수)를 더하므로, 나누어떨어져야 반올림 오차가 안 쌓인다
  equal(255 % SAMPLE_COUNT, 0, `255 ÷ ${SAMPLE_COUNT}`)
  assert(SAMPLE_COUNT >= 17, '반그림자가 너무 거칠지 않으려면 17개 이상')
})

check('visibility: 광원 원판 위의 점들', () => {
  const center = pt(120, 80)
  const points = lightSamples(center, 30)
  equal(points.length, SAMPLE_COUNT, '기본 개수')
  equal(lightSamples(center, 30, 10).length, 10, '직접 준 개수')
  for (const p of points) {
    assert(Math.hypot(p.x - center.x, p.y - center.y) <= 30 + 1e-9, '반지름 안')
  }
  equal(JSON.stringify(lightSamples(center, 30)), JSON.stringify(points), '같은 입력은 같은 값')
  for (const p of lightSamples(center, 0))
    equal(JSON.stringify(p), JSON.stringify(center), '크기 0')
  const mean = pt(
    points.reduce((sum, p) => sum + p.x, 0) / points.length,
    points.reduce((sum, p) => sum + p.y, 0) / points.length,
  )
  assert(Math.hypot(mean.x - center.x, mean.y - center.y) < 3, '점들이 중심 둘레에 고르게 퍼짐')
  const distinct = new Set(points.map((p) => `${p.x.toFixed(6)},${p.y.toFixed(6)}`))
  equal(distinct.size, SAMPLE_COUNT, '서로 다른 위치')
})

// ---- 구체 충돌 ----
const reachOf = (lightSize: number) => orbRadius(lightSize) + WALL_HALF_THICKNESS

check('collision: 구체 반지름과 충돌 반지름', () => {
  equal(MIN_ORB_RADIUS, 7)
  equal(WALL_HALF_THICKNESS, 3)
  equal(orbRadius(0), 7, '점광원도 최소 반지름')
  equal(orbRadius(5), 7)
  equal(orbRadius(20), 20, '광원 크기가 반지름')
  equal(reachOf(0), 10)
  equal(reachOf(60), 63)
})

check('collision: 벽이 없으면 목표까지 가고 화면 가장자리 안에 머묾', () => {
  const at = (target: Point) => moveOrb(pt(100, 50), target, 0, [], BOX)
  const near2 = (p: Point, x: number, y: number, label: string) => {
    near(p.x, x, 1e-6, `${label} x`)
    near(p.y, y, 1e-6, `${label} y`)
  }
  near2(at(pt(150, 50)), 150, 50, '목표')
  near2(at(pt(500, 500)), 193, 93, '오른쪽 아래 바깥')
  near2(at(pt(-50, -50)), 7, 7, '왼쪽 위 바깥')
  near2(moveOrb(pt(100, 50), pt(100, 50), 0, [], BOX), 100, 50, '제자리')
})

check('collision: 벽에 막혀 벽 앞에서 멈추고, 벽을 따라 미끄러짐', () => {
  const wall = [seg(100, 20, 100, 80)]
  const blocked = moveOrb(pt(50, 50), pt(150, 50), 0, wall, BOX)
  near(blocked.x, 90, 1e-3, '벽 앞에서 멈춤 x')
  near(blocked.y, 50, 1e-3, '벽 앞에서 멈춤 y')
  const slid = moveOrb(pt(50, 50), pt(150, 30), 0, wall, BOX)
  near(slid.x, 90, 1e-3, '미끄러짐 x')
  near(slid.y, 30, 1e-3, '미끄러짐 y')
})

check('collision: 벽 끝을 돌아서 목표에 닿음', () => {
  const box: Bounds = { width: 400, height: 300 }
  const result = moveOrb(pt(100, 150), pt(300, 250), 0, [seg(200, 100, 200, 200)], box)
  near(result.x, 300, 1e-3, 'x')
  near(result.y, 250, 1e-3, 'y')
})

check('collision: 광원이 크면 벽에서 더 멀리 멈춤', () => {
  const box: Bounds = { width: 400, height: 300 }
  const wall = [seg(200, 50, 200, 250)]
  const small = moveOrb(pt(100, 150), pt(300, 150), 0, wall, box)
  const big = moveOrb(pt(100, 150), pt(300, 150), 60, wall, box)
  near(small.x, 190, 1e-3, '점광원')
  near(big.x, 137, 1e-3, '반지름 60')
  assert(big.x < small.x, '큰 광원이 더 멀리서 멈춤')
})

check('collision: 먼 목표로 한 번에 보내도 얇은 벽을 건너뛰지 않음', () => {
  const box: Bounds = { width: 1000, height: 100 }
  const walls = [seg(300, 0, 300, 100), seg(500, 0, 500, 100), seg(700, 0, 700, 100)]
  for (const target of [pt(990, 50), pt(5000, 50), pt(1e6, 50)]) {
    const result = moveOrb(pt(20, 50), target, 0, walls, box)
    assert(result.x <= 290 + 1e-3, `목표 ${target.x}: 첫 벽 앞에서 멈춰야 함, 실제 ${result.x}`)
    assert(result.x >= 289, `목표 ${target.x}: 벽 앞까지는 가야 함, 실제 ${result.x}`)
  }
})

check('collision: 벽과 겹친 구체는 가장 가까운 빈자리로 밀려남', () => {
  const walls = [seg(50, 50, 150, 50)]
  const cases: [string, Point][] = [
    ['벽 한가운데', pt(100, 50)],
    ['벽 끝점', pt(50, 50)],
    ['벽 위 (위쪽)', pt(100, 48)],
    ['벽 위 (아래쪽)', pt(100, 52)],
    ['벽 끝 바로 바깥', pt(48, 50)],
  ]
  for (const [label, start] of cases) {
    const result = pushOut(start, 0, walls, BOX)
    assert(Number.isFinite(result.x) && Number.isFinite(result.y), `${label}: 유한하지 않음`)
    const gap = distanceToSegment(result, walls[0])
    assert(gap >= reachOf(0) - 1e-6, `${label}: 벽에서 ${gap} 떨어짐 (충돌 반지름 ${reachOf(0)})`)
  }
  // 벽이 세로나 비스듬해도 벽 위에 정확히 있는 구체가 밀려남 (수직 방향을 가로·세로 둘 다 쓴다)
  for (const wall of [seg(100, 20, 100, 80), seg(60, 20, 140, 80), seg(140, 20, 60, 80)]) {
    for (const t of [0, 0.5, 1]) {
      const onWall = pt(wall.a.x + (wall.b.x - wall.a.x) * t, wall.a.y + (wall.b.y - wall.a.y) * t)
      const result = pushOut(onWall, 0, [wall], BOX)
      assert(
        Number.isFinite(result.x) && distanceToSegment(result, wall) >= reachOf(0) - 1e-6,
        `벽 ${JSON.stringify(wall)} 위 ${t}: (${result.x}, ${result.y})`,
      )
    }
  }
  // 위쪽에 있던 구체는 위쪽으로, 아래쪽에 있던 구체는 아래쪽으로 나옴
  assert(pushOut(pt(100, 48), 0, walls, BOX).y < 50, '위쪽에서 위쪽으로')
  assert(pushOut(pt(100, 52), 0, walls, BOX).y > 50, '아래쪽에서 아래쪽으로')
  // 이미 빈자리면 그대로
  const free = pushOut(pt(100, 20), 0, walls, BOX)
  near(free.x, 100, 1e-9, '빈자리 x')
  near(free.y, 20, 1e-9, '빈자리 y')
  // 길이 0 인 벽은 무시
  const dot = pushOut(pt(30, 30), 0, [seg(30, 30, 30, 30)], BOX)
  near(dot.x, 30, 1e-9, '길이 0 벽 x')
  near(dot.y, 30, 1e-9, '길이 0 벽 y')
})

check('collision: 광원 크기를 키워 벽과 겹쳐도 밀려나고, 가장자리 밖이면 안으로 들어옴', () => {
  const box: Bounds = { width: 400, height: 300 }
  const walls = [seg(200, 50, 200, 250)]
  const grown = pushOut(pt(190, 150), 60, walls, box)
  assert(distanceToSegment(grown, walls[0]) >= reachOf(60) - 1e-6, '밀려난 거리')
  const outside = pushOut(pt(-100, 1e6), 20, [], box)
  near(outside.x, 20, 1e-6, '가장자리 안쪽 x')
  near(outside.y, 280, 1e-6, '가장자리 안쪽 y')
  const notANumber = pushOut(pt(NaN, NaN), 0, [], box)
  assert(Number.isFinite(notANumber.x) && Number.isFinite(notANumber.y), 'NaN 도 유한한 값으로')
})

check(
  'collision: 임의의 벽·시작·목표 — 항상 벽에서 충돌 반지름 이상 떨어지고 화면 안 (300가지)',
  () => {
    const rng = mulberry32(77)
    let compared = 0
    for (let c = 0; c < 300; c++) {
      const box: Bounds = { width: 200 + rng() * 200, height: 150 + rng() * 150 }
      const lightSize = rng() < 0.5 ? 0 : 20
      const reach = reachOf(lightSize)
      const radius = orbRadius(lightSize)
      const at = () => pt(rng() * box.width, rng() * box.height)
      const walls = Array.from({ length: 1 + Math.floor(rng() * 5) }, () => ({ a: at(), b: at() }))
      let start: Point | null = null
      for (let tries = 0; tries < 50 && start === null; tries++) {
        const candidate = at()
        const inside =
          candidate.x >= radius &&
          candidate.x <= box.width - radius &&
          candidate.y >= radius &&
          candidate.y <= box.height - radius
        if (inside && walls.every((w) => distanceToSegment(candidate, w) >= reach))
          start = candidate
      }
      if (start === null) continue
      for (let i = 0; i < 5; i++) {
        const target = pt((rng() * 2 - 0.5) * box.width, (rng() * 2 - 0.5) * box.height)
        const result = moveOrb(start, target, lightSize, walls, box)
        compared++
        assert(
          result.x >= radius - 1e-6 &&
            result.x <= box.width - radius + 1e-6 &&
            result.y >= radius - 1e-6 &&
            result.y <= box.height - radius + 1e-6,
          `케이스 ${c}: 화면 밖 (${result.x}, ${result.y})`,
        )
        for (const wall of walls) {
          const gap = distanceToSegment(result, wall)
          // 벽 둘이 뾰족하게 만나는 곳에서는 겹침이 천천히 풀려서 조금(0.1px) 남을 수 있다
          assert(gap >= reach - 0.1, `케이스 ${c}: 벽에서 ${gap} (충돌 반지름 ${reach})`)
        }
      }
    }
    assert(compared >= 200, `비교한 경우가 너무 적음: ${compared}`)
  },
)

check('collision: 막힌 채로 목표가 반대편 한가운데여도 유한 시간에 끝나고 같은 쪽에 남음', () => {
  const wall = [seg(100, 0, 100, 100)]
  const started = moveOrb(pt(50, 50), pt(150, 50), 0, wall, BOX)
  const again = moveOrb(started, pt(150, 50), 0, wall, BOX)
  near(again.x, started.x, 1e-6, '다시 움직여도 같은 자리')
  near(again.y, started.y, 1e-6, '다시 움직여도 같은 자리')
  assert(started.x < 100, '벽의 왼쪽에 남음')
  // 여러 번 반복해도 그 자리에 머묾 (매 프레임 같은 목표로 부르는 경우)
  let position = started
  for (let i = 0; i < 100; i++) position = moveOrb(position, pt(150, 50), 0, wall, BOX)
  near(position.x, started.x, 1e-6, '100번 반복 x')
  assert(position.x < 100, '벽의 왼쪽에 남음')
})

// ---- 구체끼리의 충돌 (추가 광원끼리만. 같은 크기라 중심 사이가 반지름 × 2 이상이어야 함) ----
check('collision: 구체끼리는 구체 지름보다 ORB_GAP 만큼 더 떨어짐', () => {
  near(lightsApart(0), 2 * orbRadius(0) + ORB_GAP, 1e-9, '지름 + 여유')
  assert(ORB_GAP > 0, '구체 사이에 여유가 있음')
})

check('collision: 다른 구체와 겹치면 서로 닿지 않을 만큼 밀려남', () => {
  const others = [pt(100, 50)]
  const apart = lightsApart(0)
  const pushed = pushOut(pt(105, 50), 0, [], BOX, others)
  near(Math.hypot(pushed.x - 100, pushed.y - 50), apart, 1e-6, '딱 닿는 거리까지')
  assert(pushed.x > 100, '있던 쪽(오른쪽)으로 밀림')
  const exact = pushOut(pt(100, 50), 0, [], BOX, others)
  assert(Number.isFinite(exact.x) && Number.isFinite(exact.y), '정확히 겹쳐도 유한한 값')
  assert(Math.hypot(exact.x - 100, exact.y - 50) >= apart - 1e-6, '정확히 겹쳐도 밀려남')
  const free = pushOut(pt(130, 50), 0, [], BOX, others)
  equal(free.x === 130 && free.y === 50, true, '떨어져 있으면 그대로')
  const grown = pushOut(pt(130, 50), 20, [], { width: 400, height: 200 }, [pt(100, 50)])
  near(Math.hypot(grown.x - 100, grown.y - 50), lightsApart(20), 1e-6, '광원이 커지면 더 멀리')
  const alone = pushOut(pt(105, 50), 0, [], BOX, [])
  equal(alone.x === 105 && alone.y === 50, true, '다른 구체가 없으면 그대로')
})

check('collision: 다른 구체에 막혀 앞에서 멈추고, 둘레를 따라 미끄러짐', () => {
  const others = [pt(100, 50)]
  const apart = lightsApart(0)
  const blocked = moveOrb(pt(50, 50), pt(150, 50), 0, [], BOX, others)
  near(blocked.x, 100 - apart, 1e-6, '정면이면 앞에서 멈춤')
  const slid = moveOrb(pt(50, 50), pt(150, 40), 0, [], BOX, others)
  assert(slid.x > blocked.x + 1, '비껴가면 둘레를 따라 더 나아감')
  assert(Math.hypot(slid.x - 100, slid.y - 50) >= apart - 1e-6, '미끄러져도 닿지 않음')
  // 같은 목표로 계속 불러도 제자리
  let position = blocked
  for (let i = 0; i < 100; i++) position = moveOrb(position, pt(150, 50), 0, [], BOX, others)
  near(position.x, blocked.x, 1e-6, '100번 반복해도 같은 자리')
  assert(position.x < 100, '반대편으로 넘어가지 않음')
  // 상대(다른 구체)는 움직이지 않는다: 위치를 바꾸지 않고 읽기만 한다
  equal(
    others.length === 1 && others[0].x === 100 && others[0].y === 50,
    true,
    '다른 구체 목록은 그대로',
  )
})

check('collision: 벽과 구체가 함께 있어도 임의의 이동이 둘 다 지킴', () => {
  const box: Bounds = { width: 300, height: 200 }
  const random = mulberry32(20261114)
  let checked = 0
  for (let trial = 0; trial < 300; trial++) {
    const lightSize = [0, 12, 30][Math.floor(random() * 3)]
    const walls = Array.from({ length: Math.floor(random() * 4) }, () =>
      seg(random() * 300, random() * 200, random() * 300, random() * 200),
    )
    const others = Array.from({ length: 1 + Math.floor(random() * 4) }, () =>
      pt(random() * 300, random() * 200),
    )
    const reach = lightsApart(lightSize)
    const clear = (p: Point) => others.every((o) => Math.hypot(p.x - o.x, p.y - o.y) >= reach - 0.5)
    const start = escapeTrap(pt(random() * 300, random() * 200), lightSize, walls, box, others)
    // 구체 여러 개와 벽에 둘러싸여 들어갈 자리가 없는 배치는 건너뜀 (움직임이 아니라 배치가 불가능한 경우)
    if (!clear(start)) continue
    checked++
    const result = moveOrb(start, pt(random() * 300, random() * 200), lightSize, walls, box, others)
    assert(clear(result), `시도 ${trial}: 구체와 닿음`)
  }
  assert(checked > 150, `지킬 수 있는 배치가 충분히 검사됨 (${checked})`)
})

check(
  'collision: 사각형 겉면을 따라 미끄러져 모서리를 돌아 목표까지 간다 (모서리에서 걸리지 않음)',
  () => {
    const box = { width: 1024, height: 686 }
    const rect = [
      seg(500, 200, 800, 200),
      seg(800, 200, 800, 420),
      seg(800, 420, 500, 420),
      seg(500, 420, 500, 200),
    ]
    const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
    /** 한 프레임씩 목표에 다가가는 것을 `frames` 번 */
    const follow = (start: Point, target: Point, lightSize: number, frames: number): Point => {
      let position = start
      for (let i = 0; i < frames; i++) {
        position = moveOrb(position, approach(position, target, 1 / 60), lightSize, rect, box)
      }
      return position
    }
    // 겉면에 붙은 채 모서리 쪽으로 미끄러져야 하고, 목표가 모서리 바로 너머(몇 px 비껴남)여도 돌아가 닿아야 한다
    const cases: { name: string; start: Point; target: Point }[] = [
      { name: '왼쪽 면 → 오른쪽 아래', start: pt(488, 300), target: pt(950, 440) },
      { name: '왼쪽 면 → 바로 아래(모서리 비껴남)', start: pt(488, 300), target: pt(560, 470) },
      { name: '위쪽 면 → 오른쪽 위', start: pt(650, 188), target: pt(840, 100) },
      { name: '오른쪽 면 → 아래쪽', start: pt(812, 300), target: pt(700, 520) },
      { name: '아래쪽 면 → 왼쪽', start: pt(650, 432), target: pt(300, 330) },
    ]
    for (const lightSize of [0, 30]) {
      for (const { name, start, target } of cases) {
        const end = follow(start, target, lightSize, 600)
        assert(
          dist(end, target) < 1,
          `${name} (크기 ${lightSize}): 목표 ${JSON.stringify(target)} 에 못 닿고 ${JSON.stringify(end)} 에서 멈춤`,
        )
      }
    }
  },
)

// ---- 설 자리가 없이 갇힌 구체 ----
/** 사각형(높이 36) 안을 선이 가로지른다: 선과 윗·아랫벽 사이가 광원이 들어가기엔 좁아서 안쪽 어디에도 설 자리가 없다 */
const TRAP_BOX: Bounds = { width: 1000, height: 600 }
const trapWalls = (): Segment[] =>
  finishDraw(finishDraw([], 'rect', pt(300, 200), pt(400, 236)), 'line', pt(290, 218), pt(410, 218))
const trapLight = (x: number, y: number): ExtraLight => ({ position: pt(x, y), target: pt(x, y) })
const clearOfWalls = (p: Point, walls: readonly Segment[], lightSize: number, slack = 1e-6) =>
  walls.every((w) => distanceToSegment(p, w) >= reachOf(lightSize) - slack)

check(
  'collision: escapeTrap — 풀 수 있는 겹침은 pushOut 그대로, 설 자리가 없으면 가장 가까운 빈자리로 나감',
  () => {
    const wall = [seg(100, 0, 100, 100)]
    const touching = pt(105, 50)
    const plain = escapeTrap(touching, 0, wall, BOX)
    const pushed = pushOut(touching, 0, wall, BOX)
    near(plain.x, pushed.x, 1e-9, '갇히지 않았으면 pushOut 과 같음 x')
    near(plain.y, pushed.y, 1e-9, '갇히지 않았으면 pushOut 과 같음 y')
    const walls = trapWalls()
    equal(walls.length, 5, '사각형 4개 + 선 1개')
    for (const lightSize of [0, 20, 30]) {
      const inside = pt(350, 218)
      const out = escapeTrap(inside, lightSize, walls, TRAP_BOX)
      assert(clearOfWalls(out, walls, lightSize), `크기 ${lightSize}: 나온 자리가 아직 벽과 겹침`)
      const moved = Math.hypot(out.x - inside.x, out.y - inside.y)
      // 가장 가까운 빈자리는 윗벽(y=200) 바로 위: 윗벽 가운데에서 충돌 반지름만큼. 고리 간격(4px)과 방향 간격만큼의 여유를 준다
      const nearest = 218 - 200 + reachOf(lightSize)
      assert(
        moved <= nearest + 8,
        `크기 ${lightSize}: 가장 가까운 빈자리(${nearest}px)가 아니라 ${moved}px 나 멀리 감`,
      )
    }
  },
)

check('collision: 아주 조금(1px 미만) 못 풀고 남는 겹침은 갇힌 게 아니라서 옮기지 않음', () => {
  // 벽 셋이 뾰족하게 만나 겹침이 천천히 풀려서 0.05px · 0.5px 쯤 남는 두 배치 (무작위로 찾은 것)
  const box: Bounds = { width: 300, height: 200 }
  const cases: { walls: Segment[]; start: Point }[] = [
    {
      walls: [
        seg(35.781694343313575, 197.06479725427926, 193.294910620898, 187.94776140712202),
        seg(292.1546765137464, 22.496290365234017, 127.40067858248949, 56.89194011501968),
        seg(155.75032155029476, 183.1992641557008, 3.5735436715185642, 149.06681752763689),
      ],
      start: pt(137.48817653395236, 185.24371259845793),
    },
    {
      walls: [
        seg(146.3900105562061, 2.094307215884328, 110.89817164465785, 99.98481064103544),
        seg(96.21879612095654, 41.62241802550852, 3.8662562146782875, 167.29741948656738),
        seg(276.5767097007483, 12.35668663866818, 91.56123558059335, 24.3167859967798),
      ],
      start: pt(218.1373266968876, 3.0270191375166178),
    },
  ]
  for (const [i, { walls, start }] of cases.entries()) {
    const pushed = pushOut(start, 0, walls, box)
    const residual = Math.max(...walls.map((w) => reachOf(0) - distanceToSegment(pushed, w)))
    assert(residual > 1e-4 && residual < TRAPPED_OVERLAP, `배치 ${i}: 남는 겹침 ${residual}`)
    const result = escapeTrap(start, 0, walls, box)
    equal(
      result.x === pushed.x && result.y === pushed.y,
      true,
      `배치 ${i}: 겹침이 ${residual}px 뿐인데 옮김`,
    )
  }
})

check(
  'collision: 갇힌 광원은 먼 목표를 줘도 금방 끝나고, 걸어서 빈자리로 나가지는 않음(탈출은 벽·크기·추가 때만)',
  () => {
    const walls = trapWalls()
    for (const lightSize of [0, 20, 30]) {
      const start = pt(350, 218)
      let result = start
      const t0 = performance.now()
      for (let i = 0; i < 10; i++) {
        result = moveOrb(start, pt(800, 100), lightSize, walls, TRAP_BOX, [pt(700, 500)])
      }
      const perCall = (performance.now() - t0) / 10
      // 설 자리가 없는데 계속 걸으면 호출 한 번에 40ms 넘게 걸렸다 (벽 5개)
      assert(perCall < 10, `크기 ${lightSize}: 한 번에 ${perCall.toFixed(1)}ms`)
      // 크기 0 이면 pushOut 으로도 사각형 안을 못 벗어나는 갇힌 자리다: 먼 목표로 걸어서 나가면 안 된다.
      // 큰 광원은 pushOut 이 사각형 밖까지 밀 수 있어서(그 자리는 설 수 있다) 시간만 본다
      if (lightSize === 0) {
        assert(
          result.x > 300 && result.x < 400 && result.y > 200 && result.y < 236,
          `크기 ${lightSize}: 갇힌 광원이 걸어서 ${JSON.stringify(result)} 로 나감`,
        )
      }
    }
  },
)

check('collision: 어디에도 설 자리가 없는 화면이어도 유한 시간에 끝나고 유한한 값', () => {
  // 벽이 촘촘한 격자(칸이 충돌 지름보다 좁음)라 화면 어디에도 설 자리가 없다. 계속 걸으면 호출 한 번에 300ms 넘게 걸렸다
  const box: Bounds = { width: 120, height: 120 }
  for (const { spacing, start } of [
    { spacing: 8, start: pt(55, 55) },
    { spacing: 6, start: pt(30, 30) },
  ]) {
    const walls: Segment[] = []
    for (let k = spacing; k < 120; k += spacing) walls.push(seg(k, 0, k, 120), seg(0, k, 120, k))
    const t0 = performance.now()
    let result = start
    for (let i = 0; i < 10; i++) result = moveOrb(start, pt(100, 100), 0, walls, box)
    const perCall = (performance.now() - t0) / 10
    assert(perCall < 20, `칸 ${spacing}px: 한 번에 ${perCall.toFixed(1)}ms`)
    assert(Number.isFinite(result.x) && Number.isFinite(result.y), '유한한 값')
  }
})

check(
  'collision: 벽 속이든 좁은 틈이든 어디서 시작해 탈출시킨 뒤 움직여도 설 자리가 있으면 벽에서 충돌 반지름 이상 떨어져 섬 (300가지)',
  () => {
    const rng = mulberry32(4242)
    let compared = 0
    for (let c = 0; c < 300; c++) {
      const box: Bounds = { width: 200 + rng() * 100, height: 150 + rng() * 50 }
      const lightSize = rng() < 0.5 ? 0 : 20
      const radius = orbRadius(lightSize)
      const at = () => pt(rng() * box.width, rng() * box.height)
      const walls = Array.from({ length: 1 + Math.floor(rng() * 8) }, () => ({ a: at(), b: at() }))
      // 설 자리가 하나도 없는 배치는 건너뜀 (움직임이 아니라 배치가 불가능한 경우)
      let free = false
      for (let x = radius; x <= box.width - radius && !free; x += 3) {
        for (let y = radius; y <= box.height - radius && !free; y += 3) {
          if (clearOfWalls(pt(x, y), walls, lightSize)) free = true
        }
      }
      if (!free) continue
      const result = moveOrb(escapeTrap(at(), lightSize, walls, box), at(), lightSize, walls, box)
      compared++
      assert(
        result.x >= radius - 1e-6 &&
          result.x <= box.width - radius + 1e-6 &&
          result.y >= radius - 1e-6 &&
          result.y <= box.height - radius + 1e-6,
        `케이스 ${c}: 화면 밖 (${result.x}, ${result.y})`,
      )
      // 벽 둘이 뾰족하게 만나는 곳에서는 겹침이 천천히 풀려서 조금(0.1px) 남을 수 있다
      assert(clearOfWalls(result, walls, lightSize, 0.1), `케이스 ${c}: 벽과 겹친 채 섬`)
    }
    assert(compared >= 200, `비교한 경우가 너무 적음: ${compared}`)
  },
)

check('lights: escapeLights — 갇힌 광원만 빈자리로 옮기고 옮긴 추가 광원은 목표도 새 자리', () => {
  const walls = trapWalls()
  const free = trapLight(700, 500)
  const stuck = trapLight(350, 218)
  const before = JSON.stringify([free, stuck])
  const result = escapeLights(pt(800, 100), [free, stuck], 0, walls, TRAP_BOX)
  equal(JSON.stringify([free, stuck]), before, '넘겨준 광원은 안 바뀜')
  equal(result.white.x + result.white.y, 900, '설 자리에 있는 흰 빛은 그대로')
  equal(JSON.stringify(result.extras[0]), JSON.stringify(free), '설 자리에 있는 추가 광원은 그대로')
  const moved = result.extras[1]
  assert(
    clearOfWalls(moved.position, walls, 0),
    `갇힌 추가 광원이 아직 벽과 겹침 ${JSON.stringify(moved)}`,
  )
  equal(
    JSON.stringify(moved.target),
    JSON.stringify(moved.position),
    '옮긴 추가 광원의 목표는 새 자리',
  )
  const white = escapeLights(pt(350, 218), [], 0, walls, TRAP_BOX)
  assert(clearOfWalls(white.white, walls, 0), '갇힌 흰 빛도 나옴')
})

check(
  'lights: escapeLights — 크기가 커져 겹친 추가 광원들은 서로 간격을 두고, 흰 빛은 막지 않음',
  () => {
    for (const lightSize of [0, 30]) {
      const apart = lightsApart(lightSize)
      const crowd = [trapLight(500, 400), trapLight(505, 400), trapLight(500, 405)]
      const result = escapeLights(pt(500, 400), crowd, lightSize, [], TRAP_BOX)
      equal(result.white.x + result.white.y, 900, '추가 광원과 겹친 흰 빛은 그대로')
      for (let i = 0; i < 3; i++) {
        for (let j = i + 1; j < 3; j++) {
          const a = result.extras[i].position
          const b = result.extras[j].position
          assert(
            Math.hypot(a.x - b.x, a.y - b.y) >= apart - 1e-6,
            `크기 ${lightSize}: ${i}·${j} 번이 겹침`,
          )
        }
      }
    }
  },
)

check(
  'lights: escapeLights — 한곳에 몰린 추가 광원 2~3개는 어떻게 몰려 있어도 서로 간격을 둠 (300가지)',
  () => {
    const rng = mulberry32(777)
    for (let c = 0; c < 300; c++) {
      const lightSize = rng() < 0.5 ? 0 : 30
      const count = 2 + Math.floor(rng() * 2)
      const crowd = Array.from({ length: count }, () =>
        trapLight(400 + rng() * 50, 300 + rng() * 50),
      )
      const result = escapeLights(pt(0, 0), crowd, lightSize, [], TRAP_BOX)
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const a = result.extras[i].position
          const b = result.extras[j].position
          assert(
            Math.hypot(a.x - b.x, a.y - b.y) >= lightsApart(lightSize) - 0.5,
            `케이스 ${c}: ${i}·${j} 번이 겹침`,
          )
        }
      }
    }
  },
)

check(
  'collision: 거의 평행한 좁은 길로 밀고 들어가도 끼는 자리에서 멈추고 벽 밖으로 튕겨 나가지 않음',
  () => {
    for (const lightSize of [0, 20]) {
      const reach = reachOf(lightSize)
      const wide = 2 * reach + 6
      const narrow = 2 * reach - 2
      const half = (x: number) => (wide - ((wide - narrow) * (x - 300)) / 600) / 2
      const walls = [
        seg(300, 300 - wide / 2, 900, 300 - narrow / 2),
        seg(300, 300 + wide / 2, 900, 300 + narrow / 2),
      ]
      const target = pt(950, 300)
      let p = pt(320, 300)
      const tail: Point[] = []
      for (let frame = 0; frame < 600; frame++) {
        const next = moveOrb(p, approach(p, target, 1 / 60), lightSize, walls, TRAP_BOX)
        assert(
          next.x <= 900 && Math.abs(next.y - 300) < half(next.x),
          `크기 ${lightSize}, ${frame} 프레임: 길 밖(${JSON.stringify(next)})으로 나감`,
        )
        const overlap = Math.max(...walls.map((w) => reach - distanceToSegment(next, w)))
        assert(
          overlap <= TRAPPED_OVERLAP + 1e-9,
          `크기 ${lightSize}, ${frame} 프레임: 겹침 ${overlap}`,
        )
        p = next
        if (frame >= 500) tail.push(p)
      }
      assert(p.x > 700 && p.x < 900, `크기 ${lightSize}: 좁은 쪽 끝에서 멈춰야 하는데 x=${p.x}`)
      assert(
        tail.every((q) => q.x === p.x && q.y === p.y),
        `크기 ${lightSize}: 멈춘 뒤에도 프레임마다 떨림`,
      )
    }
  },
)

check('collision: 구체 지름보다 1px쯤 좁아 꽉 끼는 사각형에서 먼 목표를 줘도 렉 없이 끝남', () => {
  // 벽이 많을수록 느렸다: 안쪽 간격 19px 사각형 + 먼 벽 40개에서 호출 한 번에 330ms 넘게 걸렸다
  const far: Segment[] = []
  for (let i = 0; i < 40; i++) {
    const x = 600 + (i % 8) * 40
    const y = 50 + Math.floor(i / 8) * 90
    far.push(seg(x, y, x + 20, y + 40))
  }
  for (const inner of [17, 18.5, 19, 19.5, 19.9]) {
    const walls = [...finishDraw([], 'rect', pt(300, 200), pt(300 + inner, 200 + inner)), ...far]
    const start = escapeTrap(pt(300 + inner / 2, 200 + inner / 2), 0, walls, TRAP_BOX)
    for (const target of [pt(900, 100), pt(100, 500), pt(350, 250)]) {
      const t0 = performance.now()
      let result = start
      for (let i = 0; i < 5; i++) result = moveOrb(start, target, 0, walls, TRAP_BOX)
      const perCall = (performance.now() - t0) / 5
      assert(
        perCall < 10,
        `간격 ${inner}, 목표 ${JSON.stringify(target)}: 한 번에 ${perCall.toFixed(1)}ms`,
      )
      assert(Number.isFinite(result.x) && Number.isFinite(result.y), '유한한 값')
    }
  }
})

check(
  'collision: nudgeAway — 기준점에서 멀어지는 쪽으로 정확히 그만큼, 방향이 없으면 제자리',
  () => {
    equal(RELEASE_NUDGE, 10)
    const moved = nudgeAway(pt(100, 100), pt(200, 100), 10)
    near(moved.x, 90, 1e-9, '반대쪽으로')
    near(moved.y, 100, 1e-9)
    const diagonal = nudgeAway(pt(100, 100), pt(160, 180), 10)
    near(Math.hypot(diagonal.x - 100, diagonal.y - 100), 10, 1e-9, '대각선이어도 거리는 10')
    assert(diagonal.x < 100 && diagonal.y < 100, '기준점 반대쪽 대각선')
    const byDefault = nudgeAway(pt(100, 100), pt(200, 100))
    near(byDefault.x, 100 - RELEASE_NUDGE, 1e-9, '거리를 안 주면 RELEASE_NUDGE')
    const same = nudgeAway(pt(100, 100), pt(100, 100), 10)
    equal(same.x + same.y, 200, '기준점과 같은 자리면 방향이 없어 제자리')
    const broken = nudgeAway(pt(NaN, 5), pt(1, 1), 10)
    assert(Number.isNaN(broken.x) && broken.y === 5, '숫자가 아니면 그대로(밀지 않음)')
  },
)

check(
  'collision: 사각형을 그리고 놓으면 시작 모서리의 광원이 바깥으로 밀려 안으로 못 들어감',
  () => {
    const box: Bounds = { width: 800, height: 600 }
    const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
    // 네 모서리 어디서 시작해 반대 모서리에서 놓아도(드래그 방향 4가지)
    const corners: { start: Point; end: Point }[] = [
      { start: pt(300, 200), end: pt(500, 320) },
      { start: pt(500, 200), end: pt(300, 320) },
      { start: pt(300, 320), end: pt(500, 200) },
      { start: pt(500, 320), end: pt(300, 200) },
    ]
    const inside = (p: Point) => p.x > 300 && p.x < 500 && p.y > 200 && p.y < 320
    for (const lightSize of [0, 30]) {
      for (const { start, end } of corners) {
        const rect = finishDraw([], 'rect', start, end)
        equal(rect.length, 4, '사각형은 벽 4개')
        // 놓는 순간: 시작점의 광원을 끝점의 반대로 밀고, 그 뒤로는 마우스(끝점)를 따라간다
        let position = nudgeAway(start, end)
        assert(
          !inside(position),
          `크기 ${lightSize}, 시작 ${JSON.stringify(start)}: 밀린 자리가 이미 안쪽`,
        )
        for (let frame = 0; frame < 600; frame++) {
          position = moveOrb(position, approach(position, end, 1 / 60), lightSize, rect, box)
          assert(
            !inside(position),
            `크기 ${lightSize}, 시작 ${JSON.stringify(start)}: ${frame} 프레임에 사각형 안(${JSON.stringify(position)})으로 들어감`,
          )
        }
        const clear = pushOut(position, lightSize, rect, box)
        assert(dist(clear, position) < 1e-6, '끝에서도 벽과 겹치지 않음')
      }
    }
  },
)

check('collision: 선을 그리고 놓으면 시작점의 광원이 선 뒤쪽으로 밀려 벽과 안 겹침', () => {
  const box: Bounds = { width: 800, height: 600 }
  const start = pt(300, 200)
  const end = pt(500, 200)
  const line = finishDraw([], 'line', start, end)
  equal(line.length, 1)
  const nudged = nudgeAway(start, end)
  near(nudged.x, 290, 1e-9, '선의 연장선 뒤쪽')
  near(nudged.y, 200, 1e-9)
  let position = nudged
  for (let frame = 0; frame < 300; frame++) {
    position = moveOrb(position, approach(position, end, 1 / 60), 0, line, box)
  }
  assert(position.x < 300, `선의 시작점 뒤쪽에 남음: ${JSON.stringify(position)}`)
  const clear = pushOut(position, 0, line, box)
  assert(Math.hypot(clear.x - position.x, clear.y - position.y) < 1e-6, '벽과 겹치지 않음')
})

// ---- 구체가 목표에 다가가는 움직임 ----
check('follow: 목표에 다가가는 움직임 — 멀수록 빠르고 가까울수록 느림', () => {
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  const target = pt(300, 0)
  // 시간이 안 흐르면 제자리, 아주 오래 흐르면 목표
  const none = approach(pt(0, 0), target, 0)
  near(none.x, 0, 1e-12, '시간 0 x')
  near(none.y, 0, 1e-12, '시간 0 y')
  const long = approach(pt(0, 0), target, 100)
  near(long.x, 300, 1e-9, '아주 긴 시간')
  // 목표 방향으로만 가고 목표를 넘지 않음
  for (const dt of [0.001, 0.016, 0.1, 1]) {
    const next = approach(pt(10, 20), pt(110, -80), dt)
    const toward = (next.x - 10) * 100 + (next.y - 20) * -100
    assert(toward >= 0, `dt ${dt}: 목표 반대로 감`)
    assert(dist(next, pt(110, -80)) <= dist(pt(10, 20), pt(110, -80)) + 1e-9, `dt ${dt}: 멀어짐`)
    near(next.x - 10, -(next.y - 20), 1e-9, `dt ${dt}: 목표 방향 직선 위`)
  }
  // 걸음의 크기는 점점 줄어든다 (빠르게 접근해서 점점 느려짐)
  let position = pt(0, 0)
  let previousStep = Infinity
  for (let i = 0; i < 30; i++) {
    const next = approach(position, target, 1 / 60)
    const step = dist(position, next)
    assert(step <= previousStep + 1e-12, `프레임 ${i}: 걸음이 커짐 ${step} > ${previousStep}`)
    previousStep = step
    position = next
  }
  assert(dist(position, target) < 300 * 0.5, '30프레임이면 절반 넘게 접근')
  // 첫 프레임이 마지막보다 훨씬 크다
  const first = dist(pt(0, 0), approach(pt(0, 0), target, 1 / 60))
  assert(first < 300 * 0.4, `한 프레임에 순간이동하면 안 됨: ${first}`)
  assert(
    first > 5 * previousStep,
    `첫 걸음 ${first} 은 30번째 걸음 ${previousStep} 보다 훨씬 커야 함`,
  )
})

check('follow: 프레임 속도와 상관없이 같은 시간이면 같은 거리를 감', () => {
  const target = pt(500, 200)
  const one = approach(pt(20, 30), target, 0.1)
  let split = pt(20, 30)
  for (let i = 0; i < 10; i++) split = approach(split, target, 0.01)
  near(split.x, one.x, 1e-9, '10번에 나눠도 같은 x')
  near(split.y, one.y, 1e-9, '10번에 나눠도 같은 y')
  let fine = pt(20, 30)
  for (let i = 0; i < 100; i++) fine = approach(fine, target, 0.001)
  near(fine.x, one.x, 1e-9, '100번에 나눠도 같은 x')
})

check('follow: 거의 닿으면 목표에 딱 붙고, 음수·NaN 시간은 제자리', () => {
  const target = pt(100, 100)
  const close = approach(pt(100 + SNAP_DISTANCE / 2, 100), target, 0.016)
  equal(close.x, 100, '아주 가까우면 목표 x')
  equal(close.y, 100, '아주 가까우면 목표 y')
  const notClose = approach(pt(100 + SNAP_DISTANCE * 10, 100), target, 1e-6)
  assert(notClose.x > 100, '조금 멀면 아직 붙지 않음')
  for (const dt of [-1, NaN]) {
    const same = approach(pt(5, 5), target, dt)
    equal(same.x, 5, `dt ${dt} x`)
    equal(same.y, 5, `dt ${dt} y`)
  }
  const arrived = approach(pt(7, 7), pt(7, 7), 0.016)
  equal(arrived.x, 7)
})

check(
  'follow: 벽에 막혀 서 있을 때 그 벽이 지워지면 목표를 제자리로 — 뒤늦게 건너가지 않음',
  () => {
    const box = { width: 300, height: 200 }
    const wall = [seg(110, 0, 110, 200)]
    const dt = 1 / 60
    type State = { position: Point; target: Point }
    /** 한 프레임: 목표 쪽으로 다가가다 벽에 막힌다 (프레임마다 목표를 바꾸지는 않는다) */
    const frame = (state: State, walls: readonly Segment[]): State => {
      const goal = approach(state.position, state.target, dt)
      return { position: moveOrb(state.position, goal, 0, walls, box), target: state.target }
    }
    const run = (start: State, walls: readonly Segment[], frames: number): State => {
      let state = start
      for (let i = 0; i < frames; i++) state = frame(state, walls)
      return state
    }
    /** 벽이 바뀌는 순간(지우기 등): 바뀌기 전 벽에 막혀 못 가던 구체는 목표를 제자리로 */
    const wallsChange = (state: State, oldWalls: readonly Segment[]): State => {
      const goal = approach(state.position, state.target, dt)
      const moved = moveOrb(state.position, goal, 0, oldWalls, box)
      return {
        position: state.position,
        target: targetAfterMove(state.target, state.position, goal, moved),
      }
    }
    const start = { position: pt(50, 100), target: pt(200, 100) }
    const blocked = run(start, wall, 180)
    assert(blocked.position.x < 110, '벽에 막혀 못 넘어감')
    assert(blocked.position.x > 90, '벽 앞까지는 감')
    equal(blocked.target.x, 200, '프레임마다 목표를 바꾸지는 않음(미끄러지다 풀릴 수도 있어서)')
    const settled = wallsChange(blocked, wall)
    near(settled.target.x, blocked.position.x, 1e-9, '벽이 바뀌는 순간 목표가 제자리로')
    near(settled.target.y, blocked.position.y, 1e-9, '목표 y 도 제자리로')
    const afterErase = run(settled, [], 180)
    near(afterErase.position.x, blocked.position.x, 1e-6, '벽이 지워져도 그 자리에 남음')
    near(afterErase.position.y, blocked.position.y, 1e-6, '벽이 지워져도 y 도 그대로')
    // 비교: 목표를 바꾸지 않으면 벽이 지워진 뒤 목표까지 뒤늦게 건너간다
    const late = run(blocked, [], 180)
    assert(late.position.x > 150, '(옛 동작) 벽 너머 목표로 뒤늦게 감')
    // 마우스가 다시 움직여 새 목표가 정해지면 다시 따라감
    const again = run({ position: afterErase.position, target: pt(60, 100) }, [], 180)
    near(again.position.x, 60, 0.2, '새 목표를 다시 따라감')
    // 막히지 않고 가는 중에 벽이 바뀌면 목표는 그대로
    const moving = wallsChange(start, wall)
    equal(moving.target.x, 200, '움직일 수 있는 구체는 목표 그대로')
  },
)

check(
  'follow: 다른 광원에 막혀 서 있을 때 그 광원이 치워지면 목표를 제자리로 — 이전 목적지로 가지 않음',
  () => {
    const box = { width: 300, height: 200 }
    const dt = 1 / 60
    const blocker = pt(110, 100)
    type State = { position: Point; target: Point }
    const run = (start: State, others: readonly Point[], frames: number): State => {
      let state = start
      for (let i = 0; i < frames; i++) {
        const goal = approach(state.position, state.target, dt)
        state = {
          position: moveOrb(state.position, goal, 0, [], box, others),
          target: state.target,
        }
      }
      return state
    }
    const start = { position: pt(40, 100), target: pt(250, 100) }
    const pinned = run(start, [blocker], 180)
    assert(pinned.position.x < 110 - lightsApart(0) + 1, '다른 광원 앞에서 막힘')
    // 광원이 치워지는 순간: 치우기 전 상태로 막혀 있었는지 보고 목표를 제자리로
    const goal = approach(pinned.position, pinned.target, dt)
    const moved = moveOrb(pinned.position, goal, 0, [], box, [blocker])
    const settledTarget = targetAfterMove(pinned.target, pinned.position, goal, moved)
    near(settledTarget.x, pinned.position.x, 1e-9, '목표가 제자리로')
    const stays = run({ position: pinned.position, target: settledTarget }, [], 180)
    near(stays.position.x, pinned.position.x, 1e-6, '막던 광원이 치워져도 그 자리에 남음')
    const late = run(pinned, [], 180)
    assert(late.position.x > 200, '(옛 동작) 치워지면 이전 목적지로 감')
  },
)

check('follow: targetAfterMove — 못 움직인 때만 목표를 제자리로', () => {
  const target = pt(200, 100)
  const from = pt(50, 100)
  const goal = pt(80, 100)
  const stuck = targetAfterMove(target, from, goal, pt(50, 100))
  equal(`${stuck.x},${stuck.y}`, '50,100', '제자리에서 못 움직임')
  const drift = targetAfterMove(target, from, goal, pt(50 + STUCK_MOVE / 2, 100))
  near(drift.x, 50 + STUCK_MOVE / 2, 1e-12, '아주 조금(STUCK_MOVE 이하) 움직인 것은 막힌 것')
  const slides = targetAfterMove(target, from, goal, pt(50 + STUCK_MOVE * 2, 100))
  equal(slides, target, '벽을 따라 미끄러지는 중이면 목표 그대로')
  const walked = targetAfterMove(target, from, goal, goal)
  equal(walked, target, '잘 움직였으면 목표 그대로')
  const arrived = targetAfterMove(target, from, pt(50 + SNAP_DISTANCE / 2, 100), from)
  equal(arrived, target, '가려던 거리가 거의 없으면(목표에 다 옴) 막힌 게 아님')
  const stopped = targetAfterMove(target, from, from, from)
  equal(stopped, target, '가려는 곳이 제자리면 그대로')
})

// ---- 기본 벽 ----
check('walls: 기본 벽은 화면 크기에 맞춰 캔버스 안에 놓임', () => {
  const lengthOf = (wall: Segment) => Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y)
  const totalLength = (walls: readonly Segment[]) =>
    walls.reduce((sum, wall) => sum + lengthOf(wall), 0)
  for (const box of [
    { width: 400, height: 300 },
    { width: 1600, height: 900 },
    { width: 1024, height: 700 },
  ]) {
    const walls = defaultWalls(box)
    assert(walls.length >= 3, `${box.width}×${box.height}: 벽이 3개 미만`)
    for (const wall of walls) {
      for (const end of [wall.a, wall.b]) {
        assert(
          end.x >= 0 && end.x <= box.width && end.y >= 0 && end.y <= box.height,
          `${box.width}×${box.height}: 캔버스 밖 끝점`,
        )
      }
      assert(lengthOf(wall) >= MIN_WALL_LENGTH, '너무 짧은 벽')
    }
    equal(new Set(walls.map((wall) => JSON.stringify(wall))).size, walls.length, '서로 다른 선분')
  }
  assert(
    totalLength(defaultWalls({ width: 1600, height: 900 })) >
      totalLength(defaultWalls({ width: 400, height: 300 })),
    '큰 캔버스의 벽이 더 김',
  )
})

// ---- 추가 광원 ----
const SPOT_BOXES: Bounds[] = [
  { width: 400, height: 300 },
  { width: 1600, height: 900 },
  { width: 1024, height: 700 },
]
const lightAt = (x: number, y: number): ExtraLight => ({ position: pt(x, y), target: pt(x, y) })

check('lights: 정해진 자리와 색', () => {
  equal(MAX_EXTRA_LIGHTS, 5, '최대 개수')
  equal(EXTRA_LIGHT_COLORS.length, MAX_EXTRA_LIGHTS, '색 개수')
  equal(new Set(EXTRA_LIGHT_COLORS).size, MAX_EXTRA_LIGHTS, '서로 다른 색')
  for (const color of EXTRA_LIGHT_COLORS) {
    assert(/^\d{1,3}, \d{1,3}, \d{1,3}$/.test(color), `색 모양 ${color}`)
  }
  for (const box of SPOT_BOXES) {
    const spots = Array.from({ length: MAX_EXTRA_LIGHTS }, (_, i) => extraLightSpot(i, box))
    equal(new Set(spots.map((s) => `${s.x},${s.y}`)).size, MAX_EXTRA_LIGHTS, '서로 다른 자리')
    const walls = defaultWalls(box)
    for (const spot of spots) {
      assert(
        spot.x > 0 && spot.x < box.width && spot.y > 0 && spot.y < box.height,
        `${box.width}×${box.height}: 캔버스 밖 자리`,
      )
      // 왼쪽 위의 컨트롤 패널(약 300×420px) 밑이면 마우스로 못 잡는다 (넓은 화면에서만 본다)
      if (box.width >= 1000) {
        assert(!(spot.x < 300 && spot.y < 420), `${box.width}×${box.height}: 컨트롤 패널 밑 자리`)
      }
      for (const wall of walls) {
        assert(
          distanceToSegment(spot, wall) >= orbRadius(0) + WALL_HALF_THICKNESS,
          `${box.width}×${box.height}: 기본 벽과 겹치는 자리`,
        )
      }
    }
  }
})

check('lights: 추가는 5개까지, 제거는 마지막 것부터', () => {
  const box = SPOT_BOXES[0]
  let lights: ExtraLight[] = []
  for (let i = 0; i < MAX_EXTRA_LIGHTS; i++) {
    lights = addLight(lights, box)
    equal(lights.length, i + 1, '추가 후 개수')
  }
  lights.forEach((light, i) => {
    const spot = extraLightSpot(i, box)
    equal(light.position.x, spot.x, `${i}번 x`)
    equal(light.position.y, spot.y, `${i}번 y`)
    equal(light.target.x, spot.x, `${i}번 목표 x`)
    equal(light.target.y, spot.y, `${i}번 목표 y`)
  })
  const full = addLight(lights, box)
  equal(full.length, MAX_EXTRA_LIGHTS, '가득 차면 안 늘어남')
  equal(JSON.stringify(full), JSON.stringify(lights), '가득 찼을 때 내용 그대로')

  const before = JSON.stringify(lights)
  let rest = lights
  for (let i = MAX_EXTRA_LIGHTS - 1; i >= 0; i--) {
    rest = removeLight(rest)
    equal(rest.length, i, '제거 후 개수')
    rest.forEach((light, j) => equal(light.position.x, extraLightSpot(j, box).x, '남은 것은 앞쪽'))
  }
  equal(removeLight(rest).length, 0, '0개에서 제거해도 0개')
  equal(JSON.stringify(lights), before, '원래 배열은 안 바뀜')
})

check('lights: 구체 고르기', () => {
  equal(pickLight(pt(10, 10), [], 0), null, '광원 없음')
  const one = [lightAt(100, 100)]
  const reach = orbRadius(0) + GRAB_MARGIN
  equal(pickLight(pt(100, 100), one, 0), 0, '한가운데')
  equal(pickLight(pt(100 + reach, 100), one, 0), 0, '경계는 포함')
  equal(pickLight(pt(100 + reach + 0.01, 100), one, 0), null, '경계 밖')
  equal(pickLight(pt(100 + reach, 100), one, 40), 0, '크기 40 에서는 범위가 더 넓음')
  equal(pickLight(pt(100 + 44, 100), one, 40), 0, '크기 40 의 경계 = 40 + 여유')
  equal(pickLight(pt(100 + 44.01, 100), one, 40), null, '크기 40 의 경계 밖')
  equal(GRAB_MARGIN, 4, '여유')
  // 겹치면 더 가까운 쪽, 같은 거리면 앞 번호
  const two = [lightAt(100, 100), lightAt(106, 100)]
  equal(pickLight(pt(101, 100), two, 0), 0, '앞쪽이 더 가까움')
  equal(pickLight(pt(105, 100), two, 0), 1, '뒤쪽이 더 가까움')
  equal(pickLight(pt(103, 100), two, 0), 0, '같은 거리면 앞 번호')
})

// ---- 선분 데이터 ----
check('gl-data: packSegments — 칸 채우기', () => {
  equal(SEGMENT_SLOTS, 50, '칸 수는 벽 최대 개수')
  const walls = [seg(1, 2, 3, 4), seg(5, 6, 7, 8)]
  const before = JSON.stringify(walls)
  const packed = packSegments(walls)
  equal(packed.length, SEGMENT_SLOTS * 4, '길이')
  equal(Array.from(packed.slice(0, 8)).join(','), '1,2,3,4,5,6,7,8', '앞 두 칸')
  assert(
    packed.slice(8).every((v) => v === 0),
    '남는 칸은 0',
  )
  assert(
    packSegments([]).every((v) => v === 0),
    '벽이 없으면 전부 0',
  )
  const many = Array.from({ length: 55 }, (_, i) => seg(i, i, i + 1, i + 1))
  const packedMany = packSegments(many)
  equal(packedMany.length, SEGMENT_SLOTS * 4, '55개여도 길이는 그대로')
  equal(packedMany[49 * 4], 49, '50번째 칸까지만 쓰임')
  equal(JSON.stringify(walls), before, '입력은 바뀌지 않음')
})

check('gl-data: segmentBlocks — 기본 경우', () => {
  const wall = seg(10, 0, 10, 20)
  assert(segmentBlocks(pt(0, 10), pt(20, 10), wall), '가로지르면 막힘')
  assert(!segmentBlocks(pt(0, 10), pt(5, 10), wall), '벽 앞에서 끝나면 안 막힘')
  assert(!segmentBlocks(pt(0, 30), pt(20, 30), wall), '벽 범위 밖은 안 막힘')
  assert(!segmentBlocks(pt(0, 0), pt(0, 20), wall), '평행하면 안 막힘')
  assert(!segmentBlocks(pt(0, 10), pt(20, 10), seg(10, 5, 10, 5)), '길이 0 인 벽은 안 막힘')
  assert(!segmentBlocks(pt(7, 7), pt(7, 7), wall), '선분 길이 0 은 안 막힘')
  assert(segmentBlocks(pt(20, 10), pt(0, 10), wall), '반대 방향도 막힘')
})

// ---- 보이는 비율 (셰이더의 CPU 판) ----
check('gl-data: shadowFraction — 광원 점 하나는 기준 구현과 일치 (300가지)', () => {
  const rng = mulberry32(611)
  let compared = 0
  for (let c = 0; c < 300; c++) {
    const box: Bounds = { width: 100 + rng() * 300, height: 100 + rng() * 200 }
    const at = () => pt(rng() * box.width, rng() * box.height)
    const walls = Array.from({ length: Math.floor(rng() * 7) }, () => ({ a: at(), b: at() }))
    const light = at()
    for (let i = 0; i < 40; i++) {
      const target = at()
      if (nearBoundary(light, target, walls)) continue
      compared++
      equal(
        shadowFraction(target, [light], walls),
        visibleByDefinition(light, target, walls) ? 1 : 0,
        `케이스 ${c} 점 (${target.x.toFixed(3)}, ${target.y.toFixed(3)})`,
      )
    }
  }
  assert(compared > 8000, `비교한 점이 너무 적음: ${compared}`)
})

check('gl-data: shadowFraction — 광원 점 51개는 점마다 센 비율과 일치 (100가지)', () => {
  const rng = mulberry32(2611)
  for (let c = 0; c < 100; c++) {
    const box: Bounds = { width: 150 + rng() * 250, height: 120 + rng() * 180 }
    const at = () => pt(rng() * box.width, rng() * box.height)
    const walls = Array.from({ length: 1 + Math.floor(rng() * 6) }, () => ({ a: at(), b: at() }))
    const samples = lightSamples(at(), 5 + rng() * 40)
    for (let i = 0; i < 20; i++) {
      const target = at()
      if (samples.some((s) => nearBoundary(s, target, walls))) continue
      const visible = samples.filter((s) => visibleByDefinition(s, target, walls)).length
      near(shadowFraction(target, samples, walls), visible / samples.length, 1e-12, `케이스 ${c}`)
    }
  }
})

check('gl-data: shadowFraction — 다각형 안이면 1, 밖이면 0 (점광원 200가지)', () => {
  const rng = mulberry32(61)
  let compared = 0
  for (let c = 0; c < 200; c++) {
    const box: Bounds = { width: 100 + rng() * 300, height: 100 + rng() * 200 }
    const at = () => pt(rng() * box.width, rng() * box.height)
    const walls = Array.from({ length: 1 + Math.floor(rng() * 7) }, () => ({ a: at(), b: at() }))
    const light = at()
    const polygon = visibilityPolygon(light, walls, box)
    for (let i = 0; i < 30; i++) {
      const target = at()
      if (nearBoundary(light, target, walls)) continue
      compared++
      equal(
        shadowFraction(target, [light], walls),
        pointInPolygon(target, polygon) ? 1 : 0,
        `케이스 ${c}`,
      )
    }
  }
  assert(compared > 4000, `비교한 점이 너무 적음: ${compared}`)
})

check('gl-data: shadowFraction — 막힘의 기본 모양', () => {
  const wall = [seg(100, 30, 100, 70)]
  equal(shadowFraction(pt(150, 50), [pt(50, 50)], []), 1, '벽이 없으면 보임')
  equal(shadowFraction(pt(150, 50), [pt(50, 50)], wall), 0, '벽 뒤는 그림자')
  equal(shadowFraction(pt(150, 5), [pt(50, 50)], wall), 1, '벽 옆은 밝음')
  equal(shadowFraction(pt(150, 50), [], wall), 0, '광원 점이 없으면 0')
  // 광원 점 두 개 중 하나만 벽에 가려지는 자리 → 반그림자
  const half = shadowFraction(pt(150, 50), [pt(50, 50), pt(50, 5)], wall)
  assert(half > 0 && half < 1, `반그림자 ${half}`)
  const samples = lightSamples(pt(50, 50), 20)
  equal(
    shadowFraction(pt(150, 50), samples, wall),
    shadowFraction(pt(150, 50), samples, wall),
    '같은 입력은 같은 값',
  )
  const empty = packSegments([])
  assert(
    Number.isFinite(shadowFraction(pt(1, 1), samples, [seg(5, 5, 5, 5)])) &&
      empty.length === SEGMENT_SLOTS * 4,
    '길이 0 인 벽에서도 유한한 값',
  )
})

// ---- 벤치마크 도우미 ----
check('bench: summarize', () => {
  const s = summarize([1, 2, 3])
  equal(s.frames, 3, '프레임 수')
  equal(s.mean, 2, '평균')
  equal(s.max, 3, '최대')
  const empty = summarize([])
  equal(empty.frames + empty.mean + empty.max, 0, '빈 목록은 모두 0')
})

check('bench: benchLightPosition — 화면 안에서 매 프레임 움직임', () => {
  for (const bounds of [
    { width: 400, height: 300 },
    { width: 1600, height: 900 },
  ]) {
    let previous = benchLightPosition(0, bounds)
    for (let frame = 1; frame <= 300; frame++) {
      const p = benchLightPosition(frame, bounds)
      assert(p.x >= 0 && p.x <= bounds.width && p.y >= 0 && p.y <= bounds.height, '캔버스 밖')
      assert(Math.hypot(p.x - previous.x, p.y - previous.y) >= 4, `프레임 ${frame}: 덜 움직임`)
      previous = p
    }
    const again = benchLightPosition(17, bounds)
    equal(
      JSON.stringify(again),
      JSON.stringify(benchLightPosition(17, bounds)),
      '같은 프레임은 같은 위치',
    )
  }
})

check('bench: compareImages', () => {
  const a = new Uint8ClampedArray(4 * 10)
  const b = new Uint8ClampedArray(4 * 10)
  const same = compareImages(a, b, 16)
  equal(same.meanAbsDiff + same.maxDiff + same.bigRatio, 0, '같은 이미지')
  b[0] = 20
  const one = compareImages(a, b, 16)
  equal(one.maxDiff, 20, '최댓값')
  near(one.bigRatio, 1 / 10, 1e-12, '임계를 넘는 픽셀 비율')
  near(one.meanAbsDiff, 20 / 30, 1e-12, '채널 평균(알파 제외 30개)')
  const small = new Uint8ClampedArray(4 * 10)
  small[0] = 10
  equal(compareImages(a, small, 16).bigRatio, 0, '임계 이하는 비율에 안 셈')
  const alpha = new Uint8ClampedArray(4 * 10)
  alpha[3] = 255
  const onlyAlpha = compareImages(a, alpha, 16)
  equal(onlyAlpha.meanAbsDiff + onlyAlpha.maxDiff + onlyAlpha.bigRatio, 0, '알파는 비교 안 함')
  let threw = false
  try {
    compareImages(a, new Uint8ClampedArray(4 * 9), 16)
  } catch {
    threw = true
  }
  assert(threw, '크기가 다르면 throw')
})

report()
