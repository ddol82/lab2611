import type { Cell, Connection } from './types.ts'

export const cellKey = (c: Cell): string => `${c.row},${c.col}`

// 위, 오른쪽, 아래, 왼쪽 순서. 이 순서가 바뀌면 같은 시드의 결과가 달라진다.
const STEPS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
]

/** 상하좌우로 이웃한 칸 중 격자 안에 있는 칸 */
export function neighborsOf(c: Cell, size: number): Cell[] {
  return STEPS.map(([dr, dc]) => ({ row: c.row + dr, col: c.col + dc })).filter(
    (n) => n.row >= 0 && n.row < size && n.col >= 0 && n.col < size,
  )
}

export function areAdjacent(a: Cell, b: Cell): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1
}

export function adjacencyList(roomCount: number, connections: readonly Connection[]): number[][] {
  const adjacency: number[][] = Array.from({ length: roomCount }, () => [])
  for (const { a, b } of connections) {
    adjacency[a].push(b)
    adjacency[b].push(a)
  }
  return adjacency
}

/** 방 0번에서 시작해 모든 방에 닿으면 true */
export function isConnected(roomCount: number, connections: readonly Connection[]): boolean {
  if (roomCount === 0) return true
  const adjacency = adjacencyList(roomCount, connections)
  const seen = new Set([0])
  const stack = [0]
  while (stack.length > 0) {
    for (const next of adjacency[stack.pop()!]) {
      if (!seen.has(next)) {
        seen.add(next)
        stack.push(next)
      }
    }
  }
  return seen.size === roomCount
}

/** 고리(돌아가는 길)에 속한 방: 그 연결을 빼도 여전히 모두 이어지는 연결선의 양 끝 방 */
export function findLoopRoomIds(
  roomCount: number,
  connections: readonly Connection[],
): Set<number> {
  const ids = new Set<number>()
  connections.forEach((connection, i) => {
    const rest = connections.filter((_, j) => j !== i)
    if (isConnected(roomCount, rest)) {
      ids.add(connection.a)
      ids.add(connection.b)
    }
  })
  return ids
}
