import BigText from '@/experiments/big-number/BigText'
import {
  attackOf,
  attackSpeedOf,
  combatPowerOf,
  critChancePermille,
  critDamagePercentOf,
  type Levels,
} from '@/experiments/big-number/combat'
import FoldPanel from '@/experiments/big-number/FoldPanel'
import { formatPermille, formatSpeed } from '@/experiments/big-number/format'
import PercentText from '@/experiments/big-number/PercentText'
import styles from './BigNumber.module.css'

/**
 * 전투력 패널(접이식 `FoldPanel`). 전투력은 한 타의 기대 피해 × 공격속도이고(머리줄, `combatPowerOf`),
 * 펼치면 그 바탕이 되는 능력치(공격력, 공격속도, 치명타 확률, 치명타 피해)가 한 줄씩 나온다.
 * 공격속도 줄은 초당 공격 횟수(소수점 셋째 자리까지 버림)다.
 */
export default function CombatPower({ levels }: { levels: Levels }) {
  return (
    <FoldPanel
      title="전투력"
      value={<BigText value={combatPowerOf(levels)} />}
      toggleTestId="power-toggle"
      valueTestId="power"
      bodyId="power-body"
    >
      <ul className={styles.powerStats} aria-label="전투력 능력치">
        <li>
          <span className={styles.powerName}>공격력</span>
          <span data-testid="stat-attack">
            <BigText value={attackOf(levels)} />
          </span>
        </li>
        <li>
          <span className={styles.powerName}>공격속도</span>
          <span data-testid="stat-attackSpeed">{formatSpeed(attackSpeedOf(levels))}</span>
        </li>
        <li>
          <span className={styles.powerName}>치명타 확률</span>
          <span data-testid="stat-critChance">{formatPermille(critChancePermille(levels))}</span>
        </li>
        <li>
          <span className={styles.powerName}>치명타 피해</span>
          <span data-testid="stat-critDamage">
            <PercentText value={critDamagePercentOf(levels)} />
          </span>
        </li>
      </ul>
    </FoldPanel>
  )
}
