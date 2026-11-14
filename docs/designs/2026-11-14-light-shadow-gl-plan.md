# 빛과 그림자 WebGL 이식 구현 계획

> **실행자에게:** 작업은 `- [ ]` 체크박스 순서대로 한다. 순수 계산은 테스트를 먼저 쓰고 실패를 확인한 뒤 구현한다(TDD). 셰이더·화면은 Node 에서 못 돌려서 브라우저에서 확인한다.

**목표:** 빛과 그림자(v0.5.0)를 WebGL 로도 그리고, 한 화면에서 Canvas 2D 와 전환하며 성능(실시간 수치, 벤치마크)과 화면 차이를 비교한다.

**구조:** 광원마다 "광원 점 51개에서 픽셀까지의 선분이 벽에 막히는지"를 픽셀 셰이더가 직접 검사해 광원별 텍스처에 그리고(입력이 바뀐 광원만 다시), 한 번 더 그리는 합성 셰이더가 빛을 더해 격자 바닥에 곱하고 벽·미리보기·구체를 얹는다. 같은 알고리즘의 CPU 판(`shadowFraction`)을 Node 로 검증한다. 상호작용 코드는 기존 실험에서 복사하고 충돌·따라가기·기하·광원·기본 벽·Canvas 2D 그리기는 `@/experiments/light-shadow/...` 에서 가져다 쓴다.

**기술:** React 19 + TS, WebGL2(`#version 300 es`), Canvas 2D, Node 가 TS 를 직접 실행하는 `verify.ts`(테스트 도구 없음).

**설계:** [2026-11-14-light-shadow-gl-design.md](2026-11-14-light-shadow-gl-design.md)

> **구현 후 바뀐 점:** 작업을 끝낸 뒤 사용자가 "실험 간의 자원 공유는 하지 않는다"고 해서, 아래의 `@/experiments/light-shadow/...` 가져오기와 기존 `render.ts` 상수 `export` 는 **적용하지 않았다.** 필요한 파일(`geometry`, `visibility`, `collision`, `follow`, `lights`, `walls`, `render`)을 `light-shadow-gl` 폴더로 복사해 쓰고, 기존 `light-shadow` 는 한 줄도 바뀌지 않았다. `verify.ts` 도 기존 검사를 복사한 앞부분 + 이 실험의 검사로 합쳤다(44개). 이후 실험 제목도 `빛과 그림자 (WebGL)` 에서 `빛과 그림자` 로 바뀌었고(기존 실험은 `빛과 그림자 테스트`, 홈에서 숨김) 이후 폴더 이름도 바뀌었다: `light-shadow-gl` → `light-shadow`, 기존 `light-shadow` → `light-shadow-test`(스크립트도 `verify:light-shadow` / `verify:light-shadow-test`). 계획 본문은 당시 기록이라 그대로 둔다.

## 전체 조건

- 브랜치 `feature/light-shadow-gl`(develop 에서, 만들어 둠). **커밋은 사용자가 요청할 때만** 한다(그래서 계획에 커밋 단계가 없다). 커밋 메시지는 한글, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- 순수 계산 파일(`gl-data.ts`, `bench.ts`, `verify.ts`)은 `@/` 대신 `./x.ts` 로 import 하고, 기존 실험의 순수 파일은 `../light-shadow/x.ts` 로 가져온다. 화면 파일(`gl-renderer.ts`, `index.tsx`)은 `@/experiments/...`.
- 기존 `light-shadow` 는 **`render.ts` 의 상수에 `export` 만 붙인다**(AMBIENT, MID_BRIGHTNESS, FLOOR, GRID_COLOR, GRID_SIZE, WALL_COLOR, WALL_WIDTH, DRAG_COLOR, DRAG_FULL_COLOR). 그 밖은 바꾸지 않는다.
- 셰이더 색은 위 상수 문자열(`'rgb(...)'`, `'rgba(...)'`)을 읽어서 만든다(숫자를 따로 적지 않는다). 광원 크기가 있으면 광원 결과 텍스처는 `lightLayerScale` 로 절반 해상도.
- 셰이더는 `#version 300 es`, `precision highp float`. 큰 삼각형(`gl_VertexID`)으로 화면을 덮는다(`webgl-triangle` 과 같은 방식). 정리할 때 `loseContext()` 를 부르지 않고 만든 리소스만 해제한다.
- 벽은 최대 `MAX_WALLS`(20). 벽·광원 입력이 같으면 광원 텍스처를 다시 안 그린다(캐시 키는 기존 `render.ts` 와 같은 항목).
- 검증: `npm run verify:light-shadow-gl`(새 검사 모두 통과), 마지막에 `npm run check`(기존 `verify:light-shadow` 34개 포함).

