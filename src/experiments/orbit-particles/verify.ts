// 공전 파티클 최적화 검증 스크립트. `npm run verify:orbit-particles` 로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
// 셰이더(GLSL)와 WebGL 그리기는 브라우저에서만 돌아서 여기서는 검사하지 않고, 같은 수식의 JS 쪽(`orbit.ts`, `lens.ts`, `core.ts`)을 검사한다.
import {
  FOV_Y,
  DEFAULT_CAMERA,
  MAX_DISTANCE,
  MAX_PITCH,
  MIN_DISTANCE,
  dragCamera,
  eyePosition,
  identity,
  lookAt,
  multiply,
  perspective,
  transformPoint,
  viewProjection,
  zoomCamera,
  type Mat4,
} from './camera.ts'
import {
  CORE_CENTER_COLOR,
  CORE_COLOR_RADIUS,
  CORE_EDGE_COLOR,
  CORE_EDGE_FLOOR,
  CORE_EDGE_WIDTH,
  CORE_FADE_START,
  CORE_FALLOFF,
  CORE_RADIUS,
  CORE_SCALE,
  CORE_STRENGTH,
  coreIntensity,
  coreRadius,
  innerSoftening,
  softenedBrightness,
} from './core.ts'
import {
  FADE_INNER,
  FADE_OUTER,
  HOLE_DARKNESS,
  HOLE_GLOW,
  HOLE_HALO,
  holeQuadExtent,
  holeRadius,
  holeScreen,
} from './hole.ts'
import { LENS_EINSTEIN, MAX_MAGNIFICATION, lensImages } from './lens.ts'
import {
  COUNT_STEPS,
  DEFAULT_COUNT_INDEX,
  MAX_COUNT,
  MODE_SWITCH_COUNT,
  RingStats,
  STEADY_LIGHT_COUNT,
  countAfterModeSwitch,
  countIndexOf,
  countLabel,
  formatBytes,
  formatMs,
  fpsFrom,
  gpuBufferBytes,
  intensityFor,
  jsBufferBytes,
  limitCountIndex,
  limitNotice,
  maxCountIndex,
  particleSummary,
  percentile,
  screenBufferBytes,
  spiralSummary,
  usableDepth,
} from './metrics.ts'
import { rangeFraction } from './slider.ts'
import {
  BULGE_FRACTION,
  BULGE_OUTER_RADIUS,
  BULGE_SCALE_RADIUS,
  DEFAULT_ELLIPTICITY,
  DEFAULT_PRESET,
  DEFAULT_SPEED,
  DEFAULT_SPIRAL,
  DEFAULT_TWIST,
  ELLIPTICITY_STEP,
  FLOATS_PER_ORBIT,
  GALAXY_INNER_RADIUS,
  GRAVITY,
  INNER_RADIUS,
  MAX_DISK_TILT,
  MAX_ELLIPTICITY,
  MAX_FRAME_SECONDS,
  MAX_SPEED,
  MAX_TILT,
  MAX_TWIST,
  MIN_ELLIPTICITY,
  MIN_SPEED,
  MIN_TWIST,
  OUTER_RADIUS,
  PATTERN_COROTATION_RADIUS,
  PATTERN_SPEED,
  PRESETS,
  SPEED_STEP,
  SPIRAL_TILT_LIMIT,
  TWIST_STEP,
  activeSpiral,
  advanceTime,
  angularSpeed,
  colorRadiusRange,
  makeOrbits,
  orbitPosition,
  orbitalPeriod,
  writePositions,
  type SpiralShape,
} from './orbit.ts'
import { sectionAfterPresetChange, toggleSection } from './panels.ts'
import {
  DEFAULT_BRIGHTNESS,
  DEFAULT_COLOR_DEPTH,
  DEFAULT_MODE,
  DEFAULT_SETTINGS,
  MAX_BRIGHTNESS,
  MIN_BRIGHTNESS,
  STORAGE_KEY,
  loadSettings,
  parseSettings,
  saveSettings,
  type Settings,
  type SettingsStorage,
} from './settings.ts'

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

function near(actual: number, expected: number, tolerance: number, label = '') {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    throw new Error(`${label} 기대 ${expected} ± ${tolerance}, 실제 ${actual}`.trim())
  }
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

const TAU = Math.PI * 2

function report() {
  const failed = results.filter((r) => r.error)
  console.log(`\n${results.length - failed.length}/${results.length} 통과`)
  if (failed.length > 0) throw new Error(`${failed.length}개 검사가 실패했습니다`)
}

// ---- 궤도 ----
check(
  'orbit: 케플러 제3법칙 — 각속도² × 반지름³ 이 늘 같고(= 중력 계수), 반지름이 4배면 각속도는 1/8',
  () => {
    for (const r of [INNER_RADIUS, 4, 7.3, OUTER_RADIUS]) {
      near(angularSpeed(r) ** 2 * r ** 3, GRAVITY, 1e-9, `r=${r}`)
    }
    near(angularSpeed(8) / angularSpeed(2), 1 / 8, 1e-12, '4배')
    near(angularSpeed(3, 25), Math.sqrt(25 / 27), 1e-12, '중력 계수를 바꿔도 같은 식')
  },
)

check(
  'orbit: 중력 계수를 k² 배 하면 각속도가 k 배이고, 속도 ×1.0 이면 시뮬레이션 시간이 실제 시간과 같음',
  () => {
    assert(GRAVITY > 0, `중력 계수 ${GRAVITY}`)
    for (const k of [0.3, 2]) {
      near(
        angularSpeed(INNER_RADIUS, GRAVITY * k * k),
        k * angularSpeed(INNER_RADIUS),
        1e-12,
        `${k}배`,
      )
    }
    // 시간은 실제 시간 그대로 흐른다 (60프레임 = 1초)
    let t = 0
    for (let i = 0; i < 60; i++) t = advanceTime(t, 1000 / 60, 1)
    near(t, 1, 1e-9, '1초 뒤')
  },
)

check('orbit: 주기 = 2π ÷ 각속도, 바깥 궤도일수록 길다', () => {
  near(orbitalPeriod(5), TAU / angularSpeed(5), 1e-12)
  assert(
    orbitalPeriod(3) < orbitalPeriod(6) && orbitalPeriod(6) < orbitalPeriod(12),
    '주기가 반지름과 함께 늘어남',
  )
  near(orbitalPeriod(8) / orbitalPeriod(2), 8, 1e-9, '반지름 4배 → 주기 8배')
})

check('orbit: 기울기 0, 노드 0 이면 XZ 평면에서 +X 쪽에서 +Z 쪽으로 돈다', () => {
  const out = new Float64Array(3)
  orbitPosition(out, 0, 5, 0, 0, 0, 0)
  near(out[0], 5, 1e-12, '시작 x')
  near(out[1], 0, 1e-12, '시작 y')
  near(out[2], 0, 1e-12, '시작 z')
  const quarter = TAU / 4 / angularSpeed(5) // 4분의 1 주기
  orbitPosition(out, 0, 5, 0, 0, 0, quarter)
  near(out[0], 0, 1e-9, '1/4 주기 x')
  near(out[2], 5, 1e-9, '1/4 주기 z')
})

check('orbit: 시작 각도가 위치에 더해지고, 한 주기 뒤에는 제자리로 돌아옴', () => {
  const a = new Float64Array(3)
  const b = new Float64Array(3)
  orbitPosition(a, 0, 6, 1.1, 0.07, 2.3, 0)
  orbitPosition(b, 0, 6, 1.1, 0.07, 2.3, orbitalPeriod(6))
  for (let k = 0; k < 3; k++) near(b[k], a[k], 1e-9, `축 ${k}`)
  const c = new Float64Array(3)
  orbitPosition(c, 0, 6, 0.5, 0, 0, 0) // 시작 각도 0.5, 기울기 0, 노드 0
  near(c[0], 6 * Math.cos(0.5), 1e-12, '시작 각도 0.5')
  near(c[2], 6 * Math.sin(0.5), 1e-12)
})

check(
  'orbit: 중심에서의 거리는 늘 반지름이고, 위치는 기울기·노드가 정한 한 평면 위에 있음 (임의 500개)',
  () => {
    const rng = mulberry32(1)
    const out = new Float64Array(3)
    for (let i = 0; i < 500; i++) {
      const r = INNER_RADIUS + rng() * (OUTER_RADIUS - INNER_RADIUS)
      const theta0 = rng() * TAU
      const tilt = (rng() * 2 - 1) * MAX_TILT
      const node = rng() * TAU
      const t = rng() * 500
      orbitPosition(out, 0, r, theta0, tilt, node, t)
      near(Math.hypot(out[0], out[1], out[2]), r, 1e-9, '거리')
      // 궤도면의 법선: (sin i · sin Ω, cos i, sin i · cos Ω)
      const dot =
        out[0] * Math.sin(tilt) * Math.sin(node) +
        out[1] * Math.cos(tilt) +
        out[2] * Math.sin(tilt) * Math.cos(node)
      near(dot, 0, 1e-9, '궤도면 위')
    }
  },
)

check('orbit: 기울기가 크면 위아래로 벌어지고(|y| ≤ r·sin 기울기), 기울기 0 이면 y 는 0', () => {
  const out = new Float64Array(3)
  let maxY = 0
  for (let k = 0; k < 360; k++) {
    orbitPosition(out, 0, 10, k * 0.0174533, 0.1, 0.7, 0)
    maxY = Math.max(maxY, Math.abs(out[1]))
    assert(Math.abs(out[1]) <= 10 * Math.sin(0.1) + 1e-9, 'y 한계')
  }
  near(maxY, 10 * Math.sin(0.1), 1e-3, '꼭대기까지 올라감')
  orbitPosition(out, 0, 10, 1.3, 0, 2.2, 3.3)
  near(out[1], 0, 1e-12, '기울기 0')
})

