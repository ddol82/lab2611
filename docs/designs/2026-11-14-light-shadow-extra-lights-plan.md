# 빛과 그림자: 추가 광원 구현 계획

> **실행자에게:** 작업은 `- [ ]` 체크박스 순서대로 한다. 테스트를 먼저 쓰고 실패를 확인한 뒤 구현한다(TDD).

**목표:** 마우스를 따라다니는 흰 빛은 그대로 두고, 추가 광원을 0~5개 놓고(추가/제거) 직접 옮길 수 있게 한다.

**구조:** 광원마다 지금의 가시 영역·부드러운 그림자 계산을 따로 해서 광원별 빛 레이어에 그리고, 레이어를 더해(`lighter`) 기존처럼 바닥에 곱한다. 광원별 레이어는 입력(위치·벽·크기)이 안 바뀌면 다시 그리지 않는다. 순수 계산(`lights.ts`)은 `verify.ts` 로 검증하고, 화면은 브라우저에서 확인한다.

**기술:** React 19 + TS, Canvas 2D, Node 가 TS 를 직접 실행하는 `verify.ts`(테스트 도구 없음).

**설계:** [2026-11-14-light-shadow-extra-lights-design.md](2026-11-14-light-shadow-extra-lights-design.md)

## 전체 조건

- 브랜치 `feature/extra-lights`(develop 에서). **커밋은 사용자가 "커밋하자"고 할 때만** 한다(그래서 계획에 커밋 단계가 없다). 커밋 메시지는 한글, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- 순수 계산 파일(`lights.ts` 등)은 `@/` 대신 `./x.ts` 로 import 한다. 화면 파일(`render.ts`, `index.tsx`)은 지금처럼 `@/experiments/light-shadow/x`.
- `MAX_EXTRA_LIGHTS = 5`, 기본 0개. 광원 크기·빛 반경(`0.45 × 대각선`)은 흰 빛과 공유. 광원 표본 점은 광원마다 51개(`SAMPLE_COUNT`) 그대로.
- 추가 광원 색은 `'r, g, b'` 문자열. 흰 빛(`LIGHT_RGB = '255, 236, 200'`)은 바꾸지 않는다.
- 검증: `npm run verify:light-shadow`(기존 28개 + 새 검사 모두 통과), 마지막에 `npm run check`.

## 검토 포인트 (테스트가 놓치기 쉬운 것)

1. **광원 0개**일 때 화면이 develop 과 똑같아야 한다 → 작업 2 에서 픽셀 해시로 비교.
2. **벽이 바뀌면**(드래그로 추가, 클릭으로 삭제, [모두 지우기], [기본 벽으로]) 모든 광원 레이어가 다시 그려져야 한다 → 캐시 키에 벽 버전 → 작업 3.
3. **광원 크기를 바꾸면**(특히 0 ↔ 양수에서 레이어 해상도가 바뀜) 모든 레이어가 다시 그려져야 한다 → 작업 3.
4. **구체를 잡은 채** 포인터를 놓거나(`up`), 취소되거나(`cancel`), 캔버스 밖에서 놓아도 잡기가 풀려야 하고, 잡고 있는 사이 흰 빛은 제자리여야 한다. 광원이 제거돼 인덱스가 없어져도 오류가 없어야 한다 → 작업 4.
5. **광원 위에서 누르면 벽이 시작되지 않고**, 5개가 가득 차면 [광원 추가]가 눌리지 않으며 0개면 [광원 제거]가 눌리지 않는다 → 작업 3·4.

## 파일

- 새로: `src/experiments/light-shadow/lights.ts`
- 수정: `render.ts`, `index.tsx`, `LightShadow.module.css`(필요하면), `verify.ts`, `meta.ts`(설명), `docs/conventions.md`

---

### 작업 1: `lights.ts` (순수 계산) + 검증

**파일:** 새로 `lights.ts`, 수정 `verify.ts`

**인터페이스 (이후 작업이 씀):**

```ts
export interface ExtraLight {
  position: Point
  target: Point
}
export const MAX_EXTRA_LIGHTS = 5
export const GRAB_MARGIN = 4 // 잡는 범위 = orbRadius(lightSize) + GRAB_MARGIN
export const EXTRA_LIGHT_COLORS: readonly string[] // 길이 5, 'r, g, b' (주황·초록·청록·보라·분홍), 서로 다름
export function extraLightSpot(index: number, bounds: Bounds): Point // 비율 자리 × 캔버스 크기
export function addLight(lights: readonly ExtraLight[], bounds: Bounds): ExtraLight[] // 5개면 같은 내용 복사본
export function removeLight(lights: readonly ExtraLight[]): ExtraLight[] // 마지막 것 제거, 0개면 빈 배열
export function pickLight(
  point: Point,
  lights: readonly ExtraLight[],
  lightSize: number,
): number | null
```