## 검토 포인트 (테스트가 놓치기 쉬운 것)

1. **광원 크기 0 ↔ 양수**로 바꾸면 광원 텍스처 해상도가 바뀐다. 모두 다시 만들고 다시 그려져야 한다 → 작업 3·5.
2. **DPR ≠ 1 이거나 창 크기가 바뀔 때**(숨은 캔버스 포함) 두 캔버스 크기가 같고 텍스처·좌표 비율이 맞아야 한다 → 작업 3·4·5.
3. **광원을 끄거나 추가·제거**해도 이전 텍스처가 화면에 남지 않아야 한다(꺼진 광원·없는 광원은 검은 텍스처) → 작업 3·5.
4. **벽이 0개이거나 20개로 가득**일 때 유니폼의 빈 칸이 아무것도 막지 않아야 한다 → 작업 1·5.
5. **renderer 를 오가고 StrictMode 로 다시 마운트**해도 컨텍스트·텍스처가 새지 않고, 벤치마크 도중에는 입력·전환이 막혀야 한다 → 작업 3·4·5.
6. **컨텍스트가 끊기면** Canvas 2D 로 돌아가고 알려야 한다 → 작업 4·5.

## 파일

- 새로: `src/experiments/light-shadow-gl/` 의 `meta.ts`, `gl-data.ts`, `bench.ts`, `gl-shaders.ts`, `gl-renderer.ts`, `index.tsx`, `LightShadowGl.module.css`, `verify.ts`
- 수정: `src/experiments/light-shadow/render.ts`(상수 `export`), `package.json`, `docs/conventions.md`, `docs/branching.md`, `README.md`

---

### 작업 1: 순수 계산 (`gl-data.ts`, `bench.ts`) + 검증 + 스크립트

**파일:** 새로 `gl-data.ts`, `bench.ts`, `verify.ts`, 수정 `package.json`

**인터페이스 (이후 작업이 씀):**

```ts
// gl-data.ts — 셰이더가 하는 일을 그대로 옮긴 CPU 판
export const SEGMENT_SLOTS = MAX_WALLS // 20 (../light-shadow/geometry.ts)
/** 칸당 [ax, ay, bx, by]. 길이 SEGMENT_SLOTS × 4. 남는 칸은 0 (길이 0 선분 = 아무것도 안 막음). 20개를 넘는 벽은 무시 */
export function packSegments(walls: readonly Segment[]): Float32Array
/** 선분 from→to 가 벽을 가로지르는지. 외적으로 구한 두 매개변수가 t ∈ (0,1)(from~to 안), u ∈ [0,1](벽 안). 평행·길이 0 은 false */
export function segmentBlocks(from: Point, to: Point, wall: Segment): boolean
/** 픽셀 p 에 어느 광원 점에서 막힘없이 닿는지의 비율 (0~1). samples 가 비면 0 */
export function shadowFraction(
  p: Point,
  samples: readonly Point[],
  walls: readonly Segment[],
): number

// bench.ts
export interface FrameStats {
  frames: number
  mean: number
  max: number
} // ms
export function summarize(times: readonly number[]): FrameStats // 빈 목록은 모두 0
/** 벤치마크 frame 번째 프레임의 흰 빛 위치: 화면 가운데 둘레를 도는 원 위. 프레임마다 4px 이상 움직임 */
export function benchLightPosition(frame: number, bounds: Bounds): Point
export interface ImageDiff {
  meanAbsDiff: number
  maxDiff: number
  bigRatio: number
}
/** 같은 크기의 RGBA 두 장의 차이: 채널 절대차 평균(0~255), 최댓값, 한 채널이라도 threshold 를 넘는 픽셀의 비율. 알파 채널은 비교하지 않는다. 크기가 다르면 throw */
export function compareImages(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  threshold: number,
): ImageDiff
```

