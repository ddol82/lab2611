# 빛과 그림자 구현 계획

> **구현 중 바뀐 것:** ① 가시 영역 계산에 **벽끼리의 교점**을 광선 방향으로 더했다(X 모양에서 틀렸다). ② 광원이 **닿은 벽은 투명**하게 보고 가장자리에서 1e-7px 안으로 가둔다. ③ 광원 점은 **51개**(255 의 약수), 점마다 정수 밝기를 더하고 기울기는 한 번만 곱한다(48개에 기울기를 겹치면 체크 무늬). ④ 그리기는 `render.ts` 로 나눴고, 광원 크기가 있으면 빛 층을 절반 해상도로 만든다. 아래 단계의 48, 기울기 겹치기 설명은 처음 계획이다.

> **에이전트 작업자에게:** 필수 하위 스킬: superpowers:executing-plans (또는 subagent-driven-development) 로 작업 단위로 구현합니다. 단계는 체크박스(`- [ ]`)로 추적합니다.

**목표:** 마우스를 따라다니는 빛나는 구체와, 드래그로 그리는 벽이 만드는 그림자(각진 그림자와 번지는 그림자)를 Canvas 2D 로 보여 주는 실험을 추가한다.

**구조:** 계산은 화면을 모르는 순수 함수(`geometry.ts`, `visibility.ts`, `walls.ts`)로 두고 Node 에서 `verify.ts` 로 검증한다. 화면(`index.tsx`)은 `useCanvas`·`useAnimationLoop` 로 그린다. 그림자는 광원에서 본 가시 영역 다각형을 구해 어두운 층에 구멍을 내는 식이고, 번짐은 광원 원판 위 여러 점의 다각형을 겹쳐 만든다.

**기술:** Vite + React 19 + TS(`erasableSyntaxOnly`), Canvas 2D, CSS Modules. 새 의존성 없음.

**설계 문서:** [2026-11-14-light-shadow-design.md](2026-11-14-light-shadow-design.md)

## 전체 제약

- 한글 커밋 메시지, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 작업마다 커밋하지 않고, 끝나면 사용자에게 물어본 뒤 커밋한다. 브랜치는 `feature/light-shadow`.
- 계산 `.ts`(`geometry.ts`, `visibility.ts`, `walls.ts`)는 `node:*` 와 `@/` 별칭을 쓰지 않고 `./x.ts` 로 import 한다. 화면 `.tsx` 는 `@/…`.
- 실험 폴더 `src/experiments/light-shadow/`, `meta.ts`: id 6, 제목 `빛과 그림자`, 태그 `canvas`, 날짜 2026-11-14.
- 값: 벽 최소 길이·클릭 판정 드래그 길이 4px(`MIN_WALL_LENGTH`), 벽 굵기 약 6px(그림자는 가운데 선분), 광원 원판 점 48개(`SAMPLE_COUNT`), 광원 크기 슬라이더 0~60px 기본 0.
- 완료 확인: `npm run verify:light-shadow` 전체 통과, 마지막에 `npm run check`.

## 검토 초점

1. 광원이 벽 위나 끝점에 있어도 다각형이 유한하고 광원이 그 안에 있다. (작업 2)
2. 모서리에서 만나는 벽 둘(ㄱ자)의 모서리 뒤로 빛이 새지 않는다. (작업 2)
3. 길이 0 인 벽, 광원과 일직선인 벽, 캔버스 밖이거나 경계를 가로지르는 벽에서 깨지지 않는다. (작업 2)
4. 광원이 캔버스 밖으로 나가는 입력은 안으로 가둔다. 크기 0 이면 광원 점들이 전부 광원 위치다. (작업 2)
5. 짧은 드래그(4px 미만)는 벽을 만들지 않고 그 자리의 벽 하나만 지운다. 아무것도 없는 자리를 눌러도 깨지지 않는다. (작업 1)

### 작업 1: 선분 계산과 벽 다루기 (`geometry.ts`)

