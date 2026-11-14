# lab2611

Canvas / WebGL / 게임 등 웹 실험을 모아두는 실험실 사이트입니다.
실험마다 폴더 하나를 추가하면 목록과 주소가 자동으로 생깁니다.

**스택:** Vite · React · TypeScript · react-router

## 실행

Node.js 24 이상이 필요합니다. (`.nvmrc` 참고)

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # 타입 체크 + 프로덕션 빌드
```

## 현재 실험

- **파티클** — 마우스에 끌려오는 Canvas 2D 파티클
- **WebGL 셰이더** — 화면을 덮는 삼각형 하나 + 프래그먼트 셰이더
- **스네이크** — 방향키로 조작하는 고전 게임
- **던전 생성기** — 8자리 시드로 만드는 8×8 던전 지도
- **빛과 그림자** — 마우스를 따라다니는 빛과 색 광원이 직접 그린 벽에 막혀 그림자를 만드는 Canvas 2D 실험
- **빛과 그림자 (WebGL)** — 같은 장면을 Canvas 2D 와 WebGL 로 그려 전환하며 성능을 비교

## 문서

작업 규칙과 메모는 [`docs/`](docs/) 에 있습니다.

- [실험 추가하기](docs/experiments.md)
- [브랜치 전략](docs/branching.md)
- [코딩 규칙](docs/conventions.md)
- [보안 점검 기준](docs/security.md)
- [문제 해결 메모](docs/troubleshooting.md)
