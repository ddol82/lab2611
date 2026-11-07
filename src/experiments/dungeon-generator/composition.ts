import type { CountChoice, DungeonConfig, SpecialKind, Variation } from './config.ts'
import { createRng, type Rng } from './rng.ts'
import type { DungeonDraft } from './types.ts'

/** 시드 하나에서 정해진 구성. specials 는 variation 에 있는 종류만 담는다 */
export interface Composition {
  totalCells: number
  specials: Partial<Record<SpecialKind, number>>
}

/** 가중치대로 후보 하나를 고른다. 난수를 한 번만 쓴다 */
function pickWeighted(rng: Rng, choices: readonly CountChoice[]): number {
  const total = choices.reduce((sum, c) => sum + c.weight, 0)
  let point = rng.next() * total
  for (const choice of choices) {
    if (point < choice.weight) return choice.count
    point -= choice.weight
  }
  return choices[choices.length - 1].count // 부동소수 오차로 끝을 넘어간 경우
}

/**
 * 시드에서 구성(총 칸 수와 종류별 개수)을 정한다. 던전을 만드는 난수(시도 번호별)와는 따로 뽑아서
 * 재시도해도 구성이 바뀌지 않고, 구성을 뽑는 방식이 배치에 영향을 주지 않는다.
 */
export function rollComposition(seed: string, variation: Variation): Composition {
  const rng = createRng(`${seed}:composition`, 0)
  const totalCells = pickWeighted(rng, variation.totalCells)
  const specials: Partial<Record<SpecialKind, number>> = {}
  for (const kind of Object.keys(variation.specials) as SpecialKind[]) {
    specials[kind] = pickWeighted(rng, variation.specials[kind]!)
  }
  return { totalCells, specials }
}

/** 시드에서 정한 구성을 채운 설정을 돌려준다. variation 이 없으면 설정을 그대로 돌려준다 */
export function resolveConfig(seed: string, config: DungeonConfig): DungeonConfig {
  if (config.variation === null) return config
  const composition = rollComposition(seed, config.variation)
  return {
    ...config,
    totalCells: composition.totalCells,
    specials: config.specials.map((spec) => ({
      ...spec,
      count: composition.specials[spec.kind] ?? spec.count,
    })),
  }
}

/** 완성된 던전에서 구성을 다시 센다 (rollComposition 의 결과와 맞춰 보는 용도) */
export function compositionOf(dungeon: DungeonDraft, variation: Variation): Composition {
  const cellsOf = (kind: SpecialKind) =>
    dungeon.rooms.filter((r) => r.kind === kind).reduce((sum, r) => sum + r.cells.length, 0)
  const specials: Partial<Record<SpecialKind, number>> = {}
  for (const kind of Object.keys(variation.specials) as SpecialKind[])
    specials[kind] = cellsOf(kind)
  return { totalCells: dungeon.rooms.reduce((sum, r) => sum + r.cells.length, 0), specials }
}
