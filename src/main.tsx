import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from '@/App'
import '@/index.css'
import { startFaviconAnimation } from '@/faviconAnimation'

startFaviconAnimation()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* 빌드할 때 정한 기준 경로(vite 의 base). 로컬에서는 /, GitHub Pages 에서는 /lab2611/ */}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
