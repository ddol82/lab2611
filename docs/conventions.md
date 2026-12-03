# 코딩 규칙

## import 경로

`src/` 안의 모듈은 상대 경로(`../../hooks/useCanvas`) 대신 `@/` 절대 경로(`@/hooks/useCanvas`)로 import 합니다.

- alias 는 `tsconfig.json` 의 `paths` 와 `vite.config.ts` 의 `resolve.alias` **두 곳에 같이** 설정돼 있습니다.
  한쪽만 바꾸면 타입 체크나 빌드 중 하나가 깨집니다.
- 예외: `src/registry.ts` 의 `import.meta.glob('./experiments/*/...')` 는 상대 경로를 유지합니다.
  실험 폴더를 자동으로 찾는 패턴이고, slug 추출이 이 경로 모양에 의존합니다.
- 예외: `src/experiments/dungeon-generator/` 와 `src/experiments/big-number/` 의 로직 `.ts` 파일(`light-shadow` 의 순수 파일도 같다)은 Node 로 직접 실행해 검증하므로(`@/` 를 Node 가 모름)
  같은 폴더 안에서 확장자를 붙인 상대 경로(`./rng.ts`)로 import 합니다. 화면 `.tsx` 는 `@/` 별칭을 씁니다.

## 던전 생성기 검증

```bash
npm run verify:dungeon
```

- 시드 수천 개로 던전을 만들어 규칙 위반이 없는지, 같은 시드가 같은 결과인지 확인합니다. 새 도구 없이 Node 가 TypeScript 를 바로 실행합니다.
- `npm run check` 에 포함돼 있어 `main` 병합 전 확인에서도 자동으로 돌지만, 규칙이나 `config.ts` 의 값을 고치는 중에는 단독으로 자주 실행합니다.
- 고정 시드 4개의 결과를 기대값(`verify.ts` 의 `GOLDEN`)과 비교하므로, 같은 시드의 결과가 달라지는 변경은 이 검사가 실패해서 알려 줍니다.
  의도한 변경이면 값을 갱신하고 커밋 메시지에 "같은 시드의 결과가 달라짐"을 적습니다.
- 고리에 속한 방을 찾는 `findLoopRoomIds` 와 합칠 수 있는 2×2 자리를 찾는 `findBigRoomCandidates` 는 던전을 만들 때와 규칙 검사에서 같이 쓰입니다.
  이 함수에 실수가 있으면 둘이 같이 틀려 규칙 검사로는 잡히지 않으므로, `verify.ts` 가 정의 그대로 쓴 느린 독립 구현과 시드 10,000개로 답을 맞춰 봅니다.
  두 탐색 함수를 고칠 때는 이 교차 확인이 통과하는지 꼭 봅니다.
- 설계: [docs/designs/2026-11-07-dungeon-generator-design.md](designs/2026-11-07-dungeon-generator-design.md)

## 큰 수 연산 검증

```bash
npm run verify:big-number
```

- 단위(`A`…`ZZZZZZZZZZZ`) 변환, 큰 수의 정규화·한계 보정, 표기, 사칙연산·거듭제곱, 재화 입력 해석, 롱터치가 끊기는 거리, 스탯 설정의 규칙(티어·효과 종류·최대 레벨)과 강화 구매 판단, 능력치 계산(치명타 판정 경계와 확률 100% 초과 시 횟수·곱해지는 피해·기대 피해 포함), 더미1 체력과 레벨업, 더미2(체력이 레벨당 +9, 큰 수 레벨)의 레벨업, 롱터치 시점을 확인합니다. 새 도구 없이 Node 가 TypeScript 를 바로 실행합니다.
- 연산은 `BigInt` 로 구한 정확한 값과 비교해 오차 기준(곱하기·나누기·같은 부호 더하기 1e-13, 상쇄되는 빼기 1e-14, 거듭제곱 1e-12, 비용 합계 1e-11) 안인지 봅니다. 검사 입력은 이 실험 안의 고정 난수로 만들어 매번 같습니다. 더미 레벨업은 반복해서 클리어하는 느린 기준 구현(`verify.ts` 안에만 있음)과 비교하고, 치명타 판정은 난수를 인자로 넘겨 재현합니다. 더미2는 레벨이 큰 수라 1000 이상의 정수를 정확히 담지 못하므로(4087 = 4.087 × 1000) 반올림한 레벨로 비교하고, 레벨 10¹⁴ 이상의 경계 피해와 피해 10⁴⁰·10³⁰⁰ 에서 남은 값이 음수이거나 새 체력을 넘지 않는지도 봅니다.
- `npm run check` 에 포함돼 있어 `main` 병합 전 확인에서도 자동으로 돌지만, 숫자형이나 강화 규칙을 고치는 중에는 단독으로 자주 실행합니다.
- 화면(강화 배율 선택, 롱터치 반복, 재화 입력, 더미1·더미2 치기와 각 칸의 [더미 초기화]/전체 [초기화])은 이 검사가 아니라 브라우저에서 확인합니다. 무한 공격력처럼 클릭으로 닿을 수 없는 최대 레벨(비용 한계)은 로직 검사로만 확인합니다.
- 설계: [docs/designs/2026-11-10-big-number-design.md](designs/2026-11-10-big-number-design.md), 스탯과 더미: [docs/designs/2026-11-11-big-number-stats-design.md](designs/2026-11-11-big-number-stats-design.md), 더미2: [docs/designs/2026-11-12-big-number-dummy2-design.md](designs/2026-11-12-big-number-dummy2-design.md)

