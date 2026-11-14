# 브랜치 전략

git-flow 에서 `release` 를 뺀 간단한 구성입니다.

| 브랜치           | 용도            | 분기      | 병합 대상          |
| ---------------- | --------------- | --------- | ------------------ |
| `main`           | 안정 버전       | -         | -                  |
| `develop`        | 통합 브랜치     | `main`    | `main`             |
| `feature/<slug>` | 실험(기능) 하나 | `develop` | `develop`          |
| `hotfix/<이름>`  | 긴급 수정       | `main`    | `main` + `develop` |

## 규칙

- `feature`, `hotfix` 는 브랜치가 아니라 **접두사**입니다.
  `feature` 브랜치가 따로 있으면 `feature/snake` 를 만들 수 없습니다(git 이 ref 를 파일로 저장하기 때문).
- 실험 브랜치 이름은 `src/experiments/<slug>/` 폴더 이름과 맞추는 것을 권장합니다. 예: `feature/snake`
  실험 폴더를 만드는 작업이 아니면(도구·설정·문서 등) 폴더 이름에 얽매이지 않고, 작업 내용이 드러나는 이름을 씁니다. 예: `feature/dev-tooling`
  접두사는 `feature/` 하나로 통일하고 `chore/`, `docs/`, `fix/` 같은 접두사는 따로 쓰지 않습니다. (`hotfix/` 는 `main` 긴급 수정 전용)
- 병합은 히스토리가 남도록 `git merge --no-ff <브랜치>` 를 사용합니다.
- **`develop` 에 병합한 직후 그 `feature/*` 브랜치를 지웁니다.** `hotfix/*` 는 `main` 과 `develop` 양쪽에 병합한 직후 지웁니다.
  `git branch -d` 는 병합되지 않은 브랜치는 거부하므로 안전합니다. 지워도 커밋과 히스토리는 `--no-ff` 병합 커밋에 남습니다.
  (원격 저장소를 쓰게 되면 `git push origin --delete <브랜치>` 로 원격 브랜치도 지웁니다.)
- 실험은 폴더가 서로 독립적이라 브랜치끼리 충돌할 일은 드뭅니다.
  (`src/index.css`, `README.md`, `docs/` 같은 공용 파일을 건드릴 때만 주의)

## `main` 병합 기준

`develop` 이 안정화됐다고 보는 기준은 `lint`, `format:check`, `verify:dungeon`(던전 규칙 검증), `verify:big-number`(큰 수 연산 검증), `verify:light-shadow`(빛과 그림자 계산 검증), `verify:light-shadow-gl`(빛과 그림자 WebGL 이식의 계산 검증), `build`, 그리고 취약점 검사(기준은 [security.md](security.md))가 모두 통과하는 것입니다.
`main` 에 병합하기 전에 `develop` 에서 아래 명령 하나로 확인합니다. 차례로 실행하고, 하나라도 실패하면 거기서 멈춥니다.

```bash
npm run check:release
```

### 자동 검사 (git 훅)

`main` 에서 병합 커밋을 만들 때 위 검사가 `.githooks/pre-merge-commit` 훅으로 **자동 실행**됩니다.
통과하지 못하면 병합 커밋이 만들어지지 않습니다. 미리 고쳐 두고 싶으면 `develop` 에서 `npm run check:release` 를 먼저 실행합니다.

- **설정:** `npm install` 때 `prepare` 스크립트(`scripts/setup-hooks.js`)가 `core.hooksPath` 를 `.githooks` 로 설정합니다.
  수동으로 하려면 `node scripts/setup-hooks.js` 를 실행합니다.
- **대상:** `main` 에서만 검사합니다. `develop`, `feature/*` 에서의 병합은 건너뜁니다.
- **실패했을 때:** 병합이 "진행 중" 상태로 남습니다. 취소하려면 `git merge --abort`, 원인을 고친 뒤 다시 병합합니다.
- **예외:** [security.md](security.md) 에 기록한 예외라면 `git merge --no-verify <브랜치>` 로 훅을 건너뜁니다.
- **한계**
  - 충돌을 직접 해결하고 `git commit` 으로 마무리하는 병합은 훅이 돌지 않습니다. 이때는 커밋 전에 직접 `npm run check:release` 를 실행합니다.
  - fast-forward 병합은 병합 커밋이 없어 훅이 돌지 않습니다. 그래서 항상 `--no-ff` 로 병합합니다.
  - 훅은 이 PC 안의 안전장치라 `--no-verify` 로 건너뛸 수 있습니다. 취약점 검사는 네트워크가 필요합니다.

## 흐름

```bash
# 새 실험 시작
git switch develop
git switch -c feature/my-experiment

# 실험 완료 후 develop 에 병합
git switch develop
git merge --no-ff feature/my-experiment
git branch -d feature/my-experiment   # 병합 직후 삭제

# 안정화되면 main 에 병합 (훅이 check:release 를 자동 실행, 실패하면 병합 커밋 안 만들어짐)
git switch main
git merge --no-ff develop

# 긴급 수정 (main 에서 따서 main, develop 양쪽에 병합)
git switch main
git switch -c hotfix/fix-name
# ...수정 후
git switch main    && git merge --no-ff hotfix/fix-name
git switch develop && git merge --no-ff hotfix/fix-name
git branch -d hotfix/fix-name         # 양쪽에 병합한 뒤 삭제
```
