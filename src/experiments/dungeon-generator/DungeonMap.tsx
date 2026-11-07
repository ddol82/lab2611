import { DUNGEON_CONFIG } from '@/experiments/dungeon-generator/config'
import { cellKey } from '@/experiments/dungeon-generator/graph'
import type { Cell, Dungeon } from '@/experiments/dungeon-generator/types'

const PITCH = 50 // 칸 중심 사이 간격
const SIZE = 38 // 방 한 칸의 크기
const PAD = 12
const LINE = '#8a94a6'
const EMOJI_FONT = "'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif"

const center = (cell: Cell) => ({
  x: PAD + cell.col * PITCH + SIZE / 2,
  y: PAD + cell.row * PITCH + SIZE / 2,
})

/** 던전 지도. 빈 칸은 옅은 점선, 길은 회색 선(비밀방 쪽은 점선), 방은 종류별 색과 이모지로 그린다 */
export default function DungeonMap({ dungeon }: { dungeon: Dungeon }) {
  const { size, rooms, connections } = dungeon
  const roomStyles = DUNGEON_CONFIG.styles
  const extent = size * PITCH + PAD * 2 - (PITCH - SIZE)
  const occupied = new Set(rooms.flatMap((room) => room.cells.map(cellKey)))

  const emptyCells: Cell[] = []
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!occupied.has(cellKey({ row, col }))) emptyCells.push({ row, col })
    }
  }

  return (
    <svg
      data-testid="dungeon-map"
      viewBox={`0 0 ${extent} ${extent}`}
      role="img"
      aria-label={`던전 지도 (시드 ${dungeon.seed})`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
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
            strokeOpacity={toSecret ? 0.6 : 1}
          />
        )
      })}

      {rooms.map((room) => {
        const roomStyle = roomStyles[room.kind]
        const rows = room.cells.map((c) => c.row)
        const cols = room.cells.map((c) => c.col)
        const topLeft = center({ row: Math.min(...rows), col: Math.min(...cols) })
        const width = (Math.max(...cols) - Math.min(...cols)) * PITCH + SIZE
        const height = (Math.max(...rows) - Math.min(...rows)) * PITCH + SIZE
        const middle = { x: topLeft.x - SIZE / 2 + width / 2, y: topLeft.y - SIZE / 2 + height / 2 }
        const isSecret = room.kind === 'secret'
        return (
          <g key={room.id} data-kind={room.kind} data-cells={room.cells.length}>
            <rect
              x={topLeft.x - SIZE / 2}
              y={topLeft.y - SIZE / 2}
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
      })}
    </svg>
  )
}