**파일:** 생성 `src/experiments/light-shadow/geometry.ts`, `verify.ts`. 수정 `package.json`(`verify:light-shadow` 추가, `check` 에 포함).

**인터페이스:**

- 생산: `interface Point { x: number; y: number }`, `interface Segment { a: Point; b: Point }`, `const MIN_WALL_LENGTH = 4`, `const HIT_TOLERANCE = 6`,
  `distanceToSegment(p: Point, s: Segment): number`,
  `rayHit(origin: Point, direction: Point, s: Segment): number | null` (방향 벡터의 몇 배에서 만나는지 `t ≥ 0`, 안 만나거나 평행이면 `null`),
  `wallAt(walls: readonly Segment[], p: Point, tolerance?: number): number` (톨러런스 안에서 가장 가까운 벽의 인덱스, 없으면 -1),
  `finishDrag(walls: readonly Segment[], from: Point, to: Point): Segment[]` (거리 ≥ 4 이면 벽을 더한 새 목록, 아니면 `to` 자리의 벽 하나를 지운 새 목록. 입력은 바꾸지 않는다).

- [ ] **단계 1: 검증 파일 뼈대와 실패하는 검사** — `verify.ts` 에 `check/assert/equal` 하네스(big-number 의 `verify.ts` 와 같은 모양, 끝에 `report()`)와 `mulberry32`, 아래 검사를 쓴다.
  - `distanceToSegment`: (0,0)–(10,0) 에서 (5,3) → 3, (−4,3) → 5(끝점까지), (14,−3) → 5, 길이 0 선분 (2,2)–(2,2) 에서 (5,6) → 5.
  - `rayHit`: 원점에서 (1,0) 방향, 선분 (5,−1)–(5,1) → 5, 선분 (5,2)–(5,3) → null, 반대 방향 선분 (−5,−1)–(−5,1) → null, 평행한 선분 (1,1)–(9,1) → null, 선분 끝점 (5,0)–(5,5) → 5(끝점 맞음 포함).
  - `wallAt`: 벽 둘이 있을 때 둘 다 톨러런스 안이면 더 가까운 쪽, 둘 다 밖이면 −1, 빈 목록이면 −1.
  - `finishDrag`: 길이 4 이상이면 벽이 하나 늘고 방향·끝점이 그대로, 길이 3.99 이면 벽이 안 늘고 `to` 자리의 벽이 있으면 그것만 빠지고 없으면 그대로, 입력 배열 불변.
- [ ] **단계 2: 실패 확인** — `npm run verify:light-shadow`(스크립트를 먼저 추가). 기대: `geometry.ts` 가 없어서 실패.
- [ ] **단계 3: 구현** — 위 시그니처대로 `geometry.ts`. `rayHit` 은 두 직선의 교차를 외적으로 구한다(평행이면 `null`).
- [ ] **단계 4: 통과 확인** — `npm run verify:light-shadow`. 기대: 단계 1 의 검사 전부 통과.

### 작업 2: 가시 영역 다각형과 광원 점들 (`visibility.ts`)

**파일:** 생성 `src/experiments/light-shadow/visibility.ts`. 수정 `verify.ts`.

**인터페이스:**

- 소비: 작업 1 의 `Point`, `Segment`, `rayHit`, `distanceToSegment`.
- 생산: `interface Bounds { width: number; height: number }` (왼쪽 위가 (0,0)), `const SAMPLE_COUNT = 48`,
  `boundsWalls(bounds: Bounds): Segment[]` (캔버스 경계 4개),
  `visibilityPolygon(light: Point, walls: readonly Segment[], bounds: Bounds): Point[]` (광원을 경계 안으로 가둔 뒤, 광원 둘레로 각도 순인 꼭짓점),
  `lightSamples(center: Point, radius: number, count?: number): Point[]` (원판 위 `count`(기본 `SAMPLE_COUNT`)개의 고정 위치. 나선 배치(황금각)이고 반지름은 `radius × √((i + 0.5) ÷ count)`. `radius` 가 0 이면 전부 `center`).

