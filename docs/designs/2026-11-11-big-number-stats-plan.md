# 큰 수 연산: 실제 스탯과 더미 구현 계획

> **에이전트 작업자에게:** 필수 하위 스킬: superpowers:subagent-driven-development(권장) 또는 superpowers:executing-plans 로 이 계획을 작업 단위로 구현합니다. 단계는 체크박스(`- [ ]`)로 추적합니다.

> **변경:** 구현 뒤에 무한 공격력의 효과가 "공격력 +0.1, 증폭 +0.1%"에서 "전체 공격력 ×1.003^레벨"로 바뀌었습니다. 아래 작업 2 의 공격력 공식은 [설계 문서](2026-11-11-big-number-stats-design.md)의 새 공식을 따릅니다.

**목표:** 5개 스탯이 공격력·치명타를 실제로 바꾸고, 오른쪽 더미를 클릭해 피해를 재며 더미 레벨이 (반복문 없이) 오르게 한다.

**구조:** 기존 `StatSpec`/`planPurchase` 위에 순수 계산 파일 둘(`combat.ts`, `dummy.ts`)을 더하고, 화면은 그 결과를 보여 주기만 한다. 계산 파일은 `@/` 별칭 없이 `./x.ts` 로 import 해서 Node 가 `verify.ts` 로 바로 검증한다.

**기술:** Vite 8 + React 19 + TypeScript(`erasableSyntaxOnly`), CSS Modules, Node 24 가 `.ts` 를 직접 실행. 새 의존성 없음.

**설계 문서:** [2026-11-11-big-number-stats-design.md](2026-11-11-big-number-stats-design.md) (바탕: [2026-11-10-big-number-design.md](2026-11-10-big-number-design.md))

## 전체 제약

- 한글 커밋 메시지, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 작업마다 커밋하지 않고, 끝나면 사용자에게 물어본 뒤 한 번에 커밋한다. 브랜치는 `feature/stat-dummy`(이미 만들어 둠).
- 계산 `.ts` 파일에서 `node:*` import 와 `@/` 별칭을 쓰지 않는다. 화면 `.tsx` 는 `@/experiments/big-number/…` 를 쓴다.
- 스탯 레벨은 일반 정수, 비용·재화·피해·체력은 `Big`. 능력치는 정수 단위(0.1 → 10분의 1)로 먼저 더하고 마지막에 한 번 나눈다.
- 더미 레벨업 계산에 `for`/`while` 등 반복문을 쓰지 않는다(검증 파일의 기준 구현은 예외).
- 값 목록: 기본 공격력 10 / 증폭 1.00A ×1.3 최대 10000 / 공격력 강화 10 ×1.15 최대 10000 / 치명타 확률 1.00C ×2 최대 1000 / 치명타 피해 1.00B ×1.7 최대 10000 / 무한 공격력 1.00AAA ×1.15 최대 없음 / 더미 체력 100, ×1.05.
- 모든 작업의 완료 확인: `npm run verify:big-number` 전체 통과. 마지막에 `npm run check`.

## 검토 초점 (설계가 암시하지만 작업 테스트가 놓치기 쉬운 것)

1. 치명타 판정 경계: 난수 0, 난수가 레벨/1000 과 정확히 같은 경우, 1 바로 아래 난수. (작업 2)
2. 더미: 피해가 체력과 정확히 같을 때, 여러 레벨의 합과 정확히 같을 때(±1 레벨 어긋남을 같은 위치로 인정), 피해 0. (작업 3)
3. 최대 레벨 직전에 큰 배율(+10000)로 요청해도 남은 단계만 사고 그 뒤 막힘. (작업 1)
4. 무한 공격력 레벨이 매우 커도(10¹⁵) 능력치가 유한하고 정규화됨. (작업 2)
5. [더미 초기화]는 강화·재화를 건드리지 않고, [초기화]는 모두 되돌림. (작업 4, 브라우저)

---

### 작업 1: 스탯 5개와 최대 레벨

**파일**

