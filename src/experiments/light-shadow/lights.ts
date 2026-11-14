import { orbRadius } from './collision.ts'
import type { Point } from './geometry.ts'
import type { Bounds } from './visibility.ts'

/** 마우스를 따라다니는 흰 빛 말고 더 놓을 수 있는 광원. 목표 쪽으로 가다가 벽에 막힌다 */
export interface ExtraLight {
  position: Point
  target: Point
}

/** 추가 광원의 최대 개수 */
export const MAX_EXTRA_LIGHTS = 5
/** 구체를 잡을 수 있는 범위는 보이는 구체 반지름에 이만큼(px) 더한 곳까지 */
export const GRAB_MARGIN = 4

/** 추가 광원의 색 `'r, g, b'` (주황, 초록, 청록, 보라, 분홍). 추가한 순서대로 쓴다 */
export const EXTRA_LIGHT_COLORS: readonly string[] = [
  '255, 150, 60',
  '90, 255, 120',
  '70, 220, 255',
  '170, 110, 255',
  '255, 110, 200',
]

/**
 * 추가 광원이 처음 놓이는 자리(캔버스 크기에 대한 비율). 기본 벽과 겹치지 않고, 왼쪽 위에 겹쳐 둔
 * 컨트롤 패널 밖이라서(패널 밑이면 마우스로 못 잡는다) 처음부터 잡을 수 있는 곳
 */
const SPOTS: readonly Point[] = [
  { x: 0.45, y: 0.3 },
  { x: 0.88, y: 0.3 },
  { x: 0.55, y: 0.8 },
  { x: 0.9, y: 0.62 },
  { x: 0.38, y: 0.85 },
]

/** index 번째 추가 광원이 처음 놓이는 자리 (CSS 픽셀) */
export function extraLightSpot(index: number, { width, height }: Bounds): Point {
  const spot = SPOTS[index]
  return { x: spot.x * width, y: spot.y * height }
}

/** 다음 자리에 광원을 하나 더한다. 이미 최대 개수면 그대로(복사본)다 */
export function addLight(lights: readonly ExtraLight[], bounds: Bounds): ExtraLight[] {
  if (lights.length >= MAX_EXTRA_LIGHTS) return [...lights]
  const spot = extraLightSpot(lights.length, bounds)
  return [...lights, { position: { ...spot }, target: { ...spot } }]
}

/** 마지막에 더한 광원을 뺀다. 하나도 없으면 빈 배열 */
export function removeLight(lights: readonly ExtraLight[]): ExtraLight[] {
  return lights.slice(0, -1)
}

/**
 * 포인터가 잡는 광원의 번호. 구체 반지름 + `GRAB_MARGIN` 안(경계 포함)에서 가장 가까운 것이고,
 * 같은 거리면 앞 번호다. 없으면 null.
 */
export function pickLight(
  point: Point,
  lights: readonly ExtraLight[],
  lightSize: number,
): number | null {
  const reach = orbRadius(lightSize) + GRAB_MARGIN
  let best: number | null = null
  let bestDistance = Infinity
  lights.forEach((light, i) => {
    const distance = Math.hypot(point.x - light.position.x, point.y - light.position.y)
    if (distance <= reach && distance < bestDistance) {
      best = i
      bestDistance = distance
    }
  })
  return best
}