check('orbit: 모두 같은 방향으로 돈다 (각운동량의 평면 법선 성분 부호가 같음, 임의 300개)', () => {
  const rng = mulberry32(2)
  const p = new Float64Array(3)
  const q = new Float64Array(3)
  for (let i = 0; i < 300; i++) {
    const r = INNER_RADIUS + rng() * (OUTER_RADIUS - INNER_RADIUS)
    const theta0 = rng() * TAU
    const tilt = (rng() * 2 - 1) * MAX_TILT
    const node = rng() * TAU
    orbitPosition(p, 0, r, theta0, tilt, node, 1)
    orbitPosition(q, 0, r, theta0, tilt, node, 1.01)
    const cross = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
    const normal = [
      Math.sin(tilt) * Math.sin(node),
      Math.cos(tilt),
      Math.sin(tilt) * Math.cos(node),
    ]
    const along = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2]
    assert(along < 0, `궤도 ${i}: 각운동량이 법선과 같은 쪽 (${along})`)
  }
})

check('orbit: 입력 배열의 offset 자리에만 쓴다', () => {
  const out = new Float32Array(9).fill(-7)
  orbitPosition(out, 3, 4, 0, 0, 0, 0)
  equal(out[0], -7)
  equal(out[2], -7)
  near(out[3], 4, 1e-6)
  equal(out[6], -7)
})

check(
  'orbit: makeOrbits — 같은 시드는 같은 값, 앞쪽 N개는 개수가 달라도 똑같음 (개수 슬라이더가 부분집합을 보여 줌)',
  () => {
    const small = makeOrbits(1000)
    const big = makeOrbits(5000)
    equal(small.length, 1000 * FLOATS_PER_ORBIT)
    equal(big.length, 5000 * FLOATS_PER_ORBIT)
    for (let i = 0; i < small.length; i++) equal(small[i], big[i], `값 ${i}`)
    const again = makeOrbits(1000)
    for (let i = 0; i < small.length; i++) equal(again[i], small[i], `재현 ${i}`)
    const other = makeOrbits(1000, 99)
    let different = 0
    for (let i = 0; i < small.length; i++) if (other[i] !== small[i]) different += 1
    assert(different > small.length / 2, '시드가 다르면 값이 다름')
    equal(makeOrbits(0).length, 0)
  },
)

check('orbit: makeOrbits — 값의 범위와 분포 (반지름은 안쪽이 더 빽빽하고, 반지름 범위 안)', () => {
  const orbits = makeOrbits(100_000)
  let inner = 0
  let minR = Infinity
  let maxR = 0
  const mid = Math.sqrt(INNER_RADIUS * OUTER_RADIUS) // 로그 척도의 가운데
  for (let i = 0; i < 100_000; i++) {
    const r = orbits[i * 4]
    const theta0 = orbits[i * 4 + 1]
    const tilt = orbits[i * 4 + 2]
    const node = orbits[i * 4 + 3]
    minR = Math.min(minR, r)
    maxR = Math.max(maxR, r)
    if (r < mid) inner += 1
    assert(theta0 >= 0 && theta0 < TAU + 1e-6, `시작 각도 ${theta0}`)
    assert(Math.abs(tilt) <= MAX_TILT + 1e-6, `기울기 ${tilt}`)
    assert(node >= 0 && node < TAU + 1e-6, `노드 ${node}`)
  }
  assert(minR >= INNER_RADIUS - 1e-6 && maxR <= OUTER_RADIUS + 1e-6, `반지름 ${minR}~${maxR}`)
  assert(inner / 100_000 > 0.45 && inner / 100_000 < 0.55, `안쪽 절반 비율 ${inner / 100_000}`)
  assert(maxR > OUTER_RADIUS - 0.5 && minR < INNER_RADIUS + 0.1, '범위 끝까지 퍼져 있음')
})

check('orbit: writePositions 는 하나씩 구한 위치와 같고, 앞쪽 count 개만 씀', () => {
  const orbits = makeOrbits(2000)
  const out = new Float32Array(3 * 2000).fill(123)
  writePositions(out, orbits, 1500, 42.5)
  const single = new Float64Array(3)
  for (const i of [0, 1, 500, 1499]) {
    orbitPosition(
      single,
      0,
      orbits[i * 4],
      orbits[i * 4 + 1],
      orbits[i * 4 + 2],
      orbits[i * 4 + 3],
      42.5,
    )
    for (let k = 0; k < 3; k++) near(out[i * 3 + k], single[k], 2e-5, `입자 ${i} 축 ${k}`)
  }
  equal(out[1500 * 3], 123, 'count 뒤는 그대로')
  equal(out[2000 * 3 - 1], 123)
})

check('orbit: 시간이 흐르면 안쪽 입자가 바깥 입자보다 더 많이 돈다', () => {
  const a = new Float64Array(3)
  const b = new Float64Array(3)
  orbitPosition(a, 0, 3, 0, 0, 0, 0)
  orbitPosition(b, 0, 3, 0, 0, 0, 1)
  const inner = Math.acos((a[0] * b[0] + a[2] * b[2]) / 9)
  orbitPosition(a, 0, 12, 0, 0, 0, 0)
  orbitPosition(b, 0, 12, 0, 0, 0, 1)
  const outer = Math.acos((a[0] * b[0] + a[2] * b[2]) / 144)
  assert(inner > outer * 7, `안쪽 ${inner} rad, 바깥 ${outer} rad`)
})

// ---- 프리셋(원반, 은하) ----
check(
  'preset: 프리셋은 원반(1)·은하(2)·나선 은하(3)이고 기본은 원반, 안 정하면 원반과 같은 입자',
  () => {
    equal(JSON.stringify(PRESETS), JSON.stringify(['disk', 'galaxy', 'spiral']))
    equal(DEFAULT_PRESET, 'disk')
    const implicit = makeOrbits(2000)
    const explicit = makeOrbits(2000, undefined, 'disk')
    for (let i = 0; i < implicit.length; i++) equal(explicit[i], implicit[i], `값 ${i}`)
  },
)

check(
  'preset: 은하도 같은 시드는 같은 값이고 앞쪽 N개는 개수가 달라도 똑같음, 원반과는 다름',
  () => {
    const small = makeOrbits(1000, undefined, 'galaxy')
    const big = makeOrbits(6000, undefined, 'galaxy')
    equal(small.length, 1000 * FLOATS_PER_ORBIT)
    for (let i = 0; i < small.length; i++) equal(small[i], big[i], `값 ${i}`)
    const again = makeOrbits(1000, undefined, 'galaxy')
    for (let i = 0; i < small.length; i++) equal(again[i], small[i], `재현 ${i}`)
    const disk = makeOrbits(1000, undefined, 'disk')
    let different = 0
    for (let i = 0; i < small.length; i++) if (disk[i] !== small[i]) different += 1
    assert(different > small.length / 2, '원반과 값이 다름')
    equal(makeOrbits(0, undefined, 'galaxy').length, 0)
  },
)

check(
  'preset: 은하 입자의 값은 모두 유한하고 범위 안 (반지름, 각도, 기울기 −원반 상한 ~ π)',
  () => {
    const orbits = makeOrbits(100_000, undefined, 'galaxy')
    let minR = Infinity
    let maxR = 0
    for (let i = 0; i < 100_000; i++) {
      const [r, theta0, tilt, node] = [
        orbits[i * 4],
        orbits[i * 4 + 1],
        orbits[i * 4 + 2],
        orbits[i * 4 + 3],
      ]
      assert(
        Number.isFinite(r) &&
          Number.isFinite(theta0) &&
          Number.isFinite(tilt) &&
          Number.isFinite(node),
        `입자 ${i}`,
      )
      minR = Math.min(minR, r)
      maxR = Math.max(maxR, r)
      assert(theta0 >= 0 && theta0 < TAU + 1e-6, `시작 각도 ${theta0}`)
      assert(tilt >= -MAX_DISK_TILT - 1e-6 && tilt <= Math.PI + 1e-6, `기울기 ${tilt}`)
      assert(node >= 0 && node < TAU + 1e-6, `노드 ${node}`)
    }
    assert(minR >= GALAXY_INNER_RADIUS - 1e-6, `가장 안쪽 ${minR}`)
    assert(maxR <= OUTER_RADIUS + 1e-6, `가장 바깥쪽 ${maxR}`)
    assert(minR < GALAXY_INNER_RADIUS + 0.2, '안쪽 끝까지 입자가 있음 (안쪽에 빈 띠가 없음)')
    assert(GALAXY_INNER_RADIUS < INNER_RADIUS, '은하는 원반보다 더 안쪽까지 채움')
  },
)

check('preset: 은하의 중심 팽대부 — 궤도면이 사방을 향하는 입자가 BULGE_FRACTION 만큼 있음', () => {
  const orbits = makeOrbits(200_000, undefined, 'galaxy')
  // 궤도면이 거의 수직(기울기가 π/2 근처)인 입자는 팽대부에만 있다(원반의 기울기는 0.3 이하).
  // 팽대부 궤도면은 cos(기울기) 가 −1~1 에서 고르므로 |cos| < sin(0.6) 일 확률은 sin(0.6)
  const band = Math.sin(0.6)
  let vertical = 0
  for (let i = 0; i < 200_000; i++) {
    if (Math.abs(orbits[i * 4 + 2] - Math.PI / 2) < 0.6) vertical += 1
  }
  const share = vertical / 200_000
  near(share, BULGE_FRACTION * band, 0.01, '수직에 가까운 궤도 비율')
  assert(BULGE_FRACTION > 0 && BULGE_FRACTION < 0.6, '팽대부 비율')
})