## 빛과 그림자 테스트 검증

```bash
npm run verify:light-shadow-test
```

- 선분 계산(거리, 반직선과 선분의 교점, 두 선분의 교점), 벽 그리기·지우기 판정(4px 미만 드래그는 클릭, 벽은 최대 20개), 광원에서 보이는 영역의 다각형, 광원 원판 위의 점들, 구체 충돌(벽·화면 가장자리·다른 추가 광원에 막혀 미끄러짐, 빠른 이동에서도 벽을 안 뚫음, 겹치면 밀려남), 구체가 목표에 다가가는 움직임(점점 느려짐, 프레임 속도와 무관), 기본 벽을 확인합니다. 새 도구 없이 Node 가 TypeScript 를 바로 실행합니다.
- 추가 광원(`lights.ts`): 추가는 5개까지·제거는 마지막 것부터, 정해진 자리가 기본 벽이나 컨트롤 패널 밑이 아닌지, 색이 5개 서로 다른지, 마우스로 잡을 광원 고르기(구체 반지름 + 4px, 겹치면 더 가까운 쪽)를 확인합니다.
- 보이는 영역은 임의의 벽·광원·점 300가지를 "광원에서 점까지의 선분이 벽과 안 만나면 보임"이라는 정의 그대로의 느린 기준 구현(`verify.ts` 안에만 있음)과 비교합니다. 벽끼리 가로지르는 경우, 광원이 벽 위나 캔버스 가장자리·밖에 있는 경우, 길이 0·일직선·캔버스 밖 벽도 봅니다.
- 구체 충돌은 임의의 벽·시작·목표 300가지에서 결과가 항상 벽에서 충돌 반지름(보이는 반지름 + 벽 굵기의 절반 3px) 이상 떨어지는지 봅니다. 벽 둘이 뾰족하게 만나는 곳은 겹침이 천천히 풀려서 0.1px 까지는 허용합니다.
- 광원이 벽에 닿아 있으면 그 벽은 투명하게 봅니다(그리던 벽의 끝에 마우스가 있어도 빛이 사라지지 않게). 계산 파일(`geometry.ts`, `visibility.ts`, `walls.ts`)은 `@/` 대신 `./x.ts` 로 import 합니다.
- `npm run check` 에 포함돼 있습니다. 번지는 그림자(광원 크기 슬라이더), 벽 그리기·클릭으로 지우기, [벽 모두 지우기]/[기본 벽으로], 옵션 영역 접고 펴기, 광원 개수 −/+, 기본 광원 켜기/끄기(꺼지면 회색 구체), 마우스 따라가기는 이 검사가 아니라 브라우저에서 확인합니다.
- 설계: [docs/designs/2026-11-14-light-shadow-design.md](designs/2026-11-14-light-shadow-design.md), 구체 충돌과 벽 20개 제한: [docs/designs/2026-11-14-light-shadow-collision-design.md](designs/2026-11-14-light-shadow-collision-design.md), 추가 광원(0~5개, 끌어서 옮기기): [docs/designs/2026-11-14-light-shadow-extra-lights-design.md](designs/2026-11-14-light-shadow-extra-lights-design.md)

## 빛과 그림자 검증

```bash
npm run verify:light-shadow
```

