/**
 * 중력 계수(GM). 각속도² × 반지름³ 이 늘 이 값이다(케플러 제3법칙). 값이 0.144 이면 가장 안쪽 궤도(반지름 2.5)의 주기가 약 65초이다.
 * 처음에는 10(주기 약 8초)이었는데 너무 빨라서, 각속도가 √GM 에 비례한다는 점을 써서 속도를 0.4배로 줄이려고 0.4² = 0.16배인 1.6 으로 했다가,
 * 다시 0.3배로 줄이려고 0.3² = 0.09배인 0.144 로 정했다(처음의 0.12배 속도).
 */
export const GRAVITY = 0.144
/** 가장 안쪽 궤도 반지름 */
export const INNER_RADIUS = 2.5
/** 가장 바깥쪽 궤도 반지름 */
export const OUTER_RADIUS = 14
/** 궤도 기울기의 최대(라디안, ±). 작을수록 얇은 원반 */
export const MAX_TILT = 0.12
/** 프리셋(장면의 모양): 1 원반(처음 만든 모양), 2 은하(중심 팽대부 + 바깥으로 얇아지는 원반) */
export const PRESETS = ['disk', 'galaxy'] as const
export type Preset = (typeof PRESETS)[number]
export const DEFAULT_PRESET: Preset = 'disk'

/** 은하 프리셋의 가장 안쪽 궤도 반지름. 원반(2.5)보다 더 안쪽까지 채워서 블랙홀 둘레에 빈 띠가 없다 */
export const GALAXY_INNER_RADIUS = 1.4
/** 은하의 중심 팽대부: 입자 중 이 비율이 구 모양으로 모인다 */
export const BULGE_FRACTION = 0.25
/**
 * 팽대부의 크기 척도: 헌퀴스트 분포의 `a`. 팽대부 입자의 밀도는 ∝ 1/(r·(r + a)³) 이라서 중심(r ≪ a)에서는 1/r 로 뾰족하게 몰리고
 * 바깥(r ≫ a)에서는 r⁻⁴ 로 빠르게 옅어진다. 작을수록 중심에 더 몰린다.
 */
export const BULGE_SCALE_RADIUS = 1
/** 팽대부가 닿는 가장 바깥 반지름. 끝(반지름 8)의 밀도는 중심 가까이의 0.3% 쯤이라 끊긴 자리가 눈에 띄지 않고, 희미한 꼬리가 여기까지 이어진다 */
export const BULGE_OUTER_RADIUS = 8
/** 은하 원반의 크기 척도: 반지름이 이 값쯤일 때 입자가 가장 많고, 그 바깥으로는 지수적으로 줄어든다(면적당 밀도 ∝ e^(−r/h)) */
export const DISK_SCALE_LENGTH = 3.2
/** 은하 원반의 두께: 위아래 폭(r × 기울기)의 최대. 반지름에 상관없이 비슷해서 바깥으로 갈수록 얇다(기울기 ∝ 1/r) */
export const DISK_THICKNESS = 0.5
/** 은하 원반 기울기의 상한(라디안). 안쪽에서 기울기가 너무 커지지 않게 막는다 */
export const MAX_DISK_TILT = 0.3

/** 프리셋에서 입자 색을 정하는 반지름 범위(안쪽, 바깥쪽): 안쪽은 따뜻한 색, 바깥쪽은 푸른색. 가장 안쪽 궤도부터 가장 바깥 궤도까지 */
export function colorRadiusRange(preset: Preset): [number, number] {
  return [preset === 'galaxy' ? GALAXY_INNER_RADIUS : INNER_RADIUS, OUTER_RADIUS]
}

/** 입자 속도 옵션(시뮬레이션 시간이 흐르는 배율)의 범위와 단계, 기본값 */
export const MIN_SPEED = 0.1
export const MAX_SPEED = 4
export const SPEED_STEP = 0.1
export const DEFAULT_SPEED = 1
/** 한 프레임에서 시뮬레이션 시간으로 반영하는 최대 길이(초). 탭을 숨겼다 돌아온 긴 프레임에서 입자가 튀지 않게 한다 */
export const MAX_FRAME_SECONDS = 0.1

