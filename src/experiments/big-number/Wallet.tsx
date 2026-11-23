import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Big } from '@/experiments/big-number/bigNumber'
import BigText from '@/experiments/big-number/BigText'
import { formatInternalParts } from '@/experiments/big-number/format'
import { MANTISSA_MAX_LENGTH, parseAmount } from '@/experiments/big-number/parseInput'
import { UNIT_LETTERS } from '@/experiments/big-number/units'
import styles from './BigNumber.module.css'

interface Props {
  balance: Big
  /** 입력한 값으로 재화를 바꾼다 */
  onSet(value: Big): void
  /** 지금 재화에 입력한 값을 보탠다 */
  onAdd(value: Big): void
}

/**
 * 재화 패널. 접으면 머리줄 한 줄(`재화: {큰 수}  ▸`)만 보이고, 펴면 내부 값과 숫자 칸·단위 칸으로 재화를 설정하거나 더하는
 * 입력이 머리줄 아래에 떠서 나온다(다른 칸을 밀지 않는다). 머리줄을 누르거나 패널 밖을 누르면 접힌다. 처음엔 접혀 있다. 입력 중인 글자는 접어도 남는다(상태를 이 컴포넌트가 들고 있다)
 */
export default function Wallet({ balance, onSet, onAdd }: Props) {
  const [mantissaText, setMantissaText] = useState('')
  const [unitText, setUnitText] = useState('')
  const [open, setOpen] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)

  // 펼쳐 둔 동안 패널 밖을 누르면 접는다. 누른 것은 그대로 동작한다(접히기만 하고 막지 않는다)
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!sectionRef.current?.contains(event.target as Node | null)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  const internal = formatInternalParts(balance)

  // 입력할 때마다 읽어서, 읽을 수 있는 값일 때만 [설정]·[더하기]를 켠다 (틀렸다는 안내 문구는 없다: 칸의 placeholder 가 예시)
  const parsed = parseAmount(mantissaText, unitText)

  /** 읽은 값을 commit 으로 넘긴다. 값을 못 읽으면 아무것도 안 한다 */
  function apply(commit: (value: Big) => void) {
    if (parsed.ok) commit(parsed.value)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    apply(onSet)
  }

  return (
    <section ref={sectionRef} className={styles.wallet} aria-label="재화">
      <button
        type="button"
        className={open ? `${styles.walletToggle} ${styles.walletToggleOpen}` : styles.walletToggle}
        data-testid="wallet-toggle"
        aria-expanded={open}
        aria-controls="wallet-body"
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.walletLabel}>재화:</span>
        <span className={styles.balance} data-testid="balance">
          <BigText value={balance} />
        </span>
        <span className={styles.walletArrow} aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <div id="wallet-body" className={styles.walletBody}>
          <p className={styles.internal} data-testid="balance-internal">
            <span>가수: {internal.mantissa}</span>
            <span>배수: {internal.multiple}</span>
          </p>
          <form className={styles.walletForm} onSubmit={handleSubmit}>
            <div className={styles.inputs}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>숫자</span>
                <input
                  className={styles.input}
                  value={mantissaText}
                  onChange={(event) => setMantissaText(event.target.value)}
                  placeholder="4.2"
                  maxLength={MANTISSA_MAX_LENGTH}
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>단위</span>
                <input
                  className={styles.input}
                  value={unitText}
                  onChange={(event) => setUnitText(event.target.value)}
                  placeholder="B"
                  maxLength={UNIT_LETTERS}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
            </div>
            <p className={styles.expected} data-testid="amount-expected">
              <span className={styles.expectedLabel}>예상 값:</span>
              <span>{parsed.ok ? <BigText value={parsed.value} /> : '-'}</span>
            </p>
            <div className={styles.walletButtons}>
              <button type="submit" className={styles.button} disabled={!parsed.ok}>
                설정
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={!parsed.ok}
                onClick={() => apply(onAdd)}
              >
                더하기
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
