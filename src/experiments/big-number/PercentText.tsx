import type { Big } from '@/experiments/big-number/bigNumber'
import { formatPercentParts } from '@/experiments/big-number/format'
import styles from './BigNumber.module.css'

/** 퍼센트 값을 화면 글자로 쓴다(`150.3%`, `1.50A%`). 큰 수의 단위는 `BigText` 처럼 숫자와 다른 색으로 보인다 */
export default function PercentText({ value }: { value: Big }) {
  const { number, unit } = formatPercentParts(value)
  return (
    <>
      {number}
      {unit && <span className={styles.unit}>{unit}</span>}%
    </>
  )
}
