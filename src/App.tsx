import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { supabaseSource } from './data/supabaseSource'
import { supabaseConfigured } from './lib/supabase'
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

// Public pages and /admin use Supabase when .env.local is set (admin writes are wired slice by slice).
// Console, board and scorer pages stay on the mock store until supabaseSource implements their writes
// (the board needs the console's clock).
const publicSource = supabaseConfigured ? supabaseSource : undefined

export default function App() {
  return (
    <DataSourceProvider>
      <BrowserRouter>
        <Routes>
          <Route
            element={
              <DataSourceProvider source={publicSource}>
                <Outlet />
              </DataSourceProvider>
            }
          >
            <Route path="/" element={<GamesPage />} />
            <Route path="/games/:id" element={<GameDetailPage />} />
            <Route path="/players" element={<PlayersPage />} />
            <Route path="/players/:id" element={<PlayerDetailPage />} />
            <Route path="/admin" element={<AdminPage />} />
          </Route>
          <Route path="/index.html" element={<Navigate to="/" replace />} />
          <Route path="/console/:gameId" element={<ConsolePage />} />
          <Route path="/board/:gameId" element={<BoardPage />} />
          <Route path="/score/:gameId/:side" element={<ScorerPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </DataSourceProvider>
  )
}