- 셰이더를 그대로 옮긴 CPU 판(`gl-data.ts`)을 확인합니다. 선분을 셰이더에 넘기는 데이터 채우기(남는 칸은 0, 50개 초과는 무시), 선분과 선분이 가로지르는지(`segmentBlocks`), 광원 점들 가운데 막히지 않는 비율(`shadowFraction`: 광원 점 하나는 기존 `verify.ts` 의 기준 구현과 300가지에서, 51개는 점마다 센 비율과 100가지에서, 다각형 안·밖과 200가지에서 일치), 벤치마크 도우미(프레임 시간 요약, 흰 빛이 매 프레임 움직이는 경로, 두 이미지의 차이)를 봅니다. 새 도구 없이 Node 가 TypeScript 를 바로 실행합니다.
- 벽 팔레트(`geometry.ts`)를 확인합니다. 선은 짧으면 아무것도 안 만들고(벽 위를 짧게 눌러도 안 지워짐), 사각형은 가로·세로가 모두 4px 이상일 때 네 변을 만들며 끌기 방향과 상관없이 변이 닫히고, 벽 칸이 4개 미만이면 통째로 안 만들고(벽은 최대 50개), 삭제 도구는 누른 자리의 벽 하나만 지웁니다.
- 구체 움직임(`collision.ts`, `follow.ts`)도 확인합니다. 사각형 겉면을 따라 미끄러져 모서리를 돌아 목표에 닿는지(모서리 앞에서 안 멈춤), 벽에 막혀 서 있다가 벽이 바뀌는 순간 목표가 제자리로 바뀌어 벽이 지워져도 그 자리에 남는지를 봅니다.
- 셰이더(`gl-shaders.ts`)와 그리기(`gl-renderer.ts`)는 Node 에서 못 돌립니다. 브라우저에서 옵션 패널의 **[화면 비교]** 로 같은 장면을 Canvas 2D 와 WebGL 로 그려 픽셀 차이를 잽니다(켜 두면 3초마다 다시 재고, **[화면 비교 숨기기]** 로 끕니다). 장면마다 평균 차이가 0.5/255 안팎, 16 넘게 다른 픽셀이 1% 안쪽이면 눈에 띄지 않는 차이로 봅니다(첫 측정: 평균 0.14~0.40, 크게 다른 픽셀 0.01~0.62%). 전환, 벤치마크, 컨텍스트 소실 시 Canvas 2D 로 돌아가는 것도 브라우저에서 확인합니다.
- `verify.ts` 의 앞부분은 이 폴더로 복사해 온 계산 파일(`geometry`, `visibility`, `collision`, `follow`, `lights`, `walls`)의 검사(`빛과 그림자 테스트` 의 검사를 복사한 것), 뒷부분이 위 검사입니다. 실험끼리 코드를 공유하지 않아서 복사본은 따로 관리합니다.
- `npm run check` 에 포함돼 있습니다.
- 설계: [docs/designs/2026-11-14-light-shadow-gl-design.md](designs/2026-11-14-light-shadow-gl-design.md)

## 커밋

- 커밋 메시지는 한글로 작성합니다.

## 줄바꿈 / 에디터 설정

- 저장소의 줄바꿈은 LF 로 통일합니다. `.gitattributes`(`* text=auto eol=lf`)가 Windows 의 `core.autocrlf` 설정과 상관없이 적용됩니다.
- 들여쓰기·인코딩 등 기본 에디터 설정은 `.editorconfig` 를 따릅니다.

## 린트 / 포맷

- 포맷은 Prettier, 린트는 ESLint 를 씁니다.

  ```bash
  npm run format        # 전체 포맷 적용
  npm run format:check  # 검사만
  npm run lint
  npm run check         # lint + format:check + verify:dungeon + verify:big-number + verify:light-shadow-test + verify:light-shadow + build 를 한 번에
  npm run check:release # check + 취약점 검사 (main 병합 전 확인용, docs/security.md 참고)
  ```

- Prettier 설정(`.prettierrc.json`): 세미콜론 없음, 작은따옴표, 한 줄 100자.
- **TypeScript 는 6.0.x 로 고정**합니다. `typescript-eslint` 가 지원하는 TypeScript 범위가 6.1 미만이라 7 을 쓰면 설치가 막힙니다.
  typescript-eslint 가 TypeScript 7 을 지원하게 되면 그때 올립니다.
- React 훅 규칙(`react-hooks`)이 엄격해서, 컴포넌트 안에서 `useRef` 값(배열·객체)의 내부를 직접 수정하면 `react-hooks/immutability` 에러가 납니다.
  갱신 로직은 `snake`, `canvas-particles` 처럼 컴포넌트 밖의 일반 함수로 빼서 인자로 넘깁니다.

