/**
 * 탭 아이콘 애니메이션: 스프라이트시트(`public/favicon-spritesheet.png`, 32px 프레임 6개를 가로로 이은 그림)를 잘라서
 * 450ms 마다 아이콘 주소를 다음 프레임으로 바꾼다(한 바퀴 2.7초).
 * - 탭이 가려져 있으면 멈추고 첫 프레임으로 돌아온다.
 * - "움직임 줄이기" 설정이면 시작하지 않아서 `index.html` 의 정적 아이콘이 그대로 보인다.
 * - 스프라이트시트를 읽지 못하거나 크기가 다르면 아무것도 하지 않는다(정적 아이콘이 그대로 보인다).
 */

/** 프레임 한 장의 한 변(px) */
const FRAME_SIZE = 32
/** 스프라이트시트에 이어 붙인 프레임 수 */
const FRAME_COUNT = 6
/** 다음 프레임으로 바꾸는 간격(ms) */
const FRAME_INTERVAL_MS = 450

/** 다음 프레임 번호. 마지막 다음은 처음으로 돌아간다 */
function nextFrame(index: number): number {
  return (index + 1) % FRAME_COUNT
}

/** 스프라이트시트를 프레임마다 PNG 주소로 자른다. 캔버스를 쓸 수 없으면 null */
function cutFrames(sheet: HTMLImageElement): string[] | null {
  const canvas = document.createElement('canvas')
  canvas.width = FRAME_SIZE
  canvas.height = FRAME_SIZE
  const context = canvas.getContext('2d')
  if (context === null) return null
  const frames: string[] = []
  for (let i = 0; i < FRAME_COUNT; i++) {
    context.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE)
    context.drawImage(
      sheet,
      i * FRAME_SIZE,
      0,
      FRAME_SIZE,
      FRAME_SIZE,
      0,
      0,
      FRAME_SIZE,
      FRAME_SIZE,
    )
    frames.push(canvas.toDataURL('image/png'))
  }
  return frames
}

let started = false

/** 탭 아이콘 애니메이션을 시작한다. 여러 번 불러도 한 번만 시작한다 */
export function startFaviconAnimation(): void {
  if (started) return
  started = true
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  if (reduceMotion.matches) return

  const sheet = new Image()
  sheet.onload = () => {
    if (sheet.naturalWidth !== FRAME_SIZE * FRAME_COUNT || sheet.naturalHeight !== FRAME_SIZE)
      return
    const frames = cutFrames(sheet)
    if (frames === null) return

    // 정적 아이콘 줄(.ico, 16·32px)이 여러 개 남아 있으면 브라우저가 크기에 맞는 줄을 골라서 바꾼 줄이 안 보일 수 있다.
    // 그래서 걷어 내고 애니메이션용 한 줄만 둔다(애플 터치 아이콘은 그대로)
    document.querySelectorAll('link[rel="icon"]').forEach((link) => link.remove())
    const icon = document.createElement('link')
    icon.rel = 'icon'
    icon.type = 'image/png'
    icon.setAttribute('sizes', `${FRAME_SIZE}x${FRAME_SIZE}`)
    icon.href = frames[0]
    document.head.appendChild(icon)

    let index = 0
    let timer: number | undefined
    const show = (frame: number) => {
      index = frame
      icon.href = frames[frame]
    }
    const play = () => {
      if (timer !== undefined) return
      timer = window.setInterval(() => show(nextFrame(index)), FRAME_INTERVAL_MS)
    }
    const pause = () => {
      if (timer !== undefined) window.clearInterval(timer)
      timer = undefined
      show(0)
    }
    const update = () => (document.hidden || reduceMotion.matches ? pause() : play())

    document.addEventListener('visibilitychange', update)
    reduceMotion.addEventListener('change', update)
    update()
  }
  sheet.src = `${import.meta.env.BASE_URL}favicon-spritesheet.png`
}
