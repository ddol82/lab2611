import { useEffect, useRef, useState } from 'react'
import { stepGauge } from '@/experiments/big-number/gauge'

/**
 * 치기 영역에 포인터를 올려 두면 일정 간격(`intervalSeconds`)마다 `onHit` 을 부르는 훅.
 * 게이지(0~1)가 올려 둔 동안 차고 가득 차면 한 타를 치며, 나가면 서서히 줄어든다(`stepGauge`).
 * 한 프레임에 최대 한 타이고, 게이지가 0 이 되면 프레임 반복을 멈춘다.
 * 돌려주는 `gauge` 는 화면에 보일 게이지, `bind` 는 치기 영역에 펼쳐서 쓰는 포인터 핸들러.
 */
export function useAutoHit(intervalSeconds: number, onHit: () => void) {
  const [gauge, setGauge] = useState(0)
  const hovering = useRef(false)
  const gaugeRef = useRef(0)
  const frame = useRef<number | null>(null)
  const last = useRef(0)
  // 프레임마다 최신 값을 읽는다: 강화로 간격이 바뀌거나 부모가 다시 그려도 반복을 다시 만들지 않는다
  const interval = useRef(intervalSeconds)
  const hit = useRef(onHit)
  useEffect(() => {
    interval.current = intervalSeconds
    hit.current = onHit
  })

  // 프레임 반복. 읽는 값은 모두 ref 라서 이 함수가 렌더마다 새로 만들어져도(이미 예약된 이전 것도) 같은 값을 본다
  function tick(now: number) {
    const step = stepGauge(
      gaugeRef.current,
      (now - last.current) / 1000,
      hovering.current,
      interval.current,
    )
    last.current = now
    gaugeRef.current = step.gauge
    setGauge(step.gauge)
    if (step.hit) hit.current()
    frame.current = hovering.current || gaugeRef.current > 0 ? requestAnimationFrame(tick) : null
  }

  function start() {
    if (frame.current !== null) return
    last.current = performance.now()
    frame.current = requestAnimationFrame(tick)
  }

  // 사라질 때 반복을 멈춘다
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = null
    },
    [],
  )

  const bind = {
    onPointerEnter: () => {
      hovering.current = true
      start()
    },
    onPointerLeave: () => {
      hovering.current = false
      start() // 게이지가 남아 있으면 줄어드는 반복을 이어 간다
    },
    onPointerCancel: () => {
      hovering.current = false
      start()
    },
  }
  return { gauge, bind }
}
