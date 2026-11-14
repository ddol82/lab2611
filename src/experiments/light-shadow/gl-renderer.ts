import { orbRadius } from '@/experiments/light-shadow/collision'
import { dragSegments, type Segment } from '@/experiments/light-shadow/geometry'
import {
  AMBIENT,
  DRAG_COLOR,
  DRAG_FULL_COLOR,
  FLOOR,
  GRID_COLOR,
  GRID_SIZE,
  OFF_ORB_FILL,
  OFF_ORB_STROKE,
  WALL_COLOR,
  WALL_WIDTH,
  lightLayerScale,
  midColor,
  type Drag,
  type LightSource,
} from '@/experiments/light-shadow/render'
import { SAMPLE_COUNT, lightSamples } from '@/experiments/light-shadow/visibility'
import { SEGMENT_SLOTS, packSegments } from './gl-data'
import { COMPOSITE_FRAG, DRAG_SLOTS, LIGHT_FRAG, VERT } from './gl-shaders'

/** 한 장면에 그릴 광원의 최대 개수: 흰 빛 하나와 추가 광원 5개 */
const MAX_LIGHTS = 6

export interface GlScene {
  /** CSS 픽셀. 캔버스 픽셀은 round(CSS × dpr) */
  width: number
  height: number
  dpr: number
  /** 광원들. 0 번이 마우스를 따라다니는 흰 빛 */
  lights: readonly LightSource[]
  lightSize: number
  walls: readonly Segment[]
  /** 벽이 바뀔 때마다 오르는 번호. 광원 텍스처를 다시 그릴지 가르는 데 쓴다 */
  wallsVersion: number
  /** 벽 칸이 모자라서 끌고 있는 모양이 만들어지지 않는 상태 */
  dragBlocked: boolean
  drag: Drag | null
}

export interface GlRenderer {
  draw(scene: GlScene): void
  /** 1픽셀을 읽어 GPU 작업이 끝나게 한다 (벤치마크용) */
  finish(): void
  /** 방금 그린 화면. 왼쪽 위가 원점인 RGBA. `draw` 직후 같은 동기 구간에서만 유효하다 */
  readPixels(): Uint8ClampedArray
  readonly timerSupported: boolean
  /** 타이머 쿼리로 읽은 가장 최근 GPU 시간(ms). 아직 없거나 쓸 수 없으면 null */
  readonly lastGpuMs: number | null
  dispose(): void
}

interface Slot {
  texture: WebGLTexture
  framebuffer: WebGLFramebuffer
  width: number
  height: number
  /** 마지막으로 그린 입력. 같으면 다시 그리지 않는다. 'off' 는 꺼졌거나 없는 광원 */
  key: string
}

/** `'rgb(r, g, b)'` / `'rgba(r, g, b, a)'` 를 [r, g, b](0~1)와 알파로 */
function parseCss(color: string): { rgb: [number, number, number]; a: number } {
  const numbers = color.match(/[\d.]+/g)!.map(Number)
  return {
    rgb: [numbers[0] / 255, numbers[1] / 255, numbers[2] / 255],
    a: numbers[3] ?? 1,
  }
}

/** `'r, g, b'` 를 0~1 의 세 값으로 */
function parseRgb(rgb: string): [number, number, number] {
  const [r, g, b] = rgb.split(', ').map((v) => Number(v) / 255)
  return [r, g, b]
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'shader compile failed'
    gl.deleteShader(shader)
    throw new Error(log)
  }
  return shader
}

function link(gl: WebGL2RenderingContext, fragSource: string) {
  const vs = compile(gl, gl.VERTEX_SHADER, VERT)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragSource)
  const program = gl.createProgram()!
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'program link failed')
  }
  return { program, shaders: [vs, fs] }
}

/**
 * 캔버스에 WebGL2 렌더러를 만든다. 못 만들면(WebGL2 미지원) null.
 * 컨텍스트가 끊기면 `onContextLost` 를 부른다. 정리할 때는 `loseContext()` 를 부르지 않고 우리가 만든 것만 해제한다
 * (StrictMode 가 같은 canvas 를 다시 마운트하기 때문).
 */
