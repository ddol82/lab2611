import styles from './DungeonGenerator.module.css'

interface Props {
  /** 목록 이름. 화면에는 제목으로, 접근성 이름으로 쓴다 */
  title: string
  seeds: readonly string[]
  /** 지금 화면에 나온 시드 */
  current: string
  onPick: (seed: string) => void
  /** 목록이 비었을 때 보여 줄 안내. 없으면 빈 목록은 아무것도 그리지 않는다 */
  emptyText?: string
  /** 있으면 [전체 지우기] 버튼을 보여 준다 */
  onClear?: () => void
}

/** 시드 목록(최근 시드, 관심 시드). 누르면 그 시드의 던전을 다시 보여 주고, 목록 순서는 그대로 둔다 */
export default function SeedList({ title, seeds, current, onPick, emptyText, onClear }: Props) {
  return (
    <section className={styles.seedList} aria-label={title}>
      <h2 className={styles.seedListTitle}>{title}</h2>
      {seeds.length === 0 ? (
        emptyText !== undefined && <p className={styles.seedListEmpty}>{emptyText}</p>
      ) : (
        <ul className={styles.seedListItems}>
          {seeds.map((seed) => (
            <li key={seed}>
              <button
                type="button"
                className={styles.seedListItem}
                aria-current={seed === current ? 'true' : undefined}
                onClick={() => onPick(seed)}
              >
                {seed}
              </button>
            </li>
          ))}
        </ul>
      )}
      {onClear !== undefined && seeds.length > 0 && (
        <button type="button" className={styles.seedListClear} onClick={onClear}>
          전체 지우기
        </button>
      )}
    </section>
  )
}
