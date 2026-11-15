export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  hue: number
  /** 지난 자리들 `[x0, y0, x1, y1, …]` (가장 새 점이 끝). 꼬리를 그릴 때만 쓰고 물리 계산(`step`)은 안 본다 */
  trail?: number[]
}

/** 화면에서 슬라이더로 바꾸는 값들. `step` 이 인자로 받아서 언제든 바꿀 수 있다 */
export interface ParticleParams {
  /**
   * 마우스 둘레에서 입자들이 뭉치지 않고 머무는 거리 (px). 마우스를 멈춰도 입자들이 이 원 둘레에 앉고
   * 안쪽으로는 파고들지 않는다. 0 이면 예전처럼 마우스 한 점으로 모인다.
   */
  clearRadius: number
  /** 끌어들이는 힘의 배율. 1 이 처음 세기이고 0 이면 안 끌린다 */
  pull: number
  /**
   * 입자끼리 이만큼(px)보다 가까워지면 서로 밀어낸다(`spacing.ts` 의 `separateParticles`). 입자끼리 부딪히지
   * 않으면 마우스를 천천히 움직일 때 모두 같은 한 점에 쌓이기 때문이다. 0 이면 밀어내지 않는다. `step` 은 쓰지 않는다.
   */
  spacing: number
}

/** 처음 값 */
export const DEFAULT_PARAMS: ParticleParams = { clearRadius: 20, pull: 1, spacing: 4 }

/** 끌어당기는 힘이 가까울수록 무한히 커지지 않게 거리에 더하는 값 (px) */
const SOFTENING = 20
/** 끌어당기는 힘의 세기 (배율 1 일 때) */
const PULL = 40000
/**
 * 원 둘레에서 이만큼(px) 이내에서는 힘이 거리에 비례(용수철)하도록 약하게 한다. 원래 식 그대로면 둘레 가까이에서
 * 용수철이 너무 세서(프레임당 오차가 커짐) 입자들이 둘레를 휙휙 지나치며 에너지를 얻고 바깥으로 튕겨 나간다.
 * 이 거리 밖에서는 예전과 같은 힘이다.
 */
const SPRING_RANGE = 40
/** 프레임마다 속도에 곱하는 마찰 */
const FRICTION = 0.96

/** 마우스에서 `distance`(≥ 0) 떨어진 곳이 끌리는 힘의 크기(배율 1): 처음 식 그대로 `PULL / (거리 + SOFTENING)²` 에 방향 보정을 곱한 것 */
function pullMagnitude(distance: number): number {
  const d = distance + SOFTENING
  return (PULL / (d * d)) * (distance / d)
}

/**
 * 원 둘레까지의 거리 `gap`(밖이면 +, 안이면 −)에서 원 쪽으로 끌리는 힘. 안이면 음수라서 바깥으로 민다.
 * 둘레에서 `SPRING_RANGE` 이내는 그 거리에서의 힘에 거리 비율을 곱한 용수철이다.
 */
function pullAt(gap: number): number {
  const distance = Math.abs(gap)
  const magnitude =
    distance >= SPRING_RANGE
      ? pullMagnitude(distance)
      : (pullMagnitude(SPRING_RANGE) * distance) / SPRING_RANGE
  return Math.sign(gap) * magnitude
}

/** 힘이 셀수록 한 번에 큰 걸음을 걸으면 둘레를 휙 지나쳐 안쪽에서 맴돌게 되므로, 한 번의 `step` 을 잘게 나눈다 */
const MAX_SUBSTEPS = 64

/**
 * 입자 하나를 dt 만큼 진행시킨다. (React 밖의 일반 함수라 상태를 직접 갱신해도 된다)
 * 마우스는 한 점이 아니라 반지름 `clearRadius` 의 원으로 입자를 끌어당긴다: 원 밖의 입자는 안쪽으로,
 * 원 안의 입자는 바깥쪽으로 밀려서 마우스를 멈춰도 입자들이 원 둘레에 머물고 한 점으로 뭉치지 않는다.
 * 끌어당기는 힘은 `pull` 배이고, 힘이 1 배보다 세거나 프레임이 길면 그만큼 잘게 나눠서 계산한다.
 */
export function step(
  p: Particle,
  m: { x: number; y: number } | null,
  width: number,
  height: number,
  dt: number,
  params: ParticleParams,
) {
  const substeps = Math.min(
    MAX_SUBSTEPS,
    Math.max(1, Math.ceil(Math.max(1, params.pull) * dt * 60)),
  )
  // 마찰은 한 번의 step 에서 모두 합쳐 FRICTION 배가 되도록 나눈다
  const friction = Math.pow(FRICTION, 1 / substeps)
  for (let i = 0; i < substeps; i++) {
    substep(p, m, width, height, dt / substeps, params, friction)
  }
}

function substep(
  p: Particle,
  m: { x: number; y: number } | null,
  width: number,
  height: number,
  dt: number,
  params: ParticleParams,
  friction: number,
) {
  if (m) {
    const dx = m.x - p.x
    const dy = m.y - p.y
    const r = Math.hypot(dx, dy)
    // 원 둘레까지의 거리(밖이면 +, 안이면 −)로 힘을 구한다. 원이 0 이면 마우스 한 점까지의 거리와 같다
    const gap = r - params.clearRadius
    if (gap !== 0) {
      // 마우스 위에 정확히 겹치면 방향이 없어서 오른쪽 바깥으로 민다
      const ux = r > 1e-9 ? dx / r : -1
      const uy = r > 1e-9 ? dy / r : 0
      const f = pullAt(gap) * params.pull
      p.vx += ux * f * dt * 60
      p.vy += uy * f * dt * 60
    }
  }
  p.vx *= friction
  p.vy *= friction
  p.x += p.vx * dt * 60
  p.y += p.vy * dt * 60
  // 화면 가장자리 반사
  if (p.x < 0 || p.x > width) p.vx *= -1
  if (p.y < 0 || p.y > height) p.vy *= -1
  p.x = Math.min(Math.max(p.x, 0), width)
  p.y = Math.min(Math.max(p.y, 0), height)
}
