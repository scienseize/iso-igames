import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useDataSource, useGames, useOrganizerAuth } from '../state/hooks'

const navClass = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`
const dockClass = ({ isActive }: { isActive: boolean }) => `mobile-dock-link${isActive ? ' active' : ''}`

// Two views: the public gets Games, Players and box scores; organizers get Admin plus the live
// game's Console, Board and Box score. Public pages stay reachable by URL for organizers.
export function AppShell({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
  const ds = useDataSource()
  const { isOrganizer, signOut } = useOrganizerAuth()
  const { games } = useGames()
  const liveGame = games.find((g) => g.status === 'live')

  return (
    <div className="app-shell">
      <header className="top-nav">
        <div className="top-nav-inner">
          <a className="skip-link" href="#main-content">
            Skip to content
          </a>

          <Link to={isOrganizer ? '/admin' : '/'} className="brand-mark">
            <img src="/iso.jpg" alt="ISO — iAcademy Student Organization" className="brand-crest" />
            <span className="brand-wordmark">
              <span>iGames</span>
              <span className="brand-org">iAcademy</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            {isOrganizer ? (
              <>
                <NavLink to="/admin" className={navClass}>
                  Admin
                </NavLink>
                {liveGame && (
                  <>
                    <NavLink to={`/console/${liveGame.id}`} className={navClass}>
                      Console
                    </NavLink>
                    <Link to={`/board/${liveGame.id}`} target="_blank" rel="noreferrer" className="nav-link">
                      Board ↗
                    </Link>
                    <NavLink to={`/games/${liveGame.id}`} className={navClass}>
                      Box score
                    </NavLink>
                  </>
                )}
              </>
            ) : (
              <>
                <NavLink to="/" end className={navClass}>
                  Games
                </NavLink>
                <NavLink to="/players" className={navClass}>
                  Players
                </NavLink>
              </>
            )}
          </nav>

          <div className="nav-right">
            {isOrganizer ? (
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => void signOut()}>
                Sign out
              </button>
            ) : (
              <Link to="/admin" className="btn btn-sm btn-secondary">
                Sign in
              </Link>
            )}
          </div>

          {/* Slim iPhone Top Meta (clean single-line, no duplicate score badge) */}
          <div className="nav-mobile-meta mono">
            {liveGame && isOrganizer ? (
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
        {isOrganizer ? (
          <>
            <NavLink to="/admin" className={dockClass}>
              ADMIN
            </NavLink>
            {liveGame && (
              <>
                <NavLink to={`/console/${liveGame.id}`} className={dockClass}>
                  CONSOLE
                </NavLink>
                <NavLink to={`/games/${liveGame.id}`} className={dockClass}>
                  BOX SCORE
                </NavLink>
              </>
            )}
          </>
        ) : (
          <>
            <NavLink to="/" end className={dockClass}>
              GAMES
            </NavLink>
            <NavLink to="/players" className={dockClass}>
              PLAYERS
            </NavLink>
          </>
        )}
      </nav>
    </div>
  )
}
