export interface ExperimentMeta {
  /** 내부 번호. 1부터 생성 순서대로 매기고, 같은 date 안의 정렬(큰 번호가 먼저)에 쓴다 */
  id: number
  title: string
  description: string
  tags: string[]
  /** YYYY-MM-DD, 홈 목록 정렬에 사용 */
  date: string
  /** 사용 여부. false 면 홈 목록에 안 보인다(폴더와 `/lab/<slug>` 주소는 그대로 남아 직접 열 수 있다). 생략하면 true */
  enabled?: boolean
}