- [ ] **1-1 실패하는 검사 쓰기** (`verify.ts`): 기존 `light-shadow/verify.ts` 앞부분의 `check/assert/equal/near/report` 도구를 복사하고(둘 다 모듈 최상위에서 바로 실행되므로 import 하지 않는다), 아래 검사를 쓴다. 임의 입력은 고정 난수(`mulberry32`)로 만든다.
  - `check('gl-data: packSegments — 칸 채우기', …)`: 길이 80. 벽 2개면 처음 8칸이 `[ax,ay,bx,by,…]` 순서대로이고 나머지는 모두 0. 벽 0개면 전부 0. 벽 25개를 넣어도 길이 80이고 21번째부터는 무시(앞 20개와 같음). 입력은 바뀌지 않음.
  - `check('gl-data: segmentBlocks — 기본 경우', …)`: 벽 (10,0)-(10,20) 을 (0,10)→(20,10) 이 가로지르면 true, (0,10)→(5,10) 은 false(벽 앞에서 끝남), (0,30)→(20,30) 은 false(벽 밖), 벽과 평행한 선분과 길이 0 인 벽은 false, 선분 길이 0(from=to)은 false.
  - `check('gl-data: shadowFraction — 기준 구현과 일치', …)`: 임의의 벽 0~6개·광원 점 1개·점 300가지에서 "선분이 어떤 벽과도 `segmentIntersection` 으로 안 만남 → 보임"(기존 verify 의 기준 구현과 같은 정의, 끝점·경계에 아주 가까운 경우는 `nearBoundary` 와 같은 방식으로 제외)과 `shadowFraction === 1/0` 이 일치. 광원 점 51개(`lightSamples`)에서는 점마다 기준 구현으로 센 비율과 `near(…, 1e-12)`.
  - `check('gl-data: shadowFraction — 다각형과 일치', …)`: 같은 임의 장면에서 `visibilityPolygon` 안에 점이 들면 `shadowFraction === 1`, 밖이면 0 (경계 근처 제외).
  - `check('gl-data: shadowFraction — 막힘 기본 모양', …)`: 벽이 없으면 1, 벽 뒤 점은 0, 점 51개 중 절반이 벽 한쪽에 걸리는 배치에서 반그림자(0과 1 사이), 같은 입력은 항상 같은 값, 광원 점이 0개면 0.
  - `check('bench: summarize', …)`: `[1,2,3]` → frames 3, mean 2, max 3. 빈 목록은 모두 0.
  - `check('bench: benchLightPosition', …)`: 400×300 과 1600×900 에서 프레임 0~300 모두 캔버스 안, 연속 프레임의 거리가 4px 이상, 같은 프레임은 같은 위치.
  - `check('bench: compareImages', …)`: 같은 이미지는 모두 0. 한 픽셀의 한 채널만 20 다르면 `maxDiff` 20, `bigRatio` = 1/픽셀수(threshold 16 일 때), 임계 이하 차이는 `bigRatio` 0, 알파만 다르면 모두 0, 크기가 다르면 throw.
