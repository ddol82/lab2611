import { FOV_Y, transformPoint, type Mat4 } from './camera.ts'
import type { Preset } from './orbit.ts'

/**
 * 블랙홀의 반지름(월드 단위). 프리셋마다 다르다: 은하는 중심의 초대질량 블랙홀이라 원반 프리셋보다 작게 둔다.
 * 나선 은하는 은하와 같다. 가장 안쪽 궤도(원반 `INNER_RADIUS`, 은하 `GALAXY_INNER_RADIUS`, 나선 은하는 타원이라 더 가까워짐)보다 작아야 입자가 블랙홀 안으로 들어가지 않는다.
 */
export function holeRadius(preset: Preset): number {
  return preset === 'disk' ? 0.8 : 0.4
}

/** 블랙홀 중심이 얼마나 어두운가(0~1). 1 이면 새까맣고, 작을수록 배경이 비쳐서 존재감이 줄어든다 */
export const HOLE_DARKNESS = 0.9
/** 어두움이 가장자리로 갈수록 풀리는 구간의 시작(구 반지름의 몇 배): 이 안쪽은 가장 어둡고, 반지름(1)에 이르면 0 이 된다 */
export const DARK_FEATHER_START = 0.3
/**
 * 구 뒤쪽 입자가 가려지는 정도가 풀리는 구간(구 반지름의 몇 배, 화면에서의 거리): FADE_INNER 안쪽은 완전히 가려지고
 * FADE_OUTER 바깥은 전혀 안 가려진다. 그 사이는 서서히 나타나서 가려진 자리의 경계가 칼처럼 선명하지 않다.
 */
export const FADE_INNER = 0.55
export const FADE_OUTER = 1.1
/** 블랙홀 둘레의 따뜻한 빛무리가 닿는 거리(구 반지름의 몇 배) */
export const HOLE_HALO = 1.4
/**
 * 블랙홀 둘레 빛무리(갈색 고리)의 세기(0~1). 0 이면 고리를 그리지 않아서 블랙홀이 어두운 얼룩으로만 보인다(2·3번은 중심 빛이 그 위를 덮는다).
 * 0.14 쯤이면 옅은 고리가 보인다.
 */
export const HOLE_GLOW = 0

/**
 * 블랙홀을 그리는 사각형의 크기(구 반지름의 몇 배). 빛무리가 없으면(`glow` 가 0) 어두운 구만 그리면 되므로 구 크기(1)까지만 그려서
 * 픽셀 수를 아끼고, 빛무리가 있으면 빛무리가 닿는 곳(`HOLE_HALO`)까지 그린다.
 */
export function holeQuadExtent(glow: number): number {
  return glow > 0 ? HOLE_HALO : 1
}

/** 원점에 놓인 구(블랙홀, 중심 빛)가 화면에서 차지하는 자리: 중심(클립 공간 → 화면 좌표 −1~1), 깊이 `w`, 세로·가로 반지름(화면 좌표) */
export interface HoleScreen {
  x: number
  y: number
  /** 카메라에서 원점까지의 깊이(= 클립 공간의 w). 입자가 블랙홀의 앞인지 뒤인지 가를 때 쓴다 */
  w: number
  /** 세로 반지름: 반지름 × 초점 ÷ 깊이 */
  ry: number
  /** 가로 반지름: 화면 비율만큼 작다(화면에서는 원) */
  rx: number
}

/** 뷰×투영 행렬로 본, 원점에 놓인 반지름 `radius` 인 구의 화면 속 자리. `aspect` 는 캔버스 가로 ÷ 세로 */
export function holeScreen(viewProj: Mat4, radius: number, aspect: number): HoleScreen {
  const [cx, cy, , cw] = transformPoint(viewProj, [0, 0, 0])
  const focal = 1 / Math.tan(FOV_Y / 2)
  const ry = (radius * focal) / cw
  return { x: cx / cw, y: cy / cw, w: cw, ry, rx: ry / aspect }
}