check(
  'preset: 은하의 팽대부 반지름 분포 — 중심에 몰리고 바깥으로 서서히 옅어지는 헌퀴스트 곡선(잘린 범위)을 따름',
  () => {
    const a = BULGE_SCALE_RADIUS
    // 헌퀴스트 분포: 반지름 r 안의 질량 비율 = (r ÷ (r + a))². 안쪽 GALAXY_INNER_RADIUS, 바깥쪽 BULGE_OUTER_RADIUS 로 잘라서 다시 규격화한다
    const mass = (r: number) => (r / (r + a)) ** 2
    const low = mass(GALAXY_INNER_RADIUS)
    const high = mass(BULGE_OUTER_RADIUS)
    const cdf = (r: number) => (mass(r) - low) / (high - low)
    const quantile = (p: number) => {
      let lo = GALAXY_INNER_RADIUS
      let hi = BULGE_OUTER_RADIUS
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2
        if (cdf(mid) < p) lo = mid
        else hi = mid
      }
      return lo
    }
    const orbits = makeOrbits(400_000, undefined, 'galaxy')
    // 궤도면이 거의 수직인 입자(기울기가 π/2 근처)는 팽대부에만 있다
    const radii: number[] = []
    for (let i = 0; i < 400_000; i++) {
      if (Math.abs(orbits[i * 4 + 2] - Math.PI / 2) < 0.6) radii.push(orbits[i * 4])
    }
    assert(radii.length > 30_000, `팽대부 입자 ${radii.length}`)
    for (const p of [0.25, 0.5, 0.75, 0.95]) {
      const q = quantile(p)
      const share = radii.filter((r) => r < q).length / radii.length
      near(share, p, 0.012, `반지름 ${q.toFixed(2)} 안의 비율`)
    }
    // 어느 반지름에서 딱 끊기지 않는다: 가장 바깥쪽 가까이까지 입자가 있고, 끝에서 갑자기 사라지지 않는다
    const max = Math.max(...radii)
    assert(
      max > BULGE_OUTER_RADIUS - 0.5 && max <= BULGE_OUTER_RADIUS + 1e-6,
      `가장 먼 팽대부 입자 ${max}`,
    )
    // 중심에 몰린다: 가장 안쪽 껍질과 바깥 껍질(5~7)의 부피 밀도 비가, 1/r² 로 옅어질 때의 비보다 크다
    const density = (lo: number, hi: number) =>
      radii.filter((r) => r >= lo && r < hi).length / ((4 / 3) * Math.PI * (hi ** 3 - lo ** 3))
    const inner = GALAXY_INNER_RADIUS
    const ratio = density(inner, inner + 0.6) / density(5, 7)
    const inverseSquare = (6 / (inner + 0.3)) ** 2
    assert(ratio > inverseSquare, `중심 대 바깥 밀도 ${ratio} (1/r² 이면 ${inverseSquare})`)
  },
)

check('preset: 은하는 중심이 가장 빽빽하고 바깥으로 갈수록 면적당 밀도가 줄어듦', () => {
  const orbits = makeOrbits(300_000, undefined, 'galaxy')
  const inner = GALAXY_INNER_RADIUS
  const bands: [number, number][] = [
    [inner, inner + 1],
    [inner + 1.5, inner + 2.5],
    [6, 7],
    [10, 11],
  ]
  const counts = bands.map(() => 0)
  for (let i = 0; i < 300_000; i++) {
    const r = orbits[i * 4]
    bands.forEach(([lo, hi], k) => {
      if (r >= lo && r < hi) counts[k] += 1
    })
  }
  const density = bands.map(([lo, hi], k) => counts[k] / (Math.PI * (hi * hi - lo * lo)))
  for (let k = 1; k < density.length; k++) {
    assert(density[k] < density[k - 1], `밀도 ${density.map((d) => d.toFixed(0)).join(' > ')}`)
  }
  assert(density[0] > density[3] * 10, '중심이 바깥보다 훨씬 빽빽함')
})

check('preset: 은하의 원반은 바깥으로 갈수록 얇고, 원반 프리셋은 반대로 바깥이 더 두꺼움', () => {
  /** 원반 입자(기울기 0.3 이하)의 위아래 폭 r × |sin 기울기| 의 평균을 반지름 범위별로 */
  function thickness(preset: 'disk' | 'galaxy', lo: number, hi: number): number {
    const orbits = makeOrbits(200_000, undefined, preset)
    let sum = 0
    let n = 0
    for (let i = 0; i < 200_000; i++) {
      const r = orbits[i * 4]
      const tilt = orbits[i * 4 + 2]
      if (r < lo || r >= hi) continue
      if (Math.abs(tilt) > 0.3) continue
      sum += r * Math.abs(Math.sin(tilt))
      n += 1
    }
    return sum / n
  }
  const galaxyInner = thickness('galaxy', 2.5, 4)
  const galaxyOuter = thickness('galaxy', 10, 14)
  assert(galaxyOuter < galaxyInner * 1.3, `은하 안쪽 ${galaxyInner} 바깥 ${galaxyOuter}`)
  const diskInner = thickness('disk', 2.5, 4)
  const diskOuter = thickness('disk', 10, 14)
  assert(diskOuter > diskInner * 2, `원반 안쪽 ${diskInner} 바깥 ${diskOuter}`)
})

check(
  'preset: 기울기가 0~π 어느 값이어도 위치는 반지름을 지키고 한 궤도면 위에 있음 (임의 500개)',
  () => {
    const rng = mulberry32(8)
    const out = new Float64Array(3)
    for (let i = 0; i < 500; i++) {
      const r = 1.4 + rng() * 12
      const tilt = rng() * Math.PI
      const node = rng() * TAU
      orbitPosition(out, 0, r, rng() * TAU, tilt, node, rng() * 300)
      near(Math.hypot(out[0], out[1], out[2]), r, 1e-9, '거리')
      const dot =
        out[0] * Math.sin(tilt) * Math.sin(node) +
        out[1] * Math.cos(tilt) +
        out[2] * Math.sin(tilt) * Math.cos(node)
      near(dot, 0, 1e-9, '궤도면 위')
    }
  },
)

check('preset: 색을 정하는 반지름 범위 — 프리셋의 가장 안쪽 궤도부터 가장 바깥 궤도까지', () => {
  const disk = colorRadiusRange('disk')
  equal(disk[0], INNER_RADIUS)
  equal(disk[1], OUTER_RADIUS)
  const galaxy = colorRadiusRange('galaxy')
  equal(galaxy[0], GALAXY_INNER_RADIUS)
  equal(galaxy[1], OUTER_RADIUS)
})

// ---- 나선 은하(3번 프리셋): 원반 입자가 중심이 같은 타원을 돌고, 타원의 긴 축이 반지름에 따라 비틀려 있다 ----
/** 위에서 본 평면(XZ)의 점을 각도 `angle` 만큼 되돌린 좌표 */
function unrotate(x: number, z: number, angle: number): [number, number] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [x * c + z * s, -x * s + z * c]
}

check('spiral: 은하(2)와 같은 입자를 쓰고, 색 범위와 블랙홀 크기도 같음', () => {
  const galaxy = makeOrbits(5000, undefined, 'galaxy')
  const spiral = makeOrbits(5000, undefined, 'spiral')
  equal(spiral.length, galaxy.length)
  for (let i = 0; i < galaxy.length; i++) equal(spiral[i], galaxy[i], `값 ${i}`)
  equal(JSON.stringify(colorRadiusRange('spiral')), JSON.stringify(colorRadiusRange('galaxy')))
  equal(holeRadius('spiral'), holeRadius('galaxy'))
})

check(
  'spiral: 타원 정도·비틀림 막대의 범위 — 기본값이 범위 안이고, 가장 찌그러뜨려도 궤도가 블랙홀 안으로 들어가지 않음',
  () => {
    assert(MIN_ELLIPTICITY >= 0 && MAX_ELLIPTICITY < 1, '타원 정도는 0(원) 이상 1 미만')
    assert(
      MIN_ELLIPTICITY <= DEFAULT_ELLIPTICITY && DEFAULT_ELLIPTICITY <= MAX_ELLIPTICITY,
      '타원 정도 기본값',
    )
    assert(MIN_TWIST <= DEFAULT_TWIST && DEFAULT_TWIST <= MAX_TWIST, '비틀림 기본값')
    assert(ELLIPTICITY_STEP > 0 && TWIST_STEP > 0, '단계')
    equal(DEFAULT_SPIRAL.ellipticity, DEFAULT_ELLIPTICITY)
    equal(DEFAULT_SPIRAL.twist, DEFAULT_TWIST)
    const closest = GALAXY_INNER_RADIUS * (1 - MAX_ELLIPTICITY)
    assert(closest > holeRadius('spiral'), `가장 가까운 거리 ${closest}`)
  },
)

check('spiral: 나선 모양은 3번 프리셋에서만 적용됨', () => {
  const shape = { ellipticity: 0.3, twist: 1 }
  equal(activeSpiral('disk', shape), null)
  equal(activeSpiral('galaxy', shape), null)
  equal(activeSpiral('spiral', shape), shape)
})

check('spiral: 타원 정도가 0 이면 원 궤도이고, 시작 각도에 비틀림 몫이 더해질 뿐', () => {
  const rng = mulberry32(11)
  const out = new Float64Array(3)
  for (let i = 0; i < 200; i++) {
    const a = GALAXY_INNER_RADIUS + rng() * (OUTER_RADIUS - GALAXY_INNER_RADIUS)
    const start = rng() * TAU
    const node = rng() * TAU
    const t = rng() * 500
    const twist = rng() * MAX_TWIST
    orbitPosition(out, 0, a, start, 0, node, t, { ellipticity: 0, twist })
    const angle = start + angularSpeed(a) * t + twist * Math.log(a / GALAXY_INNER_RADIUS)
    near(out[0], a * Math.cos(angle), 1e-8, 'x')
    near(out[1], 0, 1e-12, 'y')
    near(out[2], a * Math.sin(angle), 1e-8, 'z')
  }
})

check(
  'spiral: 위에서 본 궤도는 긴 반지름 a, 짧은 반지름 a(1 − 타원 정도)인 중심 타원이고, 긴 축은 반지름의 로그만큼 비틀린 채 패턴 속도로 돈다 (노드와 무관, 임의 500개)',
  () => {
    const rng = mulberry32(12)
    const out = new Float64Array(3)
    for (let i = 0; i < 500; i++) {
      const a = GALAXY_INNER_RADIUS + rng() * (OUTER_RADIUS - GALAXY_INNER_RADIUS)
      const start = rng() * TAU
      const node = rng() * TAU
      const t = rng() * 2000
      const ellipticity = 0.05 + rng() * (MAX_ELLIPTICITY - 0.05)
      const twist = rng() * MAX_TWIST
      orbitPosition(out, 0, a, start, 0, node, t, { ellipticity, twist })
      const axis = twist * Math.log(a / GALAXY_INNER_RADIUS) + PATTERN_SPEED * t
      const [u, v] = unrotate(out[0], out[2], axis)
      const phase = start + (angularSpeed(a) - PATTERN_SPEED) * t
      near(u, a * Math.cos(phase), 1e-8, `긴 축 ${i}`)
      near(v, a * (1 - ellipticity) * Math.sin(phase), 1e-8, `짧은 축 ${i}`)
      near(out[1], 0, 1e-12, 'y')
    }
  },
)

