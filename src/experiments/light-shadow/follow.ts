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

/** 한 프레임에 이만큼(px)도 못 움직였으면 막힌 것으로 본다. 벽을 따라 미끄러지는 것은 이보다 많이 움직인다 */
export const STUCK_MOVE = 0.01

/**
 * 구체가 `from` 에서 `goal` 로 가려다 `moved` 에 닿은 뒤의 목표. 가려는 거리는 충분한데(`SNAP_DISTANCE` 초과)
 * 거의 못 움직였으면(`STUCK_MOVE` 이하) 벽이나 다른 구체에 막힌 것이니, 목표를 지금 자리로 바꾼다.
 * 그러면 막고 있던 벽이 지워져도 구체는 멈춘 자리에 그대로 남고, 마우스가 다시 움직여 새 목표가 정해져야 다시 따라간다.
 * 매 프레임이 아니라 벽이 바뀌는 순간에만 쓴다(벽 모서리를 돌며 천천히 미끄러지는 중에 멈추지 않게).
 * 막히지 않았으면 목표를 그대로 돌려준다(같은 객체).
 */
export function targetAfterMove(target: Point, from: Point, goal: Point, moved: Point): Point {
  const wanted = Math.hypot(goal.x - from.x, goal.y - from.y)
  const got = Math.hypot(moved.x - from.x, moved.y - from.y)
  if (wanted > SNAP_DISTANCE && got <= STUCK_MOVE) return { x: moved.x, y: moved.y }
  return target
}