자리 비율(제 결정): `(0.45,0.3) (0.88,0.3) (0.55,0.8) (0.9,0.62) (0.38,0.85)` — 처음에 왼쪽 위 `(0.12,0.22)` 로 했다가 컨트롤 패널 밑이라 마우스로 못 잡아서 바꿈. 새 광원의 `position` 과 `target` 은 둘 다 그 자리.

- [ ] **1-1 실패하는 검사 쓰기** (`verify.ts` 끝, `report()` 앞에 `// ---- 추가 광원 ----`):
  - `check('lights: 정해진 자리와 색', …)`: 색 5개이고 서로 다르며 각각 `'숫자, 숫자, 숫자'` 모양. 400×300·1600×900·1024×700 에서 `extraLightSpot(0..4)` 가 캔버스 안이고 서로 다르며, `defaultWalls` 의 모든 벽에서 `orbRadius(0) + WALL_HALF_THICKNESS` 이상 떨어져 있음(처음부터 벽에 밀리지 않게).
  - `check('lights: 추가는 5개까지, 제거는 마지막 것부터', …)`: 0개에서 5번 추가하면 5개이고 i번째가 `extraLightSpot(i)` 이며 `position`·`target` 이 같음. 6번째는 개수가 안 늘고 내용도 그대로. 제거를 5번 하면 마지막부터 사라져 `position` 순서가 역순으로 줄고, 0개에서 제거해도 빈 배열. 원래 배열은 바뀌지 않음(불변).
  - `check('lights: 구체 고르기', …)`: 광원 없으면 `null`. 구체 반지름 안은 그 번호, `orbRadius(lightSize) + 4` 경계(포함)는 잡히고 그보다 멀면 `null`. 광원 크기 40 이면 잡는 범위도 `40 + 4`. 두 구체가 겹치면 포인터에 더 가까운 쪽, 같은 거리면 앞 번호.
- [ ] **1-2 실행해서 실패 확인:** `npm run verify:light-shadow` → 새 검사 3개가 `lights.ts` 가 없어 실패(import 오류 포함 실패면 `lights.ts` 를 빈 export 로 먼저 만들어 "함수 없음" 으로 실패하게 한다).
- [ ] **1-3 구현:** `lights.ts` 를 위 시그니처대로 쓴다. `pickLight` 는 거리 ≤ 범위인 광원 중 가장 가까운 것(같으면 앞 번호), `addLight`/`removeLight` 는 새 배열을 만든다.
- [ ] **1-4 통과 확인:** `npm run verify:light-shadow` → 전부 통과.
- [ ] **1-5 변이 확인:** 하나씩 망가뜨려 검사가 잡는지 본다(잡히면 되돌림): `GRAB_MARGIN` 을 0 으로, `pickLight` 의 `<` 를 `<=` 로(같은 거리 앞 번호), `addLight` 의 5개 제한 제거, `removeLight` 가 첫 번째를 제거.

---

### 작업 2: 광원 여러 개를 합성하는 렌더링 (화면은 그대로)

**파일:** 수정 `render.ts`, `index.tsx`

**인터페이스:**

```ts
// render.ts
export interface LightSource {
  position: Point
  rgb: string
} // rgb: 'r, g, b'
export interface LightLayers {
  composite: HTMLCanvasElement
  each: HTMLCanvasElement[]
  keys: string[]
}
export function createLightLayers(): LightLayers
// Scene 변경: `lightLayer` → `layers: LightLayers`, `light: Point` → `lights: readonly LightSource[]`(0번이 흰 빛), `wallsVersion: number` 추가
```

`drawScene` 이 광원 수만큼 `each[i]` 를 만들고(없으면 생성, 크기는 `lightLayerScale` 적용해 `ctx.canvas` 와 맞춤), 키 `위치·광원 크기·벽 버전·레이어 해상도`가 지난번과 같으면 그 레이어는 다시 그리지 않는다. 나머지 단계: `composite` 를 검게 채우고 `each[i]` 를 `lighter` 로 더한 뒤 `AMBIENT` 를 `lighter` 로 더함 → 바닥에 `multiply`(지금과 같음). 광원 레이어 하나는 지금 `paintLight` 에서 **광원 점마다 정수 밝기 더하기 → 기울기 한 번 곱하기**까지만(남는 밝기는 합성 단계에서 한 번). 기울기 색 정지점은 `rgb` 에서 만든다(0: rgb, 0.35: 약 55%, 1: 검정; 흰 빛은 지금 값 `140, 130, 110` 을 그대로 쓴다). 구체 그리기는 광원마다(흰 빛은 지금 그대로, 추가 광원은 같은 모양에 자기 `rgb`). 레이어 개수가 줄면 남는 레이어는 버린다.