- [ ] **1-2 실행해서 실패 확인:** `package.json` 에 `"verify:light-shadow-gl": "node src/experiments/light-shadow-gl/verify.ts"` 를 더하고 `check` 에 `npm run verify:light-shadow-gl` 를 `verify:light-shadow` 뒤에 넣는다. `gl-data.ts`/`bench.ts` 가 없거나 빈 export 인 채로 `npm run verify:light-shadow-gl` → 새 검사가 실패(import 오류만이면 빈 export 로 먼저 만들어 "함수 없음" 으로 실패하게 한다).
- [ ] **1-3 구현:** 위 시그니처대로. `segmentBlocks` 는 `(to−from) × (b−a)` 외적이 0 이면 false, 아니면 `t = (a−from)×(b−a) / 분모`, `u = (a−from)×(to−from) / 분모`. `benchLightPosition` 은 반지름 `0.25 × min(w,h)` 의 원을 프레임당 각도 `5 / 반지름`(≈5px)씩.
- [ ] **1-4 통과 확인:** `npm run verify:light-shadow-gl` → 전부 통과.
- [ ] **1-5 변이 확인:** 하나씩 망가뜨려 검사가 잡는지 본다(잡히면 되돌림): `segmentBlocks` 의 `t < 1` 을 `t <= 1.5` 로, `u >= 0` 을 `u >= 0.5` 로, `shadowFraction` 이 광원 점을 하나 빼고 세기, `packSegments` 가 21번째 이후도 쓰기, `compareImages` 가 알파도 비교.

---

### 작업 2: 메타·화면 뼈대 (실험이 목록에 뜨고 Canvas 2D 로 기존과 같게 동작)

**파일:** 새로 `meta.ts`, `index.tsx`, `LightShadowGl.module.css`

- [ ] **2-1 `meta.ts`:** `id: 7`, `title: '빛과 그림자 (WebGL)'`, `description: '같은 빛과 그림자를 Canvas 2D 와 WebGL 로 그려 전환하며 성능을 비교하는 실험'`, `tags: ['webgl', 'canvas', 'light']`, `date: '2026-11-14'` (`satisfies ExperimentMeta`).
- [ ] **2-2 `index.tsx` 를 기존 `light-shadow/index.tsx` 에서 복사:** import 의 `@/experiments/light-shadow/...` 는 그대로 쓰되 `styles` 는 새 css 모듈. 상호작용(따라가기, 벽 그리기·지우기, 광원 끌기·충돌, −/+, 기본 광원, 옵션 접기)이 기존과 똑같이 동작하게 한다. 이 시점에는 Canvas 2D(`drawScene`)만 쓴다.
- [ ] **2-3 css:** 기존 `LightShadow.module.css` 를 복사해 시작. 캔버스가 놓이는 무대의 크기 규칙(전역 `.stage` 등)을 먼저 읽어 두 캔버스를 같은 자리에 겹치는 데 쓸 규칙을 정한다(작업 4).
- [ ] **2-4 확인:** `npm run lint`, `npx tsc -b`(만들어지는 `tsconfig.tsbuildinfo` 는 이미 무시 목록). 브라우저에서 `/lab/light-shadow-gl` 이 열리고 기존 실험과 같게 동작, 콘솔 오류 없음. 목록 페이지에 실험이 뜬다.

---

### 작업 3: WebGL 렌더러 (`gl-shaders.ts`, `gl-renderer.ts`) + render.ts 상수 export

**파일:** 새로 `gl-shaders.ts`, `gl-renderer.ts`, 수정 `light-shadow/render.ts`

**인터페이스 (작업 4 가 씀):**

```ts
export interface GlScene {
  width: number
  height: number
  dpr: number // CSS px, 캔버스 px = round(CSS × dpr)
  lights: readonly LightSource[] // render.ts 의 LightSource {position, rgb, lit}. 0번이 흰 빛
  lightSize: number
  walls: readonly Segment[]
  wallsVersion: number
  wallsFull: boolean
  drag: Drag | null
}
export interface GlRenderer {
  draw(scene: GlScene): void
  finish(): void // 1픽셀을 읽어 GPU 작업이 끝나게 함 (벤치마크용)
  readPixels(): Uint8ClampedArray // 방금 그린 화면. 왼쪽 위가 원점인 RGBA (draw 직후 같은 동기 구간에서만 유효)
  readonly timerSupported: boolean
  readonly lastGpuMs: number | null // 타이머 쿼리로 읽은 가장 최근 GPU 시간(결과가 아직 없으면 직전 값)
  dispose(): void
}
export function createGlRenderer(
  canvas: HTMLCanvasElement,
  onContextLost: () => void,
): GlRenderer | null // WebGL2 불가면 null
```