- [ ] **단계 1: 실패하는 검사** — `verify.ts` 에 검증용 도우미(`polygonArea`, `pointInPolygon`)와 아래 검사를 더한다.
  - 벽이 없으면: 광원 (30,40), 캔버스 200×100 → 다각형 넓이 20000, 꼭짓점이 모두 캔버스 안.
  - 벽 하나: 광원 (50,50), 벽 (100,30)–(100,70), 캔버스 200×100. 점 (150,50) 은 다각형 밖, (150,5)·(90,50)·(150,95) 는 안. 그림자 경계: 광원에서 벽 끝점 (100,30) 을 지나는 반직선이 위쪽 경계 y=0 과 만나는 (175,0) 이 꼭짓점 중에 있다(허용 오차 1e-3).
  - 기준 구현 비교: 고정 난수로 만든 임의의 캔버스·벽 1~8개·광원 위치 300가지에서, 임의의 점 40개씩. 기준은 "광원에서 점까지의 선분이 어떤 벽(경계 제외, 점은 캔버스 안)과도 안 만나면 보임" 이고 `pointInPolygon` 결과와 일치해야 한다. **다음 점은 제외한다:** 어떤 벽 끝점이든 광원에서의 각도 차가 1e-3 rad 이내인 점, 어떤 벽과든 거리 1e-3 이내인 점, 광원과 거리 1e-3 이내인 점.
  - ㄱ자: 벽 (100,20)–(100,60) 과 (100,60)–(140,60), 캔버스 200×120, 광원 (60,100). 벽의 안쪽 모서리 (100,60) 둘레에서 빛이 새지 않는지를 기준 구현과 일치로 확인한다(광원에서 보이는 점 몇 개와 가려지는 점 몇 개를 직접 골라 둔다. 예: (120,50) 은 가려지고 (120,90) 은 보임).
  - 깨지지 않음: 광원이 벽 위(벽 가운데, 벽 끝점), 길이 0 벽, 광원과 일직선인 벽, 캔버스 밖으로 삐져나간 벽과 경계를 가로지르는 벽, 광원이 캔버스 밖(−10,−10 과 한참 큰 값). 모든 경우 꼭짓점 좌표가 유한하고 광원(가둔 위치)이 다각형 안(또는 경계)이다.
  - `lightSamples`: 개수가 `SAMPLE_COUNT`, 모두 중심에서 `radius` 이내, 같은 입력은 항상 같은 값, `radius` 0 이면 전부 중심, 점들이 중심 둘레에 고르게 퍼져 평균이 중심에서 `radius × 0.1` 이내, `count` 를 직접 주면 그 개수.
- [ ] **단계 2: 실패 확인** — `npm run verify:light-shadow`. 기대: `visibility.ts` 가 없어서 실패.
- [ ] **단계 3: 구현** — 표준 가시 영역: 모든 선분(경계 포함)의 끝점 방향마다 광원에서 반직선을 쏘되, 그 방향에서 각도 ±`1e-5` rad 씩 벗어난 방향도 하나씩 더 쏴서, 각각 `rayHit` 이 주는 가장 가까운 교점을 꼭짓점으로 모은 뒤 각도(`Math.atan2`) 순으로 정렬한다. 길이 0 인 벽은 무시한다. 광원은 `[0, width] × [0, height]` 안으로 가둔다. 같은 각도(1e-9 이내)의 중복 꼭짓점은 합쳐도 된다.
- [ ] **단계 4: 통과 확인** — `npm run verify:light-shadow`. 기대: 전부 통과.
- [ ] **단계 5: 일부러 틀리기** — 양옆 보조 광선(±1e-5)을 빼면 ㄱ자·기준 비교 검사가 실패하는지, 정렬을 빼면 넓이 검사가 실패하는지 확인한 뒤 되돌린다.

### 작업 3: 기본 벽과 화면 (`walls.ts`, `index.tsx`)

**파일:** 생성 `walls.ts`, `index.tsx`, `meta.ts`, `LightShadow.module.css`. 수정 `verify.ts`.

