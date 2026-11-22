import { Link, Route, Routes } from 'react-router-dom'
import Home from '@/pages/Home'
import ExperimentPage from '@/pages/ExperimentPage'

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <Link to="/" className="brand" draggable={false}>
          lab2611
        </Link>
      </header>
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/lab/:slug" element={<ExperimentPage />} />
          <Route path="*" element={<p className="notice">페이지를 찾을 수 없어요.</p>} />
        </Routes>
      </main>
    </div>
  )
}