check('spiral: 패턴 속도는 PATTERN_COROTATION_RADIUS 에서의 공전 속도', () => {
  near(PATTERN_SPEED, angularSpeed(PATTERN_COROTATION_RADIUS), 1e-15)
  assert(
    PATTERN_COROTATION_RADIUS > GALAXY_INNER_RADIUS && PATTERN_COROTATION_RADIUS < OUTER_RADIUS,
    '원반 안의 반지름',
  )
})

check(
  'spiral: 기울어진 원반 궤도도 한 궤도면 위에 있고, 중심 거리는 a(1 − 타원 정도) ~ a (임의 500개)',
  () => {
    const rng = mulberry32(13)
    const out = new Float64Array(3)
    for (let i = 0; i < 500; i++) {
      const a = GALAXY_INNER_RADIUS + rng() * (OUTER_RADIUS - GALAXY_INNER_RADIUS)
      const tilt = (rng() * 2 - 1) * MAX_DISK_TILT
      const node = rng() * TAU
      orbitPosition(out, 0, a, rng() * TAU, tilt, node, rng() * 900, {
        ellipticity: 0.3,
        twist: 2,
      })
      const distance = Math.hypot(out[0], out[1], out[2])
      assert(distance >= a * 0.7 - 1e-9 && distance <= a + 1e-9, `거리 ${distance} / ${a}`)
      const dot =
        out[0] * Math.sin(tilt) * Math.sin(node) +
        out[1] * Math.cos(tilt) +
        out[2] * Math.sin(tilt) * Math.cos(node)
      near(dot, 0, 1e-9, '궤도면 위')
    }
  },
)

check(
  'spiral: 원반을 벗어난 궤도(기울기가 SPIRAL_TILT_LIMIT 보다 큼)는 원 궤도 그대로라 팽대부가 둥글게 남고, 원반의 가장 큰 기울기까지는 타원',
  () => {
    const shape = { ellipticity: 0.3, twist: 2 }
    const circle = new Float64Array(3)
    const spiral = new Float64Array(3)
    for (const tilt of [SPIRAL_TILT_LIMIT + 0.01, 1, 2, 3.1]) {
      orbitPosition(circle, 0, 4, 1.2, tilt, 0.9, 77)
      orbitPosition(spiral, 0, 4, 1.2, tilt, 0.9, 77, shape)
      for (let k = 0; k < 3; k++) equal(spiral[k], circle[k], `기울기 ${tilt} 축 ${k}`)
    }
    // 입자 값은 float32 로 저장되므로 반올림한 값까지 원반으로 쳐야 한다
    for (const tilt of [Math.fround(MAX_DISK_TILT), Math.fround(-MAX_DISK_TILT), 0]) {
      orbitPosition(circle, 0, 4, 1.2, tilt, 0.9, 77)
      orbitPosition(spiral, 0, 4, 1.2, tilt, 0.9, 77, shape)
      assert(
        Math.hypot(spiral[0] - circle[0], spiral[2] - circle[2]) > 0.1,
        `기울기 ${tilt} 는 타원`,
      )
    }
  },
)

check('spiral: 타원 궤도를 도는 입자는 원반 전부와, 우연히 얇은 면을 도는 팽대부 조금', () => {
  const n = 200_000
  const orbits = makeOrbits(n, undefined, 'spiral')
  let inPlane = 0
  for (let i = 0; i < n; i++) if (Math.abs(orbits[i * 4 + 2]) <= SPIRAL_TILT_LIMIT) inPlane += 1
  const expected = 1 - BULGE_FRACTION + (BULGE_FRACTION * (1 - Math.cos(SPIRAL_TILT_LIMIT))) / 2
  near(inPlane / n, expected, 0.005, '타원 궤도 비율')
})

check('spiral: writePositions 도 나선 모양을 받아 하나씩 구한 위치와 같음', () => {
  const orbits = makeOrbits(2000, undefined, 'spiral')
  const out = new Float32Array(3 * 2000)
  const circles = new Float32Array(3 * 2000)
  writePositions(out, orbits, 2000, 321.5, DEFAULT_SPIRAL)
  writePositions(circles, orbits, 2000, 321.5)
  const single = new Float64Array(3)
  let moved = 0
  for (let i = 0; i < 2000; i++) {
    orbitPosition(
      single,
      0,
      orbits[i * 4],
      orbits[i * 4 + 1],
      orbits[i * 4 + 2],
      orbits[i * 4 + 3],
      321.5,
      DEFAULT_SPIRAL,
    )
    for (let k = 0; k < 3; k++) near(out[i * 3 + k], single[k], 2e-5, `입자 ${i} 축 ${k}`)
    if (Math.hypot(out[i * 3] - circles[i * 3], out[i * 3 + 2] - circles[i * 3 + 2]) > 0.1) {
      moved += 1
    }
  }
  assert(moved > 1000, `원 궤도와 다른 입자 ${moved}`)
})

/**
 * 위에서 본 원반 입자의 나선팔 세기. 반지름 3~10 을 0.25 폭의 띠로 나눠 띠마다 각도 분포의 1배각·2배각 성분(밀도의 출렁임 ÷ 평균)을
 * 구한다. `m1`, `m2` 는 입자 수로 가중한 평균이고, `phase(r)` 는 반지름 r 이 든 띠의 2배각 위상(팔이 놓인 방향의 2배)이다.
 */
function arms(shape: SpiralShape | null, t: number) {
  const n = 200_000
  const lo = 3
  const width = 0.25
  const orbits = makeOrbits(n, undefined, 'spiral')
  const positions = new Float32Array(n * 3)
  writePositions(positions, orbits, n, t, shape)
  const bins = Array.from({ length: 28 }, () => ({ n: 0, c1: 0, s1: 0, c2: 0, s2: 0 }))
  for (let i = 0; i < n; i++) {
    if (Math.abs(orbits[i * 4 + 2]) > MAX_DISK_TILT) continue
    const x = positions[i * 3]
    const z = positions[i * 3 + 2]
    const bin = bins[Math.floor((Math.hypot(x, z) - lo) / width)]
    if (!bin) continue
    const angle = Math.atan2(z, x)
    bin.n += 1
    bin.c1 += Math.cos(angle)
    bin.s1 += Math.sin(angle)
    bin.c2 += Math.cos(2 * angle)
    bin.s2 += Math.sin(2 * angle)
  }
  const total = bins.reduce((sum, b) => sum + b.n, 0)
  return {
    m1: bins.reduce((sum, b) => sum + 2 * Math.hypot(b.c1, b.s1), 0) / total,
    m2: bins.reduce((sum, b) => sum + 2 * Math.hypot(b.c2, b.s2), 0) / total,
    phase(r: number) {
      const b = bins[Math.floor((r - lo) / width)]
      return Math.atan2(b.s2, b.c2)
    },
  }
}

/** 두 각도의 차이를 −π~π 로 */
const angleGap = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

check('spiral: 두 개의 로그 나선팔이 생기고, 같은 입자의 원 궤도(은하)에는 팔이 없음', () => {
  const shape = { ellipticity: 0.2, twist: 2 }
  const spiral = arms(shape, 0)
  const circle = arms(null, 0)
  assert(spiral.m2 > 0.25, `두 팔 세기 ${spiral.m2}`)
  assert(spiral.m1 < 0.1, `한쪽으로 치우침 ${spiral.m1}`)
  assert(circle.m2 < 0.1, `원 궤도의 2배각 ${circle.m2}`)
  // 팔의 방향은 반지름의 로그를 따라 비틀림만큼 돌아간다(2배각이라 두 배)
  const centre = (r: number) => 3 + (Math.floor((r - 3) / 0.25) + 0.5) * 0.25 // 띠의 가운데 반지름
  for (const [r1, r2] of [
    [4.1, 6.1],
    [6.1, 8.1],
  ]) {
    const expected = 2 * shape.twist * Math.log(centre(r2) / centre(r1))
    near(angleGap(spiral.phase(r2) - spiral.phase(r1), expected), 0, 0.25, `${r1}→${r2}`)
  }
})

check('spiral: 오래 지나도 팔이 감겨 사라지지 않고 패턴 속도로 통째로 돈다', () => {
  const shape = { ellipticity: 0.2, twist: 2 }
  const t = 2000 // 가장 안쪽 입자는 70바퀴 넘게 돈다
  const start = arms(shape, 0)
  const later = arms(shape, t)
  assert(later.m2 > 0.25, `두 팔 세기 ${later.m2}`)
  for (const r of [4.1, 6.1, 8.1]) {
    const turned = angleGap(later.phase(r), start.phase(r))
    near(angleGap(turned, 2 * PATTERN_SPEED * t), 0, 0.25, `반지름 ${r}`)
  }
})

// ---- 입자 속도(시간 배율) ----
check('speed: 속도 옵션은 ×0.1 ~ ×4.0, 단계 0.1, 기본 ×1.0', () => {
  equal(MIN_SPEED, 0.1)
  equal(MAX_SPEED, 4)
  equal(SPEED_STEP, 0.1)
  equal(DEFAULT_SPEED, 1)
  assert(DEFAULT_SPEED >= MIN_SPEED && DEFAULT_SPEED <= MAX_SPEED, '기본값이 범위 안')
})

check('speed: advanceTime — 프레임 시간(ms)에 속도를 곱해 시뮬레이션 시각(초)을 늘림', () => {
  near(advanceTime(10, 16, 1), 10.016, 1e-12, '×1')
  near(advanceTime(10, 16, 2), 10.032, 1e-12, '×2')
  near(advanceTime(10, 16, 0.1), 10.0016, 1e-12, '×0.1')
  near(advanceTime(0, 16, 1, 0.25), 0.004, 1e-12, '움직임 줄이기 배율 0.25')
  near(advanceTime(0, 16, 2, 0.25), 0.008, 1e-12, '속도와 움직임 줄이기 배율은 곱해짐')
  equal(advanceTime(5, 0, 1), 5, '시간이 안 흐르면 그대로')
})

