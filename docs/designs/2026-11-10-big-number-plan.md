# 큰 수 연산 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `가수 × 1000^지수` 큰 수 숫자형(단위 표기 `1.00A`…`ZZZZZZZZZZZ`)과 그 위의 스탯 강화(공식으로 여러 단계 구매, 수정키 배율, 롱터치 반복)를 실험 `big-number`로 만든다.

**Architecture:** 로직(순수 `.ts`)과 화면(`.tsx`)을 분리한다. 숫자형은 `{mantissa, exponent}` 불변 객체와 함수들(`bigNumber.ts`)이고, 단위·표기·입력 해석·강화 판단·롱터치 시점이 각각 작은 파일이다. 테스트 도구 없이 Node 24가 TypeScript를 바로 실행하는 `verify.ts`로 검증하고, 정확한 기준값은 `BigInt`로 구한다.

**Tech Stack:** React 19, TypeScript 6.0, CSS Modules. 새 의존성 없음.

**Spec:** `docs/designs/2026-11-10-big-number-design.md`

> **구현 뒤 바뀐 점 (2026-11-10):** Task 9·11의 **수정키(Ctrl·Shift) 배율은 쓰기 불편해서 없앴고**, 스탯 줄 위쪽의 **강화 배율 선택**(`+1`~`+10000`, 기본 `+1`)으로 대체했다. `amountFor`·`useModifierKeys`는 없어졌고 `config.ts`의 `AMOUNTS`·`DEFAULT_AMOUNT`와 `AmountPicker.tsx`가 그 자리를 맡는다. 롱터치 간격 `HOLD_INTERVAL_MS`는 사용자가 100ms에서 20ms로 직접 바꿨다. 아래 본문은 처음 계획 그대로 두었으니, 현재 동작은 설계 문서를 따른다.

## Global Constraints

- 새 의존성을 추가하지 않는다. Node 24, TypeScript 6.0(`erasableSyntaxOnly`: enum·파라미터 프로퍼티 금지, 타입은 `import type`).
- 폴더 `src/experiments/big-number/`, 브랜치 `feature/big-number`. `meta.ts`: `id: 5`, 제목 `큰 수 연산`, 날짜 `2026-11-10`, 설명·태그는 구현자가 정한다. 실험 간에 코드를 가져오지 않는다.
- import: 로직 `.ts`는 Node로 직접 실행하므로 같은 폴더에서 `./x.ts`(확장자 포함) 상대 경로. `.tsx`는 `@/experiments/big-number/x` 별칭.
- 로직에서 `Math.random()`·`Date`를 쓰지 않는다. `verify.ts`는 `node:*` import와 `process`를 쓰지 않고, 난수는 이 파일 안의 작은 고정 난수(`mulberry32` 등)를 쓴다.
- 한계: 지수 `3,817,158,266,467,286`(`ZZZZZZZZZZZ`), 한계값 가수는 1000 바로 아래의 가장 큰 `number`(`999.9999999999999`). 안전한 최대 정수 `9,007,199,254,740,991`.
- 더하기에서 작은 쪽을 버리는 지수 차이 7. 롱터치 지연 400ms, 간격 100ms. 수정키: 없음 1 / Ctrl(또는 Cmd) 10 / Shift 100 / 둘 다 1000.
- 표기: 소수 둘째 자리까지 **0 쪽으로 버림**, 자르기 직전 상대 `1e-9` 보정(표기에만).
- 오차 기준(검증이 지킨다): 곱하기·나누기 상대 오차 `1e-13` 이내, 같은 부호 더하기 `1e-13`, 상쇄되는 빼기는 더 큰 피연산자 기준 `1e-14`, 거듭제곱은 레벨 1000 이하에서 `1e-12`, 비용 합계는 `1e-11`.
- 커밋·병합은 사용자가 말할 때만 한다. 구현 중에는 커밋하지 않고, 마지막(Task 12)에 한 번 묻는다. 커밋 메시지는 한글, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- 모든 Task의 끝에서 `npm run verify:big-number`가 통과해야 하고, 마칠 때 `npm run check`가 통과해야 한다.
- 포맷은 Prettier(세미콜론 없음, 작은따옴표, 100자). React 훅 규칙이 엄격하다: **렌더 중에 `ref`를 읽거나 쓰지 않는다**(이벤트 핸들러·effect 안에서만).

## Review Focus

