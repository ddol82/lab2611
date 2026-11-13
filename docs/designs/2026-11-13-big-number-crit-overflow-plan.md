# 큰 수 연산: 치명타 확률 초과분 구현 계획

> **에이전트 작업자에게:** 필수 하위 스킬: superpowers:executing-plans (또는 subagent-driven-development) 로 작업 단위로 구현합니다. 단계는 체크박스(`- [ ]`)로 추적합니다.

**목표:** 치명타 확률이 100% 를 넘으면 넘은 만큼 치명타가 거듭 들어가고(곱하기), 치명타 확률 강화의 최대 레벨을 10000 으로 늘린다.

**구조:** 계산은 `combat.ts` 한 곳(`rollHit`, `expectedDamageOf`)과 `config.ts` 의 최대 레벨. `Hit.crit`(참/거짓)은 `Hit.crits`(횟수)로 바꾸고 `DummyPanel` 표시만 따라 바꾼다.

**기술:** Vite + React 19 + TS(`erasableSyntaxOnly`), CSS Modules. 새 의존성 없음.

**설계 문서:** [2026-11-13-big-number-crit-overflow-design.md](2026-11-13-big-number-crit-overflow-design.md)

## 전체 제약

- 한글 커밋 메시지, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 작업마다 커밋하지 않고, 끝나면 사용자에게 물어본 뒤 커밋한다. 브랜치는 `feature/crit-overflow`.
- 계산 `.ts` 는 `node:*` 와 `@/` 별칭을 쓰지 않는다. 화면 `.tsx` 는 `@/experiments/big-number/…`.
- 확률 레벨 `c`: `k = floor(c ÷ 1000)` 번 확정, `f = c − 1000k`, `n = k + (rng() × 1000 < f ? 1 : 0)`. 난수는 한 타에 한 번.
- 피해 = 공격력 × `m^n` (`m = (1500 + 치명타 피해 레벨) ÷ 1000`). 기대 피해 = 공격력 × `m^k` × (1 + `f/1000` × (`m` − 1)).
- 치명타 확률 강화 최대 레벨 10000. 비용 곡선·치명타 피해·다른 스탯·더미는 바꾸지 않는다. 확률 100% 이하의 동작은 그대로.
- 완료 확인: `npm run verify:big-number` 전체 통과, 마지막에 `npm run check`.

## 검토 초점

1. 확률 100% 미만과 정확히 100% 는 지금과 같은 결과(0번/1번). (작업 1)
2. 난수 경계: 확률 1500 에서 0.4999 → 2번, 0.5 → 1번. 확률 2000 은 어떤 난수에서도 2번. (작업 1)
3. 기대 피해가 난수 두 끝(0 과 1 직전)의 두 결과를 확률로 섞은 값과 같다. 일부러 더하기로 틀려도 걸린다. (작업 1)
4. 확률 10000 레벨의 구매 비용이 정규화된 큰 수이고 한계값이 아니다. 최대 레벨 직전 구매와 막힘이 10000 기준. (작업 2)
5. 더미1·더미2 상태 갱신과 마지막 피해 표시가 `Hit.crits` 로 바뀐 뒤에도 맞다. (작업 2, 브라우저)

### 작업 1: 치명타 횟수와 피해 (`combat.ts`)

**파일:** 수정 `src/experiments/big-number/combat.ts`, `verify.ts`

**인터페이스:**

- 생산: `Hit { damage: Big; crits: number }` (`crit` 는 없앤다), `rollHit(l, rng): Hit`, `expectedDamageOf(l): Big`.

