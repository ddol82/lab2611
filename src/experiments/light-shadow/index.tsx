import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'
import { moveOrb, nudgeAway } from '@/experiments/light-shadow/collision'
import { approach, targetAfterMove } from '@/experiments/light-shadow/follow'
import {
  MAX_WALLS,
  canDraw,
  eraseAt,
  finishDraw,
  snapToWalls,
  type DrawShape,
  type Point,
  type Segment,
} from '@/experiments/light-shadow/geometry'
import {
  LIGHT_RGB,
  createLightLayers,
  drawScene,
  type Drag,
  type LightLayers,
} from '@/experiments/light-shadow/render'
import {
  EXTRA_LIGHT_COLORS,
  MAX_EXTRA_LIGHTS,
  addLight,
  escapeLights,
  pickLight,
  removeLight,
  type ExtraLight,
} from '@/experiments/light-shadow/lights'
import { defaultWalls } from '@/experiments/light-shadow/walls'
import { benchLightPosition, compareImages, summarize, type FrameStats } from './bench'
import { createGlRenderer, type GlRenderer } from './gl-renderer'
import styles from './LightShadowGl.module.css'

type RendererName = 'canvas2d' | 'webgl'
/** 벽 팔레트의 도구: 삭제(누른 자리의 벽을 지움), 선, 사각형 */
type Tool = 'erase' | DrawShape

const TOOL_LABEL: Record<Tool, string> = { erase: '삭제', line: '선', rect: '사각형' }
const TOOLS: readonly Tool[] = ['erase', 'line', 'rect']

const RENDERER_LABEL: Record<RendererName, string> = { canvas2d: 'Canvas 2D', webgl: 'WebGL' }
/** 벤치마크: 한 renderer 당 최대 프레임 수와, 잰 시간의 합이 넘으면 멈추는 한도 (ms) */
const BENCH_MAX_FRAMES = 60
const BENCH_MAX_TOTAL_MS = 3000
/** 화면 비교에서 이 값(0~255)을 넘게 다른 채널이 있으면 "크게 다른 픽셀" */
const COMPARE_THRESHOLD = 16
/** 화면 비교를 켜 두었을 때 다시 재는 간격 (ms) */
const COMPARE_INTERVAL_MS = 3000
/** 실시간 수치를 화면에 올리는 간격 (초) */
const PERF_INTERVAL = 0.5
/** 그리기 시간 이동 평균에 쓰는 최근 프레임 수 */
const PERF_WINDOW = 30

interface Perf {
  drawMs: number | null
  fps: number
  gpuMs: number | null
}

interface BenchResult {
  scene: string
  rows: { renderer: RendererName; stats: FrameStats | null }[]
}

