import { useRef, useState } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'
import { COUNT_STEP, MAX_COUNT, MIN_COUNT, resizeParticles } from './population'
import { DEFAULT_PARAMS, step, type Particle, type ParticleParams } from './physics'
import { separateParticles } from './spacing'
import { HUE_BUCKETS, TRAIL_LENGTH, bucketHue, hueBucket, pushPoint, trailAlpha } from './trail'
import styles from './CanvasParticles.module.css'

/** 색 칸마다 그릴 색 */
const BUCKET_COLORS = Array.from(
  { length: HUE_BUCKETS },
  (_, bucket) => `hsl(${bucketHue(bucket)} 90% 65%)`,
)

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
    // 반투명한 바탕색으로 덮어 서서히 지우면 8비트 반올림 때문에 입자가 지나간 길이 희미하게 영영 남는다.
    // 매 프레임 완전히 지우고, 입자마다 지난 자리를 기록해 꼬리를 직접 그린다(꼬리 길이가 지나면 정확히 사라짐)
    ctx.clearRect(0, 0, width, height)

    const m = mouse.current
    const current = paramsRef.current
    for (const p of particles.current) step(p, m, width, height, dt, current)
    // 가까운 입자끼리 서로 밀어내서, 마우스를 천천히 움직여도 한 점에 쌓이지 않게 한다
    separateParticles(particles.current, current.spacing, width, height)
    // 입자를 색 칸별로 나눈다: 같은 칸의 입자들은 한 번에 그린다
    const groups: Particle[][] = Array.from({ length: HUE_BUCKETS }, () => [])
    for (const p of particles.current) {
      pushPoint((p.trail ??= []), p.x, p.y)
      groups[hueBucket(p.hue)].push(p)
    }
    // 꼬리: 지난 자리마다 작은 네모를 찍되, 오래된 자리일수록(age) 흐리게. 그 자리에 계속 있던(안 움직인) 자리는 건너뛴다.
    // 네모 하나하나를 fillRect 로 찍는다(여러 개를 한 경로로 묶어 채우면 화면 전체를 훑어서 훨씬 느리다)
    for (let age = TRAIL_LENGTH; age >= 1; age--) {
      ctx.globalAlpha = trailAlpha(age) * 0.7
      groups.forEach((group, bucket) => {
        ctx.fillStyle = BUCKET_COLORS[bucket]
        for (const p of group) {
          const trail = p.trail!
          const last = trail.length / 2 - 1
          if (age > last) continue
          const x = trail[(last - age) * 2]
          const y = trail[(last - age) * 2 + 1]
          const nx = trail[(last - age + 1) * 2]
          const ny = trail[(last - age + 1) * 2 + 1]
          if (Math.abs(x - nx) < 0.2 && Math.abs(y - ny) < 0.2) continue
          ctx.fillRect(x - 1.5, y - 1.5, 3, 3)
        }
      })
    }
    ctx.globalAlpha = 1
    groups.forEach((group, bucket) => {
      ctx.fillStyle = BUCKET_COLORS[bucket]
      ctx.beginPath()
      for (const p of group) {
        ctx.moveTo(p.x + 1.8, p.y)
        ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2)
      }
      ctx.fill()
    })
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
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
          {!open && (
            // 접었을 때: 옵션 아래에 두 줄로 — 첫 줄은 개수·둘레, 둘째 줄은 힘·간격
            <span className={styles.summary} data-testid="controls-summary">
              <span className={styles.summaryLine} data-testid="summary-line-1">
                {count}개 · 둘레 {params.clearRadius}px
              </span>
              <span className={styles.summaryLine} data-testid="summary-line-2">
                힘 ×{params.pull.toFixed(1)} · 간격 {params.spacing}px
              </span>
            </span>
          )}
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