**인터페이스:**

- 소비: 작업 1·2 의 `Point`, `Segment`, `finishDrag`, `Bounds`, `visibilityPolygon`, `lightSamples`, `SAMPLE_COUNT`.
- 생산: `defaultWalls(bounds: Bounds): Segment[]` (화면 크기에 비례, 세로 벽 하나·비스듬한 벽 하나·ㄱ자 하나 이상, 모두 캔버스 안, 길이 ≥ `MIN_WALL_LENGTH`), 기본 export `LightShadow` 컴포넌트.

- [ ] **단계 1: 실패하는 검사** — `defaultWalls`: 400×300 과 1600×900 에서 벽이 3개 이상, 모든 끝점이 캔버스 안, 모든 길이가 `MIN_WALL_LENGTH` 이상이고 서로 다른 선분, 크기에 비례해 큰 캔버스의 벽이 더 길다.
- [ ] **단계 2: 실패 확인** — `npm run verify:light-shadow`. 기대: `walls.ts` 가 없어서 실패.
- [ ] **단계 3: 구현** — `walls.ts` 와 화면.
  - 화면은 `.stage` 안에서 `canvas-particles`(`useCanvas` + `useAnimationLoop`)와 같은 틀. 상태는 `useRef`(벽 목록, 광원 위치, 드래그 시작점과 현재점, 광원 크기)로 두고 컨트롤(슬라이더, 두 버튼)은 캔버스 위쪽에 겹쳐 둔 일반 React 요소. 첫 크기 측정 때 `defaultWalls` 를 넣고 광원은 화면 가운데.
  - 포인터: 이동은 광원 위치 갱신(바로 따라옴), `pointerdown` 에서 드래그 시작·포인터 캡처, `pointerup` 에서 `finishDrag`(드래그 중에는 점선 미리보기), 캔버스 밖에서는 광원은 마지막 위치.
  - 그리기: 바닥 격자 → 어두운 층(offscreen canvas)에서 `광원 크기 0` 이면 다각형 1개, 아니면 `lightSamples` 의 점마다 다각형을 구해 각각 `globalAlpha = 1 ÷ 점 개수` 로 `destination-out` 로 구멍을 내고(멀어질수록 어두워지는 방사형 그라데이션) → 벽(굵기 6px, 옅게) → 구체(밝은 중심 + 빛무리). 빛이나 벽이 안 바뀐 프레임은 다시 그리지 않는다.
  - 레이아웃과 색은 보기 좋게 맞춘다. 컴포넌트는 `ExperimentPage` 가 불러오는 기본 export.
- [ ] **단계 4: 통과 확인** — `npm run verify:light-shadow`, `npm run check`. 기대: 전부 통과.
- [ ] **단계 5: 브라우저 확인** — `preview_start` 후 `/lab/light-shadow`: 구체가 마우스를 바로 따라오고, 벽 뒤가 어둡고 각진 그림자, 광원 크기 슬라이더를 올리면 경계가 번짐, 드래그로 벽이 생기고 클릭으로 지워짐, [벽 모두 지우기]·[기본 벽으로], 홈 목록에 카드가 보임, 콘솔 오류 없음. 스크린샷을 남긴다.

### 작업 4: 문서

**파일:** 수정 `docs/conventions.md`, `docs/branching.md`, 설계 문서의 실제 값 반영(필요 시).

- [ ] **단계 1:** `conventions.md` 에 `빛과 그림자 검증` 절(`npm run verify:light-shadow`, 무엇을 보는지, 번짐과 화면은 브라우저로 확인)을 추가하고 `check` 목록에 새 검증을 넣는다. 같은 파일의 큰 수 연산 절에서 더미2 체력 설명 `레벨당 +10` 을 `+9` 로 고친다.
- [ ] **단계 2:** `docs/branching.md` 의 `main` 병합 기준 목록에 `verify:light-shadow` 를 더한다. `npm run check` 로 마무리.