- 수정: `src/experiments/big-number/config.ts`, `src/experiments/big-number/upgrade.ts`, `src/experiments/big-number/StatRow.tsx`
- 검증: `src/experiments/big-number/verify.ts`

**인터페이스**

- 만듦: `StatSpec` 에 `effect: string`(효과 설명, 예 `공격력 +1`)과 `maxLevel?: number`(없으면 비용 한계까지)를 더한다.
  `STATS` 는 이 순서의 5개: `attack`, `amplify`, `critChance`, `critDamage`, `infinite` (id 가 곧 `Levels` 의 키, 작업 2 가 씀).
- 바꿈: `levelCap(stat): number` 는 기존 비용 한계 레벨과 `maxLevel` 중 작은 값.

- [ ] **1. 검증을 게임 설정에서 떼어 내기** — `verify.ts` 에 옛 3개 스탯을 `TEST_STATS`(공격력 10 ×1.15, 방어력 1.00A ×1.5, 체력 1.00B ×2, 각각 `effect: ''`)로 정의하고, `STAT_FRACTIONS` 를 쓰는 기존 업그레이드 검사(`STATS[...]` 사용 전부)를 `TEST_STATS` 로 바꾼다. `edgeStat`, `tight` 에도 `effect: ''` 를 더한다. 이 단계만으로는 기능 변화가 없으니 `npm run verify:big-number` 가 그대로 전체 통과해야 한다(타입은 `npx tsc --noEmit` 으로 확인).
- [ ] **2. 실패하는 검사 쓰기** — `verify.ts` 의 기존 `'upgrade: 설정된 스탯 3개'` 를 지우고 아래로 바꾼다.
  - 검사 `'config: 스탯 5개의 값'`: 길이 5, id 순서 `['attack','amplify','critChance','critDamage','infinite']`, 이름 `공격력 강화 · 공격력 증폭 · 치명타 확률 강화 · 치명타 피해 강화 · 무한 공격력`, `baseCost`(10 / 1.00A / 1.00C / 1.00B / 1.00AAA, `same(baseCost, 가수, 지수)`; AAA 지수는 `703`), `ratio`(1.15 / 1.3 / 2 / 1.7 / 1.15), `maxLevel`(10000 / 10000 / 1000 / 10000 / `undefined`), 모든 `effect` 가 비어 있지 않음.
  - 검사 `'upgrade: 최대 레벨은 maxLevel 과 비용 한계 중 작은 값'`: `levelCap` 이 `attack` 10000, `amplify` 10000, `critChance` 1000, `critDamage` 10000, `infinite` 는 `Number.MAX_SAFE_INTEGER`. `TEST_STATS[0]`(최대 없음)은 기존대로 `MAX_SAFE_INTEGER`, `edgeStat` 은 `EDGE_N + 1` 그대로(기존 검사가 이미 확인).
  - 검사 `'upgrade: 최대 레벨 직전에는 남은 단계만 사고 그 뒤에는 막힘'`: `critChance` 로 `planPurchase(critChance, 995, 10000, LIMIT)` 는 `ok`, `count 5`, `level 1000`; 이어서 `planPurchase(critChance, 1000, 1, LIMIT)` 는 `reason 'maxed'`. `amplify` 도 레벨 9999 에서 +10 이 `count 1`.
  - 검사 `'upgrade: 새 스탯의 큰 레벨 비용'`: `stepCost(critChance, 999)` 가 정확한 값 `{ digits: 2n ** 999n, shift10: 9 }`(1.00C × 2⁹⁹⁹ = 10⁹ × 2⁹⁹⁹)의 상대 오차 1e-12 이내이고 정규화돼 있다. `stepCost(critDamage, 9999)`, `stepCost(amplify, 9999)` 는 한계가 아니고 정규화돼 있다(`isLimit` 가 거짓).