check(
  'speed: advanceTime — 한 프레임이 아무리 길어도 MAX_FRAME_SECONDS 까지만 반영 (탭을 숨겼다 돌아올 때 튀지 않게)',
  () => {
    equal(MAX_FRAME_SECONDS, 0.1)
    near(advanceTime(0, 5000, 1), 0.1, 1e-12, '5초 걸린 프레임')
    near(advanceTime(0, 5000, 2), 0.2, 1e-12, '속도는 그 뒤에 곱해짐')
    near(advanceTime(0, 100, 1), 0.1, 1e-12, '정확히 한계')
  },
)

check(
  'speed: advanceTime — 음수·숫자가 아닌 프레임 시간은 무시하고, 속도를 바꿔도 시각은 이어짐 (되돌아가지 않음)',
  () => {
    equal(advanceTime(3, -20, 1), 3, '음수')
    equal(advanceTime(3, Number.NaN, 1), 3, 'NaN')
    // 60프레임 동안 속도를 바꿔 가며 진행: 시각은 늘 앞으로만 간다
    let t = 0
    let previous = 0
    for (let i = 0; i < 600; i++) {
      t = advanceTime(t, 16.6667, i < 300 ? 0.1 : 2)
      assert(t >= previous, '시각이 되돌아감')
      previous = t
    }
    // 앞 300프레임은 ×0.1, 뒤 300프레임은 ×2 로 흘렀다
    near(t, 300 * 0.0166667 * 0.1 + 300 * 0.0166667 * 2, 1e-6, '합계')
  },
)

// ---- 카메라 ----
function near4(m: Mat4, p: [number, number, number]): [number, number, number, number] {
  return transformPoint(m, p)
}

check('camera: 단위 행렬과 곱하기', () => {
  const m = perspective(1, 1.5, 0.1, 100)
  const left = multiply(identity(), m)
  const right = multiply(m, identity())
  for (let i = 0; i < 16; i++) {
    near(left[i], m[i], 1e-7, `왼쪽 ${i}`)
    near(right[i], m[i], 1e-7, `오른쪽 ${i}`)
  }
})

check('camera: 원근 투영 — 가까운 면은 z/w = −1, 먼 면은 +1, 화면 위쪽 끝은 y/w = 1', () => {
  const near_ = 0.5
  const far_ = 80
  const fovY = Math.PI / 3
  const m = perspective(fovY, 2, near_, far_)
  const a = near4(m, [0, 0, -near_])
  near(a[2] / a[3], -1, 1e-5, '가까운 면')
  const b = near4(m, [0, 0, -far_])
  near(b[2] / b[3], 1, 1e-4, '먼 면')
  const top = near4(m, [0, near_ * Math.tan(fovY / 2), -near_])
  near(top[1] / top[3], 1, 1e-5, '위쪽 끝')
  const side = near4(m, [near_ * Math.tan(fovY / 2) * 2, 0, -near_])
  near(side[0] / side[3], 1, 1e-5, '가로는 화면 비율만큼 넓음')
})

check('camera: lookAt — 눈의 자리는 원점이 되고, 보는 쪽은 −z 가 됨', () => {
  const view = lookAt([3, 4, 5], [0, 0, 0], [0, 1, 0])
  const eye = near4(view, [3, 4, 5])
  near(eye[0], 0, 1e-6)
  near(eye[1], 0, 1e-6)
  near(eye[2], 0, 1e-6)
  const target = near4(view, [0, 0, 0])
  near(target[0], 0, 1e-6, '목표는 정면')
  near(target[1], 0, 1e-6)
  near(target[2], -Math.hypot(3, 4, 5), 1e-5, '거리만큼 앞(−z)')
  // 위쪽 방향: 목표 위로 올린 점은 화면에서 위쪽(+y)으로 보인다
  const up = near4(view, [0, 1, 0])
  assert(up[1] > 0.5, `위쪽 ${up[1]}`)
})

check('camera: 궤도 카메라의 눈 — yaw 0 pitch 0 이면 +z 쪽 거리만큼, pitch 가 양수면 위로', () => {
  const eye = eyePosition({ yaw: 0, pitch: 0, distance: 20 })
  near(eye[0], 0, 1e-9)
  near(eye[1], 0, 1e-9)
  near(eye[2], 20, 1e-9)
  const above = eyePosition({ yaw: 0, pitch: 0.5, distance: 20 })
  assert(above[1] > 0, '위로')
  near(Math.hypot(above[0], above[1], above[2]), 20, 1e-9, '거리 유지')
  const right = eyePosition({ yaw: Math.PI / 2, pitch: 0, distance: 10 })
  near(right[0], 10, 1e-9, 'yaw 90° 는 +x 쪽')
  near(right[2], 0, 1e-9)
})

check('camera: 드래그는 yaw·pitch 를 바꾸고 pitch 는 위아래 끝에서 멈춤', () => {
  const rotated = dragCamera(DEFAULT_CAMERA, 100, 0)
  assert(rotated.yaw !== DEFAULT_CAMERA.yaw, 'yaw 가 바뀜')
  equal(rotated.pitch, DEFAULT_CAMERA.pitch, '가로로만 끌면 pitch 그대로')
  equal(rotated.distance, DEFAULT_CAMERA.distance)
  const up = dragCamera(DEFAULT_CAMERA, 0, -100000)
  const down = dragCamera(DEFAULT_CAMERA, 0, 100000)
  near(Math.abs(up.pitch), MAX_PITCH, 1e-12, '위 끝')
  near(Math.abs(down.pitch), MAX_PITCH, 1e-12, '아래 끝')
  assert(up.pitch !== down.pitch, '위와 아래는 반대쪽 끝')
  equal(DEFAULT_CAMERA.yaw, DEFAULT_CAMERA.yaw, '입력은 안 바뀜')
  const original = { ...DEFAULT_CAMERA }
  dragCamera(DEFAULT_CAMERA, 50, 50)
  equal(JSON.stringify(DEFAULT_CAMERA), JSON.stringify(original), '입력은 안 바뀜')
})

check('camera: 휠로 거리를 늘리고 줄이며 최소·최대 거리에서 멈춤', () => {
  const closer = zoomCamera(DEFAULT_CAMERA, -100)
  const farther = zoomCamera(DEFAULT_CAMERA, 100)
  assert(closer.distance < DEFAULT_CAMERA.distance, '가까워짐')
  assert(farther.distance > DEFAULT_CAMERA.distance, '멀어짐')
  equal(zoomCamera(DEFAULT_CAMERA, -1e9).distance, MIN_DISTANCE, '최소')
  equal(zoomCamera(DEFAULT_CAMERA, 1e9).distance, MAX_DISTANCE, '최대')
  assert(MIN_DISTANCE > 0 && MIN_DISTANCE < MAX_DISTANCE, '거리 범위')
})

check('camera: 보는 곳(원점)은 화면 한가운데로 투영되고 깊이는 −1~1 안', () => {
  for (const cam of [
    DEFAULT_CAMERA,
    { yaw: 1.2, pitch: -0.4, distance: 9 },
    { yaw: -2, pitch: 0.9, distance: 60 },
  ]) {
    const vp = viewProjection(cam, 16 / 9)
    const p = near4(vp, [0, 0, 0])
    near(p[0] / p[3], 0, 1e-5, 'x')
    near(p[1] / p[3], 0, 1e-5, 'y')
    assert(p[2] / p[3] > -1 && p[2] / p[3] < 1, `깊이 ${p[2] / p[3]}`)
  }
})

// ---- 블랙홀 ----
check(
  'hole: 블랙홀 반지름 — 프리셋마다 있고, 가장 안쪽 궤도 안쪽에 있으며, 은하(중심의 초대질량)는 원반보다 작거나 같음',
  () => {
    const disk = holeRadius('disk')
    const galaxy = holeRadius('galaxy')
    assert(disk > 0 && galaxy > 0, '양수')
    assert(disk < INNER_RADIUS, `원반 블랙홀 ${disk} 는 가장 안쪽 궤도 ${INNER_RADIUS} 안쪽`)
    assert(
      galaxy < GALAXY_INNER_RADIUS,
      `은하 블랙홀 ${galaxy} 는 가장 안쪽 궤도 ${GALAXY_INNER_RADIUS} 안쪽`,
    )
    assert(galaxy <= disk, '은하의 블랙홀은 원반의 것보다 크지 않음')
    for (const preset of PRESETS) assert(Number.isFinite(holeRadius(preset)), `${preset}`)
  },
)

check(
  'hole: 흐림 값의 순서 — 어두워지는 정도 0~1, 가려짐은 안쪽에서 바깥쪽으로 서서히 풀리고, 빛무리는 구보다 바깥',
  () => {
    assert(HOLE_DARKNESS > 0 && HOLE_DARKNESS <= 1, `어두운 정도 ${HOLE_DARKNESS}`)
    assert(FADE_INNER > 0 && FADE_INNER < FADE_OUTER, `가려짐 구간 ${FADE_INNER} ~ ${FADE_OUTER}`)
    assert(FADE_OUTER <= HOLE_HALO, '가려짐은 빛무리 안에서 끝남')
    assert(HOLE_HALO > 1, '빛무리는 구 반지름보다 바깥까지')
  },
)

check(
  'hole: 빛무리(갈색 고리) 세기는 0~1 이고, 0 이면 그리는 사각형이 구 크기까지만, 있으면 빛무리가 닿는 곳까지',
  () => {
    assert(HOLE_GLOW >= 0 && HOLE_GLOW <= 1, `빛무리 세기 ${HOLE_GLOW}`)
    equal(holeQuadExtent(0), 1, '빛무리가 없으면 구 반지름까지만')
    equal(holeQuadExtent(0.14), HOLE_HALO, '빛무리가 있으면 빛무리가 닿는 곳까지')
    equal(holeQuadExtent(1), HOLE_HALO)
    const extent = holeQuadExtent(HOLE_GLOW)
    assert(extent === 1 || extent === HOLE_HALO, '현재 설정의 크기')
  },
)

