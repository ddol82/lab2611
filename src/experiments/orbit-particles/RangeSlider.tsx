import type { CSSProperties, InputHTMLAttributes } from 'react'
import { rangeFraction } from './slider.ts'
import styles from './OrbitParticles.module.css'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max'> & {
  value: number
  min: number
  max: number
  /** 고를 수 있는 마지막 값. `max` 보다 작으면 그 너머를 빗금으로 칠한다(막는 것은 `onChange` 쪽에서 한다) */
  limit?: number
}

/** 이 실험의 막대. 채운 구간과 고를 수 없는 구간의 자리를 CSS 변수(0~1)로 넘긴다 */
export function RangeSlider({ value, min, max, limit = max, ...rest }: Props) {
  const place = {
    '--fill': rangeFraction(value, min, max),
    '--limit': rangeFraction(limit, min, max),
  } as CSSProperties
  return (
    <input
      {...rest}
      type="range"
      className={styles.range}
      data-limited={limit < max || undefined}
      min={min}
      max={max}
      value={value}
      style={place}
    />
  )
}
