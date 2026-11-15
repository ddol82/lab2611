import { useRef } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'
import { MOUSE_CLEAR_RADIUS, step, type Particle } from './physics'

const COUNT = 400

export default function CanvasParticles() {
  const particles = useRef<Particle[]>([])
  const mouse = useRef<{ x: number; y: number } | null>(null)

  const { canvasRef, sizeRef } = useCanvas(({ width, height }) => {
    if (particles.current.length === 0) {
      particles.current = Array.from({ length: COUNT }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: 0,
        vy: 0,
        hue: 200 + Math.random() * 120,
      }))
    }
  })

  useAnimationLoop((dt) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { width, height, dpr } = sizeRef.current

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = 'rgba(11, 13, 20, 0.18)' // 잔상
    ctx.fillRect(0, 0, width, height)

    const m = mouse.current
    for (const p of particles.current) {
      step(p, m, width, height, dt, MOUSE_CLEAR_RADIUS)
      ctx.fillStyle = `hsl(${p.hue} 90% 65%)`
      ctx.beginPath()
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  return (
    <canvas
      ref={canvasRef}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        mouse.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
      }}
      onPointerLeave={() => (mouse.current = null)}
    />
  )
}
