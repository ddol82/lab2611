import { SAMPLE_COUNT } from '@/experiments/light-shadow/visibility'
import { SEGMENT_SLOTS } from './gl-data'

/** 끌고 있는 모양의 변을 셰이더에 넘기는 칸 수 (사각형의 네 변) */
export const DRAG_SLOTS = 4

/** 화면을 정점 3개로 덮는 큰 삼각형 (버퍼 불필요, `webgl-triangle` 과 같은 방식) */
export const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/**
 * 광원 하나의 빛을 텍스처에 그린다. 픽셀마다 광원 점 uCount 개에서 픽셀까지의 선분이 벽에 막히는지 직접 검사해
 * (`gl-data.ts` 의 `segmentBlocks` 와 같은 식) 막히지 않은 비율을 밝기로 삼고, 광원에서 멀수록 어두워지는 기울기
 * (0 → 색, 0.35 → 중간 색, 1 → 검정)를 곱한다.
 */
export const LIGHT_FRAG = `#version 300 es
precision highp float;
uniform vec2 uTarget;   // 그리는 대상(텍스처)의 픽셀 크기
uniform vec2 uCss;      // 화면 크기 (CSS px)
uniform vec2 uCenter;   // 광원 위치 (CSS px)
uniform vec3 uRgb;
uniform vec3 uMid;
uniform float uRadius;
uniform vec2 uSamples[${SAMPLE_COUNT}];
uniform int uCount;
uniform vec4 uSegs[${SEGMENT_SLOTS}];
out vec4 outColor;

bool blocked(vec2 from, vec2 to, vec4 s) {
  vec2 d = to - from;
  vec2 e = s.zw - s.xy;
  float den = d.x * e.y - d.y * e.x;
  if (den == 0.0) return false;
  vec2 w = s.xy - from;
  float t = (w.x * e.y - w.y * e.x) / den;
  float u = (w.x * d.y - w.y * d.x) / den;
  return t > 0.0 && t < 1.0 && u >= 0.0 && u <= 1.0;
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 p = vec2(fc.x / uTarget.x * uCss.x, (uTarget.y - fc.y) / uTarget.y * uCss.y);
  float t = distance(p, uCenter) / uRadius;
  if (t >= 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  int visible = 0;
  for (int i = 0; i < ${SAMPLE_COUNT}; i++) {
    if (i >= uCount) break;
    bool hit = false;
    for (int j = 0; j < ${SEGMENT_SLOTS}; j++) {
      if (blocked(uSamples[i], p, uSegs[j])) {
        hit = true;
        break;
      }
    }
    if (!hit) visible++;
  }
  float v = float(visible) / float(uCount);
  vec3 color = t < 0.35 ? mix(uRgb, uMid, t / 0.35) : mix(uMid, vec3(0.0), (t - 0.35) / 0.65);
  outColor = vec4(v * color, 1.0);
}`

/**
 * 광원 텍스처들을 더하고 남는 밝기를 더한 값을 격자 바닥에 곱한 뒤, 벽 → 그리는 중인 벽 → 구체를 얹는다.
 * `render.ts` 의 `drawScene`(Canvas 2D)이 하는 일을 같은 순서로 한다.
 */
