import type { Mat4 } from './camera.ts'
import { CORE_OVER_HOLE, coreRadius, innerSoftening } from './core.ts'
import { holeRadius, holeScreen } from './hole.ts'
import { usableDepth, type ColorDepth, type UpdateMode } from './metrics.ts'
import {
  DEFAULT_PRESET,
  GRAVITY,
  PATTERN_SPEED,
  activeSpiral,
  colorRadiusRange,
  makeOrbits,
  writePositions,
  type Preset,
  type SpiralShape,
} from './orbit.ts'
import {
  COPY_FRAGMENT,
  COPY_VERTEX,
  CORE_FRAGMENT,
  CORE_VERTEX,
  HOLE_FRAGMENT,
  HOLE_VERTEX,
  PARTICLE_FRAGMENT,
  particleVertexSource,
} from './shaders.ts'

/** 한 프레임을 그릴 때 정하는 값 */
export interface RenderParams {
  /** 시뮬레이션 시각(초) */
  time: number
  viewProj: Mat4
  /** 캔버스 안쪽 해상도(픽셀) */
  width: number
  height: number
  /** 그릴 입자 수 (앞쪽 count 개) */
  count: number
  /** 입자 하나의 밝기(개수와 밝기 슬라이더를 곱한 값) */
  intensity: number
  /** 점 크기: gl_PointSize = pointScale ÷ (카메라와의 거리) */
  pointScale: number
  /** 중력 렌즈: 켜면 입자를 인스턴스 둘(주 상, 부 상)로 그린다 */
  lens: boolean
  /** 나선팔 모양. 나선 은하 프리셋에서만 쓴다 */
  shape: SpiralShape
  /** 겹쳐 그리는 버퍼의 색 정밀도. 16비트를 지원하지 않으면 8비트로 그린다 */
  colorDepth: ColorDepth
}

/** 한 프레임에 JS 가 쓴 시간(ms). GPU 가 쓴 시간은 `GpuTimer` 가 따로 잰다 */
export interface FrameTimings {
  /** CPU 갱신: 위치를 계산한 시간. GPU 갱신은 0 */
  computeMs: number
  /** CPU 갱신: 위치를 GPU 로 올린 시간(`bufferSubData` 호출). GPU 갱신은 0 */
  uploadMs: number
  /** 그리기 호출을 넣은 시간. 명령을 넣는 시간일 뿐이라 GPU 가 실제로 쓴 시간이 아니다 */
  drawMs: number
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (shader === null) throw new Error('셰이더를 만들 수 없어요.')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? '셰이더 컴파일 실패')
  }
  return shader
}

interface Program {
  program: WebGLProgram
  shaders: WebGLShader[]
  uniforms: Record<string, WebGLUniformLocation | null>
}

function link(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
  uniformNames: string[],
): Program {
  const program = gl.createProgram()
  const vs = compile(gl, gl.VERTEX_SHADER, vertexSource)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? '프로그램 연결 실패')
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {}
  for (const name of uniformNames) uniforms[name] = gl.getUniformLocation(program, name)
  return { program, shaders: [vs, fs], uniforms }
}

/** 화면에 옮기기 전에 겹쳐 그리는 16비트 소수(RGBA16F) 버퍼 */
interface Target {
  texture: WebGLTexture
  framebuffer: WebGLFramebuffer
  width: number
  height: number
}

function deleteTarget(gl: WebGL2RenderingContext, target: Target): void {
  gl.deleteFramebuffer(target.framebuffer)
  gl.deleteTexture(target.texture)
}

/** 16비트 버퍼를 만든다. 그릴 수 있는 버퍼가 되지 않으면 만든 것을 지우고 null */
function createTarget(gl: WebGL2RenderingContext, width: number, height: number): Target | null {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  const framebuffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.bindTexture(gl.TEXTURE_2D, null)
  const target = { texture, framebuffer, width, height }
  if (complete) return target
  deleteTarget(gl, target)
  return null
}

/** 16비트 버퍼에 그릴 수 있는지: 확장을 켜고 작은 버퍼를 실제로 만들어 본다 */
function canRenderHalfFloat(gl: WebGL2RenderingContext): boolean {
  const extension =
    gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float')
  if (!extension) return false
  const probe = createTarget(gl, 1, 1)
  if (probe === null) return false
  deleteTarget(gl, probe)
  return true
}

/** 방식 하나가 쓰는 GPU·JS 자원 */
interface ModeResources {
  program: Program
  vao: WebGLVertexArrayObject
  buffers: WebGLBuffer[]
  /** CPU 갱신: JS 쪽에 계속 들고 있는 궤도 요소와 위치 배열 */
  orbits?: Float32Array
  positions?: Float32Array
  positionBuffer?: WebGLBuffer
}

