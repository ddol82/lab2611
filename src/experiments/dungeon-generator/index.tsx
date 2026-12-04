import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import DungeonMap from '@/experiments/dungeon-generator/DungeonMap'
import RoomPreview, { type ActiveMove } from '@/experiments/dungeon-generator/RoomPreview'
import OptionsPanel from '@/experiments/dungeon-generator/OptionsPanel'
import SeedBar, { type CopyState } from '@/experiments/dungeon-generator/SeedBar'
import SeedList from '@/experiments/dungeon-generator/SeedList'
import {
  FAVORITE_LIMIT,
  canToggleFavorite,
  loadFavorites,
  saveFavorites,
  toggleFavorite,
} from '@/experiments/dungeon-generator/favoriteSeeds'
import {
  startExploration,
  stepThrough,
  teleportTo,
  type Exploration,
} from '@/experiments/dungeon-generator/exploration'
import { generateDungeon } from '@/experiments/dungeon-generator/generate'
import { loadMapPreview, saveMapPreview } from '@/experiments/dungeon-generator/mapPreview'
import {
  loadReducedMotion,
  resolveReducedMotion,
  saveReducedMotion,
  systemPrefersReducedMotion,
} from '@/experiments/dungeon-generator/motionPreference'
import { moveDuration, planMove, type Via } from '@/experiments/dungeon-generator/roomTransition'
import { isValidSeed, randomSeed, resolveSeedParam } from '@/experiments/dungeon-generator/seed'
import type { Dungeon } from '@/experiments/dungeon-generator/types'
import {
  addToHistory,
  browserStorage,
  loadHistory,
  saveHistory,
} from '@/experiments/dungeon-generator/seedHistory'
import styles from './DungeonGenerator.module.css'

