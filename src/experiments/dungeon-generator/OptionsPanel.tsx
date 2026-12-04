import { useState } from 'react'
import styles from './DungeonGenerator.module.css'

interface OptionsPanelProps {
  /** 움직임 줄이기: 켜면 방을 옮길 때 연출 없이 바로 바뀐다 */
  reducedMotion: boolean
  onReducedMotionChange(value: boolean): void
  /** 임시 "맵 미리보기": 켜면 아직 모르는 방도 지도에 아주 투명하게 보인다 (시드 테스트용) */
  mapPreview: boolean
  onMapPreviewChange(value: boolean): void
}

/**
 * 옵션 패널. 다른 실험의 옵션 패널(머리줄을 눌러 접고 펴는 어두운 반투명 상자)과 같은 모양이다.
 * 접으면 머리줄 아래에 켜 둔 옵션의 이름이 요약으로 보인다.
 */
export default function OptionsPanel({
  reducedMotion,
  onReducedMotionChange,
  mapPreview,
  onMapPreviewChange,
}: OptionsPanelProps) {
  const [open, setOpen] = useState(true)
  const on = [reducedMotion && '움직임 줄이기', mapPreview && '맵 미리보기'].filter(Boolean)

  return (
    <section className={styles.optionsPanel} aria-label="옵션">
      <button
        type="button"
        className={styles.optionsToggle}
        data-testid="options-toggle"
        aria-expanded={open}
        aria-controls="dungeon-options-body"
        onClick={() => setOpen((value) => !value)}
      >
        <span>옵션</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        {!open && (
          <span className={styles.optionsSummary} data-testid="options-summary">
            {on.length > 0 ? on.join(' · ') : '모두 꺼짐'}
          </span>
        )}
      </button>
      {open && (
        <div id="dungeon-options-body" className={styles.optionsBody}>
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
      )}
    </section>
  )
}