const PARTICLE_UNIFORMS = [
  'uViewProj',
  'uTime',
  'uGM',
  'uIntensity',
  'uPointScale',
  'uRadiusRange',
  'uHole',
  'uAspect',
  'uHoleRadius',
  'uLens',
  'uSpiral',
  'uShape',
  'uPatternSpeed',
  'uInnerFade',
]

/**
 * 공전 파티클을 WebGL2 로 그린다. 위치를 어디서 갱신하느냐에 따라 두 방식이 있다(`setMode`):
 * - GPU: 궤도 요소(입자당 4 float)를 한 번 올려 두고, 정점 셰이더가 시간으로 위치를 계산한다. 프레임마다 JS 가 하는 일은 uniform 몇 개를 넘기고 그리기를 몇 번 부르는 것뿐이다.
 * - CPU: JS 가 매 프레임 모든 위치를 계산해서(`writePositions`) `bufferSubData` 로 올린다.
 * 버퍼는 그 방식의 최대 입자 수(`capacities`)만큼 한 번만 잡고, 입자 수를 바꾸면 앞쪽 N개만 그린다(버퍼를 다시 만들지 않는다).
 * 방식을 바꾸면 쓰지 않는 쪽의 자원은 해제한다.
 * 색 정밀도가 16비트면 화면 크기의 16비트 버퍼에 겹쳐 그린 다음 화면에 옮기고, 8비트면 화면에 바로 그린다.
 */
export class OrbitRenderer {
  /** 이 브라우저와 GPU 가 16비트 버퍼에 그릴 수 있는지 */
  readonly supportsHighPrecision: boolean
  private readonly capacities: Readonly<Record<UpdateMode, number>>
  private readonly gl: WebGL2RenderingContext
  private readonly hole: Program
  private readonly core: Program
  private readonly copy: Program
  /** 16비트로 그리는 동안에만 있는 버퍼. 화면 크기가 바뀌면 다시 만든다 */
  private target: Target | null = null
  private current: { mode: UpdateMode; resources: ModeResources } | null = null
  private currentPreset: Preset = DEFAULT_PRESET

  constructor(gl: WebGL2RenderingContext, capacities: Readonly<Record<UpdateMode, number>>) {
    this.gl = gl
    this.capacities = capacities
    this.hole = link(gl, HOLE_VERTEX, HOLE_FRAGMENT, ['uHole', 'uAspect'])
    this.core = link(gl, CORE_VERTEX, CORE_FRAGMENT, ['uCore', 'uAspect'])
    this.copy = link(gl, COPY_VERTEX, COPY_FRAGMENT, []) // uImage 는 기본값인 0번 텍스처 자리
    this.supportsHighPrecision = canRenderHalfFloat(gl)
  }

  get mode(): UpdateMode | null {
    return this.current?.mode ?? null
  }

  get preset(): Preset {
    return this.currentPreset
  }

  /** 위치를 갱신하는 방식을 바꾼다. 이전 방식의 자원은 해제하고 새 방식의 자원을 만든다 */
  setMode(mode: UpdateMode): void {
    if (this.current?.mode === mode) return
    this.releaseMode()
    this.current = { mode, resources: mode === 'gpu' ? this.buildGpu() : this.buildCpu() }
  }

  /** 프리셋(장면의 모양)을 바꾼다. 지금 방식의 자원을 새 프리셋의 궤도로 다시 만든다(2·3번은 궤도가 같지만 구분하지 않고 다시 만든다) */
  setPreset(preset: Preset): void {
    if (this.currentPreset === preset) return
    this.currentPreset = preset
    const mode = this.current?.mode
    if (mode === undefined) return
    this.releaseMode()
    this.current = { mode, resources: mode === 'gpu' ? this.buildGpu() : this.buildCpu() }
  }

