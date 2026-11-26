import { GALAXY_INNER_RADIUS, type Preset } from './orbit.ts'

/**
 * 중심 빛: 은하 사진의 밝은 가운데는 낱개로 구별되지 않는 수많은 별빛이라, 입자 대신 부드러운 빛 한 겹으로 그린다.
 * 블랙홀(원점)을 중심으로 하는 공 모양이라고 보고, 화면에서는 원점에 놓인 둥근 빛이다(거리와 확대에 따라 크기가 변한다).
 * 아래 값들은 셰이더(`shaders.ts`)가 그대로 가져다 쓴다.
 */

/** 빛이 닿는 가장 바깥 반지름(월드 단위) */
export const CORE_RADIUS = 6.5
/** 밝기가 줄어드는 척도: 반지름이 이 값이면 가운데의 1/e(약 37%) */
export const CORE_SCALE = 2.1
/** 가운데의 밝기(0~1). 크게 하면 중심이 더 환하고 3번의 안쪽 팔이 더 묻힌다 */
export const CORE_STRENGTH = 0.98
/** 감쇠 지수: 클수록 가운데가 평평하고 바깥에서 빨리 어두워진다 */
export const CORE_FALLOFF = 1.7
/** 가장자리에서 0 으로 서서히 없어지기 시작하는 곳(CORE_RADIUS 의 비율). 빛의 테두리가 보이지 않게 한다 */
export const CORE_FADE_START = 0.7
/** 가운데의 색(따뜻한 흰색)과 바깥의 색(주황). 반지름 CORE_COLOR_RADIUS 까지 서서히 바뀐다 */
export const CORE_CENTER_COLOR = [1, 0.93, 0.84] as const
export const CORE_EDGE_COLOR = [1, 0.65, 0.4] as const
export const CORE_COLOR_RADIUS = 3.5
/** true 면 빛이 블랙홀을 덮어서 중심이 환하고(은하 사진처럼), false 면 블랙홀이 어두운 구멍으로 남는다 */
export const CORE_OVER_HOLE = true

/** 프리셋의 중심 빛 반지름. 중심 빛이 없는 프리셋(원반)은 null */
export function coreRadius(preset: Preset): number | null {
  return preset === 'disk' ? null : CORE_RADIUS
}

/** 중심에서 화면 거리 r(월드 단위)인 곳의 빛의 밝기. 셰이더의 식과 같다(바꾸면 같이 바꾼다) */
export function coreIntensity(r: number): number {
  const d = r / CORE_RADIUS
  if (d >= 1) return 0
  // 가장자리 구간에서 1 → 0 으로 부드럽게 (GLSL 의 smoothstep)
  const t = Math.min(1, Math.max(0, (d - CORE_FADE_START) / (1 - CORE_FADE_START)))
  const fade = 1 - t * t * (3 - 2 * t)
  return CORE_STRENGTH * Math.exp(-((r / CORE_SCALE) ** CORE_FALLOFF)) * fade
}

/**
 * 중심 빛 안에서는 입자가 없는 중심 공동의 테두리가 또렷한 원으로 보인다. 가장 안쪽 궤도부터 CORE_EDGE_WIDTH 만큼은 입자를
 * CORE_EDGE_FLOOR 배에서 1배까지 서서히 밝혀서 테두리를 지운다.
 */
export const CORE_EDGE_WIDTH = 1.4
export const CORE_EDGE_FLOOR = 0.2

/** 궤도 반지름이 `from` 이하면 밝기 `floor` 배, `to` 이상이면 1배, 그 사이는 부드럽게 */
export interface Softening {
  from: number
  to: number
  floor: number
}

/** 프리셋의 안쪽 입자 흐림. 중심 빛이 없는 프리셋은 `floor` 가 1 이라 아무것도 바뀌지 않는다 */
export function innerSoftening(preset: Preset): Softening {
  if (coreRadius(preset) === null) return { from: 0, to: 1, floor: 1 }
  return {
    from: GALAXY_INNER_RADIUS,
    to: GALAXY_INNER_RADIUS + CORE_EDGE_WIDTH,
    floor: CORE_EDGE_FLOOR,
  }
}

/** 궤도 반지름 r 인 입자의 밝기 배율. 셰이더의 식과 같다(바꾸면 같이 바꾼다) */
export function softenedBrightness(r: number, { from, to, floor }: Softening): number {
  const t = Math.min(1, Math.max(0, (r - from) / (to - from)))
  return floor + (1 - floor) * t * t * (3 - 2 * t)
}
