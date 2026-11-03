import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { ExperimentMeta } from '@/types'

export interface Experiment extends ExperimentMeta {
  slug: string
  Component: LazyExoticComponent<ComponentType>
}

// src/experiments/<slug>/{meta.ts,index.tsx} 를 자동으로 수집한다.
const metas = import.meta.glob<{ default: ExperimentMeta }>(
  './experiments/*/meta.ts',
  { eager: true },
)
const components = import.meta.glob<{ default: ComponentType }>(
  './experiments/*/index.tsx',
)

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
  .sort((a, b) => b.date.localeCompare(a.date))

export const findExperiment = (slug: string | undefined) =>
  experiments.find((e) => e.slug === slug)
