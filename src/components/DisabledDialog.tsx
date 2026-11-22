import { useEffect, useRef } from 'react'
import type { DisabledInfo } from '@/types'

interface Props {
  title: string
  info: DisabledInfo
  /** 창이 닫혔을 때(Esc, 닫기 버튼, 바깥 눌러서) */
  onClose: () => void
}

/** 비활성화된 실험의 종료일자와 사유를 안내하는 창. 열려 있는 동안만 그리고, 닫히면 `onClose` 로 부모가 치운다 */
export default function DisabledDialog({ title, info, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    // 개발 모드(StrictMode)가 효과를 두 번 돌려도 이미 열려 있으면 다시 열지 않는다
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="disabled-dialog-title"
      onClose={onClose}
      // 뒷배경(::backdrop)을 누르면 이벤트 대상이 dialog 자신이다. 안쪽 내용을 누르면 자식이 대상이다
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close()
      }}
    >
      <div className="dialog-body">
        <h2 id="disabled-dialog-title">비활성화된 실험</h2>
        <dl className="dialog-info">
          <dt>실험</dt>
          <dd>{title}</dd>
          <dt>종료일자</dt>
          <dd>
            <time>{info.endDate}</time>
          </dd>
          <dt>사유</dt>
          <dd>{info.reason}</dd>
        </dl>
        <button type="button" className="dialog-close" onClick={() => ref.current?.close()}>
          닫기
        </button>
      </div>
    </dialog>
  )
}
