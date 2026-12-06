import { useEffect, useRef, useState } from 'react'
import { add } from '@/experiments/big-number/bigNumber'
import { createAutosave } from '@/experiments/big-number/autosave'
import AmountPicker from '@/experiments/big-number/AmountPicker'
import BigText from '@/experiments/big-number/BigText'
import CombatPower from '@/experiments/big-number/CombatPower'
import {
  attackIntervalSeconds,
  attackSpeedOf,
  levelsOf,
  rollHit,
} from '@/experiments/big-number/combat'
import { DEFAULT_AMOUNT, STATS, type Amount } from '@/experiments/big-number/config'
import DummyPanel from '@/experiments/big-number/DummyPanel'
import { newGame, type Game } from '@/experiments/big-number/game'
import {
  averageDamage,
  dummyHealth,
  hitDummyWithReward,
  newDummy,
} from '@/experiments/big-number/dummy'
import { dummy2Health, hitDummy2WithReward, newDummy2 } from '@/experiments/big-number/dummy2'
import { loadGame } from '@/experiments/big-number/save'
import StatRow from '@/experiments/big-number/StatRow'
import { browserStorage } from '@/experiments/big-number/storage'
import { planPurchase, visibleStats } from '@/experiments/big-number/upgrade'
import Wallet from '@/experiments/big-number/Wallet'
import styles from './BigNumber.module.css'

export default function BigNumberExperiment() {
  // 재화·스탯 레벨·더미 현황은 이 브라우저에 저장된다. 저장된 것이 없거나 망가졌으면 새 게임으로 시작한다
  const [initial] = useState<Game>(() => loadGame(browserStorage()) ?? newGame())
  const [game, setGame] = useState<Game>(initial)
  // 롱터치 반복처럼 렌더보다 먼저 이어서 일어나는 구매가 최신 상태를 보도록, 같은 값을 ref 에도 둔다.
  // ref 는 이벤트 핸들러 안에서만 읽고 쓴다.
  const latest = useRef<Game>(initial)
  // 강화 버튼이 한 번에 올리는 단계 수. 게임 상태가 아니라 설정이라 [초기화]로 바뀌지 않는다
  const [amount, setAmount] = useState<Amount>(DEFAULT_AMOUNT)

  // 저장은 바뀔 때마다 쓰지 않고 처음 바뀐 뒤 0.5초마다 한 번 쓴다(강화를 꾹 누르거나 빠르게 칠 때 너무 자주 쓰지 않게).
  // 탭을 닫거나 숨길 때와 화면에서 사라질 때는 아직 안 쓴 것을 바로 쓴다
  const [autosave] = useState(() => createAutosave(browserStorage()))
  useEffect(() => {
    const flush = () => autosave.flush()
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') autosave.flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flushWhenHidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flushWhenHidden)
      autosave.flush()
    }
  }, [autosave])

  function commit(next: Game) {
    latest.current = next
    setGame(next)
    autosave.request(next)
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

  /** 지금 능력치로 더미를 한 번 친다. 체력을 다 깎아 레벨이 오르면 그 보상이 재화에 들어온다 */
  function hit() {
    const current = latest.current
    const result = rollHit(levelsOf(current.levels), Math.random)
    const struck = hitDummyWithReward(current.dummy, result)
    commit({ ...current, dummy: struck.dummy, balance: add(current.balance, struck.reward) })
  }

  /** 지금 능력치로 더미2를 한 번 친다. 체력을 다 깎아 레벨이 오르면 그 보상이 재화에 들어온다 */
  function hit2() {
    const current = latest.current
    const result = rollHit(levelsOf(current.levels), Math.random)
    const struck = hitDummy2WithReward(current.dummy2, result)
    commit({ ...current, dummy2: struck.dummy, balance: add(current.balance, struck.reward) })
  }

  const levels = levelsOf(game.levels)
  const { dummy, dummy2 } = game
  // 공격 간격(초): 두 더미의 치기 영역이 이 간격마다 한 타 친다
  const interval = attackIntervalSeconds(attackSpeedOf(levels))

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
          <ul className={styles.stats} aria-label="스탯">
            {/* 대신 나오는 스탯(무한 공격력)은 대상(공격력 강화)을 모두 올리면 그 자리에 나온다 */}
            {visibleStats(STATS, game.levels).map((i) => (
              <StatRow
                key={STATS[i].id}
                stat={STATS[i]}
                level={game.levels[i]}
                balance={game.balance}
                amount={amount}
                // 열 때 불러온 게임 그대로면(아직 아무것도 안 바뀜) 지금 보이는 칸은 이미 있던 것이라 나타나는 연출을 하지 않는다.
                // 무언가 바뀐 뒤에 새로 나오는 칸(대상을 모두 올린 순간, 초기화 뒤 다시 나올 때)은 연출을 한다
                appearing={game !== initial}
                onBuy={(count) => buy(i, count)}
              />
            ))}
          </ul>
          <div>
            <button
              type="button"
              className={styles.button}
              onClick={() => {
                const fresh = newGame()
                commit(fresh)
                autosave.saveNow(fresh) // 초기화는 기다리지 않고 바로 저장한다
              }}
            >
              초기화
            </button>
          </div>
        </div>
        <div className={styles.column}>
          <DummyPanel
            title="더미1"
            testId="dummy"
            level={dummy.level}
            levelKey={String(dummy.level)}
            health={dummyHealth(dummy.level)}
            taken={dummy.taken}
            last={dummy.last}
            hits={dummy.hits}
            totalDamage={dummy.totalDamage}
            average={averageDamage(dummy)}
            intervalSeconds={interval}
            onHit={hit}
            onReset={() => commit({ ...latest.current, dummy: newDummy() })}
          />
          <DummyPanel
            title="더미2"
            testId="dummy2"
            level={<BigText value={dummy2.level} />}
            levelKey={`${dummy2.level.mantissa}e${dummy2.level.exponent}`}
            health={dummy2Health(dummy2.level)}
            taken={dummy2.taken}
            last={dummy2.last}
            hits={dummy2.hits}
            totalDamage={dummy2.totalDamage}
            average={averageDamage(dummy2)}
            intervalSeconds={interval}
            onHit={hit2}
            onReset={() => commit({ ...latest.current, dummy2: newDummy2() })}
          />
        </div>
      </div>
    </div>
  )
}
