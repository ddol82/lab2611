import { Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import ErrorBoundary from '@/components/ErrorBoundary'
import { findExperiment, isEnabled } from '@/registry'

export default function ExperimentPage() {
  const { slug } = useParams()
  const experiment = findExperiment(slug)

  if (!experiment) {
    return (
      <p className="notice">
        없는 실험이에요. <Link to="/">홈으로</Link>
      </p>
    )
  }

  const { Component, title, description } = experiment
  // 비활성화된 실험은 주소로 들어와도 실행하지 않는다 (코드를 불러오지도 않는다)
  if (!isEnabled(experiment)) {
    return (
      <p className="notice">
        비활성화된 실험이에요: {title}. <Link to="/">홈으로</Link>
      </p>
    )
  }
  return (
    <div className="experiment">
      <div className="experiment-bar">
        <strong>{title}</strong>
        <span className="muted">{description}</span>
      </div>
      <div className="stage">
        {/* key: 실험 간 이동 시 상태/이펙트를 확실히 리셋 */}
        <ErrorBoundary key={experiment.slug}>
          <Suspense fallback={<p className="notice">불러오는 중…</p>}>
            <Component />
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  )
}
