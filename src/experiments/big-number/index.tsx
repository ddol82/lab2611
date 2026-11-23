import { useRef, useState } from 'react'
import { ZERO, add, type Big } from '@/experiments/big-number/bigNumber'
import AmountPicker from '@/experiments/big-number/AmountPicker'
import BigText from '@/experiments/big-number/BigText'
import CombatPower from '@/experiments/big-number/CombatPower'
import { levelsOf, rollHit } from '@/experiments/big-number/combat'
import { DEFAULT_AMOUNT, STATS, type Amount } from '@/experiments/big-number/config'
import DummyPanel from '@/experiments/big-number/DummyPanel'
import {
  averageDamage,
  dummyHealth,
  hitDummy,
  newDummy,
  type Dummy,
} from '@/experiments/big-number/dummy'
import { dummy2Health, hitDummy2, newDummy2, type Dummy2 } from '@/experiments/big-number/dummy2'
import StatRow from '@/experiments/big-number/StatRow'
import StatSummary from '@/experiments/big-number/StatSummary'
import { planPurchase } from '@/experiments/big-number/upgrade'
import Wallet from '@/experiments/big-number/Wallet'
import styles from './BigNumber.module.css'

interface Game {
  balance: Big
  /** STATS 와 같은 순서의 현재 레벨 */
  levels: number[]
  dummy: Dummy
  /** 체력이 레벨당 +10 으로 늘고 레벨이 큰 수인 두 번째 더미 */
  dummy2: Dummy2
}

const START: Game = {
  balance: ZERO,
  levels: STATS.map(() => 0),
  dummy: newDummy(),
  dummy2: newDummy2(),
}

export default function BigNumberExperiment() {
  const [game, setGame] = useState<Game>(START)
  // 롱터치 반복처럼 렌더보다 먼저 이어서 일어나는 구매가 최신 상태를 보도록, 같은 값을 ref 에도 둔다.
  // ref 는 이벤트 핸들러 안에서만 읽고 쓴다.
  const latest = useRef<Game>(START)
  // 강화 버튼이 한 번에 올리는 단계 수. 게임 상태가 아니라 설정이라 [초기화]로 바뀌지 않는다
  const [amount, setAmount] = useState<Amount>(DEFAULT_AMOUNT)

  function commit(next: Game) {
    latest.current = next
    setGame(next)
  }

  /** statIndex 번 스탯을 amount 단계 올린다. 구매가 되면 true */
  function buy(statIndex: number, amount: number): boolean {
    const current = latest.current
    const result = planPurchase(
      STATS[statIndex],
      current.levels[statIndex],
      amount,
      current.balance,
    )
    if (!result.ok) return false
    commit({
      ...current,
      balance: result.balance,
      levels: current.levels.map((level, i) => (i === statIndex ? result.level : level)),
    })
    return true
  }

  /** 지금 능력치로 더미를 한 번 친다 */
  function hit() {
    const current = latest.current
    const result = rollHit(levelsOf(current.levels), Math.random)
    commit({ ...current, dummy: hitDummy(current.dummy, result) })
  }

  /** 지금 능력치로 더미2를 한 번 친다 */
  function hit2() {
    const current = latest.current
    const result = rollHit(levelsOf(current.levels), Math.random)
    commit({ ...current, dummy2: hitDummy2(current.dummy2, result) })
  }

  const levels = levelsOf(game.levels)
  const { dummy, dummy2 } = game

  return (
    <div className={styles.root}>
      <div className={styles.layout}>
        <div className={styles.column}>
          {/* 맨 위 한 줄: 재화와 전투력이 720px 안에 반반씩 놓이고, 스크롤해도 위에 붙어 있다 */}
          <div className={styles.topRow}>
            <Wallet
              balance={game.balance}
              onSet={(value) => commit({ ...latest.current, balance: value })}
              onAdd={(value) =>
                commit({ ...latest.current, balance: add(latest.current.balance, value) })
              }
            />
            <CombatPower levels={levels} />
          </div>
          <AmountPicker amount={amount} onChange={setAmount} />
          <StatSummary levels={levels} />
          <ul className={styles.stats} aria-label="스탯">
            {STATS.map((stat, i) => (
              <StatRow
                key={stat.id}
                stat={stat}
                level={game.levels[i]}
                balance={game.balance}
                amount={amount}
                onBuy={(count) => buy(i, count)}
              />
            ))}
          </ul>
          <div>
            <button type="button" className={styles.button} onClick={() => commit(START)}>
              초기화
            </button>
          </div>
        </div>
        <div className={styles.column}>
          <DummyPanel
            title="더미1"
            testId="dummy"
            level={dummy.level}
            health={dummyHealth(dummy.level)}
            taken={dummy.taken}
            last={dummy.last}
            hits={dummy.hits}
            totalDamage={dummy.totalDamage}
            average={averageDamage(dummy)}
            onHit={hit}
            onReset={() => commit({ ...latest.current, dummy: newDummy() })}
          />
          <DummyPanel
            title="더미2"
            testId="dummy2"
            level={<BigText value={dummy2.level} />}
            health={dummy2Health(dummy2.level)}
            taken={dummy2.taken}
            last={dummy2.last}
            hits={dummy2.hits}
            totalDamage={dummy2.totalDamage}
            average={averageDamage(dummy2)}
            onHit={hit2}
            onReset={() => commit({ ...latest.current, dummy2: newDummy2() })}
          />
        </div>
      </div>
    </div>
  )
}