1. 재화를 한계로 넣거나(`999999` + `ZZZZZZZZZZZ`) 더하기·강화로 한계에 닿을 때: `NaN`·음수·`-0` 없이 한계값에 머물고, 한계 비용은 구매되지 않는다. → Task 2, 5, 8
2. 거의 같은 두 수를 빼서 0이나 아주 작은 값이 될 때: 가수가 규칙 안에 있고 음의 0이 없다. → Task 5
3. 숫자 칸에 `1,000`, `1e5`, 공백, 아주 긴 숫자, 음수를 넣을 때: 멈추지 않고 오류 문구만 보이고 재화는 그대로. → Task 7, 10
4. 버튼을 누른 채 마우스를 버튼 밖으로 끌고 나가 놓거나 창을 바꿀 때: 롱터치 반복이 멈추고, 수정키 상태가 눌린 채로 남지 않는다. → Task 11
5. 롱터치 중 재화가 모자라지거나 최대 레벨에 닿을 때: 반복이 멈추고 재화·레벨이 음수나 한계 밖으로 가지 않는다. → Task 8, 11

---

## File Structure

`src/experiments/big-number/` — `units.ts`(단위 ↔ 지수) · `bigNumber.ts`(숫자형·정규화·연산) · `format.ts`(표기) · `parseInput.ts`(재화 입력) · `config.ts`(스탯 설정) · `upgrade.ts`(비용·최대 레벨·구매 판단) · `holdRepeat.ts`(강화량·롱터치 시점) · `verify.ts`(검증) · `meta.ts` · `index.tsx` · `Wallet.tsx` · `StatRow.tsx` · `useModifierKeys.ts` · `BigNumber.module.css`.

## Task 1: 단위와 검증 뼈대

**Files:** Create `units.ts`, `verify.ts` · Modify `package.json`

**Interfaces — Produces:**

```ts
// units.ts
export const UNIT_LETTERS = 11
export const MAX_EXPONENT = 3_817_158_266_467_286 // 26¹ + … + 26¹¹
export function unitName(exponent: number): string // 0 → '', 1..MAX_EXPONENT → 'A'..'Z','AA'..; 정수가 아니거나 범위 밖이면 RangeError
export function unitIndex(name: string): number | null // '' → 0, /^[A-Z]{1,11}$/ → 지수, 그 밖에는 null
```

- [ ] **Step 1: 브랜치와 뼈대.** `git switch develop && git switch -c feature/big-number`(설계·계획 문서는 추적되지 않은 채로 따라온다). `verify.ts`에 던전 생성기 `verify.ts`와 같은 `check`/`assert`/`equal`/`report` 도우미를 만든다. `package.json`에 `"verify:big-number": "node src/experiments/big-number/verify.ts"`를 넣고 `check`에도 `npm run verify:big-number`를 추가한다.
- [ ] **Step 2: 실패하는 검사를 쓴다.** 이름 `units: …`.
  - `unitName`: 0→`''`, 1→`A`, 26→`Z`, 27→`AA`, 702→`ZZ`, 703→`AAA`, `MAX_EXPONENT`→`'Z'.repeat(11)`, 0.5·-1·`MAX_EXPONENT+1`은 `RangeError`.
  - `unitIndex`: `'ZZZZZZZZZZZ'`→`MAX_EXPONENT`, `''`→0, `'AAAAAAAAAAAA'`(12자)·`'a'`·`'A1'`·`' A'`→`null`.
  - 되돌리기: 경계 값과 임의 지수 1000개에서 `unitIndex(unitName(e)) === e`.
- [ ] **Step 3: `npm run verify:big-number`가 실패(모듈 없음)하는지 본다.**
- [ ] **Step 4: `units.ts`를 구현한다.** 26진수에서 0이 없는 방식(자리마다 `n-1`).
- [ ] **Step 5: 통과를 본다.** 그다음 `unitName`의 자리 계산을 일부러 깨뜨려(예: `n-1`을 `n`으로) 검사가 실패하는지 확인하고 되돌린다.

## Task 2: 숫자형 핵심

**Files:** Create `bigNumber.ts` · Modify `verify.ts`

**Interfaces — Consumes:** `MAX_EXPONENT` (units.ts). **Produces:**

