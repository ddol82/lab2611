import BigText from '@/experiments/big-number/BigText'
import {
  attackIntervalSeconds,
  attackOf,
  attackSpeedCoefOf,
  critChancePermille,
  critMultiplierPermille,
  expectedDamageOf,
  type Levels,
} from '@/experiments/big-number/combat'
import FoldPanel from '@/experiments/big-number/FoldPanel'
import { formatPermille, formatSeconds } from '@/experiments/big-number/format'
import styles from './BigNumber.module.css'

/**
 * 전투력 패널(접이식 `FoldPanel`). 전투력은 우선 한 타의 기대 피해이고(머리줄),
 * 펼치면 그 바탕이 되는 능력치(공격력, 공격속도, 치명타 확률, 치명타 피해)가 한 줄씩 나온다.
 * 공격속도 줄은 공격속도 계수가 아니라 공격 간격(초, 소수점 셋째 자리까지 버림)이다.
 */
export default function CombatPower({ levels }: { levels: Levels }) {
  return (
    <FoldPanel
      title="전투력"
      value={<BigText value={expectedDamageOf(levels)} />}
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
          <span data-testid="stat-attackSpeed">
            {formatSeconds(attackIntervalSeconds(attackSpeedCoefOf(levels)))}
          </span>
        </li>
        <li>
          <span className={styles.powerName}>치명타 확률</span>
          <span data-testid="stat-critChance">{formatPermille(critChancePermille(levels))}</span>
        </li>
        <li>
          <span className={styles.powerName}>치명타 피해</span>
          <span data-testid="stat-critDamage">
            {formatPermille(critMultiplierPermille(levels))}
          </span>
        </li>
      </ul>
    </FoldPanel>
  )
}
