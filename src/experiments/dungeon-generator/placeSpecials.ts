import type { DungeonConfig } from './config.ts'
import { findLoopRoomIds } from './graph.ts'
import type { Rng } from './rng.ts'
import type { DungeonDraft, RoomKind } from './types.ts'

/**
 * ③ 특수방 고르기. 후보 방을 섞어 `specials` 표대로 종류를 배정하고 나머지는 일반방으로 둔다.
 * 고리에 들어갈 수 없는 종류는 고리 밖 방에서만 뽑는다. 자리가 모자라면 null.
 * 입력 draft 는 바꾸지 않는다.
 */
export function placeSpecials(
  rng: Rng,
  draft: DungeonDraft,
  config: DungeonConfig,
): DungeonDraft | null {
  const inLoop = findLoopRoomIds(draft.rooms.length, draft.connections)
  // 고리에 못 들어가는 종류를 먼저 놓아야 다른 종류가 고리 밖 자리를 빼앗지 않는다
  const wanted = config.specials
    .flatMap((spec) => Array.from({ length: spec.count }, () => spec))
    .sort((a, b) => Number(a.allowedInLoop) - Number(b.allowedInLoop))

  const order = rng.shuffle(draft.rooms.map((room) => room.id))
  const kindOf = new Map<number, RoomKind>()
  for (const spec of wanted) {
    const id = order.find((candidate) => {
      return !kindOf.has(candidate) && (spec.allowedInLoop || !inLoop.has(candidate))
    })
    if (id === undefined) return null
    kindOf.set(id, spec.kind)
  }
  return {
    ...draft,
    rooms: draft.rooms.map((room) => ({ ...room, kind: kindOf.get(room.id) ?? 'normal' })),
  }
}