- [ ] **3. 실패 확인** — `npm run verify:big-number`: 새 검사가 `STATS`/`maxLevel` 때문에 실패(값이 다르거나 `maxLevel` 이 없음)해야 한다. 오타 오류가 아니라 기능 부재로 실패하는지 읽는다.
- [ ] **4. 구현** — `config.ts` 의 `StatSpec` 에 두 필드를 더하고 `STATS` 를 설계 문서의 표대로 5개로 바꾼다(효과 설명: `공격력 +1` / `증폭 +0.1%` / `치명타 확률 +0.1%` / `치명타 피해 +0.1%` / `공격력 +0.1, 증폭 +0.1%`). `levelCap` 은 계산한 값과 `stat.maxLevel ?? Infinity` 중 작은 값을 돌려준다. `StatRow.tsx` 의 레벨 표시는 `maxLevel` 이 있으면 `레벨 {level}/{maxLevel}`, 없으면 `레벨 {level}`(`(최대)` 접미사는 최대일 때만 유지)로 하고, 이름 옆(또는 아래)에 `stat.effect` 를 `data-testid="effect-{id}"` 로 보여 준다(자리는 `index.tsx` 와 CSS 를 건드리지 않는 범위에서 `.statName` 안에 작은 글씨 줄로).
- [ ] **5. 통과 확인과 변이 확인** — `npm run verify:big-number` 전체 통과. `levelCap` 에서 `Math.min(…, maxLevel)` 를 지워 보고 새 검사가 실패하는지 본 뒤 되돌린다.

### 작업 2: 능력치와 한 타의 피해 (`combat.ts`)

**파일**

- 만듦: `src/experiments/big-number/combat.ts`
- 수정: `src/experiments/big-number/format.ts`(퍼센트 표기), `verify.ts`

**인터페이스**

- 소비: `STATS`(작업 1), `Big`, `fromNumber`, `multiply`, `ONE`, `ZERO`.
- 만듦:
  - `export interface Levels { attack: number; amplify: number; critChance: number; critDamage: number; infinite: number }`
  - `export function levelsOf(levels: readonly number[]): Levels` — `STATS` 와 같은 순서의 배열을 id 로 묶는다.
  - `export const BASE_ATTACK = 10`
  - `export function attackOf(l: Levels): Big` — `(10 + attack + infinite/10) × (1 + (amplify + infinite)/1000)`. 정수 `100 + 10·attack + infinite` 와 `1000 + amplify + infinite` 를 따로 `fromNumber` 로 바꿔 각각 한 번만 나누고 곱한다.
  - `export function critChancePermille(l: Levels): number` — `critChance` 레벨 그대로(0~1000).
  - `export function critMultiplierPermille(l: Levels): number` — `1500 + critDamage`.
  - `export function expectedDamageOf(l: Levels): Big` — `공격력 × (1 + 확률 × (배율 − 1))`.
  - `export interface Hit { damage: Big; crit: boolean }`, `export function rollHit(l: Levels, rng: () => number): Hit` — `crit = rng() * 1000 < critChance`, 치명타 피해 = `attackOf × 배율/1000`.
  - `format.ts`: `export function formatPermille(permille: number): string` — `${(permille / 10).toFixed(1)}%`.

