// 파티클 검증 스크립트. `npm run verify:canvas-particles` 로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
import { COUNT_STEP, MAX_COUNT, MIN_COUNT, clampCount, resizeParticles } from './population.ts'
import { DEFAULT_PARAMS, step, type Particle, type ParticleParams } from './physics.ts'
import { separateParticles } from './spacing.ts'
import { HUE_BUCKETS, TRAIL_LENGTH, bucketHue, hueBucket, pushPoint, trailAlpha } from './trail.ts'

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
const R = DEFAULT_PARAMS.clearRadius
/** 반경과 힘 배율만 바꾼 설정 */
const withParams = (clearRadius: number, pull = 1): ParticleParams => ({
  ...DEFAULT_PARAMS,
  clearRadius,
  pull,
})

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

const distanceToMouse = (p: Particle) => Math.hypot(p.x - MOUSE.x, p.y - MOUSE.y)

/** 마우스를 가만히 둔 채 `frames` 프레임 진행한 뒤, 입자들의 마우스까지 거리 */
function settledDistances(params: ParticleParams, frames = 900, seed = 1): number[] {
  const particles = makeParticles(300, seed)
  for (let i = 0; i < frames; i++) {
    for (const p of particles) step(p, MOUSE, WIDTH, HEIGHT, DT, params)
  }
  return particles.map(distanceToMouse)
}

check('particles: 마우스 둘레 반경이 0 이면 예전처럼 마우스 한 점으로 모임 (비교용)', () => {
  const distances = settledDistances(withParams(0))
  const farthest = Math.max(...distances)
  assert(farthest < 2, `모두 마우스 2px 안에 모여야 함 (가장 먼 입자 ${farthest.toFixed(2)}px)`)
})

check('particles: 마우스를 멈춰도 반경 안으로는 뭉치지 않고 반경 둘레에 머묾', () => {
  const distances = settledDistances(DEFAULT_PARAMS)
  const nearest = Math.min(...distances)
  const farthest = Math.max(...distances)
  assert(
    nearest > R * 0.8,
    `반경 ${R}px 안쪽으로 파고들면 안 됨 (가장 가까운 입자 ${nearest.toFixed(2)}px)`,
  )
  assert(farthest < R * 1.3, `반경 둘레로 모여야 함 (가장 먼 입자 ${farthest.toFixed(2)}px)`)
})

check('particles: 반경은 인자라서 바꿀 수 있고, 클수록 더 멀리서 멈춤', () => {
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
  const small = mean(settledDistances(withParams(10)))
  const large = mean(settledDistances(withParams(60)))
  assert(small > 8 && small < 14, `반경 10: 평균 ${small.toFixed(2)}px`)
  assert(large > 50 && large < 78, `반경 60: 평균 ${large.toFixed(2)}px`)
  assert(large > small * 3, '반경이 크면 더 멀리서 멈춤')
})

check(
  'particles: 끌어들이는 힘이 어떤 값이어도 반경 둘레에 앉음 (약하게 1/3 배, 세게 3 배)',
  () => {
    for (const pull of [1 / 3, 3]) {
      const distances = settledDistances(withParams(R, pull), 1800)
      const nearest = Math.min(...distances)
      const farthest = Math.max(...distances)
      assert(nearest > R * 0.8, `힘 ${pull} 배: 반경 안으로 파고듦 (${nearest.toFixed(2)}px)`)
      assert(farthest < R * 1.3, `힘 ${pull} 배: 둘레로 모이지 않음 (${farthest.toFixed(2)}px)`)
    }
  },
)

check('particles: 끌어들이는 힘은 배율만큼 세게 당김 (2 배면 가속도 2 배, 0 이면 안 당김)', () => {
  const pulled = (pull: number) => {
    const p: Particle = { x: 100, y: 300, vx: 0, vy: 0, hue: 0 }
    // 아주 짧은 시간만 진행해서 잘게 나뉘지 않은 한 걸음의 가속만 본다
    step(p, MOUSE, WIDTH, HEIGHT, 1e-3, withParams(R, pull))
    return p.vx
  }
  const one = pulled(1)
  assert(one > 0, '마우스 쪽으로 끌려야 함')
  assert(Math.abs(pulled(2) - 2 * one) < 1e-9, `2 배여야 함 (${pulled(2)} vs ${2 * one})`)
  assert(Math.abs(pulled(0.5) - 0.5 * one) < 1e-9, `0.5 배여야 함 (${pulled(0.5)} vs ${0.5 * one})`)
  assert(pulled(0) === 0, '힘 0 이면 안 움직여야 함')
})

