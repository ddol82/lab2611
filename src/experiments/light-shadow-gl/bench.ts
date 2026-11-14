import type { Point } from '../light-shadow/geometry.ts'
import type { Bounds } from '../light-shadow/visibility.ts'

/** 프레임 시간 요약 (ms) */
export interface FrameStats {
  frames: number
  mean: number
  max: number
}

/** 프레임 시간 목록의 개수·평균·최댓값. 빈 목록은 모두 0 */
export function summarize(times: readonly number[]): FrameStats {
  if (times.length === 0) return { frames: 0, mean: 0, max: 0 }
  const sum = times.reduce((a, b) => a + b, 0)
  return { frames: times.length, mean: sum / times.length, max: Math.max(...times) }
}

/** 프레임마다 움직이는 거리의 대략값 (px) */
const BENCH_STEP = 5

/**
 * 벤치마크 `frame` 번째 프레임의 흰 빛 위치: 화면 가운데를 도는 원 위. 프레임마다 약 5px 움직여서
 * 매 프레임 흰 빛의 그림자를 다시 계산하게 만든다. 같은 프레임은 항상 같은 위치.
 */
export function benchLightPosition(frame: number, { width, height }: Bounds): Point {
  const radius = 0.25 * Math.min(width, height)
  const angle = (frame * BENCH_STEP) / radius
  return { x: width / 2 + radius * Math.cos(angle), y: height / 2 + radius * Math.sin(angle) }
}

/** 두 이미지의 차이 */
export interface ImageDiff {
  /** RGB 채널 절대차의 평균 (0~255) */
  meanAbsDiff: number
  /** RGB 채널 절대차의 최댓값 */
  maxDiff: number
  /** 한 채널이라도 threshold 를 넘게 다른 픽셀의 비율 (0~1) */
  bigRatio: number
}

/**
 * 같은 크기의 RGBA 이미지 두 장을 비교한다. 알파 채널은 비교하지 않는다.
 * 크기가 다르면 throw. 빈 이미지는 모두 0.
 */
export function compareImages(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  threshold: number,
): ImageDiff {
  if (a.length !== b.length) throw new Error('이미지 크기가 달라요')
  const pixels = a.length / 4
  if (pixels === 0) return { meanAbsDiff: 0, maxDiff: 0, bigRatio: 0 }
  let sum = 0
  let max = 0
  let big = 0
  for (let i = 0; i < a.length; i += 4) {
    let bigPixel = false
    for (let c = 0; c < 3; c++) {
      const diff = Math.abs(a[i + c] - b[i + c])
      sum += diff
      if (diff > max) max = diff
      if (diff > threshold) bigPixel = true
    }
    if (bigPixel) big++
  }
  return { meanAbsDiff: sum / (pixels * 3), maxDiff: max, bigRatio: big / pixels }
}
