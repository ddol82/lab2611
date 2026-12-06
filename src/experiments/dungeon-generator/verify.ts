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
import {
  isDeadEnd,
  revealOf,
  roomIdAt,
  startExploration,
  stepThrough,
  teleportTo,
  type Exploration,
} from './exploration.ts'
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
import { HIGHLIGHT_KEY, loadHighlight, saveHighlight } from './highlight.ts'
import { MAP_PREVIEW_KEY, loadMapPreview, saveMapPreview } from './mapPreview.ts'
import { RANDOM_REVEAL_MS, revealSteps } from './randomReveal.ts'
import { createRng } from './rng.ts'
import {
  PREVIEW_CELLS,
  VIEW_CELLS,
  WALL,
  entryOffset,
  exitBox,
  ringBoxes,
  roomDoors,
  roomGridSize,
  scrollOffset,
  wallRuns,
  type Side,
} from './roomView.ts'
import {
  REDUCED_MOTION_KEY,
  loadReducedMotion,
  parseReducedMotion,
  resolveReducedMotion,
  saveReducedMotion,
} from './motionPreference.ts'
import { FADE_MS, SLIDE_MS, cameraAt, moveDuration, planMove, slidePlan } from './roomTransition.ts'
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

// ---- 방 미리보기: 문·벽·스크롤 ----
const idAt = (d: Dungeon, row: number, col: number) =>
  d.rooms.find((room) => room.cells.some((c) => c.row === row && c.col === col))!.id
const SIDES: Side[] = ['N', 'E', 'S', 'W']
const OPPOSITE: Record<Side, Side> = { N: 'S', E: 'W', S: 'N', W: 'E' }
const STEP: Record<Side, [number, number]> = { N: [-1, 0], E: [0, 1], S: [1, 0], W: [0, -1] }
const walkDungeons = SAMPLE.map((seed) => generateDungeon(seed))

check('roomView: exitBox — 출구 방 가운데의 2×2 칸, 다른 방에는 없음', () => {
  const d = merged()
  const exit = d.rooms.find((room) => room.kind === 'end')!
  equal(
    JSON.stringify(exitBox(exit)),
    JSON.stringify({ x: 3, y: 3, width: 2, height: 2 }),
    '출구 방',
  )
  for (const room of d.rooms) {
    if (room.kind !== 'end') equal(exitBox(room), null, `${room.kind} 방`)
  }
})

check('roomView: 1×1 방은 8칸, 큰 방은 16칸 격자', () => {
  const d = merged()
  equal(PREVIEW_CELLS, 8, '화면에 보이는 칸')
  equal(roomGridSize(d.rooms[idAt(d, 7, 4)]), 8, '1×1')
  equal(roomGridSize(d.rooms[idAt(d, 5, 0)]), 16, '큰 방')
})

check('roomView: 문은 연결된 칸의 변 가운데 두 칸 (기준 던전 입구방)', () => {
  const d = merged()
  const doors = roomDoors(d, idAt(d, 7, 4))
  equal(doors.length, 1, '입구방의 문 수')
  equal(doors[0].side, 'W', '변')
  equal(doors[0].offset, 3, '시작 칸')
  equal(doors[0].secret, false, '비밀 여부')
  equal(doors[0].toRoom, idAt(d, 7, 3), '건너편 방')
  assert(doors[0].to.row === 7 && doors[0].to.col === 3, '건너편 칸')
})

check('roomView: 큰 방의 문은 연결된 칸 기준 위치 (북 3, 동 3, 남 11)', () => {
  const d = merged()
  const doors = roomDoors(d, idAt(d, 5, 0))
  equal(doors.length, 3, '큰 방의 문 수')
  const find = (side: Side) => doors.find((door) => door.side === side)
  equal(find('N')?.offset, 3, '(5,0) 위쪽 → (4,0)')
  equal(find('E')?.offset, 3, '(5,1) 오른쪽 → (5,2)')
  equal(find('S')?.offset, 11, '(6,1) 아래쪽 → (7,1)')
  assert(find('W') === undefined, '왼쪽 문은 없음')
})

check('roomView: 비밀방으로 가는 문과 비밀방 쪽 문은 secret', () => {
  const d = merged()
  const toSecret = roomDoors(d, idAt(d, 0, 4)).find((door) => door.toRoom === idAt(d, 0, 3))
  equal(toSecret?.secret, true, '비밀방으로 가는 문')
  const back = roomDoors(d, idAt(d, 0, 3))
  equal(back.length, 1, '비밀방의 문 수')
  equal(back[0].secret, true, '비밀방에서 나오는 문')
  const normal = roomDoors(d, idAt(d, 0, 4)).find((door) => door.toRoom === idAt(d, 0, 5))
  equal(normal?.secret, false, '일반 문')
})

check('roomView: wallRuns — 문 자리만 비우고 비밀 문은 벽으로 이어짐', () => {
  const d = merged()
  const start = roomDoors(d, idAt(d, 7, 4))
  equal(JSON.stringify(wallRuns(8, start, 'W')), '[[0,3],[5,8]]', '문 하나')
  equal(JSON.stringify(wallRuns(8, start, 'N')), '[[0,8]]', '문 없는 변')
  const big = roomDoors(d, idAt(d, 5, 0))
  equal(JSON.stringify(wallRuns(16, big, 'S')), '[[0,11],[13,16]]', '큰 방 남쪽')
  const secret = roomDoors(d, idAt(d, 0, 3))
  equal(JSON.stringify(wallRuns(8, secret, secret[0].side)), '[[0,8]]', '비밀 문은 벽')
})

