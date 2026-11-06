import { useRef } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'
import { useKeyboard } from '@/hooks/useKeyboard'

const GRID = 20
const STEP = 0.11 // 초: 한 칸 이동 간격 (고정 timestep)

type Vec = { x: number; y: number }

const DIRS: Record<string, Vec> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
}

function randomFood(snake: Vec[]): Vec {
  for (;;) {
    const f = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) }
    if (!snake.some((s) => s.x === f.x && s.y === f.y)) return f
  }
}

function newGame() {
  const snake = [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ]
  return {
    snake,
    dir: { x: 1, y: 0 } as Vec,
    queue: [] as Vec[], // 한 스텝 안의 빠른 연타 입력을 순서대로 처리
    food: randomFood(snake),
    acc: 0,
    score: 0,
    started: false, // 첫 키 입력 전까지는 대기
    dead: false,
  }
}

export default function Snake() {
  const game = useRef(newGame())

  useKeyboard((key) => {
    const g = game.current
    if (g.dead) {
      if (key === ' ' || key === 'Enter') game.current = newGame()
      return
    }
    const next = DIRS[key]
    if (!g.started && (next || key === ' ')) g.started = true
    if (!next) return
    const last = g.queue.at(-1) ?? g.dir
    if (next.x === -last.x && next.y === -last.y) return // 역방향 금지
    if (next.x === last.x && next.y === last.y) return
    if (g.queue.length < 3) g.queue.push(next)
  })

  const { canvasRef, sizeRef } = useCanvas()

  useAnimationLoop((dt) => {
    const g = game.current
    if (g.started && !g.dead) {
      g.acc += dt
      while (g.acc >= STEP && !g.dead) {
        g.acc -= STEP
        step(g)
      }
    }
    draw(canvasRef.current?.getContext('2d'), sizeRef.current, g)
  })

  return <canvas ref={canvasRef} />
}

function step(g: ReturnType<typeof newGame>) {
  g.dir = g.queue.shift() ?? g.dir
  const head = { x: g.snake[0].x + g.dir.x, y: g.snake[0].y + g.dir.y }
  const hitWall = head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID
  const ate = head.x === g.food.x && head.y === g.food.y
  // 꼬리는 이번 스텝에 비켜나므로 (먹지 않았다면) 충돌 대상에서 제외
  const body = ate ? g.snake : g.snake.slice(0, -1)
  if (hitWall || body.some((s) => s.x === head.x && s.y === head.y)) {
    g.dead = true
    return
  }
  g.snake.unshift(head)
  if (ate) {
    g.score++
    g.food = randomFood(g.snake)
  } else {
    g.snake.pop()
  }
}

function draw(
  ctx: CanvasRenderingContext2D | null | undefined,
  { width, height, dpr }: { width: number; height: number; dpr: number },
  g: ReturnType<typeof newGame>,
) {
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#0b0d14'
  ctx.fillRect(0, 0, width, height)

  const cell = Math.floor(Math.min(width, height - 40) / GRID)
  const board = cell * GRID
  const ox = Math.floor((width - board) / 2)
  const oy = Math.floor((height - board) / 2) + 10

  ctx.fillStyle = '#141826'
  ctx.fillRect(ox, oy, board, board)

  ctx.fillStyle = '#ff6b81'
  ctx.fillRect(ox + g.food.x * cell + 2, oy + g.food.y * cell + 2, cell - 4, cell - 4)

  g.snake.forEach((s, i) => {
    ctx.fillStyle = i === 0 ? '#9dffb0' : '#4cd97b'
    ctx.fillRect(ox + s.x * cell + 1, oy + s.y * cell + 1, cell - 2, cell - 2)
  })

  ctx.fillStyle = '#e6e8f0'
  ctx.font = '16px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(`점수 ${g.score}`, width / 2, oy - 12)

  if (!g.started) {
    ctx.fillStyle = '#e6e8f0'
    ctx.font = '14px system-ui, sans-serif'
    ctx.fillText('방향키(또는 WASD)를 누르면 시작', width / 2, oy + board / 2 + 40)
  }

  if (g.dead) {
    ctx.fillStyle = 'rgba(11, 13, 20, 0.75)'
    ctx.fillRect(ox, oy, board, board)
    ctx.fillStyle = '#e6e8f0'
    ctx.font = '700 24px system-ui, sans-serif'
    ctx.fillText('게임 오버', width / 2, oy + board / 2 - 8)
    ctx.font = '14px system-ui, sans-serif'
    ctx.fillText('Space / Enter 로 다시 시작', width / 2, oy + board / 2 + 20)
  }
}
