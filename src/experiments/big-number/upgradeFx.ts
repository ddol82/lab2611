/** 한 스탯 줄의 강화 연출 상태. `flash` 가 오를 때마다 깜빡임을 처음부터 다시 시작한다(오버레이의 key 로 쓴다) */
export interface Fx {
  /** 레벨이 오를 때마다 오르는 횟수: 칸이 잠깐 밝아졌다 돌아온다 */
  flash: number
  /** 마지막 깜빡임이 티어 끝(마지막 티어면 최대 레벨)에 닿는 순간의 것이면 true: 칸이 완전히 하얘졌다 돌아온다 */
  full: boolean
}

/**
 * 레벨이 `prevLevel` 에서 `level` 로 바뀐 뒤의 연출 상태. 오르면 깜빡임이 한 번 더 일어나고, 그 깜빡임이 `cap`(지금 티어가 끝나는
 * 저장 레벨, 티어가 없거나 마지막 티어면 최대 레벨)에 처음 닿는 순간의 것이면 하얗게(`full`) 한다. 그대로거나 내려가면(초기화) 아무 연출도 없다. 입력은 바꾸지 않는다.
 */
export function fxAfter(fx: Fx, prevLevel: number, level: number, cap: number): Fx {
  if (!(level > prevLevel)) return fx
  return { flash: fx.flash + 1, full: level >= cap && prevLevel < cap }
}
