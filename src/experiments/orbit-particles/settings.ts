import {
  COUNT_STEPS,
  DEFAULT_COUNT_INDEX,
  MAX_COUNT,
  type ColorDepth,
  type UpdateMode,
} from './metrics.ts'
import {
  DEFAULT_PRESET,
  DEFAULT_SPEED,
  DEFAULT_SPIRAL,
  MAX_ELLIPTICITY,
  MAX_SPEED,
  MAX_TWIST,
  MIN_ELLIPTICITY,
  MIN_SPEED,
  MIN_TWIST,
  PRESETS,
  type Preset,
  type SpiralShape,
} from './orbit.ts'

/** 기본 갱신 방식 */
export const DEFAULT_MODE: UpdateMode = 'gpu'
/** 기본 색 정밀도. 16비트를 지원하지 않는 곳에서는 8비트로 그린다(`usableDepth`) */
export const DEFAULT_COLOR_DEPTH: ColorDepth = 16
/** 입자 밝기 막대의 범위, 단계, 기본값 */
export const MIN_BRIGHTNESS = 0.2
export const MAX_BRIGHTNESS = 2
export const BRIGHTNESS_STEP = 0.1
export const DEFAULT_BRIGHTNESS = 1

/** 옵션 패널에서 고르는 값 */
export interface Settings {
  preset: Preset
  count: number
  brightness: number
  speed: number
  shape: SpiralShape
  lens: boolean
  mode: UpdateMode
  /** 고른 색 정밀도. 지원하지 않아 8비트로 그리더라도 고른 값은 그대로 둔다 */
  colorDepth: ColorDepth
}

export const DEFAULT_SETTINGS: Settings = {
  preset: DEFAULT_PRESET,
  count: COUNT_STEPS[DEFAULT_COUNT_INDEX],
  brightness: DEFAULT_BRIGHTNESS,
  speed: DEFAULT_SPEED,
  shape: DEFAULT_SPIRAL,
  lens: false,
  mode: DEFAULT_MODE,
  colorDepth: DEFAULT_COLOR_DEPTH,
}

export const STORAGE_KEY = 'lab2611:orbit-particles:settings'

/** localStorage 중 쓰는 부분만. 검증 스크립트에서는 가짜 저장소를 넣는다 */
export interface SettingsStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** 객체면 그대로, 아니면 빈 객체 */
function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** 유한한 숫자면 범위 안으로 맞추고, 아니면 기본값 */
function numberIn(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

/** `choices` 에 있는 값이면 그대로, 아니면 기본값 */
function oneOf<T>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.includes(value as T) ? (value as T) : fallback
}

/**
 * 저장된 입자 수: 그 방식의 한계(`MAX_COUNT`)보다 크면 한계로(최대를 줄이기 전에 저장해서 지금의 단계에 없는 개수도),
 * 그 아래에서는 지금의 단계에 있는 값만 받는다
 */
function savedCount(value: unknown, mode: UpdateMode, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > MAX_COUNT[mode]) {
    return MAX_COUNT[mode]
  }
  return oneOf<number>(value, COUNT_STEPS, fallback)
}

/**
 * 저장된 글자를 설정으로 되돌린다. 항목마다 따로 검사해서, 없거나 망가진 항목은 기본값이 되고 범위를 벗어난 숫자는 범위 끝으로 맞춘다.
 * 입자 수를 읽는 법은 `savedCount`. 돌려주는 객체는 늘 새것이다.
 */
export function parseSettings(raw: string | null): Settings {
  let value: unknown = null
  try {
    value = raw === null ? null : JSON.parse(raw)
  } catch {
    // 망가진 글자: 모두 기본값
  }
  const saved = asRecord(value)
  const shape = asRecord(saved.shape)
  const base = DEFAULT_SETTINGS
  const mode = oneOf<UpdateMode>(saved.mode, ['cpu', 'gpu'], base.mode)
  return {
    preset: oneOf(saved.preset, PRESETS, base.preset),
    count: savedCount(saved.count, mode, base.count),
    brightness: numberIn(saved.brightness, MIN_BRIGHTNESS, MAX_BRIGHTNESS, base.brightness),
    speed: numberIn(saved.speed, MIN_SPEED, MAX_SPEED, base.speed),
    shape: {
      ellipticity: numberIn(
        shape.ellipticity,
        MIN_ELLIPTICITY,
        MAX_ELLIPTICITY,
        base.shape.ellipticity,
      ),
      twist: numberIn(shape.twist, MIN_TWIST, MAX_TWIST, base.shape.twist),
    },
    lens: typeof saved.lens === 'boolean' ? saved.lens : base.lens,
    mode,
    colorDepth: oneOf<ColorDepth>(saved.colorDepth, [8, 16], base.colorDepth),
  }
}

/** `base` 와 다른 항목만 담은 객체 */
function changedFrom<T extends object>(value: T, base: T): Partial<T> {
  const changed: Partial<T> = {}
  for (const key of Object.keys(base) as (keyof T)[]) {
    if (value[key] !== base[key]) changed[key] = value[key]
  }
  return changed
}

/** 브라우저 저장소. 사생활 보호 모드 등으로 접근 자체가 막히면 null */
export function browserStorage(): SettingsStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** 저장소에서 설정을 읽는다. 저장소가 없거나 읽기에 실패하면 기본값 */
export function loadSettings(storage: SettingsStorage | null): Settings {
  try {
    return parseSettings(storage?.getItem(STORAGE_KEY) ?? null)
  } catch {
    return parseSettings(null)
  }
}

/**
 * 설정을 저장한다. **기본값과 다른 항목만** 담아서, 코드의 기본값을 바꾸면 손대지 않은 항목은 새 기본값을 따른다.
 * 실패해도 화면은 계속 쓸 수 있어야 하므로 조용히 넘어간다.
 */
export function saveSettings(storage: SettingsStorage | null, settings: Settings): void {
  const { shape, ...values } = settings
  const { shape: baseShape, ...baseValues } = DEFAULT_SETTINGS
  const changedShape = changedFrom(shape, baseShape)
  const saved = {
    ...changedFrom(values, baseValues),
    ...(Object.keys(changedShape).length > 0 ? { shape: changedShape } : {}),
  }
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(saved))
  } catch {
    // 저장 공간이 없거나 막힌 경우: 이번 방문 동안만 기억한다
  }
}