- [ ] **2-1 기준 픽셀 해시 기록(코드를 고치기 전):** `preview_start` 로 개발 서버를 열고 `/lab/light-shadow` 에서 광원 크기 0 과 20 각각, 포인터를 (300,200) 에 두고 몇 프레임 돌린 뒤 화면 캔버스 픽셀의 해시(`getImageData` → 간단한 32비트 해시)를 기록해 둔다. 캔버스 크기도 같이 적는다(크기가 다르면 해시를 비교할 수 없다).
- [ ] **2-2 구현:** `render.ts` 를 위대로 바꾸고, `index.tsx` 는 광원 목록으로 `[{ position: light.current, rgb: '255, 236, 200' }]` 하나만 넘기고 `layers`(ref 로 보관, `createLightLayers()`), `wallsVersion`(ref, `setWalls` 에서 +1)을 넘긴다. 지금의 `lightLayer`·레이어 크기 맞추기 코드는 `drawScene` 으로 옮긴다.
- [ ] **2-3 확인:** `npm run build`(타입 오류 없음). 같은 조건(2-1)의 해시가 **같음**. 안 같으면 합성 단계의 반올림·그리는 순서를 고친다.

---

### 작업 3: 추가·제거 (단계 1: 정해진 자리)

**파일:** 수정 `index.tsx`, `LightShadow.module.css`(필요하면)

**소비:** `lights.ts` 의 `addLight`/`removeLight`/`MAX_EXTRA_LIGHTS`/`EXTRA_LIGHT_COLORS`, 작업 2 의 `Scene`.

- [ ] **3-1 구현:**
  - `extras = useRef<ExtraLight[]>([])`, `lightCount` state(표시용). `[광원 추가]`(`data-testid="light-add"`)는 `addLight(extras.current, sizeRef.current)`, `[광원 제거]`(`light-remove`)는 `removeLight`. 5개면 추가 버튼, 0개면 제거 버튼 `disabled`. 표시 `광원 {n} / {MAX_EXTRA_LIGHTS}`(`data-testid="light-count"`, 벽 개수 표시와 같은 모양, 5개면 `(가득 참)` 과 빨간색은 쓰지 않는다 — 광원은 가득 차도 오류가 아니므로 그냥 숫자만).
  - 프레임 루프: 광원마다 `goal = approach(position, target, dt)`, `moved = moveOrb(position, goal, lightSize, walls, bounds)`, 0.000001px 넘게 움직이면 반영하고 `dirty = true`. 새 광원이 벽 위여도 첫 프레임에 `moveOrb` 의 `pushOut` 이 밀어낸다.
  - `drawScene` 에 `lights = [흰 빛, ...extras.map((e, i) => ({ position: e.position, rgb: EXTRA_LIGHT_COLORS[i] }))]` 를 넘긴다.
  - 광원 크기·벽·추가·제거 때 `dirty = true`.
- [ ] **3-2 브라우저 확인(`preview_start`, 합성 PointerEvent):**
  - 처음 `광원 0 / 5`, 화면이 작업 2 와 같음, [광원 제거] 가 `disabled`.
  - [광원 추가] 1~5번: 개수가 오르고 색이 다른 구체가 정해진 자리에 하나씩 생기며 벽 그림자가 광원마다 생김. 5개에서 [광원 추가] `disabled`. 제거하면 마지막 것부터 사라짐.
  - **검토 포인트 2·3:** 광원 3개 상태에서 (a) 벽을 새로 그리면 모든 광원의 그림자가 새 벽에 맞게 바뀜, (b) [벽 모두 지우기]·[기본 벽으로]도 마찬가지, (c) 광원 크기를 0→20→0 으로 바꿔도 모든 광원의 그림자가 맞게 바뀜(옛 그림이 남지 않음).
  - 광원 0개로 돌아오면 해시가 2-1 과 같음.
  - 콘솔 오류 없음(`read_console_messages`).

---

### 작업 4: 직접 옮기기 (단계 2)

**파일:** 수정 `index.tsx`, 필요하면 `lights.ts` 는 건드리지 않음