check('particles: 힘이 셀수록 더 빨리 모여듦', () => {
  const framesToGather = (pull: number) => {
    const particles = makeParticles(100, 4)
    for (let frame = 1; frame <= 3000; frame++) {
      for (const p of particles) step(p, MOUSE, WIDTH, HEIGHT, DT, withParams(R, pull))
      const near = particles.filter((p) => distanceToMouse(p) < R * 1.5).length
      if (near >= 95) return frame
    }
    return Infinity
  }
  const weak = framesToGather(0.5)
  const strong = framesToGather(2)
  assert(strong < weak, `힘 2 배 (${strong}프레임)가 0.5 배 (${weak}프레임)보다 빨라야 함`)
})

check('particles: 입자들이 한 점에 겹치지 않고 둘레에 퍼짐', () => {
  const particles = makeParticles(300, 2)
  for (let i = 0; i < 900; i++) {
    for (const p of particles) step(p, MOUSE, WIDTH, HEIGHT, DT, DEFAULT_PARAMS)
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
  for (let i = 0; i < 300; i++) step(p, MOUSE, WIDTH, HEIGHT, DT, DEFAULT_PARAMS)
  assert(Number.isFinite(p.x) && Number.isFinite(p.y), `좌표가 유한하지 않음 (${p.x}, ${p.y})`)
  assert(distanceToMouse(p) > R * 0.8, '바깥으로 밀려나야 함')
})

check('particles: 마우스가 없으면(null) 힘 없이 마찰로만 멈춤', () => {
  const p: Particle = { x: 100, y: 100, vx: 5, vy: -3, hue: 0 }
  for (let i = 0; i < 600; i++) step(p, null, WIDTH, HEIGHT, DT, DEFAULT_PARAMS)
  assert(Math.hypot(p.vx, p.vy) < 1e-6, '속도가 0 으로 줄어야 함')
})

check('particles: 멀리서는 예전 식 그대로 끌려오고, 반경이 있어도 비슷한 힘', () => {
  const make = (): Particle => ({ x: 100, y: 300, vx: 0, vy: 0, hue: 0 })
  const a = make()
  const b = make()
  step(a, MOUSE, WIDTH, HEIGHT, DT, withParams(0))
  step(b, MOUSE, WIDTH, HEIGHT, DT, DEFAULT_PARAMS)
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
      step(p, { x: -50, y: HEIGHT + 50 }, WIDTH, HEIGHT, DT, DEFAULT_PARAMS)
  }
  assert(
    particles.every((p) => p.x >= 0 && p.x <= WIDTH && p.y >= 0 && p.y <= HEIGHT),
    '모든 입자가 화면 안에 있어야 함',
  )
})

// ---- 입자 간격 (서로 밀어내기) ----
const dist = (a: Particle, b: Particle) => Math.hypot(a.x - b.x, a.y - b.y)
const at = (x: number, y: number): Particle => ({ x, y, vx: 0, vy: 0, hue: 0 })

/** 한 입자 둘레 `radius` 안에 다른 입자가 있는 입자의 수 */
function crowded(particles: Particle[], radius: number): number {
  let count = 0
  for (let i = 0; i < particles.length; i++) {
    for (let j = 0; j < particles.length; j++) {
      if (i !== j && dist(particles[i], particles[j]) < radius) {
        count += 1
        break
      }
    }
  }
  return count
}

/** 같은 1px 칸에 가장 많이 겹친 입자 수 */
function densestCell(particles: Particle[]): number {
  const cells = new Map<string, number>()
  for (const p of particles) {
    const key = `${Math.round(p.x)},${Math.round(p.y)}`
    cells.set(key, (cells.get(key) ?? 0) + 1)
  }
  return Math.max(...cells.values())
}

check('spacing: 간격이 0 이면 아무것도 안 함', () => {
  const particles = [at(100, 100), at(100, 100), at(101, 100)]
  separateParticles(particles, 0, WIDTH, HEIGHT)
  assert(
    particles.every((p, i) => p.x === [100, 100, 101][i] && p.y === 100),
    '입자가 그대로여야 함',
  )
})

