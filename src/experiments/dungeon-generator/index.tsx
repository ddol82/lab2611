import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import DungeonMap from '@/experiments/dungeon-generator/DungeonMap'
import RoomPreview from '@/experiments/dungeon-generator/RoomPreview'
import SeedBar from '@/experiments/dungeon-generator/SeedBar'
import { generateDungeon } from '@/experiments/dungeon-generator/generate'
import {
  isValidSeed,
  normalizeSeedInput,
  randomSeed,
  resolveSeedParam,
} from '@/experiments/dungeon-generator/seed'
import styles from './DungeonGenerator.module.css'

type CopyState = 'idle' | 'copied' | 'failed'

export default function DungeonGenerator() {
  const [params, setParams] = useSearchParams()
  // 주소에 유효한 시드가 있으면 그 시드로, 없거나 형식이 틀리면 랜덤 시드로 시작한다
  const [applied, setApplied] = useState(() => resolveSeedParam(params.get('seed')) ?? randomSeed())
  const [input, setInput] = useState(applied)
  const [copyState, setCopyState] = useState<CopyState>('idle')

  // 주소의 seed 를 지금 적용된 시드와 맞춘다. 주소 기록이 쌓이지 않게 바꿔 쓴다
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

  const apply = (seed: string) => {
    setInput(seed)
    setApplied(seed)
  }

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
        onChange={(raw) => setInput(normalizeSeedInput(raw))}
        onGenerate={() => apply(input)}
        onRandom={() => apply(randomSeed())}
        onCopyLink={copyLink}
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
