// 파티클 검증 스크립트. `npm run verify:canvas-particles` 로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
import { MOUSE_CLEAR_RADIUS, step, type Particle } from './physics.ts'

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

const WIDTH = 800
const HEIGHT = 600
const DT = 1 / 60
const MOUSE = { x: 400, y: 300 }

function makeParticles(count: number, seed: number): Particle[] {
  const random = mulberry32(seed)
  return Array.from({ length: count }, () => ({
    x: random() * WIDTH,
    y: random() * HEIGHT,
    vx: 0,
    vy: 0,
    hue: 200,
  }))
}

/** 마우스를 가만히 둔 채 `frames` 프레임 진행한 뒤, 입자들의 마우스까지 거리 */
function settledDistances(clearRadius: number, frames = 900, seed = 1): number[] {
  const particles = makeParticles(300, seed)
  for (let i = 0; i < frames; i++) {
    for (const p of particles) step(p, MOUSE, WIDTH, HEIGHT, DT, clearRadius)
  }
  return particles.map((p) => Math.hypot(p.x - MOUSE.x, p.y - MOUSE.y))
}

check('particles: 마우스 주변 비움 반경이 0 이면 예전처럼 마우스 한 점으로 모임 (비교용)', () => {
  const distances = settledDistances(0)
  const farthest = Math.max(...distances)
  assert(farthest < 2, `모두 마우스 2px 안에 모여야 함 (가장 먼 입자 ${farthest.toFixed(2)}px)`)
})

check('particles: 마우스를 멈춰도 비움 반경 안으로는 뭉치지 않고 반경 둘레에 머묾', () => {
  const R = MOUSE_CLEAR_RADIUS
  const distances = settledDistances(R)
  const nearest = Math.min(...distances)
  const farthest = Math.max(...distances)
  assert(
    nearest > R * 0.8,
    `반경 ${R}px 안쪽으로 파고들면 안 됨 (가장 가까운 입자 ${nearest.toFixed(2)}px)`,
  )
  assert(farthest < R * 1.3, `반경 둘레로 모여야 함 (가장 먼 입자 ${farthest.toFixed(2)}px)`)
})

check('particles: 비움 반경은 인자라서 바꿀 수 있고, 클수록 더 멀리서 멈춤', () => {
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
  const small = mean(settledDistances(10))
  const large = mean(settledDistances(60))
  assert(small > 8 && small < 14, `반경 10: 평균 ${small.toFixed(2)}px`)
  assert(large > 50 && large < 78, `반경 60: 평균 ${large.toFixed(2)}px`)
  assert(large > small * 3, '반경이 크면 더 멀리서 멈춤')
})

check('particles: 입자들이 한 점에 겹치지 않고 둘레에 퍼짐', () => {
  const particles = makeParticles(300, 2)
  for (let i = 0; i < 900; i++) {
    for (const p of particles) step(p, MOUSE, WIDTH, HEIGHT, DT, MOUSE_CLEAR_RADIUS)
  }
  // 마우스 둘레를 8방향으로 나눠서, 입자가 여러 방향에 흩어져 있는지 본다
  const sectors = new Set(
    particles.map(
      (p) =>
        Math.floor(((Math.atan2(p.y - MOUSE.y, p.x - MOUSE.x) + Math.PI) / (2 * Math.PI)) * 8) % 8,
    ),
  )
  assert(sectors.size >= 7, `8방향 중 ${sectors.size}방향에만 있음`)
})

check('particles: 마우스 위에 정확히 겹쳐도 NaN 없이 바깥으로 밀려남', () => {
  const p: Particle = { x: MOUSE.x, y: MOUSE.y, vx: 0, vy: 0, hue: 0 }
  for (let i = 0; i < 300; i++) step(p, MOUSE, WIDTH, HEIGHT, DT, MOUSE_CLEAR_RADIUS)
  assert(Number.isFinite(p.x) && Number.isFinite(p.y), `좌표가 유한하지 않음 (${p.x}, ${p.y})`)
  assert(
    Math.hypot(p.x - MOUSE.x, p.y - MOUSE.y) > MOUSE_CLEAR_RADIUS * 0.8,
    '바깥으로 밀려나야 함',
  )
})

check('particles: 마우스가 없으면(null) 힘 없이 마찰로만 멈춤', () => {
  const p: Particle = { x: 100, y: 100, vx: 5, vy: -3, hue: 0 }
  for (let i = 0; i < 600; i++) step(p, null, WIDTH, HEIGHT, DT, MOUSE_CLEAR_RADIUS)
  assert(Math.hypot(p.vx, p.vy) < 1e-6, '속도가 0 으로 줄어야 함')
})

check('particles: 멀리서는 예전 식 그대로 끌려오고, 비움 반경이 있어도 비슷한 힘', () => {
  const make = (): Particle => ({ x: 100, y: 300, vx: 0, vy: 0, hue: 0 })
  const a = make()
  const b = make()
  step(a, MOUSE, WIDTH, HEIGHT, DT, 0)
  step(b, MOUSE, WIDTH, HEIGHT, DT, MOUSE_CLEAR_RADIUS)
  // 예전 식: 거리 300 → d = 320, 힘 40000 / d², 방향 300 / 320, 마찰 0.96
  const expected = (300 / 320) * (40000 / (320 * 320)) * 0.96
  assert(
    Math.abs(a.vx - expected) < 1e-9,
    `반경 0: 예전과 같아야 함 (기대 ${expected}, 실제 ${a.vx})`,
  )
  assert(Math.abs(a.vy) < 1e-12, '가로로만 끌려야 함')
  assert(
    b.vx > 0 && Math.abs(b.vx - a.vx) / a.vx < 0.2,
    `반경 20: 비슷한 힘이어야 함 (${b.vx} vs ${a.vx})`,
  )
})

check('particles: 화면 밖으로 나가지 않음', () => {
  const particles = makeParticles(100, 3)
  for (let i = 0; i < 600; i++) {
    for (const p of particles)
      step(p, { x: -50, y: HEIGHT + 50 }, WIDTH, HEIGHT, DT, MOUSE_CLEAR_RADIUS)
  }
  assert(
    particles.every((p) => p.x >= 0 && p.x <= WIDTH && p.y >= 0 && p.y <= HEIGHT),
    '모든 입자가 화면 안에 있어야 함',
  )
})

const failed = results.filter((r) => r.error)
console.log(`\n${results.length - failed.length}/${results.length} 통과`)
if (failed.length > 0) throw new Error(`${failed.length}개 검사가 실패했습니다`)
