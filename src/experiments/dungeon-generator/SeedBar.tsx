import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  SEED_LENGTH,
  canTypeIntoSeed,
  normalizeSeedWithCaret,
} from '@/experiments/dungeon-generator/seed'
import styles from './DungeonGenerator.module.css'

export type CopyState = 'idle' | 'copied' | 'failed'

interface SeedBarProps {
  /** 입력창에 보일 글자 (이미 정리된 값) */
  value: string
  canGenerate: boolean
  copyState: CopyState
  /** 지금 보는 시드가 관심 시드인지 */
  isFavorite: boolean
  /** 관심 시드를 넣을 수 없는 이유(가득 참 등). 있으면 버튼을 막고 이 글을 보여 준다 */
  favoriteBlockedMessage: string | null
  /** 움직임 줄이기: 켜면 방을 옮길 때 연출 없이 바로 바뀐다 */
  reducedMotion: boolean
  onReducedMotionChange(value: boolean): void
  /** 임시 "맵 미리보기": 켜면 아직 모르는 방도 지도에 아주 투명하게 보인다 (시드 테스트용) */
  mapPreview: boolean
  onMapPreviewChange(value: boolean): void
  /** 정리된 값을 돌려준다 */
  onChange(value: string): void
  onGenerate(): void
  onRandom(): void
  onCopyLink(): void
  onToggleFavorite(): void
}

/**
 * 시드 입력창과 [생성] [🎲 랜덤] [링크 복사] [☆ 관심 추가] 버튼, 그 아래 한 줄에 "움직임 줄이기"와 "맵 미리보기" 체크박스.
 * 입력 형식 안내는 입력창이 비었을 때만 placeholder 로 보인다.
 */
export default function SeedBar({
  value,
  canGenerate,
  copyState,
  isFavorite,
  favoriteBlockedMessage,
  reducedMotion,
  onReducedMotionChange,
  mapPreview,
  onMapPreviewChange,
  onChange,
  onGenerate,
  onRandom,
  onCopyLink,
  onToggleFavorite,
}: SeedBarProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  // 정리된 값을 다시 쓰면 브라우저가 커서를 끝으로 보내므로, 정리 뒤에 원래 자리로 돌려 놓는다.
  // 같은 자리를 다시 요청해도 효과가 돌도록 매번 새 객체를 담는다.
  const [caret, setCaret] = useState<{ position: number } | null>(null)
  useLayoutEffect(() => {
    if (caret !== null) inputRef.current?.setSelectionRange(caret.position, caret.position)
  }, [caret])

  // 키보드로 친 글자 중 허용되지 않는 문자와, 8자가 찬 상태에서 넘치는 글자는 아예 막는다.
  // (붙여넣기·지우기·한글 조합은 그대로 두고 onChange 에서 정리한다)
  useEffect(() => {
    const input = inputRef.current
    if (input === null) return
    const onBeforeInput = (event: InputEvent) => {
      if (event.inputType !== 'insertText' || event.data === null) return
      const start = input.selectionStart ?? input.value.length
      const end = input.selectionEnd ?? start
      if (!canTypeIntoSeed(input.value, start, end, event.data)) event.preventDefault()
    }
    input.addEventListener('beforeinput', onBeforeInput)
    return () => input.removeEventListener('beforeinput', onBeforeInput)
  }, [])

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
          ref={inputRef}
          className={styles.seedInput}
          aria-label="시드"
          value={value}
          onChange={(event) => {
            const raw = event.target.value
            const next = normalizeSeedWithCaret(raw, event.target.selectionStart ?? raw.length)
            onChange(next.value)
            setCaret({ position: next.caret })
          }}
          placeholder={`${SEED_LENGTH}자리 · 0-9, A-Z`}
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
        <button
          type="button"
          className={`${styles.button} ${isFavorite ? styles.favoriteOn : ''}`}
          disabled={favoriteBlockedMessage !== null}
          aria-describedby={favoriteBlockedMessage !== null ? 'favorite-blocked' : undefined}
          onClick={onToggleFavorite}
        >
          {isFavorite ? '★ 관심 해제' : '☆ 관심 추가'}
        </button>
        {copyState !== 'idle' && (
          <span role="status" className={styles.status}>
            {copyState === 'copied' ? '복사됨' : '복사 실패'}
          </span>
        )}
        {favoriteBlockedMessage !== null && (
          <span id="favorite-blocked" className={styles.status}>
            {favoriteBlockedMessage}
          </span>
        )}
      </div>
      <div className={styles.options}>
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={reducedMotion}
            onChange={(event) => onReducedMotionChange(event.target.checked)}
          />
          움직임 줄이기
        </label>
        <label
          className={styles.option}
          title="아직 모르는 방도 지도에 아주 투명하게 보여 줍니다 (시드 테스트용, 임시)"
        >
          <input
            type="checkbox"
            checked={mapPreview}
            onChange={(event) => onMapPreviewChange(event.target.checked)}
          />
          맵 미리보기
        </label>
      </div>
    </form>
  )
}
