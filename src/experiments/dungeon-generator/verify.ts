// 던전 생성기 검증 스크립트. `npm run verify:dungeon` 으로 실행한다.
// 테스트 도구 없이 Node 가 TypeScript 를 바로 실행한다. (node:* import 와 process 는 쓰지 않는다)
import { createRng } from './rng.ts'
import { isValidSeed, normalizeSeedInput, randomSeed, resolveSeedParam } from './seed.ts'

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

report()