```ts
export interface Big {
  readonly mantissa: number
  readonly exponent: number
}
export const ZERO: Big
export const ONE: Big
export const MAX_MANTISSA: number // 999.9999999999999
export const LIMIT: Big // { mantissa: MAX_MANTISSA, exponent: MAX_EXPONENT }
export function fromParts(mantissa: number, exponent?: number): Big // 정규화·한계 보정·작으면 0. 지수는 음수도 받는다. 유한하지 않은 가수는 RangeError
export function fromNumber(n: number): Big // 유한한 실수. NaN·Infinity는 RangeError
export function toNumber(x: Big): number // 담기지 않으면 ±Infinity
export function negate(x: Big): Big
export function compare(a: Big, b: Big): -1 | 0 | 1
export function isZero(x: Big): boolean
export function isLimit(x: Big): boolean // 절댓값이 한계값
export function log10Big(x: Big): number // x > 0, 아니면 RangeError. 3×지수 + log10(가수)
```

- [ ] **Step 1: 실패하는 검사를 쓴다.** `verify.ts`에 도우미 `assertNormalized(x: Big)`(지수 정수·`0..MAX_EXPONENT`, 지수 0이면 `|가수|<1000`, 지수≥1이면 `1≤|가수|<1000`, 유한, 0이면 `Object.is(가수, 0)`)를 만들고 이후 모든 검사가 결과에 쓴다.
  - `fromParts`: `(4200,2)`→`{4.2, 3}`, `(0.0001,0)` 그대로, `(0.5,1)`→`{500,0}`, `(0.0005,1)`→`{0.5,0}`, `(1500,0)`→`{1.5,1}`, `(-4200,2)`→`{-4.2,3}`, `(0,9)`→`ZERO`, `(-0, 3)`→`ZERO`, `(1,MAX_EXPONENT+1)`→`LIMIT`, `(-1,MAX_EXPONENT+1)`→`negate(LIMIT)`, `(1,-200)`→`ZERO`.
  - `fromNumber`: 1000→`{1,1}`, 999→`{999,0}`, 1e300→`{1,100}`, 0→`ZERO`, 1e15→`{1,5}`; `toNumber(fromNumber(x))`가 임의의 `x`에서 상대 `1e-15` 이내.
  - `compare`: 아래 목록이 오름차순인지(모든 쌍) — `negate(LIMIT)`, `fromParts(-5,3)`, `fromNumber(-5)`, `ZERO`, `fromNumber(0.5)`, `fromNumber(5)`, `fromParts(1,1)`, `fromParts(999,1)`, `fromParts(1,2)`, `LIMIT`. 같은 값은 0.
  - `isLimit(LIMIT)` 참, `isLimit(fromParts(1, MAX_EXPONENT))` 거짓. `log10Big(fromNumber(1000))`≈3, `log10Big(LIMIT)`≈`1.145147479940186e16`(상대 `1e-15`), `log10Big(ZERO)`는 `RangeError`.
- [ ] **Step 2: 실패(모듈 없음)를 본다.**
- [ ] **Step 3: `bigNumber.ts`를 구현한다.** 정규화는 `log10`으로 이동량을 어림한 뒤, 가수가 범위 밖이면 한 단계씩 보정한다(`Math.log10(1000)` 같은 경계 오차 대비). 한계·언더플로(약 `1e-300` 아래→0)는 `fromParts` 한 곳에서 처리한다.
- [ ] **Step 4: 통과를 본다.** 정규화의 "1 이상" 비교를 `>`로 바꿔 경계 검사가 실패하는지 확인하고 되돌린다.

## Task 3: 표기

**Files:** Create `format.ts` · Modify `verify.ts`

**Interfaces — Produces:** `formatBig(x: Big): string` (consumes Task 1·2).

- [ ] **Step 1: 실패하는 검사를 쓴다.** 기대 글자:

| 값                                                              | 표기                                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `fromNumber(1000)` / `10_000` / `100_000`                       | `1.00A` / `10.00A` / `100.00A`                                            |
| `4_200_000` / `9_876_543_210`                                   | `4.20B` / `9.87C`                                                         |
| `fromNumber(-9_876_543_210)`                                    | `-9.87C`                                                                  |
| `fromNumber(0)` / `5` / `999` / `5.25` / `0.5`                  | `0` / `5` / `999` / `5.25` / `0.50`                                       |
| `fromNumber(0.0001)` / `-0.0001` / `5.001`                      | `0.00` / `0.00` / `5.00`                                                  |
| `fromParts(999.999,0)` / `fromParts(999.999,1)`                 | `999.99` / `999.99A`                                                      |
| `fromParts(4.35,1)` / `fromParts(0.57,0)` / `fromParts(9.87,3)` | `4.35A` / `0.57` / `9.87C` (보정 없이는 `4.34`, `0.56`, `9.86`이 되는 값) |
| `fromParts(9.879999,3)`                                         | `9.87C` (보정 범위 밖은 그대로 버림)                                      |
| `LIMIT`                                                         | `999.99ZZZZZZZZZZZ`                                                       |

