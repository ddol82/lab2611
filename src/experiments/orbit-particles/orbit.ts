/** 중력 계수(GM). 각속도² × 반지름³ 이 늘 이 값이다(케플러 제3법칙). 값이 10 이면 가장 안쪽 궤도의 주기가 약 8초이다 */
export const GRAVITY = 10
/** 블랙홀 반지름 (어두운 구) */
export const HOLE_RADIUS = 1
/** 가장 안쪽 궤도 반지름 */
export const INNER_RADIUS = 2.5
/** 가장 바깥쪽 궤도 반지름 */
export const OUTER_RADIUS = 14
/** 궤도 기울기의 최대(라디안, ±). 작을수록 얇은 원반 */
export const MAX_TILT = 0.12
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

/**
 * 입자 `count` 개의 궤도 요소 `[반지름, 시작 각도, 기울기, 노드]` 를 한 줄로 이어 붙인 배열을 만든다.
 * 입자를 차례로 하나씩 만들기 때문에 같은 시드면 앞쪽 N개가 개수와 상관없이 똑같다(개수 슬라이더를 올리면 입자가 더해질 뿐 바뀌지 않는다).
 * - 반지름: 로그 척도로 고르게(밀도 ∝ 1/r) → 안쪽이 더 빽빽하다. 범위는 INNER_RADIUS ~ OUTER_RADIUS.
 * - 시작 각도와 노드: 0 ~ 2π 에서 고르게.
 * - 기울기: ±MAX_TILT 에서 고르게 (얇은 원반).
 */
export function makeOrbits(count: number, seed: number = ORBIT_SEED): Float32Array {
  const orbits = new Float32Array(count * FLOATS_PER_ORBIT)
  const rng = mulberry32(seed)
  const ratio = OUTER_RADIUS / INNER_RADIUS
  for (let i = 0; i < count; i++) {
    const base = i * FLOATS_PER_ORBIT
    orbits[base] = INNER_RADIUS * ratio ** rng()
    orbits[base + 1] = rng() * TAU
    orbits[base + 2] = (rng() * 2 - 1) * MAX_TILT
    orbits[base + 3] = rng() * TAU
  }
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
