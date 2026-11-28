import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useDataSource, useGames, useOrganizerAuth } from '../state/hooks'

export function AppShell({ children }: { children: ReactNode }) {
  const ds = useDataSource()
  const { isOrganizer } = useOrganizerAuth()
  const { games } = useGames()
  const liveGame = games.find((g) => g.status === 'live')

  return (
    <div className="app-shell">
      <header className="top-nav">
        <div className="top-nav-inner">
          <Link to="/" className="brand-mark">
            <span className="brand-glyph" aria-hidden="true" />
            <span>Ballgame Tracker</span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Games
            </NavLink>
            <NavLink to="/players" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Players
            </NavLink>
            <NavLink to="/admin" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Admin
            </NavLink>
            {liveGame && (
              <NavLink
                to={`/console/${liveGame.id}`}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                Live Console
              </NavLink>
            )}
          </nav>

          <div className="nav-right">
            <span className="mode-pill" title="Active data backend and organizer session status">
              <span className="mode-dot" aria-hidden="true" />
              {ds.mode === 'mock' ? 'Mock Data' : 'Supabase'} · {isOrganizer ? 'Organizer' : 'Public'}
            </span>
          </div>
        </div>
      </header>

      <main className="page-main">{children}</main>
    </div>
  )
}