check('roomView: scrollOffset — 1·7번째 칸 경계에서 최대, 사이는 선형', () => {
  for (const p of [0, 3.3, 8]) equal(scrollOffset(p, 8), 0, `8칸 방 ${p}`)
  equal(scrollOffset(0, 16), 0, '맨 왼쪽')
  equal(scrollOffset(1, 16), 0, '첫째·둘째 칸 사이 선')
  equal(scrollOffset(2.5, 16), 2, '선형')
  equal(scrollOffset(4, 16), 4, '가운데')
  equal(scrollOffset(7, 16), 8, '일곱째·여덟째 칸 사이 선')
  equal(scrollOffset(8, 16), 8, '맨 오른쪽')
  equal(scrollOffset(-3, 16), 0, '밖으로 나가도 범위 안')
  equal(scrollOffset(99, 16), 8, '밖으로 나가도 범위 안')
  let last = -1
  for (let p = 0; p <= 8; p += 0.25) {
    const value = scrollOffset(p, 16)
    assert(value >= last, `줄어듦 ${p}`)
    last = value
  }
})

check('roomView: entryOffset — 들어온 칸이 있는 쪽 끝에서 시작', () => {
  const d = merged()
  const big = d.rooms[idAt(d, 5, 0)]
  const at = (row: number, col: number) => JSON.stringify(entryOffset(big, { row, col }))
  equal(at(5, 0), '{"x":0,"y":0}', '좌상')
  equal(at(5, 1), '{"x":8,"y":0}', '우상')
  equal(at(6, 0), '{"x":0,"y":8}', '좌하')
  equal(at(6, 1), '{"x":8,"y":8}', '우하')
  const small = d.rooms[idAt(d, 7, 4)]
  equal(JSON.stringify(entryOffset(small, { row: 7, col: 4 })), '{"x":0,"y":0}', '1×1')
})

check('roomView: 시드 200개 — 문은 이웃 방과 짝이 맞고 겹치지 않음', () => {
  for (const d of walkDungeons) {
    for (const room of d.rooms) {
      const doors = roomDoors(d, room.id)
      const size = roomGridSize(room)
      const incident = d.connections.filter((cn) => cn.a === room.id || cn.b === room.id)
      equal(doors.length, incident.length, `${d.seed} 방${room.id} 문 수`)
      for (const side of SIDES) {
        const offsets = doors
          .filter((door) => door.side === side)
          .map((door) => door.offset)
          .sort((x, y) => x - y)
        offsets.forEach((offset, i) => {
          assert(offset >= 0 && offset + 2 <= size, `${d.seed} 방${room.id} 범위 ${offset}`)
          if (i > 0) assert(offset - offsets[i - 1] >= 2, `${d.seed} 방${room.id} 문이 겹침`)
        })
      }
      for (const door of doors) {
        const [dr, dc] = STEP[door.side]
        assert(
          room.cells.some((c) => c.row === door.from.row && c.col === door.from.col),
          `${d.seed} from 이 방 밖`,
        )
        assert(
          door.to.row === door.from.row + dr && door.to.col === door.from.col + dc,
          `${d.seed} 방${room.id} 변과 건너편 칸이 안 맞음`,
        )
        equal(roomIdAt(d, door.to), door.toRoom, `${d.seed} 건너편 방`)
        const mirror = roomDoors(d, door.toRoom).find(
          (m) =>
            m.toRoom === room.id &&
            m.side === OPPOSITE[door.side] &&
            m.from.row === door.to.row &&
            m.from.col === door.to.col &&
            m.to.row === door.from.row &&
            m.to.col === door.from.col,
        )
        assert(mirror !== undefined, `${d.seed} 방${room.id} 돌아오는 문이 없음`)
        equal(mirror.secret, door.secret, `${d.seed} 비밀 여부 불일치`)
      }
    }
  }
})

check('roomView: 시드 200개 — 둘레는 벽과 일반 문으로 정확히 채워짐', () => {
  for (const d of walkDungeons) {
    for (const room of d.rooms) {
      const doors = roomDoors(d, room.id)
      const size = roomGridSize(room)
      const open = doors.filter((door) => !door.secret).length
      let wallCells = 0
      for (const side of SIDES) {
        let end = 0
        for (const [from, to] of wallRuns(size, doors, side)) {
          assert(from >= end && to > from && to <= size, `${d.seed} 방${room.id} 벽 구간`)
          end = to
          wallCells += to - from
        }
      }
      equal(wallCells, 4 * size - 2 * open, `${d.seed} 방${room.id} 둘레`)
    }
  }
})

// ---- 탐색: 방문·인접·순간이동 ----
const exploration = (
  d: Dungeon,
  at: [number, number],
  visited: [number, number][],
): Exploration => ({
  at: { row: at[0], col: at[1] },
  visited: new Set(visited.map(([r, c]) => idAt(d, r, c))),
})
const idsOf = (d: Dungeon, views: string[], view: string) =>
  d.rooms.filter((room) => views[room.id] === view).map((room) => room.id)

check('exploration: 시작은 입구방 안, 방문한 방은 입구방뿐', () => {
  const d = merged()
  const exp = startExploration(d)
  equal(roomIdAt(d, exp.at), idAt(d, 7, 4), '시작 위치')
  equal(exp.visited.size, 1, '방문한 방 수')
  assert(exp.visited.has(idAt(d, 7, 4)), '입구방 방문')
})

