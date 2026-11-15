import { useRef, useState } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'
import { COUNT_STEP, MAX_COUNT, MIN_COUNT, resizeParticles } from './population'
import { DEFAULT_PARAMS, step, type Particle, type ParticleParams } from './physics'
import { separateParticles } from './spacing'
import styles from './CanvasParticles.module.css'

/** 화면 크기 안의 아무 자리에 가만히 있는 새 입자 */
function newParticle(width: number, height: number): Particle {
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    vx: 0,
    vy: 0,
    hue: 200 + Math.random() * 120,
  }
}

export default function CanvasParticles() {
  const particles = useRef<Particle[]>([])
  const mouse = useRef<{ x: number; y: number } | null>(null)
  // 프레임마다 읽는 값은 ref 에, 화면에 보이는 값은 state 에 같이 둔다
  const paramsRef = useRef<ParticleParams>({ ...DEFAULT_PARAMS })
  const [params, setParams] = useState<ParticleParams>({ ...DEFAULT_PARAMS })
  const [count, setCount] = useState(MAX_COUNT)
  const [open, setOpen] = useState(true)
  const panelRef = useRef<HTMLDivElement>(null)

  const { canvasRef, sizeRef } = useCanvas(({ width, height }) => {
    if (particles.current.length === 0) {
      particles.current = resizeParticles([], MAX_COUNT, () => newParticle(width, height))
    }
  })

  const changeParams = (next: ParticleParams) => {
    paramsRef.current = next
    setParams(next)
  }

  /** 입자 수를 바꾼다: 줄이면 앞쪽 입자를 그대로 두고, 늘리면 새 입자를 화면 어디엔가 더한다 */
  const changeCount = (next: number) => {
    const { width, height } = sizeRef.current
    particles.current = resizeParticles(particles.current, next, () => newParticle(width, height))
    setCount(particles.current.length)
  }

  const resetAll = () => {
    changeParams({ ...DEFAULT_PARAMS })
    changeCount(MAX_COUNT)
  }

  useAnimationLoop((dt) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { width, height, dpr } = sizeRef.current

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = 'rgba(11, 13, 20, 0.18)' // 잔상
    ctx.fillRect(0, 0, width, height)

    const m = mouse.current
    const current = paramsRef.current
    for (const p of particles.current) step(p, m, width, height, dt, current)
    // 가까운 입자끼리 서로 밀어내서, 마우스를 천천히 움직여도 한 점에 쌓이지 않게 한다
    separateParticles(particles.current, current.spacing, width, height)
    for (const p of particles.current) {
      ctx.fillStyle = `hsl(${p.hue} 90% 65%)`
      ctx.beginPath()
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  return (
    <>
      <canvas
        ref={canvasRef}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          mouse.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
        }}
        onPointerLeave={(e) => {
          // 옵션 패널로 넘어가는 것은 캔버스를 벗어난 게 아니다: 마지막 자리를 두어 값을 바꾸며 볼 수 있게 한다
          if (panelRef.current?.contains(e.relatedTarget as Node | null)) return
          mouse.current = null
        }}
      />
      <div className={styles.controls} ref={panelRef}>
        <button
          type="button"
          className={styles.toggle}
          data-testid="controls-toggle"
          aria-expanded={open}
          aria-controls="particle-controls-body"
          onClick={() => setOpen((value) => !value)}
        >
          <span>옵션</span>
          {!open && (
            <span className={styles.summary} data-testid="controls-summary">
              {count}개 · 둘레 {params.clearRadius}px · 힘 ×{params.pull.toFixed(1)} · 간격{' '}
              {params.spacing}px
            </span>
          )}
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        </button>
        {open && (
          <div id="particle-controls-body" className={styles.body}>
            <label className={styles.slider}>
              <span className={styles.sliderHead}>
                파티클 수
                <span className={styles.value} data-testid="value-count">
                  {count}개
                </span>
              </span>
              <input
                type="range"
                min={MIN_COUNT}
                max={MAX_COUNT}
                step={COUNT_STEP}
                value={count}
                data-testid="slider-count"
                onChange={(e) => changeCount(Number(e.target.value))}
              />
            </label>
            <label className={styles.slider}>
              <span className={styles.sliderHead}>
                마우스 둘레
                <span className={styles.value} data-testid="value-clearRadius">
                  {params.clearRadius === 0 ? '0 (한 점으로 모임)' : `${params.clearRadius}px`}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={80}
                step={1}
                value={params.clearRadius}
                data-testid="slider-clearRadius"
                onChange={(e) => changeParams({ ...params, clearRadius: Number(e.target.value) })}
              />
            </label>
            <label className={styles.slider}>
              <span className={styles.sliderHead}>
                끌어들이는 힘
                <span className={styles.value} data-testid="value-pull">
                  {params.pull === 0 ? '0 (안 끌림)' : `×${params.pull.toFixed(1)}`}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={params.pull}
                data-testid="slider-pull"
                onChange={(e) => changeParams({ ...params, pull: Number(e.target.value) })}
              />
            </label>
            <label className={styles.slider}>
              <span className={styles.sliderHead}>
                입자 간격
                <span className={styles.value} data-testid="value-spacing">
                  {params.spacing === 0 ? '0 (겹쳐도 됨)' : `${params.spacing}px`}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={params.spacing}
                data-testid="slider-spacing"
                onChange={(e) => changeParams({ ...params, spacing: Number(e.target.value) })}
              />
            </label>
            <button
              type="button"
              className={styles.button}
              data-testid="params-reset"
              onClick={resetAll}
            >
              기본값
            </button>
          </div>
        )}
      </div>
    </>
  )
}
