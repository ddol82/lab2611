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
