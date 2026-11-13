import type { Big } from '@/experiments/big-number/bigNumber'
import { formatBigParts } from '@/experiments/big-number/format'
import styles from './BigNumber.module.css'

/** 큰 수를 화면 글자로 쓴다. 단위(`B`, `AA` …)는 숫자와 다른 색으로 보인다 */
export default function BigText({ value }: { value: Big }) {
  const { number, unit } = formatBigParts(value)
  return (
    <>
      {number}
      {unit && <span className={styles.unit}>{unit}</span>}
    </>
  )
}
