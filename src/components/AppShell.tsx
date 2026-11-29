import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useDataSource, useGames, useOrganizerAuth } from '../state/hooks'

export function AppShell({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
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
            <img src="/iso.jpg" alt="ISO — iAcademy Student Organization" className="brand-crest" />
            <span className="brand-wordmark">
              <span>iGames</span>
              <span className="brand-org">iAcademy</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Games
            </NavLink>
            <NavLink to="/players" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Players
            </NavLink>
            {isOrganizer && (
              <NavLink to="/admin" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                Admin
              </NavLink>
            )}
          </nav>

          {/* Organizer tools only for organizers; the public gets the live board instead. */}
          <div className="nav-right">
            {isOrganizer ? (
              liveGame ? (
                <Link to={`/console/${liveGame.id}`} className="btn btn-sm btn-primary">
                  Open console
                </Link>
              ) : (
                <Link to="/admin" className="btn btn-sm btn-primary">
                  Manage games
                </Link>
              )
            ) : (
              <>
                {liveGame && (
                  <Link to={`/board/${liveGame.id}`} className="btn btn-sm btn-primary">
                    Watch live
                  </Link>
                )}
                <Link to="/admin" className="btn btn-sm btn-secondary">
                  Sign in
                </Link>
              </>
            )}
          </div>

          {/* Slim iPhone Top Meta (clean single-line, no duplicate score badge) */}
          <div className="nav-mobile-meta mono">
            {liveGame ? (
              <Link to={`/board/${liveGame.id}`} className="nav-mobile-board">
                Board ↗
              </Link>
            ) : (
              <span>iAcademy · ISO</span>
            )}
            {!isOrganizer && (
              <Link to="/admin" className="nav-mobile-board">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className={bleed ? 'page-main--bleed' : 'page-main'}>
        {children}
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="footer-brand">
            <img src="/iso.jpg" alt="ISO emblem" className="footer-crest" />
            <span>iGames · Annual Intramurals of iAcademy · Organized by ISO</span>
          </div>
          <span>
            {ds.mode === 'mock' ? 'Local mock store' : 'Supabase realtime'} ·{' '}
            {isOrganizer ? 'ISO organizer signed in' : <Link to="/admin" className="link">Organizer sign-in</Link>}
          </span>
        </div>
      </footer>

      {/* Editorial Typographic iPhone Bottom Dock (zero generic icon clutter) */}
      <nav className="mobile-dock mono" aria-label="Mobile navigation">
        <NavLink to="/" end className={({ isActive }) => `mobile-dock-link${isActive ? ' active' : ''}`}>
          GAMES
        </NavLink>
        <NavLink to="/players" className={({ isActive }) => `mobile-dock-link${isActive ? ' active' : ''}`}>
          PLAYERS
        </NavLink>
        {isOrganizer && liveGame && (
          <NavLink
            to={`/console/${liveGame.id}`}
            className={({ isActive }) => `mobile-dock-link${isActive ? ' active' : ''}`}
          >
            CONSOLE
          </NavLink>
        )}
        {isOrganizer && (
          <NavLink to="/admin" className={({ isActive }) => `mobile-dock-link${isActive ? ' active' : ''}`}>
            ADMIN
          </NavLink>
        )}
      </nav>
    </div>
  )
}
