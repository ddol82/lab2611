import { useEffect, useRef, useState } from 'react'
import { stepTrail, trailAfterChange } from '@/experiments/big-number/gauge'

/**
 * 체력 막대 아래에 깔리는 흰 막대의 비율(0~1). 체력 비율(`fraction`)이 줄면 흰 막대는 그 자리에 남아 있다가 초당 1.0 씩
 * 따라 내려온다(`stepTrail`). 더미의 레벨이 바뀌면(`levelKey` 가 달라짐) 체력 비율이 어떻게 바뀌든 흰 막대는 100% 에서
 * 다시 시작한다(`trailAfterChange`).
 * 다 내려오면 프레임 반복을 멈춘다.
 */
export function useHealthTrail(fraction: number, levelKey: string): number {
  const [trail, setTrail] = useState(fraction)
  // 더미의 레벨이 바뀌면(레벨을 깸, 초기화) 새 체력 비율이 이전보다 낮아도 흰 막대는 이월 계산이 끝난 위치가 아니라 100% 에서
  // 다시 시작해 새 체력 비율까지 내려온다. 바뀐 것을 렌더 중에 알아채서(이전 값을 상태로 들고 비교) 바꾼다
  const [previous, setPrevious] = useState({ fraction, levelKey })
  if (fraction !== previous.fraction || levelKey !== previous.levelKey) {
    setPrevious({ fraction, levelKey })
    setTrail(trailAfterChange(trail, previous.fraction, fraction, levelKey !== previous.levelKey))
  }

  // 프레임마다 최신 체력 비율을 읽는다: 흰 막대가 내려오는 도중에 체력이 더 줄어도 반복을 다시 만들지 않는다
  const target = useRef(fraction)
  useEffect(() => {
    target.current = fraction
  }, [fraction])

  const falling = trail > fraction
  useEffect(() => {
    if (!falling) return
    let last = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      setTrail((previous) => stepTrail(previous, target.current, dt))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [falling])

  return trail
}
