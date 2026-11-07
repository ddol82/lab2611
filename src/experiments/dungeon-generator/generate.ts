import { addLoops } from './addLoops.ts'
import { resolveConfig } from './composition.ts'
import { DUNGEON_CONFIG, type DungeonConfig } from './config.ts'
import { growTree } from './growTree.ts'
import { mergeBigRoom } from './mergeBigRoom.ts'
import { placeSpecials } from './placeSpecials.ts'
import { createRng } from './rng.ts'
import { validateDungeon } from './rules.ts'
import type { Dungeon } from './types.ts'

/**
 * 시드에서 던전을 만든다. 같은 시드(와 같은 설정)는 항상 같은 구성·같은 던전이다.
 * 먼저 시드에서 구성을 정하고(composition.ts), 그 구성으로 아래 순서로 만든다.
 * ① 가지 나무 → ② 고리 → ③ 특수방 → ④ 큰 방 → ⑤ 규칙 검사.
 * 실패하면 같은 시드에서 시도 번호만 바꿔 maxRetries 번까지 다시 만들고,
 * 끝까지 실패하면 시드가 들어간 오류를 던진다. attempts 는 몇 번째 시도에 성공했는지다.
 */
export function generateDungeon(seed: string, baseConfig: DungeonConfig = DUNGEON_CONFIG): Dungeon {
  // 구성(칸 수, 보스·이벤트 수)은 시드만으로 한 번 정한다. 재시도해도 바뀌지 않는다
  const config = resolveConfig(seed, baseConfig)
  let lastProblem = '시도가 없음'
  for (let attempt = 0; attempt < config.maxRetries; attempt++) {
    const rng = createRng(seed, attempt)
    const tree = growTree(rng, config)
    if (tree === null) {
      lastProblem = `${config.totalCells}칸을 채우지 못함`
      continue
    }
    const placed = placeSpecials(rng, addLoops(rng, tree, config), config)
    if (placed === null) {
      lastProblem = '특수방을 놓을 고리 밖 방이 모자람'
      continue
    }
    const dungeon: Dungeon = { ...mergeBigRoom(rng, placed, config), seed, attempts: attempt + 1 }
    const violations = validateDungeon(dungeon, config)
    if (violations.length === 0) return dungeon
    lastProblem = violations[0]
  }
  throw new Error(`던전 생성 실패(시드 ${seed}, ${config.maxRetries}번 시도): ${lastProblem}`)
}
