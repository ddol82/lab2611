import { useState } from 'react'
import { Link } from 'react-router-dom'
import DisabledDialog from '@/components/DisabledDialog'
import { isEnabled, listedExperiments, type Experiment } from '@/registry'

export default function Home() {
  // 안내 창을 띄운 비활성화 실험
  const [notice, setNotice] = useState<Experiment | null>(null)
  if (listedExperiments.length === 0) {
    return <p className="notice">아직 실험이 없어요. src/experiments/ 에 추가해 보세요.</p>
  }
  return (
    <div className="home">
      <ul className="card-grid">
        {listedExperiments.map((e) => {
          const enabled = isEnabled(e)
          const body = (
            <>
              <h2>
                {e.title}
                {!enabled && <span className="tag-disabled">비활성화</span>}
              </h2>
              <p>{e.description}</p>
              <div className="card-foot">
                <span className="tags">
                  {e.tags.map((t) => (
                    <span key={t} className="tag">
                      {t}
                    </span>
                  ))}
                </span>
                <time>{e.date}</time>
              </div>
            </>
          )
          return (
            <li key={e.slug}>
              {enabled ? (
                <Link to={`/lab/${e.slug}`} className="card">
                  {body}
                </Link>
              ) : (
                // 비활성화된 실험: 열리지 않고, 누르면 종료일자와 사유를 안내하는 창이 뜬다
                // (카드 안에 제목·문단이 있어서 <button> 대신 role="button" 으로 둔다)
                <div
                  className="card card-disabled"
                  role="button"
                  tabIndex={0}
                  aria-haspopup="dialog"
                  onClick={() => setNotice(e)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setNotice(e)
                    }
                  }}
                >
                  {body}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {notice?.disabled && (
        <DisabledDialog
          title={notice.title}
          info={notice.disabled}
          onClose={() => setNotice(null)}
        />
      )}
    </div>
  )
}