check('exploration: 시작 직후 — 입구방만 current, 이웃 하나만 인접, 나머지는 모름', () => {
  const d = merged()
  const reveal = revealOf(d, startExploration(d))
  equal(reveal.views[idAt(d, 7, 4)], 'current', '입구방')
  equal(JSON.stringify(idsOf(d, reveal.views, 'adjacent')), JSON.stringify([idAt(d, 7, 3)]), '인접')
  equal(idsOf(d, reveal.views, 'unknown').length, d.rooms.length - 2, '모르는 방')
  equal(reveal.connectionShown.filter(Boolean).length, 1, '보이는 길')
  equal(JSON.stringify(reveal.silhouette[idAt(d, 7, 3)]), '[{"row":7,"col":3}]', '실루엣 칸')
})

check('exploration: 큰 방은 인접일 때 연결된 한 칸만, 들어가면 네 이웃이 모두 인접', () => {
  const d = merged()
  const beside = exploration(
    d,
    [7, 1],
    [
      [7, 4],
      [7, 3],
      [7, 2],
      [7, 1],
    ],
  )
  const before = revealOf(d, beside)
  const big = idAt(d, 5, 0)
  equal(before.views[big], 'adjacent', '큰 방은 인접')
  equal(JSON.stringify(before.silhouette[big]), '[{"row":6,"col":1}]', '연결된 한 칸만')
  const door = roomDoors(d, idAt(d, 7, 1)).find((x) => x.toRoom === big)!
  const inside = stepThrough(d, beside, door)
  equal(JSON.stringify(inside.at), '{"row":6,"col":1}', '들어간 칸')
  const after = revealOf(d, inside)
  equal(after.views[big], 'current', '큰 방')
  equal(
    JSON.stringify(idsOf(d, after.views, 'adjacent')),
    JSON.stringify([idAt(d, 4, 0), idAt(d, 5, 2)].sort((x, y) => x - y)),
    '네 칸의 이웃',
  )
})

check('exploration: 비밀방은 방문하기 전까지 인접도 길도 보이지 않음', () => {
  const d = merged()
  const secret = idAt(d, 0, 3)
  const opener = idAt(d, 0, 4)
  const exp = exploration(
    d,
    [0, 4],
    [
      [7, 4],
      [0, 4],
    ],
  )
  const reveal = revealOf(d, exp)
  equal(reveal.views[secret], 'unknown', '비밀방')
  equal(reveal.silhouette[secret].length, 0, '실루엣')
  const index = d.connections.findIndex(
    (cn) => (cn.a === secret || cn.b === secret) && (cn.a === opener || cn.b === opener),
  )
  equal(reveal.connectionShown[index], false, '비밀 길')
  equal(reveal.views[idAt(d, 0, 5)], 'adjacent', '일반 이웃은 인접')
  const door = roomDoors(d, opener).find((x) => x.toRoom === secret)!
  const inside = revealOf(d, stepThrough(d, exp, door))
  equal(inside.views[secret], 'current', '들어가면 현재 방')
  equal(inside.connectionShown[index], true, '들어간 뒤 길이 이어짐')
})

check('exploration: teleportTo — 방문한 방의 칸으로만 옮겨 가고 그 칸에 선다', () => {
  const d = merged()
  const exp = exploration(
    d,
    [7, 4],
    [
      [7, 4],
      [7, 3],
      [5, 0],
    ],
  )
  const to = (row: number, col: number) => JSON.stringify(teleportTo(d, exp, { row, col }).at)
  equal(to(7, 3), '{"row":7,"col":3}', '방문한 방')
  equal(to(5, 1), '{"row":5,"col":1}', '큰 방의 그 칸')
  equal(teleportTo(d, exp, { row: 7, col: 2 }), exp, '모르는 방은 그대로')
  equal(teleportTo(d, exp, { row: 0, col: 0 }), exp, '방이 없는 칸은 그대로')
  const adjacent = exploration(d, [7, 4], [[7, 4]])
  equal(teleportTo(d, adjacent, { row: 7, col: 3 }), adjacent, '인접한 방은 그대로')
})

check('exploration: isDeadEnd — 연결이 하나뿐인 방이 막다른 길 (입구 방 포함)', () => {
  const d = merged()
  // 입구 방(7,4): 연결 하나. 입구 방은 제외하지 않는다
  equal(isDeadEnd(d, startExploration(d)), true, '입구 방')
  // 큰 방 (5,0): 연결이 여럿
  equal(isDeadEnd(d, exploration(d, [5, 0], [[5, 0]])), false, '큰 방')
  // 길 중간 방은 연결이 둘이라 이웃을 모두 가 봐도 막다른 길이 아님
  equal(
    isDeadEnd(
      d,
      exploration(
        d,
        [7, 3],
        [
          [7, 4],
          [7, 3],
          [7, 2],
        ],
      ),
    ),
    false,
    '양쪽 이웃을 모두 가 본 길 중간 방',
  )
  // 이벤트 방 (3,0): 연결 하나
  equal(isDeadEnd(d, exploration(d, [3, 0], [[3, 0]])), true, '막다른 이벤트 방')
})

check('exploration: isDeadEnd — 출구 방은 막다른 길로 치지 않는다', () => {
  const d = merged()
  const exit = d.rooms.find((room) => room.kind === 'end')!
  equal(degreeOf(d, exit.id), 1, '기준 던전의 출구는 연결이 하나')
  equal(isDeadEnd(d, exploration(d, [1, 7], [[1, 7]])), false, '출구 방')
})

