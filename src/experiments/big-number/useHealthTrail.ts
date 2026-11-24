import { useEffect, useRef, useState } from 'react'
import { stepTrail } from '@/experiments/big-number/gauge'

/**
 * 체력 막대 아래에 깔리는 흰 막대의 비율(0~1). 체력 비율(`fraction`)이 줄면 흰 막대는 그 자리에 남아 있다가 초당 1.0 씩
 * 따라 내려오고(`stepTrail`), 체력이 흰 막대보다 높아지면 바로 따라 올라간다. 다 내려오면 프레임 반복을 멈춘다.
 */
export function useHealthTrail(fraction: number): number {
  const [trail, setTrail] = useState(fraction)
  // 체력이 흰 막대보다 높아지면(레벨이 올라 가득 참 등) 바로 따라 올라간다: 렌더 중에 알아채서 바꾼다
  if (fraction > trail) setTrail(fraction)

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
