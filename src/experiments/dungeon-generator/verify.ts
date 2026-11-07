// 던전 생성기 검증 스크립트. `npm run verify:dungeon` 으로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
import { addLoops } from './addLoops.ts'
import { DUNGEON_CONFIG, specialTotal } from './config.ts'
import { growTree } from './growTree.ts'
import {
  adjacencyList,
  areAdjacent,
  cellKey,
  findLoopRoomIds,
  isConnected,
  neighborsOf,
} from './graph.ts'
import { createRng } from './rng.ts'
import { DUNGEON_RULES, validateDungeon } from './rules.ts'
import { isValidSeed, normalizeSeedInput, randomSeed, resolveSeedParam } from './seed.ts'
import type { Connection, Dungeon, Room, RoomKind } from './types.ts'

const results: { name: string; error?: string }[] = []

function check(name: string, fn: () => void) {
  try {
    fn()
    results.push({ name })
    console.log(`✓ ${name}`)
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    results.push({ name, error })
    console.log(`✗ ${name}\n    ${error}`)
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function equal<T>(actual: T, expected: T, label = '') {
  if (actual !== expected) {
    throw new Error(
      `${label} 기대 ${JSON.stringify(expected)}, 실제 ${JSON.stringify(actual)}`.trim(),
    )
  }
}

function report() {
  const failed = results.filter((r) => r.error)
  console.log(`\n${results.length - failed.length}/${results.length} 통과`)
  if (failed.length > 0) throw new Error(`${failed.length}개 검사가 실패했습니다`)
}

const take = (rng: { next(): number }, n: number) => Array.from({ length: n }, () => rng.next())

// ---- Task 1: 난수 ----
check('rng: 같은 시드·시도는 같은 수열', () => {
  const a = createRng('7K3F9QZ2', 0)
  const b = createRng('7K3F9QZ2', 0)
  for (let i = 0; i < 20; i++) equal(a.next(), b.next(), `#${i}`)
})

check('rng: 시도 번호가 다르면 수열이 다름', () => {
  const a = take(createRng('7K3F9QZ2', 0), 20).join()
  const b = take(createRng('7K3F9QZ2', 1), 20).join()
  assert(a !== b, '시도 0 과 1 의 수열이 같음')
})

check('rng: 비슷한 시드(00000000/00000001)의 첫 값이 다름', () => {
  const a = createRng('00000000', 0).next()
  const b = createRng('00000001', 0).next()
  assert(a !== b, `첫 값이 같음: ${a}`)
})

check('rng: int는 [0,max), shuffle은 순열', () => {
  const rng = createRng('7K3F9QZ2', 0)
  for (let i = 0; i < 1000; i++) {
    const v = rng.int(8)
    assert(Number.isInteger(v) && v >= 0 && v < 8, `int(8) 범위 밖: ${v}`)
  }
  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  const shuffled = rng.shuffle(items)
  equal([...shuffled].sort((x, y) => x - y).join(), items.join(), 'shuffle 결과가 순열이 아님')
  equal(items.join(), '1,2,3,4,5,6,7,8,9,10', 'shuffle 이 원본을 바꿈')
})

check('rng: pick은 목록 안의 값, chance(0)은 항상 false, chance(1)은 항상 true', () => {
  const rng = createRng('7K3F9QZ2', 0)
  const items = ['a', 'b', 'c']
  for (let i = 0; i < 100; i++) {
    assert(items.includes(rng.pick(items)), 'pick 이 목록 밖의 값을 돌려줌')
    equal(rng.chance(0), false, 'chance(0)')
    equal(rng.chance(1), true, 'chance(1)')
  }
})

// ---- Task 1: 시드 입력 처리 ----
check('seed: normalizeSeedInput', () => {
  equal(normalizeSeedInput('abc-123 xyzQ9'), 'ABC123XY')
  equal(normalizeSeedInput('가나다'), '')
  equal(normalizeSeedInput('  7k3f9qz2extra'), '7K3F9QZ2')
  equal(normalizeSeedInput('ßıſ'), '', '유니코드 대문자 변환으로 허용 문자가 생기면 안 됨')
})

check('seed: isValidSeed', () => {
  equal(isValidSeed('7K3F9QZ2'), true)
  equal(isValidSeed('7k3f9qz2'), false)
  equal(isValidSeed('7K3F9QZ'), false)
  equal(isValidSeed('7K3F9QZ22'), false)
})

check('seed: resolveSeedParam', () => {
  equal(resolveSeedParam('7k3f9qz2'), '7K3F9QZ2')
  equal(resolveSeedParam('7K3F9QZ2'), '7K3F9QZ2')
  equal(resolveSeedParam('abc'), null)
  equal(resolveSeedParam(null), null)
  equal(resolveSeedParam('가나다라마바사아'), null)
})

check('seed: randomSeed 100회가 모두 유효', () => {
  for (let i = 0; i < 100; i++) {
    const s = randomSeed()
    assert(isValidSeed(s), `유효하지 않은 시드: ${s}`)
  }
})

// ---- Task 2: 기준 던전(손으로 만든 정답) ----
type CellSpec = [number, number, RoomKind]
type Link = [number, number, number, number]

const SPECIAL_CELLS: CellSpec[] = [
  [7, 1, 'start'],
  [1, 7, 'end'],
  [3, 0, 'event'],
  [4, 6, 'event'],
  [2, 1, 'boss'],
  [0, 3, 'secret'],
]
const NORMAL_CELLS: [number, number][] = [
  [6, 1],
  [5, 1],
  [5, 2],
  [5, 3],
  [4, 3],
  [3, 3],
  [3, 4],
  [3, 5],
  [2, 5],
  [1, 5],
  [1, 6],
  [6, 0],
  [5, 0],
  [4, 0],
  [5, 4],
  [5, 5],
  [5, 6],
  [2, 3],
  [2, 2],
  [4, 5],
  [0, 5],
  [0, 4],
  [7, 2],
  [7, 3],
  [7, 4],
]
const LINKS: Link[] = (
  '7,1-6,1 6,1-5,1 5,1-5,2 5,2-5,3 5,3-4,3 4,3-3,3 3,3-3,4 3,4-3,5 3,5-2,5 2,5-1,5 1,5-1,6 1,6-1,7 ' +
  '6,1-6,0 6,0-5,0 5,0-4,0 4,0-3,0 5,3-5,4 5,4-5,5 5,5-5,6 5,6-4,6 3,3-2,3 2,3-2,2 2,2-2,1 3,5-4,5 ' +
  '1,5-0,5 0,5-0,4 0,4-0,3 7,1-7,2 7,2-7,3 7,3-7,4 5,0-5,1 4,5-5,5'
)
  .split(' ')
  .map((s) => s.split('-').flatMap((p) => p.split(',').map(Number)) as Link)

/** 기준 칸 목록. overrides 는 "행,열" → 종류로 일부 칸의 종류를 바꾼다 */
function fixtureCells(overrides: Record<string, RoomKind> = {}): CellSpec[] {
  const all: CellSpec[] = [
    ...SPECIAL_CELLS,
    ...NORMAL_CELLS.map(([r, c]): CellSpec => [r, c, 'normal']),
  ]
  return all.map(([r, c, kind]) => [r, c, overrides[cellKey({ row: r, col: c })] ?? kind])
}

/**
 * 칸·연결 목록에서 던전을 만든다. 칸 하나가 방 하나이고, bigRoomAt=[r,c] 면
 * 그 좌상단 2×2 칸의 방 4개를 하나로 합쳐 방 번호를 0부터 다시 매기고 안쪽 연결을 지운다.
 */
function buildDungeon(cells: CellSpec[], links: Link[], bigRoomAt?: [number, number]): Dungeon {
  const indexAt = (r: number, c: number) => cells.findIndex(([cr, cc]) => cr === r && cc === c)
  let rooms: Room[] = cells.map(([row, col, kind], id) => ({ id, kind, cells: [{ row, col }] }))
  let connections: Connection[] = links.map(([r1, c1, r2, c2]) => ({
    a: indexAt(r1, c1),
    b: indexAt(r2, c2),
    from: { row: r1, col: c1 },
    to: { row: r2, col: c2 },
  }))

  if (bigRoomAt) {
    const [r, c] = bigRoomAt
    const block = [
      { row: r, col: c },
      { row: r, col: c + 1 },
      { row: r + 1, col: c },
      { row: r + 1, col: c + 1 },
    ]
    const ids = block.map((cell) => indexAt(cell.row, cell.col))
    const keep = Math.min(...ids)
    rooms = rooms
      .filter((room) => room.id === keep || !ids.includes(room.id))
      .map((room) => (room.id === keep ? { id: keep, kind: 'normal', cells: block } : room))
    connections = connections
      .filter((cn) => !(ids.includes(cn.a) && ids.includes(cn.b)))
      .map((cn) => ({
        ...cn,
        a: ids.includes(cn.a) ? keep : cn.a,
        b: ids.includes(cn.b) ? keep : cn.b,
      }))
    const newId = new Map(rooms.map((room, i) => [room.id, i]))
    rooms = rooms.map((room, i) => ({ ...room, id: i }))
    connections = connections.map((cn) => ({ ...cn, a: newId.get(cn.a)!, b: newId.get(cn.b)! }))
  }
  return { size: 8, seed: 'FIXTURE0', attempts: 1, rooms, connections }
}

const merged = () => buildDungeon(fixtureCells(), LINKS, [5, 0])
const unmerged = () => buildDungeon(fixtureCells(), LINKS)
const hasViolation = (violations: string[], rule: string) =>
  violations.some((v) => v.startsWith(`[${rule}]`))

// ---- Task 2: 그래프 보조 ----
check('graph: neighborsOf 는 위·오른쪽·아래·왼쪽 순이고 격자 안만', () => {
  const json = (cells: unknown) => JSON.stringify(cells)
  equal(
    json(neighborsOf({ row: 3, col: 3 }, 8)),
    json([
      { row: 2, col: 3 },
      { row: 3, col: 4 },
      { row: 4, col: 3 },
      { row: 3, col: 2 },
    ]),
  )
  equal(
    json(neighborsOf({ row: 0, col: 0 }, 8)),
    json([
      { row: 0, col: 1 },
      { row: 1, col: 0 },
    ]),
  )
  equal(
    json(neighborsOf({ row: 7, col: 7 }, 8)),
    json([
      { row: 6, col: 7 },
      { row: 7, col: 6 },
    ]),
  )
})

check('graph: areAdjacent 는 상하좌우만 true', () => {
  const o = { row: 0, col: 0 }
  equal(areAdjacent(o, { row: 0, col: 1 }), true)
  equal(areAdjacent(o, { row: 1, col: 0 }), true)
  equal(areAdjacent(o, { row: 1, col: 1 }), false)
  equal(areAdjacent(o, o), false)
})

check('graph: adjacencyList 는 양방향', () => {
  const d = merged()
  const adj = adjacencyList(d.rooms.length, d.connections)
  for (const cn of d.connections) {
    assert(
      adj[cn.a].includes(cn.b) && adj[cn.b].includes(cn.a),
      `연결 ${cn.a}-${cn.b} 가 한쪽 방향뿐`,
    )
  }
})

check('graph: isConnected 는 기준 던전에서 true, 연결 하나를 빼면 false', () => {
  const d = merged()
  equal(isConnected(d.rooms.length, d.connections), true)
  equal(isConnected(d.rooms.length, d.connections.slice(1)), false, '시작방 연결을 뺐는데')
})

check('graph: findLoopRoomIds — 합치기 전 12칸, 합친 뒤 8칸, 시작방은 고리 밖', () => {
  const before = unmerged()
  const after = merged()
  equal(findLoopRoomIds(before.rooms.length, before.connections).size, 12)
  equal(findLoopRoomIds(after.rooms.length, after.connections).size, 8)
  const start = before.rooms.find((r) => r.kind === 'start')!
  assert(
    !findLoopRoomIds(before.rooms.length, before.connections).has(start.id),
    '시작방이 고리 안',
  )
})

// ---- Task 2: 규칙 검사 ----
check('rules: 기준 던전은 위반 0건', () => {
  const violations = validateDungeon(merged(), DUNGEON_CONFIG)
  assert(violations.length === 0, violations.join(' / '))
})

check('rules: 규칙 목록의 이름이 계획과 같음', () => {
  equal(
    DUNGEON_RULES.map((r) => r.name).join(','),
    '칸 수,종류별 개수,격자 안·칸 겹침 없음,연결은 이웃한 칸끼리,모든 방이 이어짐,고리에는 허용된 방만,큰 방 모양과 개수,큰 방 없이 2×2 고리 없음',
  )
})

check("rules: 보스방이 고리 안이면 '고리에는 허용된 방만'", () => {
  const cells = fixtureCells({ '2,1': 'normal', '3,4': 'boss' })
  const violations = validateDungeon(buildDungeon(cells, LINKS, [5, 0]), DUNGEON_CONFIG)
  assert(hasViolation(violations, '고리에는 허용된 방만'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 연결을 끊으면 '모든 방이 이어짐'", () => {
  const links = LINKS.filter((l) => !(l[0] === 2 && l[1] === 3 && l[2] === 2 && l[3] === 2))
  const violations = validateDungeon(buildDungeon(fixtureCells(), links, [5, 0]), DUNGEON_CONFIG)
  assert(hasViolation(violations, '모든 방이 이어짐'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 떨어진 칸 연결은 '연결은 이웃한 칸끼리'", () => {
  const links: Link[] = [...LINKS, [7, 4, 5, 6]]
  const violations = validateDungeon(buildDungeon(fixtureCells(), links, [5, 0]), DUNGEON_CONFIG)
  assert(hasViolation(violations, '연결은 이웃한 칸끼리'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 일반방 하나를 빼면 '칸 수'", () => {
  const cells = fixtureCells().filter(([r, c]) => !(r === 7 && c === 4))
  const links = LINKS.filter((l) => !(l[2] === 7 && l[3] === 4))
  const violations = validateDungeon(buildDungeon(cells, links, [5, 0]), DUNGEON_CONFIG)
  assert(hasViolation(violations, '칸 수'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 큰 방이 최대 개수를 넘으면 '큰 방 모양과 개수'", () => {
  const config = { ...DUNGEON_CONFIG, bigRoom: { ...DUNGEON_CONFIG.bigRoom, maxCount: 0 } }
  const violations = validateDungeon(merged(), config)
  assert(hasViolation(violations, '큰 방 모양과 개수'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 큰 방이 2×2 모양이 아니면 '큰 방 모양과 개수'", () => {
  const d = merged()
  const big = d.rooms.find((r) => r.cells.length === 4)!
  big.cells = [0, 1, 2, 3].map((col) => ({ row: 5, col }))
  const violations = validateDungeon(d, DUNGEON_CONFIG)
  assert(hasViolation(violations, '큰 방 모양과 개수'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 합치지 않은 기준 던전은 '큰 방 없이 2×2 고리 없음'", () => {
  const violations = validateDungeon(unmerged(), DUNGEON_CONFIG)
  assert(
    hasViolation(violations, '큰 방 없이 2×2 고리 없음'),
    `위반이 없음: ${violations.join(' / ')}`,
  )
})

// ---- Task 3: 가지 나무 키우기, 고리 만들기 ----
/** i 로 만든 8자리 36진수 시드. 곱할 수가 36^8 과 서로소라서 서로 다른 i 는 서로 다른 시드가 된다 */
function seedFromIndex(i: number): string {
  const n = (BigInt(i) * 2654435761n + 12345n) % 36n ** 8n
  return n.toString(36).toUpperCase().padStart(8, '0')
}

const SAMPLE = Array.from({ length: 200 }, (_, i) => seedFromIndex(i))

check('seedFromIndex: 8자리 유효 시드이고 서로 다름', () => {
  assert(SAMPLE.every(isValidSeed), '유효하지 않은 시드가 있음')
  equal(new Set(SAMPLE).size, SAMPLE.length, '중복 시드')
})

check('growTree: 31칸, 연결 30개, 모두 이어진 나무', () => {
  let nulls = 0
  for (const seed of SAMPLE) {
    const tree = growTree(createRng(seed, 0), DUNGEON_CONFIG)
    if (tree === null) {
      nulls++
      continue
    }
    equal(tree.rooms.length, 31, `${seed} 방 수`)
    equal(tree.connections.length, 30, `${seed} 연결 수`)
    equal(isConnected(tree.rooms.length, tree.connections), true, `${seed} 연결성`)
  }
  assert(
    nulls <= SAMPLE.length * 0.05,
    `31칸을 못 채운 경우가 너무 많음: ${nulls}/${SAMPLE.length}`,
  )
})

check('growTree: 연결은 이웃한 칸끼리, 칸 겹침 없음, 격자 안', () => {
  for (const seed of SAMPLE) {
    const tree = growTree(createRng(seed, 0), DUNGEON_CONFIG)
    if (tree === null) continue
    const seen = new Set<string>()
    for (const room of tree.rooms) {
      const cell = room.cells[0]
      assert(cell.row >= 0 && cell.row < 8 && cell.col >= 0 && cell.col < 8, `${seed} 격자 밖`)
      assert(!seen.has(cellKey(cell)), `${seed} 칸 겹침`)
      seen.add(cellKey(cell))
    }
    for (const cn of tree.connections)
      assert(areAdjacent(cn.from, cn.to), `${seed} 이웃하지 않은 연결`)
  }
})

check('growTree: 같은 rng 시드면 같은 결과', () => {
  for (const seed of SAMPLE.slice(0, 30)) {
    const a = JSON.stringify(growTree(createRng(seed, 0), DUNGEON_CONFIG))
    const b = JSON.stringify(growTree(createRng(seed, 0), DUNGEON_CONFIG))
    equal(a, b, seed)
  }
})

/** 시드별로 가지 나무에 고리를 더한 초안. 나무를 못 만든 시드는 건너뛴다 */
function withLoops(config = DUNGEON_CONFIG) {
  return SAMPLE.flatMap((seed) => {
    const rng = createRng(seed, 0)
    const tree = growTree(rng, config)
    return tree === null ? [] : [{ seed, tree, looped: addLoops(rng, tree, config) }]
  })
}

check('addLoops: 연결이 30개 이상, 중복 연결 없음, 모두 이어짐', () => {
  for (const { seed, looped } of withLoops()) {
    assert(looped.connections.length >= 30, `${seed} 연결이 줄었음`)
    const pairs = looped.connections.map((cn) => `${Math.min(cn.a, cn.b)}-${Math.max(cn.a, cn.b)}`)
    equal(new Set(pairs).size, pairs.length, `${seed} 중복 연결`)
    equal(isConnected(looped.rooms.length, looped.connections), true, `${seed} 연결성`)
    for (const cn of looped.connections)
      assert(areAdjacent(cn.from, cn.to), `${seed} 이웃하지 않은 연결`)
  }
})

check('addLoops: 고리 밖 방이 항상 특수방 수(6) 이상', () => {
  for (const { seed, looped } of withLoops()) {
    const outside =
      looped.rooms.length - findLoopRoomIds(looped.rooms.length, looped.connections).size
    assert(outside >= specialTotal(DUNGEON_CONFIG), `${seed} 고리 밖 방이 ${outside}개`)
  }
})

check('addLoops: 입력 draft는 바뀌지 않음', () => {
  for (const seed of SAMPLE.slice(0, 50)) {
    const rng = createRng(seed, 0)
    const tree = growTree(rng, DUNGEON_CONFIG)
    if (tree === null) continue
    const before = JSON.stringify(tree)
    addLoops(rng, tree, DUNGEON_CONFIG)
    equal(JSON.stringify(tree), before, seed)
  }
})

check('addLoops: 200개 중 고리가 있는 던전과 없는 던전이 모두 있음', () => {
  const all = withLoops()
  const looped = all.filter(({ looped }) => looped.connections.length > 30).length
  assert(looped > 0, '고리가 있는 던전이 하나도 없음')
  assert(looped < all.length, '고리가 없는 던전이 하나도 없음')
})

check('addLoops: 특수방 자리가 모자라지면 고리를 모두 취소', () => {
  const config = {
    ...DUNGEON_CONFIG,
    specials: [{ kind: 'start' as const, count: 30, allowedInLoop: false }],
    loops: { minAttempts: 4, maxAttempts: 4 },
  }
  for (const { seed, looped } of withLoops(config).slice(0, 50)) {
    equal(looped.connections.length, 30, `${seed} 고리가 취소되지 않음`)
  }
})

report()
