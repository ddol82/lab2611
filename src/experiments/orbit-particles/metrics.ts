import type { SpiralShape } from './orbit.ts'

/**
 * 입자 수 슬라이더의 단계(슬라이더는 이 배열의 번호를 고른다): 1천부터 100만까지 1·2·5 간격, 그 위는 100만 간격으로 500만까지.
 * 갱신 방식마다 고를 수 있는 한계는 `MAX_COUNT`
 */
export const COUNT_STEPS = [
  1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 3000000, 4000000,
  5000000,
] as const
/** 기본 단계(10만 개) */
export const DEFAULT_COUNT_INDEX = 6

/** 입자 수를 짧은 글자로: 1천, 2천, …, 10만, …, 500만 */
export function countLabel(count: number): string {
  if (count >= 10000) return `${count / 10000}만`
  if (count >= 1000) return `${count / 1000}천`
  return String(count)
}

/** 입자 구역을 접었을 때 보이는 요약: 개수, 밝기 배율, 속도 배율 */
export function particleSummary(count: number, brightness: number, speed: number): string {
  return `${countLabel(count)}개 · 밝기 ×${brightness.toFixed(1)} · 속도 ×${speed.toFixed(1)}`
}

/** 타원 구역(나선 은하)을 접었을 때 보이는 요약: 타원 정도, 비틀림 */
export function spiralSummary(shape: SpiralShape): string {
  return `타원 정도 ${shape.ellipticity.toFixed(2)} · 비틀림 ${shape.twist.toFixed(1)}`
}

/** 위치를 어디서 갱신하는가: CPU(JS 가 매 프레임 계산해서 올림) / GPU(정점 셰이더가 시간으로 계산) */
export type UpdateMode = 'cpu' | 'gpu'

/**
 * 방식마다 고를 수 있는 가장 많은 입자 수(`COUNT_STEPS` 에 있는 값). 렌더러의 버퍼도 방식별로 이만큼 잡는다.
 * CPU 갱신은 100만 개에서도 한 프레임에 100ms 안팎이 걸려서 그 위를 막는다
 */
export const MAX_COUNT: Readonly<Record<UpdateMode, number>> = { cpu: 1000000, gpu: 5000000 }
/** 갱신 방식을 바꿀 때 이보다 많이 고른 상태면 이 개수로 낮춘다(`COUNT_STEPS` 에 있고 두 방식의 한계 안) */
export const MODE_SWITCH_COUNT = 500000

/** 개수가 슬라이더의 몇 번째 단계인지. 단계에 없으면 -1 */
export function countIndexOf(count: number): number {
  return (COUNT_STEPS as readonly number[]).indexOf(count)
}

/** 그 방식에서 고를 수 있는 마지막 단계의 번호 */
export function maxCountIndex(mode: UpdateMode): number {
  return countIndexOf(MAX_COUNT[mode])
}

/** 슬라이더에서 고른 단계 번호를 그 방식의 한계까지만 받는다. `blocked` 는 한계를 넘기려 했다는 뜻 */
export function limitCountIndex(
  mode: UpdateMode,
  index: number,
): { index: number; blocked: boolean } {
  const max = maxCountIndex(mode)
  return { index: Math.min(index, max), blocked: index > max }
}

/** 갱신 방식을 바꾼 뒤의 입자 수 */
export function countAfterModeSwitch(count: number): number {
  return Math.min(count, MODE_SWITCH_COUNT)
}

/** 한계를 넘기려 할 때 입자 수 막대 아래에 보이는 안내 */
export function limitNotice(mode: UpdateMode): string {
  return `${mode.toUpperCase()} 갱신은 ${countLabel(MAX_COUNT[mode])}개까지예요.`
}

/** GPU 쪽 버퍼가 입자 `capacity` 개에 차지하는 바이트. 두 방식 모두 입자당 4 float: GPU 갱신은 궤도 요소 4개, CPU 갱신은 위치 3개 + 반지름 1개 */
export function gpuBufferBytes(_mode: UpdateMode, capacity: number): number {
  return capacity * 4 * 4
}

/** JS 쪽 타입 배열이 차지하는 바이트. CPU 갱신은 궤도 요소 4개 + 위치 3개 float 를 계속 들고 있고, GPU 갱신은 GPU 에 올린 뒤 JS 쪽에 두지 않는다 */
export function jsBufferBytes(mode: UpdateMode, capacity: number): number {
  return mode === 'cpu' ? capacity * 7 * 4 : 0
}

/**
 * 색 정밀도: 입자를 겹쳐 그리는 화면 버퍼가 색 하나에 쓰는 비트 수. 8 은 화면에 바로 그리고,
 * 16 은 더 정밀한 버퍼(16비트 소수)에 그린 다음 화면에 옮긴다(`renderer.ts`)
 */
