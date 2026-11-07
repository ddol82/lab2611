import styles from './DungeonGenerator.module.css'

interface Props {
  /** 최근에 만든 시드. 맨 앞이 가장 최근 */
  history: readonly string[]
  /** 지금 화면에 나온 시드 */
  current: string
  onPick: (seed: string) => void
  onClear: () => void
}

/** 돌려 본 시드 기록. 누르면 그 시드의 던전을 다시 보여 준다 */
export default function HistoryList({ history, current, onPick, onClear }: Props) {
  return (
    <section className={styles.history} aria-label="시드 히스토리">
      <h2 className={styles.historyTitle}>최근 시드</h2>
      <ul className={styles.historyList}>
        {history.map((seed) => (
          <li key={seed}>
            <button
              type="button"
              className={styles.historyItem}
              aria-current={seed === current ? 'true' : undefined}
              onClick={() => onPick(seed)}
            >
              {seed}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={styles.historyClear} onClick={onClear}>
        전체 지우기
      </button>
    </section>
  )
}