## 환경 변수

- `.env` 파일은 프로젝트 루트(`lab2611/`)에 둡니다. (Vite 가 루트에서 읽습니다)
- `.env`, `.env.*` 는 git 에서 제외됩니다. 변수 이름 공유용으로 `.env.example` 만 추적됩니다.
- Vite 는 `VITE_` 접두사가 붙은 값만 브라우저 코드로 내보냅니다.
  API 키 같은 비밀 값에 `VITE_` 를 붙이면 빌드 결과물에 그대로 노출되므로 붙이지 않습니다.

## 파티클 검증

```bash
npm run verify:canvas-particles
```

- 입자 한 개를 진행시키는 `step`(`physics.ts`)과 입자 수를 바꾸는 `resizeParticles`(`population.ts`)를 확인합니다. 마우스를 멈춰도 입자들이 마우스 둘레 `clearRadius`(처음 20px) 안으로는 뭉치지 않고 그 둘레에 머무는지, 반경은 `step` 의 인자라서 바꾸면(0 이면 예전처럼 한 점으로 모임, 10·60 등) 따라가는지, 끌어들이는 힘 `pull` 배율이 가속도에 그대로 곱해지고(2 배면 2 배, 0 이면 안 당김) 1/3 배~3 배에서 모두 둘레에 앉으며 셀수록 빨리 모이는지, 멀리서는 예전 식 그대로 끌려오는지, 마우스 위에 정확히 겹쳐도 NaN 이 안 나는지, 화면 밖으로 안 나가는지, 입자 수가 10~400 정수로 맞춰지고 줄이면 앞쪽 입자를 그대로 두고 늘리면 새 입자만 더하는지를 봅니다. 새 도구 없이 Node 가 TypeScript 를 바로 실행합니다.
- 입자끼리 밀어내는 `separateParticles`(`spacing.ts`)도 확인합니다. 간격 0 이면 아무것도 안 하는지, 가까운 두 입자가 반대쪽으로 같은 만큼 밀려 간격만큼 벌어지는지(가운데·순서 유지), 간격 밖은 건드리지 않는지, 정확히 같은 자리의 여러 입자도 NaN 없이 여러 방향으로 갈라지는지, 화면 밖으로 안 나가는지, 마우스를 천천히 움직여도 입자가 한 점에 쌓이지 않고(간격 0 이면 쌓임) 마우스 둘레에 모여 있는지, 간격이 클수록 더 넓게 퍼지는지를 봅니다.
- 꼬리(`trail.ts`)도 확인합니다. 지난 자리를 `TRAIL_LENGTH + 1` 개까지만 쌓고 넘으면 가장 오래된 점부터 버리는지, 꼬리 투명도가 오래될수록 흐리고 끝에서 거의 안 보이는지, 입자가 멈춘 뒤 꼬리 길이만큼 지나면 예전 자리의 점이 하나도 안 남는지(희미한 흔적이 안 남음), 색(hue)을 8칸으로 묶는 번호가 범위 안인지를 봅니다.
- `npm run check` 에 포함돼 있습니다. 20px 은 예시 값이라, 옵션 패널의 슬라이더로 바꿀 수 있게 `step` 의 인자(`ParticleParams.clearRadius`, 기본값 `DEFAULT_PARAMS`)로만 쓰입니다.
- 설계: [docs/designs/2026-11-15-canvas-particles-ring-design.md](designs/2026-11-15-canvas-particles-ring-design.md)

## 탭 아이콘

- 아이콘 파일은 `public/` 에 있다: `favicon.ico`(16·32·64px), `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png`(180px), `favicon-spritesheet.png`(32px 프레임 6개). 후보 A(플라스크와 반짝임)이고, 원본(`.aseprite`)은 저장소에 없다.
- `index.html` 의 정적 아이콘 줄이 기본이고, `src/faviconAnimation.ts` 가 `main.tsx` 에서 시작해 스프라이트시트의 프레임을 450ms 마다 바꾼다. 탭이 가려지면 멈추고, "움직임 줄이기" 설정이면 시작하지 않는다. 스프라이트시트를 읽지 못해도 정적 아이콘이 남는다.
- 애니메이션의 간격과 프레임 수는 그 파일 맨 위의 상수다. 스프라이트시트를 바꾸면 프레임 수와 크기(가로 = 32 × 프레임 수, 세로 32)를 맞춘다.
