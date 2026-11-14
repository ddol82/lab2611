import type { Point } from './geometry.ts'

/**
 * 구체가 목표까지 남은 거리의 약 63%(1 − 1/e)를 가는 데 걸리는 시간 (초).
 * 작을수록 마우스에 바짝 붙고, 클수록 느긋하게 따라온다.
 */
export const FOLLOW_TIME = 0.08
/** 목표까지 이 거리(px) 이내면 더 다가가지 않고 목표에 붙는다 (끝없이 조금씩 움직이는 것을 막는다) */
export const SNAP_DISTANCE = 0.1

/**
 * 구체가 `dt`(초) 동안 목표 쪽으로 다가간 위치. 걸음이 남은 거리에 비례해서
 * 처음에는 빠르고 가까워질수록 느려진다(지수 감속). `1 − e^(−dt ÷ FOLLOW_TIME)` 만큼 가므로
 * 프레임 속도와 상관없이 같은 시간에는 같은 거리를 간다. 시간이 0 이하이거나 NaN 이면 제자리.
 * 벽에 막히는 것은 따로 `moveOrb` 가 처리하므로 여기서는 벽을 모른다.
 */
export function approach(from: Point, target: Point, dt: number): Point {
  if (!(dt > 0)) return { x: from.x, y: from.y }
  const dx = target.x - from.x
  const dy = target.y - from.y
  if (Math.hypot(dx, dy) <= SNAP_DISTANCE) return { x: target.x, y: target.y }
  const fraction = 1 - Math.exp(-dt / FOLLOW_TIME)
  return { x: from.x + dx * fraction, y: from.y + dy * fraction }
}
