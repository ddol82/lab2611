import { useEffect, useRef } from 'react'

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '])

/**
 * 키 입력 상태. 반환된 ref 의 Set 에 현재 눌린 key 가 들어 있다.
 * onKeyDown 은 눌리는 순간(반복 제외)에 호출된다. 방향키/스페이스는 페이지 스크롤을 막는다.
 */
export function useKeyboard(onKeyDown?: (key: string) => void) {
  const pressed = useRef(new Set<string>())
  const handlerRef = useRef(onKeyDown)
  useEffect(() => {
    handlerRef.current = onKeyDown
  })

  useEffect(() => {
    const keys = pressed.current
    const down = (e: KeyboardEvent) => {
      if (GAME_KEYS.has(e.key)) e.preventDefault()
      if (e.repeat) return
      keys.add(e.key)
      handlerRef.current?.(e.key)
    }
    const up = (e: KeyboardEvent) => keys.delete(e.key)
    const clear = () => keys.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      keys.clear()
    }
  }, [])

  return pressed
}
