import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { StatusBadge } from '../components/StatusBadge'
import { TeamBadge } from '../components/TeamBadge'
import { formatPeriod } from '../data/rules'
import type { GameStatus } from '../data/types'
import { formatGameClock } from '../lib/clock'
import { useGames } from '../state/hooks'

function formatDateLabel(iso: string | null): string {
  if (!iso) return 'Unscheduled'
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function GamesPage() {
  const { games, loading, error } = useGames()
  const [statusFilter, setStatusFilter] = useState<'all' | GameStatus>('all')
  const [query, setQuery] = useState('')

  const featuredLive = useMemo(() => games.find((g) => g.status === 'live') ?? null, [games])
  const liveCount = useMemo(() => games.filter((g) => g.status === 'live').length, [games])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return games.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false
      if (!q) return true
      return (
        g.home_team.name.toLowerCase().includes(q) ||
        g.away_team.name.toLowerCase().includes(q)
      )
    })
  }, [games, statusFilter, query])

  return (
    <AppShell bleed>
      <section className="hero-band stage-enter" aria-labelledby="igames-heading">
        <div className="wrap">
          <div className="hero-band-grid">
            <div className="hero-identity">
              <div className="hero-organizer">
                <img src="/iso.jpg" alt="ISO — iGames organizer emblem" className="hero-organizer-crest" />
                <div className="hero-organizer-text">
                  Organized by ISO
                  <span className="hero-organizer-sub">Annual intramurals of iAcademy</span>
                </div>
              </div>

              <h1 id="igames-heading" className="page-title">
                iGames Basketball
              </h1>

              <p className="hero-lead">
                {liveCount > 0
                  ? `${liveCount} live game in progress across ${games.length} fixtures. Clocks run from the table console while stats stream from court-side scorer phones.`
                  : `${games.length} official intramural fixtures tracked from live event logs with real-time clocks and player box scores.`}
              </p>

              <div className="hero-actions">
                {featuredLive ? (
                  <>
                    <Link to={`/games/${featuredLive.id}`} className="btn btn-primary">
                      Open box score
                    </Link>
                    <Link to={`/board/${featuredLive.id}`} className="btn btn-secondary btn-inv">
                      See scoreboard
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/players" className="btn btn-primary">
                      See player leaders
                    </Link>
                    <Link to="/admin" className="btn btn-secondary btn-inv">
                      Manage games
                    </Link>
                  </>
                )}
              </div>
            </div>

            {featuredLive && (
              <div className="live-module" aria-label="Featured live game">
                <div className="live-stage-meta">
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <StatusBadge status="live" />
                    <span className="live-clock-tag">
                      {formatPeriod(featuredLive.period, featuredLive.rules.periods)} ·{' '}
                      {formatGameClock(featuredLive.clock_ms)}
                    </span>
                  </div>
                  <span>
                    {featuredLive.rules.periods}×{Math.round(featuredLive.rules.period_ms / 60_000)}m ·{' '}
                    {Math.round(featuredLive.rules.shot_ms / 1000)}s
                  </span>
                </div>

                <div className="live-stage-scores">
                  <div className="live-stage-team-row">
                    <span
                      className="live-stage-bar"
                      style={{ backgroundColor: featuredLive.home_team.color }}
                    />
                    <div>
                      <span className="live-stage-team-name">{featuredLive.home_team.name}</span>
                      <span className="live-stage-side-label">Home</span>
                    </div>
                    <span className="live-stage-pts">{featuredLive.home_points}</span>
                  </div>

                  <div className="live-stage-team-row">
                    <span
                      className="live-stage-bar"
                      style={{ backgroundColor: featuredLive.away_team.color }}
                    />
                    <div>
                      <span className="live-stage-team-name">{featuredLive.away_team.name}</span>
                      <span className="live-stage-side-label">Away</span>
                    </div>
                    <span className="live-stage-pts">{featuredLive.away_points}</span>
                  </div>
                </div>

                <div className="live-stage-ops">
                  <Link to={`/console/${featuredLive.id}`}>Open console</Link>
                  <Link to={`/score/${featuredLive.id}/home`}>Home scorer</Link>
                  <Link to={`/score/${featuredLive.id}/away`}>Away scorer</Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="schedule-band" aria-labelledby="schedule-heading">
        <div className="wrap">
          {error && (
            <div className="alert alert-error" style={{ marginBottom: 24 }}>
              {error}
            </div>
          )}

          <div className="section-head">
            <h2 id="schedule-heading" className="section-title">
              Game schedule
            </h2>
            <span className="section-meta">
              Showing {filtered.length} of {games.length} fixtures
            </span>
          </div>

          <div className="games-toolbar">
            <div className="tabs" role="tablist" aria-label="Filter games by status">
              {(['all', 'live', 'scheduled', 'final'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab}
                  className={`tab-btn${statusFilter === tab ? ' active' : ''}`}
                  onClick={() => setStatusFilter(tab)}
                >
                  {tab === 'all' ? `All (${games.length})` : tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>

            <div className="search-field">
              <label htmlFor="games-search">Find team</label>
              <input
                id="games-search"
                type="search"
                className="input"
                placeholder="Ravens, Hornets…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <LoadingBlocks rows={4} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No matching games"
              description="Clear the team filter or schedule a new intramural fixture in Admin."
              action={
                <Link to="/admin" className="btn btn-primary">
                  Create game
                </Link>
              }
            />
          ) : (
            <div className="fixture-ledger">
              {filtered.map((g) => {
                const homeLeading = g.home_points > g.away_points
                const awayLeading = g.away_points > g.home_points
                return (
                  <article key={g.id} className="fixture-row">
                    <div className="fixture-status-col">
                      <StatusBadge status={g.status} />
                      <span className="fixture-time">
                        {g.status === 'live'
                          ? `${formatPeriod(g.period, g.rules.periods)} · ${formatGameClock(g.clock_ms)}`
                          : g.status === 'final'
                            ? `Final · ${formatPeriod(g.period, g.rules.periods)}`
                            : formatDateLabel(g.scheduled_at)}
                      </span>
                    </div>

                    <Link to={`/games/${g.id}`} className="fixture-matchup">
                      <div className="fixture-team-line">
                        <TeamBadge team={g.home_team} sideLabel="Home" />
                      </div>
                      <div className="fixture-team-line">
                        <TeamBadge team={g.away_team} sideLabel="Away" />
                      </div>
                    </Link>

                    <div className="fixture-score-col">
                      <span className={awayLeading ? 'trailing' : undefined}>
                        {g.status === 'scheduled' ? '—' : g.home_points}
                      </span>
                      <span className={homeLeading ? 'trailing' : undefined}>
                        {g.status === 'scheduled' ? '—' : g.away_points}
                      </span>
                    </div>

                    <div className="fixture-actions-col">
                      <Link to={`/games/${g.id}`} className="link">
                        Box score
                      </Link>
                      <div className="fixture-ops-group" aria-label="Game operations">
                        <Link to={`/console/${g.id}`}>Console</Link>
                        <Link to={`/board/${g.id}`}>Board</Link>
                        <Link to={`/score/${g.id}/home`}>Home</Link>
                        <Link to={`/score/${g.id}/away`}>Away</Link>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}

          <div className="schedule-closing">
            <p className="schedule-closing-note">
              Explore full season player leaders or manage teams and fixtures for iGames.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link to="/players" className="btn btn-secondary">
                See player leaders
              </Link>
              <Link to="/admin" className="btn btn-primary">
                Manage games
              </Link>
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  )
}
