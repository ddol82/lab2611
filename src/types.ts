/** 비활성화한 실험의 안내. 홈 목록의 안내 창에 보인다 */
export interface DisabledInfo {
  /** 실험을 끝낸(비활성화한) 날. YYYY-MM-DD */
  endDate: string
  /** 비활성화한 사유 */
  reason: string
}

export interface ExperimentMeta {
  /** 내부 번호. 1부터 생성 순서대로 매기고, 같은 date 안의 정렬(큰 번호가 먼저)에 쓴다 */
  id: number
  title: string
  description: string
  tags: string[]
  /** YYYY-MM-DD, 홈 목록 정렬에 사용 */
  date: string
  /**
   * 있으면 비활성화: 홈 목록에는 "비활성화" 태그와 함께 보이고, 눌러도 열리지 않고 종료일자와 사유를 안내하는 창이 뜬다.
   * `/lab/<slug>` 주소로 직접 들어가도 실험이 실행되지 않고 안내만 나온다. 생략하면 쓸 수 있는 실험이다
   */
  disabled?: DisabledInfo
  /** true 면 홈 목록에서 숨긴다(주소로 열 수 있는지는 `disabled` 가 정한다). 생략하면 false */
  hidden?: boolean
}
