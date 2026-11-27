import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useCanvas } from '@/hooks/useCanvas'
import {
  DEFAULT_CAMERA,
  dragCamera,
  viewProjection,
  zoomCamera,
  type OrbitCamera,
} from './camera.ts'
import { GpuTimer } from './gpuTimer.ts'
import {
  COUNT_STEPS,
  MAX_COUNT,
  RingStats,
  countAfterModeSwitch,
  countIndexOf,
  countLabel,
  formatBytes,
  formatMs,
  fpsFrom,
  gpuBufferBytes,
  intensityFor,
  jsBufferBytes,
  limitCountIndex,
  limitNotice,
  maxCountIndex,
  particleSummary,
  screenBufferBytes,
  spiralSummary,
  usableDepth,
  type ColorDepth,
  type UpdateMode,
} from './metrics.ts'
import {
  ELLIPTICITY_STEP,
  MAX_ELLIPTICITY,
  MAX_SPEED,
  MAX_TWIST,
  MIN_ELLIPTICITY,
  MIN_SPEED,
  MIN_TWIST,
  PRESETS,
  SPEED_STEP,
  TWIST_STEP,
  advanceTime,
  type Preset,
  type SpiralShape,
} from './orbit.ts'
import { sectionAfterPresetChange, toggleSection, type OptionSection } from './panels.ts'
import { RangeSlider } from './RangeSlider.tsx'
import { OrbitRenderer } from './renderer.ts'
import {
  BRIGHTNESS_STEP,
  DEFAULT_MODE,
  DEFAULT_SETTINGS,
  MAX_BRIGHTNESS,
  MIN_BRIGHTNESS,
  browserStorage,
  loadSettings,
  saveSettings,
} from './settings.ts'
import styles from './OrbitParticles.module.css'

/** 입자 수 강조가 그대로 보이는 시간(ms)과 그 뒤 서서히 사라지는 시간(ms) */
const FLASH_HOLD_MS = 500
const FLASH_FADE_MS = 500
const FLASH_STYLE = {
  '--flash-hold': `${FLASH_HOLD_MS}ms`,
  '--flash-fade': `${FLASH_FADE_MS}ms`,
} as CSSProperties
/** 입자 하나의 크기(CSS px, 기본 카메라 거리에서) */
const POINT_SIZE_PX = 1.6
/** 측정값을 화면에 쓰는 간격(ms). 프레임마다 쓰지 않아 측정이 흔들리지 않는다 */
const REFRESH_MS = 250
/** 측정에 쓰는 최근 프레임 수 */
const WINDOW = 120
/** 이보다 긴 프레임(탭을 숨겼다 돌아온 경우 등)은 측정에서 뺀다(ms) */
const MAX_FRAME_MS = 500
/** 움직임을 줄이는 설정에서의 시간 배율 */
const REDUCED_MOTION_SCALE = 0.25

const MODE_LABEL: Record<UpdateMode, string> = { cpu: 'CPU 갱신', gpu: 'GPU 갱신' }
/** 16비트를 지원하지 않을 때 색 정밀도 버튼 아래에 보이는 안내 */
const DEPTH_UNSUPPORTED = '이 브라우저는 16비트를 지원하지 않아요.'
/** 프리셋 이름(번호는 프리셋 칸의 번호와 같다) */
const PRESET_LABEL: Record<Preset, string> = {
  disk: '1 · 원반',
  galaxy: '2 · 은하',
  spiral: '3 · 나선 은하',
}
/** 프리셋 설명: 칸에 마우스를 올리면 보인다 */
const PRESET_INFO: Record<Preset, string> = {
  disk: '블랙홀 둘레를 도는 두꺼운 원반이고, 입자가 바깥으로 갈수록 위아래로 더 두꺼워져요. 가장 안쪽 궤도는 블랙홀에서 조금 떨어져 있어요.',
  galaxy:
    '입자의 4분의 1은 중심에 빽빽하게 모여 있다가 바깥으로 서서히 옅어지는 팽대부이고, 나머지는 바깥으로 갈수록 성기고 얇아지는 원반이에요. 중심에는 별빛이 뭉친 듯한 환한 빛이 있어요. 나선팔은 없어요.',
  spiral:
    '2번 은하와 같은 입자인데, 원반의 입자가 조금씩 돌아간 타원 궤도를 돌아서 나선팔 두 개가 생겨요. 팔은 모양을 유지한 채 천천히 돌고 입자는 팔을 지나가요. 팔 모양은 타원 정도와 비틀림 막대로 바꿔요.',
}

