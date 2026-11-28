import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AdminPage } from './pages/AdminPage'
import { BoardPage } from './pages/BoardPage'
import { ConsolePage } from './pages/ConsolePage'
import { GameDetailPage } from './pages/GameDetailPage'
import { GamesPage } from './pages/GamesPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlayerDetailPage } from './pages/PlayerDetailPage'
import { PlayersPage } from './pages/PlayersPage'
import { ScorerPage } from './pages/ScorerPage'
import { DataSourceProvider } from './state/DataContext'

export default function App() {
  return (
    <DataSourceProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<GamesPage />} />
          <Route path="/index.html" element={<Navigate to="/" replace />} />
          <Route path="/games/:id" element={<GameDetailPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/players/:id" element={<PlayerDetailPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/console/:gameId" element={<ConsolePage />} />
          <Route path="/board/:gameId" element={<BoardPage />} />
          <Route path="/score/:gameId/:side" element={<ScorerPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </DataSourceProvider>
  )
}
