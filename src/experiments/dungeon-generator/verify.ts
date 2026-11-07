// 던전 생성기 검증 스크립트. `npm run verify:dungeon` 으로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
import { addLoops } from './addLoops.ts'
import {
  FAVORITE_LIMIT,
  canToggleFavorite,
  loadFavorites,
  saveFavorites,
  toggleFavorite,
} from './favoriteSeeds.ts'
import { compositionOf, resolveConfig, rollComposition } from './composition.ts'
import { DUNGEON_CONFIG, DUNGEON_VARIATION, specialTotal, uniformChoices } from './config.ts'
import { generateDungeon } from './generate.ts'
import { growTree } from './growTree.ts'
import { findBigRoomCandidates, mergeBigRoom } from './mergeBigRoom.ts'
import { placeSpecials } from './placeSpecials.ts'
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
import {
  canTypeIntoSeed,
  isValidSeed,
  normalizeSeedInput,
  normalizeSeedWithCaret,
  randomSeed,
  resolveSeedParam,
} from './seed.ts'
import {
  HISTORY_LIMIT,
  addToHistory,
  loadHistory,
  parseHistory,
  saveHistory,
} from './seedHistory.ts'
import type { Connection, Dungeon, DungeonDraft, Room, RoomKind } from './types.ts'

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

// ---- 시드 히스토리 ----
const seedOf = (i: number) => `SEED${String(i).padStart(4, '0')}`

/** 저장소 흉내. throws 가 true 면 접근할 때마다 던진다 (사생활 보호 모드·저장 공간 부족 등) */
function fakeStorage(initial: Record<string, string> = {}, throws = false) {
  const data = new Map(Object.entries(initial))
  const fail = () => {
    if (throws) throw new Error('저장소를 쓸 수 없음')
  }
  return {
    data,
    getItem(key: string) {
      fail()
      return data.get(key) ?? null
    },
    setItem(key: string, value: string) {
      fail()
      data.set(key, value)
    },
  }
}

check('history: 새 시드는 맨 앞에 들어감', () => {
  equal(addToHistory(['AAAAAAAA', 'BBBBBBBB'], 'CCCCCCCC').join(), 'CCCCCCCC,AAAAAAAA,BBBBBBBB')
  equal(addToHistory([], 'AAAAAAAA').join(), 'AAAAAAAA')
})

check('history: 이미 있는 시드는 중복 없이 제자리에 그대로 둠', () => {
  const history = ['AAAAAAAA', 'BBBBBBBB', 'CCCCCCCC']
  equal(addToHistory(history, 'CCCCCCCC').join(), 'AAAAAAAA,BBBBBBBB,CCCCCCCC')
  equal(addToHistory(history, 'BBBBBBBB').join(), 'AAAAAAAA,BBBBBBBB,CCCCCCCC')
  equal(addToHistory(history, 'AAAAAAAA').join(), 'AAAAAAAA,BBBBBBBB,CCCCCCCC')
})

check('history: 최근 10개만 남기고 오래된 것부터 빠짐', () => {
  equal(HISTORY_LIMIT, 10)
  let history: string[] = []
  for (let i = 0; i < 15; i++) history = addToHistory(history, seedOf(i))
  equal(history.length, 10)
  equal(history[0], seedOf(14), '가장 최근')
  equal(history[9], seedOf(5), '가장 오래된 남은 것')
  // 이미 가득 찬 목록에 기존 시드를 다시 넣어도 아무것도 빠지지 않는다
  const full = Array.from({ length: 10 }, (_, i) => seedOf(i))
  equal(addToHistory(full, seedOf(9)).join(), full.join())
})

check('history: addToHistory 는 입력 배열을 바꾸지 않음', () => {
  const original = ['AAAAAAAA', 'BBBBBBBB']
  addToHistory(original, 'BBBBBBBB')
  addToHistory(original, 'CCCCCCCC')
  equal(original.join(), 'AAAAAAAA,BBBBBBBB')
})

check('history: parseHistory 는 망가진 값을 걸러 냄', () => {
  equal(parseHistory(null).length, 0, 'null')
  equal(parseHistory('').length, 0, '빈 문자열')
  equal(parseHistory('{깨진 json').length, 0, '깨진 JSON')
  equal(parseHistory('{"a":1}').length, 0, '배열이 아님')
  equal(parseHistory('"AAAAAAAA"').length, 0, '문자열')
  equal(
    parseHistory(
      JSON.stringify(['AAAAAAAA', 5, null, 'abc', 'bbbbbbbb', 'BBBBBBBB', 'AAAAAAAA']),
    ).join(),
    'AAAAAAAA,BBBBBBBB',
    '유효한 시드만, 중복 제거',
  )
  const many = Array.from({ length: 30 }, (_, i) => seedOf(i))
  equal(parseHistory(JSON.stringify(many)).length, 10, '10개로 자름')
  equal(parseHistory(JSON.stringify(many))[0], seedOf(0), '앞쪽(최근)이 남음')
})

check('history: 저장하고 다시 읽으면 같은 목록', () => {
  const storage = fakeStorage()
  const history = ['CCCCCCCC', 'BBBBBBBB', 'AAAAAAAA']
  saveHistory(storage, history)
  equal(loadHistory(storage).join(), history.join())
  equal(loadHistory(fakeStorage()).length, 0, '저장한 적 없으면 빈 목록')
})

check('history: 저장소를 쓸 수 없어도 던지지 않음', () => {
  const broken = fakeStorage({}, true)
  equal(loadHistory(broken).length, 0, '읽기')
  saveHistory(broken, ['AAAAAAAA']) // 던지면 검사 실패
  equal(loadHistory(null).length, 0, '저장소가 없는 환경')
  saveHistory(null, ['AAAAAAAA'])
})

// ---- 관심 시드 ----
check('favorites: 추가하면 맨 앞에 들어가고, 한 번 더 토글하면 빠짐', () => {
  const added = toggleFavorite(['AAAAAAAA', 'BBBBBBBB'], 'CCCCCCCC')
  equal(added.join(), 'CCCCCCCC,AAAAAAAA,BBBBBBBB')
  equal(toggleFavorite(added, 'CCCCCCCC').join(), 'AAAAAAAA,BBBBBBBB')
  equal(toggleFavorite(added, 'AAAAAAAA').join(), 'CCCCCCCC,BBBBBBBB', '가운데 것도 제거')
  equal(toggleFavorite([], 'AAAAAAAA').join(), 'AAAAAAAA')
})

