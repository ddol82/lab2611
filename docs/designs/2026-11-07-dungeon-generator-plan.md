# 던전 생성기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 8자리 시드로 8×8 격자 안에 31칸 던전을 결정적으로 만들고, 지도로 보여 주는 실험 `dungeon-generator`를 만든다.

**Architecture:** 생성 로직(순수 `.ts`)과 화면(`.tsx`)을 분리한다. 생성은 `가지 나무 키우기 → 고리 만들기 → 특수방 고르기 → 큰 방 합치기 → 규칙 검사`의 독립 단계이고, 값은 `config.ts` 하나에, 규칙 검사는 "규칙 하나 = 함수 하나" 목록에 둔다. 테스트 도구 대신 Node 24가 TypeScript를 바로 실행하는 `verify.ts`로 검증한다.

**Tech Stack:** React 19, TypeScript 6.0, react-router-dom(`useSearchParams`), 일반 SVG, CSS Modules. 새 의존성 없음.

**Spec:** `docs/designs/2026-11-07-dungeon-generator-design.md`

## Global Constraints

- 새 의존성을 추가하지 않는다. Node 24, TypeScript 6.0(`erasableSyntaxOnly`: enum·파라미터 프로퍼티 금지, 타입은 `import type`).
- 폴더는 `src/experiments/dungeon-generator/`, 브랜치는 `feature/dungeon-generator`. `meta.ts`: `id: 4`, 제목 `던전 생성기`, 날짜 `2026-11-07`.
- 생성 로직에서 `Math.random()`·`Date`를 쓰지 않는다(시드 난수만). 예외: UI용 `randomSeed()`.
- 시드는 8자리 고정, 문자는 `0-9`와 `A-Z`(36가지).
- 격자 8×8, 방 31칸. 시작 1·도착 1·중간보스 1·이벤트 2·비밀 1·일반 25칸(큰 방 4칸 포함).
- 이모지: 🚪 시작, 🪜 도착, 💀 중간보스, 🎲 이벤트, ❓ 비밀방(점선, 항상 표시).
- 고리에는 일반방만. 큰 방은 최대 1개(2×2, 일반방 4칸). 2×2 고리 후보가 있으면 반드시 하나를 합친다.
- import: 생성 로직 `.ts`는 Node로 직접 실행하므로 같은 폴더에서 `./x.ts`(확장자 포함) 상대 경로. `.tsx`는 `@/experiments/dungeon-generator/x` 별칭.
- 커밋 메시지는 한글, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 마칠 때 `npm run check` 통과.

## Review Focus

1. 주소의 시드가 소문자·한글·너무 짧거나 긴 값(`?seed=abc`)일 때: 대문자로 바꿔 유효하면 그 시드, 아니면 랜덤으로 대체하고 주소를 고친다. 멈추지 않는다. → Task 1, 6
2. 입력창에 긴 글·공백·한글·소문자를 붙여넣을 때: 허용 문자만 남기고 8자로 자른다. → Task 1
3. `00000000`, `AAAAAAAA`, `ZZZZZZZZ`, `12345678`, `00000001` 같은 규칙적인 시드가 서로 다른 던전을 만들고 규칙을 지킨다. → Task 5
4. 규칙에 맞는 던전을 못 만드는 설정에서 무한 반복 없이 오류로 끝나고, 화면은 빈 화면 대신 오류 문구를 보여 준다. → Task 5, 6
5. 클립보드 쓰기가 거부될 때 "복사 실패"를 보여 주고 화면이 멈추지 않는다. → Task 6

---

## File Structure

`src/experiments/dungeon-generator/` — `types.ts`(데이터 모양) · `config.ts`(고정값) · `rng.ts`(시드 난수) · `seed.ts`(시드 입력 처리) · `graph.ts`(격자·그래프 보조) · `rules.ts`(규칙 검사 목록) · `growTree.ts`·`addLoops.ts`·`placeSpecials.ts`·`mergeBigRoom.ts`(생성 단계) · `generate.ts`(파이프라인) · `verify.ts`(검증 스크립트) · `DungeonMap.tsx`·`SeedBar.tsx`·`RoomPreview.tsx`·`index.tsx`·`meta.ts`·`DungeonGenerator.module.css`(화면).

