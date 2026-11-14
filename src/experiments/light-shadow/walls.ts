import type { Segment } from './geometry.ts'
import type { Bounds } from './visibility.ts'

/**
 * 처음 놓여 있는 벽. 그림자를 바로 볼 수 있게 세로 벽 하나, 비스듬한 벽 하나, ㄱ자 하나를
 * 캔버스 크기에 비례해 놓는다.
 */
export function defaultWalls({ width, height }: Bounds): Segment[] {
  const at = (x: number, y: number) => ({ x: x * width, y: y * height })
  return [
    // 세로 벽
    { a: at(0.62, 0.18), b: at(0.62, 0.5) },
    // 비스듬한 벽
    { a: at(0.2, 0.7), b: at(0.38, 0.5) },
    // ㄱ자
    { a: at(0.75, 0.62), b: at(0.75, 0.88) },
    { a: at(0.75, 0.88), b: at(0.9, 0.88) },
  ]
}
