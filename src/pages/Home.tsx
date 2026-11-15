import { Link } from 'react-router-dom'
import { isEnabled, listedExperiments } from '@/registry'

export default function Home() {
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
              <h2>{e.title}</h2>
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
                // 비활성화된 실험: 보이기만 하고 열리지 않는다
                <div className="card card-disabled" aria-disabled="true">
                  {body}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
