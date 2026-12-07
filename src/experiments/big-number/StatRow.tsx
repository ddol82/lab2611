import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import type { Big } from '@/experiments/big-number/bigNumber'
import type { StatSpec } from '@/experiments/big-number/config'
import BigText from '@/experiments/big-number/BigText'
import { formatCount } from '@/experiments/big-number/format'
import { isHoldBroken, nextRepeatDelay } from '@/experiments/big-number/holdRepeat'
import { tierInfo, tierOf } from '@/experiments/big-number/tiers'
import { levelCap, previewPurchase, segmentOf } from '@/experiments/big-number/upgrade'
import { fxAfter, startFx, type Fx } from '@/experiments/big-number/upgradeFx'
import styles from './BigNumber.module.css'

interface Props {
  stat: StatSpec
  level: number
  balance: Big
  /** 위쪽에서 고른 강화 배율. 강화 버튼이 이만큼 올리고, 비용 미리보기도 이 배율로 보여 준다 */
  amount: number
  /** amount 단계 강화를 시도한다. 구매가 되면 true, 안 되면 false(재화 부족·최대 레벨 등) */
  /** 이 칸이 화면이 열린 뒤에 나타났는가. 열 때 불러온 게임에 이미 있던 칸이면 false (나타나는 연출을 하지 않는다) */
  appearing: boolean
  onBuy(amount: number): boolean
}

/** 스탯 한 줄: 이름, 레벨, 강화 버튼(고른 배율만큼 올리고, 누르고 있으면 반복), 그 배율의 비용 */
export default function StatRow({ stat, level, balance, amount, appearing, onBuy }: Props) {
  const timer = useRef<number | null>(null)
  const stop = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }, [])
  useEffect(() => stop, [stop]) // 사라질 때 반복을 멈춘다

  const cap = levelCap(stat)
  // 지금 구간: 티어가 있는 스탯은 티어마다 이름(앞말)·효과·레벨 범위가 다르다. 티어 끝에 닿으면 다음 티어로 넘어간다
  const segment = segmentOf(stat, level)

  // 강화 연출: 레벨이 오르면 칸이 잠깐 밝아졌다 돌아오고, 티어(구간) 끝이나 최대 레벨에 닿는 순간에는 완전히 하얘졌다 돌아온다(시간은 2배).
  // 레벨이 바뀐 것을 렌더 중에 알아채서(이전 레벨을 상태로 들고 있다가 비교) 연출 횟수를 올린다. 횟수는 오버레이의 key 가 되어 연출을 다시 시작한다
  const [prevLevel, setPrevLevel] = useState(level)
  // 다른 스탯 대신 나오는 칸(`replaces`)은 대상을 모두 올린 순간에 처음 그려지므로, 나타나면서 최대 레벨 연출을 한 번 보여 준다.
  // 저장된 게임을 열 때부터 있던 칸은 연출 없이 시작한다(`appearing` 이 false)
  const revealed = stat.tiers === undefined && stat.replaces !== undefined
  const [fx, setFx] = useState<Fx>(() => startFx(revealed, appearing))
  if (level !== prevLevel) {
    setPrevLevel(level)
    setFx(fxAfter(fx, prevLevel, level, segmentOf(stat, prevLevel).end))
  }
  const maxed = level >= cap
  // 티어를 쓰거나 정해진 티어가 있는 스탯: 티어 표(`tiers.ts`)의 한 줄이 이름 위의 별 줄과 왼쪽 띠를 정한다
  const tiered = stat.tiers !== undefined || stat.fixedTier !== undefined
  const tier = tiered ? tierInfo(tierOf(stat, level)) : null
  // 별이 있을 때만 별 줄을 둔다: 티어 I 은 줄 없이 이름이 다른 칸처럼 가운데에 놓인다
  const starred = tier !== null && tier.stars !== ''
  // 버튼에 보일 것: 재화로 살 수 있는 만큼(배율보다 작을 수 있음 — 재화가 모자라거나 티어 끝이 가까울 때)과 그 비용.
  // 1단계도 못 사면 1단계와 그 비용을 흐리게 보여 준다. 최대 레벨이면 null(버튼 막힘)이고 글자는 -
  const preview = previewPurchase(stat, level, amount, balance)
  const blocked = preview === null
  const count = preview === null ? 0 : preview.count
  // 무한 공격력은 MAX 로 수천~수천조 단계가 한 번에 오를 수 있어, 1000 이상이면 큰 수 단위로 쓴다(`+1.23A`). 다른 스탯은 정수 그대로
  const countText = stat.id === 'infinite' ? formatCount(count) : String(count)
  const label = preview === null ? '-' : `+${countText}`
  const dimmed = preview !== null && !preview.affordable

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
    <li className={starred ? `${styles.statRow} ${styles.statRowStarred}` : styles.statRow}>
      {tier?.band != null && (
        // 왼쪽 6px 티어 띠: 티어 II 부터 나타나고(티어 I 은 띠 없음) 티어마다 정해진 색으로 칠해진다
        <span
          className={styles.tier}
          data-testid={`tier-${stat.id}`}
          data-tier={tier.numeral}
          style={{ background: tier.band }}
          aria-hidden="true"
        />
      )}
      {fx.flash > 0 && (
        <span
          key={fx.flash}
          className={fx.full ? `${styles.statFlash} ${styles.statFlashFull}` : styles.statFlash}
          aria-hidden="true"
        />
      )}
      <span className={styles.statName}>
        {starred && (
          <span
            className={styles.stars}
            data-testid={`stars-${stat.id}`}
            role="img"
            aria-label={`티어 ${tier.numeral}`}
          >
            {tier.stars}
          </span>
        )}
        {segment.name}
        <span className={styles.statEffect} data-testid={`effect-${stat.id}`}>
          {segment.effect}
        </span>
      </span>
      <span className={styles.statLevel} data-testid={`level-${stat.id}`}>
        레벨 {level - segment.start}
        {/* 다른 스탯 대신 나오는 칸(무한 공격력)은 최대 레벨이 16자리라 칸에 안 들어가서 현재 레벨만 쓴다. 최대에 닿으면 (최대)가 붙는다 */}
        {segment.maxLevel === undefined || revealed ? '' : `/${segment.maxLevel}`}
        {maxed ? ' (최대)' : ''}
      </span>
      <button
        type="button"
        className={`${styles.upgrade} ${dimmed ? styles.dim : ''}`}
        disabled={blocked}
        aria-label={
          preview === null ? `${segment.name} 최대 레벨` : `${segment.name} ${countText}단계 강화`
        }
        data-testid={`upgrade-${stat.id}`}
        onPointerDown={handlePointerDown}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerMove={handlePointerMove}
        onLostPointerCapture={stop}
        onKeyDown={handleKeyDown}
      >
        {label}
      </button>
      <span className={styles.statCost} data-testid={`cost-${stat.id}`}>
        {preview === null ? (
          '최대'
        ) : (
          <>
            비용 <BigText value={preview.cost} />
          </>
        )}
      </span>
    </li>
  )
}
