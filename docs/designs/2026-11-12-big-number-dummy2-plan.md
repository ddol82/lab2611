# 큰 수 연산: 더미2 구현 계획

> **에이전트 작업자에게:** 필수 하위 스킬: superpowers:executing-plans (또는 subagent-driven-development) 로 작업 단위로 구현합니다. 단계는 체크박스(`- [ ]`)로 추적합니다.

> **구현 중 바뀐 것:** `count === 1` 특수 처리는 필요 없어서 뺐고, 남은 값 처리는 "0 미만이거나, 새 체력 이상이면서 총피해의 1e-12 배 이하이면 0"으로 정했습니다(설계 문서 5번). 레벨은 1000 이상에서 정수가 정확하지 않아 검증이 반올림해서 비교합니다.

> **변경:** 구현 뒤에 체력 증가량을 10 에서 **9** 로 바꿨습니다(`DUMMY2_STEP`). 아래의 10·110·120 같은 값은 처음 계획의 것이고, 검증은 상수에서 기댓값을 계산합니다.

**목표:** 체력이 레벨당 +10 으로 늘고 레벨이 큰 수인 두 번째 더미를, 자기 칸과 자기 [더미 초기화] 와 함께 추가한다.

**구조:** 계산은 새 파일 `dummy2.ts`(Node 가 `verify.ts` 로 바로 검증, `@/` 별칭 없음). 화면은 `DummyPanel` 을 두 더미가 같이 쓰게 일반화하고 `index.tsx` 에 상태를 더한다.

**기술:** Vite + React 19 + TS(`erasableSyntaxOnly`), CSS Modules. 새 의존성 없음.

**설계 문서:** [2026-11-12-big-number-dummy2-design.md](2026-11-12-big-number-dummy2-design.md)

## 전체 제약

- 한글 커밋 메시지, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 작업마다 커밋하지 않고, 끝나면 사용자에게 물어본 뒤 커밋한다. 브랜치는 `feature/stat-dummy`.
- 계산 `.ts` 는 `node:*` 와 `@/` 별칭을 쓰지 않는다. 화면 `.tsx` 는 `@/experiments/big-number/…`.
- 더미2 레벨업 계산에 반복문을 쓰지 않는다(검증 파일의 기준 구현은 예외).
- 값: 레벨 1 체력 100, 레벨당 +10(레벨 n 체력 = 90 + 10n). 더미1의 값·동작은 바꾸지 않는다.
- 완료 확인: `npm run verify:big-number` 전체 통과, 마지막에 `npm run check`.

## 검토 초점

1. 레벨이 10¹⁶ 을 넘어 `레벨 + k` 가 변하지 않아도 깨지지 않는다(정규화, `taken ≥ 0`). (작업 1)
2. 피해 10³⁰⁰ 에서도 한계값이 아니고 단조(피해가 많을수록 레벨이 줄지 않음). (작업 1)
3. 체력과 딱 같은 피해, 여러 레벨의 합과 딱 같은 피해. (작업 1)
4. 더미1은 그대로이고, 각 칸의 [더미 초기화] 는 그 더미만, 전체 [초기화] 는 둘 다. (작업 2, 브라우저)

---

### 작업 1: 더미2 계산 (`dummy2.ts`)

**파일**

- 만듦: `src/experiments/big-number/dummy2.ts`
- 수정: `src/experiments/big-number/dummy.ts`(`averageDamage` 의 인자 타입만), `src/experiments/big-number/verify.ts`

**인터페이스**

- 소비: `Hit`(combat.ts), `Big` 함수들(`add`, `compare`, `divide`, `fromNumber`, `multiply`, `power`, `subtract`, `toNumber`, `ZERO`).
- 바꿈: `averageDamage(dummy: { totalDamage: Big; hits: number }): Big`(더미1의 `Dummy` 도 그대로 넘어감).
- 만듦:
  - `export function dummy2Health(level: Big): Big` — `90 + 10 × level`.
  - `export function applyDamage2(level: Big, taken: Big, damage: Big): { level: Big; taken: Big }`
  - `export interface Dummy2 { level: Big; taken: Big; totalDamage: Big; hits: number; last: Hit | null }`
  - `export function newDummy2(): Dummy2` (레벨 `ONE`, 나머지 0/`null`), `export function hitDummy2(d: Dummy2, hit: Hit): Dummy2`(입력 불변)

