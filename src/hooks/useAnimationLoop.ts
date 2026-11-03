import { useEffect, useRef } from 'react'

/**
 * requestAnimationFrame 루프. 언마운트 시 자동 정리된다.
 * @param tick dt: 직전 프레임과의 간격(초, 최대 0.1), time: 루프 시작 후 경과 시간(초)
 */
export function useAnimationLoop(tick: (dt: number, time: number) => void) {
  const tickRef = useRef(tick)
  useEffect(() => {
    tickRef.current = tick
  })

  useEffect(() => {
    const start = performance.now()
    let last = start
    let id = requestAnimationFrame(function frame(now) {
      const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1)
      last = now
      tickRef.current(dt, (now - start) / 1000)
      id = requestAnimationFrame(frame)
    })
    return () => cancelAnimationFrame(id)
  }, [])
}
