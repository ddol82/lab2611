// 빛과 그림자 WebGL 이식의 검증 스크립트. `npm run verify:light-shadow-gl` 로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
// 셰이더 자체는 Node 에서 못 돌려서, 셰이더가 하는 일을 그대로 옮긴 CPU 판(`gl-data.ts`)을 검증하고
// 화면은 브라우저에서 확인한다.
import { distanceToSegment, rayHit, type Point, type Segment } from '../light-shadow/geometry.ts'
import { lightSamples, visibilityPolygon, type Bounds } from '../light-shadow/visibility.ts'
import { SEGMENT_SLOTS, packSegments, segmentBlocks, shadowFraction } from './gl-data.ts'
import { benchLightPosition, compareImages, summarize } from './bench.ts'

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

// ---- 선분 데이터 ----
check('gl-data: packSegments — 칸 채우기', () => {
  equal(SEGMENT_SLOTS, 20, '칸 수는 벽 최대 개수')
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
  const many = Array.from({ length: 25 }, (_, i) => seg(i, i, i + 1, i + 1))
  const packedMany = packSegments(many)
  equal(packedMany.length, SEGMENT_SLOTS * 4, '25개여도 길이는 그대로')
  equal(packedMany[19 * 4], 19, '20번째 칸까지만 쓰임')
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
    Number.isFinite(shadowFraction(pt(1, 1), samples, [seg(5, 5, 5, 5)])) && empty.length === 80,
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