- [ ] **1. 실패하는 검사 쓰기** — `verify.ts` 에 아래를 더한다(`combat.ts` 와 `formatPermille` 이 없어 import 단계에서 실패해야 함). `Levels` 는 안 쓴 키를 0 으로 채우는 시험용 도우미 `lv({...})` 로 만든다.
  - `'combat: 레벨 0 의 능력치'`: 공격력 `10`(`formatBig` `'10'`), 확률 0, 배율 `1500`, 기대 피해 `10`.
  - `'combat: 공격력은 (10+강화+0.1×무한)×(1+(증폭+무한)/1000)'`: `lv({attack:5, amplify:100, infinite:3})` → `(10+5+0.3)×1.103 = 16.8759`(`toNumber` 와 상대 오차 1e-14, `formatBig` `'16.87'`); `lv({infinite:1})` → `10.1 × 1.001 = 10.1101`; `lv({amplify:1, infinite:1})` → `10.1 × 1.002 = 10.1202`(증폭끼리 더해짐); `lv({attack:10000})` → `10010`(`formatBig` `'10.01A'`).
  - `'combat: 능력치는 레벨이 오를수록 줄지 않음'`: 각 키를 0 에서 시작해 한 칸 올릴 때 `attackOf` 가 줄지 않고, `attack`/`amplify`/`infinite` 는 반드시 커진다. `critChance` 와 `critDamage` 는 `attackOf` 를 바꾸지 않는다.
  - `'combat: 큰 무한 레벨에서도 유한하고 정규화'`: `lv({infinite: 1e15})` 의 공격력과 기대 피해가 정규화돼 있고(`assertNormalized`) `isLimit` 가 거짓이며 `(10 + 0.1×1e15) × (1 + 1e15/1000)`(약 1e26)에 상대 오차 1e-12 이내.
  - `'combat: 치명타 판정 경계'`(검사의 `rng` 는 고정값을 돌려주는 함수): 확률 레벨 0 은 난수 0 에도 치명타가 아님; 레벨 1 은 난수 0 → 치명타, 난수 `0.001`(= 1/1000) → 아님, 난수 `0.0009999` → 치명타; 레벨 1000 은 난수 `0.9999999999999999` 에도 치명타; 레벨 500 은 난수 `0.4999` → 치명타, `0.5` → 아님.
  - `'combat: 치명타 피해'`: `lv({attack:5, critDamage:500, critChance:1000})` 이면 `rollHit(…, () => 0)` 의 `crit` 이 참이고 피해가 `공격력 × 2.0`; `critChance:0` 이면 같은 조건에서 피해가 `공격력` 그대로. 치명타 배율은 증폭이 적용된 최종 공격력 기준이어야 하므로 `lv({amplify:1000, critChance:1000})`(×2 증폭) 의 치명타 피해는 `20 × 1.5 = 30`.
  - `'combat: 기대 피해'`: `lv({critChance:500})` → `10 × (1 + 0.5 × 0.5) = 12.5`; `lv({critChance:1000, critDamage:1000})` → `10 × 2.5 = 25`.
  - `'combat: levelsOf 는 STATS 순서의 배열을 id 로 묶음'`: `levelsOf([1,2,3,4,5])` 가 `{attack:1, amplify:2, critChance:3, critDamage:4, infinite:5}`.
  - `'format: 퍼센트 표기'`: `formatPermille` — `0 → '0.0%'`, `1 → '0.1%'`, `123 → '12.3%'`, `1000 → '100.0%'`, `1500 → '150.0%'`, `2500 → '250.0%'`.
- [ ] **2. 실패 확인** — `npm run verify:big-number` 가 `combat.ts` 없음/`formatPermille` 없음으로 실패하는지 읽는다.
- [ ] **3. 구현** — `combat.ts` 를 위 인터페이스대로 만든다(순수 함수만; `Math.random` 은 쓰지 않고 `rng` 를 받는다). `formatPermille` 은 `format.ts` 에 더한다.
- [ ] **4. 통과 확인과 변이 확인** — `npm run verify:big-number` 전체 통과. 변이 확인: ① `attackOf` 에서 `infinite` 의 증폭 몫을 빼고, ② 치명타 판정의 `<` 를 `<=` 로 바꿔서, ③ 치명타 배율을 `attackOf` 가 아닌 기본 공격력 10 에 곱하게 바꿔서 — 각각 새 검사가 실패하는지 보고 되돌린다.

### 작업 3: 더미 (`dummy.ts`)

**파일**

- 만듦: `src/experiments/big-number/dummy.ts`
- 수정: `verify.ts`

**인터페이스**

