import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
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
  /** 관심 시드를 넣을 수 없는 이유(가득 참 등). 있으면 별 버튼을 막고 이 글을 버튼 아래에 보여 준다 */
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
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

/** 복사 버튼에 보이는 글자. 글자 수를 같게 해서 버튼 폭이 변하지 않는다 */
const COPY_LABEL: Record<CopyState, string> = { idle: '복사', copied: '완료', failed: '실패' }

/**
 * "시드 생성" 구역. 옵션 패널(OptionsPanel) 안에 놓인다.
 * - 제목 줄
 * - 한 박스: 시드 입력칸 | 생성(→) 칸. 박스 폭은 아래 버튼 줄과 같다. 입력칸에는 8칸 안내(굵은 점)가 있고 글자를 칠수록 줄어든다
 * - 버튼 줄: [주사위 랜덤] [클립보드 복사] [별 관심 추가/해제] (아이콘과 글자)
 * - 관심 시드를 더 넣을 수 없으면 별 버튼을 막고 이유를 버튼 줄 아래에 보여 준다
 * 복사하면 복사 버튼이 잠깐 강조되고 글자가 "완료"(실패면 "실패")로 바뀌었다가 돌아온다.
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

  // 8칸 안내의 점을 화면의 실제 점(물리 픽셀) 단위에 맞추기 위해, 물리 픽셀 하나의 CSS 크기를 알려 준다.
  // (화면 배율이 125% 같을 때도 점마다 번져 보이는 정도가 같아서 크기가 고르게 보인다. 배율이 바뀌면 다시 알려 준다)
  const slotsRef = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const update = () =>
      slotsRef.current?.style.setProperty('--device-px', `${1 / window.devicePixelRatio}px`)
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const copyClass =
    copyState === 'copied' ? styles.actionDone : copyState === 'failed' ? styles.actionFailed : ''

  return (
    <section className={styles.seedSection} aria-label="시드 생성">
      <h3 className={styles.sectionTitle}>시드 생성</h3>
      <form
        className={styles.seedField}
        onSubmit={(event) => {
          event.preventDefault()
          if (canGenerate) onGenerate()
        }}
      >
        <div className={styles.seedInputWrap}>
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
            title={`${SEED_LENGTH}자리 · 숫자와 영문 (소문자는 대문자로 바뀝니다)`}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="characters"
          />
          {/* 8칸 안내: 아직 안 채운 칸에만 점을 찍는다. 점의 자리는 글자 칸과 같아서 글자를 칠 때마다 점이 하나씩 줄어든다 */}
          <span ref={slotsRef} className={styles.seedSlots} aria-hidden="true">
            {Array.from({ length: SEED_LENGTH }, (_, index) =>
              index < value.length ? null : (
                <span
                  key={index}
                  className={styles.slotDot}
                  style={{ '--i': index } as CSSProperties}
                />
              ),
            )}
          </span>
        </div>
        <button
          type="submit"
          className={styles.seedGo}
          aria-label="생성"
          title="생성"
          disabled={!canGenerate}
        >
          {/* 오른쪽 화살표 */}
          <svg {...ICON_PROPS}>
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </svg>
        </button>
      </form>
      <div className={styles.actions}>
        <button type="button" className={styles.actionButton} onClick={onRandom}>
          {/* 주사위 */}
          <svg {...ICON_PROPS}>
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" strokeWidth={3} />
          </svg>
          랜덤
        </button>
        <button
          type="button"
          className={`${styles.actionButton} ${copyClass}`}
          title="현재 시드 복사"
          onClick={onCopySeed}
        >
          {/* 클립보드 */}
          <svg {...ICON_PROPS}>
            <rect x="8" y="2" width="8" height="4" rx="1" />
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          </svg>
          <span role="status">{COPY_LABEL[copyState]}</span>
        </button>
        <button
          type="button"
          className={`${styles.actionButton} ${isFavorite ? styles.favoriteOn : ''}`}
          aria-pressed={isFavorite}
          disabled={favoriteBlockedMessage !== null}
          aria-describedby={favoriteBlockedMessage !== null ? 'favorite-blocked' : undefined}
          onClick={onToggleFavorite}
        >
          {/* 별: 관심 시드면 속을 채운다 */}
          <svg {...ICON_PROPS} fill={isFavorite ? 'currentColor' : 'none'}>
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
          {isFavorite ? '관심 해제' : '관심 추가'}
        </button>
      </div>
      {favoriteBlockedMessage !== null && (
        <p id="favorite-blocked" className={styles.favoriteBlocked}>
          {favoriteBlockedMessage}
        </p>
      )}
    </section>
  )
}