/**
 * 한 프레임(`frameMs` 밀리초)이 지난 뒤의 시뮬레이션 시각(초). 프레임 시간(최대 `MAX_FRAME_SECONDS`)에 입자 속도 `speed` 와
 * 추가 배율 `scale`(움직임 줄이기 설정 등)을 곱해서 더한다. 시각 자체가 아니라 흐르는 양에 곱하므로 속도를 바꿔도 시각이 튀지 않고
 * 되돌아가지도 않는다. 프레임 시간이 0 이하이거나 숫자가 아니면 그대로다.
 */
export function advanceTime(
  time: number,
  frameMs: number,
  speed: number,
  scale: number = 1,
): number {
  if (!(frameMs > 0)) return time
  return time + Math.min(frameMs / 1000, MAX_FRAME_SECONDS) * speed * scale
}

/** 입자 하나의 궤도 요소 개수: 반지름, 시작 각도, 기울기, 노드 */
export const FLOATS_PER_ORBIT = 4
/** 처음 값을 만드는 시드 */
export const ORBIT_SEED = 2611

const TAU = Math.PI * 2

/** 반지름 r 의 원 궤도 각속도(rad/s) = √(GM ÷ r³). 안쪽일수록 빠르다 */
export function angularSpeed(r: number, gm: number = GRAVITY): number {
  return Math.sqrt(gm / (r * r * r))
}

/** 반지름 r 의 원 궤도 주기(초) = 2π ÷ 각속도 */
export function orbitalPeriod(r: number, gm: number = GRAVITY): number {
  return TAU / angularSpeed(r, gm)
}

/**
 * 시각 t(초)의 입자 위치를 `out[offset..offset+2]` 에 쓴다. 입자는 중심(블랙홀)에서 r 만큼 떨어진 원 궤도를 돈다.
 * 궤도면은 처음 XZ 평면이고 Y 가 위쪽이다. 입자는 +X 쪽에서 +Z 쪽으로 돈다: 각도 θ = 시작 각도 + 각속도 × t 일 때 (r cos θ, 0, r sin θ).
 * 그 평면을 X 축 둘레로 `tilt` 만큼 기울이고, Y 축 둘레로 `node` 만큼 돌린다.
 * GLSL 의 정점 셰이더(`shaders.ts`)가 같은 식을 쓰므로, 식을 바꾸면 셰이더도 같이 바꾼다.
 */