**소비:** `pickLight(point, extras.current, lightSizeRef.current)`.

- [ ] **4-1 구현:**
  - `grab = useRef<{ index: number; offset: Point } | null>(null)`.
  - `handleDown`: 먼저 `pickLight`. 잡히면 `grab = { index, offset: 광원 위치 − 포인터 }`, 포인터 캡처(try/catch), 벽 드래그는 시작하지 않고 흰 빛 목표도 바꾸지 않음, 커서 `grabbing`. 안 잡히면 지금 동작 그대로.
  - `handleMove`: 잡고 있으면 `extras[index].target = 포인터 + offset`(흰 빛 목표와 벽 드래그 갱신은 하지 않음). 아니면 지금 동작 + 커서를 `pickLight` 가 잡히면 `grab` 아니면 빈 문자열(`e.currentTarget.style.cursor`).
  - `handleUp`/`handleCancel`: 잡고 있으면 `grab = null` 하고 끝(벽 만들기 안 함). 광원 제거로 `index` 가 `extras` 길이 밖이면 아무것도 하지 않고 풀기만.
  - `removeLight` 를 눌렀을 때도 `grab` 이 가리키는 `index` 가 범위 밖이면 풀기.
- [ ] **4-2 브라우저 확인:**
  - 광원 1개를 포인터로 눌러 이동·놓기: 그 자리에 머물고 그림자가 따라 움직임, 벽·가장자리에 막힘(벽 건너편으로 끌어도 벽 앞에서 멈춤), 놓은 뒤 흰 빛은 다시 마우스를 따라다님. **검토 포인트 4:** 잡고 있는 동안 흰 빛 제자리. `pointerup` 을 캔버스 밖에서 보내도(`pointercancel` 도) 잡기가 풀림. 광원 3개 중 2번째를 잡은 채 [광원 제거] 를 눌러도(다른 입력) 콘솔 오류 없음.
  - **검토 포인트 5:** 광원 위에서 누르면 벽 미리보기(점선)가 안 생기고 벽 개수도 그대로. 광원이 아닌 곳은 벽 그리기·지우기가 그대로. 흰 빛 구체 위에서 누르면 평소처럼 벽 그리기.
  - 커서 `grab`/`grabbing` 이 바뀜(`getComputedStyle`).
  - 광원 5개 전부 옮겨 보아도 마우스를 움직일 때 눈에 띄는 끊김 없음(프레임 시간은 이 환경의 rAF 제한 때문에 못 재므로 `performance.now()` 로 `drawScene` 한 번 시간을 재서 흰 빛 하나만 다시 그릴 때와 5개를 모두 다시 그릴 때를 기록).

---

### 작업 5: 문서와 마무리

**파일:** 수정 `docs/conventions.md`, `meta.ts`, 설계 문서 필요시

- [ ] **5-1** `docs/conventions.md` 의 "빛과 그림자 검증" 에 추가 광원 검사(추가 5개 제한, 제거 순서, 구체 고르기)를 한두 줄 적고 설계·계획 링크를 더한다. `meta.ts` 설명에 "추가 광원" 을 한 구절 더한다. 설계 문서에 구현하며 바뀐 것이 있으면 맞춘다.
- [ ] **5-2 전체 검사:** `npm run check` → dungeon 118/118, big-number 98/98, light-shadow(기존 28 + 새 3) 모두 통과, 빌드 성공.
- [ ] **5-3** `git status` 로 변경 목록을 확인하고, 커밋은 하지 않은 채 사용자에게 결과(통과 수, 브라우저 확인한 것과 못 한 것)를 보고한다.

---

## 자체 점검

- 설계의 요구는 모두 작업에 있음: 0~5개 추가/제거(3), 정해진 자리·색(1·3), 합성·최대 밝기 가둠(2, `lighter`), 크기 공유(2), 벽·가장자리 충돌(3), 광원별 레이어 캐시(2), 직접 옮기기·커서·잡는 동안 흰 빛 정지(4), 검증·문서(1·5).
- 이름 일치: `ExtraLight`, `addLight`, `removeLight`, `pickLight`, `EXTRA_LIGHT_COLORS`, `MAX_EXTRA_LIGHTS`, `LightSource`, `LightLayers`, `createLightLayers`, `wallsVersion` 이 작업 간에 같다.
- 설계와 다르게 정한 것: 광원 개수 표시는 가득 차도 빨갛게 하지 않는다(설계에 색 언급 없음, 벽 개수와 달리 오류 상황이 아니라서). 필요하면 알려 주세요.