check('exploration: isDeadEnd — 아직 안 가 본 비밀방으로 가는 숨은 통로는 세지 않는다', () => {
  const d = merged()
  // (0,4) 방은 일반 이웃 (0,5) 와 숨은 비밀방 (0,3) 에 이어진다. 비밀 통로가 숨겨져 있는 동안 보이는 문은 하나뿐이다
  equal(
    isDeadEnd(
      d,
      exploration(
        d,
        [0, 4],
        [
          [0, 4],
          [0, 5],
        ],
      ),
    ),
    true,
    '비밀 통로가 숨겨진 방',
  )
  // 판정은 이웃을 가 봤는지와 무관하다
  equal(isDeadEnd(d, exploration(d, [0, 4], [[0, 4]])), true, '이웃을 아직 안 가 봄')
  // 비밀방에 들어가 봤다면 그 통로도 보이는 길이라 문이 둘이 되어 막다른 길이 아니다
  equal(
    isDeadEnd(
      d,
      exploration(
        d,
        [0, 4],
        [
          [0, 4],
          [0, 5],
          [0, 3],
        ],
      ),
    ),
    false,
    '비밀방을 가 본 뒤',
  )
  // 비밀방 자체는 연결이 하나
  equal(
    isDeadEnd(
      d,
      exploration(
        d,
        [0, 3],
        [
          [0, 4],
          [0, 3],
        ],
      ),
    ),
    true,
    '비밀방 안',
  )
})

check('exploration: stepThrough — 현재 방의 문만 통하고 입력은 바뀌지 않음', () => {
  const d = merged()
  const exp = startExploration(d)
  const visitedBefore = [...exp.visited]
  const door = roomDoors(d, idAt(d, 7, 4))[0]
  const next = stepThrough(d, exp, door)
  equal(JSON.stringify(next.at), '{"row":7,"col":3}', '건너편 칸')
  assert(next.visited.has(idAt(d, 7, 3)), '건너편 방 방문')
  equal(JSON.stringify([...exp.visited]), JSON.stringify(visitedBefore), '입력이 바뀜')
  const foreign = roomDoors(d, idAt(d, 7, 2))[0]
  equal(stepThrough(d, exp, foreign), exp, '다른 방의 문은 그대로')
})

check(
  'exploration: 시드 200개 — 문으로 다니면 모든 방(비밀방 포함)에 닿고 매 걸음 규칙이 지켜짐',
  () => {
    for (const d of walkDungeons) {
      const verifyStep = (exp: Exploration) => {
        const reveal = revealOf(d, exp)
        const here = roomIdAt(d, exp.at)
        assert(exp.visited.has(here), `${d.seed} 방문하지 않은 방에 서 있음`)
        equal(idsOf(d, reveal.views, 'current').length, 1, `${d.seed} current 수`)
        equal(reveal.views[here], 'current', `${d.seed} 서 있는 방`)
        for (const room of d.rooms) {
          const view = reveal.views[room.id]
          const seen = view === 'visited' || view === 'current'
          equal(exp.visited.has(room.id), seen, `${d.seed} 방문 표시`)
          if (view === 'adjacent') {
            assert(room.kind !== 'secret', `${d.seed} 비밀방이 인접으로 보임`)
            assert(reveal.silhouette[room.id].length > 0, `${d.seed} 실루엣 없음`)
            for (const cell of reveal.silhouette[room.id]) {
              equal(roomIdAt(d, cell), room.id, `${d.seed} 실루엣 칸이 다른 방`)
            }
          } else {
            equal(reveal.silhouette[room.id].length, 0, `${d.seed} 인접이 아닌데 실루엣`)
          }
        }
        d.connections.forEach((cn, i) => {
          const seenEnd = exp.visited.has(cn.a) || exp.visited.has(cn.b)
          const hiddenEnd = [cn.a, cn.b].some(
            (id) => !exp.visited.has(id) && d.rooms[id].kind === 'secret',
          )
          equal(reveal.connectionShown[i], seenEnd && !hiddenEnd, `${d.seed} 길 ${i}`)
        })
      }

      let exp = startExploration(d)
      verifyStep(exp)
      const queue = [exp.at]
      const done = new Set<number>()
      while (queue.length > 0) {
        const cell = queue.shift()!
        const roomId = roomIdAt(d, cell)
        if (done.has(roomId)) continue
        done.add(roomId)
        exp = teleportTo(d, exp, cell)
        verifyStep(exp)
        const home = exp.at
        for (const door of roomDoors(d, roomId)) {
          // 문을 지나 다른 방을 보고 나면 이 방의 같은 칸으로 돌아와 다음 문을 지난다
          const next = stepThrough(d, exp, door)
          verifyStep(next)
          exp = { at: home, visited: next.visited }
          queue.push(door.to)
        }
      }
      equal(exp.visited.size, d.rooms.length, `${d.seed} 닿은 방 수`)
      assert(
        revealOf(d, exp).connectionShown.every(Boolean),
        `${d.seed} 모두 방문하면 길도 모두 보임`,
      )
    }
  },
)

// ---- 전환 연출: 계획·길이·설정 ----
check('transition: 연출 길이는 통로 0.5초, 순간이동 1초(0.5초 + 0.5초)', () => {
  equal(SLIDE_MS, 500, '통로 이동')
  equal(FADE_MS, 500, '페이드 한 번')
  equal(moveDuration({ kind: 'slide', door: roomDoors(merged(), 0)[0] }), 500, '슬라이드')
  equal(moveDuration({ kind: 'fade' }), 1000, '페이드')
})

// ---- 벽은 바닥 바깥에: 둘레(고리)·방 사이 간격 ----
const near = (actual: number, expected: number, label = '') =>
  assert(Math.abs(actual - expected) < 1e-9, `${label} 기대 ${expected}, 실제 ${actual}`.trim())
