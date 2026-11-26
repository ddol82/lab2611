/** `EXT_disjoint_timer_query_webgl2` 확장에서 쓰는 상수 */
interface TimerExtension {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

/** 한꺼번에 기다리는 질의의 최대 개수. GPU 가 느리면 결과가 늦게 와서 쌓이지 않게 막는다 */
const MAX_PENDING = 8

/**
 * GPU 가 실제로 쓴 시간(ms)을 재는 타이머. WebGL 의 그리기 호출은 명령만 넣고 바로 돌아오기 때문에 JS 로 잰 시간은 GPU 시간이 아니다.
 * 브라우저가 `EXT_disjoint_timer_query_webgl2` 를 막아 두면(`supported` 가 false) `last` 는 늘 null 이다.
 * 결과는 몇 프레임 늦게 나오므로 `poll()` 로 가져온다.
 */
export class GpuTimer {
  private readonly gl: WebGL2RenderingContext
  private readonly ext: TimerExtension | null
  private readonly pending: WebGLQuery[] = []
  private readonly pool: WebGLQuery[] = []
  private active: WebGLQuery | null = null
  /** 가장 최근에 받은 GPU 시간(ms). 아직 없으면 null */
  last: number | null = null

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  }

  get supported(): boolean {
    return this.ext !== null
  }

  /** 지금부터 `end()` 까지 GPU 가 쓴 시간을 재기 시작한다 */
  begin(): void {
    const { gl, ext } = this
    if (ext === null || this.active !== null || this.pending.length >= MAX_PENDING) return
    const query = this.pool.pop() ?? gl.createQuery()
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
    this.active = query
  }

  end(): void {
    const { gl, ext } = this
    if (ext === null || this.active === null) return
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    this.pending.push(this.active)
    this.active = null
  }

  /** 끝난 질의의 결과를 받아 `last` 를 갱신한다(GPU 가 중간에 끊기는 경우의 값은 버린다) */
  poll(): void {
    const { gl, ext } = this
    if (ext === null) return
    while (this.pending.length > 0) {
      const query = this.pending[0]
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break
      this.pending.shift()
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean
      if (!disjoint) this.last = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6
      this.pool.push(query)
    }
  }

  dispose(): void {
    const { gl } = this
    for (const query of [...this.pending, ...this.pool]) gl.deleteQuery(query)
    if (this.active !== null) gl.deleteQuery(this.active)
    this.pending.length = 0
    this.pool.length = 0
    this.active = null
  }
}