check('favorites: 10개가 차면 새 시드는 들어가지 않고 목록은 그대로', () => {
  equal(FAVORITE_LIMIT, 10)
  let favorites: string[] = []
  for (let i = 0; i < 10; i++) favorites = toggleFavorite(favorites, seedOf(i))
  equal(favorites.length, 10)
  equal(favorites[0], seedOf(9), '가장 최근에 넣은 것이 맨 앞')
  const blocked = toggleFavorite(favorites, seedOf(99))
  equal(blocked.join(), favorites.join(), '가득 차면 오래된 것을 밀어내지 않고 그대로')
  assert(!blocked.includes(seedOf(99)), '넘치는 시드가 들어감')
  equal(canToggleFavorite(favorites, seedOf(99)), false, '가득 차서 추가 불가')
  equal(canToggleFavorite(favorites, seedOf(3)), true, '이미 있는 시드는 해제할 수 있음')
  equal(canToggleFavorite(favorites.slice(1), seedOf(99)), true, '9개면 추가 가능')
  // 가득 찬 목록에서 하나를 빼면 다시 추가할 수 있다
  const freed = toggleFavorite(favorites, seedOf(3))
  equal(freed.length, 9)
  equal(toggleFavorite(freed, seedOf(99))[0], seedOf(99))
})

check('favorites: toggleFavorite 는 입력 배열을 바꾸지 않음', () => {
  const original = ['AAAAAAAA', 'BBBBBBBB']
  toggleFavorite(original, 'AAAAAAAA')
  toggleFavorite(original, 'CCCCCCCC')
  equal(original.join(), 'AAAAAAAA,BBBBBBBB')
})

check('favorites: 저장하고 다시 읽으면 같은 목록, 망가진 값은 걸러 냄', () => {
  const storage = fakeStorage()
  saveFavorites(storage, ['CCCCCCCC', 'BBBBBBBB', 'AAAAAAAA'])
  equal(loadFavorites(storage).join(), 'CCCCCCCC,BBBBBBBB,AAAAAAAA')
  equal(loadFavorites(fakeStorage()).length, 0, '저장한 적 없으면 빈 목록')
  const key = [...storage.data.keys()][0]
  const broken = (raw: string) => loadFavorites(fakeStorage({ [key]: raw })).join()
  equal(broken('{깨진 json'), '', '깨진 JSON')
  equal(broken('{"a":1}'), '', '배열이 아님')
  equal(broken(JSON.stringify(['AAAAAAAA', 5, 'abc', 'AAAAAAAA', 'BBBBBBBB'])), 'AAAAAAAA,BBBBBBBB')
  const many = Array.from({ length: 30 }, (_, i) => seedOf(i))
  equal(broken(JSON.stringify(many)).split(',').length, 10, '10개로 자름')
})

check('favorites: 최근 시드와 같은 저장소에 따로 저장됨', () => {
  const storage = fakeStorage()
  saveHistory(storage, ['AAAAAAAA', 'BBBBBBBB'])
  saveFavorites(storage, ['CCCCCCCC'])
  equal(storage.data.size, 2, '저장 키가 서로 달라야 함')
  equal(loadHistory(storage).join(), 'AAAAAAAA,BBBBBBBB')
  equal(loadFavorites(storage).join(), 'CCCCCCCC')
})

check('favorites: 저장소를 쓸 수 없어도 던지지 않음', () => {
  const broken = fakeStorage({}, true)
  equal(loadFavorites(broken).length, 0, '읽기')
  saveFavorites(broken, ['AAAAAAAA']) // 던지면 검사 실패
  equal(loadFavorites(null).length, 0, '저장소가 없는 환경')
  saveFavorites(null, ['AAAAAAAA'])
})

// ---- Task 2: 기준 던전(손으로 만든 정답) ----
type CellSpec = [number, number, RoomKind]
type Link = [number, number, number, number]

const SPECIAL_CELLS: CellSpec[] = [
  [7, 4, 'start'], // 막다른 방 (입구와 출구는 막다른 방에 둔다)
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
  [7, 1],
  [7, 2],
  [7, 3],
]
/** "행,열-행,열 행,열-행,열 …" 형태의 글자를 연결 목록으로 바꾼다 */
function parseLinks(text: string): Link[] {
  return text.split(' ').map((s) => s.split('-').flatMap((p) => p.split(',').map(Number)) as Link)
}

const LINKS: Link[] = parseLinks(
  '7,1-6,1 6,1-5,1 5,1-5,2 5,2-5,3 5,3-4,3 4,3-3,3 3,3-3,4 3,4-3,5 3,5-2,5 2,5-1,5 1,5-1,6 1,6-1,7 ' +
    '6,1-6,0 6,0-5,0 5,0-4,0 4,0-3,0 5,3-5,4 5,4-5,5 5,5-5,6 5,6-4,6 3,3-2,3 2,3-2,2 2,2-2,1 3,5-4,5 ' +
    '1,5-0,5 0,5-0,4 0,4-0,3 7,1-7,2 7,2-7,3 7,3-7,4 5,0-5,1 4,5-5,5',
)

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
// 손으로 만든 기준 던전은 31칸이다. 실제 설정(DUNGEON_CONFIG)의 칸 수를 바꿔도 이 검사들이
// 깨지지 않도록, 기준 던전을 검증할 때는 칸 수를 31로 맞춘 이 설정을 쓴다.
// 구성 가변(variation)은 끄고 31칸·고정 개수로 검사한다.
const FIXTURE_CONFIG = { ...DUNGEON_CONFIG, totalCells: 31, variation: null }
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
  const violations = validateDungeon(merged(), FIXTURE_CONFIG)
  assert(violations.length === 0, violations.join(' / '))
})

check('rules: 규칙 목록의 이름이 계획과 같음', () => {
  equal(
    DUNGEON_RULES.map((r) => r.name).join(','),
    '칸 수,구성이 허용 범위 안,종류별 개수,격자 안·칸 겹침 없음,연결은 이웃한 칸끼리,중복 연결 없음,모든 방이 이어짐,고리에는 허용된 방만,막다른 방 전용 종류,떨어져 있어야 하는 종류,큰 방 모양과 개수,큰 방 없이 2×2 고리 없음',
  )
})

