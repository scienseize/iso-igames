import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useGames, useOrganizerAuth } from '../state/hooks'

const navClass = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`
const sheetClass = ({ isActive }: { isActive: boolean }) => `nav-sheet-link${isActive ? ' active' : ''}`

type NavItem = { to: string; label: string; end?: boolean; external?: boolean }

// Two views: the public gets Games, Players and box scores; organizers get Admin plus the live
// game's Console, Board and Box score. Public pages stay reachable by URL for organizers.
// Under 768px the words move into a full-screen sheet behind the menu button.
export function AppShell({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
  const { isOrganizer, signOut } = useOrganizerAuth()
  const { games } = useGames()
  const { pathname } = useLocation()
  const liveGame = games.find((g) => g.status === 'live')
  const [menuOpen, setMenuOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement | null>(null)
  const sheetRef = useRef<HTMLDivElement | null>(null)

  // Close the sheet whenever the route changes.
  const [sheetPath, setSheetPath] = useState(pathname)
  if (sheetPath !== pathname) {
    setSheetPath(pathname)
    setMenuOpen(false)
  }

  // While the sheet is open: lock the page scroll, focus its first link, and close on Escape.
  useEffect(() => {
    if (!menuOpen) return
    const root = document.documentElement
    const previousOverflow = root.style.overflow
    root.style.overflow = 'hidden'
    sheetRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      toggleRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      root.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  // The live chip points at the live game, except on pages that already lead with it.
  const livePath = liveGame ? `/games/${liveGame.id}` : null
  const showLiveChip = Boolean(liveGame && !isOrganizer && pathname !== '/' && pathname !== livePath)

  const links: NavItem[] = isOrganizer
    ? [
        { to: '/admin', label: 'Admin' },
        ...(liveGame
          ? [
              { to: `/console/${liveGame.id}`, label: 'Console' },
              { to: `/board/${liveGame.id}`, label: 'Board ↗', external: true },
              { to: `/games/${liveGame.id}`, label: 'Box score' },
            ]
          : []),
      ]
    : [
        { to: '/', label: 'Games', end: true },
        { to: '/players', label: 'Players' },
      ]

  const account = isOrganizer ? (
    <button type="button" className="nav-word" onClick={() => void signOut()}>
      <span className="nav-text">Sign out</span>
    </button>
  ) : (
    <Link to="/admin" className="nav-word">
      <span className="nav-text">Sign in</span>
    </Link>
  )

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
            {links.map((l) =>
              l.external ? (
                <Link key={l.to} to={l.to} target="_blank" rel="noreferrer" className="nav-link">
                  <span className="nav-text">{l.label}</span>
                </Link>
              ) : (
                <NavLink key={l.to} to={l.to} end={l.end} className={navClass}>
                  <span className="nav-text">{l.label}</span>
                </NavLink>
              ),
            )}
          </nav>

          <div className="nav-right">
            {showLiveChip && liveGame && livePath && (
              <Link
                to={livePath}
                className="nav-live"
                aria-label={`Live: ${liveGame.home_team.name} ${liveGame.home_points}, ${liveGame.away_team.name} ${liveGame.away_points}`}
                title={`${liveGame.home_team.name} vs ${liveGame.away_team.name}`}
              >
                <span className="nav-live-dot" aria-hidden="true" />
                <span className="nav-live-label">Live</span>
                <span className="nav-live-score">
                  {liveGame.home_points}–{liveGame.away_points}
                </span>
              </Link>
            )}
            <span className="nav-account">{account}</span>
            <button
              ref={toggleRef}
              type="button"
              className="nav-toggle"
              aria-expanded={menuOpen}
              aria-controls="nav-sheet"
              aria-label="Menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="nav-toggle-bars" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        // Any tap inside the sheet closes it: a link navigates, empty space just dismisses.
        <div
          ref={sheetRef}
          id="nav-sheet"
          className="nav-sheet"
          onClick={() => setMenuOpen(false)}
        >
          <nav className="nav-sheet-inner" aria-label="Menu">
            {links.map((l) =>
              l.external ? (
                <Link key={l.to} to={l.to} target="_blank" rel="noreferrer" className="nav-sheet-link">
                  {l.label}
                </Link>
              ) : (
                <NavLink key={l.to} to={l.to} end={l.end} className={sheetClass}>
                  {l.label}
                </NavLink>
              ),
            )}
            <div className="nav-sheet-foot">{account}</div>
          </nav>
        </div>
      )}

      <main id="main-content" className={bleed ? 'page-main--bleed' : 'page-main'}>
        {children}
      </main>
    </div>
  )
}
