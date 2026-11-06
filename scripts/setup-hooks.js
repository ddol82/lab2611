// npm install 직후(prepare)에 저장소의 git 훅 폴더(.githooks)를 쓰도록 설정한다.
// git 이 없거나 git 저장소가 아니면(예: 압축 파일로 받은 경우) 조용히 건너뛴다.
import { execFileSync } from 'node:child_process'

try {
  execFileSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' })
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'])
} catch {
  // 훅 설정은 선택 사항이므로 실패해도 설치를 막지 않는다.
}
