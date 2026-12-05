import { DUNGEON_CONFIG } from '@/experiments/dungeon-generator/config'
import { isDeadEnd, revealOf, type Exploration } from '@/experiments/dungeon-generator/exploration'
import { cellKey } from '@/experiments/dungeon-generator/graph'
import { syncPulse } from '@/experiments/dungeon-generator/pulseSync'
import type { Cell, Dungeon, Room } from '@/experiments/dungeon-generator/types'
import styles from './DungeonGenerator.module.css'

const PITCH = 50 // 칸 중심 사이 간격
const SIZE = 38 // 방 한 칸의 크기
const PAD = 12
const LINE = '#8a94a6'
const SILHOUETTE = '#4a5270' // 인접한 방: 종류와 상관없이 한 가지 색(종류는 이모지로 알린다)
const CURRENT_BORDER = '#e6e8f0' // 지금 있는 방의 테두리
const EMOJI_FONT = "'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif"

/**
 * 임시: "맵 미리보기" 옵션(showAll)이 켜져 있으면 시드 테스트용으로 아직 모르는 방과 길도 아주 투명하게 전부 깐다.
 * 꺼져 있으면 탐색한 만큼만 보인다. 나중에 옵션과 함께 지울 예정이다. (지울 때는 showAll 과 TEST_OPACITY 를 쓰는 곳)
 */
const TEST_OPACITY = 0.1

const center = (cell: Cell) => ({
  x: PAD + cell.col * PITCH + SIZE / 2,
  y: PAD + cell.row * PITCH + SIZE / 2,
})

/** 방을 감싸는 상자(왼쪽 위 모서리와 크기)와 가운데 */
function boxOf(room: Room) {
  const rows = room.cells.map((c) => c.row)
  const cols = room.cells.map((c) => c.col)
  const topLeft = center({ row: Math.min(...rows), col: Math.min(...cols) })
  const width = (Math.max(...cols) - Math.min(...cols)) * PITCH + SIZE
  const height = (Math.max(...rows) - Math.min(...rows)) * PITCH + SIZE
  const x = topLeft.x - SIZE / 2
  const y = topLeft.y - SIZE / 2
  return { x, y, width, height, middle: { x: x + width / 2, y: y + height / 2 } }
}

/** 지금 있는 방을 둘러싸는 밝은 테두리. 큰 방이면 2×2 전체를 감싼다 */
function CurrentBorder({ room }: { room: Room }) {
  const { x, y, width, height } = boxOf(room)
  return (
    <rect
      data-testid="current-room"
      x={x - 3}
      y={y - 3}
      width={width + 6}
      height={height + 6}
      rx={10}
      fill="none"
      stroke={CURRENT_BORDER}
      strokeWidth={3}
      pointerEvents="none"
    />
  )
}

/** 막다른 길에서 옮겨 갈 수 있는 방을 알리는 깜박이는 강조. 큰 방은 2×2 전체를 덮는다 */
function TeleportHint({ room }: { room: Room }) {
  const { x, y, width, height } = boxOf(room)
  return (
    <rect
      ref={syncPulse}
      data-testid="teleport-hint"
      className={styles.mapHint}
      x={x}
      y={y}
      width={width}
      height={height}
      rx={room.cells.length > 1 ? 9 : 7}
      pointerEvents="none"
    />
  )
}

interface DungeonMapProps {
  dungeon: Dungeon
  exploration: Exploration
  /** 임시 "맵 미리보기": 아직 모르는 방과 길도 아주 투명하게 전부 보여 줄지 */
  showAll: boolean
  /** 움직임 줄이기: 막다른 길 강조가 깜박이지 않는다 */
  reducedMotion: boolean
  /** 강조 효과: 꺼져 있으면 막다른 길 안내를 보이지 않는다 */
  highlight: boolean
  /** 들어가 본 방의 칸을 눌렀을 때 */
  onTeleport: (cell: Cell) => void
}

/**
 * 던전 지도. 탐색한 만큼만 보인다.
 * 지금 있는 방은 밝은 테두리, 들어가 본 방은 종류별 색과 이모지, 인접한 방은 한 가지 색의 실루엣 위에 종류별 이모지
 * (큰 방도 통로가 닿은 한 칸), 길은 회색 선(비밀방 쪽은 점선)이다.
 * 이모지는 글자라서 드래그하면 선택되므로, 지도 전체에서 글자 선택을 막는다. 들어가 본 방의 칸을 누르면 그 칸으로 순간이동한다.
 * 막다른 길(더 갈 곳이 없는 방)에 서 있으면, 지금 방을 뺀 들어가 본 방 전부가 문 강조와 같은 박자로 깜박여서 어디로든 옮겨 갈 수 있다고 알린다.
 */
