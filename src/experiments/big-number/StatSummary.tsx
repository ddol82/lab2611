import BigText from '@/experiments/big-number/BigText'
import {
  attackOf,
  critChancePermille,
  critMultiplierPermille,
  expectedDamageOf,
  type Levels,
} from '@/experiments/big-number/combat'
import { formatPermille } from '@/experiments/big-number/format'
import styles from './BigNumber.module.css'

/** 현재 레벨에서 나오는 능력치: 공격력, 치명타 확률과 피해, 기대 피해 */
export default function StatSummary({ levels }: { levels: Levels }) {
  return (
    <section className={styles.panel} aria-label="현재 능력치">
      <h2 className={styles.panelTitle}>현재 능력치</h2>
      <ul className={styles.summary}>
        <li>
          <span className={styles.summaryName}>공격력</span>
          <span data-testid="stat-attack">
            <BigText value={attackOf(levels)} />
          </span>
        </li>
        <li>
          <span className={styles.summaryName}>치명타 확률</span>
          <span data-testid="stat-critChance">{formatPermille(critChancePermille(levels))}</span>
        </li>
        <li>
          <span className={styles.summaryName}>치명타 피해</span>
          <span data-testid="stat-critDamage">
            {formatPermille(critMultiplierPermille(levels))}
          </span>
        </li>
        <li>
          <span className={styles.summaryName}>기대 피해</span>
          <span data-testid="stat-expected">
            <BigText value={expectedDamageOf(levels)} />
          </span>
        </li>
      </ul>
    </section>
  )
}
