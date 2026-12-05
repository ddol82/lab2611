/**
 * 깜박임(1초 주기) 애니메이션을 모든 곳이 같은 박자로 하도록, 시작 시각을 시계의 0 으로 맞춘다.
 * 요소가 새로 생길 때마다 깜박임이 처음부터 다시 시작해 어긋나는 것을 막는다. (React ref 로 넘긴다)
 */
export function syncPulse(element: Element | null) {
  element?.getAnimations().forEach((animation) => {
    animation.startTime = 0
  })
}
