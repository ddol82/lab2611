import { useEffect, useRef } from 'react'
import { useAnimationLoop } from '@/hooks/useAnimationLoop'
import { useCanvas } from '@/hooks/useCanvas'

// 정점 3개로 화면 전체를 덮는 "큰 삼각형" 기법 (버퍼 불필요)
const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uTime;
out vec4 outColor;
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  vec2 m = (uMouse - 0.5 * uRes) / min(uRes.x, uRes.y);
  float v = 0.0;
  v += sin(uv.x * 8.0 + uTime);
  v += sin((uv.y * 8.0 + uTime) * 0.7);
  v += sin((uv.x + uv.y) * 6.0 + uTime * 1.3);
  v += sin(length(uv - m) * 14.0 - uTime * 2.0);
  vec3 col = 0.5 + 0.5 * cos(v * 0.8 + vec3(0.0, 2.0, 4.0));
  outColor = vec4(col * 0.9, 1.0);
}`

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, src)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'shader compile failed')
  }
  return shader
}

interface GlState {
  gl: WebGL2RenderingContext
  uRes: WebGLUniformLocation | null
  uMouse: WebGLUniformLocation | null
  uTime: WebGLUniformLocation | null
}

export default function WebglTriangle() {
  const state = useRef<GlState | null>(null)
  const mouse = useRef<{ x: number; y: number } | null>(null)
  const { canvasRef, sizeRef } = useCanvas()

  useEffect(() => {
    const gl = canvasRef.current!.getContext('webgl2')
    if (!gl) throw new Error('이 브라우저는 WebGL2 를 지원하지 않아요.')

    const program = gl.createProgram()
    const vs = compile(gl, gl.VERTEX_SHADER, VERT)
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG)
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'program link failed')
    }
    gl.useProgram(program)
    state.current = {
      gl,
      uRes: gl.getUniformLocation(program, 'uRes'),
      uMouse: gl.getUniformLocation(program, 'uMouse'),
      uTime: gl.getUniformLocation(program, 'uTime'),
    }

    // StrictMode 의 재마운트에서 같은 canvas 를 다시 쓰므로 loseContext 는 호출하지 않고
    // 우리가 만든 리소스만 해제한다. 컨텍스트 자체는 canvas 가 제거되며 GC 된다.
    return () => {
      state.current = null
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    }
  }, [canvasRef])

  useAnimationLoop((_dt, time) => {
    const s = state.current
    if (!s) return
    const { gl } = s
    const canvas = gl.canvas as HTMLCanvasElement
    const { dpr, height } = sizeRef.current
    const m = mouse.current ?? { x: canvas.width / 2, y: canvas.height / 2 }

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(s.uRes, canvas.width, canvas.height)
    // 마우스는 CSS px(좌상단 원점) → 캔버스 px(좌하단 원점)
    gl.uniform2f(s.uMouse, m.x * dpr, (height - m.y) * dpr)
    gl.uniform1f(s.uTime, time)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  })

  return (
    <canvas
      ref={canvasRef}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        mouse.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
      }}
    />
  )
}
