import { useRef, useState, type PointerEvent } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'
import { moveOrb } from '@/experiments/light-shadow-test/collision'
import { approach } from '@/experiments/light-shadow-test/follow'
import {
  MAX_WALLS,
  finishDrag,
  type Point,
  type Segment,
} from '@/experiments/light-shadow-test/geometry'
import {
  LIGHT_RGB,
  createLightLayers,
  drawScene,
  type Drag,
  type LightLayers,
} from '@/experiments/light-shadow-test/render'
import {
  EXTRA_LIGHT_COLORS,
  MAX_EXTRA_LIGHTS,
  addLight,
  pickLight,
  removeLight,
  type ExtraLight,
} from '@/experiments/light-shadow-test/lights'
import { defaultWalls } from '@/experiments/light-shadow-test/walls'
import styles from './LightShadow.module.css'

/** 광원 크기 슬라이더의 최댓값 (px) */
const MAX_LIGHT_SIZE = 60
/** 구체가 이만큼(px) 안 움직였으면 가만히 있는 것으로 보고 다시 그리지 않는다 */
const REDRAW_DISTANCE = 1e-6

/** 마우스를 따라다니는 빛이 직접 그린 벽에 막혀 그림자를 만드는 실험 */
export default function LightShadow() {
  // 그리는 데 쓰는 값은 모두 ref 에 둔다(프레임마다 읽고, 바뀔 때만 다시 그린다)
  const walls = useRef<Segment[]>([])
  // 마우스 위치(목표)와 구체 위치는 따로 둔다. 구체는 목표 쪽으로 가다가 벽에 막힌다
  const target = useRef<Point>({ x: 0, y: 0 })
  const light = useRef<Point>({ x: 0, y: 0 })
  const drag = useRef<Drag | null>(null)
  const lightSizeRef = useRef(0)
  // 마우스를 따라다니는 기본(흰) 광원이 켜져 있는지. 꺼지면 빛은 없고 회색 구체만 따라다닌다
  const whiteOnRef = useRef(true)
  // 마우스를 따라다니는 흰 빛 말고 더 놓은 광원들 (0~5개)
  const extras = useRef<ExtraLight[]>([])
  // 지금 잡고 있는 추가 광원(번호)과, 누른 자리에서 구체 중심까지의 차이
  const grab = useRef<{ index: number; offset: Point } | null>(null)
  const layers = useRef<LightLayers | null>(null)
  // 벽이 바뀔 때마다 오른다. 광원별 빛을 다시 그릴지 가르는 데 쓴다
  const wallsVersion = useRef(0)
  const started = useRef(false)
  const dirty = useRef(true)
  const [lightSize, setLightSize] = useState(0)
  const [wallCount, setWallCount] = useState(0)
  const [lightCount, setLightCount] = useState(0)
  const [whiteOn, setWhiteOn] = useState(true)
  const [controlsOpen, setControlsOpen] = useState(true)

  const setExtras = (next: ExtraLight[]) => {
    extras.current = next
    setLightCount(next.length)
    dirty.current = true
  }

  const setWalls = (next: Segment[]) => {
    walls.current = next
    wallsVersion.current += 1
    setWallCount(next.length)
    dirty.current = true
  }

  const { canvasRef, sizeRef } = useCanvas(({ width, height }) => {
    if (!started.current) {
      started.current = true
      setWalls(defaultWalls({ width, height }))
      target.current = { x: width / 2, y: height / 2 }
      light.current = { x: width / 2, y: height / 2 }
    }
    dirty.current = true
  })

  useAnimationLoop((dt) => {
    const { width: boundsWidth, height: boundsHeight } = sizeRef.current
    if (boundsWidth > 0 && boundsHeight > 0) {
      const bounds = { width: boundsWidth, height: boundsHeight }
      // 마우스 쪽으로 다가가되(처음엔 빠르고 가까울수록 느리게) 벽에 막힌다
      const goal = approach(light.current, target.current, dt)
      const moved = moveOrb(light.current, goal, lightSizeRef.current, walls.current, bounds)
      if (Math.hypot(moved.x - light.current.x, moved.y - light.current.y) > REDRAW_DISTANCE) {
        light.current = moved
        dirty.current = true
      }
      // 추가 광원도 자기 목표 쪽으로 가며 벽과 다른 추가 광원에 막힌다(놓인 자리가 벽이나 다른 광원
      // 위면 밀려난다). 흰 빛과는 서로 막지 않는다
      for (const extra of extras.current) {
        const others = extras.current.filter((e) => e !== extra).map((e) => e.position)
        const next = moveOrb(
          extra.position,
          approach(extra.position, extra.target, dt),
          lightSizeRef.current,
          walls.current,
          bounds,
          others,
        )
        if (Math.hypot(next.x - extra.position.x, next.y - extra.position.y) > REDRAW_DISTANCE) {
          extra.position = next
          dirty.current = true
        }
      }
    }
    if (!dirty.current) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { width, height, dpr } = sizeRef.current
    dirty.current = false
    drawScene({
      ctx,
      layers: (layers.current ??= createLightLayers()),
      width,
      height,
      dpr,
      lights: [
        { position: light.current, rgb: LIGHT_RGB, lit: whiteOnRef.current },
        ...extras.current.map((extra, i) => ({
          position: extra.position,
          rgb: EXTRA_LIGHT_COLORS[i],
          lit: true,
        })),
      ],
      lightSize: lightSizeRef.current,
      walls: walls.current,
      wallsVersion: wallsVersion.current,
      wallsFull: walls.current.length >= MAX_WALLS,
      drag: drag.current,
    })
  })

  const pointOf = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  /** 포인터가 추가 광원 위에 있으면 잡을 수 있다는 `grab` 커서, 아니면 기본 커서(십자) */
  const updateCursor = (canvas: HTMLCanvasElement, point: Point) => {
    canvas.style.cursor =
      pickLight(point, extras.current, lightSizeRef.current) === null ? '' : 'grab'
  }

  const handleMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const point = pointOf(e)
    const grabbed = grab.current
    if (grabbed !== null) {
      // 광원을 잡고 있는 동안은 그 광원만 움직이고, 흰 빛과 벽 그리기는 가만히 둔다
      const extra = extras.current[grabbed.index]
      if (extra !== undefined) {
        extra.target = { x: point.x + grabbed.offset.x, y: point.y + grabbed.offset.y }
        return
      }
      grab.current = null // 잡고 있던 광원이 제거됐다
    }
    updateCursor(e.currentTarget, point)
    target.current = point
    if (drag.current !== null) drag.current = { from: drag.current.from, to: point }
    dirty.current = true
  }

  const handleDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // 캡처를 못 해도 캔버스 안에서의 드래그는 된다
    }
    const point = pointOf(e)
    const index = pickLight(point, extras.current, lightSizeRef.current)
    if (index !== null) {
      // 광원 위에서 누르면 그 광원을 잡는다(벽은 시작하지 않는다). 누른 자리와 구체 중심의 차이를 기억해서 튀지 않게 한다
      const { position } = extras.current[index]
      grab.current = { index, offset: { x: position.x - point.x, y: position.y - point.y } }
      e.currentTarget.style.cursor = 'grabbing'
      return
    }
    drag.current = { from: point, to: point }
    target.current = point
    dirty.current = true
  }

  const handleUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (grab.current !== null) {
      grab.current = null
      updateCursor(e.currentTarget, pointOf(e))
      return
    }
    const current = drag.current
    if (current === null) return
    drag.current = null
    setWalls(finishDrag(walls.current, current.from, pointOf(e)))
  }

  const handleCancel = (e: PointerEvent<HTMLCanvasElement>) => {
    grab.current = null
    e.currentTarget.style.cursor = ''
    drag.current = null
    dirty.current = true
  }

  const changeLightSize = (size: number) => {
    lightSizeRef.current = size
    setLightSize(size)
    dirty.current = true
  }

  const toggleWhite = (on: boolean) => {
    whiteOnRef.current = on
    setWhiteOn(on)
    dirty.current = true
  }

  const addExtra = () => setExtras(addLight(extras.current, sizeRef.current))
  const removeExtra = () => setExtras(removeLight(extras.current))

  const clearWalls = () => setWalls([])

  const resetWalls = () => {
    const { width, height } = sizeRef.current
    setWalls(defaultWalls({ width, height }))
  }

  return (
    <>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        data-testid="light-canvas"
        onPointerMove={handleMove}
        onPointerDown={handleDown}
        onPointerUp={handleUp}
        onPointerCancel={handleCancel}
      />
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.toggle}
          data-testid="controls-toggle"
          aria-expanded={controlsOpen}
          aria-controls="light-controls-body"
          onClick={() => setControlsOpen((open) => !open)}
        >
          <span>옵션</span>
          {!controlsOpen && (
            <span className={styles.summary} data-testid="controls-summary">
              벽 {wallCount}/{MAX_WALLS} · 광원 {lightCount}/{MAX_EXTRA_LIGHTS}
            </span>
          )}
          <span aria-hidden="true">{controlsOpen ? '▾' : '▸'}</span>
        </button>
        {controlsOpen && (
          <div id="light-controls-body" className={styles.body}>
            <label className={styles.slider}>
              광원 크기
              <input
                type="range"
                min={0}
                max={MAX_LIGHT_SIZE}
                value={lightSize}
                data-testid="light-size"
                onChange={(e) => changeLightSize(Number(e.target.value))}
              />
              <span className={styles.value} data-testid="light-size-text">
                {lightSize === 0 ? '0 (각진 그림자)' : `${lightSize}px (번지는 그림자)`}
              </span>
            </label>
            <p
              className={wallCount >= MAX_WALLS ? styles.countFull : styles.count}
              data-testid="wall-count"
            >
              벽 {wallCount} / {MAX_WALLS}
              {wallCount >= MAX_WALLS && ' (가득 참)'}
            </p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={whiteOn}
                data-testid="white-toggle"
                onChange={(e) => toggleWhite(e.target.checked)}
              />
              기본 광원 (마우스 따라가기)
            </label>
            <div className={styles.countRow}>
              <p className={styles.count} data-testid="light-count">
                광원 {lightCount} / {MAX_EXTRA_LIGHTS}
              </p>
              <div className={styles.steppers}>
                <button
                  type="button"
                  className={styles.step}
                  data-testid="light-remove"
                  aria-label="광원 제거"
                  disabled={lightCount <= 0}
                  onClick={removeExtra}
                >
                  −
                </button>
                <button
                  type="button"
                  className={styles.step}
                  data-testid="light-add"
                  aria-label="광원 추가"
                  disabled={lightCount >= MAX_EXTRA_LIGHTS}
                  onClick={addExtra}
                >
                  +
                </button>
              </div>
            </div>
            <div className={styles.buttons}>
              <button
                type="button"
                className={styles.button}
                data-testid="walls-clear"
                onClick={clearWalls}
              >
                벽 모두 지우기
              </button>
              <button
                type="button"
                className={styles.button}
                data-testid="walls-reset"
                onClick={resetWalls}
              >
                기본 벽으로
              </button>
            </div>
            <p className={styles.hint}>
              드래그로 벽을 그리고, 벽을 클릭하면 지워요. 색 광원은 끌어서 옮겨요.
            </p>
          </div>
        )}
      </div>
    </>
  )
}
