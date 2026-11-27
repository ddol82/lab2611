import {
  CORE_CENTER_COLOR,
  CORE_COLOR_RADIUS,
  CORE_EDGE_COLOR,
  CORE_FADE_START,
  CORE_FALLOFF,
  CORE_RADIUS,
  CORE_SCALE,
  CORE_STRENGTH,
} from './core.ts'
import {
  DARK_FEATHER_START,
  FADE_INNER,
  FADE_OUTER,
  HOLE_DARKNESS,
  HOLE_GLOW,
  HOLE_HALO,
  holeQuadExtent,
} from './hole.ts'
import { LENS_EINSTEIN, MAX_MAGNIFICATION } from './lens.ts'
import type { UpdateMode } from './metrics.ts'
import { GALAXY_INNER_RADIUS, SPIRAL_TILT_LIMIT } from './orbit.ts'

/** GLSL 의 실수 글자 (`10` 이 아니라 `10.000000`) */
const glsl = (x: number) => x.toFixed(6)

/**
 * 입자 정점 셰이더. 두 방식이 한 소스를 나눠 쓴다:
 * - GPU 갱신(`GPU_UPDATE`): 궤도 요소(반지름, 시작 각도, 기울기, 노드)만 받고, 시간 uniform 으로 위치를 이 셰이더에서 계산한다.
 *   식은 `orbit.ts` 의 `orbitPosition` 과 같다(원 궤도와 나선 은하의 타원 궤도. 바꾸면 같이 바꾼다).
 * - CPU 갱신: JS 가 계산해서 올린 위치(`aPos`)와 색·안쪽 흐림을 정할 반지름(`aRadius`)을 받는다.
 * 점 크기는 거리에 반비례하고(원근), 색은 안쪽 따뜻한 색에서 바깥쪽 푸른 색으로 간다.
 * 중심 빛이 있는 프리셋(`uInnerFade`)에서는 가장 안쪽 궤도 둘레의 입자를 서서히 어둡게 한다.
 * 블랙홀 뒤쪽 입자는 화면에서 블랙홀 가까울수록 서서히 어두워진다(깊이 버퍼로 칼같이 자르지 않아서 블랙홀 가장자리가 흐리다).
 * 중력 렌즈를 켜면(`uLens`) 블랙홀 뒤쪽 입자를 인스턴스 둘로 그린다: 0번은 바깥으로 밀린 주 상, 1번은 반대편 안쪽의 부 상.
 * 식은 `lens.ts` 의 `lensImages` 와 같다(바꾸면 같이 바꾼다).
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
uniform vec4 uHole;        // 블랙홀의 화면 속 자리: 중심 x, y, 깊이 w, 세로 반지름
uniform float uAspect;     // 캔버스 가로 ÷ 세로
uniform float uHoleRadius; // 블랙홀 반지름(월드): 앞뒤를 가르는 깊이 구간의 폭
uniform float uLens;       // 1 이면 중력 렌즈 켬(인스턴스 둘), 0 이면 끔
uniform float uSpiral;     // 1 이면 나선 은하(원반 입자가 타원 궤도), 0 이면 모두 원 궤도
uniform vec2 uShape;       // 나선 모양: 타원 정도, 비틀림
uniform float uPatternSpeed; // 나선팔이 통째로 도는 속도
uniform vec3 uInnerFade;   // 중심 빛이 있을 때 안쪽 입자 흐림: 시작 반지름, 끝 반지름, 바닥 밝기(1 이면 흐림 없음)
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
  float omega = sqrt(uGM / (r * r * r));
  float cn = cos(aOrbit.w);
  float sn = sin(aOrbit.w);
  float x;
  float z;
  if (uSpiral > 0.5 && abs(aOrbit.z) <= ${glsl(SPIRAL_TILT_LIMIT)}) {
    float phase = aOrbit.y + (omega - uPatternSpeed) * uTime;
    float along = r * cos(phase);
    float across = r * (1.0 - uShape.x) * sin(phase);
    float axis = uShape.y * log(r / ${glsl(GALAXY_INNER_RADIUS)}) + uPatternSpeed * uTime;
    float planeX = along * cos(axis) - across * sin(axis);
    float planeZ = along * sin(axis) + across * cos(axis);
    // 아래의 노드 회전이 긴 축의 방향을 흩뜨리지 않게 미리 반대로 돌려 둔다
    x = planeX * cn - planeZ * sn;
    z = planeX * sn + planeZ * cn;
  } else {
    float theta = aOrbit.y + omega * uTime;
    x = r * cos(theta);
    z = r * sin(theta);
  }
  float ct = cos(aOrbit.z);
  float st = sin(aOrbit.z);
  float y1 = -z * st;
  float z1 = z * ct;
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
  // 블랙홀 기준 화면 속 위치(블랙홀 반지름 단위)와, 블랙홀 뒤쪽인 정도(깊이로 앞뒤를 가르되 경계 둘레는 서서히)
  vec2 ndc = clip.xy / clip.w;
  vec2 rel = vec2((ndc.x - uHole.x) * uAspect, ndc.y - uHole.y) / uHole.w;
  float behind = smoothstep(uHole.z - uHoleRadius, uHole.z + uHoleRadius, clip.w);
  float weight = 1.0;
  if (uLens > 0.5) {
    // 중력 렌즈(점 질량): 주 상(인스턴스 0)은 바깥으로, 부 상(인스턴스 1)은 반대편 안쪽에 맺힌다. 뒤쪽일수록 효과가 크고 앞쪽 입자는 그대로다
    float beta = length(rel);
    vec2 dir = beta > 1e-6 ? rel / beta : vec2(1.0, 0.0);
    float einstein = ${glsl(LENS_EINSTEIN)};
    float root = sqrt(beta * beta + 4.0 * einstein * einstein);
    float u = max(beta / einstein, 1e-6);
    float base = (u * u + 2.0) / (2.0 * u * sqrt(u * u + 4.0));
    bool second = gl_InstanceID == 1;
    float theta = second ? (beta - root) * 0.5 : (beta + root) * 0.5;
    float magnification = second ? clamp(base - 0.5, 0.0, ${glsl(MAX_MAGNIFICATION)}) : min(base + 0.5, ${glsl(MAX_MAGNIFICATION)});
    rel = mix(rel, dir * theta, behind);
    weight = second ? behind * magnification : mix(1.0, magnification, behind);
    gl_Position = vec4((uHole.xy + vec2(rel.x / uAspect, rel.y) * uHole.w) * clip.w, clip.z, clip.w);
  }
  // 블랙홀에 가려지는 정도: 화면에서 구 가까이 있는 뒤쪽 입자일수록 어둡게 한다(깊이 버퍼의 칼 같은 가림 대신 이렇게 해서 블랙홀 가장자리가 흐리다)
  float cover = 1.0 - smoothstep(${glsl(FADE_INNER)}, ${glsl(FADE_OUTER)}, length(rel));
  // 중심 공동의 테두리가 보이지 않게 안쪽 입자를 서서히 어둡게 한다(core.ts 의 softenedBrightness 와 같은 식)
  float soft = mix(uInnerFade.z, 1.0, smoothstep(uInnerFade.x, uInnerFade.y, r));
  vColor = mix(warm, cool, smoothstep(0.0, 1.0, k)) * uIntensity * weight * soft * (1.0 - behind * cover);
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

/** 화면 옮기기 정점 셰이더: 화면 전체를 덮는 삼각형 하나(정점 3개) */
export const COPY_VERTEX = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

