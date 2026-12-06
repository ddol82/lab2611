import type { Game } from './game.ts'
import { saveGame } from './save.ts'
import type { GameStorage } from './storage.ts'

/** 처음 바뀐 뒤 이만큼(ms) 지나면 그때까지의 가장 최근 값을 한 번 쓴다 */
export const AUTOSAVE_DELAY_MS = 500

/** 시간 예약. 검증 스크립트에서는 가짜 시계를 넣는다 */
export interface Timers {
  set(run: () => void, ms: number): unknown
  clear(handle: unknown): void
}

const realTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export interface Autosave {
  /** 저장할 값을 알린다. 기다리는 중이 아니면 기다리기 시작하고, 이미 기다리는 중이면 값만 최근 것으로 바꾼다(시간은 다시 세지 않는다) */
  request(game: Game): void
  /** 아직 쓰지 않은 값이 있으면 지금 쓴다. 탭을 닫거나 화면에서 사라질 때 부른다 */
  flush(): void
  /** 기다리지 않고 이 값을 지금 쓴다. 아직 쓰지 않은 값은 이 값으로 대신한다 */
  saveNow(game: Game): void
}

/**
 * 자동 저장. 강화를 꾹 누르거나 공격속도가 빠를 때 바뀔 때마다 쓰면 너무 자주 쓰므로,
 * 처음 바뀐 시점부터 `delayMs` 뒤에 한 번만 쓴다. 기다리는 동안 더 바뀌어도 시간을 다시 세지 않아서,
 * 연속해서 바뀌는 중에도 `delayMs` 마다 쓰고 잃는 양은 많아야 `delayMs` 만큼이다.
 */
export function createAutosave(
  storage: GameStorage | null,
  delayMs: number = AUTOSAVE_DELAY_MS,
  timers: Timers = realTimers,
): Autosave {
  let pending: Game | null = null
  let handle: unknown = null

  function flush() {
    if (handle !== null) {
      timers.clear(handle)
      handle = null
    }
    if (pending === null) return
    const game = pending
    pending = null
    saveGame(storage, game)
  }

  return {
    request(game) {
      pending = game
      if (handle === null) {
        handle = timers.set(() => {
          handle = null
          flush()
        }, delayMs)
      }
    },
    flush,
    saveNow(game) {
      pending = game
      flush()
    },
  }
}
