# 실험 추가하기

`src/experiments/<slug>/` 폴더를 만들고 파일 두 개만 넣으면 홈 목록과 `/lab/<slug>` 라우트가 자동으로 생깁니다.
(`src/registry.ts` 가 `import.meta.glob` 으로 폴더를 수집하므로 라우터나 홈을 고칠 필요가 없습니다.)

- `meta.ts` — `export default { id, title, description, tags, date } satisfies ExperimentMeta` (선택: `disabled`, `hidden`)
  - `id` 는 내부 번호입니다. 1부터 생성 순서대로 매기며, **새 실험 = 현재 최대 id + 1** 입니다.
  - `date` 는 `YYYY-MM-DD` 입니다.
  - 홈 목록 정렬: `date` 가 최신인 것이 먼저, 같은 날짜 안에서는 `id` 가 큰(나중에 만든) 것이 먼저입니다.
  - `disabled` 는 선택입니다. `{ endDate: 'YYYY-MM-DD', reason: '사유' }` 를 넣으면 **비활성화**입니다: 홈 목록에는 제목 오른쪽에 "비활성화" 태그와 함께 흐리게 보이고, 눌러도 열리지 않고 종료일자와 사유를 안내하는 창이 뜹니다. `/lab/<slug>` 주소로 직접 들어가도 실험이 실행되지 않고 안내만 나옵니다. 생략하면 쓸 수 있는 실험입니다.
  - `hidden` 은 선택입니다. `true` 로 두면 홈 목록에서 **숨깁니다**. 비활성화와 따로라서, `disabled` 와 같이 쓰면 목록에서 아예 안 보이고(폴더만 남음), `hidden` 만 쓰면 목록에선 안 보여도 주소로는 열립니다. 실험을 지우지 않고 목록에서 내릴 때 씁니다.
  - 병합할 때 id 가 겹치면 개발 서버 콘솔에 경고가 뜹니다. 나중에 병합하는 쪽이 번호를 올려 주세요.
- `index.tsx` — 실험 본체 (`export default` 컴포넌트). `React.lazy` 로 코드 분할됩니다.

브랜치는 `feature/<slug>` 로 만듭니다. ([branching.md](branching.md))

## 의존성(라이브러리) 추가

- 라이브러리는 그 실험의 `feature/<slug>` 브랜치에서만 추가합니다.
- 실험 브랜치끼리 병합할 때 `package.json` / `package-lock.json` 이 충돌하면,
  `package.json` 은 두 쪽 변경을 모두 살려 직접 합치고 `package-lock.json` 은 **한쪽을 그대로 채택한 뒤 `npm install` 로 다시 생성**합니다.
  (lockfile 을 손으로 합치지 않습니다.)

## 공용 훅 (`src/hooks/`)

| 훅                 | 역할                                                                    |
| ------------------ | ----------------------------------------------------------------------- |
| `useCanvas`        | canvas ref + 리사이즈/DPR 처리. 최신 크기는 `sizeRef.current`           |
| `useAnimationLoop` | `requestAnimationFrame` 루프. `dt`(초, 최대 0.1) 제공, 언마운트 시 정리 |
| `useKeyboard`      | 눌린 키 집합 ref + keydown 콜백. 방향키/스페이스는 스크롤 방지          |

## 작성 시 주의

- **실험끼리 코드를 공유하지 않기:** 한 실험 폴더는 다른 실험 폴더를 import 하지 않습니다. 비슷한 계산이 필요하면 파일을 복사해서 그 실험 안에서 따로 관리합니다(공용 훅 `src/hooks/` 와 `src/types` 는 예외). 예: `light-shadow` 는 `light-shadow-test` 의 계산·그리기 파일을 복사해 씁니다.
- **WebGL 정리:** StrictMode 가 같은 canvas 를 재마운트하므로 cleanup 에서 `loseContext()` 를 부르지 않습니다.
  우리가 만든 프로그램/셰이더/버퍼만 해제합니다.
- **프레임마다 React state 를 쓰지 않기:** 게임/애니메이션 상태는 `useRef` 에 두고 canvas 에 직접 그립니다.
- **게임 로직은 고정 timestep:** `snake` 처럼 `dt` 를 누적해 일정 간격으로 스텝을 진행합니다.
- 실험 화면은 아직 모바일 대응을 고려하지 않았습니다. (홈 화면만 반응형)
