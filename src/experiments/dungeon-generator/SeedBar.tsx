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
  /** 정리된 값을 돌려준다 */
  onChange(value: string): void
  onGenerate(): void
  onRandom(): void
  /** 지금 시드의 8자리를 클립보드에 복사한다 */
  onCopySeed(): void
  onToggleFavorite(): void
}

/** 작은 버튼 안의 선 아이콘(SVG)에 공통으로 쓰는 속성 */
const ICON_PROPS = {
  viewBox: '0 0 24 24',
  width: 18,
  height: 18,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

/**
 * 시드 입력창과 아이콘 버튼 넷: 생성(종이와 펜) · 랜덤(주사위) · 시드 복사(클립보드) · 관심 추가(별).
 * 버튼에는 글자가 없고, 마우스를 올리면 이름이 보인다(title). 입력창은 글자 8개가 딱 보이는 폭이고,
 * 입력 형식 안내는 입력창이 비었을 때만 placeholder("0-9, A-Z")로 보이며 자세한 안내는 마우스를 올리면 보인다.
 * 이 줄은 옵션 패널(OptionsPanel) 안에 놓인다.
 */
export default function SeedBar({
  value,
  canGenerate,
  copyState,
  isFavorite,
  favoriteBlockedMessage,
  onChange,
  onGenerate,
  onRandom,
  onCopySeed,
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
          placeholder="0-9, A-Z"
          title={`${SEED_LENGTH}자리 · 0-9, A-Z`}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="characters"
        />
        <button
          type="submit"
          className={styles.iconButton}
          aria-label="생성"
          title="생성"
          disabled={!canGenerate}
        >
          {/* 종이에 펜을 댄 모양 */}
          <svg {...ICON_PROPS}>
            <path d="M12.5 22H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v9.5" />
            <path d="M14 2v4a2 2 0 0 0 2 2h4" />
            <path d="M13.378 15.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="랜덤"
          title="랜덤"
          onClick={onRandom}
        >
          {/* 주사위 */}
          <svg {...ICON_PROPS}>
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" strokeWidth={3} />
          </svg>
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="시드 복사"
          title="시드 복사"
          onClick={onCopySeed}
        >
          {/* 클립보드 */}
          <svg {...ICON_PROPS}>
            <rect x="8" y="2" width="8" height="4" rx="1" />
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          </svg>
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
    </form>
  )
}
