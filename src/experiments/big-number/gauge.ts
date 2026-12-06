import type { Hit } from './combat.ts'

/** 포인터가 치기 영역 밖에 있을 때 게이지가 줄어드는 속도: 초당 1.0(1초에 100%) */
export const GAUGE_DRAIN_PER_SECOND = 1

export interface GaugeStep {
  /** 이번 프레임 뒤의 게이지 (0 이상 1 미만) */
  gauge: number
  /** 이번 프레임에 한 타를 쳤는가 */
  hit: boolean
}

/**
 * 자동 공격 게이지를 `dt` 초 진행한다. 게이지는 0 이상 1 미만이고, 가득 차면(1 이상) 한 타를 친다.
 * - 포인터를 올려 둔 동안(`hovering`)은 `dt ÷ 간격` 만큼 찬다. 한 프레임에 차는 양은 최대 1(= 한 간격)이라서, 프레임이 아무리
 *   길어져도(탭이 숨겨졌다 돌아올 때 등) 한 프레임에 최대 한 타이고 밀린 타가 쌓이지 않는다. 가득 차서 치면 1 을 빼고 남은 양은 넘긴다.
 * - 나가 있으면 `GAUGE_DRAIN_PER_SECOND` 씩 줄어 0 에서 멈추고, 치지 않는다.
 * - `dt` 가 0 이하이거나 숫자가 아니면 그대로다. 입력은 바꾸지 않는다.
 */
export function stepGauge(
  gauge: number,
  dt: number,
  hovering: boolean,
  intervalSeconds: number,
): GaugeStep {
  if (!(dt > 0)) return { gauge, hit: false }
  if (!hovering) return { gauge: Math.max(0, gauge - dt * GAUGE_DRAIN_PER_SECOND), hit: false }
  const gain = intervalSeconds > 0 ? Math.min(dt / intervalSeconds, 1) : 1
  const next = gauge + gain
  return next >= 1 ? { gauge: next - 1, hit: true } : { gauge: next, hit: false }
}

/** 체력 막대 아래의 흰 막대가 줄어드는 속도: 초당 1.0(1초에 100%) */
export const TRAIL_DRAIN_PER_SECOND = 1

/**
 * 체력이 줄 때 따라 내려오는 흰 막대의 비율(0~1)을 `dt` 초 진행한다. 체력 막대는 바로 줄고, 흰 막대는 `TRAIL_DRAIN_PER_SECOND` 씩
 * 천천히 내려와서 체력 막대에 닿으면 멈춘다. 체력이 흰 막대와 같거나 더 높으면(레벨이 올라 체력이 가득 참 등) 바로 체력을 따라간다.
 * `dt` 가 0 이하이거나 숫자가 아니면 내려오지 않는다. 입력은 바꾸지 않는다.
 */
export function stepTrail(trail: number, target: number, dt: number): number {
  if (target >= trail) return target
  if (!(dt > 0)) return trail
  return Math.max(target, trail - dt * TRAIL_DRAIN_PER_SECOND)
}

/**
 * 체력 비율이 `previous` 에서 `fraction` 으로 바뀐 뒤의 흰 막대 비율.
 * - 더미의 레벨이 바뀌었으면(`levelChanged`: 레벨을 깸, 초기화) 새 체력 비율이 이전보다 높든 낮든 흰 막대는 100% 에서 다시 시작해서
 *   새 체력 비율까지 내려온다. 이월된 피해로 새 레벨이 이전보다 낮은 비율에서 시작해도 이전 위치에서 시작하지 않는다.
 * - 레벨은 그대로인데 체력 비율이 올라갔으면(레벨 1 에서 초기화 등)도 100% 에서 다시 시작한다.
 * - 체력이 줄었거나 같으면 흰 막대는 그대로다(내려오는 것은 `stepTrail`).
 */
export function trailAfterChange(
  trail: number,
  previous: number,
  fraction: number,
  levelChanged: boolean,
): number {
  return levelChanged || fraction > previous ? 1 : trail
}

/**
 * 맞은 번쩍임 횟수. 마지막 타가 `previous` 에서 `last` 로 바뀐 뒤의 횟수를 돌려준다. 새 타가 들어와 마지막 타가 바뀔 때만 한 번 오르고,
 * 그대로거나 없어지면(더미 초기화) 그대로다. 타는 칠 때마다 새로 만들어지는 값이라 같은 피해여도 다른 타로 센다.
 * 번쩍임은 횟수가 0 보다 클 때만 그리고 횟수가 오를 때마다 처음부터 다시 시작하는데, 화면이 열릴 때는 횟수가 0 에서 시작해서
 * 저장된 더미(마지막 타가 이미 있음)를 불러와도 번쩍이지 않는다.
 */
export function flashesAfter(flashes: number, previous: Hit | null, last: Hit | null): number {
  return last !== null && last !== previous ? flashes + 1 : flashes
}