export function orbitPosition(
  out: Float32Array | Float64Array,
  offset: number,
  r: number,
  theta0: number,
  tilt: number,
  node: number,
  t: number,
  gm: number = GRAVITY,
): void {
  const theta = theta0 + angularSpeed(r, gm) * t
  const x = r * Math.cos(theta)
  const z = r * Math.sin(theta)
  // X 축 둘레 기울기 (y 는 0 이라 항이 줄어든다)
  const cosTilt = Math.cos(tilt)
  const sinTilt = Math.sin(tilt)
  const y1 = -z * sinTilt
  const z1 = z * cosTilt
  // Y 축 둘레 노드 회전
  const cosNode = Math.cos(node)
  const sinNode = Math.sin(node)
  out[offset] = x * cosNode + z1 * sinNode
  out[offset + 1] = y1
  out[offset + 2] = -x * sinNode + z1 * cosNode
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

/** 원반 프리셋: 반지름은 로그 척도로 고르게(밀도 ∝ 1/r), 기울기는 ±MAX_TILT 에서 고르게 */
function diskOrbit(rng: () => number, orbits: Float32Array, base: number): void {
  const ratio = OUTER_RADIUS / INNER_RADIUS
  orbits[base] = INNER_RADIUS * ratio ** rng()
  orbits[base + 1] = rng() * TAU
  orbits[base + 2] = (rng() * 2 - 1) * MAX_TILT
  orbits[base + 3] = rng() * TAU
}

/**
 * 은하 프리셋: BULGE_FRACTION 은 중심 팽대부, 나머지는 원반이다.
 * - 팽대부: 반지름은 헌퀴스트 분포(밀도 ∝ 1/(r·(r + a)³), a = BULGE_SCALE_RADIUS)를 GALAXY_INNER_RADIUS ~ BULGE_OUTER_RADIUS 로 잘라서 따른다:
 *   누적 질량이 (r ÷ (r + a))² 이므로 반지름은 a·√u ÷ (1 − √u) 로 뽑고(u 는 0~1), 범위 밖이면 다시 뽑는다. 중심에 몰리고 바깥으로 서서히 옅어져서
 *   한 반지름에서 딱 끊기는 구 모양이 보이지 않는다. 궤도면은 사방을 향한다
 *   (법선이 구 위에서 고르게: cos(기울기) 가 −1~1 에서 고름, 노드는 0~2π). 그래서 중심에 둥근 덩어리가 생긴다.
 * - 원반: 면적당 밀도 ∝ e^(−r/DISK_SCALE_LENGTH). 이 분포에서 반지름은 지수 분포 둘의 합(−h·ln(u₁u₂))이라서 그렇게 뽑고,
 *   범위(GALAXY_INNER_RADIUS ~ OUTER_RADIUS) 밖이면 다시 뽑는다. 기울기는 ±min(MAX_DISK_TILT, DISK_THICKNESS ÷ r) 에서 고르게 → 바깥으로 갈수록 얇다.
 * 입자마다 난수를 차례로 쓰므로(다시 뽑는 횟수도 같은 순서로 정해져서) 앞쪽 N개가 개수와 상관없이 같은 성질은 그대로다.
 */
function galaxyOrbit(rng: () => number, orbits: Float32Array, base: number): void {
  let r: number
  let tilt: number
  if (rng() < BULGE_FRACTION) {
    do {
      const root = Math.sqrt(rng())
      r = (BULGE_SCALE_RADIUS * root) / (1 - root)
    } while (r < GALAXY_INNER_RADIUS || r > BULGE_OUTER_RADIUS)
    tilt = Math.acos(1 - 2 * rng())
  } else {
    do {
      r = -DISK_SCALE_LENGTH * Math.log((1 - rng()) * (1 - rng()))
    } while (r < GALAXY_INNER_RADIUS || r > OUTER_RADIUS)
    tilt = (rng() * 2 - 1) * Math.min(MAX_DISK_TILT, DISK_THICKNESS / r)
  }
  orbits[base] = r
  orbits[base + 1] = rng() * TAU
  orbits[base + 2] = tilt
  orbits[base + 3] = rng() * TAU
}

/**
 * 입자 `count` 개의 궤도 요소 `[반지름, 시작 각도, 기울기, 노드]` 를 한 줄로 이어 붙인 배열을 만든다.
 * 입자를 차례로 하나씩 만들기 때문에 같은 시드·프리셋이면 앞쪽 N개가 개수와 상관없이 똑같다(개수 슬라이더를 올리면 입자가 더해질 뿐 바뀌지 않는다).
 * 프리셋마다 분포가 다르다(`diskOrbit`, `galaxyOrbit`). 프리셋을 생략하면 원반이고, 처음 만든 값과 같다.
 */
export function makeOrbits(
  count: number,
  seed: number = ORBIT_SEED,
  preset: Preset = DEFAULT_PRESET,
): Float32Array {
  const orbits = new Float32Array(count * FLOATS_PER_ORBIT)
  const rng = mulberry32(seed)
  const make = preset === 'galaxy' ? galaxyOrbit : diskOrbit
  for (let i = 0; i < count; i++) make(rng, orbits, i * FLOATS_PER_ORBIT)
  return orbits
}

/**
 * 시각 t(초)에서 앞쪽 `count` 개 입자의 위치를 `out`(3개씩)에 쓴다. `out` 의 count 개 뒤는 건드리지 않는다.
 * CPU 갱신 방식이 매 프레임 하는 일이다(타입 배열만 쓰고 새 객체를 만들지 않는다).
 */
export function writePositions(
  out: Float32Array,
  orbits: Float32Array,
  count: number,
  t: number,
  gm: number = GRAVITY,
): void {
  for (let i = 0; i < count; i++) {
    const base = i * FLOATS_PER_ORBIT
    orbitPosition(
      out,
      i * 3,
      orbits[base],
      orbits[base + 1],
      orbits[base + 2],
      orbits[base + 3],
      t,
      gm,
    )
  }
}
