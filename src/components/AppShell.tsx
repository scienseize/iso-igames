import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { formatPeriod } from '../data/rules'
import { formatGameClock } from '../lib/clock'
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
            <NavLink to="/admin" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Admin
            </NavLink>
          </nav>

          <div className="nav-right">
            {liveGame ? (
              <Link to={`/console/${liveGame.id}`} className="btn btn-sm btn-primary">
                Open console
              </Link>
            ) : (
              <Link to="/admin" className="btn btn-sm btn-primary">
                Manage games
              </Link>
            )}
          </div>

          {/* Compact iPhone Top Live Status Pill */}
          <div className="nav-mobile-status">
            {liveGame ? (
              <Link to={`/board/${liveGame.id}`} className="mobile-live-chip mono">
                <span className="live-dot" aria-hidden="true" />
                {formatPeriod(liveGame.period, liveGame.rules.periods)} · {formatGameClock(liveGame.clock_ms)}
              </Link>
            ) : (
              <span className="mobile-org-chip mono">iAcademy · ISO</span>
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
            {isOrganizer ? 'ISO organizer signed in' : 'Public read-only'}
          </span>
        </div>
      </footer>

      {/* Native iPhone-Style Thumb Bottom Tab Bar (visible <= 768px) */}
      <nav className="mobile-tab-bar" aria-label="Mobile navigation">
        <NavLink to="/" end className={({ isActive }) => `mobile-tab-item${isActive ? ' active' : ''}`}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M3.6 9h16.8M3.6 15h16.8M12 3v18" />
          </svg>
          <span>Games</span>
        </NavLink>

        <NavLink to="/players" className={({ isActive }) => `mobile-tab-item${isActive ? ' active' : ''}`}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          <span>Players</span>
        </NavLink>

        {liveGame && (
          <NavLink
            to={`/console/${liveGame.id}`}
            className={({ isActive }) => `mobile-tab-item${isActive ? ' active' : ''}`}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2.5 2.5M9 2h6" />
            </svg>
            <span>Console</span>
          </NavLink>
        )}

        <NavLink to="/admin" className={({ isActive }) => `mobile-tab-item${isActive ? ' active' : ''}`}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M7 9h10M7 13h6" />
          </svg>
          <span>Admin</span>
        </NavLink>
      </nav>
    </div>
  )
}
