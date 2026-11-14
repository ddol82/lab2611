import { WALL_HALF_THICKNESS, orbRadius } from '@/experiments/light-shadow/collision'
import type { Point, Segment } from '@/experiments/light-shadow/geometry'
import { lightSamples, visibilityPolygon } from '@/experiments/light-shadow/visibility'

/** 빛이 하나도 안 닿는 곳에 남는 밝기 */
const AMBIENT = 'rgb(14, 16, 26)'
/** 빛의 색 (r, g, b) */
const LIGHT_RGB = '255, 236, 200'
/** 광원에서 반지름의 35% 떨어진 곳의 빛 색(약 55%) */
const LIGHT_MID_RGB = '140, 130, 110'
/** 바닥 색과 격자 */
const FLOOR = 'rgb(180, 184, 204)'
const GRID_COLOR = 'rgba(70, 78, 110, 0.35)'
const GRID_SIZE = 40
const WALL_COLOR = 'rgba(190, 198, 230, 0.6)'
const WALL_WIDTH = WALL_HALF_THICKNESS * 2
const DRAG_COLOR = 'rgba(124, 156, 255, 0.95)'
/** 벽이 가득 차서 새 벽이 안 만들어질 때의 미리보기 색 */
const DRAG_FULL_COLOR = 'rgba(255, 110, 110, 0.95)'

/**
 * 빛 작업용 캔버스의 해상도 비율(화면 캔버스 대비). 광원에 크기가 있으면 그림자 경계가 어차피 부드러워서
 * 절반 해상도로 만들어 51개 다각형을 채우는 비용을 4분의 1로 줄인다. 점광원은 경계가 또렷해야 하니 그대로 둔다.
 */
export function lightLayerScale(lightSize: number): number {
  return lightSize > 0 ? 0.5 : 1
}

export interface Drag {
  from: Point
  to: Point
}

export interface Scene {
  ctx: CanvasRenderingContext2D
  /** 빛의 세기를 더해 쌓는 작업용 캔버스. 크기는 `ctx.canvas` 와 같다 */
  lightLayer: HTMLCanvasElement
  /** CSS 픽셀 */
  width: number
  height: number
  dpr: number
  light: Point
  /** 광원 크기(반지름, px). 0 이면 점광원이라 각진 그림자 */
  lightSize: number
  walls: readonly Segment[]
  /** 벽이 가득 차서 지금 그리는 벽이 만들어지지 않는 상태 */
  wallsFull: boolean
  drag: Drag | null
}

function tracePolygon(ctx: CanvasRenderingContext2D, polygon: readonly Point[]) {
  ctx.beginPath()
  polygon.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  ctx.closePath()
}

function strokeSegment(ctx: CanvasRenderingContext2D, s: Segment) {
  ctx.beginPath()
  ctx.moveTo(s.a.x, s.a.y)
  ctx.lineTo(s.b.x, s.b.y)
  ctx.stroke()
}

/**
 * 빛이 닿은 정도를 `lightLayer` 에 만든다.
 * 1) 광원(크기가 있으면 원판 위 여러 점)에서 보이는 영역마다 같은 정수 밝기를 더한다. 광원 점이 51개면 점마다 5 를 더해
 *    다 보이는 곳이 255 가 되고 일부에서만 보이는 곳은 반그림자가 된다. 기울기나 소수 알파를 쓰지 않으므로 반올림 오차가 쌓이지 않는다
 *    (기울기를 여러 번 겹치면 화면 좌표마다 같은 디더링 오차가 쌓여 체크 무늬가 생긴다).
 * 2) 광원에서 멀수록 어두워지는 기울기를 한 번만 곱한다.
 * 3) 빛이 하나도 안 닿는 곳에도 남는 밝기를 더한다.
 */
function paintLight(scene: Scene, radius: number) {
  const { lightLayer, width, height, light, lightSize, walls } = scene
  const lctx = lightLayer.getContext('2d')!
  const k = lightLayer.width / width // 작업용 캔버스의 픽셀 ÷ CSS 픽셀
  lctx.setTransform(k, 0, 0, k, 0, 0)
  lctx.globalAlpha = 1
  lctx.globalCompositeOperation = 'source-over'
  lctx.fillStyle = '#000'
  lctx.fillRect(0, 0, width, height)

  const sources = lightSize > 0 ? lightSamples(light, lightSize) : [light]
  const step = Math.round(255 / sources.length)
  lctx.globalCompositeOperation = 'lighter'
  lctx.fillStyle = `rgb(${step}, ${step}, ${step})`
  for (const source of sources) {
    const polygon = visibilityPolygon(source, walls, { width, height })
    if (polygon.length < 3) continue
    tracePolygon(lctx, polygon)
    lctx.fill()
  }

  lctx.globalCompositeOperation = 'multiply'
  const falloff = lctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, radius)
  falloff.addColorStop(0, `rgb(${LIGHT_RGB})`)
  falloff.addColorStop(0.35, `rgb(${LIGHT_MID_RGB})`)
  falloff.addColorStop(1, 'rgb(0, 0, 0)')
  lctx.fillStyle = falloff
  lctx.fillRect(0, 0, width, height)

  lctx.globalCompositeOperation = 'lighter'
  lctx.fillStyle = AMBIENT
  lctx.fillRect(0, 0, width, height)
  lctx.globalCompositeOperation = 'source-over'
}

/** 한 장면을 그린다: 바닥 → (빛으로 곱해 밝기를 입힘) → 벽 → 그리는 중인 벽 → 빛나는 구체 */
export function drawScene(scene: Scene) {
  const { ctx, lightLayer, width, height, dpr, light, lightSize, walls, wallsFull, drag } = scene
  const radius = 0.45 * Math.hypot(width, height)
  paintLight(scene, radius)

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = FLOOR
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = GRID_COLOR
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = GRID_SIZE; x < width; x += GRID_SIZE) {
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, height)
  }
  for (let y = GRID_SIZE; y < height; y += GRID_SIZE) {
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(width, y + 0.5)
  }
  ctx.stroke()

  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(lightLayer, 0, 0, width, height)
  ctx.globalCompositeOperation = 'source-over'

  ctx.lineCap = 'round'
  ctx.strokeStyle = WALL_COLOR
  ctx.lineWidth = WALL_WIDTH
  for (const wall of walls) strokeSegment(ctx, wall)

  if (drag !== null) {
    ctx.save()
    ctx.setLineDash([6, 6])
    ctx.strokeStyle = wallsFull ? DRAG_FULL_COLOR : DRAG_COLOR
    ctx.lineWidth = 2
    strokeSegment(ctx, { a: drag.from, b: drag.to })
    ctx.restore()
  }

  const orb = orbRadius(lightSize)
  const reach = orb * 1.6
  ctx.globalCompositeOperation = 'lighter'
  const glow = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, reach)
  glow.addColorStop(0, 'rgba(255, 252, 240, 1)')
  glow.addColorStop(1 / 1.6, 'rgba(255, 245, 220, 0.9)')
  glow.addColorStop(1, `rgba(${LIGHT_RGB}, 0)`)
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(light.x, light.y, reach, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalCompositeOperation = 'source-over'
}
