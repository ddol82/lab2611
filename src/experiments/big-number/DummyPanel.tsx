import { ZERO, compare, divide, subtract, toNumber } from '@/experiments/big-number/bigNumber'
import BigText from '@/experiments/big-number/BigText'
import { averageDamage, dummyHealth, type Dummy } from '@/experiments/big-number/dummy'
import styles from './BigNumber.module.css'

interface Props {
  dummy: Dummy
  /** 더미를 한 번 친다 */
  onHit(): void
  /** 더미만 처음 상태로 되돌린다 (강화와 재화는 그대로) */
  onReset(): void
}

/** 더미: 클릭하면 한 타가 들어가고, 체력과 레벨, 맞은 기록을 보여 준다 */
export default function DummyPanel({ dummy, onHit, onReset }: Props) {
  const health = dummyHealth(dummy.level)
  const left = subtract(health, dummy.taken)
  const remaining = compare(left, ZERO) < 0 ? ZERO : left
  const fraction = Math.min(1, Math.max(0, toNumber(divide(remaining, health))))
  const last = dummy.last

  return (
    <section className={`${styles.panel} ${styles.dummy}`} aria-label="더미">
      <h2 className={styles.panelTitle}>더미</h2>
      <p className={styles.dummyLevel} data-testid="dummy-level">
        레벨 {dummy.level}
      </p>
      <div
        className={styles.bar}
        role="progressbar"
        aria-label="더미 체력"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fraction * 100)}
      >
        <div className={styles.barFill} style={{ width: `${fraction * 100}%` }} />
      </div>
      <p className={styles.dummyHealth} data-testid="dummy-health">
        <BigText value={remaining} /> / <BigText value={health} />
      </p>
      <button type="button" className={styles.hitButton} data-testid="dummy-hit" onClick={onHit}>
        더미 치기
      </button>
      <dl className={styles.record}>
        <div>
          <dt>마지막 피해</dt>
          <dd data-testid="dummy-last">
            {last === null ? (
              '-'
            ) : (
              <>
                <BigText value={last.damage} />
                {last.crit && <span className={styles.crit}> 치명타!</span>}
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>타수</dt>
          <dd data-testid="dummy-hits">{dummy.hits}</dd>
        </div>
        <div>
          <dt>누적 피해</dt>
          <dd data-testid="dummy-total">
            <BigText value={dummy.totalDamage} />
          </dd>
        </div>
        <div>
          <dt>평균 피해</dt>
          <dd data-testid="dummy-average">
            <BigText value={averageDamage(dummy)} />
          </dd>
        </div>
      </dl>
      <button type="button" className={styles.button} data-testid="dummy-reset" onClick={onReset}>
        더미 초기화
      </button>
    </section>
  )
}