- [ ] **1. 실패하는 검사 쓰기** — `verify.ts` 에 더한다(`dummy2.ts` 가 없어 import 단계에서 실패해야 함). 먼저 **기준 구현** `referenceApply2(level, taken, damage: number)`(검증 안에서만: `hp = 100 + 10(level−1)` 을 하나씩 빼며 `while`)을 쓴다.
  - `'dummy2: 체력 = 100 + 10 × (레벨−1)'`: 레벨 1 → 100, 2 → 110, 3 → 120, `fromNumber(1e12)` → `10e12 + 90` 과 상대 1e-14.
  - `'dummy2: 클리어 못 하면 쌓이기만 함'`: 레벨 1 에 99.99 → 레벨 1, taken 99.99; 이어서 피해 0 → 불변.
  - `'dummy2: 체력만큼이면 클리어(남는 피해 0)'`: 레벨 1 에 100 → 레벨 2, taken 0(`same(…, 0, 0)`); 레벨 1, taken 99.5 에 0.5 → 레벨 2, taken 0.
  - `'dummy2: 이월되어 여러 레벨이 한 번에 오름'`: 레벨 1, 피해 `100 + 110 + 60` → 레벨 3, taken 60; 피해 `100 + 110` 딱 → 레벨 3, taken ≈ 0 또는 (레벨 2, taken ≈ 110) 중 하나(경계, 허용 1e-9).
  - `'dummy2: 임의의 피해 400개가 기준 구현과 같음'`: 시작 레벨 1~5000(정수), `taken` 은 체력 미만 임의, 피해는 `10^(0~12)` 로그 균등(고정 난수 `mulberry32(31)`). 기준 구현의 남은 값이 체력의 `1e-6` 미만이거나 `1 − 1e-6` 초과이면 건너뛴다. 레벨(`toNumber`)은 정확히 같고, `taken` 은 `|차이| ÷ 새 체력 ≤ 1e-9`, `taken < 새 체력`, 정규화. 비교한 경우가 300 개를 넘어야 한다.
  - `'dummy2: 큰 수 레벨'`: 레벨 1 에 피해 `1e40`, `1e300`(`fromNumber`): 새 레벨이 정규화돼 있고 `isLimit` 가 아니며 `taken ≥ 0`, 상용로그가 `(log10(피해) − log10(5)) ÷ 2` 와 상대 1e-9(k 는 근사적으로 √(피해÷5)). 피해 `1e3 → 1e6 → 1e12 → 1e40 → 1e300` 순으로 레벨이 줄지 않음(단조).
  - `'dummy2: 레벨이 10^16 을 넘어 더해도 변하지 않는 구간'`: 레벨 `fromParts(100, 6)`(=1e20)에서 피해 `1e22` 를 줘도 던지지 않고 결과가 정규화돼 있으며 레벨이 줄지 않고 `taken ≥ 0`.
  - `'dummy2: 상태 갱신'`: 새 더미(레벨 1, 타수 0, 기록 없음, 평균 0); 피해 100 을 치면 레벨 2, 타수 1, 누적 100; 치명타 `Hit`(피해 50) → 타수 2, 누적 150, `last.crit` 참, `averageDamage` 75; 입력 불변.
- [ ] **2. 실패 확인** — `npm run verify:big-number` 가 `dummy2.ts` 없음으로 실패하는지 읽는다.
- [ ] **3. 구현** — `dummy2.ts` 를 만든다. 알고리즘(반복문 없음): `h = dummy2Health(level)`, `total = taken + damage`; `total < h` 면 `{ level, taken: total }`. 아니면 `b = h − 5`, `root = power(b² + 20·total, 0.5)`, `k = 2·total ÷ (b + root)`, `count = max(1, floor(k))`(`floor` 는 `k` 의 지수가 5 미만일 때만 일반 숫자로 바꿔서 하고, 그 이상은 그대로 — 이 파일 안의 작은 함수), `cleared = count === 1 ? h : 5·count² + (h − 5)·count`, `rest = total − cleared`(0 미만이면 `ZERO`), `{ level: level + count, taken: rest }`. 보정(±1)은 하지 않는다. `dummy.ts` 의 `averageDamage` 인자 타입을 `{ totalDamage: Big; hits: number }` 로 바꾼다.
- [ ] **4. 통과 확인과 변이 확인** — `npm run verify:big-number` 전체 통과, `npx tsc --noEmit`, `npx eslint src`. 변이 확인: ① 안정한 식 대신 `(−b + √(b²+20·total)) ÷ 10`(큰 `b` 에서 사라지는 식)으로 바꿔서 임의 400개나 큰 수 검사가 실패하는지(실패하지 않으면 그 사실을 ledger 에 판정으로 적음), ② `count === 1` 특수 처리 삭제, ③ 체력 `+10` 을 `+20` 으로, ④ `rest` 0 막기 삭제(실패하지 않으면 도달 불가로 판정) — 각각 실행하고 되돌린다.