export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
uniform vec2 uTarget;   // 캔버스 픽셀 크기
uniform vec2 uCss;      // 화면 크기 (CSS px)
uniform sampler2D uL0;
uniform sampler2D uL1;
uniform sampler2D uL2;
uniform sampler2D uL3;
uniform sampler2D uL4;
uniform sampler2D uL5;
uniform vec3 uAmbient;
uniform vec3 uFloor;
uniform vec4 uGridColor;
uniform float uGridSize;
uniform vec4 uSegs[${SEGMENT_SLOTS}];
uniform int uWallCount;
uniform vec4 uWallColor;
uniform float uWallHalf;
uniform vec4 uDragSegs[${DRAG_SLOTS}];
uniform int uDragCount;
uniform vec4 uDragColor;
uniform vec3 uOrbPos[6];   // x, y, 상태 (0 없음, 1 켜짐, 2 꺼짐)
uniform vec3 uOrbRgb[6];
uniform float uOrb;        // 구체 반지름 (CSS px)
uniform vec3 uOffFill;
uniform vec4 uOffStroke;
out vec4 outColor;

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float l2 = dot(ab, ab);
  float h = l2 == 0.0 ? 0.0 : clamp(dot(p - a, ab) / l2, 0.0, 1.0);
  return distance(p, a + ab * h);
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 css = vec2(fc.x / uTarget.x * uCss.x, (uTarget.y - fc.y) / uTarget.y * uCss.y);
  float scale = uTarget.x / uCss.x;  // CSS px 하나가 차지하는 캔버스 픽셀 수
  vec2 uv = fc / uTarget;

  vec3 light = texture(uL0, uv).rgb + texture(uL1, uv).rgb + texture(uL2, uv).rgb
             + texture(uL3, uv).rgb + texture(uL4, uv).rgb + texture(uL5, uv).rgb;
  light = min(light + uAmbient, 1.0);

  bool onLine = (css.x >= uGridSize && mod(css.x, uGridSize) < 1.0)
             || (css.y >= uGridSize && mod(css.y, uGridSize) < 1.0);
  vec3 base = onLine ? mix(uFloor, uGridColor.rgb, uGridColor.a) : uFloor;
  vec3 col = base * light;

  for (int j = 0; j < ${SEGMENT_SLOTS}; j++) {
    if (j >= uWallCount) break;
    vec4 s = uSegs[j];
    float cov = clamp((uWallHalf - segDist(css, s.xy, s.zw)) * scale + 0.5, 0.0, 1.0);
    col = mix(col, uWallColor.rgb, uWallColor.a * cov);
  }

  // 끌고 있는 모양: 변마다 처음부터 6px 선, 6px 빈칸이 이어지는 점선. 변들이 만나는 곳은 한 번만 칠한다
  float dragCov = 0.0;
  for (int j = 0; j < ${DRAG_SLOTS}; j++) {
    if (j >= uDragCount) break;
    vec4 ds = uDragSegs[j];
    vec2 dv = ds.zw - ds.xy;
    float len = length(dv);
    if (len > 0.0) {
      vec2 dir = dv / len;
      vec2 rel = css - ds.xy;
      float s = dot(rel, dir);
      float perp = abs(rel.x * dir.y - rel.y * dir.x);
      float sc = clamp(s, 0.0, len);
      float a = mod(sc, 12.0);
      float da = a <= 6.0 ? 0.0 : min(a - 6.0, 12.0 - a);
      float dist = length(vec3(perp, da, s - sc));
      dragCov = max(dragCov, clamp((1.0 - dist) * scale + 0.5, 0.0, 1.0));
    }
  }
  col = mix(col, uDragColor.rgb, uDragColor.a * dragCov);

  // 켜진 구체: 가산 합성하는 방사 기울기 (0 → 심지, 1/1.6 → 알파 0.9, 1 → 알파 0)
  float reach = uOrb * 1.6;
  for (int k = 0; k < 6; k++) {
    vec3 op = uOrbPos[k];
    if (op.z != 1.0) continue;
    float d = distance(css, op.xy) / reach;
    if (d >= 1.0) continue;
    vec3 core = k == 0 ? vec3(255.0, 252.0, 240.0) / 255.0 : vec3(1.0);
    vec3 mid = k == 0 ? vec3(255.0, 245.0, 220.0) / 255.0 : uOrbRgb[k];
    vec3 c;
    float al;
    if (d <= 0.625) {
      float f = d / 0.625;
      c = mix(core, mid, f);
      al = mix(1.0, 0.9, f);
    } else {
      float f = (d - 0.625) / 0.375;
      c = mix(mid, uOrbRgb[k], f);
      al = mix(0.9, 0.0, f);
    }
    col += c * al;
  }
  col = min(col, 1.0);

  // 꺼진 구체: 빛을 내지 않는 회색 원과 테두리
  for (int k = 0; k < 6; k++) {
    vec3 op = uOrbPos[k];
    if (op.z != 2.0) continue;
    float d = distance(css, op.xy);
    col = mix(col, uOffFill, clamp((uOrb - d) * scale + 0.5, 0.0, 1.0));
    float ring = clamp((0.75 - abs(d - uOrb)) * scale + 0.5, 0.0, 1.0);
    col = mix(col, uOffStroke.rgb, uOffStroke.a * ring);
  }

  outColor = vec4(col, 1.0);
}`