- 소비: `Hit`(작업 2), `Big` 함수들(`add`, `compare`, `divide`, `fromNumber`, `log10Big`, `multiply`, `power`, `subtract`, `ONE`, `ZERO`).
- 만듦:
  - `export const DUMMY_BASE_HEALTH = 100`, `export const DUMMY_GROWTH = 1.05`
  - `export function dummyHealth(level: number): Big` — `100 × 1.05^(level−1)`(레벨 1 이상의 정수).
  - `export function applyDamage(level: number, taken: Big, damage: Big): { level: number; taken: Big }` — 설계 문서의 "피해 이월과 레벨업" 그대로(반복문 없음). `n = 1` 일 때는 합 공식 대신 `h` 를 그대로 쓰고(`costOf` 의 `count === 1` 처럼), 어긋남 보정은 `if … else if …` 한 번씩.
  - `export interface Dummy { level: number; taken: Big; totalDamage: Big; hits: number; last: Hit | null }`
  - `export function newDummy(): Dummy`(레벨 1, 나머지 0/`null`)
  - `export function hitDummy(d: Dummy, hit: Hit): Dummy` — `applyDamage` 로 레벨과 `taken` 을 갱신하고 `totalDamage`, `hits`, `last` 를 갱신(원래 값은 바꾸지 않음).
  - `export function averageDamage(d: Dummy): Big` — `hits` 가 0 이면 `ZERO`, 아니면 `totalDamage ÷ hits`.

- [ ] **1. 실패하는 검사 쓰기** — `verify.ts` 에 더한다. **기준 구현** `referenceApply(level, taken, damage: number)`(`verify.ts` 안에만 두는 느린 구현: 일반 숫자로 `while (총 ≥ 체력) { 총 -= 체력; 체력 *= 1.05; level++ }`)을 먼저 쓴다.
  - `'dummy: 체력 = 100 × 1.05^(레벨−1)'`: 레벨 1 → 100, 2 → 105, 3 → 110.25(`formatBig` `'110.25'`), 레벨 100 이 정확한 값과 상대 1e-12 이내.
  - `'dummy: 클리어 못 하면 쌓이기만 함'`: 레벨 1, taken 0, 피해 99.99 → 레벨 1, taken 99.99; 이어서 피해 0 → 그대로(레벨·taken 불변).
  - `'dummy: 체력만큼이면 클리어(남는 피해 0)'`: 레벨 1, 피해 100 → 레벨 2, taken 0(`same(…, 0, 0)`); 레벨 1 taken 99.5 에 피해 0.5 → 레벨 2, taken 0.
  - `'dummy: 이월되어 여러 레벨이 한 번에 오름'`: 레벨 1, 피해 105 → 레벨 2, taken 5; 피해 230 → 레벨 3(100+105 = 205 소진), taken 25 — 정확히 205 인 경우는 아래 경계 검사에서 따로 본다.
  - `'dummy: 경계 — 여러 레벨의 합과 정확히 같은 피해'`: 피해 205(레벨 1→2 를 지나 레벨 3 의 시작)에서 `(레벨 3, taken ≈ 0)` 또는 `(레벨 2, taken ≈ 105)` 둘 중 하나면 통과(같은 위치를 두 가지로 쓴 것, 부동소수 오차로 ±1 어긋날 수 있음); 그 외 위치면 실패. 상대 허용 1e-9.
  - `'dummy: 임의의 피해 400개가 기준 구현과 같음'`: 시작 레벨 1~50, `taken` 은 체력 미만 임의 값, 피해는 `10^(0~25)` 로그 균등 임의 값(고정 난수). 경계에서 먼 값만 쓰도록 기준 구현의 남은 체력이 `체력 × 1e-6` 과 `체력 × (1 − 1e-6)` 사이일 때만 비교한다. 레벨이 정확히 같고, `taken` 이 상대 1e-11(기준 `taken` 의 체력 대비)이며, 남은 값이 `0 ≤ taken < 새 레벨 체력`.
  - `'dummy: 큰 피해도 순식간에 계산'`: 레벨 1 에 피해 `1e30` → 기준 구현은 느리므로 기대 레벨을 로그 식(`floor(log(1 + 1e30×0.05/100)/log 1.05)`)으로 구해 ±1 이내, `taken` 이 `0 ≤ taken < 새 레벨 체력`; 수행 시간 상한은 두지 않는다.
  - `'dummy: 상태 갱신'`: 피해 100 을 한 번 치면 `hits 1`, `totalDamage 100`, `last` 가 그 `Hit`, 레벨 2; 두 번째로 치명타 `Hit`(피해 50) → `hits 2`, `totalDamage 150`, `last.crit` 참, `averageDamage` 75; 입력 `Dummy` 는 바뀌지 않음; `newDummy()` 의 `averageDamage` 는 0.
