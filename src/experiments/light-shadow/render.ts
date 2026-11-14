import { WALL_HALF_THICKNESS, orbRadius } from '@/experiments/light-shadow/collision'
import {
  dragSegments,
  type DrawShape,
  type Point,
  type Segment,
} from '@/experiments/light-shadow/geometry'
import { lightSamples, visibilityPolygon } from '@/experiments/light-shadow/visibility'

/** 빛이 하나도 안 닿는 곳에 남는 밝기 */
export const AMBIENT = 'rgb(14, 16, 26)'
/** 마우스를 따라다니는 흰 빛의 색 (r, g, b) */
export const LIGHT_RGB = '255, 236, 200'
/** 광원에서 반지름의 35% 떨어진 곳의 빛 밝기(약 55%) */
export const MID_BRIGHTNESS = 0.55
/** 바닥 색과 격자 */
export const FLOOR = 'rgb(180, 184, 204)'
export const GRID_COLOR = 'rgba(70, 78, 110, 0.35)'
export const GRID_SIZE = 40
export const WALL_COLOR = 'rgba(190, 198, 230, 0.6)'
export const WALL_WIDTH = WALL_HALF_THICKNESS * 2
export const DRAG_COLOR = 'rgba(124, 156, 255, 0.95)'
/** 벽이 가득 차서 새 벽이 안 만들어질 때의 미리보기 색 */
export const DRAG_FULL_COLOR = 'rgba(255, 110, 110, 0.95)'

/**
 * 빛 작업용 캔버스의 해상도 비율(화면 캔버스 대비). 광원에 크기가 있으면 그림자 경계가 어차피 부드러워서
 * 절반 해상도로 만들어 51개 다각형을 채우는 비용을 4분의 1로 줄인다. 점광원은 경계가 또렷해야 하니 그대로 둔다.
 */
export function lightLayerScale(lightSize: number): number {
  return lightSize > 0 ? 0.5 : 1
}

/** 끌고 있는 중인 모양: 시작점, 지금 위치, 선인지 사각형인지 */
export interface Drag {
  from: Point
  to: Point
  shape: DrawShape
}

/** 광원 하나: 위치와 빛의 색 `'r, g, b'`. 꺼져 있으면(`lit` 이 false) 빛을 내지 않고 구체만 회색으로 보인다 */
export interface LightSource {
  position: Point
  rgb: string
  lit: boolean
}

/** 꺼진 광원의 구체 색 (빛을 내지 않는 회색)과 테두리 */
export const OFF_ORB_FILL = 'rgb(122, 126, 138)'
export const OFF_ORB_STROKE = 'rgba(20, 22, 30, 0.6)'

/**
 * 빛 작업용 캔버스들. `each[i]` 는 i 번째 광원이 만드는 빛(그림자와 거리에 따른 어두워짐), `composite` 는 그것들과 남는 밝기를 합친 것.
 * `keys[i]` 는 `each[i]` 를 마지막으로 그릴 때의 입력이라서, 같으면 다시 그리지 않는다.
 */
export interface LightLayers {
  composite: HTMLCanvasElement
  each: HTMLCanvasElement[]
  keys: string[]
}

export function createLightLayers(): LightLayers {
  return { composite: document.createElement('canvas'), each: [], keys: [] }
}