/** 작은 버튼 안의 선 아이콘(SVG)에 공통으로 쓰는 속성 */
const ICON_PROPS = {
  viewBox: '0 0 24 24',
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

/** 팔레트 도구별 아이콘 */
function ToolIcon({ tool }: { tool: Tool }) {
  return (
    <svg {...ICON_PROPS}>
      {tool === 'erase' && (
        <>
          <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
          <path d="M22 21H7" />
          <path d="m5 11 9 9" />
        </>
      )}
      {tool === 'line' && <path d="M5 19 19 5" />}
      {tool === 'rect' && <rect x="4" y="5" width="16" height="14" rx="1" />}
    </svg>
  )
}

/** 다음 프레임까지 기다린다. 화면이 안 보이는 등으로 프레임이 안 오면 50ms 뒤에 넘어간다 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 50)
    requestAnimationFrame(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}

/** 광원 크기 슬라이더의 최댓값 (px) */
const MAX_LIGHT_SIZE = 60
/** 구체가 이만큼(px) 안 움직였으면 가만히 있는 것으로 보고 다시 그리지 않는다 */
const REDRAW_DISTANCE = 1e-6

/** 같은 빛과 그림자를 Canvas 2D 와 WebGL 로 그려 전환하며 성능을 비교하는 실험 */
export default function LightShadowGl() {
  // 그리는 데 쓰는 값은 모두 ref 에 둔다(프레임마다 읽고, 바뀔 때만 다시 그린다)
  const walls = useRef<Segment[]>([])
  // 마우스 위치(목표)와 구체 위치는 따로 둔다. 구체는 목표 쪽으로 가다가 벽에 막힌다
  const target = useRef<Point>({ x: 0, y: 0 })
  const light = useRef<Point>({ x: 0, y: 0 })
  const drag = useRef<Drag | null>(null)
  // 삭제 도구로 누르고 있는 동안 true. 누른 채 지나가는 벽도 지운다
  const erasing = useRef(false)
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
  // 캔버스 크기(CSS px). 벽이 바뀔 때 광원이 막혔는지 보는 데 쓴다
  const boundsRef = useRef({ width: 0, height: 0 })
  const started = useRef(false)
  const dirty = useRef(true)
  const [lightSize, setLightSize] = useState(0)
  const [wallCount, setWallCount] = useState(0)
  const [lightCount, setLightCount] = useState(0)
  const [whiteOn, setWhiteOn] = useState(true)
  const [controlsOpen, setControlsOpen] = useState(true)
  const [tool, setTool] = useState<Tool>('line')
  // 벽을 그리기 시작하거나 끝내는 점을 가까운 기존 벽(끝점, 없으면 몸통)에 붙이는지. 기본은 켬: 1px 만 떨어져도 그 틈으로 빛이 샌다
  const [snapOn, setSnapOn] = useState(true)
  const snapOnRef = useRef(true)
  // 벽 전체 지우기·기본 벽으로는 실수로 누르기 쉬워서, 평소엔 [초기화] 버튼 하나만 보이고 눌러야 펼쳐진다
  const [resetOpen, setResetOpen] = useState(false)
  // 지금 그리는 renderer. 상태와 같은 값을 ref 에도 둔다(프레임 루프가 읽는다)
  const [renderer, setRenderer] = useState<RendererName>('webgl')
  const rendererRef = useRef<RendererName>('webgl')
  const glRef = useRef<GlRenderer | null>(null)
  const [glReady, setGlReady] = useState(false)
  const [timerSupported, setTimerSupported] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // 벤치마크가 도는 동안은 입력과 일반 그리기를 멈춘다
  const benchRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [perf, setPerf] = useState<Perf>({ drawMs: null, fps: 0, gpuMs: null })
  const drawTimes = useRef<number[]>([])
  const perfClock = useRef({ elapsed: 0, frames: 0 })
  const [bench, setBench] = useState<BenchResult | null>(null)
  const [compare, setCompare] = useState<string | null>(null)
  // 화면 비교를 켜 두면 3초마다 다시 재고, 숨기면 멈춘다
  const [compareOn, setCompareOn] = useState(false)

  const setExtras = (next: ExtraLight[]) => {
    extras.current = next
    setLightCount(next.length)
    dirty.current = true
  }

  /**
   * 막고 있던 것이 바뀌기 직전(벽이 바뀜, 광원이 치워지거나 잡혀 움직임)에, 지금 벽이나 다른 광원에 막혀
   * 더 못 가고 서 있는 광원은 목표를 제자리로 바꾼다. 그러면 막던 것이 사라져도 광원이 이전 목적지로
   * 뒤늦게 가지 않고 그 자리에 남는다(마우스가 다시 움직이면 따라간다). `except` 번 추가 광원은 건너뛴다(잡고 있는 광원).
   * 프레임마다 하는 게 아니라 이럴 때만 한다: 벽 모서리를 돌아가며 천천히 미끄러지는 중에는 멈추지 않게.
   */
  const settleBlockedLights = (except = -1) => {
    const bounds = boundsRef.current
    if (bounds.width <= 0 || bounds.height <= 0) return
    const dt = 1 / 60 // 한 프레임 동안 가려는 만큼으로 막혔는지 본다
    const size = lightSizeRef.current
    const goal = approach(light.current, target.current, dt)
    const moved = moveOrb(light.current, goal, size, walls.current, bounds)
    target.current = targetAfterMove(target.current, light.current, goal, moved)
    extras.current = extras.current.map((extra, i) => {
      if (i === except) return extra
      const others = extras.current.filter((e) => e !== extra).map((e) => e.position)
      const extraGoal = approach(extra.position, extra.target, dt)
      const next = moveOrb(extra.position, extraGoal, size, walls.current, bounds, others)
      return { ...extra, target: targetAfterMove(extra.target, extra.position, extraGoal, next) }
    })
  }

  const setWalls = (next: Segment[]) => {
    walls.current = next
    wallsVersion.current += 1
    setWallCount(next.length)
    dirty.current = true
  }

  /**
   * 벽이 바뀌거나 광원 크기가 바뀌거나 광원이 더해진 직후에, 설 자리를 잃은 광원을 빈자리로 내보낸다.
   * 광원이 스스로 걸어서는 설 수 없는 자리로 들어가지 않으니(`moveOrb`), 갇히는 건 이럴 때뿐이다
   */
  const escapeLightsNow = () => {
    const bounds = boundsRef.current
    if (bounds.width <= 0 || bounds.height <= 0) return
    const escaped = escapeLights(
      light.current,
      extras.current,
      lightSizeRef.current,
      walls.current,
      bounds,
    )
    light.current = escaped.white
    extras.current = escaped.extras
    dirty.current = true
  }

  /**
   * 사용자가 벽을 바꿀 때(그리기·지우기·초기화): 막혀 서 있던 광원을 먼저 제자리로 두고 벽을 바꾼 뒤, 갇힌 광원을 내보낸다.
   * `adjustLights` 는 벽을 바꾼 직후 갇힌 광원을 내보내기 전에 광원을 손볼 일이 있을 때 쓴다
   */
  const changeWalls = (next: Segment[], adjustLights?: () => void) => {
    settleBlockedLights()
    setWalls(next)
    adjustLights?.()
    escapeLightsNow()
  }

  // 캔버스 두 장(Canvas 2D 용, WebGL 용)이 같은 자리에 겹쳐 있고 보이는 쪽만 그린다. 크기는 같다
  const { canvasRef: canvas2dRef, sizeRef } = useCanvas(({ width, height }) => {
    boundsRef.current = { width, height }
    if (!started.current) {
      started.current = true
      setWalls(defaultWalls({ width, height }))
      target.current = { x: width / 2, y: height / 2 }
      light.current = { x: width / 2, y: height / 2 }
    }
    dirty.current = true
  })
  const { canvasRef: canvasGlRef } = useCanvas(() => {
    dirty.current = true
  })

  useEffect(() => {
    const created = createGlRenderer(canvasGlRef.current!, () => {
      // 컨텍스트가 끊기면 Canvas 2D 로 돌아간다
      glRef.current = null
      setGlReady(false)
      rendererRef.current = 'canvas2d'
      setRenderer('canvas2d')
      setNotice('WebGL 컨텍스트가 끊겨 Canvas 2D 로 돌아왔어요')
      setCompareOn(false)
      setCompare(null)
      dirty.current = true
    })
    glRef.current = created
    setGlReady(created !== null)
    setTimerSupported(created?.timerSupported ?? false)
    if (created === null) {
      rendererRef.current = 'canvas2d'
      setRenderer('canvas2d')
      setNotice('이 브라우저는 WebGL2 를 지원하지 않아요')
    }
    dirty.current = true
    return () => {
      created?.dispose()
      glRef.current = null
    }
  }, [canvasGlRef])

  /** 지금 장면에 쓸 광원들: 흰 빛(위치를 바꿔 넣을 수 있음)과 추가 광원 */
  const buildLights = (whitePosition: Point) => [
    { position: whitePosition, rgb: LIGHT_RGB, lit: whiteOnRef.current },
    ...extras.current.map((extra, i) => ({
      position: extra.position,
      rgb: EXTRA_LIGHT_COLORS[i],
      lit: true,
    })),
  ]

  /** 한 renderer 로 지금 장면을 한 번 그린다. 그릴 수 없으면 false */
  const renderWith = (which: RendererName, whitePosition: Point): boolean => {
    const { width, height, dpr } = sizeRef.current
    const common = {
      width,
      height,
      dpr,
      lights: buildLights(whitePosition),
      lightSize: lightSizeRef.current,
      walls: walls.current,
      wallsVersion: wallsVersion.current,
      dragBlocked: drag.current !== null && !canDraw(walls.current.length, drag.current.shape),
      drag: drag.current,
    }
    if (which === 'webgl') {
      const gl = glRef.current
      if (!gl) return false
      gl.draw(common)
      return true
    }
    const ctx = canvas2dRef.current?.getContext('2d')
    if (!ctx) return false
    drawScene({ ctx, layers: (layers.current ??= createLightLayers()), ...common })
    return true
  }

  /** 그린 일이 끝날 때까지 기다리게 하는 1픽셀 읽기 (벤치마크용) */
  const finishWith = (which: RendererName) => {
    if (which === 'webgl') glRef.current?.finish()
    else canvas2dRef.current?.getContext('2d')?.getImageData(0, 0, 1, 1)
  }

  const chooseRenderer = (next: RendererName) => {
    if (benchRef.current) return
    if (next === 'webgl' && !glRef.current) return
    rendererRef.current = next
    setRenderer(next)
    setNotice(null)
    dirty.current = true
  }

  useAnimationLoop((dt) => {
    if (benchRef.current) return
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
        const goal = approach(extra.position, extra.target, dt)
        const next = moveOrb(
          extra.position,
          goal,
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
    // 실시간 수치: FPS 는 프레임 간격으로, 그리기 시간은 최근 그린 프레임들의 평균으로 0.5초마다 갱신한다
    const clock = perfClock.current
    clock.elapsed += dt
    clock.frames += 1
    if (clock.elapsed >= PERF_INTERVAL) {
      const times = drawTimes.current
      setPerf({
        drawMs: times.length > 0 ? times.reduce((a, b) => a + b, 0) / times.length : null,
        fps: clock.frames / clock.elapsed,
        gpuMs: glRef.current?.lastGpuMs ?? null,
      })
      clock.elapsed = 0
      clock.frames = 0
    }
    if (!dirty.current) return
    dirty.current = false
    const t0 = performance.now()
    if (!renderWith(rendererRef.current, light.current)) return
    drawTimes.current.push(performance.now() - t0)
    if (drawTimes.current.length > PERF_WINDOW) drawTimes.current.shift()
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

  /** 벽을 그리는 점: 붙이기가 켜져 있으면 가까운 기존 벽에 붙인 자리 */
  const drawPoint = (point: Point): Point =>
    snapOnRef.current ? snapToWalls(point, walls.current) : point

  const toggleSnap = (on: boolean) => {
    snapOnRef.current = on
    setSnapOn(on)
  }

  const handleMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (benchRef.current) return
    const point = pointOf(e)
    const grabbed = grab.current
    if (grabbed !== null) {
      // 광원을 잡고 있는 동안은 그 광원만 움직이고, 흰 빛과 벽 그리기는 가만히 둔다
      const extra = extras.current[grabbed.index]
      if (extra !== undefined) {
        extra.target = { x: point.x + grabbed.offset.x, y: point.y + grabbed.offset.y }
        // 잡은 광원이 움직이며 길을 막거나 비켜 주니, 그 광원에 막혀 서 있는 다른 광원은 제자리에 둔다
        settleBlockedLights(grabbed.index)
        return
      }
      grab.current = null // 잡고 있던 광원이 제거됐다
    }
    updateCursor(e.currentTarget, point)
    // 벽을 그리거나 지우느라 누르고 있는 동안은 기본(흰) 광원이 따라오지 않고 가만히 있는다
    if (drag.current === null && !erasing.current) target.current = point
    if (drag.current !== null) drag.current = { ...drag.current, to: drawPoint(point) }
    if (erasing.current) eraseWallAt(point)
    dirty.current = true
  }

  /** 삭제 도구: 점 자리의 벽 하나를 지운다 (없으면 아무것도 안 한다) */
  const eraseWallAt = (point: Point) => {
    const next = eraseAt(walls.current, point)
    if (next.length !== walls.current.length) changeWalls(next)
  }

  const handleDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (benchRef.current) return
    if (e.button !== 0) return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // 캡처를 못 해도 캔버스 안에서의 드래그는 된다
    }
    const point = pointOf(e)
    const index = pickLight(point, extras.current, lightSizeRef.current)
    if (index !== null) {
      settleBlockedLights(index)
      // 광원 위에서 누르면 그 광원을 잡는다(벽은 시작하지 않는다). 누른 자리와 구체 중심의 차이를 기억해서 튀지 않게 한다
      const { position } = extras.current[index]
      grab.current = { index, offset: { x: position.x - point.x, y: position.y - point.y } }
      e.currentTarget.style.cursor = 'grabbing'
      return
    }
    dirty.current = true
    if (tool === 'erase') {
      erasing.current = true
      eraseWallAt(point)
      return
    }
    const start = drawPoint(point)
    drag.current = { from: start, to: start, shape: tool }
  }

  const handleUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (benchRef.current) return
    if (grab.current !== null) {
      settleBlockedLights()
      grab.current = null
      updateCursor(e.currentTarget, pointOf(e))
      return
    }
    // 지우던 중이었으면 목표를 그대로 둔다(막혀 서 있던 광원이 지워진 벽 자리로 가지 않고, 마우스가 다시 움직여야 따라간다)
    erasing.current = false
    const current = drag.current
    if (current === null) return
    const mouse = pointOf(e)
    const end = drawPoint(mouse)
    target.current = mouse // 벽을 그리고 놓으면 흰 빛이 다시 마우스를 따라온다
    drag.current = null
    const next = finishDraw(walls.current, current.shape, current.from, end)
    if (next.length !== walls.current.length) {
      // 드래그하는 동안 흰 빛은 시작점에 서 있다: 끝점의 반대쪽으로 밀어서, 사각형이면 바깥에 두고 안에 갇히지 않게 한다
      // (밀고 나서 갇힌 광원을 내보낸다: 거꾸로면 광원이 먼저 사각형 안쪽으로 밀려 버린다)
      changeWalls(next, () => {
        light.current = nudgeAway(light.current, end)
      })
    }
    dirty.current = true
  }

  const handleCancel = (e: PointerEvent<HTMLCanvasElement>) => {
    if (benchRef.current) return
    grab.current = null
    erasing.current = false
    e.currentTarget.style.cursor = ''
    drag.current = null
    dirty.current = true
  }

  const changeLightSize = (size: number) => {
    lightSizeRef.current = size
    setLightSize(size)
    escapeLightsNow()
    dirty.current = true
  }

  const toggleWhite = (on: boolean) => {
    whiteOnRef.current = on
    setWhiteOn(on)
    dirty.current = true
  }

  const addExtra = () => {
    settleBlockedLights()
    setExtras(addLight(extras.current, sizeRef.current))
    escapeLightsNow()
  }
  const removeExtra = () => {
    settleBlockedLights()
    setExtras(removeLight(extras.current))
  }

  /**
   * 펼친 [쓰레기통]/[기본 벽으로] 아이콘을 눌렀을 때: 기능을 하고 [초기화] 버튼으로 돌아간다.
   * [초기화] 를 두 번 빠르게 눌러서(더블클릭) 펼쳐진 아이콘이 바로 눌리는 일은 무시한다
   */
  const afterReset = (e: MouseEvent<HTMLButtonElement>, action: () => void) => {
    if (e.detail > 1) return
    action()
    setResetOpen(false)
  }

  const clearWalls = () => changeWalls([])

  const resetWalls = () => {
    const { width, height } = sizeRef.current
    changeWalls(defaultWalls({ width, height }))
  }

  /** 두 renderer 를 차례로 같은 조건(매 프레임 흰 빛이 움직임)에서 돌려 프레임당 시간을 잰다 */
  const runBenchmark = async () => {
    if (benchRef.current) return
    benchRef.current = true
    setBusy(true)
    setBench(null)
    setCompareOn(false)
    setCompare(null)
    const original = rendererRef.current
    const { width, height } = sizeRef.current
    const rows: BenchResult['rows'] = []
    for (const which of ['canvas2d', 'webgl'] as const) {
      if (which === 'webgl' && !glRef.current) {
        rows.push({ renderer: which, stats: null })
        continue
      }
      rendererRef.current = which
      setRenderer(which)
      await nextFrame()
      const times: number[] = []
      let total = 0
      for (let frame = 0; frame < BENCH_MAX_FRAMES && total < BENCH_MAX_TOTAL_MS; frame++) {
        await nextFrame()
        const position = benchLightPosition(frame, { width, height })
        const t0 = performance.now()
        renderWith(which, position)
        finishWith(which)
        const ms = performance.now() - t0
        times.push(ms)
        total += ms
      }
      rows.push({ renderer: which, stats: summarize(times) })
    }
    const lightsOn = (whiteOnRef.current ? 1 : 0) + extras.current.length
    setBench({
      scene: `벽 ${walls.current.length}개 · 켜진 광원 ${lightsOn}개 · 광원 크기 ${lightSizeRef.current}px`,
      rows,
    })
    rendererRef.current = original
    setRenderer(original)
    dirty.current = true
    benchRef.current = false
    setBusy(false)
  }

  /** 지금 장면을 두 renderer 로 그려 픽셀 차이를 잰다 */
  const runCompare = () => {
    if (benchRef.current) return
    const gl = glRef.current
    const canvas2d = canvas2dRef.current
    const ctx = canvas2d?.getContext('2d')
    if (!gl || !canvas2d || !ctx) return
    renderWith('canvas2d', light.current)
    const a = ctx.getImageData(0, 0, canvas2d.width, canvas2d.height).data
    renderWith('webgl', light.current)
    const b = gl.readPixels()
    if (a.length !== b.length) {
      setCompare('캔버스 크기가 달라 비교할 수 없어요')
      return
    }
    const diff = compareImages(a, b, COMPARE_THRESHOLD)
    setCompare(
      `평균 차이 ${diff.meanAbsDiff.toFixed(2)} / 255 · 최대 ${diff.maxDiff} · ` +
        `${COMPARE_THRESHOLD} 넘게 다른 픽셀 ${(diff.bigRatio * 100).toFixed(2)}%`,
    )
    dirty.current = true
  }

  const hideCompare = () => {
    setCompareOn(false)
    setCompare(null)
  }

  // 켜 두면 바로 한 번 재고 3초마다 다시 잰다. 최신 runCompare 를 ref 로 부른다
  const runCompareRef = useRef(runCompare)
  useEffect(() => {
    runCompareRef.current = runCompare
  })
  useEffect(() => {
    if (!compareOn) return
    runCompareRef.current()
    const id = setInterval(() => runCompareRef.current(), COMPARE_INTERVAL_MS)
    return () => clearInterval(id)
  }, [compareOn])

  const fmt = (ms: number) => ms.toFixed(1)

  return (
    <>
      <canvas
        ref={canvas2dRef}
        className={renderer === 'canvas2d' ? styles.canvas : styles.canvasHidden}
        data-testid="light-canvas"
        onPointerMove={handleMove}
        onPointerDown={handleDown}
        onPointerUp={handleUp}
        onPointerCancel={handleCancel}
      />
      <canvas
        ref={canvasGlRef}
        className={renderer === 'webgl' ? styles.canvas : styles.canvasHidden}
        data-testid="light-canvas-gl"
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
          <span>옵션 · {RENDERER_LABEL[renderer]}</span>
          {!controlsOpen && (
            <span className={styles.summary} data-testid="controls-summary">
              벽 {wallCount}/{MAX_WALLS} · 광원 {lightCount}/{MAX_EXTRA_LIGHTS}
            </span>
          )}
          <span aria-hidden="true">{controlsOpen ? '▾' : '▸'}</span>
        </button>
        {controlsOpen && (
          <div id="light-controls-body" className={styles.body}>
            <div className={styles.radios} role="radiogroup" aria-label="그리는 방식">
              {(['canvas2d', 'webgl'] as const).map((name) => (
                <label key={name} className={styles.check}>
                  <input
                    type="radio"
                    name="renderer"
                    checked={renderer === name}
                    disabled={busy || (name === 'webgl' && !glReady)}
                    data-testid={`renderer-${name}`}
                    onChange={() => chooseRenderer(name)}
                  />
                  {RENDERER_LABEL[name]}
                </label>
              ))}
            </div>
            {notice !== null && (
              <p className={styles.notice} data-testid="renderer-notice">
                {notice}
              </p>
            )}
            <div className={styles.hint} data-testid="perf-text">
              <div>
                그리기 시간(JS) {perf.drawMs === null ? '-' : `${fmt(perf.drawMs)}ms`}
                {renderer === 'webgl' &&
                  (timerSupported
                    ? ` (GPU) ${perf.gpuMs === null ? '-' : `${fmt(perf.gpuMs)}ms`}`
                    : ' (GPU) 타이머 없음')}
              </div>
              <div>FPS {perf.fps.toFixed(0)}</div>
            </div>
            <div className={styles.buttons}>
              <button
                type="button"
                className={styles.button}
                data-testid="bench-run"
                disabled={busy}
                onClick={runBenchmark}
              >
                {busy ? '측정 중…' : '벤치마크'}
              </button>
              {compareOn ? (
                <button
                  type="button"
                  className={styles.button}
                  data-testid="compare-hide"
                  onClick={hideCompare}
                >
                  화면 비교 숨기기
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.button}
                  data-testid="compare-run"
                  disabled={busy || !glReady}
                  onClick={() => setCompareOn(true)}
                >
                  화면 비교
                </button>
              )}
            </div>
            {bench !== null && (
              <div className={styles.hint} data-testid="bench-result">
                <div>{bench.scene}</div>
                {bench.rows.map(({ renderer: name, stats }) => (
                  <div key={name}>
                    {RENDERER_LABEL[name]}:{' '}
                    {stats === null
                      ? '쓸 수 없음'
                      : `평균 ${fmt(stats.mean)}ms · 최대 ${fmt(stats.max)}ms · ${stats.frames}프레임`}
                  </div>
                ))}
              </div>
            )}
            {compare !== null && (
              <p className={styles.hint} data-testid="compare-result">
                {compare}
              </p>
            )}
            <div className={styles.palette} role="group" aria-label="벽 도구">
              {TOOLS.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={tool === name ? styles.toolActive : styles.tool}
                  data-testid={`tool-${name}`}
                  aria-pressed={tool === name}
                  onClick={() => setTool(name)}
                >
                  <ToolIcon tool={name} />
                  {TOOL_LABEL[name]}
                </button>
              ))}
            </div>
            <div className={styles.countRow}>
              <p
                className={wallCount >= MAX_WALLS ? styles.countFull : styles.count}
                data-testid="wall-count"
              >
                벽 {wallCount} / {MAX_WALLS}
                {wallCount >= MAX_WALLS && ' (가득 참)'}
              </p>
              <div className={styles.wallActions}>
                <button
                  type="button"
                  className={snapOn ? styles.snapOn : styles.snapOff}
                  data-testid="wall-snap"
                  aria-pressed={snapOn}
                  aria-label="붙이기"
                  title={`붙이기 ${snapOn ? '켬' : '끔'}: 벽을 그리기 시작하거나 끝내는 점을 가까운 벽에 붙입니다 (4px 이내)`}
                  onClick={() => toggleSnap(!snapOn)}
                >
                  {snapOn ? (
                    <svg {...ICON_PROPS}>
                      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                    </svg>
                  ) : (
                    <svg {...ICON_PROPS}>
                      <path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71" />
                      <path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71" />
                      <path d="M8 2v3M2 8h3M16 19v3M19 16h3" />
                    </svg>
                  )}
                </button>
                <div
                  className={styles.resetZone}
                  onMouseLeave={() => setResetOpen(false)}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setResetOpen(false)
                  }}
                >
                  {resetOpen ? (
                    <>
                      <button
                        type="button"
                        className={styles.step}
                        data-testid="walls-clear"
                        aria-label="벽 모두 지우기"
                        title="벽 모두 지우기"
                        onClick={(e) => afterReset(e, clearWalls)}
                      >
                        <svg {...ICON_PROPS}>
                          <path d="M3 6h18" />
                          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                          <path d="M10 11v6" />
                          <path d="M14 11v6" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className={styles.step}
                        data-testid="walls-reset"
                        aria-label="기본 벽으로"
                        title="기본 벽으로"
                        onClick={(e) => afterReset(e, resetWalls)}
                      >
                        <svg {...ICON_PROPS}>
                          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                          <path d="M3 3v5h5" />
                        </svg>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={styles.resetOpen}
                      data-testid="walls-reset-open"
                      aria-label="벽 초기화 (쓰레기통·기본 벽으로 열기)"
                      onClick={() => setResetOpen(true)}
                    >
                      초기화
                    </button>
                  )}
                </div>
              </div>
            </div>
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
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={whiteOn}
                data-testid="white-toggle"
                onChange={(e) => toggleWhite(e.target.checked)}
              />
              기본 광원
            </label>
            <label className={styles.slider}>
              <span className={styles.sliderHead}>
                광원 크기
                <span className={styles.value} data-testid="light-size-text">
                  {lightSize === 0 ? '0 (각진 그림자)' : `${lightSize}px (번지는 그림자)`}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={MAX_LIGHT_SIZE}
                value={lightSize}
                data-testid="light-size"
                onChange={(e) => changeLightSize(Number(e.target.value))}
              />
            </label>
            <p className={styles.hint}>
              도구를 고르고 드래그해서 벽을 그려요. 삭제는 벽을 누르거나 누른 채 지나가요. 색 광원은
              끌어서 옮겨요.
            </p>
          </div>
        )}
      </div>
    </>
  )
}