- [ ] **2. 실패 확인** — `npm run verify:big-number` 가 `dummy.ts` 없음으로 실패하는지 읽는다.
- [ ] **3. 구현** — `dummy.ts` 를 만든다. 알고리즘: `h = dummyHealth(level)`; `total = add(taken, damage)`; `total < h` 면 `{ level, taken: total }`. 아니면 `x = add(ONE, divide(multiply(total, fromNumber(0.05)), h))`, `n = max(1, floor(log10Big(x) ÷ log10(1.05)))`, `cleared(n) = n === 1 ? h : multiply(h, divide(subtract(power(fromNumber(1.05), n), ONE), fromNumber(0.05)))`, `rest = subtract(total, cleared(n))`; `rest < 0` 이면 `n − 1` 로, 아니면 `rest ≥ dummyHealth(level + n)` 이면 `n + 1` 로 다시 계산한 값을 쓴다(`n − 1` 이 0 이 되지 않게 `n = 1` 은 정확하므로 `rest < 0` 이 날 수 없다). `rest` 가 음수가 되지 않게 마지막에 `compare(rest, ZERO) < 0 ? ZERO : rest` 로 막는다.
- [ ] **4. 통과 확인과 변이 확인** — `npm run verify:big-number` 전체 통과. 변이 확인: ① `n = 1` 특수 처리를 지워서(체력과 같은 피해 검사가 실패하는지), ② 보정 `if` 두 개를 지워서(임의 400개 중 실패가 나오는지 — 안 나오면 그 보정이 도달 불가인 것이니 설계 문서의 "조건문 두 개"를 지우고 계획 장부에 판정으로 적는다), ③ 성장률을 1.05 → 1.06 으로 바꿔서 — 각각 실패를 확인하고 되돌린다.

### 작업 4: 화면 — 더미 패널, 능력치 요약, 두 열 배치

**파일**

- 만듦: `src/experiments/big-number/DummyPanel.tsx`, `src/experiments/big-number/StatSummary.tsx`
- 수정: `src/experiments/big-number/index.tsx`, `src/experiments/big-number/BigNumber.module.css`, `src/experiments/big-number/meta.ts`

**인터페이스**

- 소비: `combat.ts`(`levelsOf`, `attackOf`, `critChancePermille`, `critMultiplierPermille`, `expectedDamageOf`, `rollHit`), `dummy.ts`(`Dummy`, `newDummy`, `hitDummy`, `averageDamage`, `dummyHealth`), `formatPermille`, `BigText`.
- 만듦: `StatSummary({ levels }: { levels: Levels })`, `DummyPanel({ dummy, onHit, onReset }: { dummy: Dummy; onHit(): void; onReset(): void })`.

