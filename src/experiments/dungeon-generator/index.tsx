import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import DungeonMap from '@/experiments/dungeon-generator/DungeonMap'
import RoomPreview from '@/experiments/dungeon-generator/RoomPreview'
import SeedBar, { type CopyState } from '@/experiments/dungeon-generator/SeedBar'
import HistoryList from '@/experiments/dungeon-generator/HistoryList'
import { generateDungeon } from '@/experiments/dungeon-generator/generate'
import { isValidSeed, randomSeed, resolveSeedParam } from '@/experiments/dungeon-generator/seed'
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
  // 입력창에서 고치는 중인 글자. 적용된 시드가 바뀌면 버리고 적용된 시드를 보여 준다
  const [draft, setDraft] = useState<{ base: string; text: string } | null>(null)
  // 적용된 시드가 바뀌는 순간 버린다. (나중에 같은 시드로 돌아와도 예전 글자가 되살아나지 않게)
  if (draft !== null && draft.base !== applied) setDraft(null)
  const input = draft !== null && draft.base === applied ? draft.text : applied
  const [copyState, setCopyState] = useState<CopyState>('idle')

  // 화면에 나온 시드의 기록. 이 브라우저에만 저장돼서 새로고침해도 남는다
  const [history, setHistory] = useState(() => loadHistory(browserStorage()))
  // 처음 보는 시드는 맨 앞에 넣는다. 이미 목록에 있는 시드(히스토리에서 고른 것 포함)는 자리를 옮기지 않는다
  if (!history.includes(applied)) setHistory(addToHistory(history, applied))
  useEffect(() => saveHistory(browserStorage(), history), [history])

  // 주소가 비었거나 형식이 틀렸거나 소문자면 지금 쓰는 시드로 고쳐 쓴다. 주소 기록은 쌓지 않는다
  useEffect(() => {
    if (params.get('seed') !== applied) setParams({ seed: applied }, { replace: true })
  }, [applied, params, setParams])

  // "복사됨"/"복사 실패" 표시는 잠깐 보였다가 사라진다
  useEffect(() => {
    if (copyState === 'idle') return
    const timer = window.setTimeout(() => setCopyState('idle'), 1500)
    return () => window.clearTimeout(timer)
  }, [copyState])

  const result = useMemo(() => {
    try {
      return { dungeon: generateDungeon(applied) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, [applied])

  const apply = (seed: string) => setParams({ seed }, { replace: true })

  const copyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?seed=${applied}`
    // 클립보드를 쓸 수 없는 환경에서 바로 던져지는 오류도 실패로 다룬다
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(url))
      .then(
        () => setCopyState('copied'),
        () => setCopyState('failed'),
      )
  }

  return (
    <div className={styles.root}>
      <SeedBar
        value={input}
        canGenerate={isValidSeed(input)}
        copyState={copyState}
        onChange={(text) => setDraft({ base: applied, text })}
        onGenerate={() => apply(input)}
        onRandom={() => apply(randomSeed())}
        onCopyLink={copyLink}
      />
      <HistoryList
        history={history}
        current={applied}
        onPick={apply}
        onClear={() => setHistory([applied])}
      />
      <div className={styles.body}>
        <div className={styles.mapWrap}>
          {result.dungeon ? (
            <DungeonMap dungeon={result.dungeon} />
          ) : (
            <p role="alert" className={styles.error}>
              던전을 만들지 못했어요. {result.error}
            </p>
          )}
        </div>
        <RoomPreview />
      </div>
    </div>
  )
}
