import { SEED_LENGTH } from '@/experiments/dungeon-generator/seed'
import styles from './DungeonGenerator.module.css'

interface SeedBarProps {
  value: string
  canGenerate: boolean
  copyState: 'idle' | 'copied' | 'failed'
  onChange(raw: string): void
  onGenerate(): void
  onRandom(): void
  onCopyLink(): void
}

/** 시드 입력창과 [생성] [🎲 랜덤] [링크 복사] 버튼 */
export default function SeedBar({
  value,
  canGenerate,
  copyState,
  onChange,
  onGenerate,
  onRandom,
  onCopyLink,
}: SeedBarProps) {
  return (
    <form
      className={styles.seedBar}
      onSubmit={(event) => {
        event.preventDefault()
        if (canGenerate) onGenerate()
      }}
    >
      <div className={styles.seedRow}>
        <input
          className={styles.seedInput}
          aria-label="시드"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="characters"
        />
        <button type="submit" className={styles.button} disabled={!canGenerate}>
          생성
        </button>
        <button type="button" className={styles.button} onClick={onRandom}>
          🎲 랜덤
        </button>
        <button type="button" className={styles.button} onClick={onCopyLink}>
          링크 복사
        </button>
        {copyState !== 'idle' && (
          <span role="status" className={styles.status}>
            {copyState === 'copied' ? '복사됨' : '복사 실패'}
          </span>
        )}
      </div>
      <p className={styles.hint}>{SEED_LENGTH}자리 · 숫자(0-9)와 대문자(A-Z)</p>
    </form>
  )
}
