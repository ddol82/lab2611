import { useEffect, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { roomIdAt, type Exploration } from '@/experiments/dungeon-generator/exploration'
import { syncPulse } from '@/experiments/dungeon-generator/pulseSync'
import {
  FADE_MS,
  SLIDE_MS,
  slidePlan,
  type Move,
  type Point,
  type SlidePlan,
} from '@/experiments/dungeon-generator/roomTransition'
import {
  VIEW_CELLS,
  WALL,
  entryOffset,
  exitBox,
  ringBoxes,
  roomDoors,
  roomGridSize,
  scrollOffset,
  type RoomDoor,
  type Side,
} from '@/experiments/dungeon-generator/roomView'
import type { Cell, Dungeon, Room } from '@/experiments/dungeon-generator/types'
import styles from './DungeonGenerator.module.css'

const SIDE_NAME: Record<Side, string> = { N: '북쪽', E: '동쪽', S: '남쪽', W: '서쪽' }

/**
 * 칸 단위 길이를 창(상자) 크기에 대한 퍼센트로. 창은 바닥 8칸에 양쪽 벽 두께를 더한 VIEW_CELLS 칸을 보여 준다.
 * 판 위의 좌표 w 는 창 안에서 (w + WALL) 칸 자리에 놓이므로, 방 그림(벽 두께만큼 바깥까지 그린 svg)의
 * 왼쪽 위는 방 바닥의 왼쪽 위 좌표와 같은 퍼센트가 된다.
 */
const pct = (cells: number) => `${(cells / VIEW_CELLS) * 100}%`

/** 새로 시작한 연출. id 가 바뀌면 새 연출이다 */
export interface ActiveMove {
  id: number
  move: Move
}

interface RoomPreviewProps {
  dungeon: Dungeon
  exploration: Exploration
  /** 방금 방을 옮겼다면 보여 줄 연출. 없으면 바로 바뀐 방을 보여 준다 */
  move: ActiveMove | null
  /** 움직임 줄이기: 문 강조가 깜박이지 않는다 */
  reducedMotion: boolean
  /** 강조 효과: 꺼져 있으면 문은 마우스를 올릴 때만 강조된다 */
  highlight: boolean
  /** 문 칸을 눌렀을 때 (임시 이동 방식) */
  onEnter: (door: RoomDoor) => void
  /** 출구 방의 출구를 눌렀을 때 */
  onExit: () => void
  /** 출구로 나가는 중의 암전: 'closing' 은 까매지는 중, 'opening' 은 새 던전이 밝아지는 중. 이 동안 아무것도 누를 수 없다 */
  curtain: 'closing' | 'opening' | null
}

/** 지금 보여 주는 연출. 슬라이드는 두 방을 이어 붙인 판 위를 카메라가, 페이드는 방 하나가 투명해졌다 돌아온다 */
type Anim =
  | { id: number; kind: 'slide'; fromAt: Cell; plan: SlidePlan }
  | { id: number; kind: 'fade'; phase: 'out' | 'in'; fromAt: Cell; fromOffset: Point }

/** 문을 누르는 자리: 문 두 칸 × (바닥 안쪽으로 한 칸 + 벽 두께만큼 바깥) */
function doorBox(door: RoomDoor, size: number) {
  const length = 2
  const depth = 1 + WALL
  switch (door.side) {
    case 'N':
      return { x: door.offset, y: -WALL, width: length, height: depth }
    case 'S':
      return { x: door.offset, y: size - 1, width: length, height: depth }
    case 'W':
      return { x: -WALL, y: door.offset, width: depth, height: length }
    case 'E':
      return { x: size - 1, y: door.offset, width: depth, height: length }
  }
}

interface RoomGridProps {
  dungeon: Dungeon
  room: Room
  /** 판 위에서 이 방의 왼쪽 위 자리(칸 단위) */
  x: number
  y: number
  /** false 면 문을 누를 수 없다(연출 중) */
  interactive: boolean
  /** true 면 문 강조가 깜박이지 않는다(움직임 줄이기) */
  calm: boolean
  /** false 면 문을 평소에는 강조하지 않는다 */
  highlight: boolean
  onEnter: (door: RoomDoor) => void
  onExit: () => void
}

/** 방 하나의 안쪽: 바닥, 바깥 벽, 문. 칸 하나가 좌표 1이고, 벽은 바닥(0~size) 바깥 WALL 두께에 그린다 */
function RoomGrid({
  dungeon,
  room,
  x,
  y,
  interactive,
  calm,
  highlight,
  onEnter,
  onExit,
}: RoomGridProps) {
  const size = roomGridSize(room)
  const doors = roomDoors(dungeon, room.id)
  const { walls, secretWalls, openings } = ringBoxes(size, doors)
  const exit = exitBox(room)

  const floor = []
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      floor.push(
        <rect
          key={`${row},${col}`}
          className={(row + col) % 2 === 0 ? styles.floorA : styles.floorB}
          x={col}
          y={row}
          width={1}
          height={1}
        />,
      )
    }
  }

  return (
    <svg
      data-testid="room-grid"
      data-size={size}
      data-calm={calm || undefined}
      data-plain={!highlight || undefined}
      viewBox={`${-WALL} ${-WALL} ${size + 2 * WALL} ${size + 2 * WALL}`}
      role="group"
      aria-label="방 안쪽"
      className={styles.roomGrid}
      style={{ left: pct(x), top: pct(y), width: pct(size + 2 * WALL) }}
    >
      {floor}
      {/* 문 자리는 벽 대신 바닥을 벽 바깥 가장자리까지 이어서 칠한다. 색은 이웃한 바닥 칸과 번갈아 놓인다 */}
      {openings.map(({ row, col, shade, ...box }) => (
        <rect
          key={`opening-${row},${col}`}
          className={shade === 0 ? styles.floorA : styles.floorB}
          {...box}
        />
      ))}
      {walls.map((box, i) => (
        <rect key={`wall-${i}`} className={styles.wall} {...box} />
      ))}
      {secretWalls.map((box, i) => (
        <rect key={`secret-${i}`} className={styles.wallSecret} {...box} />
      ))}
      {/* 출구 방 가운데의 2×2 출구. 누르면 던전을 나가 새 시드로 바뀐다 */}
      {exit !== null && (
        <g data-testid="exit">
          <rect className={styles.exitTile} {...exit} rx={0.2} />
          {interactive && (
            <rect
              className={styles.exitHit}
              {...exit}
              rx={0.2}
              role="button"
              tabIndex={0}
              aria-label="출구"
              onClick={onExit}
              onKeyDown={(event: KeyboardEvent) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onExit()
                }
              }}
            />
          )}
        </g>
      )}
      {doors.map((door, i) => {
        const activate = () => onEnter(door)
        return (
          <g key={`door-${room.id}-${i}`} data-secret={door.secret}>
            {interactive && (
              <rect
                ref={door.secret ? undefined : syncPulse}
                className={door.secret ? styles.doorHitSecret : styles.doorHit}
                {...doorBox(door, size)}
                role="button"
                tabIndex={0}
                aria-label={
                  door.secret ? `${SIDE_NAME[door.side]} 벽` : `${SIDE_NAME[door.side]} 통로`
                }
                onClick={activate}
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    activate()
                  }
                }}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * 방 미리보기. 지금 서 있는 방의 안쪽을 8×8 칸 창으로 보여 준다.
 * 큰 방은 16×16 칸이고, 마우스 위치에 비례해 창이 움직인다. 문 칸을 누르면 건너편 방으로 간다.
 * 방을 옮기면 연출이 나온다: 통로는 카메라 이동(0.5초), 순간이동은 투명해졌다 나타남(0.5초 + 0.5초).
 * 연출 중에는 문과 마우스 스크롤을 잠근다.
 * 출구 방에는 가운데에 2×2 출구가 있고, 누르면 화면이 까매졌다가(curtain) 새 시드의 던전이 밝아진다.
 */
export default function RoomPreview({
  dungeon,
  exploration,
  move,
  reducedMotion,
  highlight,
  onEnter,
  onExit,
  curtain,
}: RoomPreviewProps) {
  // 마우스가 창 안 어디에 있는지(칸 단위). 서 있는 칸이 바뀌면 버리고 들어온 쪽 끝에서 다시 시작한다
  const [pointer, setPointer] = useState<{ at: Cell; x: number; y: number } | null>(null)
  // 직전에 서 있던 칸(연출이 어디서 출발하는지), 이미 시작한 연출, 지금 보여 주는 연출
  const [prevAt, setPrevAt] = useState(exploration.at)
  const [handledMove, setHandledMove] = useState(0)
  const [anim, setAnim] = useState<Anim | null>(null)

  const roomAt = (cell: Cell) => dungeon.rooms[roomIdAt(dungeon, cell)]
  /** 그 칸에 서 있을 때 창의 왼쪽 위(칸 단위): 마우스가 올라와 있으면 비례, 아니면 들어온 쪽 끝 */
  const offsetAt = (cell: Cell): Point => {
    const room = roomAt(cell)
    if (pointer !== null && pointer.at === cell) {
      const size = roomGridSize(room)
      return { x: scrollOffset(pointer.x, size), y: scrollOffset(pointer.y, size) }
    }
    return entryOffset(room, cell)
  }

  // 새 연출이 오면 직전 방의 모습(칸과 창 위치)을 붙잡아 두고 시작한다
  if (move !== null && move.id !== handledMove) {
    setHandledMove(move.id)
    const fromOffset = offsetAt(prevAt)
    setAnim(
      move.move.kind === 'slide'
        ? {
            id: move.id,
            kind: 'slide',
            fromAt: prevAt,
            plan: slidePlan(dungeon, move.move.door, fromOffset),
          }
        : { id: move.id, kind: 'fade', phase: 'out', fromAt: prevAt, fromOffset },
    )
  }
  if (prevAt !== exploration.at) setPrevAt(exploration.at)

  // 연출 시간표: 슬라이드는 0.5초 뒤 끝, 페이드는 0.5초에 방이 바뀌고 1초에 끝
  const animId = anim?.id ?? null
  const animKind = anim?.kind ?? null
  useEffect(() => {
    if (animId === null) return
    const timers: number[] = []
    if (animKind === 'slide') {
      timers.push(window.setTimeout(() => setAnim(null), SLIDE_MS))
    } else {
      timers.push(
        window.setTimeout(
          () => setAnim((cur) => (cur?.kind === 'fade' ? { ...cur, phase: 'in' } : cur)),
          FADE_MS,
        ),
      )
      timers.push(window.setTimeout(() => setAnim(null), FADE_MS * 2))
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [animId, animKind])

  const onMove = (event: MouseEvent<HTMLDivElement>) => {
    if (anim !== null) return
    const box = event.currentTarget.getBoundingClientRect()
    setPointer({
      at: exploration.at,
      // 상자는 바닥 8칸 + 양쪽 벽 두께라서, 바닥 8칸 기준 위치(0~8)로 바꿔 준다
      x: ((event.clientX - box.left) / box.width) * VIEW_CELLS - WALL,
      y: ((event.clientY - box.top) / box.height) * VIEW_CELLS - WALL,
    })
  }

  // 무엇을 어디에 놓고 카메라를 어떻게 움직일지
  let layers: { room: Room; x: number; y: number }[]
  let stageClass = styles.stageIdle
  let stageStyle: CSSProperties = {}
  // 슬라이드에서는 가로(stage)와 세로(inner)를 따로 움직인다: 문을 따라 맞추는 쪽이 먼저, 문을 지나는 쪽이 그다음
  let innerClass = ''
  let innerStyle: CSSProperties = {}
  if (anim?.kind === 'slide') {
    const { plan } = anim
    layers = [
      { room: roomAt(anim.fromAt), x: 0, y: 0 },
      { room: roomAt(exploration.at), x: plan.to.x, y: plan.to.y },
    ]
    const alongMs = plan.split * SLIDE_MS
    const acrossMs = SLIDE_MS - alongMs
    const along = { animationDuration: `${alongMs}ms`, animationDelay: '0ms' }
    const across = { animationDuration: `${acrossMs}ms`, animationDelay: `${alongMs}ms` }
    stageClass = styles.panX
    innerClass = styles.panY
    stageStyle = {
      '--x-from': pct(-plan.camera.from.x),
      '--x-to': pct(-plan.camera.to.x),
      ...(plan.axis === 'x' ? along : across),
    } as CSSProperties
    innerStyle = {
      '--y-from': pct(-plan.camera.from.y),
      '--y-to': pct(-plan.camera.to.y),
      ...(plan.axis === 'y' ? along : across),
    } as CSSProperties
  } else if (anim?.kind === 'fade' && anim.phase === 'out') {
    layers = [{ room: roomAt(anim.fromAt), x: 0, y: 0 }]
    stageClass = styles.stageFadeOut
    stageStyle = {
      transform: `translate(${pct(-anim.fromOffset.x)}, ${pct(-anim.fromOffset.y)})`,
      animationDuration: `${FADE_MS}ms`,
    }
  } else {
    const offset =
      anim?.kind === 'fade'
        ? entryOffset(roomAt(exploration.at), exploration.at)
        : offsetAt(exploration.at)
    layers = [{ room: roomAt(exploration.at), x: 0, y: 0 }]
    if (anim?.kind === 'fade') {
      stageClass = styles.stageFadeIn
      stageStyle = { animationDuration: `${FADE_MS}ms` }
    }
    stageStyle = {
      ...stageStyle,
      transform: `translate(${pct(-offset.x)}, ${pct(-offset.y)})`,
    }
  }

  return (
    <aside className={styles.preview} aria-label="방 미리보기">
      <div className={styles.roomViewport} onMouseMove={onMove} data-testid="room-viewport">
        <div
          className={`${styles.stage} ${stageClass}`}
          style={stageStyle}
          data-testid="room-stage"
          data-anim={anim === null ? 'none' : anim.kind === 'fade' ? `fade-${anim.phase}` : 'slide'}
        >
          <div className={`${styles.stageInner} ${innerClass}`} style={innerStyle}>
            {layers.map(({ room, x, y }) => (
              <RoomGrid
                key={room.id}
                dungeon={dungeon}
                room={room}
                x={x}
                y={y}
                interactive={anim === null && curtain === null}
                calm={reducedMotion}
                highlight={highlight}
                onEnter={onEnter}
                onExit={onExit}
              />
            ))}
          </div>
        </div>
        {curtain !== null && (
          <div
            data-testid="room-curtain"
            data-curtain={curtain}
            className={`${styles.curtain} ${curtain === 'closing' ? styles.curtainClose : styles.curtainOpen}`}
            style={{ animationDuration: `${FADE_MS}ms` }}
          />
        )}
      </div>
    </aside>
  )
}