/** 화면 옮기기 조각 셰이더: 16비트 버퍼에 그린 그림을 화소 그대로 화면에 옮긴다(크기가 같아서 보간하지 않는다) */
export const COPY_FRAGMENT = `#version 300 es
precision highp float;
uniform highp sampler2D uImage;
out vec4 outColor;
void main() {
  outColor = vec4(texelFetch(uImage, ivec2(gl_FragCoord.xy), 0).rgb, 1.0);
}`

/**
 * 블랙홀 정점 셰이더: 화면 속 중심 둘레를 덮는 사각형 하나(정점 4개). 구의 반지름을 투영한 만큼 + 빛무리 몫을 더 키운다.
 * 블랙홀의 화면 속 자리(`uHole`)는 JS 가 프레임마다 `holeScreen` 으로 구해서 넘긴다.
 */
export const HOLE_VERTEX = `#version 300 es
precision highp float;
uniform vec4 uHole;    // 중심 x, y, 깊이 w, 세로 반지름
uniform float uAspect; // 가로 ÷ 세로
out vec2 vLocal;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec2 ndc = uHole.xy + corner * vec2(uHole.w / uAspect, uHole.w) * ${glsl(holeQuadExtent(HOLE_GLOW))};
  vLocal = corner * ${glsl(holeQuadExtent(HOLE_GLOW))};
  gl_Position = vec4(ndc, 0.0, 1.0);
}`