- [ ] **1. 상태와 핸들러** — `index.tsx` 의 `Game` 에 `dummy: Dummy` 를 더하고 `START` 는 `newDummy()` 를 쓴다. `hit()` 은 `latest.current` 에서 `rollHit(levelsOf(levels), Math.random)` 로 한 타를 만들어 `hitDummy` 결과를 `commit` 한다. `resetDummy()` 는 `{ ...latest.current, dummy: newDummy() }` 를 `commit` 한다. 기존 [초기화] 는 `START` 그대로(더미 포함 전부), 강화 배율 선택은 그대로.
- [ ] **2. 능력치 요약** — `StatSummary.tsx`: 목록 `aria-label="현재 능력치"`, 항목 `공격력`(`BigText`), `치명타 확률`(`formatPermille`), `치명타 피해`(`formatPermille(critMultiplierPermille)`), `기대 피해`(`BigText`), 각 값에 `data-testid`(`stat-attack`, `stat-critChance`, `stat-critDamage`, `stat-expected`).
- [ ] **3. 더미 패널** — `DummyPanel.tsx`: 제목 `더미`; `레벨 {dummy.level}`; 체력 막대(`남은 체력 / 전체 체력`, 막대 비율은 `1 − taken ÷ 체력` 을 `toNumber` 로 구한 값을 0~1 로 자름) 와 숫자(둘 다 `BigText`); 큰 클릭 버튼 `더미 치기`(`data-testid="dummy-hit"`, `onClick={onHit}` 라 Enter/Space 도 동작); 마지막 피해(치명타면 `치명타!` 표시, `data-testid="dummy-last"`), 타수, 누적 피해, 평균 피해(`averageDamage`); `[더미 초기화]` 버튼(`data-testid="dummy-reset"`). 길게 눌러 반복 타격은 만들지 않는다.
- [ ] **4. 배치와 스타일** — `.root` 를 두 열(왼쪽 기존 내용, 오른쪽 더미)로 나누고 오른쪽은 `align-self: start`. 기존 `.panel`/`.stats` 의 `max-width: 720px` 는 왼쪽 열 안에서 유지. 더미 막대 색은 `var(--accent)`, 치명타 표시는 눈에 띄는 색(단위 색과 구별되게). 좁은 폭 배려는 하지 않는다.
- [ ] **5. 정리** — `meta.ts` 설명을 `스탯 강화로 공격력·치명타를 올리고 더미를 쳐서 큰 수 계산을 재 보는 숫자 실험` 으로 고친다. `npm run lint`, `npm run format:check`, `npm run build` 가 통과하는지 본다.
- [ ] **6. 브라우저 확인** (`preview_start` 로 dev 서버, 재화는 입력으로 넣음)
  - 재화를 `1.00 AAA`급으로 설정하고 각 스탯을 강화하면 능력치 요약이 공식대로 바뀐다(예: 공격력 강화 +5 → 공격력 15, 증폭 +100 → ×1.1). 레벨 표시가 `0/10000` / 무한 공격력은 레벨만.
  - 더미 치기: 피해만큼 남은 체력이 줄고 막대가 줄며, 체력 이상이면 레벨이 오른다. 치명타 확률 1000 레벨에서는 매 타가 `치명타!` 이고 피해가 `공격력 × 배율`. 한 타에 여러 레벨이 오르는 것(공격력을 크게 키운 뒤)과 타수/누적/평균이 맞는지 확인한다.
  - [더미 초기화]: 더미만 레벨 1 로 돌아가고 강화·재화는 그대로. [초기화]: 강화·재화·더미 모두 처음으로, 강화 배율 선택은 유지.
  - 콘솔 오류 없음, 스크린샷으로 두 열 배치 확인.

### 작업 5: 문서와 마무리 확인

**파일**

- 수정: `docs/conventions.md`(큰 수 연산 검증 설명)

- [ ] **1. 문서** — `docs/conventions.md` 의 "큰 수 연산 검증" 설명에 능력치 계산(치명타 판정 경계 포함), 더미 레벨업(기준 구현과 비교), 5개 스탯의 최대 레벨 검사를 한 줄씩 더한다. 화면 확인 항목에 "더미 치기와 초기화 두 가지"를 더한다.
- [ ] **2. 최종 확인** — `npm run check` 전체 통과(린트, 포맷, `verify:dungeon`, `verify:big-number`, 빌드). `git status` 로 의도하지 않은 파일이 없는지 본다.
- [ ] **3. 자체 검토** — 브랜치 전체 변경(`git diff develop...HEAD`)을 설계 문서와 대조해 빠진 것을 찾고, 발견은 고친 뒤 `npm run check` 를 다시 돌린다. 커밋은 사용자에게 물어본 뒤 한다.
