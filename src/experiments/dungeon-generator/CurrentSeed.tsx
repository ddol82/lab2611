import { ICON_PROPS } from '@/experiments/dungeon-generator/iconProps'
import styles from './DungeonGenerator.module.css'

export type CopyState = 'idle' | 'copied' | 'failed'

interface CurrentSeedProps {
  /** 지금 보고 있는 시드 */
  seed: string
  copyState: CopyState
  /** 지금 보는 시드가 관심 시드인지 */
  isFavorite: boolean
  /** 관심 시드를 넣을 수 없는 이유(가득 참 등). 있으면 별 버튼을 막고 이 글을 버튼 아래에 보여 준다 */
  favoriteBlockedMessage: string | null
  /** 지금 시드의 8자리를 클립보드에 복사한다 */
  onCopySeed(): void
  onToggleFavorite(): void
}

/** 복사 결과를 화면 읽기에 알리는 글 (화면에는 보이지 않는다) */
const COPY_STATUS: Record<CopyState, string> = {
  idle: '',
  copied: '복사 완료',
  failed: '복사 실패',
}

/**
 * "현재 시드" 구역. 옵션 패널(OptionsPanel) 안에 놓인다.
 * - 한 줄: 왼쪽에 `현재 시드: {시드값}`, 오른쪽에 아이콘만 있는 버튼 둘 — 복사(클립보드) · 관심 추가/해제(별)
 *   버튼의 이름은 마우스를 올리면 보인다(title).
 * - 관심 시드를 더 넣을 수 없으면 별 버튼을 막고 이유를 그 줄 아래(별 버튼 쪽)에 보여 준다
 * 복사하면 복사 버튼이 1초 동안 강조되고 아이콘이 체크(실패면 ×)로 바뀌었다가 돌아온다.
 */
export default function CurrentSeed({
  seed,
  copyState,
  isFavorite,
  favoriteBlockedMessage,
  onCopySeed,
  onToggleFavorite,
}: CurrentSeedProps) {
  const copyClass =
    copyState === 'copied' ? styles.actionDone : copyState === 'failed' ? styles.actionFailed : ''

  return (
    <section className={styles.currentSection} aria-label="현재 시드">
      <div className={styles.currentRow}>
        <p className={styles.currentSeed} data-testid="current-seed">
          현재 시드: <span className={styles.currentSeedValue}>{seed}</span>
        </p>
        <div className={styles.currentButtons}>
          <button
            type="button"
            className={`${styles.iconButton} ${copyClass}`}
            aria-label="현재 시드 복사"
            title="현재 시드 복사"
            onClick={onCopySeed}
          >
            {copyState === 'copied' ? (
              /* 완료: 체크 */
              <svg {...ICON_PROPS}>
                <path d="M20 6 9 17l-5-5" />
              </svg>
            ) : copyState === 'failed' ? (
              /* 실패: × */
              <svg {...ICON_PROPS}>
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            ) : (
              /* 클립보드 */
              <svg {...ICON_PROPS}>
                <rect x="8" y="2" width="8" height="4" rx="1" />
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
              </svg>
            )}
          </button>
          <button
            type="button"
            className={`${styles.iconButton} ${isFavorite ? styles.favoriteOn : ''}`}
            aria-label={isFavorite ? '관심 해제' : '관심 추가'}
            title={isFavorite ? '관심 해제' : '관심 추가'}
            aria-pressed={isFavorite}
            disabled={favoriteBlockedMessage !== null}
            aria-describedby={favoriteBlockedMessage !== null ? 'favorite-blocked' : undefined}
            onClick={onToggleFavorite}
          >
            {/* 별: 관심 시드면 속을 채운다 */}
            <svg {...ICON_PROPS} fill={isFavorite ? 'currentColor' : 'none'}>
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
          </button>
        </div>
      </div>
      {favoriteBlockedMessage !== null && (
        <p id="favorite-blocked" className={styles.favoriteBlocked}>
          {favoriteBlockedMessage}
        </p>
      )}
      <span role="status" className={styles.srOnly}>
        {COPY_STATUS[copyState]}
      </span>
    </section>
  )
}
