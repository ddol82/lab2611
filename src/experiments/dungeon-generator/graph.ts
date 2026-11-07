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

/** 격자에서 상하좌우로 걸어야 하는 칸 수(맨해튼 거리) */
export function manhattan(a: Cell, b: Cell): number {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col)
}

/** 두 방(여러 칸일 수 있음) 사이의 가장 가까운 칸 거리 */
export function roomDistance(a: readonly Cell[], b: readonly Cell[]): number {
  return Math.min(...a.flatMap((cellA) => b.map((cellB) => manhattan(cellA, cellB))))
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

/**
 * 고리(돌아가는 길)에 속한 방: 다리(끊으면 둘로 갈라지는 연결선)가 아닌 연결선의 양 끝 방.
 * 한 번의 깊이 우선 탐색(lowlink)으로 다리를 찾는다.
 */
export function findLoopRoomIds(
  roomCount: number,
  connections: readonly Connection[],
): Set<number> {
  const edgesOf: [next: number, edge: number][][] = Array.from({ length: roomCount }, () => [])
  connections.forEach((cn, edge) => {
    edgesOf[cn.a].push([cn.b, edge])
    edgesOf[cn.b].push([cn.a, edge])
  })

  const order = new Array<number>(roomCount).fill(-1) // 방문 순서
  const low = new Array<number>(roomCount).fill(0) // 되돌아갈 수 있는 가장 이른 방문 순서
  const bridges = new Set<number>()
  let clock = 0
  const visit = (room: number, viaEdge: number) => {
    order[room] = low[room] = clock++
    for (const [next, edge] of edgesOf[room]) {
      if (edge === viaEdge) continue
      if (order[next] === -1) {
        visit(next, edge)
        low[room] = Math.min(low[room], low[next])
        if (low[next] > order[room]) bridges.add(edge)
      } else {
        low[room] = Math.min(low[room], order[next])
      }
    }
  }
  for (let room = 0; room < roomCount; room++) if (order[room] === -1) visit(room, -1)

  const ids = new Set<number>()
  connections.forEach((cn, edge) => {
    if (!bridges.has(edge)) {
      ids.add(cn.a)
      ids.add(cn.b)
    }
  })
  return ids
}
