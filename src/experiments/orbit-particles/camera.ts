/** 4×4 행렬: 열 우선(column-major) 16칸. WebGL 의 uniform 에 그대로 올린다 */
export type Mat4 = Float32Array
export type Vec3 = readonly [number, number, number]

/** 원점을 보며 도는 카메라: yaw(좌우 각도), pitch(위아래 각도), 원점까지의 거리 */
export interface OrbitCamera {
  yaw: number
  pitch: number
  distance: number
}

/** 처음 카메라: 약간 위에서 원반을 비스듬히 내려다본다 */
export const DEFAULT_CAMERA: OrbitCamera = { yaw: 0, pitch: 0.45, distance: 30 }
/** 위아래 각도의 한계(±). 정확히 위·아래(±π/2)에서 뒤집히지 않게 조금 모자라게 둔다 */
export const MAX_PITCH = 1.5
/** 원점까지 거리의 범위 */
export const MIN_DISTANCE = 6
export const MAX_DISTANCE = 120
/** 세로 시야각 */
export const FOV_Y = Math.PI / 4
export const NEAR = 0.5
export const FAR = 400
/** 드래그 1픽셀당 돌아가는 각도(라디안) */
const DRAG_SENSITIVITY = 0.005
/** 휠 눈금 하나(deltaY 100)당 거리가 변하는 비율의 로그 */
const ZOOM_SENSITIVITY = 0.001

export function identity(): Mat4 {
  const m = new Float32Array(16)
  m[0] = m[5] = m[10] = m[15] = 1
  return m
}

/** a × b (b 를 먼저 적용하고 a 를 나중에 적용) */
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16)
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k]
      out[col * 4 + row] = sum
    }
  }
  return out
}

/** 원근 투영 행렬. 깊이는 가까운 면 −1, 먼 면 +1 (WebGL 의 클립 공간) */
export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2)
  const m = new Float32Array(16)
  m[0] = f / aspect
  m[5] = f
  m[10] = (far + near) / (near - far)
  m[11] = -1
  m[14] = (2 * far * near) / (near - far)
  return m
}

/** 눈(eye)에서 목표(target)를 보는 뷰 행렬. 보는 쪽이 −z, 위쪽이 +y 가 된다 */
export function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  let zx = eye[0] - target[0]
  let zy = eye[1] - target[1]
  let zz = eye[2] - target[2]
  const zl = Math.hypot(zx, zy, zz) || 1
  zx /= zl
  zy /= zl
  zz /= zl
  // x = up × z
  let xx = up[1] * zz - up[2] * zy
  let xy = up[2] * zx - up[0] * zz
  let xz = up[0] * zy - up[1] * zx
  const xl = Math.hypot(xx, xy, xz) || 1
  xx /= xl
  xy /= xl
  xz /= xl
  // y = z × x
  const yx = zy * xz - zz * xy
  const yy = zz * xx - zx * xz
  const yz = zx * xy - zy * xx
  const m = new Float32Array(16)
  m[0] = xx
  m[1] = yx
  m[2] = zx
  m[4] = xy
  m[5] = yy
  m[6] = zy
  m[8] = xz
  m[9] = yz
  m[10] = zz
  m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2])
  m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2])
  m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2])
  m[15] = 1
  return m
}

/** 점 p 를 행렬 m 으로 변환한 동차 좌표 [x, y, z, w] */
export function transformPoint(m: Mat4, p: Vec3): [number, number, number, number] {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15],
  ]
}

/** 궤도 카메라의 눈 자리. yaw 0, pitch 0 이면 +z 쪽, pitch 가 양수면 위, yaw 가 양수면 +x 쪽으로 돈다 */
export function eyePosition(cam: OrbitCamera): [number, number, number] {
  const horizontal = Math.cos(cam.pitch) * cam.distance
  return [
    Math.sin(cam.yaw) * horizontal,
    Math.sin(cam.pitch) * cam.distance,
    Math.cos(cam.yaw) * horizontal,
  ]
}

/** 포인터를 (dx, dy) 픽셀 끌었을 때의 카메라: 오른쪽으로 끌면 장면이 오른쪽으로 돈다. pitch 는 ±MAX_PITCH 에서 멈춘다. 입력은 바꾸지 않는다 */
export function dragCamera(cam: OrbitCamera, dx: number, dy: number): OrbitCamera {
  const pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, cam.pitch + dy * DRAG_SENSITIVITY))
  return { yaw: cam.yaw - dx * DRAG_SENSITIVITY, pitch, distance: cam.distance }
}

/** 휠(deltaY, 아래로 굴리면 양수)에 따라 거리를 지수적으로 바꾼다. MIN_DISTANCE ~ MAX_DISTANCE 에서 멈춘다. 입력은 바꾸지 않는다 */
export function zoomCamera(cam: OrbitCamera, wheelDelta: number): OrbitCamera {
  const distance = Math.min(
    MAX_DISTANCE,
    Math.max(MIN_DISTANCE, cam.distance * Math.exp(wheelDelta * ZOOM_SENSITIVITY)),
  )
  return { yaw: cam.yaw, pitch: cam.pitch, distance }
}

/** 카메라의 뷰 × 투영 행렬(클립 공간으로). aspect = 캔버스 가로 ÷ 세로 */
export function viewProjection(cam: OrbitCamera, aspect: number): Mat4 {
  const view = lookAt(eyePosition(cam), [0, 0, 0], [0, 1, 0])
  return multiply(perspective(FOV_Y, aspect, NEAR, FAR), view)
}