check('spacing: 간격 안의 두 입자는 서로 반대쪽으로 같은 만큼 밀려 간격만큼 벌어짐', () => {
  const a = at(100, 100)
  const b = at(102, 100)
  separateParticles([a, b], 6, WIDTH, HEIGHT, 20)
  assert(Math.abs(dist(a, b) - 6) < 0.05, `간격 6 이어야 함 (${dist(a, b).toFixed(3)})`)
  assert(Math.abs((a.x + b.x) / 2 - 101) < 1e-9, '가운데는 그대로여야 함')
  assert(Math.abs(a.y - 100) < 1e-9 && Math.abs(b.y - 100) < 1e-9, '옆으로 안 밀려야 함')
  assert(a.x < b.x, '순서가 바뀌면 안 됨')
})

check('spacing: 간격 밖의 입자는 건드리지 않음', () => {
  const a = at(100, 100)
  const b = at(110, 100)
  separateParticles([a, b], 6, WIDTH, HEIGHT)
  assert(a.x === 100 && b.x === 110 && a.y === 100 && b.y === 100, '그대로여야 함')
})

check('spacing: 정확히 같은 자리의 입자도 NaN 없이 갈라짐', () => {
  const particles = Array.from({ length: 5 }, () => at(300, 300))
  separateParticles(particles, 4, WIDTH, HEIGHT, 30)
  assert(
    particles.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
    '좌표가 유한해야 함',
  )
  assert(crowded(particles, 3) === 0, `아직 겹친 입자가 있음 (${crowded(particles, 3)}개)`)
  const ys = particles.map((p) => p.y)
  assert(
    Math.max(...ys) - Math.min(...ys) > 2,
    '한 줄로만 갈라지면 안 됨 (여러 방향으로 퍼져야 함)',
  )
})

check('spacing: 화면 밖으로 밀려나지 않음', () => {
  const particles = Array.from({ length: 30 }, () => at(0, 0))
  separateParticles(particles, 8, WIDTH, HEIGHT, 10)
  assert(
    particles.every((p) => p.x >= 0 && p.x <= WIDTH && p.y >= 0 && p.y <= HEIGHT),
    '모두 화면 안이어야 함',
  )
})

check('spacing: 입력 배열의 순서와 개수는 그대로', () => {
  const particles = [at(5, 5), at(5, 5), at(50, 50)]
  const ref = [...particles]
  separateParticles(particles, 4, WIDTH, HEIGHT)
  assert(
    particles.length === 3 && particles.every((p, i) => p === ref[i]),
    '같은 입자 객체가 같은 자리에 있어야 함',
  )
})

check(
  'spacing: 마우스를 천천히 움직여도 입자들이 한 점에 쌓이지 않고 퍼짐 (간격이 0 이면 쌓임)',
  () => {
    const run = (spacing: number) => {
      const random = mulberry32(1)
      const particles: Particle[] = Array.from({ length: 400 }, () => ({
        x: random() * 1000,
        y: random() * 600,
        vx: 0,
        vy: 0,
        hue: 0,
      }))
      const params = { ...DEFAULT_PARAMS, spacing }
      let mouse = { x: 300, y: 300 }
      const advance = (frames: number, speed: number, from: number) => {
        for (let frame = 0; frame < frames; frame++) {
          mouse = { x: 300 + (speed / 60) * (from + frame), y: 300 }
          for (const p of particles) step(p, mouse, 1000, 600, DT, params)
          separateParticles(particles, spacing, 1000, 600)
        }
      }
      advance(900, 0, 0) // 가만히 둔 마우스 둘레로 모임
      advance(60 * 20, 20, 0) // 20px/s 로 20초 천천히 움직임
      const farthest = Math.max(...particles.map((p) => Math.hypot(p.x - mouse.x, p.y - mouse.y)))
      return { densest: densestCell(particles), farthest, mouse, particles }
    }
    const off = run(0)
    assert(off.densest >= 300, `(비교) 간격 0 이면 한 칸에 몰려야 함 (${off.densest}개)`)
    const on = run(4)
    assert(on.densest <= 6, `간격 4: 한 칸에 ${on.densest}개나 쌓임`)
    // 퍼지되 마우스 둘레에 모여 있어야 한다 (사방으로 흩어지면 안 됨)
    assert(on.farthest < 120, `마우스에서 너무 멀리 흩어짐 (${on.farthest.toFixed(0)}px)`)
    assert(
      crowded(on.particles, 1) < 10,
      `1px 안에 이웃이 있는 입자가 많음 (${crowded(on.particles, 1)}개)`,
    )
  },
)