### 작업 2: 화면 — 칸 나누기와 더미2

**파일**

- 수정: `src/experiments/big-number/DummyPanel.tsx`, `src/experiments/big-number/index.tsx`, `src/experiments/big-number/BigNumber.module.css`

**인터페이스**

- 소비: `dummy2.ts`(`Dummy2`, `newDummy2`, `hitDummy2`, `dummy2Health`), `dummy.ts`(`averageDamage`, `dummyHealth`), `BigText`, `rollHit`, `levelsOf`.
- 바꿈: `DummyPanel` props 를 `{ title: string; testId: string; level: ReactNode; health: Big; taken: Big; last: Hit | null; hits: number; totalDamage: Big; average: Big; onHit(): void; onReset(): void }` 로 일반화한다. `data-testid` 는 `{testId}-level`, `-health`, `-hit`, `-last`, `-hits`, `-total`, `-average`, `-reset`. `aria-label` 과 제목은 `title`, 체력 막대의 `aria-label` 은 `{title} 체력`.

- [ ] **1. 일반화** — `DummyPanel` 을 위 props 로 바꾸고, 더미1 쪽은 `title="더미1" testId="dummy"`, 레벨 `레벨 {dummy.level}`, `health={dummyHealth(dummy.level)}`, `average={averageDamage(dummy)}` 로 호출한다. 더미1의 화면은 제목이 `더미1` 로 바뀌는 것 외에 달라지면 안 된다.
- [ ] **2. 더미2 연결** — `index.tsx` 의 `Game` 에 `dummy2: Dummy2` 를 더하고 `START` 는 `newDummy2()` 를 쓴다. `hit2()`(= `hit()` 과 같이 `rollHit(levelsOf(...), Math.random)` 후 `hitDummy2`)와 [더미 초기화] 핸들러(`dummy2: newDummy2()` 만 바꿈)를 만들고, 더미2 칸은 `title="더미2" testId="dummy2"`, 레벨 `레벨 <BigText value={dummy2.level} />`, `health={dummy2Health(dummy2.level)}`. 전체 [초기화](<`commit(START)`>)가 두 더미를 모두 되돌리는지 확인한다.
- [ ] **3. 배치** — 오른쪽 열을 `.column` 으로 감싸 더미1 칸 아래에 더미2 칸을 둔다(칸 사이 간격은 기존 `.column` 의 `gap`). 칸은 서로 독립이다.
- [ ] **4. 정리** — `npx prettier --write src docs`, `npx tsc --noEmit`, `npx eslint src`, `npm run build` 통과.
- [ ] **5. 브라우저 확인** (`preview_start`, 재화는 입력으로)
  - 더미1과 더미2가 따로 맞는다: `dummy-hit` 은 더미1만, `dummy2-hit` 은 더미2만 레벨·체력·기록을 바꾼다. 더미2 레벨 1 의 체력이 `100`, 피해 60 두 번이면 레벨 2 로 가고 남은 체력이 `110 − 20`.
  - 공격력을 크게 키운 뒤 한 타에 더미2 레벨이 큰 수 표기(`레벨 1.23A` 등)로 오른다. 콘솔 오류 없음.
  - 더미1 칸의 [더미 초기화] 는 더미1만, 더미2 칸의 [더미 초기화] 는 더미2만 되돌린다. 전체 [초기화] 는 강화·재화·두 더미를 되돌리고 강화 배율 선택은 유지된다.
  - 스크린샷으로 두 칸 배치를 확인한다.

### 작업 3: 문서와 마무리

- [ ] **1. 문서** — `docs/conventions.md` 의 "큰 수 연산 검증" 에 더미2(등차 체력, 큰 수 레벨, 기준 구현 비교, 큰 수 레벨 검사)를 한 줄씩 더하고 화면 확인 항목에 "더미1/더미2 따로 맞기와 초기화"를 더한다. 설계 문서의 "10⁰ ~ 10¹⁴" 를 검증에 실제로 쓴 값(10⁰ ~ 10¹²)으로 맞춘다.
- [ ] **2. 최종 확인** — `npm run check` 전체 통과, `git status` 로 의도하지 않은 파일이 없는지 본다.
- [ ] **3. 자체 검토** — `git diff HEAD` 를 설계 문서와 대조해 빠진 것을 찾는다. 커밋은 사용자에게 물어본 뒤 한다.