/** 프리셋 칸의 작은 그림: 원반은 가운데가 빈 타원, 은하는 가운데가 밝게 모인 타원, 나선 은하는 가운데에서 뻗는 두 팔 */
function PresetIcon({ preset }: { preset: Preset }) {
  return (
    <svg className={styles.tileIcon} viewBox="0 0 32 32" aria-hidden="true">
      {preset === 'spiral' ? (
        <>
          <path
            d="M13 15.5C15 9 27 8.5 29.5 17M19 16.5C17 23 5 23.5 2.5 15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="16" cy="16" r="3.2" fill="currentColor" />
        </>
      ) : (
        <>
          <ellipse
            cx="16"
            cy="16"
            rx="14"
            ry="7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity="0.7"
          />
          {preset === 'disk' ? (
            <ellipse
              cx="16"
              cy="16"
              rx="6"
              ry="3"
              fill="#0b0d14"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          ) : (
            <>
              <ellipse cx="16" cy="16" rx="9" ry="4.5" fill="currentColor" opacity="0.25" />
              <circle cx="16" cy="16" r="3.2" fill="currentColor" />
            </>
          )}
        </>
      )}
    </svg>
  )
}

/** Chrome 에서만 있는 JS 힙 크기(비표준) */
function usedJsHeap(): number | null {
  const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
  return memory ? memory.usedJSHeapSize : null
}

/** 개발 서버에서만 쓰는 검사 도구: 두 방식이 같은 시각에 같은 화면을 그리는지 비교한다 */
interface OrbitDebug {
  compareModes(
    count: number,
    time: number,
    lens?: boolean,
  ): { differing: number; maxDiff: number; litCpu: number; litGpu: number }
}