## Task 1: 기반 — 타입, 설정, 난수, 시드 처리

**Files:** Create `types.ts`, `config.ts`, `rng.ts`, `seed.ts`, `verify.ts` · Modify `package.json`(스크립트 `"verify:dungeon": "node src/experiments/dungeon-generator/verify.ts"`)

**Interfaces — Produces:**

```ts
// types.ts
export type RoomKind = 'start' | 'end' | 'boss' | 'event' | 'secret' | 'normal'
export interface Cell {
  row: number
  col: number
}
export interface Room {
  id: number
  kind: RoomKind
  cells: Cell[]
} // 1칸, 큰 방은 4칸(좌상·우상·좌하·우하)
export interface Connection {
  a: number
  b: number
  from: Cell
  to: Cell
} // from∈a, to∈b, 서로 이웃한 칸
export interface DungeonDraft {
  size: number
  rooms: Room[]
  connections: Connection[]
} // rooms[i].id === i
export interface Dungeon extends DungeonDraft {
  seed: string
  attempts: number
}
// config.ts
export interface RoomStyle {
  label: string
  emoji: string
  color: string
}
export interface SpecialRoomSpec {
  kind: Exclude<RoomKind, 'normal'>
  count: number
  allowedInLoop: boolean
}
export interface DungeonConfig {
  size: number
  totalCells: number
  specials: SpecialRoomSpec[]
  styles: Record<RoomKind, RoomStyle>
  growth: { newestBias: number }
  loops: { minAttempts: number; maxAttempts: number }
  bigRoom: { side: number; maxCount: number }
  maxRetries: number
}
export const DUNGEON_CONFIG: DungeonConfig
export function specialTotal(config: DungeonConfig): number // 특수방 수 합(6)
// rng.ts
export interface Rng {
  next(): number
  int(maxExclusive: number): number
  chance(p: number): boolean
  pick<T>(items: readonly T[]): T
  shuffle<T>(items: readonly T[]): T[]
}
export function createRng(seed: string, attempt: number): Rng
// seed.ts
export const SEED_LENGTH = 8
export function normalizeSeedInput(raw: string): string // 대문자로 바꾸고 [0-9A-Z]만 남긴 뒤 8자로 자름
export function isValidSeed(s: string): boolean // /^[0-9A-Z]{8}$/
export function resolveSeedParam(raw: string | null): string | null // 대문자로 바꿔 유효하면 그 값, 아니면 null
export function randomSeed(): string // Math.random 사용, 항상 유효한 시드
```

`DUNGEON_CONFIG` 값: `size 8`, `totalCells 31`, 특수방(모두 `allowedInLoop: false`) start 1·end 1·boss 1·event 2·secret 1, 스타일은 Global Constraints의 이모지와 색 `start #2e9e5b`·`end #d4a017`·`boss #8e44ad`·`event #2f7fd1`·`secret #8a94a6`·`normal #8a94a6`(일반방 emoji는 빈 문자열), `growth.newestBias 0.5`, `loops {minAttempts 0, maxAttempts 4}`, `bigRoom {side 2, maxCount 1}`, `maxRetries 50`.

- [ ] **Step 1: 설계 문서와 이 계획을 먼저 커밋** — `git add docs/designs`, 메시지 `던전 생성기 설계 문서와 구현 계획 추가`.
- [ ] **Step 2: `verify.ts` 뼈대를 쓴다.** `check(name: string, fn: () => void)`가 결과를 `✓/✗`로 출력해 모으고, 파일 끝의 `report()`가 하나라도 실패면 `throw new Error`로 끝낸다(종료 코드 1). Node 전용 import(`node:*`)·`process`는 쓰지 않는다(`@types/node`가 없음). 이후 Task가 `check`를 이어서 추가한다.
- [ ] **Step 3: 실패하는 검사를 쓴다.** 이름과 단언:
  - `rng: 같은 시드·시도는 같은 수열` — `createRng('7K3F9QZ2', 0)` 두 개의 `next()` 20개가 같다.
  - `rng: 시도 번호가 다르면 수열이 다름`, `rng: 비슷한 시드(00000000/00000001)의 첫 값이 다름`
  - `rng: int는 [0,max), shuffle은 순열` — `int(8)` 1,000회가 0~7, `shuffle([1..10])`을 정렬하면 원본과 같다.
  - `seed: normalizeSeedInput` — `'abc-123 xyzQ9'`→`'ABC123XY'`, `'가나다'`→`''`, `'  7k3f9qz2extra'`→`'7K3F9QZ2'`.
  - `seed: isValidSeed` — `'7K3F9QZ2'` true, `'7k3f9qz2'`·`'7K3F9QZ'`·`'7K3F9QZ22'` false.
  - `seed: resolveSeedParam` — `'7k3f9qz2'`→`'7K3F9QZ2'`, `'abc'`·`null`·`'가나다라마바사아'`→`null`.
  - `seed: randomSeed 100회가 모두 유효`
