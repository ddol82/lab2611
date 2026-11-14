// 빛과 그림자 검증 스크립트. `npm run verify:light-shadow` 로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
import {
  HIT_TOLERANCE,
  MIN_WALL_LENGTH,
  distanceToSegment,
  finishDrag,
  rayHit,
  segmentIntersection,
  wallAt,
  type Point,
  type Segment,
} from './geometry.ts'
import { defaultWalls } from './walls.ts'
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

check('geometry: 드래그가 끝났을 때 — 길면 벽을 더하고, 짧으면 그 자리의 벽을 지움', () => {
  const walls = [seg(0, 0, 100, 0), seg(0, 50, 100, 50)]
  const added = finishDrag(walls, pt(10, 10), pt(10 + MIN_WALL_LENGTH, 10))
  equal(added.length, 3, '길이 4 이면 벽이 늘어남')
  equal(JSON.stringify(added[2]), JSON.stringify(seg(10, 10, 10 + MIN_WALL_LENGTH, 10)), '끝점')
  const diagonal = finishDrag(walls, pt(0, 0), pt(30, 40))
  equal(diagonal.length, 3, '대각선 길이 50')
  const tooShort = finishDrag(walls, pt(300, 300), pt(300, 300 + MIN_WALL_LENGTH - 0.01))
  equal(tooShort.length, 2, '짧고 벽이 없는 자리면 그대로')
  const erased = finishDrag(walls, pt(50, 51), pt(50, 52))
  equal(erased.length, 1, '짧게 누른 자리의 벽이 지워짐')
  equal(JSON.stringify(erased[0]), JSON.stringify(walls[0]), '다른 벽은 그대로')
  equal(walls.length, 2, '입력 배열은 바뀌지 않음')
  equal(finishDrag([], pt(1, 1), pt(1, 1)).length, 0, '벽이 없는 상태에서 눌러도 깨지지 않음')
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

report()
