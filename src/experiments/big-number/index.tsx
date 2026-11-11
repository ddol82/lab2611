import { useRef, useState } from 'react'
import { ZERO, add, type Big } from '@/experiments/big-number/bigNumber'
import AmountPicker from '@/experiments/big-number/AmountPicker'
import { levelsOf, rollHit } from '@/experiments/big-number/combat'
import { DEFAULT_AMOUNT, STATS, type Amount } from '@/experiments/big-number/config'
import DummyPanel from '@/experiments/big-number/DummyPanel'
import { hitDummy, newDummy, type Dummy } from '@/experiments/big-number/dummy'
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
}

const START: Game = { balance: ZERO, levels: STATS.map(() => 0), dummy: newDummy() }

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

  const levels = levelsOf(game.levels)

  return (
    <div className={styles.root}>
      <div className={styles.layout}>
        <div className={styles.column}>
          <Wallet
            balance={game.balance}
            onSet={(value) => commit({ ...latest.current, balance: value })}
            onAdd={(value) =>
              commit({ ...latest.current, balance: add(latest.current.balance, value) })
            }
          />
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
        <DummyPanel
          dummy={game.dummy}
          onHit={hit}
          onReset={() => commit({ ...latest.current, dummy: newDummy() })}
        />
      </div>
    </div>
  )
}