export function createGlRenderer(
  canvas: HTMLCanvasElement,
  onContextLost: () => void,
): GlRenderer | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })
  if (!gl) return null

  const light = link(gl, LIGHT_FRAG)
  const composite = link(gl, COMPOSITE_FRAG)
  const locations = new Map<string, WebGLUniformLocation | null>()
  const loc = (program: WebGLProgram, name: string) => {
    const key = `${program === light.program ? 'L' : 'C'}:${name}`
    if (!locations.has(key)) locations.set(key, gl.getUniformLocation(program, name))
    return locations.get(key) ?? null
  }

  const makeTexture = () => {
    const texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }
  const black = makeTexture()
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255]),
  )

  const slots: Slot[] = Array.from({ length: MAX_LIGHTS }, () => ({
    texture: makeTexture(),
    framebuffer: gl.createFramebuffer()!,
    width: 0,
    height: 0,
    key: 'off',
  }))
  slots.forEach((slot) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.texture, 0)
  })
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  // 타이머 쿼리: 쓸 수 있을 때만. 한 번에 하나씩 걸고 결과가 준비되면 읽는다
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let pendingQuery: WebGLQuery | null = null
  let gpuMs: number | null = null

  const handleLost = (event: Event) => {
    event.preventDefault()
    onContextLost()
  }
  canvas.addEventListener('webglcontextlost', handleLost)

  const samplesData = new Float32Array(SAMPLE_COUNT * 2)

  const resizeSlot = (slot: Slot, w: number, h: number) => {
    if (slot.width === w && slot.height === h) return
    gl.bindTexture(gl.TEXTURE_2D, slot.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    slot.width = w
    slot.height = h
  }

  const paintLight = (slot: Slot, source: LightSource, scene: GlScene, segs: Float32Array) => {
    const { width, height, lightSize } = scene
    const radius = 0.45 * Math.hypot(width, height)
    const samples = lightSize > 0 ? lightSamples(source.position, lightSize) : [source.position]
    samplesData.fill(0)
    samples.forEach((s, i) => samplesData.set([s.x, s.y], i * 2))

    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.framebuffer)
    gl.viewport(0, 0, slot.width, slot.height)
    gl.useProgram(light.program)
    gl.uniform2f(loc(light.program, 'uTarget'), slot.width, slot.height)
    gl.uniform2f(loc(light.program, 'uCss'), width, height)
    gl.uniform2f(loc(light.program, 'uCenter'), source.position.x, source.position.y)
    gl.uniform3fv(loc(light.program, 'uRgb'), parseRgb(source.rgb))
    gl.uniform3fv(loc(light.program, 'uMid'), parseRgb(midColor(source.rgb)))
    gl.uniform1f(loc(light.program, 'uRadius'), radius)
    gl.uniform2fv(loc(light.program, 'uSamples[0]'), samplesData)
    gl.uniform1i(loc(light.program, 'uCount'), samples.length)
    gl.uniform4fv(loc(light.program, 'uSegs[0]'), segs)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const draw = (scene: GlScene) => {
    const { width, height, lights, lightSize, wallsVersion, walls, dragBlocked, drag } = scene
    const cw = canvas.width
    const ch = canvas.height

    // 타이머 쿼리: 이전 결과를 읽고, 없으면 새로 건다
    let query: WebGLQuery | null = null
    if (timer) {
      if (pendingQuery) {
        const done = gl.getQueryParameter(pendingQuery, gl.QUERY_RESULT_AVAILABLE) as boolean
        if (done) {
          const disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT) as boolean
          if (!disjoint) {
            gpuMs = (gl.getQueryParameter(pendingQuery, gl.QUERY_RESULT) as number) / 1e6
          }
          gl.deleteQuery(pendingQuery)
          pendingQuery = null
        }
      }
      if (!pendingQuery) {
        query = gl.createQuery()
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
      }
    }

    const scale = lightLayerScale(lightSize)
    const lw = Math.max(1, Math.round(cw * scale))
    const lh = Math.max(1, Math.round(ch * scale))
    const segs = packSegments(walls)

    // 광원마다 입력이 바뀐 것만 다시 그린다. 꺼졌거나 없는 광원은 검은 텍스처로 합성에 넘긴다
    slots.forEach((slot, i) => {
      const source = lights[i]
      if (!source || !source.lit) {
        slot.key = 'off'
        return
      }
      const key = [
        source.position.x,
        source.position.y,
        source.rgb,
        lightSize,
        wallsVersion,
        lw,
        lh,
        width,
        height,
      ].join('|')
      resizeSlot(slot, lw, lh)
      if (slot.key === key) return
      paintLight(slot, source, scene, segs)
      slot.key = key
    })

    // 합성
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, cw, ch)
    gl.useProgram(composite.program)
    slots.forEach((slot, i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, slot.key === 'off' ? black : slot.texture)
      gl.uniform1i(loc(composite.program, `uL${i}`), i)
    })
    const c = composite.program
    gl.uniform2f(loc(c, 'uTarget'), cw, ch)
    gl.uniform2f(loc(c, 'uCss'), width, height)
    gl.uniform3fv(loc(c, 'uAmbient'), parseCss(AMBIENT).rgb)
    gl.uniform3fv(loc(c, 'uFloor'), parseCss(FLOOR).rgb)
    const grid = parseCss(GRID_COLOR)
    gl.uniform4f(loc(c, 'uGridColor'), ...grid.rgb, grid.a)
    gl.uniform1f(loc(c, 'uGridSize'), GRID_SIZE)
    gl.uniform4fv(loc(c, 'uSegs[0]'), segs)
    gl.uniform1i(loc(c, 'uWallCount'), Math.min(walls.length, SEGMENT_SLOTS))
    const wall = parseCss(WALL_COLOR)
    gl.uniform4f(loc(c, 'uWallColor'), ...wall.rgb, wall.a)
    gl.uniform1f(loc(c, 'uWallHalf'), WALL_WIDTH / 2)
    // 끌고 있는 모양의 변들(선 1개, 사각형 4개). 안 끌면 0개
    const dragSides = drag === null ? [] : dragSegments(drag.shape, drag.from, drag.to)
    const dragData = new Float32Array(DRAG_SLOTS * 4)
    dragSides.slice(0, DRAG_SLOTS).forEach((side, i) => {
      dragData.set([side.a.x, side.a.y, side.b.x, side.b.y], i * 4)
    })
    gl.uniform4fv(loc(c, 'uDragSegs[0]'), dragData)
    gl.uniform1i(loc(c, 'uDragCount'), Math.min(dragSides.length, DRAG_SLOTS))
    const dragColor = parseCss(dragBlocked ? DRAG_FULL_COLOR : DRAG_COLOR)
    gl.uniform4f(loc(c, 'uDragColor'), ...dragColor.rgb, dragColor.a)
    const orbPos = new Float32Array(MAX_LIGHTS * 3)
    const orbRgb = new Float32Array(MAX_LIGHTS * 3)
    lights.slice(0, MAX_LIGHTS).forEach((source, i) => {
      orbPos.set([source.position.x, source.position.y, source.lit ? 1 : 2], i * 3)
      orbRgb.set(parseRgb(source.rgb), i * 3)
    })
    gl.uniform3fv(loc(c, 'uOrbPos[0]'), orbPos)
    gl.uniform3fv(loc(c, 'uOrbRgb[0]'), orbRgb)
    gl.uniform1f(loc(c, 'uOrb'), orbRadius(lightSize))
    gl.uniform3fv(loc(c, 'uOffFill'), parseCss(OFF_ORB_FILL).rgb)
    const stroke = parseCss(OFF_ORB_STROKE)
    gl.uniform4f(loc(c, 'uOffStroke'), ...stroke.rgb, stroke.a)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    if (query) {
      gl.endQuery(timer!.TIME_ELAPSED_EXT)
      pendingQuery = query
    }
  }

  return {
    draw,
    finish() {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    },
    readPixels() {
      const w = canvas.width
      const h = canvas.height
      const raw = new Uint8Array(w * h * 4)
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw)
      const flipped = new Uint8ClampedArray(w * h * 4)
      for (let y = 0; y < h; y++) {
        flipped.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4)
      }
      return flipped
    },
    timerSupported: timer !== null,
    get lastGpuMs() {
      return gpuMs
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', handleLost)
      if (pendingQuery) gl.deleteQuery(pendingQuery)
      slots.forEach((slot) => {
        gl.deleteFramebuffer(slot.framebuffer)
        gl.deleteTexture(slot.texture)
      })
      gl.deleteTexture(black)
      for (const { program, shaders } of [light, composite]) {
        gl.deleteProgram(program)
        shaders.forEach((s) => gl.deleteShader(s))
      }
    },
  }
}