- [ ] **Step 4: 실행해 실패를 확인** — `npm run verify:dungeon` → 모듈 없음 오류.
- [ ] **Step 5: 위 인터페이스대로 구현.** 난수는 `` `${seed}:${attempt}` ``를 128비트로 해시(cyrb128)해 sfc32 상태로 쓰고, 처음 12개를 버린다.
- [ ] **Step 6: 통과 확인** — `npm run verify:dungeon` → 모든 검사 `✓`, 종료 코드 0. `npm run lint`·`npm run format:check`도 통과.
- [ ] **Step 7: 커밋** — `던전 생성기 기반(타입, 설정, 시드 난수, 시드 입력 처리) 추가`.

## Task 2: 그래프 보조와 규칙 검사

**Files:** Create `graph.ts`, `rules.ts` · Modify `verify.ts`

**Interfaces — Consumes:** Task 1의 타입·`DungeonConfig`. **Produces:**

```ts
// graph.ts
export function cellKey(c: Cell): string // `${row},${col}`
export function neighborsOf(c: Cell, size: number): Cell[] // 위·오른쪽·아래·왼쪽 순, 격자 안만
export function areAdjacent(a: Cell, b: Cell): boolean
export function adjacencyList(roomCount: number, connections: readonly Connection[]): number[][]
export function isConnected(roomCount: number, connections: readonly Connection[]): boolean
export function findLoopRoomIds(roomCount: number, connections: readonly Connection[]): Set<number> // 빼도 이어지는 연결선(=고리의 일부)의 양 끝 방
// rules.ts
export interface Rule {
  name: string
  check(d: DungeonDraft, c: DungeonConfig): string[]
}
export const DUNGEON_RULES: readonly Rule[]
export function validateDungeon(d: DungeonDraft, c: DungeonConfig): string[] // 위반 문구, 빈 배열이면 통과. 문구는 `[규칙이름] …`로 시작
```

규칙 이름(정확히): `칸 수`(칸 합 = `totalCells`), `종류별 개수`(특수방은 종류별 `count`, 일반방 칸 수 = `totalCells − specialTotal`), `격자 안·칸 겹침 없음`, `연결은 이웃한 칸끼리`(`from`·`to`가 각 방의 칸이고 서로 이웃), `모든 방이 이어짐`, `고리에는 허용된 방만`(고리의 방은 `normal`이거나 `allowedInLoop: true`인 종류), `큰 방 모양과 개수`(칸 4개짜리는 2×2 정사각형이고 `maxCount` 이하), `큰 방 없이 2×2 고리 없음`(큰 방이 하나도 없으면 한 칸짜리 방 4개가 2×2로 4연결된 곳이 없어야 함).

