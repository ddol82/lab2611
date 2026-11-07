import styles from './DungeonGenerator.module.css'

/** 방 미리보기 영역. 이번에는 자리만 잡고 비워 둔다 */
export default function RoomPreview() {
  return (
    <aside className={styles.preview} aria-label="방 미리보기">
      <span>방 미리보기</span>
    </aside>
  )
}