- 임의의 `fromParts(Math.round(r*1e4)/1e2, e)`(소수 둘째 자리까지의 값)에서 `formatBig`의 숫자 부분이 입력한 소수 둘째 자리와 같다(보정이 `9.86`류 오류를 막는지).
- `formatBig`는 내부 값을 바꾸지 않는다(호출 전후 `mantissa`가 같음).
- [ ] **Step 2: 실패를 본다.** **Step 3: `formatBig`를 구현한다.** 지수 0이고 값이 (보정 범위로) 정수에 가까우면 정수로, 아니면 소수 둘째 자리까지. 결과가 0이면 부호를 붙이지 않는다.
- [ ] **Step 4: 통과를 본다.** 보정을 빼고 실행해 `4.34A` 검사가 실패하는지 확인하고 되돌린다.

## Task 4: 곱하기와 나누기

**Files:** Modify `bigNumber.ts`, `verify.ts`

**Interfaces — Produces:** `multiply(a: Big, b: Big): Big`, `divide(a: Big, b: Big): Big` (`b`가 0이면 `RangeError`).

- [ ] **Step 1: 실패하는 검사를 쓴다.** `verify.ts` 도우미: `exact(i: bigint, e: number): bigint`(`i × 1000^e`), `relativeError(actual: Big, expected: { digits: bigint; shift10: number }): number`(기댓값 `digits × 10^shift10`을 앞 17자리와 십진 자릿수로 바꿔 비교), `randomOperand(rng)`(1~15자리 정수 `I`와 지수 `e` 0..2000으로 `fromParts(Number(I), e)`).
  - 예시: `fromParts(1,1)×fromParts(1,1)`=`1.00B`, `4.2B×2`=`8.40B`, `1.00B÷1.00A`=`1.00A`, `fromNumber(7)÷fromNumber(2)`=`3.5`.
  - 임의의 쌍 300개에서 두 연산 모두 `assertNormalized`이고 `exact`와의 상대 오차 `1e-13` 이내. 나누기 기준값은 `I₁×10⁴⁰÷I₂`를 `BigInt`로 나눈 몫(`shift10 = -40 + …`).
  - 부호 4가지 조합, 0×x=0, 0÷x=0(`Object.is`로 `-0` 아님), `LIMIT×fromNumber(2)`와 `multiply(LIMIT, LIMIT)`는 `isLimit`, `negate(LIMIT)×2`는 `negate(LIMIT)`, `divide(fromNumber(1), LIMIT)`=`ZERO`, `divide(x, ZERO)`는 `RangeError`.
- [ ] **Step 2: 실패를 본다.** **Step 3: 구현한다.** 가수끼리 곱·나눔, 지수끼리 더함·뺌 → `fromParts`.
- [ ] **Step 4: 통과를 본다.** 나누기의 지수 부호를 일부러 뒤집어 검사가 실패하는지 확인하고 되돌린다.

## Task 5: 더하기와 빼기

**Files:** Modify `bigNumber.ts`, `verify.ts`

**Interfaces — Produces:** `export const ADD_GAP = 7`, `add(a: Big, b: Big): Big`, `subtract(a: Big, b: Big): Big`.