- [ ] **Step 1: 실패하는 검사를 쓴다.** `verify.ts`에 `buildDungeon(cells: [number, number, RoomKind][], links: [number, number, number, number][], bigRoomAt?: [number, number]): Dungeon`을 만든다. `links`는 `[행1,열1,행2,열2]`이고, `bigRoomAt=[r,c]`면 그 좌상단 2×2 칸의 방 4개를 하나로 합쳐 방 번호를 0부터 다시 매기고 안쪽 연결을 지운다. 기준 던전(`FIXTURE`)은 아래 데이터에 `bigRoomAt=[5,0]`:
  - 칸(31): `[7,1,start] [1,7,end] [3,0,event] [4,6,event] [2,1,boss] [0,3,secret]`, 일반방 25칸 `(6,1)(5,1)(5,2)(5,3)(4,3)(3,3)(3,4)(3,5)(2,5)(1,5)(1,6)(6,0)(5,0)(4,0)(5,4)(5,5)(5,6)(2,3)(2,2)(4,5)(0,5)(0,4)(7,2)(7,3)(7,4)`
  - 연결(32): `7,1-6,1 · 6,1-5,1 · 5,1-5,2 · 5,2-5,3 · 5,3-4,3 · 4,3-3,3 · 3,3-3,4 · 3,4-3,5 · 3,5-2,5 · 2,5-1,5 · 1,5-1,6 · 1,6-1,7 · 6,1-6,0 · 6,0-5,0 · 5,0-4,0 · 4,0-3,0 · 5,3-5,4 · 5,4-5,5 · 5,5-5,6 · 5,6-4,6 · 3,3-2,3 · 2,3-2,2 · 2,2-2,1 · 3,5-4,5 · 1,5-0,5 · 0,5-0,4 · 0,4-0,3 · 7,1-7,2 · 7,2-7,3 · 7,3-7,4 · 5,0-5,1 · 4,5-5,5`

  검사: `rules: 기준 던전은 위반 0건`, 그리고 기준 던전을 하나씩 망가뜨려 해당 규칙 이름이 위반에 나오는지 확인한다 — `rules: 보스방이 고리 안이면 '고리에는 허용된 방만'`(보스를 고리 안인 `(3,4)`로 옮기고 `(2,1)`은 일반방으로), `rules: 연결을 끊으면 '모든 방이 이어짐'`, `rules: 떨어진 칸 연결은 '연결은 이웃한 칸끼리'`, `rules: 일반방 하나를 빼면 '칸 수'`, `rules: 큰 방이 둘이면 '큰 방 모양과 개수'`, `rules: 합치지 않은 기준 던전(bigRoomAt 없음)은 '큰 방 없이 2×2 고리 없음'`.

- [ ] **Step 2: 실패 확인** — `npm run verify:dungeon` → `graph.ts` 없음 오류.
- [ ] **Step 3: 구현.** `findLoopRoomIds`는 연결선마다 그것만 빼고 `isConnected`를 확인하는 단순한 방식으로 한다(31칸이라 충분).
- [ ] **Step 4: 통과 확인** — 모든 검사 `✓`. 린트·포맷 통과.
- [ ] **Step 5: 커밋** — `던전 규칙 검사 목록과 그래프 보조 함수 추가`.

## Task 3: ① 가지 나무 키우기, ② 고리 만들기

**Files:** Create `growTree.ts`, `addLoops.ts` · Modify `verify.ts`

**Interfaces — Consumes:** `Rng`, `DungeonConfig`, `DungeonDraft`, `neighborsOf`, `cellKey`, `findLoopRoomIds`, `specialTotal`. **Produces:**

```ts
export function growTree(rng: Rng, config: DungeonConfig): DungeonDraft | null // 31칸을 못 채우면 null
export function addLoops(rng: Rng, draft: DungeonDraft, config: DungeonConfig): DungeonDraft
```

알고리즘: **growTree** — 시작 칸을 `rng.int(size)`로 두 번 뽑고 활성 목록에 넣는다. `totalCells`가 될 때까지 반복: 활성 목록이 비면 `null`; 확률 `growth.newestBias`로 마지막 칸, 아니면 무작위 칸을 고른다; 격자 안의 빈 이웃이 없으면 그 칸을 목록에서 빼고, 있으면 하나를 골라 방(`kind: 'normal'`)과 부모와의 연결을 추가하고 활성 목록에 넣는다. **addLoops** — 시도 횟수 `k`를 `[minAttempts, maxAttempts]`에서 뽑고, `k`번 반복: 이웃해 있지만 연결이 없는 방 쌍(방 번호·방향 순으로 나열)이 없으면 중단; 하나를 골라 연결을 추가하고, 고리에 속하지 않는 방이 `허용되지 않는 특수방 수 합` 미만이 되면 그 연결을 취소한다. 입력 `draft`를 바꾸지 않고 새 객체를 돌려준다.

