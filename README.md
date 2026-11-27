# lab2611

Canvas / WebGL / 게임 등 웹 실험을 모아두는 실험실 사이트입니다.
실험마다 폴더 하나를 추가하면 목록과 주소가 자동으로 생깁니다.

**바로 열어 보기:** <https://ddol82.github.io/lab2611/>

**스택:** Vite · React · TypeScript · react-router

## 실행

Node.js 24 이상이 필요합니다. (`.nvmrc` 참고)

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # 타입 체크 + 프로덕션 빌드
npm run check   # 린트, 서식, 실험별 계산 검증, 빌드를 한 번에
```

## 배포

`main` 에 push 하면 GitHub Actions([pages.yml](.github/workflows/pages.yml))가 `npm run check` 를 실행하고, 통과하면 GitHub Pages 에 배포합니다.
사이트는 `/lab2611/` 아래에 놓이므로 배포할 때만 기준 경로를 붙여 빌드합니다. 로컬 개발 주소는 그대로입니다.

## 실험

최근에 만든 것부터 적었습니다. 주소는 `/lab/<폴더 이름>` 입니다.

| 실험               | 내용                                                                                                                                                                                      | 폴더                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 공전 파티클 최적화 | 블랙홀을 도는 파티클 최대 300만 개를 WebGL2 로 그리고 CPU 갱신과 GPU 갱신의 성능을 비교. 원반·은하·나선 은하, 중력 렌즈, 색 정밀도(8비트·16비트) ([해설](docs/guides/orbit-particles.md)) | `orbit-particles`   |
| 빛과 그림자        | 마우스를 따라다니는 빛과 색 광원이 직접 그린 벽에 막혀 그림자를 만들고, Canvas 2D 와 WebGL 로 전환하며 성능을 비교                                                                        | `light-shadow`      |
| 큰 수 연산         | 스탯 강화로 공격력·치명타를 올리고 더미를 쳐서 큰 수 계산을 재 보는 숫자 실험                                                                                                             | `big-number`        |
| 던전 생성기        | 8자리 시드로 만드는 8×8 던전 지도                                                                                                                                                         | `dungeon-generator` |
| 스네이크           | 방향키로 조작하는 고전 게임                                                                                                                                                               | `snake`             |
| 파티클             | 마우스에 끌려오는 Canvas 2D 파티클                                                                                                                                                        | `canvas-particles`  |

`WebGL 셰이더`(`webgl-triangle`)와 `빛과 그림자 테스트`(`light-shadow-test`)는 `빛과 그림자` 실험으로 대체되어 비활성화했습니다. 폴더는 남아 있습니다.

## 문서

작업 규칙과 메모는 [`docs/`](docs/) 에 있습니다.

- [공전 파티클 최적화 해설](docs/guides/orbit-particles.md)
- [실험별 설계 기록](docs/designs/)
- [실험 추가하기](docs/experiments.md)
- [브랜치 전략](docs/branching.md)
- [코딩 규칙](docs/conventions.md)
- [보안 점검 기준](docs/security.md)
- [문제 해결 메모](docs/troubleshooting.md)
