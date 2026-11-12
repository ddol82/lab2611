/** 누르고 있을 때 첫 반복까지 기다리는 시간 */
export const HOLD_DELAY_MS = 400
/** 첫 반복 뒤의 반복 간격. 가속은 없다 */
export const HOLD_INTERVAL_MS = 20

/** 버튼을 heldMs 동안 누르고 있을 때 일어난 구매 횟수. 누른 순간의 1회를 포함한다 */
export function purchasesAfterHold(heldMs: number): number {
  const held = Math.max(0, heldMs)
  if (held < HOLD_DELAY_MS) return 1
  return 2 + Math.floor((held - HOLD_DELAY_MS) / HOLD_INTERVAL_MS)
}

/** 이미 purchasesDone 번 구매했을 때 다음 구매까지 기다릴 시간(ms). 첫 구매 뒤에는 HOLD_DELAY_MS, 그 뒤로는 HOLD_INTERVAL_MS */
export function nextRepeatDelay(purchasesDone: number): number {
  return purchasesDone <= 1 ? HOLD_DELAY_MS : HOLD_INTERVAL_MS
}

/** 누른 채로 버튼 가장자리에서 이 거리(px)를 넘게 멀어지면 반복이 끊긴다 */
export const HOLD_CANCEL_DISTANCE_PX = 20

/** 버튼의 위치(`getBoundingClientRect()` 의 일부) */
export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/** (x, y) 에서 rect 가장자리까지의 직선거리. rect 안쪽이면 0 */
export function distanceToRect(x: number, y: number, rect: Rect): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right)
  const dy = Math.max(rect.top - y, 0, y - rect.bottom)
  return Math.hypot(dx, dy)
}

/** 누른 채 (x, y) 까지 움직였을 때 롱터치 반복이 끊겨야 하는가 */
export function isHoldBroken(x: number, y: number, rect: Rect): boolean {
  return distanceToRect(x, y, rect) > HOLD_CANCEL_DISTANCE_PX
}
