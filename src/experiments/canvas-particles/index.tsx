import { useRef } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  hue: number
}

const COUNT = 400

// 입자 하나를 dt 만큼 진행시킨다. (React 밖의 일반 함수라 상태를 직접 갱신해도 된다)
function step(
  p: Particle,
  m: { x: number; y: number } | null,
  width: number,
  height: number,
  dt: number,
) {
  if (m) {
    const dx = m.x - p.x
    const dy = m.y - p.y
    const d = Math.hypot(dx, dy) + 20
    const f = 40000 / (d * d)
    p.vx += (dx / d) * f * dt * 60
    p.vy += (dy / d) * f * dt * 60
  }
  p.vx *= 0.96
  p.vy *= 0.96
  p.x += p.vx * dt * 60
  p.y += p.vy * dt * 60
  // 화면 가장자리 반사
  if (p.x < 0 || p.x > width) p.vx *= -1
  if (p.y < 0 || p.y > height) p.vy *= -1
  p.x = Math.min(Math.max(p.x, 0), width)
  p.y = Math.min(Math.max(p.y, 0), height)
}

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
      step(p, m, width, height, dt)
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