- [ ] **3-1 기준 해시 기록(변경 전):** 기존 `/lab/light-shadow` 에서 광원 크기 0·20 의 캔버스 FNV 해시를 재 둔다(프레임이 정착한 뒤, 이전 세션과 같은 방식). 이후 render.ts 변경 뒤 같은 값이어야 한다.
- [ ] **3-2 `render.ts` 에 상수 `export`:** 위 전체 조건의 목록. 다른 변경 없음. 3-1 의 해시와 같은지 확인.
- [ ] **3-3 `gl-shaders.ts`:** 문자열 셰이더 세 개.
  - 정점: `webgl-triangle` 과 같은 큰 삼각형.
  - **광원 텍스처 셰이더(광원 하나)**: 유니폼 = 캔버스 픽셀 크기와 `CSS px 당 캔버스 px`(좌표 변환용), 광원 위치·색·중간 색(`midColor`)·감쇠 반지름, 광원 점 배열 `vec2[51]` 과 개수, 선분 배열 `vec4[20]`. 픽셀의 CSS 좌표 p 마다 `shadowFraction` 의 셰이더판(점마다 모든 칸의 `segmentBlocks`; 분모 0 이면 안 막힘)을 구하고, 감쇠(거리/반지름 t: t<0.35 에서 색→중간 색, 이후 중간 색→검정, t≥1 은 검정)에 곱해 출력한다.
  - **합성 셰이더**: 광원 텍스처 6장(없거나 꺼진 광원은 검은 텍스처를 바인딩. 샘플러 배열 동적 인덱싱은 안 되므로 6개를 풀어 쓴다)을 더하고 `AMBIENT` 를 더해 1 에서 자른 뒤, 격자 바닥(`FLOOR` + `GRID_COLOR` 선, 간격 `GRID_SIZE`)에 곱한다. 그 위에: 벽(둥근 끝, 굵기 `WALL_WIDTH`, 색 `WALL_COLOR` 를 벽마다 차례로 알파 합성), 그리는 중인 벽 미리보기(점선 6px/6px, 굵기 2, 색 `DRAG_COLOR`/가득 차면 `DRAG_FULL_COLOR`), 구체(기존과 같은 방사 기울기: 반지름 `orbRadius × 1.6`, 켜진 광원은 가산 합성 — 흰 빛 심지 `rgba(255,252,240)`→`(255,245,220,0.9)`→자기 색 투명, 색 광원은 흰 심지→자기 색 0.9→투명 — 꺼진 광원은 회색 원 `rgb(122,126,138)` + 테두리 `rgba(20,22,30,0.6)`)을 순서대로 얹는다. 이 식들은 `render.ts` 의 `drawScene` 마지막 부분이 정의이므로 그 코드를 읽고 맞춘다.
- [ ] **3-4 `gl-renderer.ts`:** `createGlRenderer`: `canvas.getContext('webgl2')`(없으면 null), 프로그램·큰 삼각형 VAO·검은 1×1 텍스처, 광원 6개 슬롯(텍스처 + 프레임버퍼 + 캐시 키)을 만든다. `webglcontextlost` 이벤트에 `preventDefault()` 후 `onContextLost()` 를 부른다. `draw`: 광원마다 캐시 키(위치·색·`lightSize`·`wallsVersion`·텍스처 폭·높이·`width`·`height`)가 바뀐 켜진 광원만 광원 텍스처를 다시 그린다(텍스처 크기는 `round(canvas.width × lightLayerScale(lightSize))`, 크기가 바뀌면 다시 만든다, `LINEAR` 보간). 꺼진 광원·사라진 광원은 검은 텍스처로 합성에 넘긴다. 이어 합성 셰이더로 기본 프레임버퍼에 그린다. 타이머 쿼리(`EXT_disjoint_timer_query_webgl2`)가 있으면 draw 를 감싸 결과가 준비되면 `lastGpuMs` 를 갱신(없으면 `timerSupported=false`, `lastGpuMs=null`). `dispose`: 만든 텍스처·프레임버퍼·프로그램·셰이더를 해제하고 이벤트를 제거(컨텍스트는 닫지 않음).
- [ ] **3-5 확인(작업 4 의 연결 전에 임시로):** 작업 4 에서 렌더러를 화면에 연결한 뒤 작업 5 에서 확인한다. 이 단계에서는 `npm run lint`, `npx tsc -b` 와 셰이더가 컴파일·링크되는지(콘솔에 GLSL 오류 없음)만 본다.