check("rules: 보스방이 고리 안이면 '고리에는 허용된 방만'", () => {
  const cells = fixtureCells({ '2,1': 'normal', '3,4': 'boss' })
  const violations = validateDungeon(buildDungeon(cells, LINKS, [5, 0]), FIXTURE_CONFIG)
  assert(hasViolation(violations, '고리에는 허용된 방만'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 연결을 끊으면 '모든 방이 이어짐'", () => {
  const links = LINKS.filter((l) => !(l[0] === 2 && l[1] === 3 && l[2] === 2 && l[3] === 2))
  const violations = validateDungeon(buildDungeon(fixtureCells(), links, [5, 0]), FIXTURE_CONFIG)
  assert(hasViolation(violations, '모든 방이 이어짐'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 떨어진 칸 연결은 '연결은 이웃한 칸끼리'", () => {
  const links: Link[] = [...LINKS, [7, 4, 5, 6]]
  const violations = validateDungeon(buildDungeon(fixtureCells(), links, [5, 0]), FIXTURE_CONFIG)
  assert(hasViolation(violations, '연결은 이웃한 칸끼리'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 일반방 하나를 빼면 '칸 수'", () => {
  const cells = fixtureCells().filter(([r, c]) => !(r === 7 && c === 4))
  const links = LINKS.filter((l) => !(l[2] === 7 && l[3] === 4))
  const violations = validateDungeon(buildDungeon(cells, links, [5, 0]), FIXTURE_CONFIG)
  assert(hasViolation(violations, '칸 수'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 큰 방이 최대 개수를 넘으면 '큰 방 모양과 개수'", () => {
  const config = { ...FIXTURE_CONFIG, bigRoom: { ...FIXTURE_CONFIG.bigRoom, maxCount: 0 } }
  const violations = validateDungeon(merged(), config)
  assert(hasViolation(violations, '큰 방 모양과 개수'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 큰 방이 2×2 모양이 아니면 '큰 방 모양과 개수'", () => {
  const d = merged()
  const big = d.rooms.find((r) => r.cells.length === 4)!
  big.cells = [0, 1, 2, 3].map((col) => ({ row: 5, col }))
  const violations = validateDungeon(d, FIXTURE_CONFIG)
  assert(hasViolation(violations, '큰 방 모양과 개수'), `위반이 없음: ${violations.join(' / ')}`)
})

check("rules: 합치지 않은 기준 던전은 '큰 방 없이 2×2 고리 없음'", () => {
  const violations = validateDungeon(unmerged(), FIXTURE_CONFIG)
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

check('growTree: 목표 칸 수만큼의 방, 연결은 칸 수 - 1개, 모두 이어진 나무', () => {
  let nulls = 0
  for (const seed of SAMPLE) {
    const tree = growTree(createRng(seed, 0), DUNGEON_CONFIG)
    if (tree === null) {
      nulls++
      continue
    }
    equal(tree.rooms.length, DUNGEON_CONFIG.totalCells, `${seed} 방 수`)
    equal(tree.connections.length, DUNGEON_CONFIG.totalCells - 1, `${seed} 연결 수`)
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

check('addLoops: 연결이 칸 수 - 1개 이상, 중복 연결 없음, 모두 이어짐', () => {
  for (const { seed, looped } of withLoops()) {
    assert(looped.connections.length >= DUNGEON_CONFIG.totalCells - 1, `${seed} 연결이 줄었음`)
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
  const looped = all.filter(
    ({ looped }) => looped.connections.length > DUNGEON_CONFIG.totalCells - 1,
  ).length
  assert(looped > 0, '고리가 있는 던전이 하나도 없음')
  assert(looped < all.length, '고리가 없는 던전이 하나도 없음')
})

check('addLoops: 특수방 자리가 모자라지면 고리를 모두 취소', () => {
  const config = {
    ...DUNGEON_CONFIG,
    specials: [
      { kind: 'start' as const, count: DUNGEON_CONFIG.totalCells - 1, allowedInLoop: false },
    ],
    loops: { minAttempts: 4, maxAttempts: 4 },
  }
  for (const { seed, looped } of withLoops(config).slice(0, 50)) {
    equal(looped.connections.length, DUNGEON_CONFIG.totalCells - 1, `${seed} 고리가 취소되지 않음`)
  }
})

// ---- Task 4: 특수방 고르기, 큰 방 합치기 ----
/** 가지 나무 → 고리 → 특수방까지 만든 초안. 나무나 배치에 실패한 시드는 건너뛴다 */
function placedDrafts() {
  return SAMPLE.flatMap((seed) => {
    const rng = createRng(seed, 0)
    const tree = growTree(rng, DUNGEON_CONFIG)
    if (tree === null) return []
    const placed = placeSpecials(rng, addLoops(rng, tree, DUNGEON_CONFIG), DUNGEON_CONFIG)
    return placed === null ? [] : [{ seed, rng, placed }]
  })
}

check('placeSpecials: 종류별 개수와 나머지 일반방', () => {
  const drafts = placedDrafts()
  assert(drafts.length >= SAMPLE.length * 0.9, `배치에 성공한 시드가 너무 적음: ${drafts.length}`)
  for (const { seed, placed } of drafts) {
    const count = (kind: RoomKind) => placed.rooms.filter((r) => r.kind === kind).length
    equal(
      ['start', 'end', 'boss', 'event', 'secret', 'normal'].map((k) => count(k as RoomKind)).join(),
      `1,1,1,2,1,${DUNGEON_CONFIG.totalCells - specialTotal(DUNGEON_CONFIG)}`,
      seed,
    )
  }
})

check('placeSpecials: 특수방은 모두 고리 밖', () => {
  for (const { seed, placed } of placedDrafts()) {
    const loops = findLoopRoomIds(placed.rooms.length, placed.connections)
    for (const room of placed.rooms) {
      assert(
        room.kind === 'normal' || !loops.has(room.id),
        `${seed} 방 ${room.id}(${room.kind}) 가 고리 안`,
      )
    }
  }
})

check('placeSpecials: 고리 밖 방이 모자라면 null', () => {
  // 8칸 고리 + 5칸 꼬리: 고리 밖 방이 5개뿐이라 특수방 6개를 놓을 수 없다
  const ring: CellSpec[] = [
    [0, 0, 'normal'],
    [0, 1, 'normal'],
    [0, 2, 'normal'],
    [1, 2, 'normal'],
    [2, 2, 'normal'],
    [2, 1, 'normal'],
    [2, 0, 'normal'],
    [1, 0, 'normal'],
  ]
  const tail: CellSpec[] = [3, 4, 5, 6, 7].map((row): CellSpec => [row, 0, 'normal'])
  const draft = buildDungeon(
    [...ring, ...tail],
    parseLinks(
      '0,0-0,1 0,1-0,2 0,2-1,2 1,2-2,2 2,2-2,1 2,1-2,0 2,0-1,0 1,0-0,0 ' +
        '2,0-3,0 3,0-4,0 4,0-5,0 5,0-6,0 6,0-7,0',
    ),
  )
  equal(placeSpecials(createRng('7K3F9QZ2', 0), draft, DUNGEON_CONFIG), null)
})

check('findBigRoomCandidates: 기준 던전의 합치기 전 초안에서 후보가 (5,0) 하나', () => {
  equal(
    JSON.stringify(findBigRoomCandidates(unmerged(), DUNGEON_CONFIG)),
    JSON.stringify([{ row: 5, col: 0 }]),
  )
})

// 2×3 칸이 모두 이어진 초안: 2×2 후보가 (0,0)과 (0,1) 두 개로 겹친다
const BLOCK_2X3 = () =>
  buildDungeon(
    [0, 1].flatMap((row) => [0, 1, 2].map((col): CellSpec => [row, col, 'normal'])),
    parseLinks('0,0-0,1 0,1-0,2 1,0-1,1 1,1-1,2 0,0-1,0 0,1-1,1 0,2-1,2'),
  )

check('mergeBigRoom: 겹치는 2×3 초안에서 (0,0) 또는 (0,1)이 합쳐짐', () => {
  equal(
    JSON.stringify(findBigRoomCandidates(BLOCK_2X3(), DUNGEON_CONFIG)),
    JSON.stringify([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
    ]),
  )
  const chosen = new Set<string>()
  for (const seed of SAMPLE.slice(0, 20)) {
    const draft = BLOCK_2X3()
    const result = mergeBigRoom(createRng(seed, 0), draft, DUNGEON_CONFIG)
    const bigRooms = result.rooms.filter((r) => r.cells.length === 4)
    equal(bigRooms.length, 1, `${seed} 큰 방 수`)
    equal(
      result.rooms.reduce((sum, r) => sum + r.cells.length, 0),
      6,
      `${seed} 칸 수 보존`,
    )
    equal(result.rooms.map((r) => r.id).join(), '0,1,2', `${seed} 방 번호`)
    chosen.add(cellKey(bigRooms[0].cells[0]))
  }
  equal([...chosen].sort().join('|'), '0,0|0,1', '두 후보가 모두 골라져야 함')
})

check('mergeBigRoom: 합친 뒤 안쪽 연결과 중복 연결이 없음', () => {
  for (const draft of [BLOCK_2X3(), unmerged()]) {
    const result = mergeBigRoom(createRng('7K3F9QZ2', 0), draft, DUNGEON_CONFIG)
    const pairs = result.connections.map((cn) => `${Math.min(cn.a, cn.b)}-${Math.max(cn.a, cn.b)}`)
    equal(new Set(pairs).size, pairs.length, '중복 연결')
    assert(
      result.connections.every((cn) => cn.a !== cn.b),
      '큰 방 안쪽 연결이 남음',
    )
    equal(isConnected(result.rooms.length, result.connections), true)
  }
})

check('mergeBigRoom: 후보가 없으면 입력 그대로', () => {
  const tree = growTree(createRng(SAMPLE[0], 0), DUNGEON_CONFIG)!
  const result = mergeBigRoom(createRng(SAMPLE[0], 1), tree, DUNGEON_CONFIG)
  equal(JSON.stringify(result), JSON.stringify(tree))
})

check('mergeBigRoom: 같은 시드의 rng면 같은 결과', () => {
  for (const seed of SAMPLE.slice(0, 20)) {
    const a = JSON.stringify(mergeBigRoom(createRng(seed, 0), BLOCK_2X3(), DUNGEON_CONFIG))
    const b = JSON.stringify(mergeBigRoom(createRng(seed, 0), BLOCK_2X3(), DUNGEON_CONFIG))
    equal(a, b, seed)
  }
})

check('mergeBigRoom: maxCount 0 이면 합치지 않고, side 가 2가 아니면 오류', () => {
  const none = { ...DUNGEON_CONFIG, bigRoom: { side: 2, maxCount: 0 } }
  equal(mergeBigRoom(createRng('7K3F9QZ2', 0), unmerged(), none).rooms.length, 31)
  const wide = { ...DUNGEON_CONFIG, bigRoom: { side: 3, maxCount: 1 } }
  let threw = false
  try {
    mergeBigRoom(createRng('7K3F9QZ2', 0), unmerged(), wide)
  } catch {
    threw = true
  }
  assert(threw, 'side 3 에서 오류가 나지 않음')
})

check('1~4단계: 시드 200개 결과가 규칙 위반 0건', () => {
  for (const { seed, rng, placed } of placedDrafts()) {
    const result = mergeBigRoom(rng, placed, DUNGEON_CONFIG)
    const violations = validateDungeon(result, DUNGEON_CONFIG)
    assert(violations.length === 0, `${seed}: ${violations.join(' / ')}`)
  }
})

// ---- Task 5: 파이프라인과 전체 검증 ----
/** 지도 모양을 글자로 만든 것(방 종류·칸·연결). 같은 던전이면 같은 글자 */
const signature = (d: Dungeon) =>
  JSON.stringify([
    d.rooms.map((r) => [r.kind, r.cells.map(cellKey)]),
    d.connections.map((c) => [c.a, c.b]),
  ])

check('generate: 같은 시드 두 번은 JSON이 완전히 같음', () => {
  for (const seed of SAMPLE) {
    equal(JSON.stringify(generateDungeon(seed)), JSON.stringify(generateDungeon(seed)), seed)
  }
})

interface Stats {
  count: number
  ms: number
  attempts: Map<number, number>
  kinds: Record<'고리 없음' | '고리만 있음' | '큰 방 있음', number>
  samples: Record<string, string>
}
// check 안에서 채우므로 객체에 담아 둔다(지역 변수는 TS 가 null 로만 추론함)
const collected: { stats: Stats | null } = { stats: null }

check('generate: 시드 10,000개 모두 규칙 위반 0건, 오류 없음', () => {
  const COUNT = 10000
  const attempts = new Map<number, number>()
  const kinds = { '고리 없음': 0, '고리만 있음': 0, '큰 방 있음': 0 }
  const samples: Record<string, string> = {}
  const started = Date.now()
  for (let i = 0; i < COUNT; i++) {
    const seed = seedFromIndex(i)
    const dungeon = generateDungeon(seed)
    const violations = validateDungeon(dungeon, resolveConfig(seed, DUNGEON_CONFIG))
    assert(violations.length === 0, `${seed}: ${violations.join(' / ')}`)
    // 재시도로 배치가 바뀌어도 구성은 시드에서 정한 그대로여야 한다
    equal(
      JSON.stringify(compositionOf(dungeon, DUNGEON_VARIATION)),
      JSON.stringify(rollComposition(seed, DUNGEON_VARIATION)),
      `${seed} 구성`,
    )
    attempts.set(dungeon.attempts, (attempts.get(dungeon.attempts) ?? 0) + 1)
    const kind = dungeon.rooms.some((r) => r.cells.length === 4)
      ? '큰 방 있음'
      : dungeon.connections.length > dungeon.rooms.length - 1
        ? '고리만 있음'
        : '고리 없음'
    kinds[kind]++
    samples[kind] ??= seed
  }
  collected.stats = { count: COUNT, ms: Date.now() - started, attempts, kinds, samples }
})

if (collected.stats !== null) {
  const s = collected.stats
  const average = [...s.attempts].reduce((sum, [n, c]) => sum + n * c, 0) / s.count
  console.log(`  통계: ${s.count}개, ${s.ms}ms, 평균 시도 ${average.toFixed(2)}회`)
  console.log(
    `  시도 분포: ${[...s.attempts]
      .sort((a, b) => a[0] - b[0])
      .map(([n, c]) => `${n}회 ${c}`)
      .join(', ')}`,
  )
  console.log(
    `  종류: ${Object.entries(s.kinds)
      .map(([k, c]) => `${k} ${((c / s.count) * 100).toFixed(1)}%`)
      .join(', ')}`,
  )
  console.log(
    `  샘플 시드: ${Object.entries(s.samples)
      .map(([k, seed]) => `${k}=${seed}`)
      .join(', ')}`,
  )
}

check('generate: 시드 1,000개의 지도 모양이 95% 이상 서로 다름', () => {
  const shapes = new Set(
    Array.from({ length: 1000 }, (_, i) => signature(generateDungeon(seedFromIndex(i)))),
  )
  assert(shapes.size >= 950, `서로 다른 모양이 ${shapes.size}개뿐`)
})

check('generate: 패턴 시드 5개는 서로 다른 던전이고 규칙을 지킴', () => {
  const seeds = ['00000000', 'AAAAAAAA', 'ZZZZZZZZ', '12345678', '00000001']
  const dungeons = seeds.map((seed) => generateDungeon(seed))
  for (const d of dungeons) {
    const violations = validateDungeon(d, resolveConfig(d.seed, DUNGEON_CONFIG))
    assert(violations.length === 0, `${d.seed}: ${violations.join(' / ')}`)
  }
  equal(new Set(dungeons.map(signature)).size, seeds.length, '같은 던전이 나온 패턴 시드가 있음')
})

check('generate: 만들 수 없는 설정(시작방 40개, maxRetries 3)은 시드가 들어간 오류로 끝남', () => {
  const impossible = {
    ...DUNGEON_CONFIG,
    specials: [{ kind: 'start' as const, count: 40, allowedInLoop: false }],
    variation: null,
    maxRetries: 3,
  }
  let message = ''
  try {
    generateDungeon('7K3F9QZ2', impossible)
  } catch (e) {
    message = e instanceof Error ? e.message : String(e)
  }
  assert(message.includes('7K3F9QZ2'), `시드가 들어간 오류가 아님: "${message}"`)
})

// ---- 가변 구성: 시드마다 방 개수·보스·이벤트 수가 정해짐 ----
const COMPOSITION_SAMPLES = 10000
const rolledSamples = () =>
  Array.from({ length: COMPOSITION_SAMPLES }, (_, i) =>
    rollComposition(seedFromIndex(i), DUNGEON_VARIATION),
  )

check('composition: 같은 시드는 항상 같은 구성', () => {
  for (const seed of SAMPLE) {
    equal(
      JSON.stringify(rollComposition(seed, DUNGEON_VARIATION)),
      JSON.stringify(rollComposition(seed, DUNGEON_VARIATION)),
      seed,
    )
  }
})

check('composition: 시드 10,000개가 모두 범위 안이고 양 끝값이 나옴', () => {
  const seen = { total: new Set<number>(), boss: new Set<number>(), event: new Set<number>() }
  for (const c of rolledSamples()) {
    assert(c.totalCells >= 20 && c.totalCells <= 28, `방 개수 ${c.totalCells}`)
    assert(c.specials.boss === 0 || c.specials.boss === 1, `중간 보스 ${c.specials.boss}`)
    assert(c.specials.event === 1 || c.specials.event === 2, `이벤트 ${c.specials.event}`)
    seen.total.add(c.totalCells)
    seen.boss.add(c.specials.boss!)
    seen.event.add(c.specials.event!)
  }
  equal([...seen.total].sort((a, b) => a - b).join(), '20,21,22,23,24,25,26,27,28', '방 개수')
  equal([...seen.boss].sort().join(), '0,1', '중간 보스')
  equal([...seen.event].sort().join(), '1,2', '이벤트')
})

check('composition: 확률이 설정대로 (보스 50%, 이벤트 1개 20%·2개 80%, 방 개수 균등)', () => {
  const samples = rolledSamples()
  const share = (pick: (c: (typeof samples)[number]) => number | undefined, value: number) =>
    samples.filter((c) => pick(c) === value).length / samples.length
  const near = (actual: number, expected: number, label: string) =>
    assert(
      Math.abs(actual - expected) < 0.02,
      `${label}: 기대 ${expected}, 실제 ${actual.toFixed(3)}`,
    )
  near(
    share((c) => c.specials.boss, 1),
    0.5,
    '보스 1개',
  )
  near(
    share((c) => c.specials.event, 1),
    0.2,
    '이벤트 1개',
  )
  near(
    share((c) => c.specials.event, 2),
    0.8,
    '이벤트 2개',
  )
  for (let total = 20; total <= 28; total++) {
    near(
      share((c) => c.totalCells, total),
      1 / 9,
      `방 ${total}개`,
    )
  }
})

check('composition: 구성이 변하는 종류만 바뀌고 나머지(입구·출구·비밀방)는 1칸 그대로', () => {
  const kinds = Object.keys(DUNGEON_VARIATION.specials).sort().join()
  equal(kinds, 'boss,event')
  const resolved = resolveConfig('7K3F9QZ2', DUNGEON_CONFIG)
  for (const kind of ['start', 'end', 'secret'] as const) {
    equal(resolved.specials.find((s) => s.kind === kind)?.count, 1, kind)
  }
})

check('composition: resolveConfig 는 구성을 채운 새 설정을 주고 원본은 바꾸지 않음', () => {
  const roll = rollComposition('7K3F9QZ2', DUNGEON_VARIATION)
  const resolved = resolveConfig('7K3F9QZ2', DUNGEON_CONFIG)
  equal(resolved.totalCells, roll.totalCells, '방 개수')
  equal(resolved.specials.find((s) => s.kind === 'boss')?.count, roll.specials.boss, '보스')
  equal(resolved.specials.find((s) => s.kind === 'event')?.count, roll.specials.event, '이벤트')
  equal(DUNGEON_CONFIG.totalCells, 24, '원본 칸 수')
  equal(DUNGEON_CONFIG.specials.find((s) => s.kind === 'event')?.count, 2, '원본 이벤트 수')
  assert(resolved !== DUNGEON_CONFIG, '새 객체여야 함')
  assert(resolveConfig('7K3F9QZ2', FIXTURE_CONFIG) === FIXTURE_CONFIG, 'variation 이 없으면 그대로')
})

check('composition: 시드를 다시 입력하면 구성과 지도가 모두 같음', () => {
  for (const seed of SAMPLE.slice(0, 50)) {
    const first = generateDungeon(seed)
    const second = generateDungeon(seed)
    equal(JSON.stringify(first), JSON.stringify(second), seed)
    equal(
      JSON.stringify(compositionOf(first, DUNGEON_VARIATION)),
      JSON.stringify(compositionOf(second, DUNGEON_VARIATION)),
      `${seed} 구성`,
    )
  }
})

check("rules: 구성이 허용 범위를 벗어나면 '구성이 허용 범위 안'", () => {
  const fixture = merged() // 31칸, 중간 보스 1, 이벤트 2
  const within = {
    ...FIXTURE_CONFIG,
    variation: {
      totalCells: uniformChoices(28, 34),
      specials: { boss: uniformChoices(0, 1), event: uniformChoices(1, 2) },
    },
  }
  assert(
    !hasViolation(validateDungeon(fixture, within), '구성이 허용 범위 안'),
    '범위 안인데 위반으로 잡힘',
  )
  const tooBig = {
    ...within,
    variation: { ...within.variation, totalCells: uniformChoices(20, 28) },
  }
  assert(
    hasViolation(validateDungeon(fixture, tooBig), '구성이 허용 범위 안'),
    '방 개수 초과를 못 잡음',
  )
  const noBoss = {
    ...within,
    variation: {
      ...within.variation,
      specials: { boss: uniformChoices(0, 0), event: uniformChoices(1, 2) },
    },
  }
  assert(
    hasViolation(validateDungeon(fixture, noBoss), '구성이 허용 범위 안'),
    '보스 초과를 못 잡음',
  )
  const oneEvent = {
    ...within,
    variation: {
      ...within.variation,
      specials: { boss: uniformChoices(0, 1), event: uniformChoices(1, 1) },
    },
  }
  assert(
    hasViolation(validateDungeon(fixture, oneEvent), '구성이 허용 범위 안'),
    '이벤트 초과를 못 잡음',
  )
})

// ---- 최종 검토 반영: 고정 시드의 기대 결과 ----
/** 지도 모양 글자를 짧게 비교하려고 32비트 숫자(16진수)로 줄인다 (FNV-1a) */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

// 같은 시드가 코드 변경 뒤에도 같은 던전을 만드는지 지키는 값. 공유한 링크가 조용히 다른 던전을
// 보여 주지 않게 한다. 의도한 변경이면 값을 갱신하고 커밋 메시지에 "같은 시드의 결과가 달라짐"을 적는다.
const GOLDEN: Record<string, string> = {
  '07BEAVZ3': '5ae2cd1e', // 고리 없음 (22칸, 보스 1, 이벤트 2)
  '09R72FGH': 'ca7cf9f7', // 고리만 있음 (22칸, 보스 1, 이벤트 1)
  '000009IX': '8588f4ed', // 큰 방 있음 (22칸, 보스 0, 이벤트 2)
  '00000000': '21e3b848', // 규칙적인 시드 (21칸, 보스 0, 이벤트 2)
}

check('generate: 고정 시드 4개의 결과가 기대값과 같음', () => {
  for (const [seed, expected] of Object.entries(GOLDEN)) {
    equal(
      fnv1a(signature(generateDungeon(seed))),
      expected,
      `${seed}: 같은 시드의 결과가 달라졌습니다. 의도한 변경이면 GOLDEN 값을 갱신하고 커밋 메시지에 "같은 시드의 결과가 달라짐"을 적으세요.\n   `,
    )
  }
})

// ---- 최종 검토 후속 ----
check("rules: 흩어진 4칸은 2×2 큰 방이 아니어서 '큰 방 모양과 개수'", () => {
  const d = merged()
  const big = d.rooms.find((r) => r.cells.length === 4)!
  big.cells = [
    { row: 0, col: 0 },
    { row: 0, col: 5 },
    { row: 5, col: 0 },
    { row: 5, col: 5 },
  ]
  const violations = validateDungeon(d, FIXTURE_CONFIG)
  assert(hasViolation(violations, '큰 방 모양과 개수'), `위반이 없음: ${violations.join(' / ')}`)
})

check('seed: normalizeSeedWithCaret — 정리 뒤에도 커서가 입력한 자리 근처에 남음', () => {
  const at = (raw: string, caret: number) => JSON.stringify(normalizeSeedWithCaret(raw, caret))
  const out = (value: string, caret: number) => JSON.stringify({ value, caret })
  equal(at('AB1C', 2), out('AB1C', 2), '정리할 게 없으면 그대로')
  equal(at('abXc', 3), out('ABXC', 3), '가운데에 소문자를 치면 대문자로 바뀌어도 그 자리')
  equal(at('A-BC', 2), out('ABC', 1), '가운데에 허용되지 않는 문자를 치면 그 문자만 빠짐')
  equal(at('1234567890', 5), out('12345678', 5), '길면 8자로 자르되 커서는 앞쪽 유지')
  equal(at('1234567890', 10), out('12345678', 8), '끝에서 붙여넣으면 커서는 8자 끝')
  equal(at('ABC', 10), out('ABC', 3), '커서가 글자 수보다 크면 끝으로')
  equal(at('가A', 1), out('A', 0), '한글만 있던 앞쪽이 지워지면 커서는 맨 앞')
})

check('seed: canTypeIntoSeed — 한 글자를 칠 수 있는지', () => {
  equal(canTypeIntoSeed('ABCD1234', 2, 2, 'X'), false, '8자가 찬 상태에서 가운데에 넣으면 막음')
  equal(canTypeIntoSeed('ABCD1234', 2, 3, 'X'), true, '선택한 글자를 바꾸는 건 허용')
  equal(canTypeIntoSeed('ABC', 3, 3, '-'), false, '허용되지 않는 문자는 막음')
  equal(canTypeIntoSeed('ABC', 3, 3, '가'), false, '한글은 막음')
  equal(canTypeIntoSeed('ABC', 3, 3, 'z'), true, '소문자는 대문자로 바뀌므로 허용')
  equal(canTypeIntoSeed('ABC', 0, 0, '7'), true, '숫자는 허용')
})

check("rules: 같은 방 쌍에 연결이 둘이면 '중복 연결 없음' (방향이 반대여도 같은 쌍)", () => {
  const same = merged()
  same.connections.push({ ...same.connections[0] })
  assert(
    hasViolation(validateDungeon(same, FIXTURE_CONFIG), '중복 연결 없음'),
    '같은 방향의 중복이 잡히지 않음',
  )

  const reversed = merged()
  const first = reversed.connections[0]
  reversed.connections.push({ a: first.b, b: first.a, from: first.to, to: first.from })
  assert(
    hasViolation(validateDungeon(reversed, FIXTURE_CONFIG), '중복 연결 없음'),
    '반대 방향의 중복이 잡히지 않음',
  )
})

check('rules: 중복이 없는 기준 던전에는 중복 연결 위반이 없음', () => {
  assert(!hasViolation(validateDungeon(merged(), FIXTURE_CONFIG), '중복 연결 없음'), '오탐')
})

// ---- 탐색 함수 교차 확인 ----
// findLoopRoomIds 와 findBigRoomCandidates 는 던전을 만들 때도, 규칙 검사에서도 같이 쓴다.
// 이 함수에 실수가 있으면 만드는 쪽과 검사하는 쪽이 같이 틀려서 규칙 검사로는 잡히지 않는다.
// 그래서 정의를 그대로 옮긴 느리고 단순한 구현을 따로 만들어 답을 맞춰 본다. (이 파일에만 둔다)

/** 연결된 방을 계속 넓혀 가며 0번 방에서 모든 방에 닿는지 본다 */
function reachesAll(roomCount: number, connections: readonly Connection[]): boolean {
  if (roomCount === 0) return true
  const reached = new Set<number>([0])
  let grew = true
  while (grew) {
    grew = false
    for (const cn of connections) {
      if (reached.has(cn.a) !== reached.has(cn.b)) {
        reached.add(cn.a)
        reached.add(cn.b)
        grew = true
      }
    }
  }
  return reached.size === roomCount
}

/** 정의 그대로: 연결선 하나를 빼도 모든 방이 이어지면 그 연결선은 고리의 일부다 */
function loopRoomIdsByDefinition(d: DungeonDraft): number[] {
  const ids = new Set<number>()
  d.connections.forEach((cn, i) => {
    if (
      reachesAll(
        d.rooms.length,
        d.connections.filter((_, j) => j !== i),
      )
    ) {
      ids.add(cn.a)
      ids.add(cn.b)
    }
  })
  return [...ids].sort((a, b) => a - b)
}

/** 모든 2×2 자리를 직접 훑는다: 네 칸이 모두 한 칸짜리 일반방이고 둘레 연결 네 개가 모두 있는 곳 */
function bigRoomCandidatesByScan(d: DungeonDraft): string[] {
  const roomAt = (row: number, col: number) =>
    d.rooms.find(
      (r) =>
        r.kind === 'normal' &&
        r.cells.length === 1 &&
        r.cells[0].row === row &&
        r.cells[0].col === col,
    )
  const linked = (a: number, b: number) =>
    d.connections.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))
  const found: string[] = []
  for (let row = 0; row + 1 < d.size; row++) {
    for (let col = 0; col + 1 < d.size; col++) {
      const topLeft = roomAt(row, col)
      const topRight = roomAt(row, col + 1)
      const bottomLeft = roomAt(row + 1, col)
      const bottomRight = roomAt(row + 1, col + 1)
      if (!topLeft || !topRight || !bottomLeft || !bottomRight) continue
      if (
        linked(topLeft.id, topRight.id) &&
        linked(topRight.id, bottomRight.id) &&
        linked(bottomRight.id, bottomLeft.id) &&
        linked(bottomLeft.id, topLeft.id)
      ) {
        found.push(`${row},${col}`)
      }
    }
  }
  return found
}

check('교차 확인: 고리 방·큰 방 후보 탐색이 느린 독립 구현과 같은 답 (시드 10,000개)', () => {
  let compared = 0
  let withLoops = 0
  let withCandidates = 0
  for (let i = 0; i < 10000; i++) {
    const seed = seedFromIndex(i)
    const rng = createRng(seed, 0)
    const tree = growTree(rng, DUNGEON_CONFIG)
    if (tree === null) continue
    const placed = placeSpecials(rng, addLoops(rng, tree, DUNGEON_CONFIG), DUNGEON_CONFIG)
    if (placed === null) continue
    compared++

    const loops = [...findLoopRoomIds(placed.rooms.length, placed.connections)].sort(
      (a, b) => a - b,
    )
    equal(loops.join(), loopRoomIdsByDefinition(placed).join(), `${seed} 고리에 속한 방`)
    const candidates = findBigRoomCandidates(placed, DUNGEON_CONFIG).map((c) => `${c.row},${c.col}`)
    equal(candidates.join('|'), bigRoomCandidatesByScan(placed).join('|'), `${seed} 큰 방 후보`)

    if (loops.length > 0) withLoops++
    if (candidates.length > 0) withCandidates++
  }
  // 첫 시도에 특수방 배치까지 성공한 던전만 비교한다 (입구·출구 조건 때문에 약 92%)
  assert(compared >= 9000, `비교한 던전이 너무 적음: ${compared}`)
  assert(withLoops > 0 && withCandidates > 0, '고리나 후보가 하나도 없어서 의미 없는 비교')
})

// ---- 방이 한 곳에 몰리지 않게 퍼뜨리기 ----
/** 격자에서 상하좌우로 이웃한 방 칸 쌍의 수 (연결 여부와 상관없이 닿아 있는 쌍) */
function touchingPairs(d: DungeonDraft): number {
  const occupied = new Set(d.rooms.flatMap((r) => r.cells.map(cellKey)))
  let pairs = 0
  for (const room of d.rooms) {
    for (const cell of room.cells) {
      for (const next of neighborsOf(cell, d.size)) if (occupied.has(cellKey(next))) pairs++
    }
  }
  return pairs / 2
}

check('growTree: touchChance 0 이면 모든 방이 부모와만 닿음 (닿는 쌍 = 연결 수)', () => {
  const strict = { ...DUNGEON_CONFIG, growth: { ...DUNGEON_CONFIG.growth, touchChance: 0 } }
  let checked = 0
  for (const seed of SAMPLE) {
    const tree = growTree(createRng(seed, 0), strict)
    if (tree === null) continue
    equal(touchingPairs(tree), DUNGEON_CONFIG.totalCells - 1, `${seed} 닿는 쌍`)
    checked++
  }
  assert(checked >= SAMPLE.length * 0.5, `검사한 시드가 너무 적음: ${checked}`)
})

check(
  'growTree: 기본 설정은 방이 덜 몰림 — "덩어리 칸"(이웃 3칸 이상이 방) 비율 평균 0.38 미만, 0.6 이상은 3% 미만',
  () => {
    // 방 개수를 바꿔도 같은 기준으로 보도록 개수가 아니라 방 수 대비 비율로 센다
    const ratios: number[] = []
    for (let i = 0; i < 600; i++) {
      const tree = growTree(createRng(seedFromIndex(i), 0), DUNGEON_CONFIG)
      if (tree === null) continue
      const occupied = new Set(tree.rooms.map((r) => cellKey(r.cells[0])))
      const clumped = tree.rooms.filter(
        (r) =>
          neighborsOf(r.cells[0], tree.size).filter((n) => occupied.has(cellKey(n))).length >= 3,
      ).length
      ratios.push(clumped / tree.rooms.length)
    }
    const average = ratios.reduce((sum, r) => sum + r, 0) / ratios.length
    const heavy = ratios.filter((r) => r >= 0.6).length / ratios.length
    assert(average < 0.38, `덩어리 칸 비율 평균이 ${average.toFixed(2)} (뭉치던 때 약 0.48)`)
    assert(
      heavy < 0.03,
      `심하게 뭉친(0.6 이상) 던전이 ${(heavy * 100).toFixed(1)}% (뭉치던 때 약 14%)`,
    )
  },
)

// ---- 비밀방은 막다른 방 ----
/** 방 하나에 닿은 연결 수 */
const degreeOf = (d: DungeonDraft, id: number) =>
  d.connections.filter((cn) => cn.a === id || cn.b === id).length

check("rules: 비밀방이 길 중간(연결 2개 이상)이면 '막다른 방 전용 종류'", () => {
  // 기준 던전에서 비밀방을 막다른 방 (0,3) 대신 길 중간 (0,4) 로 옮긴다
  const cells = fixtureCells({ '0,3': 'normal', '0,4': 'secret' })
  const violations = validateDungeon(buildDungeon(cells, LINKS, [5, 0]), FIXTURE_CONFIG)
  assert(hasViolation(violations, '막다른 방 전용 종류'), `위반이 없음: ${violations.join(' / ')}`)
})

check('rules: 막다른 방에 있는 비밀방은 위반이 아님', () => {
  assert(!hasViolation(validateDungeon(merged(), FIXTURE_CONFIG), '막다른 방 전용 종류'), '오탐')
})

check('placeSpecials: 비밀방은 항상 연결이 하나뿐인 막다른 방', () => {
  const drafts = placedDrafts()
  assert(drafts.length >= SAMPLE.length * 0.9, `배치에 성공한 시드가 너무 적음: ${drafts.length}`)
  for (const { seed, placed } of drafts) {
    const secret = placed.rooms.find((r) => r.kind === 'secret')!
    equal(degreeOf(placed, secret.id), 1, `${seed} 비밀방의 연결 수`)
  }
})

check('placeSpecials: 막다른 방이 하나도 없으면 null', () => {
  // 2×2 고리 둘을 6칸 길로 이은 모양: 고리 밖 방은 6개 있지만 막다른 방은 없다
  const ringA: CellSpec[] = [
    [0, 0, 'normal'],
    [0, 1, 'normal'],
    [1, 1, 'normal'],
    [1, 0, 'normal'],
  ]
  const path: CellSpec[] = [2, 3, 4, 5, 6, 7].map((col): CellSpec => [1, col, 'normal'])
  const ringB: CellSpec[] = [
    [2, 7, 'normal'],
    [3, 7, 'normal'],
    [3, 6, 'normal'],
    [2, 6, 'normal'],
  ]
  const draft = buildDungeon(
    [...ringA, ...path, ...ringB],
    parseLinks(
      '0,0-0,1 0,1-1,1 1,1-1,0 1,0-0,0 ' + // 고리 A
        '1,1-1,2 1,2-1,3 1,3-1,4 1,4-1,5 1,5-1,6 1,6-1,7 1,7-2,7 ' + // 길
        '2,7-3,7 3,7-3,6 3,6-2,6 2,6-2,7', // 고리 B
    ),
  )
  equal(
    placeSpecials(createRng('7K3F9QZ2', 0), draft, DUNGEON_CONFIG),
    null,
    '막다른 방이 없는데 배치가 성공함',
  )
})

// ---- 입구와 출구는 막다른 방에, 서로 멀리 ----
/** 입구와 출구 사이에 요구하는 최소 격자 거리(맨해튼). config.ts 의 separations 와 같아야 한다 */
const START_END_MIN_DISTANCE = 6
const manhattan = (a: { row: number; col: number }, b: { row: number; col: number }) =>
  Math.abs(a.row - b.row) + Math.abs(a.col - b.col)

check("rules: 입구와 출구가 너무 가까우면 '떨어져 있어야 하는 종류'", () => {
  // 기준 던전에서 출구를 (1,7) 대신 입구 (7,4) 바로 옆 (7,3) 으로 옮긴다
  const cells = fixtureCells({ '1,7': 'normal', '7,3': 'end' })
  const violations = validateDungeon(buildDungeon(cells, LINKS, [5, 0]), FIXTURE_CONFIG)
  assert(
    hasViolation(violations, '떨어져 있어야 하는 종류'),
    `위반이 없음: ${violations.join(' / ')}`,
  )
})

check('rules: 멀리 떨어진 기준 던전의 입구·출구는 위반이 아님', () => {
  const violations = validateDungeon(merged(), FIXTURE_CONFIG)
  assert(!hasViolation(violations, '떨어져 있어야 하는 종류'), '오탐')
})

check('placeSpecials: 입구와 출구는 막다른 방이고 서로 6칸 이상 떨어짐', () => {
  const drafts = placedDrafts()
  assert(drafts.length >= SAMPLE.length * 0.8, `배치에 성공한 시드가 너무 적음: ${drafts.length}`)
  for (const { seed, placed } of drafts) {
    const start = placed.rooms.find((r) => r.kind === 'start')!
    const end = placed.rooms.find((r) => r.kind === 'end')!
    equal(degreeOf(placed, start.id), 1, `${seed} 입구의 연결 수`)
    equal(degreeOf(placed, end.id), 1, `${seed} 출구의 연결 수`)
    const distance = manhattan(start.cells[0], end.cells[0])
    assert(distance >= START_END_MIN_DISTANCE, `${seed} 입구-출구 거리 ${distance}`)
  }
})

check('placeSpecials: 막다른 방끼리 모두 가까우면 null', () => {
  // 3×3 안에 모인 나무: 막다른 방이 5개 있지만 서로 멀어야 6칸 이상이라 입구와 출구를 놓을 수 없다
  const cells: CellSpec[] = [
    [2, 3, 'normal'],
    [2, 2, 'normal'],
    [2, 4, 'normal'],
    [3, 3, 'normal'],
    [4, 3, 'normal'],
    [3, 2, 'normal'],
    [3, 4, 'normal'],
  ]
  const draft = buildDungeon(cells, parseLinks('2,3-2,2 2,3-2,4 2,3-3,3 3,3-4,3 3,3-3,2 3,3-3,4'))
  equal(
    placeSpecials(createRng('7K3F9QZ2', 0), draft, DUNGEON_CONFIG),
    null,
    '가까운 막다른 방에 놓임',
  )
})

report()
