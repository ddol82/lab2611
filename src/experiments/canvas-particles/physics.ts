export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  hue: number
}

/**
 * 마우스 둘레에서 입자들이 뭉치지 않고 머무는 거리 (px). 지금은 20 으로 고정이지만 `step` 의 인자라서
 * 나중에 동적으로 바꿀 수 있다(0 이면 예전처럼 마우스 한 점으로 모인다).
 */
export const MOUSE_CLEAR_RADIUS = 20

/** 끌어당기는 힘이 가까울수록 무한히 커지지 않게 거리에 더하는 값 (px) */
const SOFTENING = 20
/** 끌어당기는 힘의 세기 */
const PULL = 40000
/**
 * 원 둘레에서 이만큼(px) 이내에서는 힘이 거리에 비례(용수철)하도록 약하게 한다. 원래 식 그대로면 둘레 가까이에서
 * 용수철이 너무 세서(프레임당 오차가 커짐) 입자들이 둘레를 휙휙 지나치며 에너지를 얻고 바깥으로 튕겨 나간다.
 * 이 거리 밖에서는 예전과 같은 힘이다.
 */
const SPRING_RANGE = 40
/** 프레임마다 속도에 곱하는 마찰 */
const FRICTION = 0.96

/** 마우스에서 `distance`(≥ 0) 떨어진 곳이 끌리는 힘의 크기: 처음 식 그대로 `PULL / (거리 + SOFTENING)²` 에 방향 보정을 곱한 것 */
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

/**
 * 입자 하나를 dt 만큼 진행시킨다. (React 밖의 일반 함수라 상태를 직접 갱신해도 된다)
 * 마우스는 한 점이 아니라 반지름 `clearRadius` 의 원으로 입자를 끌어당긴다: 원 밖의 입자는 안쪽으로,
 * 원 안의 입자는 바깥쪽으로 밀려서 마우스를 멈춰도 입자들이 원 둘레에 머물고 한 점으로 뭉치지 않는다.
 */
export function step(
  p: Particle,
  m: { x: number; y: number } | null,
  width: number,
  height: number,
  dt: number,
  clearRadius: number,
) {
  if (m) {
    const dx = m.x - p.x
    const dy = m.y - p.y
    const r = Math.hypot(dx, dy)
    // 원 둘레까지의 거리(밖이면 +, 안이면 −)로 힘을 구한다. 원이 0 이면 마우스 한 점까지의 거리와 같다
    const gap = r - clearRadius
    if (gap !== 0) {
      // 마우스 위에 정확히 겹치면 방향이 없어서 오른쪽 바깥으로 민다
      const ux = r > 1e-9 ? dx / r : -1
      const uy = r > 1e-9 ? dy / r : 0
      const f = pullAt(gap)
      p.vx += ux * f * dt * 60
      p.vy += uy * f * dt * 60
    }
  }
  p.vx *= FRICTION
  p.vy *= FRICTION
  p.x += p.vx * dt * 60
  p.y += p.vy * dt * 60
  // 화면 가장자리 반사
  if (p.x < 0 || p.x > width) p.vx *= -1
  if (p.y < 0 || p.y > height) p.vy *= -1
  p.x = Math.min(Math.max(p.x, 0), width)
  p.y = Math.min(Math.max(p.y, 0), height)
}