const GAP = 2 * WALL // 두 방의 벽이 서로 닿도록 바닥 사이를 띄우는 간격
const overlapArea = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return Math.max(0, w) * Math.max(0, h)
}

check('roomView: 벽 두께 0.4칸, 창은 바닥 8칸 + 양쪽 벽 두께', () => {
  near(WALL, 0.4, '벽 두께')
  near(VIEW_CELLS, 8.8, '창이 보여 주는 칸 수')
})

check('roomView: ringBoxes — 입구방(문 하나)의 벽·문 바닥 값 (손으로 구한 정답)', () => {
  const d = merged()
  const { walls, openings, secretWalls } = ringBoxes(8, roomDoors(d, idAt(d, 7, 4)))
  equal(secretWalls.length, 0, '비밀 문 없음')
  // 서쪽 문(3~5칸 사이)을 뺀 서쪽 벽 두 구간 + 위·아래·오른쪽 벽 + 모서리 4개 = 9개
  equal(walls.length, 9, '벽 상자 수')
  equal(openings.length, 2, '문 바닥 칸 수')
  const [first, second] = openings
  // 색은 이웃한 바닥 칸과 번갈아 놓인다: (3,0)은 홀수 칸(1)이라 문 바닥은 0, (4,0)은 짝수 칸(0)이라 문 바닥은 1
  equal(first.shade, 0, '문 바닥 첫 칸 색')
  equal(second.shade, 1, '문 바닥 둘째 칸 색')
  equal(
    JSON.stringify([first.x, first.y, first.width, first.height, first.row, first.col]),
    '[-0.4,3,0.4,1,3,0]',
    '문 바닥 첫 칸',
  )
  equal(
    JSON.stringify([second.x, second.y, second.row, second.col]),
    '[-0.4,4,4,0]',
    '문 바닥 둘째 칸',
  )
})

check('roomView: 시드 200개 — 벽과 문 바닥이 바닥 바깥 둘레를 겹침 없이 정확히 채움', () => {
  for (const d of [merged(), ...walkDungeons]) {
    for (const room of d.rooms) {
      const size = roomGridSize(room)
      const doors = roomDoors(d, room.id)
      const { walls, openings, secretWalls } = ringBoxes(size, doors)
      const boxes = [...walls, ...openings]
      const where = `${d.seed} 방${room.id}`
      const area = (b: { width: number; height: number }) => b.width * b.height
      const ring = (size + 2 * WALL) ** 2 - size ** 2
      near(
        boxes.reduce((sum, b) => sum + area(b), 0),
        ring,
        `${where} 둘레 면적`,
      )
      const floor = { x: 0, y: 0, width: size, height: size }
      const outer = { x: -WALL, y: -WALL, width: size + 2 * WALL, height: size + 2 * WALL }
      boxes.forEach((box, i) => {
        near(overlapArea(box, floor), 0, `${where} 바닥을 덮음`)
        near(overlapArea(box, outer), area(box), `${where} 바깥 둘레 밖`)
        for (let j = i + 1; j < boxes.length; j++) {
          near(overlapArea(box, boxes[j]), 0, `${where} 상자끼리 겹침`)
        }
      })
      equal(openings.length, 2 * doors.filter((x) => !x.secret).length, `${where} 문 바닥 수`)
      for (const opening of openings) {
        assert(
          opening.row >= 0 && opening.row < size && opening.col >= 0 && opening.col < size,
          `${where} 문 바닥이 이어질 바닥 칸이 방 밖`,
        )
        // 이웃한 바닥 칸과 색이 번갈아 놓인다 (바닥은 (행+열)이 짝수면 0, 홀수면 1)
        assert(
          opening.shade !== (opening.row + opening.col) % 2,
          `${where} 문 바닥이 이웃 바닥 칸과 같은 색 (${opening.row},${opening.col})`,
        )
      }
      // 한 문의 두 칸(연달아 두 개)도 서로 번갈아 놓인다
      for (let i = 0; i + 1 < openings.length; i += 2) {
        assert(openings[i].shade !== openings[i + 1].shade, `${where} 문 바닥 두 칸이 같은 색`)
      }
      // 비밀 문은 벽 위에 색만 덧씌운다
      for (const box of secretWalls) {
        near(
          walls.reduce((sum, w) => sum + overlapArea(box, w), 0),
          area(box),
          `${where} 비밀 문이 벽 위가 아님`,
        )
      }
      equal(secretWalls.length, doors.filter((x) => x.secret).length, `${where} 비밀 문 수`)
    }
  }
})

check('transition: slidePlan — 일반 → 일반 (입구방 서쪽 문)', () => {
  const d = merged()
  const door = roomDoors(d, idAt(d, 7, 4))[0]
  const plan = slidePlan(d, door, { x: 0, y: 0 })
  near(plan.to.x, -(8 + GAP), '새 방 x')
  near(plan.to.y, 0, '새 방 y')
  near(plan.camera.from.x, 0, '출발 x')
  near(plan.camera.to.x, -(8 + GAP), '도착 x')
  near(plan.camera.to.y, 0, '도착 y')
  equal(plan.size.from, 8, '지금 방')
  equal(plan.size.to, 8, '새 방')
})

check('transition: slidePlan — 큰 방 → 일반 (남쪽 문, 스크롤한 채 나감)', () => {
  const d = merged()
  const door = roomDoors(d, idAt(d, 5, 0)).find((x) => x.side === 'S')!
  const plan = slidePlan(d, door, { x: 0, y: 8 })
  near(plan.to.x, 8, '새 방 x')
  near(plan.to.y, 16 + GAP, '새 방 y')
  near(plan.camera.from.y, 8, '출발 y')
  near(plan.camera.to.x, 8, '도착 x')
  near(plan.camera.to.y, 16 + GAP, '도착 y')
  equal(plan.size.from, 16, '지금 방')
  equal(plan.size.to, 8, '새 방')
})

