import type { ExperimentMeta } from '@/types'

export default {
  id: 6,
  title: '빛과 그림자 테스트',
  description:
    '마우스를 따라다니는 빛과 끌어서 옮기는 색 광원들이 직접 그린 벽에 막혀 그림자를 만드는 Canvas 2D 실험',
  tags: ['canvas', 'light'],
  date: '2026-11-14',
  // 새 `빛과 그림자`(light-shadow)가 같은 내용을 이어받아서 비활성화하고 홈 목록에서도 숨긴다
  disabled: { endDate: '2026-11-15', reason: '빛과 그림자 실험으로 대체' },
  hidden: true,
} satisfies ExperimentMeta
