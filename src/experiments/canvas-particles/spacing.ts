import type { Particle } from './physics.ts'

/** 겹친 만큼 한 번에 바로잡는 비율. 1 이면 한 번에 다 벌리지만 빽빽한 곳에서 서로 튕겨 떨리기 쉽다 */
const RELAXATION = 0.5

/**
 * 서로 `spacing`(px) 보다 가까운 입자들을 겹친 만큼 반대쪽으로 밀어서 벌린다(위치만 옮기고 속도는 그대로).
 * 입자는 서로를 모르고 마우스 쪽으로만 가기 때문에, 마우스를 천천히 움직이면 모두 같은 한 점에 쌓여서 영영 안
 * 퍼진다. 가까운 입자끼리만 밀어내면 쌓일 수 없어서 둘레 바깥쪽으로 두껍게 퍼진다.
 *
 * 입자를 `spacing` 크기의 격자 칸에 나눠 담고 이웃 칸만 비교해서, 입자가 많아도 비용이 입자 수에 비례한다.
 * 정확히 같은 자리의 두 입자는 방향이 없으니 입자 번호로 정한 서로 다른 방향으로 민다. 화면 밖으로는 안 나간다.
 * `iterations` 번 되풀이하며, `spacing` 이 0 이하이면 아무것도 안 한다.
 */
export function separateParticles(
  particles: Particle[],
  spacing: number,
  width: number,
  height: number,
  iterations = 4,
) {
  if (!(spacing > 0)) return
  for (let iteration = 0; iteration < iterations; iteration++) {
    const cells = new Map<number, number[]>()
    particles.forEach((p, i) => {
      const key = cellKey(Math.floor(p.x / spacing), Math.floor(p.y / spacing))
      const cell = cells.get(key)
      if (cell) cell.push(i)
      else cells.set(key, [i])
    })
    particles.forEach((a, i) => {
      const cx = Math.floor(a.x / spacing)
      const cy = Math.floor(a.y / spacing)
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (const j of cells.get(cellKey(cx + ox, cy + oy)) ?? []) {
            if (j > i) pushApart(a, particles[j], i, j, spacing)
          }
        }
      }
    })
    for (const p of particles) {
      p.x = Math.min(Math.max(p.x, 0), width)
      p.y = Math.min(Math.max(p.y, 0), height)
    }
  }
}

/** 격자 칸 번호를 하나의 숫자로 (칸 번호는 음수일 수도 있다) */
function cellKey(cx: number, cy: number): number {
  return cx * 1_000_003 + cy
}

/** 두 입자가 `spacing` 보다 가까우면 겹친 만큼의 절반씩 서로 반대쪽으로 민다 */
function pushApart(a: Particle, b: Particle, i: number, j: number, spacing: number) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d = Math.hypot(dx, dy)
  if (d >= spacing) return
  // 정확히 같은 자리면 번호로 정한 방향 (서로 다른 쌍은 서로 다른 방향이 되도록)
  const angle = i * 2.399963 + j * 0.754877
  const ux = d > 1e-9 ? dx / d : Math.cos(angle)
  const uy = d > 1e-9 ? dy / d : Math.sin(angle)
  const push = ((spacing - d) / 2) * RELAXATION
  a.x -= ux * push
  a.y -= uy * push
  b.x += ux * push
  b.y += uy * push
}
