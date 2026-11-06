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
- 실험 브랜치 이름은 `src/experiments/<slug>/` 폴더 이름과 맞춥니다. 예: `feature/snake`
- 병합은 히스토리가 남도록 `git merge --no-ff <브랜치>` 를 사용합니다.
- **`develop` 에 병합한 직후 그 `feature/*` 브랜치를 지웁니다.** `hotfix/*` 는 `main` 과 `develop` 양쪽에 병합한 직후 지웁니다.
  `git branch -d` 는 병합되지 않은 브랜치는 거부하므로 안전합니다. 지워도 커밋과 히스토리는 `--no-ff` 병합 커밋에 남습니다.
  (원격 저장소를 쓰게 되면 `git push origin --delete <브랜치>` 로 원격 브랜치도 지웁니다.)
- 실험은 폴더가 서로 독립적이라 브랜치끼리 충돌할 일은 드뭅니다.
  (`src/index.css`, `README.md`, `docs/` 같은 공용 파일을 건드릴 때만 주의)

## 흐름

```bash
# 새 실험 시작
git switch develop
git switch -c feature/my-experiment

# 실험 완료 후 develop 에 병합
git switch develop
git merge --no-ff feature/my-experiment
git branch -d feature/my-experiment   # 병합 직후 삭제

# 안정화되면 main 에 병합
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