/**
 * 블랙홀 조각 셰이더: 곱해진 알파 혼합으로 한 번에 그린다.
 * - 어둡게 하기(알파): 중심이 가장 어둡고(`HOLE_DARKNESS`) 가장자리로 갈수록 서서히 옅어져서 경계가 칼처럼 선명하지 않다. 새까맣게 칠하지 않는다.
 * - 빛무리(색, 알파 0 이라 더해짐): 구 가장자리 둘레에 따뜻한 띠가 안팎으로 부드럽게 번진다.
 */
export const HOLE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vLocal;
out vec4 outColor;
void main() {
  float d = length(vLocal);
  if (d >= ${glsl(holeQuadExtent(HOLE_GLOW))}) discard;
  float dark = (1.0 - smoothstep(${glsl(DARK_FEATHER_START)}, 1.0, d)) * ${glsl(HOLE_DARKNESS)};
  float ring = smoothstep(0.7, 1.0, d) * (1.0 - smoothstep(1.0, ${glsl(HOLE_HALO)}, d));
  outColor = vec4(vec3(1.0, 0.6, 0.3) * ring * ${glsl(HOLE_GLOW)}, dark);
}`

/**
 * 중심 빛 정점 셰이더: 블랙홀과 같은 자리에, 중심 빛 반지름(`CORE_RADIUS`)을 투영한 크기의 사각형 하나(정점 4개).
 * 화면 속 자리(`uCore`)는 JS 가 프레임마다 `holeScreen(…, CORE_RADIUS, …)` 로 구해서 넘긴다.
 */
export const CORE_VERTEX = `#version 300 es
precision highp float;
uniform vec4 uCore;    // 중심 x, y, 깊이 w, 세로 반지름
uniform float uAspect; // 가로 ÷ 세로
out vec2 vLocal;       // 중심 빛 반지름을 1 로 한 자리
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vLocal = corner;
  gl_Position = vec4(uCore.xy + corner * vec2(uCore.w / uAspect, uCore.w), 0.0, 1.0);
}`

/** 중심 빛 조각 셰이더: 밝기는 `core.ts` 의 `coreIntensity` 와 같은 식(바꾸면 같이 바꾼다). 스크린 혼합으로 겹쳐 그린다 */
export const CORE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vLocal;
out vec4 outColor;
void main() {
  float d = length(vLocal);
  if (d >= 1.0) discard;
  float r = d * ${glsl(CORE_RADIUS)};
  float fade = 1.0 - smoothstep(${glsl(CORE_FADE_START)}, 1.0, d);
  float light = ${glsl(CORE_STRENGTH)} * exp(-pow(r / ${glsl(CORE_SCALE)}, ${glsl(CORE_FALLOFF)})) * fade;
  vec3 center = vec3(${CORE_CENTER_COLOR.map(glsl).join(', ')});
  vec3 edge = vec3(${CORE_EDGE_COLOR.map(glsl).join(', ')});
  vec3 color = mix(center, edge, smoothstep(0.0, ${glsl(CORE_COLOR_RADIUS)}, r));
  outColor = vec4(color * light, 1.0);
}`
