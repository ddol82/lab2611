import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { ExperimentMeta } from '@/types'

export interface Experiment extends ExperimentMeta {
  slug: string
  Component: LazyExoticComponent<ComponentType>
}

// src/experiments/<slug>/{meta.ts,index.tsx} 를 자동으로 수집한다.
const metas = import.meta.glob<{ default: ExperimentMeta }>('./experiments/*/meta.ts', {
  eager: true,
})
const components = import.meta.glob<{ default: ComponentType }>('./experiments/*/index.tsx')

const slugOf = (path: string) => path.match(/experiments\/([^/]+)\//)![1]

export const experiments: Experiment[] = Object.entries(metas)
  .flatMap(([path, mod]) => {
    const slug = slugOf(path)
    const load = components[`./experiments/${slug}/index.tsx`]
    if (!load) {
      console.warn(`[registry] ${slug}: index.tsx 가 없어 건너뜁니다.`)
      return []
    }
    return [{ ...mod.default, slug, Component: lazy(load) }]
  })
  // 최신 date 가 먼저, 같은 date 안에서는 id 가 큰(나중에 만든) 실험이 먼저
  .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id || a.slug.localeCompare(b.slug))

// id 는 병합할 때 겹치기 쉬우므로 개발 중에 바로 알 수 있게 경고한다.
const slugById = new Map<number, string>()
for (const e of experiments) {
  const other = slugById.get(e.id)
  if (other) console.warn(`[registry] id ${e.id} 가 중복됩니다: ${other}, ${e.slug}`)
  slugById.set(e.id, e.slug)
}

/** 홈 목록에 보여 줄 실험: `hidden: true` 인 것은 뺀다. 비활성화(`enabled: false`)된 것은 보이되 열리지 않는다 */
export const listedExperiments = experiments.filter((e) => e.hidden !== true)

/** 열 수 있는 실험인지: `enabled: false` 로 비활성화하지 않았으면 true */
export const isEnabled = (e: ExperimentMeta) => e.enabled !== false

export const findExperiment = (slug: string | undefined) => experiments.find((e) => e.slug === slug)
