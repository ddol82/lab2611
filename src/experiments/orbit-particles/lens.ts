/**
 * 중력 렌즈(점 질량 렌즈)의 수식. 블랙홀 뒤쪽 입자는 블랙홀 때문에 휘어서 화면에 **두 개의 상**으로 보인다:
 * 원래 자리보다 바깥으로 밀린 상(주 상)과, 블랙홀 중심을 사이에 두고 반대편 안쪽에 맺히는 상(부 상).
 * 입자가 블랙홀의 바로 뒤에 있으면 두 상이 둥근 고리(아인슈타인 고리)로 펼쳐진다.
 * 거리는 모두 화면 속 거리이고 단위는 블랙홀 반지름(화면에 보이는 크기)이다. GLSL(`shaders.ts`)이 같은 식을 쓰므로 바꾸면 같이 바꾼다.
 */

/** 아인슈타인 반지름(블랙홀 반지름의 몇 배): 입자가 블랙홀 바로 뒤에 있을 때 빛 고리가 맺히는 반지름. 1 보다 커야 고리가 블랙홀 바깥에 보인다 */
export const LENS_EINSTEIN = 1.8
/** 렌즈로 밝아지는 배율의 상한. 바로 뒤에서는 이론상 무한대라서 막아 두지 않으면 점 하나가 하얗게 터진다 */
export const MAX_MAGNIFICATION = 6

export interface LensImages {
  /** 주 상의 중심에서의 거리(양수, 원래 쪽) */
  primary: number
  /** 부 상의 중심에서의 부호 있는 거리(음수, 반대편) */
  secondary: number
  /** 주 상의 밝기 배율(1 이상, 최대 `MAX_MAGNIFICATION`) */
  magnificationPrimary: number
  /** 부 상의 밝기 배율(0 이상, 최대 `MAX_MAGNIFICATION`) */
  magnificationSecondary: number
}

/**
 * 블랙홀 중심에서 화면 속 거리 `beta`(0 이상, 렌즈가 없을 때 입자가 보였을 자리) 만큼 떨어진 입자의 두 상.
 * 렌즈 방정식 β = θ − E²/θ 의 두 해 θ = (β ± √(β² + 4E²)) ÷ 2 (E 는 아인슈타인 반지름 `einstein`),
 * 밝기 배율은 u = β ÷ E 일 때 (u² + 2) ÷ (2u√(u² + 4)) ± ½ 이다(주 상 − 부 상 = 1).
 * `einstein` 이 0 이하이면 렌즈가 없는 것이라 주 상은 제자리, 부 상은 없다.
 */
export function lensImages(beta: number, einstein: number): LensImages {
  if (!(einstein > 0)) {
    return { primary: beta, secondary: 0, magnificationPrimary: 1, magnificationSecondary: 0 }
  }
  const root = Math.sqrt(beta * beta + 4 * einstein * einstein)
  const u = beta / einstein
  const base = (u * u + 2) / (2 * u * Math.sqrt(u * u + 4)) // u = 0 이면 무한대
  return {
    primary: (beta + root) / 2,
    secondary: (beta - root) / 2,
    magnificationPrimary: Math.min(MAX_MAGNIFICATION, base + 0.5),
    magnificationSecondary: Math.min(MAX_MAGNIFICATION, Math.max(0, base - 0.5)),
  }
}
