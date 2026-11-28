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
          <a className="skip-link" href="#main-content">
            Skip to content
          </a>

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
          </nav>

          <div className="nav-right">
            {liveGame ? (
              <Link to={`/console/${liveGame.id}`} className="btn btn-sm btn-primary">
                Launch console
              </Link>
            ) : (
              <Link to="/admin" className="btn btn-sm btn-primary">
                Manage games
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="page-main">
        {children}
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <span>Ballgame Tracker · Event-log basketball operations and official box scores</span>
          <span>
            {ds.mode === 'mock' ? 'Local mock store' : 'Supabase realtime'} ·{' '}
            {isOrganizer ? 'Organizer signed in' : 'Public read-only'}
          </span>
        </div>
      </footer>
    </div>
  )
}
