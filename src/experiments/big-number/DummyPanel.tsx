import { useState, type ReactNode } from 'react'
import {
  ZERO,
  compare,
  divide,
  subtract,
  toNumber,
  type Big,
} from '@/experiments/big-number/bigNumber'
import BigText from '@/experiments/big-number/BigText'
import type { Hit } from '@/experiments/big-number/combat'
import { flashesAfter } from '@/experiments/big-number/gauge'
import { useAutoHit } from '@/experiments/big-number/useAutoHit'
import { useHealthTrail } from '@/experiments/big-number/useHealthTrail'
import styles from './BigNumber.module.css'

interface Props {
  /** 칸의 제목. 접근성 이름에도 쓴다 (예: `더미1`) */
  title: string
  /** `data-testid` 접두사. `{testId}-level`, `-health`, `-hit`, `-last`, `-hits`, `-total`, `-average`, `-reset` */
  testId: string
  /** 레벨 표시 (더미1은 일반 숫자, 더미2는 큰 수) */
  level: ReactNode
  /** 레벨이 바뀌었는지 알아볼 글자: 레벨이 같으면 같고 다르면 달라야 한다(흰 체력 막대가 레벨을 깰 때 100% 에서 다시 시작하는 데 쓴다) */
  levelKey: string
  /** 지금 레벨의 전체 체력 */
  health: Big
  /** 이번 레벨에서 이미 입힌 피해 */
  taken: Big
  last: Hit | null
  hits: number
  totalDamage: Big
  average: Big
  /** 공격 간격(초): 치기 영역에 포인터를 올려 둔 동안 이만큼마다 한 타 친다 */
  intervalSeconds: number
  /** 더미를 한 번 친다 */
  onHit(): void
  /** 이 더미만 처음 상태로 되돌린다 (강화와 재화, 다른 더미는 그대로) */
  onReset(): void
}

/** 더미 한 칸: 치기 영역에 포인터를 올려 두면 일정 간격마다 한 타가 들어가고, 체력과 레벨, 맞은 기록을 보여 준다 */
export default function DummyPanel({
  title,
  testId,
  level,
  levelKey,
  health,
  taken,
  last,
  hits,
  totalDamage,
  average,
  intervalSeconds,
  onHit,
  onReset,
}: Props) {
  const { gauge, bind } = useAutoHit(intervalSeconds, onHit)
  const left = subtract(health, taken)
  const remaining = compare(left, ZERO) < 0 ? ZERO : left
  const fraction = Math.min(1, Math.max(0, toNumber(divide(remaining, health))))
  const trail = useHealthTrail(fraction, levelKey)

  // 맞은 번쩍임: 이 화면이 열린 뒤에 타수가 늘 때만 일어난다. 저장된 더미를 불러와 타수가 이미 있어도(처음 그릴 때는 횟수 0) 번쩍이지 않는다.
  // 타수가 바뀐 것을 렌더 중에 알아채서(이전 타수를 상태로 들고 비교) 횟수를 올린다. 횟수는 번쩍임의 key 가 되어 타마다 연출을 처음부터 다시 시작한다
  const [prevHits, setPrevHits] = useState(hits)
  const [flashes, setFlashes] = useState(0)
  if (hits !== prevHits) {
    setPrevHits(hits)
    setFlashes(flashesAfter(flashes, prevHits, hits))
  }

  return (
    <section className={`${styles.panel} ${styles.dummy}`} aria-label={title}>
      <h2 className={styles.panelTitle}>{title}</h2>
      <p className={styles.dummyLevel} data-testid={`${testId}-level`}>
        레벨 {level}
      </p>
      <div
        className={styles.bar}
        role="progressbar"
        aria-label={`${title} 체력`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fraction * 100)}
      >
        {/* 체력 막대 아래에 깔린 흰 막대: 체력이 줄면 그 자리에 남아 있다가 1초에 100% 속도로 따라 내려온다 */}
        <div
          className={styles.barTrail}
          data-testid={`${testId}-trail`}
          style={{ width: `${trail * 100}%` }}
        />
        <div className={styles.barFill} style={{ width: `${fraction * 100}%` }} />
      </div>
      <p className={styles.dummyHealth} data-testid={`${testId}-health`}>
        <BigText value={remaining} /> / <BigText value={health} />
      </p>
      <div className={styles.hitArea} data-testid={`${testId}-hit`} {...bind}>
        <div
          className={styles.hitGauge}
          data-testid={`${testId}-gauge`}
          style={{ width: `${gauge * 100}%` }}
        />
        {flashes > 0 && hits > 0 && (
          // 한 타를 칠 때마다 게이지보다 약간 밝은 색이 영역을 덮었다가 0.5초에 걸쳐 투명해진다. 번쩍임 횟수가 key 라서 타마다 연출이 처음부터 다시 시작한다.
          // 공격이 빨라 연출이 덜 사라진 채 다시 시작하면 밝은 덮개가 거의 그대로 남아서, 게이지가 번쩍이는 느낌이 줄어든다
          <div
            key={flashes}
            className={styles.hitFlash}
            data-testid={`${testId}-flash`}
            aria-hidden="true"
          />
        )}
        <span className={styles.hitLabel}>더미 치기</span>
      </div>
      <dl className={styles.record}>
        <div>
          <dt>마지막 피해</dt>
          <dd data-testid={`${testId}-last`}>
            {last === null ? (
              '-'
            ) : (
              <>
                <BigText value={last.damage} />
                {last.crits >= 1 && (
                  <span className={styles.crit}>
                    {last.crits === 1 ? ' 치명타!' : ` 치명타 ${last.crits}회!`}
                  </span>
                )}
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>타수</dt>
          <dd data-testid={`${testId}-hits`}>{hits}</dd>
        </div>
        <div>
          <dt>누적 피해</dt>
          <dd data-testid={`${testId}-total`}>
            <BigText value={totalDamage} />
          </dd>
        </div>
        <div>
          <dt>평균 피해</dt>
          <dd data-testid={`${testId}-average`}>
            <BigText value={average} />
          </dd>
        </div>
      </dl>
      <button
        type="button"
        className={styles.button}
        data-testid={`${testId}-reset`}
        onClick={onReset}
      >
        더미 초기화
      </button>
    </section>
  )
}