- [ ] **Step 1: 실패하는 검사를 쓴다.**
  - 예시: `1.00A+1.00A`=`2.00A`, `fromNumber(999)+fromNumber(1)`=`1.00A`(자릿수 올림), `fromNumber(5)-fromNumber(7)`=`-2`, `x - x`가 `ZERO`(`Object.is(가수,0)`), `fromParts(1,1)-fromNumber(999)`=`{1,0}`, `1.00A-0.99A`=`10`(`fromParts(0.99,1)`).
  - 간격: `add(fromParts(1,6), fromNumber(999))`의 가수는 1보다 크고(≈`1+9.99e-16`), `add(fromParts(1,7), fromNumber(999))`는 `fromParts(1,7)`과 **똑같다**(`compare`가 0이고 가수가 같음). 반대쪽 순서·음수에서도 같다.
  - 한계: `add(LIMIT, LIMIT)`·`subtract(negate(LIMIT), LIMIT)`는 한계값(부호 유지), `subtract(LIMIT, LIMIT)`=`ZERO`.
  - 임의의 쌍 300개(지수 차이 0..10 섞음): 같은 부호 더하기는 `exact` 기준 상대 오차 `1e-13` 이내, 상쇄되는 경우(부호가 다른 더하기·빼기)는 `|오차| ≤ 1e-14 × 더 큰 피연산자`. 모두 `assertNormalized`.
- [ ] **Step 2: 실패를 본다.** **Step 3: 구현한다.** 지수 차이가 `ADD_GAP` 이상이면 큰 쪽을 돌려주고, 아니면 작은 쪽 가수를 `1000^차이`로 나눠 더한 뒤 `fromParts`(정규화가 상쇄로 작아진 가수를 아래 지수로 내린다). `subtract`는 `negate` 후 `add`.
- [ ] **Step 4: 통과를 본다.** `ADD_GAP`을 6으로 바꿔 간격 검사가 실패하는지, 정규화를 빼고 상쇄 검사가 실패하는지 확인하고 되돌린다.

## Task 6: 거듭제곱

**Files:** Modify `bigNumber.ts`, `verify.ts`

**Interfaces — Produces:** `power(base: Big, n: number): Big` — `base ≥ 0`, `n`은 유한한 0 이상의 수, 아니면 `RangeError`. `0^0`=1, `0^n`=0.

- [ ] **Step 1: 실패하는 검사를 쓴다.**
  - 예시: `power(fromNumber(2), 10)`=`1.02A`(1024), `power(fromNumber(5), 0)`=`ONE`, `power(ZERO, 3)`=`ZERO`, `power(ZERO, 0)`=`ONE`, `power(fromNumber(2), 0.5)`가 `√2`와 상대 `1e-12` 이내.
  - 기준 비교: 비율 `[115,100]`, `[3,2]`, `[2,1]`와 레벨 `0,1,2,10,100,500,1000`에서 `power(fromNumber(p/q 소수), n)`이 `p^n ÷ q^n`(BigInt, `10⁴⁰` 배 후 몫)과 상대 `1e-12` 이내. 밑 `fromNumber(1.15)`는 `p=115,q=100`.
  - 레벨 0..5000에서 `power(fromNumber(1.15), n)`이 `n`에 대해 감소하지 않는다(`compare ≥ 0`), 매번 `assertNormalized`. `power(fromNumber(1.15), 1e15)`는 정규화된 값(`NaN` 없음), `power(fromNumber(1000), 1e16)`·`power(LIMIT, 2)`는 `isLimit`.
  - 음수 밑, 음수 `n`, `NaN`, `Infinity`는 `RangeError`.
- [ ] **Step 2: 실패를 본다.** **Step 3: 구현한다.** 반복 곱이 아니라 `n × log10Big(base)`를 **정수 부분(지수)과 소수 부분(가수)으로 나눠** 계산한다(합쳐서 한 번에 `10**x`를 하면 큰 지수에서 가수가 깨진다).
- [ ] **Step 4: 통과를 본다.** 정수/소수 분리를 합쳐서 계산하도록 일부러 바꿔 `n=1000` 검사의 오차가 커지는지 확인하고 되돌린다.

## Task 7: 재화 입력 해석

**Files:** Create `parseInput.ts` · Modify `verify.ts`

**Interfaces — Produces:**

```ts
export type ParsedAmount =
  { ok: true; value: Big; unitExponent: number } | { ok: false; error: string }
export function parseAmount(mantissaText: string, unitText: string): ParsedAmount
```