check('transition: slidePlan — 일반 → 큰 방 (북쪽 문, 들어온 칸은 우하)', () => {
  const d = merged()
  const door = roomDoors(d, idAt(d, 7, 1)).find((x) => x.toRoom === idAt(d, 5, 0))!
  const plan = slidePlan(d, door, { x: 0, y: 0 })
  near(plan.to.x, -8, '새 방 x')
  near(plan.to.y, -(16 + GAP), '새 방 y')
  near(plan.camera.to.x, 0, '도착 x')
  near(plan.camera.to.y, -(16 + GAP) + 8, '도착 y')
  equal(plan.size.to, 16, '새 방')
})

check(
  'transition: slidePlan 시드 200개 — 두 방이 겹치지 않고 간격을 두고 문이 이어지며 끝 화면이 들어온 칸을 비춤',
  () => {
    for (const d of walkDungeons) {
      for (const room of d.rooms) {
        const size = roomGridSize(room)
        const max = size - 8
        const starts = [
          { x: 0, y: 0 },
          { x: max, y: max },
          { x: max, y: 0 },
          { x: 0, y: max },
        ]
        for (const door of roomDoors(d, room.id)) {
          const target = d.rooms[door.toRoom]
          const targetSize = roomGridSize(target)
          const mirror = roomDoors(d, door.toRoom).find(
            (m) =>
              m.toRoom === room.id &&
              m.from.row === door.to.row &&
              m.from.col === door.to.col &&
              m.to.row === door.from.row &&
              m.to.col === door.from.col,
          )!
          for (const start of starts) {
            const plan = slidePlan(d, door, start)
            const { x, y } = plan.to
            const where = `${d.seed} 방${room.id}→${door.toRoom} ${door.side}`
            equal(plan.size.from, size, `${where} 지금 방 크기`)
            equal(plan.size.to, targetSize, `${where} 새 방 크기`)
            // 두 방은 문이 난 변에서 벽 두께의 2배만큼 떨어져 서로 겹치지 않는다
            if (door.side === 'N') near(y + targetSize + GAP, 0, `${where} 위쪽 간격`)
            if (door.side === 'S') near(y, size + GAP, `${where} 아래쪽 간격`)
            if (door.side === 'W') near(x + targetSize + GAP, 0, `${where} 왼쪽 간격`)
            if (door.side === 'E') near(x, size + GAP, `${where} 오른쪽 간격`)
            // 문 두 칸이 같은 자리에서 이어진다
            if (door.side === 'N' || door.side === 'S') {
              equal(x + mirror.offset, door.offset, `${where} 가로로 문이 이어짐`)
            } else {
              equal(y + mirror.offset, door.offset, `${where} 세로로 문이 이어짐`)
            }
            // 카메라: 지금 보던 위치에서 출발해 새 방의 들어온 칸 쪽 끝에서 끝난다
            equal(JSON.stringify(plan.camera.from), JSON.stringify(start), `${where} 출발`)
            const entry = entryOffset(target, door.to)
            equal(plan.camera.to.x, x + entry.x, `${where} 끝 x`)
            equal(plan.camera.to.y, y + entry.y, `${where} 끝 y`)
            // 끝 화면 안에 들어온 문(두 칸)이 보인다
            const along = door.side === 'N' || door.side === 'S' ? entry.x : entry.y
            assert(
              mirror.offset >= along && mirror.offset + 2 <= along + 8,
              `${where} 끝 화면에 문이 안 보임`,
            )
          }
        }
      }
    }
  },
)

check('transition: 카메라 길은 ㄱ자 — 문 따라 맞춘 뒤 문을 지나감 (기준 던전)', () => {
  const d = merged()
  // 큰 방 → 일반: 문을 따라(x) 8칸 맞추고, 문을 지나(y) 8 + 간격만큼
  const bigDoor = roomDoors(d, idAt(d, 5, 0)).find((x) => x.side === 'S')!
  const big = slidePlan(d, bigDoor, { x: 0, y: 8 })
  equal(big.axis, 'x', '남쪽 문은 가로로 맞춤')
  near(big.split, 8 / (16 + GAP), '맞추는 데 쓰는 몫')
  const aligned = cameraAt(big, big.split)
  near(aligned.x, 8, '맞춤 끝 x')
  near(aligned.y, 8, '맞춤 끝 y')
  const halfway = cameraAt(big, big.split + (1 - big.split) / 2)
  near(halfway.x, 8, '문을 지나는 중 x')
  near(halfway.y, 8 + (8 + GAP) / 2, '문을 지나는 중 y')
  const end = cameraAt(big, 1)
  near(end.x, 8, '끝 x')
  near(end.y, 16 + GAP, '끝 y')
  // 이미 맞아 있으면 곧장 문을 지난다
  const startDoor = roomDoors(d, idAt(d, 7, 4))[0]
  const small = slidePlan(d, startDoor, { x: 0, y: 0 })
  equal(small.axis, 'y', '서쪽 문은 세로로 맞춤')
  equal(small.split, 0, '맞출 것이 없음')
  near(cameraAt(small, 0.5).x, -(8 + GAP) / 2, '곧장 이동')
  near(cameraAt(small, 0.5).y, 0, '곧장 이동 y')
})