---

### 작업 4: 렌더러 전환·성능·벤치마크·화면 비교 (`index.tsx`, css)

**파일:** 수정 `index.tsx`, `LightShadowGl.module.css`

- [ ] **4-1 캔버스 두 장:** 같은 자리에 겹친다(`position: absolute; inset: 0` 등 작업 2 에서 정한 규칙). 보이지 않는 쪽은 `visibility: hidden`(크기 유지). 각각 `useCanvas` 로 크기를 맞춘다(둘 다 `onResize` 에서 `dirty = true`). 포인터 핸들러는 두 캔버스에 같이 달고(보이는 쪽만 받음) 상태·좌표 계산은 하나다. `renderer` 상태(`'canvas2d' | 'webgl'`, 기본 `'webgl'`)와 같은 값의 ref. 전환하면 `dirty = true`.
- [ ] **4-2 WebGL 연결:** `useEffect` 로 `createGlRenderer(glCanvas, onContextLost)` 를 만들고 정리에서 `dispose()`. 못 만들면(null) WebGL 항목을 비활성화하고 "이 브라우저는 WebGL2 를 지원하지 않아요" 를 보여 주며 `canvas2d` 로 둔다. `onContextLost` 는 `canvas2d` 로 바꾸고 "WebGL 컨텍스트가 끊겨 Canvas 2D 로 돌아왔어요" 를 보여 준다. 그리기: 활성 renderer 가 `webgl` 이면 `GlScene` 으로 `draw`, 아니면 기존 `drawScene`(Canvas 2D). 두 경로가 쓰는 `lights`/`walls` 입력은 같은 함수로 만든다.
- [ ] **4-3 전환 UI·실시간 수치:** 옵션 패널 위쪽에 `[Canvas 2D | WebGL]` 라디오(`data-testid="renderer-canvas2d"`, `renderer-webgl`). 그리기 시간(JS)은 `performance.now()` 로 draw 한 번을 재서 이동 평균(최근 30번)을 내고, FPS 는 프레임 간격으로 계산해 화면에 보여 준다(`data-testid="perf-text"`, 갱신은 0.5초에 한 번만 React 상태로 올린다 — 프레임마다 상태를 쓰지 않는다). 라벨: WebGL 은 "그리기 시간(JS 제출, GPU 시간 아님)". `timerSupported` 면 GPU 시간도, 아니면 "이 브라우저에서는 GPU 타이머를 쓸 수 없음".
- [ ] **4-4 벤치마크:** `[벤치마크]` 버튼(`data-testid="bench-run"`). 실행 중에는 모든 포인터 입력·전환·버튼을 막고("측정 중…") 끝나면 복구한다. 각 renderer 를 `canvas2d`, `webgl` 순으로, 프레임마다 `await requestAnimationFrame` 한 번 뒤: 흰 빛을 `benchLightPosition(frame, bounds)` 로 놓고 `t0` → draw → `finish()`(2D 는 `getImageData(0,0,1,1)`) → `t1`, `t1 − t0` 를 모은다. 합이 3000ms 를 넘거나 60프레임이면 그 renderer 는 끝. `summarize` 로 평균·최대·프레임 수를 표로 보여 준다(`data-testid="bench-result"`: 행마다 renderer, 평균 ms, 최대 ms, 프레임 수). 장면 요약(벽 수, 광원 수, 광원 크기, 기본 광원 켬/끔)을 표 위에 적는다. 끝나면 원래 renderer·흰 빛 위치로 되돌린다.
- [ ] **4-5 화면 비교:** `[화면 비교]` 버튼(`data-testid="compare-run"`, WebGL 을 쓸 수 있을 때만). 현재 장면을 Canvas 2D 로 그려 `getImageData`, 곧바로 WebGL 로 그려 `readPixels()` 한 뒤 `compareImages(…, 16)` 결과(평균 차이, 최대 차이, 16 넘는 픽셀 비율)를 보여 준다(`data-testid="compare-result"`). 두 캔버스 크기가 다르면 "캔버스 크기가 달라 비교할 수 없어요".
- [ ] **4-6 확인:** `npm run lint`, `npx tsc -b`, `npm run format:check`(필요하면 `prettier --write`).