- [ ] **Step 1: 실패하는 검사를 쓴다.**
  - 성공: `('4.2','B')`→`fromParts(4.2,2)`, `('4200','B')`→`{4.2,3}`, `('0','B')`→`ZERO`, `(' 4.2 ','b')`→`('4.2','B')`와 같음, `('5','')`→`fromNumber(5)`·`unitExponent 0`, `('1','ZZZZZZZZZZZ')`→`{1, MAX_EXPONENT}`, `('999999','ZZZZZZZZZZZ')`→`LIMIT`.
  - 오류(`ok:false`, `error`가 비어 있지 않음, 던지지 않음): 숫자 칸 `''`, `'abc'`, `'-1'`, `'1e5'`, `'1,000'`, `'.5'`, `'4.2.1'`, `'9'.repeat(400)`(유한하지 않음), 단위 칸 `'AAAAAAAAAAAA'`(12자), `'A1'`, `'가'`.
- [ ] **Step 2: 실패를 본다.** **Step 3: 구현한다.** 숫자 칸은 앞뒤 공백을 지우고 `/^\d+(\.\d+)?$/`만 받는다. 단위 칸은 대문자로 바꾼 뒤 `unitIndex`로 읽는다. 오류 문구는 한국어, 칸마다 구별된다.
- [ ] **Step 4: 통과를 본다.** 정규식에서 `^`를 빼 `'x4'`가 통과하는 것을 검사가 잡는지 확인하고 되돌린다.

## Task 8: 스탯 강화 로직

**Files:** Create `config.ts`, `upgrade.ts` · Modify `verify.ts`

**Interfaces — Produces:**

```ts
// config.ts
export interface StatSpec {
  id: string
  name: string
  baseCost: Big
  ratio: number
}
export const STATS: readonly StatSpec[] // 공격력 10 / 1.15, 방어력 1.00A / 1.5, 체력 1.00B / 2
// upgrade.ts
export function levelCap(stat: StatSpec): number // 올림((log10 한계 − log10 기본비용) ÷ log10 비율), 최대 Number.MAX_SAFE_INTEGER
export function stepCost(stat: StatSpec, level: number): Big // 기본 × 비율^level
export function costOf(stat: StatSpec, level: number, count: number): Big // count ≥ 1 정수. 등비수열 공식, count=1이면 stepCost
export type Purchase =
  | { ok: true; count: number; cost: Big; balance: Big; level: number }
  | { ok: false; reason: 'maxed' | 'limit' | 'insufficient' }
export function planPurchase(
  stat: StatSpec,
  level: number,
  requested: number,
  balance: Big,
): Purchase
```

- [ ] **Step 1: 실패하는 검사를 쓴다.**
  - 비용(공격력): `costOf(STATS[0],0,1)`=`10`, `stepCost(STATS[0],10)`≈`40.45`(`40.455577…`), `costOf(STATS[0],0,10)`=`203.03`, `costOf(…,0,100)`=`78.28B`(78,287,496.7…), `costOf(…,0,1000)`=`332.46T`, `costOf(STATS[1],0,10)`=`113.33A`. 표기(`formatBig`)로 비교해도 된다.
  - 합계 정확도: 세 스탯(비율 `[115,100]`, `[3,2]`, `[2,1]`, 기본비용 정수 10·1000·1e6)과 임의의 `level ≤ 500`, `count ≤ 1000` 300개에서 `costOf`가 `Σ 기본×p^i÷q^i`(BigInt 반복 합, `10⁴⁰` 배) 기준 상대 `1e-11` 이내. 같은 값을 `add`로 한 단계씩 더한 합과도 `1e-11` 이내.
  - 최대 레벨: `levelCap(STATS[0])`=`Number.MAX_SAFE_INTEGER`. 경계 스탯 `{ baseCost: ONE, ratio: 10 ** (L / (N + 0.5)) }`(`L = log10Big(LIMIT)`, `N = 4e13`)에서 `levelCap`=`N+1`, `isLimit(stepCost(stat, N+3))` 참, `isLimit(stepCost(stat, N-2))` 거짓.
  - 구매(공격력, 레벨 0): 재화 5, +1→`insufficient`; 재화 10, +1→`ok`·`balance`=`ZERO`·`level 1`; 재화 25, +10→`insufficient`(일부만 사지 않음); 재화 1000, +10→`ok`, `balance`=`796.96`; 레벨이 `levelCap`이면 `maxed`.
  - 최대 레벨 보정: 위 경계 스탯으로 `level = N-1`, 요청 1000, 재화 `LIMIT` → `ok`·`count 2`·`level N+1`; 이어서 같은 스탯에서 `level N+1` 요청은 `maxed`.
  - 한계 비용: 재화가 `LIMIT`이어도 비용이 `isLimit`이면 `limit`(구매 안 됨), `balance`가 바뀌지 않는 것도 확인. 임의의 구매 연속 500번 후에도 재화가 음수가 아니고 레벨이 `levelCap`을 넘지 않는다.