check(
  'transition: 시드 200개 — 카메라가 지나가는 동안 8×8 창이 두 방의 바닥과 그 사이에만 있음(빈 곳이 비치지 않음)',
  () => {
    type Rect = { x: number; y: number; width: number; height: number }
    for (const d of walkDungeons) {
      for (const room of d.rooms) {
        const max = roomGridSize(room) - 8
        const starts = [
          { x: 0, y: 0 },
          { x: max, y: max },
          { x: max, y: 0 },
          { x: 0, y: max },
          { x: max / 2, y: max / 2 },
        ]
        for (const door of roomDoors(d, room.id)) {
          for (const start of starts) {
            const plan = slidePlan(d, door, start)
            const sa = plan.size.from
            const sb = plan.size.to
            const a: Rect = { x: 0, y: 0, width: sa, height: sa }
            const b: Rect = { x: plan.to.x, y: plan.to.y, width: sb, height: sb }
            // 두 방 사이: 문이 난 변을 따라 두 방이 겹치는 폭 × 두 바닥 사이의 간격(벽과 문 바닥이 채우는 자리)
            const lo = (u: number, v: number) => Math.max(u, v)
            const hi = (u: number, v: number) => Math.min(u, v)
            const seam: Rect =
              door.side === 'N' || door.side === 'S'
                ? {
                    x: lo(0, b.x),
                    width: hi(sa, b.x + sb) - lo(0, b.x),
                    y: door.side === 'S' ? sa : b.y + sb,
                    height: GAP,
                  }
                : {
                    y: lo(0, b.y),
                    height: hi(sa, b.y + sb) - lo(0, b.y),
                    x: door.side === 'E' ? sa : b.x + sb,
                    width: GAP,
                  }
            equal(JSON.stringify(cameraAt(plan, 0)), JSON.stringify(plan.camera.from), '출발')
            equal(JSON.stringify(cameraAt(plan, 1)), JSON.stringify(plan.camera.to), '도착')
            for (let i = 0; i <= 40; i++) {
              const cam = cameraAt(plan, i / 40)
              const view: Rect = { x: cam.x, y: cam.y, width: 8, height: 8 }
              const seen = overlapArea(view, a) + overlapArea(view, b) + overlapArea(view, seam)
              assert(
                Math.abs(seen - 64) < 1e-9,
                `${d.seed} 방${room.id}→${door.toRoom} ${door.side} ${start.x},${start.y} t=${i}/40 창이 방 밖을 비춤(보이는 면적 ${seen})`,
              )
            }
          }
        }
      }
    }
  },
)

check('transition: planMove — 다른 방으로 문을 지나면 슬라이드, 순간이동이면 페이드', () => {
  const d = merged()
  const from = exploration(d, [7, 4], [[7, 4]])
  const door = roomDoors(d, idAt(d, 7, 4))[0]
  const stepped = stepThrough(d, from, door)
  const slide = planMove(d, from, stepped, { kind: 'step', door }, false)
  equal(slide?.kind, 'slide', '문 이동')
  const visited = exploration(
    d,
    [7, 4],
    [
      [7, 4],
      [7, 3],
      [5, 0],
    ],
  )
  const jumped = teleportTo(d, visited, { row: 7, col: 3 })
  equal(planMove(d, visited, jumped, { kind: 'jump' }, false)?.kind, 'fade', '순간이동')
})

check('transition: planMove — 같은 방 안 이동과 움직임 줄이기에서는 연출 없음', () => {
  const d = merged()
  const inBig = exploration(
    d,
    [6, 1],
    [
      [7, 4],
      [5, 0],
    ],
  )
  const sameRoom = teleportTo(d, inBig, { row: 5, col: 1 })
  equal(planMove(d, inBig, sameRoom, { kind: 'jump' }, false), null, '큰 방 안의 다른 칸')
  const from = exploration(d, [7, 4], [[7, 4]])
  const door = roomDoors(d, idAt(d, 7, 4))[0]
  const stepped = stepThrough(d, from, door)
  equal(planMove(d, from, stepped, { kind: 'step', door }, true), null, '움직임 줄이기: 문 이동')
  const visited = exploration(
    d,
    [7, 4],
    [
      [7, 4],
      [7, 3],
    ],
  )
  const jumped = teleportTo(d, visited, { row: 7, col: 3 })
  equal(planMove(d, visited, jumped, { kind: 'jump' }, true), null, '움직임 줄이기: 순간이동')
})

check('motion: 저장된 글자는 true/false 만 읽고 나머지는 없는 값으로 봄', () => {
  equal(parseReducedMotion('true'), true)
  equal(parseReducedMotion('false'), false)
  for (const raw of [null, '', '1', 'yes', 'TRUE', '{}']) {
    equal(parseReducedMotion(raw), null, `값 ${raw}`)
  }
})

check('motion: 직접 고른 값이 있으면 그 값, 없으면 컴퓨터 설정을 따름', () => {
  equal(resolveReducedMotion(null, true), true, '저장 없음 + 컴퓨터 켬')
  equal(resolveReducedMotion(null, false), false, '저장 없음 + 컴퓨터 끔')
  equal(resolveReducedMotion(false, true), false, '직접 끔이 우선')
  equal(resolveReducedMotion(true, false), true, '직접 켬이 우선')
})

