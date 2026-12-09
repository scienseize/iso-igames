import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useGames, useOrganizerAuth } from '../state/hooks'

const navClass = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`

// Two views: the public gets Games, Players and a game's Box score; organizers get Admin plus a
// game's Console, Board and Box score. Public pages stay reachable by URL for organizers.
export function AppShell({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
  const { isOrganizer, signOut } = useOrganizerAuth()
  const { games } = useGames()
  // The live game, else the soonest scheduled one so the console and board can be set up before
  // tip-off, else the latest. Games come newest first.
  const liveGame = games.find((g) => g.status === 'live')
  const deskGame = liveGame ?? games.findLast((g) => g.status === 'scheduled') ?? games[0]
  // Guests come for the numbers: the live game, else the latest finished one.
  const boxGame = liveGame ?? games.find((g) => g.status === 'final') ?? deskGame

  return (
    <div className={isOrganizer ? 'app-shell app-shell--organizer' : 'app-shell'}>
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
                {deskGame && (
                  <>
                    <NavLink to={`/console/${deskGame.id}`} className={navClass}>
                      Console
                    </NavLink>
                    <Link to={`/board/${deskGame.id}`} target="_blank" rel="noreferrer" className="nav-link">
                      Board ↗
                    </Link>
                    <NavLink to={`/games/${deskGame.id}`} className={navClass}>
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
                {boxGame && (
                  <NavLink to={`/games/${boxGame.id}`} className={navClass}>
                    Box score
                  </NavLink>
                )}
              </>
            )}
          </nav>

          {isOrganizer ? (
            <button type="button" className="nav-account" onClick={() => void signOut()}>
              Sign out
            </button>
          ) : (
            <Link to="/admin" className="nav-account">
              Sign in
            </Link>
          )}
        </div>
      </header>

      <main id="main-content" className={bleed ? 'page-main--bleed' : 'page-main'}>
        {children}
      </main>
    </div>
  )
}
