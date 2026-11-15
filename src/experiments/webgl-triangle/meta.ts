import type { ExperimentMeta } from '@/types'

export default {
  id: 2,
  title: 'WebGL 셰이더',
  description: '화면을 덮는 삼각형 하나 + 프래그먼트 셰이더 플라즈마',
  tags: ['webgl', 'shader'],
  date: '2026-11-03',
  // 눈이 아파서 비활성화한다 (홈 목록에는 보이되 열리지 않음)
  enabled: false,
} satisfies ExperimentMeta