---

### 작업 5: 브라우저 확인 + 문서

- [ ] **5-1 셰이더·전환:** 콘솔에 GLSL/GL 오류가 없다. 기본 벽·점광원에서 WebGL 이 Canvas 2D 와 눈으로 같다. 전환 라디오로 오가면 벽·광원·크기·기본 광원 상태가 이어지고, 숨은 캔버스가 입력을 받지 않는다(검토 포인트 5).
- [ ] **5-2 화면 비교(검토 포인트 1~4):** `[화면 비교]` 로 장면마다 결과를 적는다: ① 점광원+기본 벽 ② 번짐 30 ③ 번짐 + 색 광원 3개(그중 하나 끌어서 옮김) ④ 기본 광원 끔 ⑤ 벽 모두 지우기(0개) ⑥ 직접 벽을 20개로 채운 상태 ⑦ 광원 크기를 0→30→0 으로 바꾼 뒤 ⑧ 광원을 추가·제거·끄기·켜기한 뒤. 눈에 띄는 차이가 있으면 셰이더를 고친다(허용 기준은 첫 측정값을 보고 정해 이 문서와 설계 문서에 적는다). 창 크기를 바꾸고 `devicePixelRatio` 가 다른 상태(가능하면 브라우저 줌)에서도 한 번 본다.
- [ ] **5-3 캐시:** 벽을 추가·삭제하고 광원 크기를 바꿔도 낡은 그림이 안 남는다. 광원 3개로 같은 최종 상태를 "바로 만든 경우"와 "벽 그리기·지우기·크기 변경을 거친 경우"로 만들어 `[화면 비교]` 의 WebGL 쪽 픽셀 해시가 같은지(기존 방식의 FNV) 본다.
- [ ] **5-4 벤치마크·수치:** `[벤치마크]` 가 두 renderer 모두 끝나고 표가 뜨며 끝난 뒤 입력이 복구된다. 번짐 30 + 벽 20개 교차 배치 + 광원 3개 같은 무거운 장면에서도 끝난다. 실시간 수치가 갱신된다.
- [ ] **5-5 컨텍스트 소실·정리:** `WEBGL_lose_context` 확장(`loseContext()`)으로 컨텍스트를 끊어 보고 Canvas 2D 로 돌아가 알림이 뜨는지 본다. 페이지를 나갔다 들어오고 renderer 를 여러 번 오가도 콘솔 오류·경고가 없다.
- [ ] **5-6 기존 실험 불변:** `/lab/light-shadow` 에서 광원 0개일 때 해시가 3-1 과 같다.
- [ ] **5-7 문서:** `docs/conventions.md` 에 `## 빛과 그림자 WebGL 검증` 절(검사 내용, `npm run verify:light-shadow-gl`, 화면은 브라우저에서 확인, 설계·계획 링크), 검증 목록이 있는 `docs/branching.md`·`check` 설명에 `verify:light-shadow-gl` 추가, `README.md` 의 실험 목록에 `빛과 그림자 (WebGL)` 한 줄. 5-2 에서 정한 허용 기준을 설계 문서에 한 줄로 적는다.
- [ ] **5-8 전체 확인:** `npm run check` 전부 통과.