export default function DungeonGenerator() {
  const [params, setParams] = useSearchParams()
  // 주소에 시드가 없거나 형식이 틀릴 때 대신 쓸 랜덤 시드. 이 화면이 열려 있는 동안 같은 값이다
  const [fallbackSeed] = useState(() => randomSeed())
  // 적용된 시드는 주소(?seed=)가 기준이다. 새로고침·뒤로 가기·다른 링크로 주소가 바뀌면 따라간다
  const applied = resolveSeedParam(params.get('seed')) ?? fallbackSeed
  // 입력창에 치는 중인 글자. 처음엔 비어 있고(지금 시드는 옵션 패널 첫 줄에 보인다), 적용된 시드가 바뀌면 버려서 다시 빈다
  const [draft, setDraft] = useState<{ base: string; text: string } | null>(null)
  // 적용된 시드가 바뀌는 순간 버린다. (나중에 같은 시드로 돌아와도 예전 글자가 되살아나지 않게)
  if (draft !== null && draft.base !== applied) setDraft(null)
  const input = draft !== null && draft.base === applied ? draft.text : ''
  const [copyState, setCopyState] = useState<CopyState>('idle')

  // 화면에 나온 시드의 기록. 이 브라우저에만 저장돼서 새로고침해도 남는다
  const [history, setHistory] = useState(() => loadHistory(browserStorage()))
  // 처음 보는 시드는 맨 앞에 넣는다. 이미 목록에 있는 시드(히스토리에서 고른 것 포함)는 자리를 옮기지 않는다
  if (!history.includes(applied)) setHistory(addToHistory(history, applied))
  useEffect(() => saveHistory(browserStorage(), history), [history])

  // 관심 시드: 직접 넣고 뺀다. 최근 시드와 달리 가득 차면 새 시드를 받지 않는다. 마찬가지로 이 브라우저에 저장된다
  const [favorites, setFavorites] = useState(() => loadFavorites(browserStorage()))
  useEffect(() => saveFavorites(browserStorage(), favorites), [favorites])

  // 주소가 비었거나 형식이 틀렸거나 소문자면 지금 쓰는 시드로 고쳐 쓴다. 주소 기록은 쌓지 않는다
  useEffect(() => {
    if (params.get('seed') !== applied) setParams({ seed: applied }, { replace: true })
  }, [applied, params, setParams])

  // 복사 버튼의 "완료"/"실패" 표시는 1초 동안 보였다가 원래 글자("복사")로 돌아간다
  useEffect(() => {
    if (copyState === 'idle') return
    const timer = window.setTimeout(() => setCopyState('idle'), 1000)
    return () => window.clearTimeout(timer)
  }, [copyState])

  const result = useMemo(() => {
    try {
      return { dungeon: generateDungeon(applied) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, [applied])

  // 움직임 줄이기: 처음엔 컴퓨터 설정을 따르고, 직접 바꾸면 그 값을 이 브라우저에 저장한다
  const [reducedMotion, setReducedMotion] = useState(() =>
    resolveReducedMotion(loadReducedMotion(browserStorage()), systemPrefersReducedMotion()),
  )
  const changeReducedMotion = (value: boolean) => {
    setReducedMotion(value)
    saveReducedMotion(browserStorage(), value)
  }

  // 임시 "맵 미리보기": 아직 모르는 방도 지도에 아주 투명하게 보여 줄지(시드 테스트용). 처음엔 꺼짐, 바꾸면 이 브라우저에 저장한다
  const [mapPreview, setMapPreview] = useState(() => loadMapPreview(browserStorage()))
  const changeMapPreview = (value: boolean) => {
    setMapPreview(value)
    saveMapPreview(browserStorage(), value)
  }

  // 탐색 상태: 던전이 새로 만들어지면(시드가 바뀌면) 버리고 시작방에서 다시 시작한다. 저장하지 않는다.
  // move 는 방금 방을 옮겼을 때 미리보기가 보여 줄 연출이다.
  const [walk, setWalk] = useState<{
    dungeon: Dungeon
    exploration: Exploration
    move: ActiveMove | null
  } | null>(null)
  const { dungeon } = result
  const exploration =
    dungeon === undefined
      ? null
      : walk?.dungeon === dungeon
        ? walk.exploration
        : startExploration(dungeon)
  const activeMove = walk !== null && walk.dungeon === dungeon ? walk.move : null

  // 방을 옮긴다. 지도는 곧바로 바뀌고, 연출이 있으면 끝날 때까지는 다음 이동을 받지 않는다
  const nextMoveId = useRef(0)
  const busyUntil = useRef(0)
  const go = (next: Exploration, via: Via) => {
    if (dungeon === undefined || exploration === null) return
    if (performance.now() < busyUntil.current) return
    const planned = planMove(dungeon, exploration, next, via, reducedMotion)
    if (planned !== null) busyUntil.current = performance.now() + moveDuration(planned)
    nextMoveId.current += 1
    setWalk({
      dungeon,
      exploration: next,
      move: planned === null ? null : { id: nextMoveId.current, move: planned },
    })
  }

  const apply = (seed: string) => setParams({ seed }, { replace: true })

  // 지금 시드의 8자리만 복사한다 (주소는 복사하지 않는다)
  const copySeed = () => {
    // 클립보드를 쓸 수 없는 환경에서 바로 던져지는 오류도 실패로 다룬다
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(applied))
      .then(
        () => setCopyState('copied'),
        () => setCopyState('failed'),
      )
  }

  return (
    <div className={styles.root}>
      <OptionsPanel
        seed={applied}
        reducedMotion={reducedMotion}
        onReducedMotionChange={changeReducedMotion}
        mapPreview={mapPreview}
        onMapPreviewChange={changeMapPreview}
      >
        <SeedBar
          value={input}
          canGenerate={isValidSeed(input)}
          copyState={copyState}
          isFavorite={favorites.includes(applied)}
          favoriteBlockedMessage={
            canToggleFavorite(favorites, applied)
              ? null
              : `관심 시드는 최대 ${FAVORITE_LIMIT}개예요`
          }
          onChange={(text) => setDraft({ base: applied, text })}
          onGenerate={() => {
            setDraft(null) // 같은 시드를 다시 만들어도 입력창은 비운다
            apply(input)
          }}
          onRandom={() => apply(randomSeed())}
          onCopySeed={copySeed}
          onToggleFavorite={() => setFavorites(toggleFavorite(favorites, applied))}
        />
      </OptionsPanel>
      <div className={styles.lists}>
        <SeedList
          title={`관심 시드 ${favorites.length}/${FAVORITE_LIMIT}`}
          seeds={favorites}
          current={applied}
          onPick={apply}
          emptyText="☆ 관심 추가 버튼으로 지금 보는 시드를 남겨 둘 수 있어요"
        />
        <SeedList
          title="최근 시드"
          seeds={history}
          current={applied}
          onPick={apply}
          onClear={() => setHistory([applied])}
        />
      </div>
      <div className={styles.body}>
        <div className={styles.mapWrap}>
          {dungeon && exploration ? (
            <DungeonMap
              dungeon={dungeon}
              exploration={exploration}
              showAll={mapPreview}
              onTeleport={(cell) => go(teleportTo(dungeon, exploration, cell), { kind: 'jump' })}
            />
          ) : (
            <p role="alert" className={styles.error}>
              던전을 만들지 못했어요. {result.error}
            </p>
          )}
        </div>
        {dungeon && exploration && (
          <RoomPreview
            key={dungeon.seed}
            dungeon={dungeon}
            exploration={exploration}
            move={activeMove}
            onEnter={(door) => go(stepThrough(dungeon, exploration, door), { kind: 'step', door })}
          />
        )}
      </div>
    </div>
  )
}
