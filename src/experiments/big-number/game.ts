import { ZERO, type Big } from './bigNumber.ts'
import { STATS } from './config.ts'
import { newDummy, type Dummy } from './dummy.ts'
import { newDummy2, type Dummy2 } from './dummy2.ts'

/** 게임 상태: 재화, 스탯 레벨, 두 더미. 이 브라우저에 저장되는 것이 이것이다 */
export interface Game {
  balance: Big
  /** STATS 와 같은 순서의 현재 레벨 */
  levels: number[]
  dummy: Dummy
  /** 체력이 레벨당 +10 으로 늘고 레벨이 큰 수인 두 번째 더미 */
  dummy2: Dummy2
}

/** 처음 시작하는(또는 초기화한) 게임 */
export function newGame(): Game {
  return {
    balance: ZERO,
    levels: STATS.map(() => 0),
    dummy: newDummy(),
    dummy2: newDummy2(),
  }
}
