import { useState, type ReactNode } from 'react'
import styles from './DungeonGenerator.module.css'

interface OptionsPanelProps {
  /** 지금 보고 있는 시드. 접었을 때 머리줄에 보인다 */
  seed: string
  /** "현재 시드" 구역(CurrentSeed): 현재 시드와 복사·관심 추가 버튼 */
  current: ReactNode
  /** "시드 생성" 구역(SeedBar): 시드 입력, 생성, 랜덤 */
  children: ReactNode
  /** 움직임 줄이기: 켜면 방을 옮길 때 연출 없이 바로 바뀐다 */
  reducedMotion: boolean
  onReducedMotionChange(value: boolean): void
  /** 강조 효과: 켜면 문과 지도의 막다른 길 안내가 깜박인다. 끄면 문은 마우스를 올릴 때만 강조된다 */
  highlight: boolean
  onHighlightChange(value: boolean): void
  /** 임시 "맵 미리보기": 켜면 아직 모르는 방도 지도에 아주 투명하게 보인다 (시드 테스트용) */
  mapPreview: boolean
  onMapPreviewChange(value: boolean): void
}

/**
 * 옵션 패널. 다른 실험의 옵션 패널(머리줄을 눌러 접고 펴는 어두운 반투명 상자)과 같은 모양이다.
 * 처음엔 접혀 있고(제목 "옵션 · 시드"), 펼쳐도 자리를 차지하지 않고 아래 화면 위에 겹쳐 보인다(바깥 .toolbar 가 접힌 높이만큼만 자리를 잡는다).
 * 접어도 펴도 가로 길이는 같다. 펼치면 제목은 "옵션"만 남고, 구역이 가로선으로 나뉜다:
 * 현재 시드(current = CurrentSeed) / 시드 생성(children = SeedBar) / 기타 옵션(체크박스).
 */
export default function OptionsPanel({
  seed,
  current,
  children,
  reducedMotion,
  onReducedMotionChange,
  highlight,
  onHighlightChange,
  mapPreview,
  onMapPreviewChange,
}: OptionsPanelProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className={styles.toolbar}>
      <section className={styles.optionsPanel} aria-label="옵션">
        <button
          type="button"
          className={styles.optionsToggle}
          data-testid="options-toggle"
          aria-expanded={open}
          aria-controls="dungeon-options-body"
          onClick={() => setOpen((value) => !value)}
        >
          <span>{open ? '옵션' : `옵션 · ${seed}`}</span>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        </button>
        {open && (
          <div id="dungeon-options-body" className={styles.optionsBody}>
            {current}
            <hr className={styles.divider} />
            {children}
            <hr className={styles.divider} />
            <h3 className={styles.sectionTitle}>기타 옵션</h3>
            <div className={styles.optionsChecks}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(event) => onReducedMotionChange(event.target.checked)}
                />
                움직임 줄이기
              </label>
              <label
                className={styles.check}
                title="문과 지도의 막다른 길 안내를 깜박이게 강조합니다"
              >
                <input
                  type="checkbox"
                  checked={highlight}
                  onChange={(event) => onHighlightChange(event.target.checked)}
                />
                강조 효과
              </label>
              <label
                className={styles.check}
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
          </div>
        )}
      </section>
    </div>
  )
}