- [ ] **Step 1: 실패하는 검사를 쓴다.** 시드 0~199(`seedFromIndex(i)`, Task 5와 공용으로 `verify.ts`에 둠), 시도 0:
  - `growTree: 31칸, 연결 30개, 모두 이어진 나무` (null이면 건너뛰되 null 비율이 5% 이하)
  - `growTree: 연결은 모두 이웃한 칸끼리, 칸 겹침 없음`
  - `addLoops: 연결이 30개 이상, 중복 연결 없음, 모두 이어짐`
  - `addLoops: 고리 밖 방이 항상 6개 이상`
  - `addLoops: 입력 draft는 바뀌지 않음`
  - `addLoops: 200개 중 고리가 있는 던전과 없는 던전이 모두 있음`
- [ ] **Step 2: 실패 확인** → 모듈 없음.
- [ ] **Step 3: 구현** (위 알고리즘).
- [ ] **Step 4: 통과 확인.** 린트·포맷 통과.
- [ ] **Step 5: 커밋** — `던전 생성 1·2단계(가지 나무 키우기, 고리 만들기) 추가`.

## Task 4: ③ 특수방 고르기, ④ 큰 방 합치기

**Files:** Create `placeSpecials.ts`, `mergeBigRoom.ts` · Modify `verify.ts`

**Interfaces — Consumes:** Task 1~3. **Produces:**

```ts
export function placeSpecials(
  rng: Rng,
  draft: DungeonDraft,
  config: DungeonConfig,
): DungeonDraft | null // 자리가 모자라면 null
export function findBigRoomCandidates(draft: DungeonDraft, config: DungeonConfig): Cell[] // 후보 2×2의 좌상단 칸, 행·열 순
export function mergeBigRoom(rng: Rng, draft: DungeonDraft, config: DungeonConfig): DungeonDraft
```

알고리즘: **placeSpecials** — 허용되지 않는 종류(`allowedInLoop: false`)는 고리 밖 방에서만, 허용되는 종류는 모든 방에서 뽑는다. 후보를 `rng.shuffle`해 `specials` 표 순서대로 `count`만큼 배정하고 나머지는 `normal`. **findBigRoomCandidates** — 한 칸짜리 일반방 4개가 2×2로 놓이고 그 둘레 연결 4개가 모두 있는 곳. **mergeBigRoom** — 후보가 없으면 그대로 반환, 있으면 `rng.pick`으로 하나를 골라 4칸(좌상·우상·좌하·우하)을 한 방으로 합친다. 안쪽 연결은 없애고 바깥 연결은 큰 방에 붙이며(`from`·`to` 칸은 유지), 방 번호를 0부터 다시 매긴다. `bigRoom.maxCount` 만큼만 합치고, `bigRoom.side`는 2만 지원한다(다른 값이면 오류).

- [ ] **Step 1: 실패하는 검사를 쓴다.**
  - `placeSpecials: 종류별 개수와 일반방 25칸`, `placeSpecials: 특수방은 모두 고리 밖`(200개 시드, Task 3 파이프라인 결과 사용)
  - `placeSpecials: 고리 밖 방이 모자라면 null` (고리 밖 방이 5개뿐인 손으로 만든 초안)
  - `findBigRoomCandidates: 기준 던전의 합치기 전 초안에서 후보가 정확히 [(5,0)] 하나`
  - `mergeBigRoom: 후보가 겹치는 2×3 전체 연결 초안에서 (0,0) 또는 (0,1)이 합쳐지고, 큰 방이 정확히 1개, 칸 수 보존, 방 번호가 0..n-1`
  - `mergeBigRoom: 후보가 없으면 입력 그대로`, `mergeBigRoom: 합친 뒤 중복 연결 없음, 안쪽 연결 없음`
  - `mergeBigRoom: 같은 시드의 rng면 같은 후보를 고름`
- [ ] **Step 2: 실패 확인** → 모듈 없음.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인.** 린트·포맷 통과.
- [ ] **Step 5: 커밋** — `던전 생성 3·4단계(특수방 고르기, 큰 방 합치기) 추가`.