- [ ] **Step 2: 실패를 본다.** **Step 3: 구현한다.** `costOf`는 `power`·`multiply`·`divide`·`subtract`로 `기본 × 비율^n × (비율^k − 1) ÷ (비율 − 1)`을 계산한다. `planPurchase` 순서는 설계 문서의 "구매" 1~5단계 그대로이고 재화는 `subtract`로 줄인다.
- [ ] **Step 4: 통과를 본다.** "한계 비용 거절"과 "0 미만 거절"을 각각 빼서 해당 검사가 실패하는지 확인하고 되돌린다.

## Task 9: 강화량과 롱터치 시점

**Files:** Create `holdRepeat.ts` · Modify `verify.ts`

**Interfaces — Produces:**

```ts
export const HOLD_DELAY_MS = 400
export const HOLD_INTERVAL_MS = 100
export function amountFor(keys: { ctrl: boolean; shift: boolean }): 1 | 10 | 100 | 1000
export function purchasesAfterHold(heldMs: number): number // 누른 순간 1회를 포함한 누적 구매 횟수
export function nextRepeatDelay(purchasesDone: number): number // 이미 한 구매 횟수 → 다음 구매까지 ms (1회 후 400, 그 뒤 100)
```

- [ ] **Step 1: 실패하는 검사를 쓴다.** `amountFor` 4가지 조합. `purchasesAfterHold`: 0→1, 399→1, 400→2, 499→2, 500→3, 1400→12. 일관성: `nextRepeatDelay`를 누적한 시각마다 `purchasesAfterHold`가 그 횟수와 맞는다(1..50회).
- [ ] **Step 2: 실패를 본다.** **Step 3: 구현한다.** **Step 4: 통과를 본다.** 지연을 400→300으로 바꿔 검사가 실패하는지 확인하고 되돌린다.

## Task 10: 실험 등록과 재화 화면

**Files:** Create `meta.ts`, `index.tsx`, `Wallet.tsx`, `BigNumber.module.css`

**Interfaces — Consumes:** `Big`, `ZERO`, `add`, `formatBig`, `parseAmount`, `unitIndex`. **Produces:** `Wallet({ balance, onSet, onAdd }: { balance: Big; onSet(v: Big): void; onAdd(v: Big): void })`, `index.tsx`의 상태 `{ balance: Big; levels: number[] }`(Task 11이 쓴다).

- [ ] **Step 1: 화면을 만든다.** `meta.ts`와 `index.tsx`(`export default` 컴포넌트, 상태는 `useState`), `Wallet.tsx`: 재화(`formatBig`)와 그 아래 작은 내부 값 줄(`가수 × 1000^지수`), 숫자 칸·단위 칸·[설정]·[더하기]. 단위 칸 옆에 읽은 지수(`B → 지수 2`)를 보이고, 오류가 있으면 문구를 보이고 재화는 그대로, [초기화] 버튼은 재화를 `ZERO`로(레벨 초기화는 Task 11에서 이어 붙인다). 더하기는 `add`.
- [ ] **Step 2: 브라우저에서 확인한다.** `preview_start`로 `/lab/big-number`를 열어 확인한다: `4.2`+`B` [설정]→`4.20B`와 내부 값(가수 4.2, 지수 2); 이어서 `800`+`A` [더하기]→`5.00B`; `4200`+`B` [설정]→`4.20C`; `1,000`·`1e5`·`-1`·단위 `A1`은 오류 문구만 나오고 재화 그대로; `999999`+`ZZZZZZZZZZZ`→`999.99ZZZZZZZZZZZ`. 콘솔 오류 없음. 홈 목록에 새 실험이 최신으로 나온다.
- [ ] **Step 3: `npm run lint`, `npm run build`가 통과하는지 본다.**

## Task 11: 스탯 줄과 강화 버튼

**Files:** Create `StatRow.tsx`, `useModifierKeys.ts` · Modify `index.tsx`, `BigNumber.module.css`

**Interfaces — Consumes:** `STATS`, `levelCap`, `costOf`, `planPurchase`, `amountFor`, `nextRepeatDelay`, `formatBig`. **Produces:** `useModifierKeys(): { ctrl: boolean; shift: boolean }`, `StatRow({ stat, level, balance, keys, onBuy })`에서 `onBuy(amount: number): boolean`은 구매가 되면 `true`.