check('spacing: 간격이 클수록 입자들이 더 넓게 퍼짐', () => {
  const spread = (spacing: number) => {
    const random = mulberry32(2)
    const particles: Particle[] = Array.from({ length: 300 }, () => ({
      x: random() * WIDTH,
      y: random() * HEIGHT,
      vx: 0,
      vy: 0,
      hue: 0,
    }))
    const params = { ...DEFAULT_PARAMS, spacing }
    for (let frame = 0; frame < 900; frame++) {
      for (const p of particles) step(p, MOUSE, WIDTH, HEIGHT, DT, params)
      separateParticles(particles, spacing, WIDTH, HEIGHT)
    }
    const distances = particles.map(distanceToMouse).sort((a, b) => a - b)
    return distances[Math.floor(distances.length * 0.9)]
  }
  const small = spread(2)
  const large = spread(8)
  assert(
    large > small + 5,
    `간격 8 (${large.toFixed(1)}px)이 간격 2 (${small.toFixed(1)}px)보다 넓어야 함`,
  )
})

// ---- 잔상(꼬리) ----
check('trail: 점을 쌓다가 정해진 길이를 넘으면 가장 오래된 점부터 버림', () => {
  const points: number[] = []
  const max = TRAIL_LENGTH + 1
  for (let i = 0; i < max + 10; i++) pushPoint(points, i, i * 2)
  assert(points.length === max * 2, `점 ${max}개(숫자 ${max * 2}개)만 남아야 함 (${points.length})`)
  assert(
    points[0] === 10 && points[1] === 20,
    `가장 오래된 점은 10 번째여야 함 (${points[0]}, ${points[1]})`,
  )
  assert(
    points[points.length - 2] === max + 9 && points[points.length - 1] === (max + 9) * 2,
    '가장 새 점이 맨 끝에 있어야 함',
  )
})

check('trail: 처음에는 점이 모자라도 그대로 쌓임', () => {
  const points: number[] = []
  pushPoint(points, 1, 2)
  pushPoint(points, 3, 4)
  assert(points.join(',') === '1,2,3,4', `쌓이는 순서가 다름 (${points.join(',')})`)
})

check('trail: 오래된 점일수록 흐리고, 가장 새 점은 그대로 보임, 끝에서는 거의 안 보임', () => {
  assert(trailAlpha(0) === 1, `가장 새 점은 1 이어야 함 (${trailAlpha(0)})`)
  for (let age = 1; age <= TRAIL_LENGTH; age++) {
    assert(trailAlpha(age) < trailAlpha(age - 1), `${age} 번째가 ${age - 1} 번째보다 흐려야 함`)
  }
  assert(trailAlpha(TRAIL_LENGTH) < 0.1, `끝은 거의 안 보여야 함 (${trailAlpha(TRAIL_LENGTH)})`)
  assert(trailAlpha(TRAIL_LENGTH) > 0, '끝도 0 보다는 커야 함')
  assert(trailAlpha(5) > 0.25, `꼬리 앞쪽은 또렷해야 함 (5 번째 ${trailAlpha(5)})`)
})

check('trail: 꼬리 길이만큼 지나면 이전 자리의 흔적이 남지 않음 (오래된 점이 모두 버려짐)', () => {
  const points: number[] = []
  // 처음 자리 (0, 0) 에서 움직이다가 (100, 100) 에 멈춰 선 입자
  for (let i = 0; i < 5; i++) pushPoint(points, i, i)
  for (let i = 0; i < TRAIL_LENGTH + 1; i++) pushPoint(points, 100, 100)
  assert(
    points.every((value) => value === 100),
    `멈춘 뒤에는 예전 자리의 점이 하나도 없어야 함 (${points.join(',')})`,
  )
})