  private buildGpu(): ModeResources {
    const { gl } = this
    const capacity = this.capacities.gpu
    const program = link(gl, particleVertexSource('gpu'), PARTICLE_FRAGMENT, PARTICLE_UNIFORMS)
    const vao = gl.createVertexArray()
    const orbitBuffer = gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, orbitBuffer)
    // 궤도 요소는 한 번 올리고 JS 쪽에는 남기지 않는다(올린 뒤 이 배열은 버려진다)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      makeOrbits(capacity, undefined, this.currentPreset),
      gl.STATIC_DRAW,
    )
    const location = gl.getAttribLocation(program.program, 'aOrbit')
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 16, 0)
    gl.bindVertexArray(null)
    return { program, vao, buffers: [orbitBuffer] }
  }

  private buildCpu(): ModeResources {
    const { gl } = this
    const capacity = this.capacities.cpu
    const program = link(gl, particleVertexSource('cpu'), PARTICLE_FRAGMENT, PARTICLE_UNIFORMS)
    const vao = gl.createVertexArray()
    const orbits = makeOrbits(capacity, undefined, this.currentPreset)
    const positions = new Float32Array(capacity * 3)
    const positionBuffer = gl.createBuffer()
    const radiusBuffer = gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, positions.byteLength, gl.DYNAMIC_DRAW)
    const posLocation = gl.getAttribLocation(program.program, 'aPos')
    gl.enableVertexAttribArray(posLocation)
    gl.vertexAttribPointer(posLocation, 3, gl.FLOAT, false, 12, 0)
    // 색과 안쪽 흐림을 정하는 반지름만 따로 한 번 올린다(궤도 요소 4개 중 첫 값)
    const radii = new Float32Array(capacity)
    for (let i = 0; i < capacity; i++) radii[i] = orbits[i * 4]
    gl.bindBuffer(gl.ARRAY_BUFFER, radiusBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, radii, gl.STATIC_DRAW)
    const radiusLocation = gl.getAttribLocation(program.program, 'aRadius')
    gl.enableVertexAttribArray(radiusLocation)
    gl.vertexAttribPointer(radiusLocation, 1, gl.FLOAT, false, 4, 0)
    gl.bindVertexArray(null)
    return {
      program,
      vao,
      buffers: [positionBuffer, radiusBuffer],
      orbits,
      positions,
      positionBuffer,
    }
  }

  private releaseMode(): void {
    const { gl } = this
    const resources = this.current?.resources
    if (!resources) return
    for (const buffer of resources.buffers) gl.deleteBuffer(buffer)
    gl.deleteVertexArray(resources.vao)
    gl.deleteProgram(resources.program.program)
    for (const shader of resources.program.shaders) gl.deleteShader(shader)
    this.current = null
  }

  /** 한 프레임을 그린다. 방식에 따라 위치를 계산·업로드하고, 블랙홀, 중심 빛(있는 프리셋), 입자를 그린다 */
  render(params: RenderParams): FrameTimings {
    const { gl } = this
    const active = this.current
    if (active === null) throw new Error('방식이 정해지지 않았어요. setMode 를 먼저 불러요.')
    const { resources } = active
    const count = Math.min(params.count, this.capacities[active.mode])
    const spiral = activeSpiral(this.currentPreset, params.shape)

    let computeMs = 0
    let uploadMs = 0
    if (
      active.mode === 'cpu' &&
      resources.orbits &&
      resources.positions &&
      resources.positionBuffer
    ) {
      const t0 = performance.now()
      writePositions(resources.positions, resources.orbits, count, params.time, spiral)
      const t1 = performance.now()
      gl.bindBuffer(gl.ARRAY_BUFFER, resources.positionBuffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, resources.positions, 0, count * 3)
      uploadMs = performance.now() - t1
      computeMs = t1 - t0
    }

    const d0 = performance.now()
    const target = this.prepareTarget(params.colorDepth, params.width, params.height)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null)
    gl.viewport(0, 0, params.width, params.height)
    gl.clearColor(0.03, 0.04, 0.06, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)

    // 블랙홀의 화면 속 자리(중심, 깊이, 반지름)를 한 번 구해서 블랙홀과 입자 양쪽에 넘긴다
    const aspect = params.width / params.height
    const radius = holeRadius(this.currentPreset)
    const hole = holeScreen(params.viewProj, radius, aspect)

    if (!CORE_OVER_HOLE) this.drawCore(params.viewProj, aspect)

    // 블랙홀: 중심이 어둡고 가장자리가 흐린 어두움 + 따뜻한 빛무리를 곱해진 알파로 한 번에 그린다(깊이 버퍼는 쓰지 않는다)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(this.hole.program)
    gl.uniform4f(this.hole.uniforms.uHole, hole.x, hole.y, hole.w, hole.ry)
    gl.uniform1f(this.hole.uniforms.uAspect, aspect)
    gl.bindVertexArray(null)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    if (CORE_OVER_HOLE) this.drawCore(params.viewProj, aspect)

    // 입자: 스크린 혼합(1 − (1 − 바닥) × (1 − 입자))으로 겹쳐 그린다. 그리는 순서와 상관없고, 단순히 더하는 것과 달리 겹쳐도
    // 1 에서 서서히 포화해서 빽빽한 곳이 하얗게 타 버리지 않는다. 블랙홀 뒤쪽 입자가 가려지는 것은 정점 셰이더가 서서히 어둡게 해서 한다
    gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE)
    const { program } = resources
    gl.useProgram(program.program)
    gl.uniformMatrix4fv(program.uniforms.uViewProj, false, params.viewProj)
    gl.uniform1f(program.uniforms.uTime, params.time)
    gl.uniform1f(program.uniforms.uGM, GRAVITY)
    gl.uniform1f(program.uniforms.uIntensity, params.intensity)
    gl.uniform1f(program.uniforms.uPointScale, params.pointScale)
    const [colorInner, colorOuter] = colorRadiusRange(this.currentPreset)
    gl.uniform2f(program.uniforms.uRadiusRange, colorInner, colorOuter)
    gl.uniform4f(program.uniforms.uHole, hole.x, hole.y, hole.w, hole.ry)
    gl.uniform1f(program.uniforms.uAspect, aspect)
    gl.uniform1f(program.uniforms.uHoleRadius, radius)
    gl.uniform1f(program.uniforms.uLens, params.lens ? 1 : 0)
    gl.uniform1f(program.uniforms.uSpiral, spiral ? 1 : 0)
    gl.uniform2f(program.uniforms.uShape, spiral?.ellipticity ?? 0, spiral?.twist ?? 0)
    gl.uniform1f(program.uniforms.uPatternSpeed, PATTERN_SPEED)
    const soft = innerSoftening(this.currentPreset)
    gl.uniform3f(program.uniforms.uInnerFade, soft.from, soft.to, soft.floor)
    gl.bindVertexArray(resources.vao)
    // 렌즈를 켜면 입자 하나를 두 상으로 그리므로 점이 두 배다
    gl.drawArraysInstanced(gl.POINTS, 0, count, params.lens ? 2 : 1)
    gl.bindVertexArray(null)
    if (target !== null) this.copyToCanvas(target)
    const drawMs = performance.now() - d0 // 위쪽 CPU 갱신 시간은 포함하지 않는다
    return { computeMs, uploadMs, drawMs }
  }

  /** 이번 프레임에 쓸 16비트 버퍼를 갖춘다. 8비트로 그리거나 크기가 바뀌었으면 있던 것을 해제한다 */
  private prepareTarget(depth: ColorDepth, width: number, height: number): Target | null {
    const wanted = usableDepth(depth, this.supportsHighPrecision) === 16 && width > 0 && height > 0
    const current = this.target
    if (current !== null && (!wanted || current.width !== width || current.height !== height)) {
      this.releaseTarget()
    }
    if (wanted && this.target === null) this.target = createTarget(this.gl, width, height)
    return this.target
  }

  /** 16비트 버퍼의 그림을 화면에 옮긴다. 섞지 않고 그대로 덮는다 */
  private copyToCanvas(target: Target): void {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.disable(gl.BLEND)
    gl.useProgram(this.copy.program)
    gl.bindTexture(gl.TEXTURE_2D, target.texture)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindTexture(gl.TEXTURE_2D, null) // 다음 프레임에 이 버퍼에 그릴 때 읽는 자리에 남아 있지 않게
  }

  private releaseTarget(): void {
    if (this.target === null) return
    deleteTarget(this.gl, this.target)
    this.target = null
  }

  /** 중심 빛이 있는 프리셋이면 원점에 빛 한 겹을 스크린 혼합으로 그린다(입자와의 순서는 결과에 상관없다) */
  private drawCore(viewProj: Mat4, aspect: number): void {
    const radius = coreRadius(this.currentPreset)
    if (radius === null) return
    const { gl } = this
    const screen = holeScreen(viewProj, radius, aspect)
    gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE)
    gl.useProgram(this.core.program)
    gl.uniform4f(this.core.uniforms.uCore, screen.x, screen.y, screen.w, screen.ry)
    gl.uniform1f(this.core.uniforms.uAspect, aspect)
    gl.bindVertexArray(null)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  /** 지금 화면(그린 직후의 캔버스)의 픽셀을 읽는다. 검사용 */
  readPixels(width: number, height: number): Uint8Array {
    const { gl } = this
    const pixels = new Uint8Array(width * height * 4)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    return pixels
  }

  /** 만든 자원을 해제한다. 컨텍스트 자체는 해제하지 않는다(StrictMode 가 같은 canvas 를 다시 쓴다) */
  dispose(): void {
    const { gl } = this
    this.releaseMode()
    this.releaseTarget()
    for (const { program, shaders } of [this.hole, this.core, this.copy]) {
      gl.deleteProgram(program)
      for (const shader of shaders) gl.deleteShader(shader)
    }
  }
}