- [ ] **Step 1: 상태 갱신을 만든다.** `index.tsx`의 `buy(statIndex, amount): boolean`은 최신 `{balance, levels}`를 `ref`에 들고(이벤트 핸들러 안에서만 갱신) `planPurchase`로 판단해 `setState`하고 성공 여부를 즉시 돌려준다. [초기화]는 재화와 모든 레벨을 처음으로 되돌린다.
- [ ] **Step 2: 수정키 훅.** `useModifierKeys`는 `window`의 `keydown`/`keyup`으로 `ctrl`(Ctrl 또는 Meta)·`shift`를 추적하고, 창이 `blur`되면 둘 다 `false`로 되돌린다. 언마운트에서 리스너를 지운다.
- [ ] **Step 3: `StatRow`.** 이름, 레벨(`최대`면 그 표시), 강화 버튼(글자 `+{amountFor(keys)}`와 옆의 비용 `formatBig(costOf(...))`가 수정키에 따라 바뀜), 최대 레벨이거나 한 단계 비용이 한계면 `disabled`, 재화가 모자라 지금 배율을 못 사면 흐리게(눌러도 아무 일 없음). 버튼과 숫자 영역은 글자가 선택되지 않게 한다.
- [ ] **Step 4: 눌림과 롱터치.** `pointerdown`에서 그 순간의 `event.ctrlKey||metaKey`/`shiftKey`로 `amountFor`를 정하고 `onBuy`를 즉시 1회, 그 뒤 `nextRepeatDelay`에 따라 `setTimeout`으로 같은 양을 반복한다. `onBuy`가 `false`를 돌려주면 반복을 멈춘다. `setPointerCapture`를 쓰고 `pointerup`·`pointercancel`·`lostpointercapture`·언마운트에서 타이머를 지운다. 키보드 Enter/Space는 `keydown`(반복 키 무시)에서 한 번만 구매한다. 눌린 도중 수정키를 바꿔도 반복 중인 양은 그대로다.
- [ ] **Step 5: 브라우저에서 확인한다.** 재화 `1`·`A`(=1000) 설정 후 공격력: Ctrl을 누르면 글자가 `+10`, 비용이 `203.03`으로 바뀌고 Ctrl+클릭→재화 `796.96`·레벨 10; 이어서 그냥 클릭→비용 `40.45`, 재화 `756.50`·레벨 11; Shift(`+100`)와 Ctrl+Shift(`+1000`)는 비용이 재화보다 커서 흐려지고 눌러도 변화 없음; 재화를 `1`·`ZZ`로 설정하고 Ctrl+Shift 클릭→레벨 +1000; 길게 누르기→0.4초 뒤부터 0.1초마다 반복, 재화가 모자라면 멈춤; Ctrl을 누른 채 길게 누르면 `+10`씩 반복; 버튼 밖으로 끌고 나가 놓아도 멈춤; Ctrl을 누른 채 다른 창으로 갔다 오면 글자가 `+1`로 돌아와 있음; [초기화]; 콘솔 오류 없음.
- [ ] **Step 6: `npm run lint`, `npm run build`, `npm run verify:big-number`가 통과하는지 본다.**

## Task 12: 마무리

**Files:** Modify `docs/branching.md`, `docs/conventions.md`

- [ ] **Step 1: 문서.** `docs/branching.md`의 `main` 병합 기준에 `verify:big-number`를 더하고, `docs/conventions.md`에 "큰 수 연산 검증" 항목(명령, 무엇을 확인하는지, 설계 문서 링크, `check` 포함 여부)을 던전 생성기 항목 아래에 쓴다. `import` 예외 문단에 `big-number` 로직 `.ts`도 같은 규칙임을 적는다.
- [ ] **Step 2: 전체 확인.** `npm run check`가 통과한다. 설계 문서 "검증" 절의 항목을 하나씩 대조해 빠진 검사가 없는지 본다.
- [ ] **Step 3: 변경을 사용자에게 보이고, 커밋 여부를 묻는다.** 승인하면 한글 메시지(`큰 수 연산 숫자형과 스탯 강화 추가` 같은 요약 + 본문)로 커밋한다. 병합(develop, main)은 따로 묻는다.
