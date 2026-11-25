import { useEffect, useRef, useState, type ReactNode } from 'react'
import styles from './BigNumber.module.css'

interface Props {
  /** 머리줄의 제목(`재화` → `재화:`)이자 패널의 이름 */
  title: string
  /** 머리줄에 제목 옆으로 보이는 값 */
  value: ReactNode
  /** 머리줄 버튼과 값에 붙이는 data-testid */
  toggleTestId: string
  valueTestId: string
  /** 펼친 본문의 id (머리줄 버튼의 aria-controls) */
  bodyId: string
  /** 펼쳤을 때 머리줄 아래에 뜨는 본문 */
  children: ReactNode
}

/**
 * 접이식 패널. 접으면 머리줄 한 줄(`제목: 값  ▸`)만 보이고, 펴면 본문이 머리줄 아래에 떠서 나온다(다른 칸을 밀지 않는다).
 * 머리줄을 누르거나 패널 밖을 누르면 접힌다. 처음엔 접혀 있다. 열림 상태만 여기서 들고 있고, 본문이 쓰는 값(입력 중인 글자 등)은
 * 본문을 넘겨 주는 쪽이 들고 있어서 접어도 남는다.
 */
export default function FoldPanel({
  title,
  value,
  toggleTestId,
  valueTestId,
  bodyId,
  children,
}: Props) {
  const [open, setOpen] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)

  // 펼쳐 둔 동안 패널 밖을 누르면 접는다. 누른 것은 그대로 동작한다(접히기만 하고 막지 않는다)
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!sectionRef.current?.contains(event.target as Node | null)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  return (
    <section ref={sectionRef} className={styles.fold} aria-label={title}>
      <button
        type="button"
        className={open ? `${styles.foldToggle} ${styles.foldToggleOpen}` : styles.foldToggle}
        data-testid={toggleTestId}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={styles.foldLabel}>{title}:</span>
        <span className={styles.foldValue} data-testid={valueTestId}>
          {value}
        </span>
        <span className={styles.foldArrow} aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <div id={bodyId} className={styles.foldBody}>
          {children}
        </div>
      )}
    </section>
  )
}
