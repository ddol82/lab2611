# 코딩 규칙

## import 경로

`src/` 안의 모듈은 상대 경로(`../../hooks/useCanvas`) 대신 `@/` 절대 경로(`@/hooks/useCanvas`)로 import 합니다.

- alias 는 `tsconfig.json` 의 `paths` 와 `vite.config.ts` 의 `resolve.alias` **두 곳에 같이** 설정돼 있습니다.
  한쪽만 바꾸면 타입 체크나 빌드 중 하나가 깨집니다.
- 예외: `src/registry.ts` 의 `import.meta.glob('./experiments/*/...')` 는 상대 경로를 유지합니다.
  실험 폴더를 자동으로 찾는 패턴이고, slug 추출이 이 경로 모양에 의존합니다.

## 커밋

- 커밋 메시지는 한글로 작성합니다.

## 줄바꿈 / 에디터 설정

- 저장소의 줄바꿈은 LF 로 통일합니다. `.gitattributes`(`* text=auto eol=lf`)가 Windows 의 `core.autocrlf` 설정과 상관없이 적용됩니다.
- 들여쓰기·인코딩 등 기본 에디터 설정은 `.editorconfig` 를 따릅니다.

## 환경 변수

- `.env` 파일은 프로젝트 루트(`lab2611/`)에 둡니다. (Vite 가 루트에서 읽습니다)
- `.env`, `.env.*` 는 git 에서 제외됩니다. 변수 이름 공유용으로 `.env.example` 만 추적됩니다.
- Vite 는 `VITE_` 접두사가 붙은 값만 브라우저 코드로 내보냅니다.
  API 키 같은 비밀 값에 `VITE_` 를 붙이면 빌드 결과물에 그대로 노출되므로 붙이지 않습니다.