check('motion: 저장하고 다시 읽으면 같은 값, 저장소가 막혀도 던지지 않음', () => {
  const storage = fakeStorage()
  equal(loadReducedMotion(storage), null, '처음엔 없음')
  saveReducedMotion(storage, true)
  equal(storage.data.get(REDUCED_MOTION_KEY), 'true', '저장된 글자')
  equal(loadReducedMotion(storage), true, '읽기')
  saveReducedMotion(storage, false)
  equal(loadReducedMotion(storage), false, '덮어쓰기')
  equal(loadReducedMotion(fakeStorage({ [REDUCED_MOTION_KEY]: 'banana' })), null, '망가진 값')
  const broken = fakeStorage({}, true)
  equal(loadReducedMotion(broken), null, '읽기 실패')
  saveReducedMotion(broken, true)
  equal(loadReducedMotion(null), null, '저장소 없음')
  saveReducedMotion(null, true)
})

// ---- 맵 미리보기 옵션(임시): 모르는 방을 투명하게 깔지 ----
check('mapPreview: 저장된 값이 없거나 망가졌으면 꺼짐(기본값)', () => {
  equal(loadMapPreview(null), false, '저장소 없음')
  equal(loadMapPreview(fakeStorage()), false, '값 없음')
  for (const raw of ['', '1', 'yes', 'TRUE', '{}']) {
    equal(loadMapPreview(fakeStorage({ [MAP_PREVIEW_KEY]: raw })), false, `망가진 값 ${raw}`)
  }
  equal(loadMapPreview(fakeStorage({}, true)), false, '읽기 실패')
})

check('mapPreview: 켠 것은 저장되고 다시 읽으면 켜짐, 다시 끄면 꺼짐', () => {
  const storage = fakeStorage()
  saveMapPreview(storage, true)
  equal(storage.data.get(MAP_PREVIEW_KEY), 'true', '저장된 글자')
  equal(loadMapPreview(storage), true, '켜짐')
  saveMapPreview(storage, false)
  equal(loadMapPreview(storage), false, '꺼짐')
})

check('mapPreview: 저장소가 막혀도 던지지 않고, 움직임 줄이기와 다른 칸에 저장됨', () => {
  saveMapPreview(fakeStorage({}, true), true)
  saveMapPreview(null, true)
  assert((MAP_PREVIEW_KEY as string) !== REDUCED_MOTION_KEY, '같은 키')
  const storage = fakeStorage()
  saveMapPreview(storage, true)
  equal(loadReducedMotion(storage), null, '움직임 줄이기는 건드리지 않음')
  saveReducedMotion(storage, false)
  equal(loadMapPreview(storage), true, '맵 미리보기는 건드리지 않음')
})

// ---- 강조 효과 옵션: 문·지도의 깜박이는 강조를 켜고 끌지 ----
check('highlight: 저장된 값이 없거나 망가졌으면 켜짐(기본값)', () => {
  equal(loadHighlight(null), true, '저장소 없음')
  equal(loadHighlight(fakeStorage()), true, '값 없음')
  for (const raw of ['', '1', 'no', 'FALSE', '{}']) {
    equal(loadHighlight(fakeStorage({ [HIGHLIGHT_KEY]: raw })), true, `망가진 값 ${raw}`)
  }
  equal(loadHighlight(fakeStorage({}, true)), true, '읽기 실패')
})

check('highlight: 끈 것은 저장되고 다시 읽으면 꺼짐, 다시 켜면 켜짐', () => {
  const storage = fakeStorage()
  saveHighlight(storage, false)
  equal(storage.data.get(HIGHLIGHT_KEY), 'false', '저장된 글자')
  equal(loadHighlight(storage), false, '꺼짐')
  saveHighlight(storage, true)
  equal(loadHighlight(storage), true, '켜짐')
})

check('highlight: 저장소가 막혀도 던지지 않고, 다른 옵션과 다른 칸에 저장됨', () => {
  saveHighlight(fakeStorage({}, true), false)
  saveHighlight(null, false)
  assert((HIGHLIGHT_KEY as string) !== MAP_PREVIEW_KEY, '맵 미리보기와 같은 키')
  assert((HIGHLIGHT_KEY as string) !== REDUCED_MOTION_KEY, '움직임 줄이기와 같은 키')
  const storage = fakeStorage()
  saveHighlight(storage, false)
  equal(loadMapPreview(storage), false, '맵 미리보기는 건드리지 않음')
  equal(loadReducedMotion(storage), null, '움직임 줄이기는 건드리지 않음')
  saveMapPreview(storage, true)
  equal(loadHighlight(storage), false, '강조 효과는 건드리지 않음')
})

// ---- 랜덤 연출: 시드를 한 글자씩 입력하는 일정 ----
check('randomReveal: 8글자가 0.5초에 걸쳐 한 글자씩 입력되고 마지막엔 시드 전체가 된다', () => {
  const steps = revealSteps('F5UR68U6')
  equal(steps.length, 8, '단계 수')
  equal(RANDOM_REVEAL_MS, 500, '전체 시간')
  steps.forEach((step, index) => {
    equal(step.text, 'F5UR68U6'.slice(0, index + 1), `${index + 1}번째 단계의 입력 글자`)
  })
  equal(steps[0].atMs, 0, '첫 글자는 바로')
  for (let index = 1; index < steps.length; index += 1) {
    assert(steps[index].atMs > steps[index - 1].atMs, '시각이 계속 늘어난다')
  }
  assert(steps[7].atMs < RANDOM_REVEAL_MS, '마지막 글자도 끝나는 시각(0.5초)보다 앞')
  equal(steps[7].atMs, 437.5, '글자 간격 62.5ms')
})

check('randomReveal: 글자 수가 달라도 같은 전체 시간에 맞춘다', () => {
  const steps = revealSteps('AB')
  equal(steps.length, 2, '단계 수')
  equal(steps[1].atMs, RANDOM_REVEAL_MS / 2, '둘째 글자 시각')
  equal(revealSteps('').length, 0, '빈 시드')
})

report()
