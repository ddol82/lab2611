import type { ExperimentMeta } from '@/types'

export default {
  id: 2,
  title: 'WebGL 셰이더',
  description: '화면을 덮는 삼각형 하나 + 프래그먼트 셰이더 플라즈마',
  tags: ['webgl', 'shader'],
  date: '2026-11-03',
  // 홈 목록에는 보이되 열리지 않고, 눌렀을 때 아래 안내가 뜬다
  disabled: { endDate: '2026-11-15', reason: '빛과 그림자 실험으로 대체' },
} satisfies ExperimentMeta