## Task 5: 파이프라인과 전체 검증

**Files:** Create `generate.ts` · Modify `verify.ts`

**Interfaces — Consumes:** Task 1~4. **Produces:**

```ts
export function generateDungeon(seed: string, config: DungeonConfig = DUNGEON_CONFIG): Dungeon
// attempt 0..maxRetries-1: createRng(seed, attempt) → growTree → addLoops → placeSpecials → mergeBigRoom → validateDungeon.
// 첫 통과 결과를 돌려주고(attempts = attempt+1), 끝까지 실패하면 시드가 들어간 메시지로 throw new Error.
```

- [ ] **Step 1: 실패하는 검사를 쓴다.** `seedFromIndex(i)`는 `i`로 만든 8자리 36진수 문자열(결정적이고 서로 다름).
  - `generate: 같은 시드 두 번은 JSON이 완전히 같음` (시드 200개)
  - `generate: 시드 10,000개 모두 규칙 위반 0건, 오류 없음`
  - `generate: 시드 1,000개의 지도 모양이 95% 이상 서로 다름`
  - `generate: 패턴 시드 5개(00000000, AAAAAAAA, ZZZZZZZZ, 12345678, 00000001)는 서로 다른 던전이고 규칙을 지킴`
  - `generate: 만들 수 없는 설정(시작방 40개, maxRetries 3)은 시드가 들어간 오류로 끝남`
  - 통계 출력(실패 판정 아님): 시도 횟수 분포, "고리 없음 / 고리만 있음 / 큰 방 있음" 비율, 각 종류의 샘플 시드 1개씩(Task 6 화면 확인에 씀).
- [ ] **Step 2: 실패 확인** → `generate.ts` 없음.
- [ ] **Step 3: 구현.** 10,000개 실행이 수 초 안에 끝나야 한다.
- [ ] **Step 4: 통과 확인** — 모든 검사 `✓`, 통계 출력. 통계의 평균 시도 횟수가 1.5회 이상이거나 실행이 10초를 넘으면 `config.ts`의 `growth.newestBias`·`loops`를 조정하고 다시 실행.
- [ ] **Step 5: 커밋** — `던전 생성 파이프라인과 전체 검증 스크립트 추가`.

## Task 6: 화면

**Files:** Create `DungeonMap.tsx`, `SeedBar.tsx`, `RoomPreview.tsx`, `index.tsx`, `meta.ts`, `DungeonGenerator.module.css`

**Interfaces — Consumes:** `generateDungeon`, `Dungeon`, `DUNGEON_CONFIG`, `normalizeSeedInput`, `isValidSeed`, `resolveSeedParam`, `randomSeed`, `SEED_LENGTH`. **Produces:**

```tsx
// DungeonMap.tsx — 지도 SVG. 빈 칸은 옅은 점선, 연결선은 회색(비밀방 쪽은 점선), 방은 config.styles의 색+이모지, 큰 방은 2×2 영역 하나. 격자 크기는 dungeon.size.
export default function DungeonMap(props: { dungeon: Dungeon }) // 루트 <svg data-testid="dungeon-map">, 각 방 <g data-kind="…">
// SeedBar.tsx — 입력창(aria-label "시드") + [생성] + [🎲 랜덤] + [링크 복사] + 안내 "8자리 · 숫자(0-9)와 대문자(A-Z)"
export default function SeedBar(props: {
  value: string
  canGenerate: boolean
  copyState: 'idle' | 'copied' | 'failed'
  onChange(raw: string): void
  onGenerate(): void
  onRandom(): void
  onCopyLink(): void
})
// RoomPreview.tsx — 빈 영역, 흐린 "방 미리보기" 글자만
export default function RoomPreview()
// meta.ts — id 4, title '던전 생성기', description '8자리 시드로 만드는 8×8 던전 지도', tags ['generator', 'seed'], date '2026-11-07'
```