export default function OrbitParticles() {
  const { canvasRef } = useCanvas()
  const [open, setOpen] = useState(true)
  // 입자·타원·성능 구역은 접힌 채로 시작한다. 접은 동안에는 머리줄에 요약 한 줄이 보이고, 펼치면 오른쪽에 패널이 붙는다.
  // 입자와 타원은 한 번에 하나만 펼치고, 성능은 따로 열고 닫아서 입자 수를 바꾸며 성능을 볼 수 있다
  const [section, setSection] = useState<OptionSection | null>(null)
  const [metricsOpen, setMetricsOpen] = useState(false)
  // 옵션 값은 지난 방문에 고른 값으로 시작한다(처음 한 번만 읽는다). 패널을 열고 닫은 상태와 카메라는 저장하지 않는다
  const [saved] = useState(() => loadSettings(browserStorage()))
  const [mode, setMode] = useState<UpdateMode>(saved.mode)
  const [preset, setPreset] = useState<Preset>(saved.preset)
  const [countIndex, setCountIndex] = useState(() => countIndexOf(saved.count))
  // 방식을 바꾸며 입자 수를 낮추면 잠깐 강조한다. 0 이면 강조 없음이고, 값이 바뀌면 처음부터 다시 보인다
  const [flash, setFlash] = useState(0)
  // 지금 방식의 한계를 넘기려 한 뒤의 안내. 입자 수 막대 밖을 누르거나 막대에서 포커스가 나가면 지운다
  const [limitShown, setLimitShown] = useState(false)
  const countFieldRef = useRef<HTMLDivElement>(null)
  const [brightness, setBrightness] = useState(saved.brightness)
  const [speed, setSpeed] = useState(saved.speed)
  // 중력 렌즈(기본은 꺼짐): 켜면 입자를 두 배로 그린다
  const [lens, setLens] = useState(saved.lens)
  // 고른 색 정밀도. 16비트를 지원하지 않으면 8비트로 그리지만 고른 값은 그대로 저장한다
  const [colorDepth, setColorDepth] = useState<ColorDepth>(saved.colorDepth)
  // 지원 여부는 렌더러를 만들어 봐야 안다
  const [highSupported, setHighSupported] = useState(true)
  const shownDepth = usableDepth(colorDepth, highSupported)
  // 나선팔 모양(나선 은하 프리셋에서만 쓰고, 그때만 타원 구역이 보인다)
  const [shape, setShape] = useState<SpiralShape>(saved.shape)
  const count: number = COUNT_STEPS[countIndex]
  const particlesOpen = section === 'particles'
  const shapeOpen = section === 'shape'

  const rendererRef = useRef<OrbitRenderer | null>(null)
  const camera = useRef<OrbitCamera>(DEFAULT_CAMERA)
  // 프레임 루프는 렌더가 아니라 이 ref 로 최신 설정을 읽는다
  const settings = useRef({ mode, preset, count, brightness, speed, lens, shape, colorDepth })
  useEffect(() => {
    settings.current = { mode, preset, count, brightness, speed, lens, shape, colorDepth }
  })
  // 옵션 값이 바뀔 때마다 저장한다
  useEffect(() => {
    const values = { preset, count, brightness, speed, shape, lens, mode, colorDepth }
    saveSettings(browserStorage(), values)
  }, [preset, count, brightness, speed, shape, lens, mode, colorDepth])
  useEffect(() => {
    if (!limitShown) return
    // 캡처 단계에서 듣는다: 다른 곳에서 전파를 막아도 안내는 지워진다
    const dismiss = (e: PointerEvent) => {
      if (!countFieldRef.current?.contains(e.target as Node)) setLimitShown(false)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [limitShown])
  // 측정값: 최근 프레임들만 기억한다
  const stats = useRef({
    frame: new RingStats(WINDOW),
    compute: new RingStats(WINDOW),
    upload: new RingStats(WINDOW),
    draw: new RingStats(WINDOW),
  })
  const gpuMs = useRef<number | null>(null)
  const gpuSupported = useRef(false)
  // 측정값을 쓰는 자리(성능 패널과 접힌 머리줄 가운데 화면에 있는 것만). 프레임마다 React 를 거치지 않고 글자만 바꾼다
  const slots = useRef<Record<string, HTMLElement | null>>({})
  const slot = (key: string) => (el: HTMLElement | null) => {
    slots.current[key] = el
  }

  function clearStats() {
    const s = stats.current
    s.frame.clear()
    s.compute.clear()
    s.upload.clear()
    s.draw.clear()
  }

  /** 펼친 구역을 바꾼다. 입자 패널이 닫히면 강조는 끝난 것으로 해서, 다시 열 때 되살아나지 않게 한다 */
  function openSection(next: OptionSection | null) {
    setSection(next)
    if (next !== 'particles') setFlash(0)
  }

  function changeLens(next: boolean) {
    if (next === lens) return
    setLens(next)
    clearStats()
  }

  function changeDepth(next: ColorDepth) {
    if (next === colorDepth) return
    setColorDepth(next)
    clearStats()
  }

  /** 갱신 방식과 입자 수를 함께 바꾼다. 개수를 먼저 반영한다: 그리기 루프가 새 방식을 예전 개수로 그리는 일이 없게 */
  function applyMode(next: UpdateMode, nextCount: number) {
    settings.current = { ...settings.current, count: nextCount, mode: next }
    setCountIndex(countIndexOf(nextCount))
    setMode(next)
    setLimitShown(false)
    rendererRef.current?.setMode(next)
    clearStats()
  }

  /** 갱신 방식 버튼: 많이 고른 상태면 개수를 낮추고, 입자 패널을 펼쳐 강조해서 알린다 */
  function changeMode(next: UpdateMode) {
    if (next === mode) return
    const nextCount = countAfterModeSwitch(count)
    if (nextCount !== count) {
      setSection('particles')
      setFlash((value) => value + 1)
    }
    applyMode(next, nextCount)
  }

  function changePreset(next: Preset) {
    if (next === preset) return
    setPreset(next)
    setSection(sectionAfterPresetChange)
    rendererRef.current?.setPreset(next)
    clearStats()
  }

  /** 입자 수 막대: 지금 방식의 한계까지만 받고, 넘기려 하면 안내를 보인다 */
  function pickCount(index: number) {
    const picked = limitCountIndex(mode, index)
    if (picked.blocked) setLimitShown(true)
    if (picked.index === countIndex) return
    setCountIndex(picked.index)
    clearStats()
  }

  function resetAll() {
    changeLens(DEFAULT_SETTINGS.lens)
    changePreset(DEFAULT_SETTINGS.preset)
    // 기본값은 방식 버튼의 보정(낮추기와 강조) 없이 개수와 방식을 바로 되돌린다
    applyMode(DEFAULT_SETTINGS.mode, DEFAULT_SETTINGS.count)
    changeDepth(DEFAULT_SETTINGS.colorDepth)
    setBrightness(DEFAULT_SETTINGS.brightness)
    setSpeed(DEFAULT_SETTINGS.speed)
    setShape(DEFAULT_SETTINGS.shape)
    camera.current = DEFAULT_CAMERA
  }

  // 렌더러와 프레임 루프
  useEffect(() => {
    const canvas = canvasRef.current!
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      depth: false,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('이 브라우저는 WebGL2 를 지원하지 않아요.')
    const renderer = new OrbitRenderer(gl, MAX_COUNT)
    renderer.setPreset(settings.current.preset)
    renderer.setMode(settings.current.mode)
    rendererRef.current = renderer
    setHighSupported(renderer.supportsHighPrecision)
    /** 지금 실제로 그리는 색 정밀도 */
    const depth = () => usableDepth(settings.current.colorDepth, renderer.supportsHighPrecision)
    const timer = new GpuTimer(gl)
    gpuSupported.current = timer.supported
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timeScale = reduced ? REDUCED_MOTION_SCALE : 1

    const params = (time: number, count: number, intensity: number, lens: boolean) => ({
      time,
      viewProj: viewProjection(camera.current, canvas.width / canvas.height),
      width: canvas.width,
      height: canvas.height,
      count,
      intensity,
      pointScale: POINT_SIZE_PX * DEFAULT_CAMERA.distance * (window.devicePixelRatio || 1),
      lens,
      shape: settings.current.shape,
      colorDepth: depth(),
    })

    /** 측정값을 화면에 쓴다 */
    function refresh() {
      const s = stats.current
      const { mode: m, preset: p, count: n } = settings.current
      const frame = s.frame.summary()
      const fps = frame ? fpsFrom(frame.mean) : 0
      const write = (key: string, text: string) => {
        const el = slots.current[key]
        if (el && el.textContent !== text) el.textContent = text
      }
      write('summary1', `${PRESET_LABEL[p]} · ${countLabel(n)}개 · ${MODE_LABEL[m]}`)
      const line = frame ? `${fps.toFixed(0)} FPS · ${formatMs(frame.mean)}` : '측정 중'
      write('summary2', line)
      write('perfSummary', line)
      write('fps', frame ? fps.toFixed(1) : '-')
      write('frameMean', formatMs(frame ? frame.mean : null))
      write('frameWorst', formatMs(frame ? frame.p95 : null))
      const mean = (ring: RingStats) => ring.summary()?.mean ?? null
      write('compute', m === 'cpu' ? formatMs(mean(s.compute)) : '0.00 ms (셰이더)')
      write('upload', m === 'cpu' ? formatMs(mean(s.upload)) : '0.00 ms')
      write('draw', formatMs(mean(s.draw)))
      write('gpu', gpuSupported.current ? formatMs(gpuMs.current) : '지원 안 함')
      write('heap', formatBytes(usedJsHeap()))
      const capacity = MAX_COUNT[m] // 버퍼는 방식마다 그 방식의 한계만큼 잡는다
      write('js', formatBytes(jsBufferBytes(m, capacity)))
      const gpuBytes = gpuBufferBytes(m, capacity)
      write(
        'gpuBuffer',
        `${formatBytes(gpuBytes)} (사용 ${formatBytes((gpuBytes * n) / capacity)})`,
      )
      write('screenBuffer', formatBytes(screenBufferBytes(depth(), canvas.width, canvas.height)))
      write('size', `${canvas.width}×${canvas.height}`)
      write(
        'points',
        `${(settings.current.lens ? 2 * n : n).toLocaleString()}${settings.current.lens ? ' (렌즈: 상 둘)' : ''}`,
      )
    }

    let last = performance.now()
    let lastRefresh = 0
    let simTime = 0
    let id = requestAnimationFrame(function frame(now) {
      const frameMs = now - last
      last = now
      const s = stats.current
      if (frameMs > 0 && frameMs < MAX_FRAME_MS) s.frame.push(frameMs)
      simTime = advanceTime(simTime, frameMs, settings.current.speed, timeScale)

      const { count: n, brightness: b, lens: l } = settings.current
      timer.begin()
      const timings = renderer.render(params(simTime, n, intensityFor(n, depth()) * b, l))
      timer.end()
      timer.poll()
      gpuMs.current = timer.last
      s.compute.push(timings.computeMs)
      s.upload.push(timings.uploadMs)
      s.draw.push(timings.drawMs)

      if (now - lastRefresh >= REFRESH_MS) {
        lastRefresh = now
        refresh()
      }
      id = requestAnimationFrame(frame)
    })

    // 휠로 확대: 페이지가 스크롤되지 않게 passive 가 아닌 리스너로 단다
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      camera.current = zoomCamera(camera.current, e.deltaY)
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })

    if (import.meta.env.DEV) {
      const debug: OrbitDebug = {
        compareModes(requested, time, withLens = false) {
          const n = Math.min(requested, MAX_COUNT.cpu) // 두 방식 모두 그릴 수 있는 개수까지만 견준다
          const original = renderer.mode ?? DEFAULT_MODE
          const read = (m: UpdateMode) => {
            renderer.setMode(m)
            renderer.render(params(time, n, 1, withLens))
            return renderer.readPixels(canvas.width, canvas.height)
          }
          const a = read('cpu')
          const b = read('gpu')
          renderer.setMode(original)
          let differing = 0
          let maxDiff = 0
          let litCpu = 0
          let litGpu = 0
          for (let i = 0; i < a.length; i += 4) {
            const diff = Math.max(
              Math.abs(a[i] - b[i]),
              Math.abs(a[i + 1] - b[i + 1]),
              Math.abs(a[i + 2] - b[i + 2]),
            )
            if (a[i] + a[i + 1] + a[i + 2] > 60) litCpu += 1
            if (b[i] + b[i + 1] + b[i + 2] > 60) litGpu += 1
            if (diff > 0) differing += 1
            maxDiff = Math.max(maxDiff, diff)
          }
          return { differing, maxDiff, litCpu, litGpu }
        },
      }
      ;(window as unknown as { __orbitDebug?: OrbitDebug }).__orbitDebug = debug
    }

    // StrictMode 가 같은 canvas 를 다시 마운트하므로 loseContext 는 부르지 않고 우리가 만든 자원만 해제한다
    return () => {
      cancelAnimationFrame(id)
      canvas.removeEventListener('wheel', onWheel)
      rendererRef.current = null
      timer.dispose()
      renderer.dispose()
    }
  }, [canvasRef])

  return (
    <>
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if ((e.buttons & 1) === 0) return
          camera.current = dragCamera(camera.current, e.movementX, e.movementY)
        }}
      />
      <div className={styles.dock}>
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.toggle}
            data-testid="controls-toggle"
            aria-expanded={open}
            aria-controls="orbit-controls-body"
            onClick={() => {
              // 옵션 패널을 닫았다 열면 입자·타원·성능 패널은 늘 접힌 상태로 돌아간다
              setOpen((value) => !value)
              openSection(null)
              setMetricsOpen(false)
            }}
          >
            <span>옵션</span>
            <span aria-hidden="true">{open ? '▾' : '▸'}</span>
            {!open && (
              // 접었을 때: 옵션 아래에 두 줄로 — 첫 줄은 프리셋·개수·방식, 둘째 줄은 FPS·프레임 시간
              <span className={styles.summary} data-testid="controls-summary">
                <span className={styles.summaryLine} ref={slot('summary1')}>
                  {PRESET_LABEL[preset]} · {countLabel(count)}개 · {MODE_LABEL[mode]}
                </span>
                <span className={styles.summaryLine} ref={slot('summary2')}>
                  측정 중
                </span>
              </span>
            )}
          </button>
          {open && (
            <div id="orbit-controls-body" className={styles.body}>
              <div className={styles.presets} role="group" aria-label="프리셋 (장면 모양)">
                <span className={styles.presetsTitle}>프리셋</span>
                <div className={styles.presetTiles}>
                  {PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`${styles.tile} ${p === preset ? styles.tileSelected : ''}`}
                      aria-label={PRESET_LABEL[p]}
                      aria-pressed={p === preset}
                      aria-describedby={`preset-tip-${p}`}
                      data-testid={`preset-${p}`}
                      onClick={() => changePreset(p)}
                    >
                      <PresetIcon preset={p} />
                      <span className={styles.tileNumber} aria-hidden="true">
                        {PRESETS.indexOf(p) + 1}
                      </span>
                      {/* 마우스를 올리거나 포커스가 가면 이 프리셋이 어떤 모양인지 설명한다 */}
                      <span role="tooltip" id={`preset-tip-${p}`} className={styles.tip}>
                        <strong>{PRESET_LABEL[p]}</strong>
                        {PRESET_INFO[p]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.section}>
                <button
                  type="button"
                  className={styles.sectionToggle}
                  data-testid="particles-toggle"
                  aria-expanded={particlesOpen}
                  aria-controls="orbit-particles-panel"
                  onClick={() => openSection(toggleSection(section, 'particles'))}
                >
                  <span>입자</span>
                  <span aria-hidden="true">{particlesOpen ? '◂' : '▸'}</span>
                  {!particlesOpen && (
                    <span className={styles.summaryLine} data-testid="particles-summary">
                      {particleSummary(count, brightness, speed)}
                    </span>
                  )}
                </button>
                {/* 타원 설정은 입자 설정과 같은 구역이다(사이에 구분선이 없다) */}
                {preset === 'spiral' && (
                  <button
                    type="button"
                    className={styles.sectionToggle}
                    data-testid="shape-toggle"
                    aria-expanded={shapeOpen}
                    aria-controls="orbit-shape-panel"
                    onClick={() => openSection(toggleSection(section, 'shape'))}
                  >
                    <span>타원</span>
                    <span aria-hidden="true">{shapeOpen ? '◂' : '▸'}</span>
                    {!shapeOpen && (
                      <span className={styles.summaryLine} data-testid="shape-summary">
                        {spiralSummary(shape)}
                      </span>
                    )}
                  </button>
                )}
              </div>
              <div className={styles.modes} role="group" aria-label="중력 렌즈">
                <span>중력 렌즈</span>
                <div className={styles.modeButtons}>
                  {([false, true] as const).map((on) => (
                    <button
                      key={String(on)}
                      type="button"
                      className={`${styles.mode} ${on === lens ? styles.modeSelected : ''}`}
                      aria-pressed={on === lens}
                      data-testid={`lens-${on ? 'on' : 'off'}`}
                      onClick={() => changeLens(on)}
                    >
                      {on ? '켜기' : '끄기'}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.section}>
                <button
                  type="button"
                  className={styles.sectionToggle}
                  data-testid="metrics-toggle"
                  aria-expanded={metricsOpen}
                  aria-controls="orbit-metrics-panel"
                  onClick={() => setMetricsOpen((value) => !value)}
                >
                  <span>성능</span>
                  {/* 오른쪽에 성능 패널이 붙는다: 닫혀 있으면 ▸(열기), 열려 있으면 ◂(닫기) */}
                  <span aria-hidden="true">{metricsOpen ? '◂' : '▸'}</span>
                  {!metricsOpen && (
                    // 접었을 때도 FPS 와 프레임 시간 한 줄은 보이게 한다
                    <span
                      className={styles.summaryLine}
                      ref={slot('perfSummary')}
                      data-testid="metrics-summary"
                    >
                      측정 중
                    </span>
                  )}
                </button>
              </div>
              <div className={styles.modes} role="group" aria-label="위치 갱신 방식">
                <span>위치 갱신</span>
                <div className={styles.modeButtons}>
                  {(['cpu', 'gpu'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`${styles.mode} ${m === mode ? styles.modeSelected : ''}`}
                      aria-pressed={m === mode}
                      data-testid={`mode-${m}`}
                      onClick={() => changeMode(m)}
                    >
                      {MODE_LABEL[m]}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.modes} role="group" aria-label="색 정밀도">
                <span>색 정밀도</span>
                <div className={styles.modeButtons}>
                  {([8, 16] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`${styles.mode} ${d === shownDepth ? styles.modeSelected : ''}`}
                      aria-pressed={d === shownDepth}
                      aria-describedby={d === 16 && !highSupported ? 'orbit-depth-note' : undefined}
                      disabled={d === 16 && !highSupported}
                      data-testid={`depth-${d}`}
                      onClick={() => changeDepth(d)}
                    >
                      {d}비트
                    </button>
                  ))}
                </div>
                {!highSupported && (
                  <p id="orbit-depth-note" className={styles.notice} data-testid="depth-note">
                    {DEPTH_UNSUPPORTED}
                  </p>
                )}
              </div>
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
        {open && (section !== null || metricsOpen) && (
          // 옵션 패널 오른쪽의 패널 열: 위에 입자나 타원 가운데 하나, 아래에 성능. 옵션 패널을 닫으면 같이 사라지고, 다시 열면 접힌 채로 시작한다
          <div className={styles.sideColumn}>
            {particlesOpen && (
              <aside id="orbit-particles-panel" className={styles.sidePanel} aria-label="입자">
                <p className={styles.sideTitle}>입자</p>
                <div className={styles.countField} ref={countFieldRef}>
                  {flash > 0 && (
                    // key 가 바뀌면 새로 붙어서 처음부터 다시 보인다. 지우는 때는 타이머가 아니라 애니메이션의 끝이다:
                    // CPU 갱신처럼 프레임이 느리면 애니메이션이 늦게 시작해서, 타이머로는 흐려지기 전에 지워진다
                    <span
                      key={flash}
                      className={styles.countFlash}
                      style={FLASH_STYLE}
                      onAnimationEnd={() => setFlash(0)}
                      aria-hidden="true"
                      data-testid="count-flash"
                    />
                  )}
                  <label className={styles.slider}>
                    <span className={styles.sliderHead}>
                      입자 수
                      <span className={styles.value} data-testid="value-count">
                        {countLabel(count)}개 ({count.toLocaleString()})
                      </span>
                    </span>
                    <RangeSlider
                      min={0}
                      max={COUNT_STEPS.length - 1}
                      step={1}
                      value={countIndex}
                      limit={maxCountIndex(mode)}
                      data-testid="slider-count"
                      onChange={(e) => pickCount(Number(e.target.value))}
                      onBlur={() => setLimitShown(false)}
                    />
                  </label>
                  {mode === 'cpu' && (
                    <p className={styles.notice} role="status" data-testid="count-notice">
                      {limitShown ? limitNotice(mode) : ''}
                    </p>
                  )}
                </div>
                <label className={styles.slider}>
                  <span className={styles.sliderHead}>
                    입자 밝기
                    <span className={styles.value} data-testid="value-brightness">
                      ×{brightness.toFixed(1)}
                    </span>
                  </span>
                  <RangeSlider
                    min={MIN_BRIGHTNESS}
                    max={MAX_BRIGHTNESS}
                    step={BRIGHTNESS_STEP}
                    value={brightness}
                    data-testid="slider-brightness"
                    onChange={(e) => setBrightness(Number(e.target.value))}
                  />
                </label>
                <label className={styles.slider}>
                  <span className={styles.sliderHead}>
                    입자 속도
                    <span className={styles.value} data-testid="value-speed">
                      ×{speed.toFixed(1)}
                    </span>
                  </span>
                  <RangeSlider
                    min={MIN_SPEED}
                    max={MAX_SPEED}
                    step={SPEED_STEP}
                    value={speed}
                    data-testid="slider-speed"
                    onChange={(e) => setSpeed(Number(e.target.value))}
                  />
                </label>
              </aside>
            )}
            {shapeOpen && (
              // 팔 모양 막대: 위치를 다시 만들지 않고 계산 식의 값만 바꾼다
              <aside id="orbit-shape-panel" className={styles.sidePanel} aria-label="타원">
                <p className={styles.sideTitle}>타원</p>
                <label className={styles.slider}>
                  <span className={styles.sliderHead}>
                    타원 정도
                    <span className={styles.value} data-testid="value-ellipticity">
                      {shape.ellipticity.toFixed(2)}
                    </span>
                  </span>
                  <RangeSlider
                    min={MIN_ELLIPTICITY}
                    max={MAX_ELLIPTICITY}
                    step={ELLIPTICITY_STEP}
                    value={shape.ellipticity}
                    data-testid="slider-ellipticity"
                    onChange={(e) => {
                      const ellipticity = Number(e.target.value)
                      setShape((value) => ({ ...value, ellipticity }))
                    }}
                  />
                </label>
                <label className={styles.slider}>
                  <span className={styles.sliderHead}>
                    비틀림
                    <span className={styles.value} data-testid="value-twist">
                      {shape.twist.toFixed(1)}
                    </span>
                  </span>
                  <RangeSlider
                    min={MIN_TWIST}
                    max={MAX_TWIST}
                    step={TWIST_STEP}
                    value={shape.twist}
                    data-testid="slider-twist"
                    onChange={(e) => {
                      const twist = Number(e.target.value)
                      setShape((value) => ({ ...value, twist }))
                    }}
                  />
                </label>
              </aside>
            )}
            {metricsOpen && (
              <aside id="orbit-metrics-panel" className={styles.sidePanel} aria-label="성능">
                <p className={styles.sideTitle}>성능 (최근 {WINDOW}프레임)</p>
                <dl className={styles.metrics} data-testid="metrics">
                  <div>
                    <dt>FPS</dt>
                    <dd ref={slot('fps')} data-testid="metric-fps">
                      -
                    </dd>
                  </div>
                  <div>
                    <dt>프레임 시간 평균</dt>
                    <dd ref={slot('frameMean')}>-</dd>
                  </div>
                  <div>
                    <dt>프레임 시간 최악 5%</dt>
                    <dd ref={slot('frameWorst')}>-</dd>
                  </div>
                  <div>
                    <dt>연산 (JS, 위치 계산)</dt>
                    <dd ref={slot('compute')} data-testid="metric-compute">
                      -
                    </dd>
                  </div>
                  <div>
                    <dt>업로드 (JS 호출)</dt>
                    <dd ref={slot('upload')} data-testid="metric-upload">
                      -
                    </dd>
                  </div>
                  <div>
                    <dt>그리기 (JS 호출)</dt>
                    <dd ref={slot('draw')} data-testid="metric-draw">
                      -
                    </dd>
                  </div>
                  <div>
                    <dt>GPU 시간</dt>
                    <dd ref={slot('gpu')} data-testid="metric-gpu">
                      -
                    </dd>
                  </div>
                  <div>
                    <dt>JS 힙</dt>
                    <dd ref={slot('heap')}>-</dd>
                  </div>
                  <div>
                    <dt>JS 배열</dt>
                    <dd ref={slot('js')}>-</dd>
                  </div>
                  <div>
                    <dt>GPU 버퍼</dt>
                    <dd ref={slot('gpuBuffer')}>-</dd>
                  </div>
                  <div>
                    <dt>화면 버퍼 (추가)</dt>
                    <dd ref={slot('screenBuffer')} data-testid="metric-screen">
                      -
                    </dd>
                  </div>
                  <div>
                    <dt>해상도</dt>
                    <dd ref={slot('size')}>-</dd>
                  </div>
                  <div>
                    <dt>그리는 점 수</dt>
                    <dd ref={slot('points')} data-testid="metric-points">
                      -
                    </dd>
                  </div>
                </dl>
                <p className={styles.note}>
                  JS 시간은 명령을 넣는 시간일 뿐이라 GPU 가 실제로 쓴 시간(GPU 시간)과 다릅니다.
                  메모리의 GPU 버퍼는 개수로, 화면 버퍼는 해상도로 계산한 값이고, JS 힙은 Chrome
                  에서만 보입니다.
                </p>
              </aside>
            )}
          </div>
        )}
      </div>
    </>
  )
}
