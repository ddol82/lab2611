import { HOLE_RADIUS } from './orbit.ts'
import type { UpdateMode } from './metrics.ts'

/** GLSL 의 실수 글자 (`10` 이 아니라 `10.000000`) */
const glsl = (x: number) => x.toFixed(6)

/**
 * 입자 정점 셰이더. 두 방식이 한 소스를 나눠 쓴다:
 * - GPU 갱신(`GPU_UPDATE`): 궤도 요소(반지름, 시작 각도, 기울기, 노드)만 받고, 시간 uniform 으로 위치를 이 셰이더에서 계산한다.
 *   식은 `orbit.ts` 의 `orbitPosition` 과 같다(바꾸면 같이 바꾼다).
 * - CPU 갱신: JS 가 계산해서 올린 위치(`aPos`)와 색을 정할 반지름(`aRadius`)을 받는다.
 * 점 크기는 거리에 반비례하고(원근), 색은 안쪽 따뜻한 색에서 바깥쪽 푸른 색으로 간다.
 */
export function particleVertexSource(mode: UpdateMode): string {
  const update = mode === 'gpu'
  return `#version 300 es
precision highp float;
${update ? '#define GPU_UPDATE' : ''}
uniform mat4 uViewProj;
uniform float uTime;
uniform float uGM;
uniform float uIntensity;
uniform float uPointScale;
uniform vec2 uRadiusRange; // 색을 정하는 반지름 범위(안쪽, 바깥쪽): 프리셋마다 다르다
#ifdef GPU_UPDATE
in vec4 aOrbit; // 반지름, 시작 각도, 기울기, 노드
#else
in vec3 aPos;
in float aRadius;
#endif
out vec3 vColor;
void main() {
#ifdef GPU_UPDATE
  float r = aOrbit.x;
  float theta = aOrbit.y + sqrt(uGM / (r * r * r)) * uTime;
  float x = r * cos(theta);
  float z = r * sin(theta);
  float ct = cos(aOrbit.z);
  float st = sin(aOrbit.z);
  float y1 = -z * st;
  float z1 = z * ct;
  float cn = cos(aOrbit.w);
  float sn = sin(aOrbit.w);
  vec3 p = vec3(x * cn + z1 * sn, y1, -x * sn + z1 * cn);
#else
  vec3 p = aPos;
  float r = aRadius;
#endif
  vec4 clip = uViewProj * vec4(p, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(uPointScale / clip.w, 1.0, 8.0);
  float k = clamp(log(r / uRadiusRange.x) / log(uRadiusRange.y / uRadiusRange.x), 0.0, 1.0);
  vec3 warm = vec3(1.0, 0.62, 0.30);
  vec3 cool = vec3(0.36, 0.56, 1.0);
  vColor = mix(warm, cool, smoothstep(0.0, 1.0, k)) * uIntensity;
}`
}

/** 입자 조각 셰이더: 가장자리가 부드럽게 사라지는 둥근 점 (스크린 혼합으로 겹쳐 그린다) */
export const PARTICLE_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float a = max(0.0, 1.0 - dot(c, c));
  outColor = vec4(vColor * a * a, 1.0);
}`

/** 블랙홀 주변의 은은한 빛무리가 나가는 반지름 배율 (구 반지름의 몇 배까지) */
export const HOLE_HALO = 1.35

/**
 * 블랙홀 정점 셰이더: 화면 속 중심 둘레를 덮는 사각형 하나(정점 4개). 구의 반지름을 투영한 만큼 + 빛무리 몫을 더 키운다.
 * 사각형 깊이는 중심의 깊이로 정해서, 중심보다 뒤에 있는 입자는 구에 가려진다.
 */
export const HOLE_VERTEX = `#version 300 es
precision highp float;
uniform mat4 uViewProj;
uniform float uHoleRadius;
uniform float uFocal;  // 1 / tan(세로 시야각 / 2)
uniform float uAspect; // 가로 ÷ 세로
out vec2 vLocal;
flat out float vDepth;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec4 c = uViewProj * vec4(0.0, 0.0, 0.0, 1.0);
  float ry = uHoleRadius * uFocal / c.w;
  vec2 ndc = c.xy / c.w + corner * vec2(ry / uAspect, ry) * ${glsl(HOLE_HALO)};
  vLocal = corner * ${glsl(HOLE_HALO)};
  vDepth = c.z / c.w * 0.5 + 0.5;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`

/** 블랙홀 조각 셰이더: 안쪽은 새까만 원(알파 1), 바깥은 따뜻한 빛무리(알파 0 으로 더해짐). 곱해진 알파 혼합으로 한 번에 그린다 */
export const HOLE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vLocal;
flat in float vDepth;
out vec4 outColor;
void main() {
  float d = length(vLocal);
  if (d >= ${glsl(HOLE_HALO)}) discard;
  gl_FragDepth = vDepth;
  if (d < 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float g = 1.0 - (d - 1.0) / ${glsl(HOLE_HALO - 1)};
  outColor = vec4(vec3(1.0, 0.6, 0.3) * g * g * 0.22, 0.0);
}`

export { HOLE_RADIUS }