check(
  'hole: holeScreen — 블랙홀은 늘 화면 한가운데이고, 깊이는 카메라 거리, 화면 속 반지름은 거리에 반비례',
  () => {
    const focal = 1 / Math.tan(FOV_Y / 2)
    const radius = holeRadius('disk')
    const aspect = 16 / 9
    for (const cam of [
      DEFAULT_CAMERA,
      { yaw: 1.2, pitch: -0.4, distance: 12 },
      { yaw: -2, pitch: 0.9, distance: 60 },
    ]) {
      const hole = holeScreen(viewProjection(cam, aspect), radius, aspect)
      near(hole.x, 0, 1e-5, 'x')
      near(hole.y, 0, 1e-5, 'y')
      near(hole.w, cam.distance, 1e-3, '깊이')
      near(hole.ry, (radius * focal) / cam.distance, 1e-5, '세로 반지름')
      near(hole.rx, hole.ry / aspect, 1e-9, '가로 반지름은 화면 비율만큼 작음')
    }
    const near_ = holeScreen(
      viewProjection({ ...DEFAULT_CAMERA, distance: 15 }, aspect),
      radius,
      aspect,
    )
    const far_ = holeScreen(
      viewProjection({ ...DEFAULT_CAMERA, distance: 30 }, aspect),
      radius,
      aspect,
    )
    near(near_.ry / far_.ry, 2, 1e-4, '거리가 절반이면 반지름은 두 배')
  },
)

// ---- 중심 빛 (은하 중심의 낱개로 안 보이는 별빛) ----
check('core: 중심 빛은 은하(2)·나선 은하(3)에만 있고 원반(1)에는 없음', () => {
  equal(coreRadius('disk'), null)
  equal(coreRadius('galaxy'), CORE_RADIUS)
  equal(coreRadius('spiral'), CORE_RADIUS)
})

check(
  'core: 밝기는 가운데가 CORE_STRENGTH 이고 바깥으로 갈수록 줄어서 CORE_RADIUS 부터는 0',
  () => {
    near(coreIntensity(0), CORE_STRENGTH, 1e-12, '가운데')
    let previous = coreIntensity(0)
    for (let i = 1; i <= 200; i++) {
      const value = coreIntensity((i / 200) * CORE_RADIUS)
      assert(value <= previous && value >= 0, `반지름 ${(i / 200) * CORE_RADIUS}: ${value}`)
      previous = value
    }
    equal(coreIntensity(CORE_RADIUS), 0, '가장자리')
    equal(coreIntensity(CORE_RADIUS * 2), 0, '바깥')
    // 가장자리 구간 전까지는 exp(−(r ÷ 척도)^감쇠) 를 따른다
    const r = CORE_RADIUS * CORE_FADE_START * 0.8
    near(coreIntensity(r), CORE_STRENGTH * Math.exp(-((r / CORE_SCALE) ** CORE_FALLOFF)), 1e-12)
    // 경계에서 뚝 끊기지 않는다
    assert(coreIntensity(CORE_RADIUS * 0.999) < 0.001, '끝 바로 안쪽은 거의 0')
  },
)

check('core: 값의 범위 — 타지 않는 밝기, 가장 안쪽 궤도보다 넓은 빛, 가장자리 구간과 색', () => {
  assert(CORE_STRENGTH > 0 && CORE_STRENGTH <= 1, `밝기 ${CORE_STRENGTH}`)
  assert(CORE_SCALE > 0 && CORE_FALLOFF > 0, '척도와 감쇠')
  assert(CORE_FADE_START > 0 && CORE_FADE_START < 1, '가장자리 구간')
  assert(CORE_RADIUS > GALAXY_INNER_RADIUS, '중심 공동보다 넓어야 공동이 밝게 채워짐')
  assert(CORE_COLOR_RADIUS > 0 && CORE_COLOR_RADIUS <= CORE_RADIUS, '색이 바뀌는 거리')
  for (const color of [CORE_CENTER_COLOR, CORE_EDGE_COLOR]) {
    assert(color.length === 3 && color.every((v) => v >= 0 && v <= 1), `색 ${color.join()}`)
  }
})

check(
  'core: 중심 공동의 테두리를 지우려고, 중심 빛이 있는 프리셋은 안쪽 가장자리의 입자를 서서히 어둡게 함',
  () => {
    assert(CORE_EDGE_WIDTH > 0 && CORE_EDGE_FLOOR >= 0 && CORE_EDGE_FLOOR < 1, '폭과 바닥 밝기')
    for (const preset of ['galaxy', 'spiral'] as const) {
      const soft = innerSoftening(preset)
      near(soft.from, GALAXY_INNER_RADIUS, 1e-12, `${preset} 시작`)
      near(soft.to, GALAXY_INNER_RADIUS + CORE_EDGE_WIDTH, 1e-12, `${preset} 끝`)
      equal(soft.floor, CORE_EDGE_FLOOR)
      near(softenedBrightness(soft.from, soft), CORE_EDGE_FLOOR, 1e-12, '가장 안쪽')
      near(softenedBrightness((soft.from + soft.to) / 2, soft), (1 + CORE_EDGE_FLOOR) / 2, 1e-12)
      equal(softenedBrightness(soft.to, soft), 1, '끝부터는 그대로')
      equal(softenedBrightness(OUTER_RADIUS, soft), 1, '바깥')
      let previous = softenedBrightness(0, soft)
      for (let r = 0; r <= soft.to + 1; r += 0.05) {
        const value = softenedBrightness(r, soft)
        assert(value >= previous - 1e-12, `반지름 ${r}`)
        previous = value
      }
    }
  },
)

check('core: 중심 빛이 없는 원반(1)은 어느 반지름의 입자도 어둡게 하지 않음', () => {
  const soft = innerSoftening('disk')
  for (const r of [0, 1, INNER_RADIUS, 5, OUTER_RADIUS]) equal(softenedBrightness(r, soft), 1)
})

// ---- 중력 렌즈 (점 질량 렌즈) ----
// 블랙홀 뒤쪽 입자는 화면에서 두 개의 상으로 보인다: 원래 자리 바깥쪽으로 밀린 상과, 중심 반대편 안쪽에 맺히는 상.
// 거리는 모두 "아인슈타인 반지름 E" 를 기준으로 한 화면 속 거리다.
check('lens: 렌즈 방정식 — 두 상 모두 β = θ − E²/θ 를 만족하고, 두 상의 곱은 −E²', () => {
  for (const beta of [0.01, 0.3, 1, 2.5, 8, 40]) {
    for (const einstein of [0.5, 1, 1.8, 4]) {
      const { primary, secondary } = lensImages(beta, einstein)
      near(primary - einstein ** 2 / primary, beta, 1e-9, `주 상 β=${beta} E=${einstein}`)
      near(secondary - einstein ** 2 / secondary, beta, 1e-9, `부 상 β=${beta} E=${einstein}`)
      near(primary * secondary, -(einstein ** 2), 1e-9, '곱')
      assert(primary > 0 && secondary < 0, '주 상은 원래 쪽, 부 상은 반대편')
      assert(
        primary >= einstein - 1e-12 && -secondary <= einstein + 1e-12,
        '주 상은 바깥, 부 상은 아인슈타인 고리 안쪽',
      )
    }
  }
})

check(
  'lens: 정확히 뒤(β = 0)에 있는 입자는 아인슈타인 고리(±E)에 맺힘, E 가 0 이면 렌즈 없음',
  () => {
    const ring = lensImages(0, 1.8)
    near(ring.primary, 1.8, 1e-12, '고리 바깥')
    near(ring.secondary, -1.8, 1e-12, '고리 반대편')
    assert(
      ring.magnificationPrimary === MAX_MAGNIFICATION,
      '정확히 뒤는 무한대라서 최대 배율로 막음',
    )
    const none = lensImages(2, 0)
    near(none.primary, 2, 1e-12, '렌즈가 없으면 제자리')
    near(none.secondary, 0, 1e-12)
    near(none.magnificationPrimary, 1, 1e-12, '배율 1')
    near(none.magnificationSecondary, 0, 1e-12, '부 상은 안 보임')
  },
)

check('lens: 배율 — 주 상 − 부 상 = 1 이고, 주 상은 1 이상, 배율은 가까울수록 커짐', () => {
  let previous = Infinity
  for (const beta of [0.2, 0.5, 1, 2, 4, 8]) {
    const { magnificationPrimary: p, magnificationSecondary: q } = lensImages(beta, 1)
    near(p - q, 1, 1e-9, `β=${beta}`)
    assert(p >= 1 && q >= 0, `β=${beta}: ${p}, ${q}`)
    assert(p < previous, `β=${beta}: 멀수록 배율이 줄어야 함`)
    previous = p
  }
  // 아주 멀면 거의 원래대로: 주 상은 제자리 근처(β + E²/β), 배율은 1 에 가까움, 부 상은 거의 안 보임
  const far = lensImages(50, 1)
  near(far.primary, 50 + 1 / 50, 1e-3, '멀리')
  near(far.magnificationPrimary, 1, 1e-3)
  assert(far.magnificationSecondary < 1e-3, '부 상')
})

check(
  'lens: 배율은 MAX_MAGNIFICATION 을 넘지 않고, 주 상은 β 가 커질수록 바깥으로, 부 상은 중심 쪽으로',
  () => {
    assert(MAX_MAGNIFICATION > 1, '최대 배율')
    for (const beta of [0, 1e-9, 1e-4, 0.01]) {
      const { magnificationPrimary, magnificationSecondary } = lensImages(beta, 1)
      assert(
        magnificationPrimary <= MAX_MAGNIFICATION && magnificationSecondary <= MAX_MAGNIFICATION,
        `β=${beta}`,
      )
    }
    let primary = -Infinity
    let secondary = -Infinity
    for (const beta of [0, 0.5, 1, 2, 5, 10]) {
      const images = lensImages(beta, 1.5)
      assert(images.primary > primary, '주 상은 늘어남')
      assert(images.secondary > secondary, '부 상은 중심(0) 쪽으로 다가옴')
      primary = images.primary
      secondary = images.secondary
    }
    assert(LENS_EINSTEIN > 1, '아인슈타인 반지름은 블랙홀 반지름보다 커서 고리가 구 바깥에 보임')
  },
)

