import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ICON_PROPS } from '@/experiments/dungeon-generator/iconProps'
import {
  SEED_LENGTH,
  canTypeIntoSeed,
  normalizeSeedWithCaret,
} from '@/experiments/dungeon-generator/seed'
import styles from './DungeonGenerator.module.css'

/** 랜덤 버튼의 상태: 평소 / 연출 중(활성화처럼 보임) / 연출이 끝난 직후 잠깐(완료 표시) */
export type RandomState = 'idle' | 'running' | 'done'

interface SeedBarProps {
  /** 입력창에 보일 글자 (이미 정리된 값) */
  value: string
  canGenerate: boolean
  /** 랜덤 연출 중이라 입력창과 생성 칸을 쓸 수 없다 */
  locked: boolean
  randomState: RandomState
  /** 정리된 값을 돌려준다 */
  onChange(value: string): void
  onGenerate(): void
  onRandom(): void
}

/**
 * "시드 생성" 구역. 옵션 패널(OptionsPanel) 안에 놓인다.
 * - 제목 줄
 * - 한 줄: [한 박스(시드 입력칸 | 생성(→) 칸, 남는 폭을 채움)] [주사위 랜덤 버튼]. 입력칸에는 8칸 안내(굵은 점)가 있고 글자를 칠수록 줄어든다
 * 랜덤 버튼은 아이콘만 있다. 누르면 연출 동안 강조되고(입력칸과 생성 칸은 잠긴다), 끝나면 잠깐 완료(체크) 모양이 된다.
 * 복사·관심 추가는 "현재 시드" 구역(CurrentSeed)에 있다.
 */
export default function SeedBar({
  value,
  canGenerate,
  locked,
  randomState,
  onChange,
  onGenerate,
  onRandom,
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

  const randomClass =
    randomState === 'running'
      ? styles.randomRunning
      : randomState === 'done'
        ? styles.actionDone
        : ''

  return (
    <section className={styles.seedSection} aria-label="시드 생성">
      <h3 className={styles.sectionTitle}>시드 생성</h3>
      <div className={styles.seedRow}>
        <form
          className={styles.seedField}
          data-locked={locked || undefined}
          onSubmit={(event) => {
            event.preventDefault()
            if (canGenerate && !locked) onGenerate()
          }}
        >
          <div className={styles.seedInputWrap}>
            <input
              ref={inputRef}
              className={styles.seedInput}
              aria-label="시드"
              value={value}
              readOnly={locked}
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
            disabled={!canGenerate || locked}
          >
            {/* 오른쪽 화살표 */}
            <svg {...ICON_PROPS}>
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </button>
        </form>
        <button
          type="button"
          className={`${styles.iconButton} ${randomClass}`}
          aria-label={randomState === 'done' ? '랜덤 완료' : '랜덤'}
          title="랜덤"
          onClick={onRandom}
        >
          {randomState === 'done' ? (
            /* 완료: 체크 */
            <svg {...ICON_PROPS}>
              <path d="M20 6 9 17l-5-5" />
            </svg>
          ) : (
            /* 주사위 */
            <svg {...ICON_PROPS}>
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" strokeWidth={3} />
            </svg>
          )}
        </button>
      </div>
    </section>
  )
}
