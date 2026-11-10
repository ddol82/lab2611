import { AMOUNTS, type Amount } from '@/experiments/big-number/config'
import styles from './BigNumber.module.css'

interface Props {
  amount: Amount
  onChange(amount: Amount): void
}

/** 강화 배율 선택: +1 / +10 / +100 / +1000 / +10000 중 하나가 강조되고, 스탯의 강화 버튼이 그만큼 올린다 */
export default function AmountPicker({ amount, onChange }: Props) {
  return (
    <div className={styles.picker} role="group" aria-label="강화 배율">
      <span className={styles.pickerLabel}>강화 배율</span>
      {AMOUNTS.map((option) => (
        <button
          key={option}
          type="button"
          className={`${styles.pick} ${option === amount ? styles.pickSelected : ''}`}
          aria-pressed={option === amount}
          data-testid={`amount-${option}`}
          onClick={() => onChange(option)}
        >
          +{option}
        </button>
      ))}
    </div>
  )
}