// ---- 측정과 표시 ----
check(
  'metrics: 개수 단계는 1천부터 100만까지 1·2·5 간격, 그 위는 100만 간격으로 300만까지 12단계이고 기본은 10만',
  () => {
    equal(
      JSON.stringify(COUNT_STEPS),
      JSON.stringify([
        1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 3000000,
      ]),
    )
    equal(COUNT_STEPS[DEFAULT_COUNT_INDEX], 100000)
    equal(
      JSON.stringify(COUNT_STEPS.map(countLabel)),
      JSON.stringify([
        '1천',
        '2천',
        '5천',
        '1만',
        '2만',
        '5만',
        '10만',
        '20만',
        '50만',
        '100만',
        '200만',
        '300만',
      ]),
    )
  },
)

// ---- 방식별 입자 수 규칙 ----
check(
  'counts: 방식마다 고를 수 있는 한계는 단계에 있는 값이고, GPU 는 마지막 단계까지이며 CPU 는 그보다 적음',
  () => {
    for (const mode of ['cpu', 'gpu'] as const) {
      assert(
        (COUNT_STEPS as readonly number[]).includes(MAX_COUNT[mode]),
        `${mode} 한계가 단계에 없음`,
      )
      equal(COUNT_STEPS[maxCountIndex(mode)], MAX_COUNT[mode], `${mode} 한계의 번호`)
    }
    equal(MAX_COUNT.gpu, COUNT_STEPS[COUNT_STEPS.length - 1])
    assert(MAX_COUNT.cpu < MAX_COUNT.gpu, 'CPU 의 한계가 더 낮음')
    COUNT_STEPS.forEach((count, index) => equal(countIndexOf(count), index, `${count}개의 번호`))
  },
)

check('counts: 막대에서 고른 번호는 방식의 한계까지만 받고, 넘기려 했는지 알려 줌', () => {
  for (const mode of ['cpu', 'gpu'] as const) {
    COUNT_STEPS.forEach((count, index) => {
      const picked = limitCountIndex(mode, index)
      equal(picked.index, Math.min(index, maxCountIndex(mode)), `${mode} ${count}개`)
      equal(picked.blocked, count > MAX_COUNT[mode], `${mode} ${count}개를 막았는가`)
    })
  }
})

check(
  'counts: 갱신 방식을 바꿀 때 MODE_SWITCH_COUNT 를 넘게 골랐으면 그만큼으로 낮추고, 아니면 그대로',
  () => {
    assert(
      (COUNT_STEPS as readonly number[]).includes(MODE_SWITCH_COUNT),
      '낮추는 값이 단계에 있음',
    )
    assert(MODE_SWITCH_COUNT <= MAX_COUNT.cpu, '낮춘 값은 어느 방식에서도 고를 수 있음')
    for (const count of COUNT_STEPS) {
      equal(
        countAfterModeSwitch(count),
        count > MODE_SWITCH_COUNT ? MODE_SWITCH_COUNT : count,
        `${count}개`,
      )
    }
  },
)

check('counts: 한계를 넘기려 할 때의 안내 문구는 그 방식의 한계를 알려 줌', () => {
  equal(limitNotice('cpu'), `CPU 갱신은 ${countLabel(MAX_COUNT.cpu)}개까지예요.`)
})

check('slider: 값이 막대에서 차지하는 자리는 0~1 이고, 범위를 벗어나면 끝', () => {
  equal(rangeFraction(0, 0, 13), 0)
  equal(rangeFraction(13, 0, 13), 1)
  near(rangeFraction(9, 0, 13), 9 / 13, 1e-12, '가운데 값')
  near(rangeFraction(1, 0.2, 2), 0.8 / 1.8, 1e-12, '0 이 아닌 최솟값')
  equal(rangeFraction(-1, 0, 4), 0, '아래로 벗어남')
  equal(rangeFraction(9, 0, 4), 1, '위로 벗어남')
  equal(rangeFraction(3, 3, 3), 0, '범위가 없으면 0')
})

check('metrics: 입자 요약 — 접었을 때 개수·밝기·속도를 한 줄로 (배율은 소수 한 자리)', () => {
  equal(particleSummary(100000, 1, 1), '10만개 · 밝기 ×1.0 · 속도 ×1.0')
  equal(particleSummary(1000, 0.2, 4), '1천개 · 밝기 ×0.2 · 속도 ×4.0')
  // 슬라이더 값의 부동소수 꼬리는 보이지 않는다
  equal(
    particleSummary(1000000, 1.5000000000000002, 0.30000000000000004),
    '100만개 · 밝기 ×1.5 · 속도 ×0.3',
  )
})

check(
  'metrics: 타원 요약 — 접었을 때 타원 정도(소수 두 자리)와 비틀림(소수 한 자리)을 한 줄로',
  () => {
    equal(spiralSummary({ ellipticity: 0.2, twist: 2 }), '타원 정도 0.20 · 비틀림 2.0')
    equal(spiralSummary({ ellipticity: 0, twist: 6 }), '타원 정도 0.00 · 비틀림 6.0')
    // 슬라이더 값의 부동소수 꼬리는 보이지 않는다
    equal(
      spiralSummary({ ellipticity: 0.35000000000000003, twist: 0.30000000000000004 }),
      '타원 정도 0.35 · 비틀림 0.3',
    )
  },
)

check('metrics: percentile — 정렬된 값에서 순위 보간', () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  equal(percentile(values, 0), 1)
  equal(percentile(values, 1), 10)
  near(percentile(values, 0.5), 5.5, 1e-12, '중앙값')
  near(percentile(values, 0.95), 9.55, 1e-12, '95%')
  equal(percentile([7], 0.95), 7, '하나뿐')
  assert(Number.isNaN(percentile([], 0.5)), '비면 NaN')
})

check('metrics: RingStats — 최근 값만 남기고 평균·95%·최대를 구함', () => {
  const stats = new RingStats(5)
  assert(stats.summary() === null, '비어 있으면 null')
  for (const v of [10, 20, 30]) stats.push(v)
  let s = stats.summary()
  assert(s !== null, '값이 있음')
  equal(s.count, 3)
  near(s.mean, 20, 1e-12)
  equal(s.max, 30)
  for (const v of [40, 50, 60, 70]) stats.push(v) // 10, 20 이 밀려남 → 30~70
  s = stats.summary()
  assert(s !== null, '값이 있음')
  equal(s.count, 5)
  near(s.mean, 50, 1e-12, '최근 5개의 평균')
  equal(s.max, 70)
  near(s.p95, 68, 1e-9, '95%')
  stats.clear()
  assert(stats.summary() === null, '비움')
})

check('metrics: RingStats — 안 쓴 칸이 섞이지 않고 값을 바꾸지 않음 (임의 200개)', () => {
  const rng = mulberry32(5)
  const stats = new RingStats(30)
  const all: number[] = []
  for (let i = 0; i < 200; i++) {
    const v = rng() * 40
    all.push(v)
    stats.push(v)
    const last = all.slice(-30)
    const expectedMean = last.reduce((a, b) => a + b, 0) / last.length
    const s = stats.summary()
    assert(s !== null, '값이 있음')
    near(s.mean, expectedMean, 1e-9, `평균 ${i}`)
    near(s.max, Math.max(...last), 1e-12, `최대 ${i}`)
  }
})

check('metrics: FPS 는 1000 ÷ 평균 프레임 시간(ms)', () => {
  near(fpsFrom(16.6667), 60, 0.01)
  near(fpsFrom(33.3333), 30, 0.01)
  equal(fpsFrom(0), 0, '0 이면 0')
})

check('metrics: 시간과 용량 글자', () => {
  equal(formatMs(null), '-')
  equal(formatMs(0), '0.00 ms')
  equal(formatMs(1.234), '1.23 ms')
  equal(formatMs(16.666), '16.67 ms')
  equal(formatMs(123.456), '123.5 ms', '100ms 이상은 소수 한 자리')
  equal(formatBytes(0), '0 B')
  equal(formatBytes(900), '900 B')
  equal(formatBytes(1024), '1.0 KB')
  equal(formatBytes(16_000_000), '15.3 MB')
  equal(formatBytes(2 * 1024 ** 3), '2.0 GB')
  equal(formatBytes(null), '-')
})

check(
  'metrics: 버퍼 크기 — 한 입자에 16바이트(GPU 쪽), CPU 갱신은 JS 쪽에 위치·궤도 배열이 더 있음',
  () => {
    const capacity = 1_000_000
    equal(gpuBufferBytes('gpu', capacity), 16_000_000, 'GPU 갱신: 궤도 요소 4 float')
    equal(gpuBufferBytes('cpu', capacity), 16_000_000, 'CPU 갱신: 위치 3 float + 반지름 1 float')
    equal(jsBufferBytes('gpu', capacity), 0, 'GPU 갱신은 올린 뒤 JS 쪽에 안 둠')
    equal(jsBufferBytes('cpu', capacity), 28_000_000, 'CPU 갱신: 궤도 4 + 위치 3 float')
  },
)

check('metrics: 입자 하나의 밝기는 개수가 늘수록 줄고(전체 밝기가 폭발하지 않게), 0~1 안', () => {
  for (const depth of [8, 16] as const) {
    let previous = Infinity
    for (const count of COUNT_STEPS) {
      const v = intensityFor(count, depth)
      assert(v > 0 && v <= 1, `${depth}비트 ${count}개 밝기 ${v}`)
      assert(v <= previous, `${depth}비트 ${count}개: 개수가 늘면 같거나 줄어야 함`)
      previous = v
    }
    assert(
      intensityFor(1_000_000, depth) < intensityFor(50_000, depth) / 2,
      `${depth}비트: 100만 개는 5만 개의 절반보다 어두움`,
    )
  }
  near(intensityFor(40_000, 8), intensityFor(10_000, 8) / 2, 1e-12, '8비트는 제곱근에 반비례')
})

check(
  'metrics: 16비트의 밝기는 STEADY_LIGHT_COUNT 까지 8비트와 같고, 그 위로는 개수에 반비례해 빛의 총량이 그대로',
  () => {
    assert(
      (COUNT_STEPS as readonly number[]).includes(STEADY_LIGHT_COUNT),
      '기준 개수가 단계에 있음',
    )
    const total = intensityFor(STEADY_LIGHT_COUNT, 8) * STEADY_LIGHT_COUNT
    for (const count of COUNT_STEPS) {
      if (count <= STEADY_LIGHT_COUNT) {
        equal(intensityFor(count, 16), intensityFor(count, 8), `${count}개`)
      } else {
        near(intensityFor(count, 16) * count, total, 1e-6, `${count}개의 총량`)
      }
    }
  },
)