export default function DungeonMap({
  dungeon,
  exploration,
  showAll,
  reducedMotion,
  highlight,
  onTeleport,
}: DungeonMapProps) {
  const { size, rooms, connections } = dungeon
  const roomStyles = DUNGEON_CONFIG.styles
  const extent = size * PITCH + PAD * 2 - (PITCH - SIZE)
  const reveal = revealOf(dungeon, exploration)
  const deadEnd = isDeadEnd(dungeon, exploration)
  // 방이 그려지는 칸에는 점선 빈 칸을 그리지 않는다. 아직 모르는 방의 자리를 구멍 모양으로 알리지 않도록,
  // 그려지지 않는 방(모름)의 칸은 "맵 미리보기"가 꺼져 있으면 빈 칸과 똑같이 점선으로 그린다.
  const occupied = new Set(
    rooms.flatMap((room) => {
      const view = reveal.views[room.id]
      if (view === 'current' || view === 'visited') return room.cells.map(cellKey)
      if (view === 'adjacent' && !showAll) return reveal.silhouette[room.id].map(cellKey)
      return showAll ? room.cells.map(cellKey) : []
    }),
  )

  const emptyCells: Cell[] = []
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!occupied.has(cellKey({ row, col }))) emptyCells.push({ row, col })
    }
  }

  /** 방을 종류별 색과 이모지로 그린다 */
  const drawRoom = (room: Room) => {
    const roomStyle = roomStyles[room.kind]
    const { x, y, width, height, middle } = boxOf(room)
    const isSecret = room.kind === 'secret'
    return (
      <g data-kind={room.kind} data-cells={room.cells.length}>
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx={room.cells.length > 1 ? 9 : 7}
          fill={isSecret ? 'none' : roomStyle.color}
          stroke={isSecret ? LINE : undefined}
          strokeWidth={isSecret ? 2 : undefined}
          strokeDasharray={isSecret ? '4 4' : undefined}
        />
        {roomStyle.emoji && (
          <text
            x={middle.x}
            y={middle.y + 7}
            textAnchor="middle"
            fontSize={20}
            fontFamily={EMOJI_FONT}
            opacity={isSecret ? 0.7 : 1}
          >
            {roomStyle.emoji}
          </text>
        )}
      </g>
    )
  }

  return (
    <svg
      data-testid="dungeon-map"
      data-calm={reducedMotion || undefined}
      viewBox={`0 0 ${extent} ${extent}`}
      role="group"
      aria-label={`던전 지도 (시드 ${dungeon.seed})`}
      style={{
        width: '100%',
        height: 'auto',
        display: 'block',
        // 이모지(글자)를 드래그해도 선택되지 않게 한다
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {emptyCells.map(({ row, col }) => {
        const { x, y } = center({ row, col })
        return (
          <rect
            key={`empty-${row}-${col}`}
            x={x - SIZE / 2}
            y={y - SIZE / 2}
            width={SIZE}
            height={SIZE}
            rx={5}
            fill="none"
            stroke={LINE}
            strokeOpacity={0.25}
            strokeDasharray="2 4"
          />
        )
      })}

      {connections.map((cn, i) => {
        const shown = reveal.connectionShown[i]
        if (!shown && !showAll) return null
        const a = center(cn.from)
        const b = center(cn.to)
        const toSecret = rooms[cn.a].kind === 'secret' || rooms[cn.b].kind === 'secret'
        return (
          <line
            key={`connection-${i}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={LINE}
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray={toSecret ? '3 6' : undefined}
            strokeOpacity={shown ? (toSecret ? 0.6 : 1) : TEST_OPACITY}
          />
        )
      })}

      {rooms.map((room) => {
        const view = reveal.views[room.id]
        const known = view === 'current' || view === 'visited'
        return (
          <g key={room.id} data-view={view}>
            {!known && showAll && <g opacity={TEST_OPACITY}>{drawRoom(room)}</g>}
            {view === 'adjacent' &&
              reveal.silhouette[room.id].map((cell) => {
                const { x, y } = center(cell)
                const emoji = roomStyles[room.kind].emoji
                return (
                  <g key={`silhouette-${cellKey(cell)}`} data-testid="silhouette">
                    <rect
                      x={x - SIZE / 2}
                      y={y - SIZE / 2}
                      width={SIZE}
                      height={SIZE}
                      rx={7}
                      fill={SILHOUETTE}
                    />
                    {emoji && (
                      <text
                        x={x}
                        y={y + 7}
                        textAnchor="middle"
                        fontSize={20}
                        fontFamily={EMOJI_FONT}
                      >
                        {emoji}
                      </text>
                    )}
                  </g>
                )
              })}
            {known && drawRoom(room)}
            {view === 'visited' && highlight && deadEnd && <TeleportHint room={room} />}
            {view === 'current' && <CurrentBorder room={room} />}
            {known &&
              room.cells.map((cell) => {
                const { x, y } = center(cell)
                return (
                  <rect
                    key={`hit-${cellKey(cell)}`}
                    x={x - PITCH / 2}
                    y={y - PITCH / 2}
                    width={PITCH}
                    height={PITCH}
                    className={styles.mapHit}
                    role="button"
                    tabIndex={0}
                    aria-label={`${roomStyles[room.kind].label}으로 이동`}
                    onClick={() => onTeleport(cell)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onTeleport(cell)
                      }
                    }}
                  />
                )
              })}
          </g>
        )
      })}
    </svg>
  )
}