export type ColorDepth = 8 | 16

/** 실제로 쓰는 정밀도: 16비트를 지원하지 않으면 고른 값과 상관없이 8비트 */
export function usableDepth(chosen: ColorDepth, highSupported: boolean): ColorDepth {
  return highSupported ? chosen : 8
}

/** 화면에 바로 그리는 것 말고 더 잡는 화면 버퍼의 바이트. 16비트는 화소마다 4색 × 2바이트 */
export function screenBufferBytes(depth: ColorDepth, width: number, height: number): number {
  return depth === 16 ? width * height * 8 : 0
}

/** 16비트에서 이 개수(`COUNT_STEPS` 에 있는 값)를 넘으면 점의 밝기를 개수에 반비례시켜 빛의 총량을 그대로 둔다 */
export const STEADY_LIGHT_COUNT = 200000

/** 개수의 제곱근에 반비례하는 밝기(0.02 ~ 1). 빛의 총량은 개수의 제곱근을 따라 늘어난다 */
function squareRootIntensity(count: number): number {
  return Math.min(1, Math.max(0.02, 0.75 * Math.sqrt(10000 / Math.max(1, count))))
}

/**
 * 입자 한 개의 밝기 배율(0~1). 입자는 겹쳐 그려서 개수가 늘수록 전체가 하얗게 되므로 개수에 따라 낮춘다.
 * - 8비트: 개수의 제곱근에 반비례. 많이 그리면 화면이 점점 밝아지지만, 점이 이보다 어두우면 8비트에서는 색이 깨진다.
 * - 16비트: `STEADY_LIGHT_COUNT` 까지는 8비트와 같고, 그 위로는 개수에 반비례해서 더 밝아지지 않는다(하한 없음).
 */
export function intensityFor(count: number, depth: ColorDepth): number {
  if (depth === 8 || count <= STEADY_LIGHT_COUNT) return squareRootIntensity(count)
  return (squareRootIntensity(STEADY_LIGHT_COUNT) * STEADY_LIGHT_COUNT) / count
}

/** 오름차순으로 정렬된 값에서 p(0~1) 번째 값. 순위 사이는 선형으로 잇는다. 비어 있으면 NaN */
export function percentile(sortedAscending: readonly number[], p: number): number {
  const n = sortedAscending.length
  if (n === 0) return Number.NaN
  const position = Math.min(1, Math.max(0, p)) * (n - 1)
  const low = Math.floor(position)
  const high = Math.ceil(position)
  const fraction = position - low
  return sortedAscending[low] + (sortedAscending[high] - sortedAscending[low]) * fraction
}

export interface Summary {
  count: number
  mean: number
  /** 95% 번째 값: 가장 느린 5% 프레임의 경계 */
  p95: number
  max: number
}

/** 최근 `capacity` 개의 값만 기억하는 고리 버퍼. 새 값을 넣을 때 객체를 만들지 않는다 */
export class RingStats {
  private readonly values: Float64Array
  private next = 0
  private size = 0

  constructor(capacity: number) {
    this.values = new Float64Array(capacity)
  }

  push(value: number): void {
    this.values[this.next] = value
    this.next = (this.next + 1) % this.values.length
    if (this.size < this.values.length) this.size += 1
  }

  clear(): void {
    this.next = 0
    this.size = 0
  }

  /** 기억하고 있는 값의 평균·95%·최대. 값이 없으면 null (읽을 때만 정렬해서 값을 새로 만든다) */
  summary(): Summary | null {
    if (this.size === 0) return null
    const sorted = Array.from(this.values.subarray(0, this.size)).sort((a, b) => a - b)
    let sum = 0
    for (const v of sorted) sum += v
    return {
      count: this.size,
      mean: sum / this.size,
      p95: percentile(sorted, 0.95),
      max: sorted[sorted.length - 1],
    }
  }
}

/** 평균 프레임 시간(ms)에서 FPS. 0 이하면 0 */
export function fpsFrom(meanFrameMs: number): number {
  return meanFrameMs > 0 ? 1000 / meanFrameMs : 0
}

/** 시간(ms)을 글자로: 소수 둘째 자리까지(100ms 이상은 첫째 자리까지). 값이 없으면 `-` */
export function formatMs(ms: number | null): string {
  if (ms === null || Number.isNaN(ms)) return '-'
  return ms >= 100 ? `${ms.toFixed(1)} ms` : `${ms.toFixed(2)} ms`
}

/** 용량을 글자로: B, KB, MB, GB (1024 단위). 값이 없으면 `-` */
export function formatBytes(bytes: number | null): string {
  if (bytes === null || Number.isNaN(bytes)) return '-'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = -1
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(1)} ${units[unit]}`
}
