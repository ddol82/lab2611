import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { isLimit, type Big } from '@/experiments/big-number/bigNumber'
import type { StatSpec } from '@/experiments/big-number/config'
import BigText from '@/experiments/big-number/BigText'
import { isHoldBroken, nextRepeatDelay } from '@/experiments/big-number/holdRepeat'
import { costOf, levelCap, planPurchase, stepCost } from '@/experiments/big-number/upgrade'
import styles from './BigNumber.module.css'

interface Props {
  stat: StatSpec
  level: number
  balance: Big
  /** 위쪽에서 고른 강화 배율. 강화 버튼이 이만큼 올리고, 비용 미리보기도 이 배율로 보여 준다 */
  amount: number
  /** amount 단계 강화를 시도한다. 구매가 되면 true, 안 되면 false(재화 부족·최대 레벨 등) */
  onBuy(amount: number): boolean
}

/** 스탯 한 줄: 이름, 레벨, 강화 버튼(고른 배율만큼 올리고, 누르고 있으면 반복), 그 배율의 비용 */
export default function StatRow({ stat, level, balance, amount, onBuy }: Props) {
  const timer = useRef<number | null>(null)
  const stop = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }, [])
  useEffect(() => stop, [stop]) // 사라질 때 반복을 멈춘다

  const cap = levelCap(stat)
  const maxed = level >= cap
  // 최대 레벨 바로 앞에서는 남은 단계까지만 오른다
  const effective = maxed ? 0 : Math.min(amount, cap - level)
  const cost = maxed ? null : costOf(stat, level, effective)
  const blocked = maxed || isLimit(stepCost(stat, level))
  const affordable = !blocked && planPurchase(stat, level, amount, balance).ok

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return
    event.preventDefault() // 글자 선택과 포커스 이동을 막는다
    try {
      // 버튼 밖으로 나가도 움직임(pointermove)과 놓음(pointerup)이 이 버튼으로 오게 한다
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // 캡처할 수 없는 이벤트(합성 이벤트 등): 캡처 없이 진행한다
    }
    stop()
    if (!onBuy(amount)) return // 첫 구매가 안 되면 반복하지 않는다
    let done = 1
    const pressedAt = performance.now()
    let due = 0 // 다음 구매가 일어날 시각(누른 뒤 ms). 타이머가 조금씩 늦어도 쌓이지 않게 누른 시각 기준으로 잡는다
    const schedule = () => {
      due += nextRepeatDelay(done)
      timer.current = window.setTimeout(
        () => {
          timer.current = null
          if (!onBuy(amount)) return // 구매가 안 되면(재화 부족, 최대 레벨) 반복을 멈춘다
          done += 1
          schedule()
        },
        Math.max(0, due - (performance.now() - pressedAt)),
      )
    }
    schedule()
  }

  /** 누른 채 버튼에서 일정 거리 넘게 멀어지면 반복을 끊는다(다시 가까워져도 이어지지 않음) */
  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (timer.current === null) return // 반복 중이 아니면 볼 것이 없다
    if (isHoldBroken(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())) {
      stop()
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    if (event.repeat) return
    onBuy(amount)
  }

  return (
    <li className={styles.statRow}>
      <span className={styles.statName}>
        {stat.name}
        <span className={styles.statEffect} data-testid={`effect-${stat.id}`}>
          {stat.effect}
        </span>
      </span>
      <span className={styles.statLevel} data-testid={`level-${stat.id}`}>
        레벨 {level}
        {stat.maxLevel === undefined ? '' : `/${stat.maxLevel}`}
        {maxed ? ' (최대)' : ''}
      </span>
      <button
        type="button"
        className={`${styles.upgrade} ${affordable || blocked ? '' : styles.dim}`}
        disabled={blocked}
        aria-label={`${stat.name} ${amount}단계 강화`}
        data-testid={`upgrade-${stat.id}`}
        onPointerDown={handlePointerDown}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerMove={handlePointerMove}
        onLostPointerCapture={stop}
        onKeyDown={handleKeyDown}
      >
        +{amount}
      </button>
      <span className={styles.statCost} data-testid={`cost-${stat.id}`}>
        {cost === null ? (
          '최대'
        ) : (
          <>
            비용 <BigText value={cost} />
          </>
        )}
      </span>
    </li>
  )
}