check('metrics: 16비트를 지원하지 않으면 고른 값과 상관없이 8비트', () => {
  equal(usableDepth(16, true), 16)
  equal(usableDepth(8, true), 8)
  equal(usableDepth(16, false), 8)
  equal(usableDepth(8, false), 8)
})

check(
  'metrics: 화면 버퍼 — 16비트는 화소당 8바이트를 더 쓰고, 8비트는 화면에 바로 그려서 더 쓰지 않음',
  () => {
    equal(screenBufferBytes(16, 1920, 1080), 16_588_800)
    equal(screenBufferBytes(8, 1920, 1080), 0)
  },
)

// ---- 펼치는 구역(성능 제외) ----
check('panels: 입자·타원 구역은 많아야 하나만 펼쳐지고, 펼친 것을 다시 누르면 접힘', () => {
  equal(toggleSection(null, 'particles'), 'particles', '닫힌 상태에서 입자')
  equal(toggleSection(null, 'shape'), 'shape', '닫힌 상태에서 타원')
  equal(toggleSection('particles', 'particles'), null, '입자를 다시 누름')
  equal(toggleSection('shape', 'shape'), null, '타원을 다시 누름')
  equal(toggleSection('particles', 'shape'), 'shape', '타원을 누르면 입자는 접힘')
  equal(toggleSection('shape', 'particles'), 'particles', '입자를 누르면 타원은 접힘')
})

check('panels: 프리셋을 바꾸면 타원 구역만 접히고 입자 구역은 그대로', () => {
  equal(sectionAfterPresetChange('shape'), null)
  equal(sectionAfterPresetChange('particles'), 'particles')
  equal(sectionAfterPresetChange(null), null)
})

// ---- 옵션 저장 ----
/** 가짜 저장소: 들어 있는 값을 그대로 볼 수 있다 */
function fakeStorage(): SettingsStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  }
}

const json = (value: unknown) => JSON.stringify(value)

/** 모든 항목이 기본값과 다른 설정 */
const CHANGED: Settings = {
  preset: 'spiral',
  count: MAX_COUNT.cpu,
  brightness: MAX_BRIGHTNESS,
  speed: MIN_SPEED,
  shape: { ellipticity: MAX_ELLIPTICITY, twist: MIN_TWIST },
  lens: true,
  mode: 'cpu',
  colorDepth: 8,
}

check('settings: 기본값은 처음 화면의 값이고 각 막대의 범위 안', () => {
  equal(DEFAULT_SETTINGS.preset, DEFAULT_PRESET)
  equal(DEFAULT_SETTINGS.count, COUNT_STEPS[DEFAULT_COUNT_INDEX])
  equal(DEFAULT_SETTINGS.brightness, DEFAULT_BRIGHTNESS)
  equal(DEFAULT_SETTINGS.speed, DEFAULT_SPEED)
  equal(json(DEFAULT_SETTINGS.shape), json(DEFAULT_SPIRAL))
  equal(DEFAULT_SETTINGS.lens, false)
  equal(DEFAULT_SETTINGS.mode, DEFAULT_MODE)
  equal(DEFAULT_SETTINGS.colorDepth, DEFAULT_COLOR_DEPTH)
  equal(DEFAULT_COLOR_DEPTH, 16, '지원하면 16비트로 시작')
  assert(
    MIN_BRIGHTNESS <= DEFAULT_BRIGHTNESS && DEFAULT_BRIGHTNESS <= MAX_BRIGHTNESS,
    '밝기 기본값',
  )
})

check('settings: 저장한 옵션을 모든 항목 그대로 다시 읽음', () => {
  const storage = fakeStorage()
  saveSettings(storage, CHANGED)
  assert(storage.data.has(STORAGE_KEY), '정해 둔 이름으로 저장')
  const loaded = loadSettings(storage)
  for (const key of Object.keys(CHANGED) as (keyof Settings)[]) {
    equal(json(loaded[key]), json(CHANGED[key]), key)
  }
})

check('settings: 저장소가 없거나 저장한 것이 없으면 기본값 (기본값 객체와는 따로)', () => {
  for (const loaded of [loadSettings(null), loadSettings(fakeStorage()), parseSettings(null)]) {
    equal(json(loaded), json(DEFAULT_SETTINGS))
    assert(loaded !== DEFAULT_SETTINGS && loaded.shape !== DEFAULT_SETTINGS.shape, '새 객체')
  }
})

check('settings: 망가진 글자나 객체가 아닌 값은 기본값', () => {
  for (const raw of ['', '{', 'null', '3', '"galaxy"', '[1, 2]', 'true']) {
    equal(json(parseSettings(raw)), json(DEFAULT_SETTINGS), raw)
  }
})

check('settings: 항목마다 따로 검사해서 엉뚱한 항목만 기본값', () => {
  const broken = parseSettings(
    json({
      preset: 'nebula',
      count: 12345,
      brightness: '1.5',
      speed: null,
      shape: { ellipticity: 0.3, twist: 'tight' },
      lens: 'yes',
      mode: 'webgpu',
      colorDepth: '8',
    }),
  )
  equal(broken.preset, DEFAULT_SETTINGS.preset, '모르는 프리셋')
  equal(broken.count, DEFAULT_SETTINGS.count, '단계에 없는 개수')
  equal(broken.brightness, DEFAULT_SETTINGS.brightness, '글자')
  equal(broken.speed, DEFAULT_SETTINGS.speed, 'null')
  equal(broken.shape.ellipticity, 0.3, '멀쩡한 항목은 남음')
  equal(broken.shape.twist, DEFAULT_SETTINGS.shape.twist)
  equal(broken.lens, DEFAULT_SETTINGS.lens)
  equal(broken.mode, DEFAULT_SETTINGS.mode)
  equal(broken.colorDepth, DEFAULT_SETTINGS.colorDepth, '글자로 적은 정밀도')
  equal(parseSettings(json({ colorDepth: 32 })).colorDepth, DEFAULT_SETTINGS.colorDepth, '없는 값')
  const partial = parseSettings(json({ preset: 'galaxy', shape: 7 }))
  equal(partial.preset, 'galaxy')
  equal(partial.count, DEFAULT_SETTINGS.count, '없는 항목')
  equal(json(partial.shape), json(DEFAULT_SETTINGS.shape), '객체가 아닌 모양')
  // 유한하지 않은 수(1e999 는 Infinity 로 읽힌다)는 기본값
  equal(parseSettings('{"speed": 1e999}').speed, DEFAULT_SETTINGS.speed, 'Infinity')
})

check('settings: 방식의 한계를 넘게 저장된 개수는 한계로 — CPU 만 줄고 GPU 는 그대로', () => {
  const most = COUNT_STEPS[COUNT_STEPS.length - 1]
  equal(parseSettings(json({ mode: 'cpu', count: most })).count, MAX_COUNT.cpu, 'CPU')
  equal(parseSettings(json({ mode: 'gpu', count: most })).count, most, 'GPU')
  equal(parseSettings(json({ count: most })).count, most, '방식이 없으면 기본 방식(GPU)')
  equal(parseSettings(json({ mode: 'cpu', count: 1000 })).count, 1000, '한계 안')
  // 최대를 줄이기 전에 저장한 값처럼, 지금의 단계에 없어도 한계보다 크면 한계로
  const beyond = MAX_COUNT.gpu * 2
  equal(parseSettings(json({ mode: 'gpu', count: beyond })).count, MAX_COUNT.gpu, '단계보다 큼')
  equal(
    parseSettings(json({ mode: 'cpu', count: beyond })).count,
    MAX_COUNT.cpu,
    'CPU, 단계보다 큼',
  )
  equal(parseSettings('{"count": 1e999}').count, DEFAULT_SETTINGS.count, 'Infinity 는 기본값')
})

check('settings: 범위를 벗어난 숫자는 가까운 범위 끝으로', () => {
  const high = parseSettings(
    json({ brightness: 99, speed: 99, shape: { ellipticity: 9, twist: 99 } }),
  )
  equal(high.brightness, MAX_BRIGHTNESS)
  equal(high.speed, MAX_SPEED)
  equal(high.shape.ellipticity, MAX_ELLIPTICITY)
  equal(high.shape.twist, MAX_TWIST)
  const low = parseSettings(
    json({ brightness: -1, speed: -1, shape: { ellipticity: -1, twist: -1 } }),
  )
  equal(low.brightness, MIN_BRIGHTNESS)
  equal(low.speed, MIN_SPEED)
  equal(low.shape.ellipticity, MIN_ELLIPTICITY)
  equal(low.shape.twist, MIN_TWIST)
})

check(
  'settings: 기본값과 다른 항목만 저장 — 코드의 기본값을 바꾸면 손대지 않은 항목은 새 기본값을 따름',
  () => {
    const storage = fakeStorage()
    const stored = () => storage.data.get(STORAGE_KEY)
    saveSettings(storage, DEFAULT_SETTINGS)
    equal(stored(), '{}', '모두 기본값이면 빈 객체')
    saveSettings(storage, { ...DEFAULT_SETTINGS, count: 1000 })
    equal(stored(), json({ count: 1000 }))
    saveSettings(storage, {
      ...DEFAULT_SETTINGS,
      shape: { ...DEFAULT_SETTINGS.shape, twist: MAX_TWIST },
    })
    equal(stored(), json({ shape: { twist: MAX_TWIST } }), '모양도 바뀐 값만')
    // 다시 기본값으로 돌리면 지난 값이 남지 않는다
    saveSettings(storage, DEFAULT_SETTINGS)
    equal(stored(), '{}')
  },
)

check('settings: 저장소가 읽기·쓰기에서 오류를 내도 기본값으로 계속 동작', () => {
  const blocked: SettingsStorage = {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('quota')
    },
  }
  equal(json(loadSettings(blocked)), json(DEFAULT_SETTINGS))
  saveSettings(blocked, CHANGED)
  saveSettings(null, CHANGED)
})

report()
