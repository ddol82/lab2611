import { useEffect, useRef } from 'react'

export interface CanvasSize {
  /** CSS 픽셀 */
  width: number
  height: number
  dpr: number
}

/**
 * canvas ref + 리사이즈/DPR 처리.
 * 캔버스 내부 해상도를 (CSS 크기 × devicePixelRatio)로 맞춘다.
 * 최신 크기는 sizeRef.current 로 읽는다.
 */
export function useCanvas(onResize?: (size: CanvasSize) => void) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sizeRef = useRef<CanvasSize>({ width: 0, height: 0, dpr: 1 })
  const onResizeRef = useRef(onResize)
  useEffect(() => {
    onResizeRef.current = onResize
  })

  useEffect(() => {
    const canvas = canvasRef.current!
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      canvas.width = Math.max(1, Math.round(rect.width * dpr))
      canvas.height = Math.max(1, Math.round(rect.height * dpr))
      sizeRef.current = { width: rect.width, height: rect.height, dpr }
      onResizeRef.current?.(sizeRef.current)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  return { canvasRef, sizeRef }
}
