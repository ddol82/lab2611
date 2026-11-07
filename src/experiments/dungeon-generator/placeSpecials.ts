import type { DungeonConfig, SpecialRoomSpec } from './config.ts'
import { adjacencyList, findLoopRoomIds, roomDistance } from './graph.ts'
import type { Rng } from './rng.ts'
import type { DungeonDraft, RoomKind } from './types.ts'

/** 놓을 수 있는 자리가 좁을수록 작다. 좁은 종류부터 놓아야 넓은 종류가 자리를 빼앗지 않는다 */
function strictness(spec: SpecialRoomSpec): number {
  if (spec.deadEndOnly) return 0
  return spec.allowedInLoop ? 2 : 1
}

/**
 * ③ 특수방 고르기. 후보 방을 섞어 `specials` 표대로 종류를 배정하고 나머지는 일반방으로 둔다.
 * 고리에 들어갈 수 없는 종류는 고리 밖 방에서만, 막다른 방 전용 종류(deadEndOnly)는
 * 연결이 하나뿐인 방에서만 뽑는다. 서로 떨어져 있어야 하는 종류(separations, 예: 입구와 출구)는
 * 먼저 놓은 방에서 minDistance 이상 떨어진 방에서만 뽑는다. 자리가 모자라면 null.
 * 입력 draft 는 바꾸지 않는다.
 */
export function placeSpecials(
  rng: Rng,
  draft: DungeonDraft,
  config: DungeonConfig,
): DungeonDraft | null {
  const inLoop = findLoopRoomIds(draft.rooms.length, draft.connections)
  const degree = adjacencyList(draft.rooms.length, draft.connections).map((next) => next.length)
  const wanted = config.specials
    .flatMap((spec) => Array.from({ length: spec.count }, () => spec))
    .sort((a, b) => strictness(a) - strictness(b))

  const order = rng.shuffle(draft.rooms.map((room) => room.id))
  const kindOf = new Map<number, RoomKind>()

  // 이미 놓은 방 중에서, 이 종류와 서로 떨어져 있어야 하는 종류의 방에 너무 가까운 자리인지
  const tooClose = (spec: SpecialRoomSpec, candidate: number) =>
    config.separations.some(({ kinds, minDistance }) => {
      const other = kinds[0] === spec.kind ? kinds[1] : kinds[1] === spec.kind ? kinds[0] : null
      if (other === null) return false
      return [...kindOf].some(
        ([id, kind]) =>
          kind === other &&
          roomDistance(draft.rooms[id].cells, draft.rooms[candidate].cells) < minDistance,
      )
    })

  for (const spec of wanted) {
    const id = order.find((candidate) => {
      if (kindOf.has(candidate)) return false
      if (!spec.allowedInLoop && inLoop.has(candidate)) return false
      if (spec.deadEndOnly && degree[candidate] !== 1) return false
      if (tooClose(spec, candidate)) return false
      return true
    })
    if (id === undefined) return null
    kindOf.set(id, spec.kind)
  }
  return {
    ...draft,
    rooms: draft.rooms.map((room) => ({ ...room, kind: kindOf.get(room.id) ?? 'normal' })),
  }
}