export interface Scene {
  ctx: CanvasRenderingContext2D
  layers: LightLayers
  /** CSS 픽셀 */
  width: number
  height: number
  dpr: number
  /** 광원들. 0 번이 마우스를 따라다니는 흰 빛 */
  lights: readonly LightSource[]
  /** 광원 크기(반지름, px). 0 이면 점광원이라 각진 그림자. 모든 광원이 같이 쓴다 */
  lightSize: number
  walls: readonly Segment[]
  /** 벽이 바뀔 때마다 오르는 번호. 광원별 빛을 다시 그릴지 가르는 데 쓴다 */
  wallsVersion: number
  /** 벽 칸이 모자라서 지금 끌고 있는 모양이 만들어지지 않는 상태 (미리보기를 빨갛게 보인다) */
  dragBlocked: boolean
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

/** `'r, g, b'` 를 반지름의 35% 떨어진 곳에서의 색(`MID_BRIGHTNESS` 배)으로 */
export function midColor(rgb: string): string {
  return rgb
    .split(', ')
    .map((v) => Math.round(Number(v) * MID_BRIGHTNESS))
    .join(', ')
}

/**
 * 한 광원이 만드는 빛을 `layer` 에 그린다.
 * 1) 광원(크기가 있으면 원판 위 여러 점)에서 보이는 영역마다 같은 정수 밝기를 더한다. 광원 점이 51개면 점마다 5 를 더해
 *    다 보이는 곳이 255 가 되고 일부에서만 보이는 곳은 반그림자가 된다. 기울기나 소수 알파를 쓰지 않으므로 반올림 오차가 쌓이지 않는다
 *    (기울기를 여러 번 겹치면 화면 좌표마다 같은 디더링 오차가 쌓여 체크 무늬가 생긴다).
 * 2) 광원에서 멀수록 어두워지는 기울기를 광원의 색으로 한 번만 곱한다.
 */
function paintLight(layer: HTMLCanvasElement, light: LightSource, scene: Scene, radius: number) {
  const { width, height, lightSize, walls } = scene
  const { position, rgb } = light
  const lctx = layer.getContext('2d')!
  const k = layer.width / width // 작업용 캔버스의 픽셀 ÷ CSS 픽셀
  lctx.setTransform(k, 0, 0, k, 0, 0)
  lctx.globalAlpha = 1
  lctx.globalCompositeOperation = 'source-over'
  lctx.fillStyle = '#000'
  lctx.fillRect(0, 0, width, height)

  const sources = lightSize > 0 ? lightSamples(position, lightSize) : [position]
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
  const falloff = lctx.createRadialGradient(
    position.x,
    position.y,
    0,
    position.x,
    position.y,
    radius,
  )
  falloff.addColorStop(0, `rgb(${rgb})`)
  falloff.addColorStop(0.35, `rgb(${midColor(rgb)})`)
  falloff.addColorStop(1, 'rgb(0, 0, 0)')
  lctx.fillStyle = falloff
  lctx.fillRect(0, 0, width, height)
  lctx.globalCompositeOperation = 'source-over'
}

/** 작업용 캔버스의 크기를 맞춘다. 크기가 바뀌면 내용이 지워진다 */
function sizeLayer(layer: HTMLCanvasElement, w: number, h: number) {
  if (layer.width !== w || layer.height !== h) {
    layer.width = w
    layer.height = h
  }
}

/**
 * 모든 광원의 빛을 합쳐 `layers.composite` 에 만든다. 광원마다 빛 레이어를 따로 두고 입력(위치·색·광원 크기·벽·화면 크기)이
 * 지난번과 같으면 다시 그리지 않는다. 합치기: 검은 바탕에 광원별 빛을 더하고(최대 밝기를 넘으면 가둠),
 * 빛이 하나도 안 닿는 곳에도 남는 밝기를 더한다.
 */
function paintLights(scene: Scene, radius: number) {
  const { ctx, layers, width, height, lights, lightSize, wallsVersion } = scene
  const scale = lightLayerScale(lightSize)
  const layerWidth = Math.max(1, Math.round(ctx.canvas.width * scale))
  const layerHeight = Math.max(1, Math.round(ctx.canvas.height * scale))

  layers.each.length = lights.length
  layers.keys.length = lights.length
  lights.forEach((light, i) => {
    if (!light.lit) {
      // 꺼진 광원은 빛을 안 그린다. 켤 때 다시 그리도록 키를 비워 둔다
      layers.keys[i] = 'off'
      return
    }
    const layer = (layers.each[i] ??= document.createElement('canvas'))
    sizeLayer(layer, layerWidth, layerHeight)
    const key = [
      light.position.x,
      light.position.y,
      light.rgb,
      lightSize,
      wallsVersion,
      layerWidth,
      layerHeight,
      width,
      height,
    ].join('|')
    if (layers.keys[i] === key) return
    paintLight(layer, light, scene, radius)
    layers.keys[i] = key
  })

  const { composite } = layers
  sizeLayer(composite, layerWidth, layerHeight)
  const cctx = composite.getContext('2d')!
  const k = composite.width / width
  cctx.setTransform(k, 0, 0, k, 0, 0)
  cctx.globalAlpha = 1
  cctx.globalCompositeOperation = 'source-over'
  cctx.fillStyle = '#000'
  cctx.fillRect(0, 0, width, height)
  cctx.globalCompositeOperation = 'lighter'
  cctx.setTransform(1, 0, 0, 1, 0, 0)
  lights.forEach((light, i) => {
    if (light.lit) cctx.drawImage(layers.each[i], 0, 0)
  })
  cctx.setTransform(k, 0, 0, k, 0, 0)
  cctx.fillStyle = AMBIENT
  cctx.fillRect(0, 0, width, height)
  cctx.globalCompositeOperation = 'source-over'
}

/** 한 장면을 그린다: 바닥 → (빛으로 곱해 밝기를 입힘) → 벽 → 그리는 중인 벽 → 빛나는 구체 */
export function drawScene(scene: Scene) {
  const { ctx, layers, width, height, dpr, lights, lightSize, walls, dragBlocked, drag } = scene
  const radius = 0.45 * Math.hypot(width, height)
  paintLights(scene, radius)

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
  ctx.drawImage(layers.composite, 0, 0, width, height)
  ctx.globalCompositeOperation = 'source-over'

  ctx.lineCap = 'round'
  ctx.strokeStyle = WALL_COLOR
  ctx.lineWidth = WALL_WIDTH
  for (const wall of walls) strokeSegment(ctx, wall)

  if (drag !== null) {
    ctx.save()
    ctx.setLineDash([6, 6])
    ctx.strokeStyle = dragBlocked ? DRAG_FULL_COLOR : DRAG_COLOR
    ctx.lineWidth = 2
    for (const side of dragSegments(drag.shape, drag.from, drag.to)) strokeSegment(ctx, side)
    ctx.restore()
  }

  const orb = orbRadius(lightSize)
  const reach = orb * 1.6
  ctx.globalCompositeOperation = 'lighter'
  lights.forEach(({ position, rgb, lit }, i) => {
    if (!lit) return
    // 흰 빛(0 번)은 따뜻한 흰색 심지, 나머지는 하얀 심지에 자기 색
    const glow = ctx.createRadialGradient(position.x, position.y, 0, position.x, position.y, reach)
    glow.addColorStop(0, i === 0 ? 'rgba(255, 252, 240, 1)' : 'rgba(255, 255, 255, 1)')
    glow.addColorStop(1 / 1.6, i === 0 ? 'rgba(255, 245, 220, 0.9)' : `rgba(${rgb}, 0.9)`)
    glow.addColorStop(1, `rgba(${rgb}, 0)`)
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(position.x, position.y, reach, 0, Math.PI * 2)
    ctx.fill()
  })
  // 꺼진 광원: 빛을 내지 않는 회색 구체
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = OFF_ORB_FILL
  ctx.strokeStyle = OFF_ORB_STROKE
  ctx.lineWidth = 1.5
  for (const { position, lit } of lights) {
    if (lit) continue
    ctx.beginPath()
    ctx.arc(position.x, position.y, orb, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}
