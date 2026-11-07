import type { DungeonConfig } from './config.ts'
import { cellKey, findLoopRoomIds, neighborsOf } from './graph.ts'
import type { Rng } from './rng.ts'
import type { Connection, DungeonDraft } from './types.ts'

/** 이웃해 있지만 길이 없는 방 쌍을 방 번호·방향 순으로 나열한다 (한 쌍은 한 번만) */
function unconnectedNeighbors(
  draft: DungeonDraft,
  connections: readonly Connection[],
): Connection[] {
  const roomAt = new Map<string, number>()
  for (const room of draft.rooms) for (const cell of room.cells) roomAt.set(cellKey(cell), room.id)
  const linked = new Set(connections.map((cn) => `${Math.min(cn.a, cn.b)}-${Math.max(cn.a, cn.b)}`))

  const pairs: Connection[] = []
  for (const room of draft.rooms) {
    for (const from of room.cells) {
      for (const to of neighborsOf(from, draft.size)) {
        const other = roomAt.get(cellKey(to))
        if (other === undefined || other <= room.id) continue
        if (!linked.has(`${room.id}-${other}`)) pairs.push({ a: room.id, b: other, from, to })
      }
    }
  }
  return pairs
}

/**
 * ② 고리 만들기. 이웃해 있지만 길이 없는 방 쌍 몇 곳에 길을 더해 돌아가는 길을 만든다.
 * 시도 횟수는 loops 설정 범위에서 정한다. 고리에 들어갈 수 없는 특수방이 앉을 고리 밖 방이
 * 모자라지면 그 길은 취소한다. 입력 draft 는 바꾸지 않는다.
 */
export function addLoops(rng: Rng, draft: DungeonDraft, config: DungeonConfig): DungeonDraft {
  const { minAttempts, maxAttempts } = config.loops
  const attempts = minAttempts + rng.int(maxAttempts - minAttempts + 1)
  const reserved = config.specials
    .filter((spec) => !spec.allowedInLoop)
    .reduce((sum, spec) => sum + spec.count, 0)

  let connections = [...draft.connections]
  for (let i = 0; i < attempts; i++) {
    const candidates = unconnectedNeighbors(draft, connections)
    if (candidates.length === 0) break
    const next = [...connections, rng.pick(candidates)]
    const outsideLoop = draft.rooms.length - findLoopRoomIds(draft.rooms.length, next).size
    if (outsideLoop >= reserved) connections = next
  }
  return { ...draft, connections }
}