check(
  'trail: 색(hue)을 몇 칸으로 묶어서 한 번에 그림 — 칸 번호는 범위 안이고 색이 같으면 같은 칸',
  () => {
    assert(HUE_BUCKETS === 8, `칸이 8 개여야 함 (${HUE_BUCKETS})`)
    assert(
      hueBucket(200) === 0 && hueBucket(319.9) === HUE_BUCKETS - 1,
      '처음(200)과 끝(320 미만) 칸',
    )
    assert(hueBucket(120) === 0 && hueBucket(400) === HUE_BUCKETS - 1, '범위 밖은 양 끝 칸으로')
    let previous = 0
    for (let hue = 200; hue < 320; hue += 1) {
      const bucket = hueBucket(hue)
      assert(
        bucket >= previous && bucket < HUE_BUCKETS,
        `${hue}: 칸 번호가 줄거나 범위를 벗어남 (${bucket})`,
      )
      previous = bucket
    }
    const seen = new Set(Array.from({ length: 120 }, (_, i) => hueBucket(200 + i)))
    assert(seen.size === HUE_BUCKETS, `모든 칸이 쓰여야 함 (${seen.size}칸)`)
    for (let bucket = 0; bucket < HUE_BUCKETS; bucket++) {
      assert(
        hueBucket(bucketHue(bucket)) === bucket,
        `${bucket} 번 칸의 대표색이 자기 칸에 있어야 함`,
      )
    }
  },
)

// ---- 입자 수 ----
check('population: 입자 수는 최소 10 개, 최대 400 개로 맞춰지고 정수로 반올림됨', () => {
  assert(
    MIN_COUNT === 10 && MAX_COUNT === 400,
    `범위가 10~400 이어야 함 (${MIN_COUNT}~${MAX_COUNT})`,
  )
  assert(clampCount(5) === 10, '5 → 10')
  assert(clampCount(10) === 10, '10 → 10')
  assert(clampCount(123.6) === 124, '123.6 → 124')
  assert(clampCount(400) === 400, '400 → 400')
  assert(clampCount(900) === 400, '900 → 400')
  assert(clampCount(-3) === 10, '-3 → 10')
  assert(clampCount(Number.NaN) === 400, 'NaN → 400 (기본: 전부)')
})

check('population: 슬라이더 간격은 10 개이고 최솟값과 최댓값 모두 그 간격에 맞음', () => {
  assert(COUNT_STEP === 10, `간격이 10 이어야 함 (${COUNT_STEP})`)
  assert(MIN_COUNT % COUNT_STEP === 0, `최솟값 ${MIN_COUNT} 이 간격에 안 맞음`)
  assert((MAX_COUNT - MIN_COUNT) % COUNT_STEP === 0, `최댓값 ${MAX_COUNT} 에 슬라이더가 못 닿음`)
})

check('population: 수를 줄이면 앞쪽 입자를 그대로 두고, 늘리면 새 입자만 더함', () => {
  const originals = makeParticles(400, 5)
  const fewer = resizeParticles(originals, 50, () => {
    throw new Error('줄일 때는 새 입자를 만들지 않아야 함')
  })
  assert(fewer.length === 50, `50 개여야 함 (${fewer.length})`)
  assert(
    fewer.every((p, i) => p === originals[i]),
    '앞쪽 입자가 그대로여야 함',
  )
  assert(originals.length === 400, '입력 배열은 바뀌지 않음')

  let made = 0
  const more = resizeParticles(fewer, 120, () => {
    made += 1
    return { x: 1, y: 2, vx: 0, vy: 0, hue: 3 }
  })
  assert(
    more.length === 120 && made === 70,
    `70 개만 새로 만들어야 함 (길이 ${more.length}, 만든 수 ${made})`,
  )
  assert(
    fewer.every((p, i) => p === more[i]),
    '기존 입자가 그대로여야 함',
  )
  assert(fewer.length === 50, '입력 배열은 바뀌지 않음')

  const same = resizeParticles(more, 120, () => {
    throw new Error('같은 수일 때는 새 입자를 만들지 않아야 함')
  })
  assert(same.length === 120 && same.every((p, i) => p === more[i]), '같은 수면 그대로')
})

check('population: 범위 밖 수는 맞춰서 처리 (너무 적게도 많게도 못 만듦)', () => {
  const originals = makeParticles(400, 6)
  assert(resizeParticles(originals, 1, () => originals[0]).length === 10, '1 → 10 개')
  const grown = resizeParticles(originals.slice(0, 20), 9999, () => originals[0])
  assert(grown.length === 400, `9999 → 400 개 (${grown.length})`)
})

const failed = results.filter((r) => r.error)
console.log(`\n${results.length - failed.length}/${results.length} 통과`)
if (failed.length > 0) throw new Error(`${failed.length}개 검사가 실패했습니다`)
