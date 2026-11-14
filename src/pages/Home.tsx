import { Link } from 'react-router-dom'
import { listedExperiments } from '@/registry'

export default function Home() {
  if (listedExperiments.length === 0) {
    return <p className="notice">아직 실험이 없어요. src/experiments/ 에 추가해 보세요.</p>
  }
  return (
    <div className="home">
      <ul className="card-grid">
        {listedExperiments.map((e) => (
          <li key={e.slug}>
            <Link to={`/lab/${e.slug}`} className="card">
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
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