- [ ] **단계 1: 실패하는 검사 쓰기** — `verify.ts` 의 기존 `치명타 판정 경계`·`치명타 피해는 …`·`기대 피해` 를 `crits` 기준으로 바꾸고 새 검사를 더한다.
  - 횟수: `crits(level, roll) = rollHit(lv({ critChance: level }), () => roll).crits`. 값: (0, 0) → 0, (1, 0) → 1, (1, 0.0009999) → 1, (1, 0.001) → 0, (500, 0.4999) → 1, (500, 0.5) → 0, (1000, 0.9999999999999999) → 1, (1500, 0.4999) → 2, (1500, 0.5) → 1, (2000, 0.9999999999999999) → 2, (2500, 0.4999) → 3, (2500, 0.5) → 2, (10000, 0.9999999999999999) → 10.
  - 피해: 확률 2000·치명타 피해 0 → 공격력 × 1.5² (공격력 10 → 22.5). 확률 10000·치명타 피해 10000 → 공격력 × 11.5¹⁰ (상대 오차 1e-12). 증폭 100·확률 1500·난수 0 → 20 × 1.5². 확률 0 은 `crits` 0, 피해 = 공격력.
  - 기대 피해: 확률 0, 500, 1000, 1500, 2500, 10000 에서 `(1 − p) × 난수 0.9999999999999999 의 피해 + p × 난수 0 의 피해`(`p = (c mod 1000) ÷ 1000`) 와 `expectedDamageOf` 가 상대 오차 1e-12 안. 기존 값 12.5, 25 는 그대로.
- [ ] **단계 2: 실패 확인** — `npm run verify:big-number`. 기대: 새·바뀐 검사가 `crits` 가 없어서 실패.
- [ ] **단계 3: 구현** — `Hit.crit` → `crits: number`, `rollHit` 은 난수를 한 번 굴려 `n` 을 구하고 `n === 0` 이면 공격력 그대로, 아니면 `power(fromNumber(m), n)` 을 곱한다. `expectedDamageOf` 는 위 식. 주석의 "100% 상한" 설명을 바꾼다.
- [ ] **단계 4: 통과 확인** — `npm run verify:big-number`. 기대: 단계 1 의 검사 통과(더미 쪽 `hitOf` 는 작업 2 에서 맞춘다).

### 작업 2: 최대 레벨, 더미, 화면

**파일:** 수정 `config.ts`, `verify.ts`, `DummyPanel.tsx`, `docs/conventions.md`, 설계 문서 연결

**인터페이스:**

- 소비: 작업 1 의 `Hit.crits`.

- [ ] **단계 1: 실패하는 검사** — `verify.ts` 의 구매 검사(`planPurchase(critChance, 995, …)`)를 최대 레벨 상수(`STATS` 의 `critChance.maxLevel`) 기준 + 값 10000 으로 바꾸고, `levelCap(STATS[2])` 가 10000 인지 본다. 큰 레벨 비용: `stepCost(critChance, 9999)` 가 정규화되고 한계값이 아니다. `hitOf(damage, crit)` → `hitOf(damage, crits = 0)`, 더미1·더미2 `last.crit` 검사를 `last.crits === 1` 로.
- [ ] **단계 2: 실패 확인** — `npm run verify:big-number`. 기대: 최대 레벨(1000)에서 실패.
- [ ] **단계 3: 구현** — `config.ts` 의 `critChance.maxLevel` 을 10000 으로. `DummyPanel.tsx`: `last.crits >= 1` 이면 표시, 1번이면 `치명타!`, 2번 이상이면 `치명타 {n}회!`.
- [ ] **단계 4: 통과 확인** — `npm run verify:big-number`, `npm run check`. 기대: 전부 통과.
- [ ] **단계 5: 일부러 틀리기 확인** — `m^n` 대신 `1 + n(m−1)`(더하기)로, `k` 를 빼먹고 `f` 만 쓰도록 임시로 바꿔 검사가 실패하는지 본 뒤 되돌린다.
- [ ] **단계 6: 브라우저 확인** — 재화를 많이 넣고 치명타 확률을 레벨 1500 근처까지 올려 `현재 능력치` 에 `150.0%`, 마지막 피해에 `치명타 2회!`(또는 1번일 때 `치명타!`), 강화 칸 `레벨 N/10000`, 콘솔 오류 없음.
- [ ] **단계 7: 문서** — `docs/conventions.md` 의 능력치 검증 설명에 치명타 횟수·초과분을, 이전 설계 문서(`2026-11-11-big-number-stats-design.md`)의 치명타 부분에 새 문서 안내 한 줄을 더한다.
