import { useRef, useState, type PointerEvent } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'
import { moveOrb } from '@/experiments/light-shadow/collision'
import { approach } from '@/experiments/light-shadow/follow'
import {
  MAX_WALLS,
  finishDrag,
  type Point,
  type Segment,
} from '@/experiments/light-shadow/geometry'
import { drawScene, lightLayerScale, type Drag } from '@/experiments/light-shadow/render'
import { defaultWalls } from '@/experiments/light-shadow/walls'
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
  const lightLayer = useRef<HTMLCanvasElement | null>(null)
  const started = useRef(false)
  const dirty = useRef(true)
  const [lightSize, setLightSize] = useState(0)
  const [wallCount, setWallCount] = useState(0)

  const setWalls = (next: Segment[]) => {
    walls.current = next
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
      // 마우스 쪽으로 다가가되(처음엔 빠르고 가까울수록 느리게) 벽에 막힌다
      const goal = approach(light.current, target.current, dt)
      const moved = moveOrb(light.current, goal, lightSizeRef.current, walls.current, {
        width: boundsWidth,
        height: boundsHeight,
      })
      if (Math.hypot(moved.x - light.current.x, moved.y - light.current.y) > REDRAW_DISTANCE) {
        light.current = moved
        dirty.current = true
      }
    }
    if (!dirty.current) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { width, height, dpr } = sizeRef.current
    const layer = (lightLayer.current ??= document.createElement('canvas'))
    const scale = lightLayerScale(lightSizeRef.current)
    const layerWidth = Math.max(1, Math.round(canvas.width * scale))
    const layerHeight = Math.max(1, Math.round(canvas.height * scale))
    if (layer.width !== layerWidth || layer.height !== layerHeight) {
      layer.width = layerWidth
      layer.height = layerHeight
    }
    dirty.current = false
    drawScene({
      ctx,
      lightLayer: layer,
      width,
      height,
      dpr,
      light: light.current,
      lightSize: lightSizeRef.current,
      walls: walls.current,
      wallsFull: walls.current.length >= MAX_WALLS,
      drag: drag.current,
    })
  })

  const pointOf = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const handleMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const point = pointOf(e)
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
    drag.current = { from: point, to: point }
    target.current = point
    dirty.current = true
  }

  const handleUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const current = drag.current
    if (current === null) return
    drag.current = null
    setWalls(finishDrag(walls.current, current.from, pointOf(e)))
  }

  const handleCancel = () => {
    drag.current = null
    dirty.current = true
  }

  const changeLightSize = (size: number) => {
    lightSizeRef.current = size
    setLightSize(size)
    dirty.current = true
  }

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
        <p className={styles.hint}>드래그로 벽을 그리고, 벽을 클릭하면 지워요.</p>
      </div>
    </>
  )
}
