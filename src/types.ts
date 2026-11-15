export interface ExperimentMeta {
  /** 내부 번호. 1부터 생성 순서대로 매기고, 같은 date 안의 정렬(큰 번호가 먼저)에 쓴다 */
  id: number
  title: string
  description: string
  tags: string[]
  /** YYYY-MM-DD, 홈 목록 정렬에 사용 */
  date: string
  /**
   * 사용 여부. false 면 비활성화: 홈 목록에는 보이지만 눌러도 열리지 않고, `/lab/<slug>` 주소로 직접
   * 들어가도 실험이 실행되지 않고 안내만 나온다. 생략하면 true
   */
  enabled?: boolean
  /** true 면 홈 목록에서 숨긴다(주소로 열 수 있는지는 `enabled` 가 정한다). 생략하면 false */
  hidden?: boolean
}
