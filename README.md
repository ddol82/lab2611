# lab2611

Canvas / WebGL / 게임 등 웹 실험을 모아두는 개인 실험실. (Vite + React + TypeScript)

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # 타입 체크 + 프로덕션 빌드
```

## 실험 추가하기

`src/experiments/<slug>/` 폴더를 만들고 파일 두 개만 넣으면 홈 목록과 `/lab/<slug>` 라우트가 자동으로 생깁니다.

- `meta.ts` — `export default { title, description, tags, date } satisfies ExperimentMeta`
- `index.tsx` — 실험 본체 (`export default` 컴포넌트)

공용 훅: `useCanvas`(리사이즈/DPR), `useAnimationLoop`(rAF 루프), `useKeyboard`(키 입력) — `src/hooks/`.

## import 경로

`src/` 안의 모듈은 상대 경로(`../../hooks/useCanvas`) 대신 `@/` 절대 경로(`@/hooks/useCanvas`)로 import 합니다.
alias 는 `tsconfig.json`(`paths`)과 `vite.config.ts`(`resolve.alias`) 두 곳에 같이 설정돼 있습니다.
