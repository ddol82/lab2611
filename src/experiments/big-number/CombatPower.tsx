import BigText from '@/experiments/big-number/BigText'
import { expectedDamageOf, type Levels } from '@/experiments/big-number/combat'
import FoldPanel from '@/experiments/big-number/FoldPanel'
import styles from './BigNumber.module.css'

/** 전투력 패널. 전투력은 우선 한 타의 기대 피해이고, 펼친 모습은 아직 준비 중이다 */
export default function CombatPower({ levels }: { levels: Levels }) {
  return (
    <FoldPanel
      title="전투력"
      value={<BigText value={expectedDamageOf(levels)} />}
      toggleTestId="power-toggle"
      valueTestId="power"
      bodyId="power-body"
    >
      <p className={styles.foldPlaceholder}>펼친 내용은 준비 중이에요.</p>
    </FoldPanel>
  )
}