`index.tsx` 동작(슬러그 `dungeon-generator`): 입력값은 `normalizeSeedInput`으로 처리. 적용된 시드는 `useState(() => resolveSeedParam(params.get('seed')) ?? randomSeed())`로 한 번만 정하고, 주소의 `seed`가 다르면 `setSearchParams({ seed }, { replace: true })`로 맞춘다(effect). `useMemo`로 `generateDungeon`을 호출하되 예외는 잡아 오류 문구를 지도 자리에 보여 준다. [생성]·Enter는 8자리일 때만 적용, [🎲 랜덤]은 새 시드를 입력창에 넣고 바로 적용, [링크 복사]는 `${location.origin}${location.pathname}?seed=${seed}`를 `navigator.clipboard.writeText`로 복사해 성공이면 `copied`, 거부되면 `failed`를 1.5초 보여 준다(타이머는 언마운트 때 정리). 레이아웃은 위 시드 줄, 아래 왼쪽 지도·오른쪽 방 미리보기. 루트는 `.stage` 안을 채우도록 `position: absolute; inset: 0; overflow: auto`.

- [ ] **Step 1: 검증용 시드를 준비** — `npm run verify:dungeon` 통계의 샘플 시드(고리 없음 / 고리만 / 큰 방 있음)를 적어 둔다.
- [ ] **Step 2: 구현** (위 인터페이스대로).
- [ ] **Step 3: 정적 검사** — `npm run lint`, `npm run format:check`, `npx tsc` 통과.
- [ ] **Step 4: 브라우저 확인** — `preview_start`(`lab2611-dev`)로 `/lab/dungeon-generator`를 열어 확인:
  - 홈 목록에 "던전 생성기"가 id 최신순으로 맨 위에 보이고 카드가 열린다.
  - 처음 열면 주소에 `?seed=` 8자리가 들어가고 지도가 보인다. 새로고침해도 같은 지도다.
  - 같은 시드를 두 번 [생성]하면 `[data-testid="dungeon-map"]`의 `outerHTML`이 같다.
  - 샘플 시드 3종: 고리 없음·고리만·큰 방(2×2 영역 하나) 모양이 보이고, 비밀방은 점선 ❓, 방 칸 수가 31이다.
  - 입력에 `abc-123 가나다 xyzq9` 붙여넣기 → `ABC123XY`만 남는다. 7자리면 [생성]이 비활성이다.
  - `?seed=abc`, `?seed=가나다라마바사아`, `?seed=7k3f9qz2`로 열기 → 앞의 둘은 랜덤으로 대체되고 주소가 바뀌며, 셋째는 `7K3F9QZ2`로 열린다.
  - [🎲 랜덤]으로 시드와 지도가 바뀌고 주소도 바뀐다. [링크 복사] 후 "복사됨"이 보이고, `navigator.clipboard.writeText`를 거부하도록 덮어쓴 뒤에는 "복사 실패"가 보인다.
  - 오류 문구: `index.tsx`의 `generateDungeon` 호출을 임시로 `throw new Error('테스트')`로 바꿔 지도 자리에 오류 문구가 보이고 화면이 멈추지 않는지 확인한 뒤 되돌린다.
  - 콘솔 오류가 없다.
- [ ] **Step 5: 커밋** — `던전 생성기 화면(지도, 시드 입력, 방 미리보기 자리) 추가`.

## Task 7: 문서와 마무리

**Files:** Modify `README.md`, `docs/conventions.md`

- [ ] **Step 1: 문서** — README "현재 실험"에 `던전 생성기 — 8자리 시드로 만드는 8×8 던전 지도` 한 줄 추가. `docs/conventions.md`의 import 경로 항목에 "`src/experiments/dungeon-generator/`의 생성 로직 `.ts`는 Node로 직접 실행해 검증하므로 같은 폴더 안에서 확장자를 붙인 상대 경로(`./rng.ts`)를 쓴다"와 `npm run verify:dungeon` 사용법(규칙을 바꿀 때마다 실행, 결과가 달라지면 커밋 메시지에 "같은 시드의 결과가 달라짐" 기록)을 추가.
- [ ] **Step 2: 전체 확인** — `npm run check`와 `npm run verify:dungeon` 모두 통과.
- [ ] **Step 3: 커밋** — `던전 생성기 문서 반영(README, 규칙)`.
