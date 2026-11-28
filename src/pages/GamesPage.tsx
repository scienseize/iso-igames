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
    <AppShell>
      <div className="page-header stage-enter">
        <div>
          <h1 className="page-title">
            iGames<span className="brand-dot">.</span> Basketball
          </h1>
          <p className="page-subtitle">
            {liveCount > 0
              ? `Annual intramurals of iAcademy, organized by ISO. ${liveCount} live game in progress across ${games.length} fixtures.`
              : `Annual intramurals of iAcademy, organized by ISO. ${games.length} fixtures tracked with live clocks and box scores.`}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <div className="organizer-chip">
            <img src="/iso.jpg" alt="ISO organizer crest" />
            <div style={{ lineHeight: 1.25 }}>
              <div style={{ fontSize: 'var(--t-small)', fontWeight: 500, color: 'var(--p-ink)' }}>
                Organized by ISO
              </div>
              <div style={{ fontSize: 'var(--t-label)', color: 'var(--p-muted)' }}>
                iAcademy Intramurals
              </div>
            </div>
          </div>
          <Link to="/players" className="btn btn-secondary">
            See player leaders
          </Link>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 24 }}>
          {error}
        </div>
      )}

      {loading ? (
        <LoadingBlocks rows={4} />
      ) : (
        <>
          {featuredLive && (
            <section className="live-stage stage-enter" aria-label="Featured live matchup">
              <div className="live-stage-left">
                <div className="live-stage-meta">
                  <StatusBadge status="live" />
                  <span className="live-clock-tag">
                    {formatPeriod(featuredLive.period, featuredLive.rules.periods)} ·{' '}
                    {formatGameClock(featuredLive.clock_ms)}
                  </span>
                  <span>
                    {featuredLive.rules.periods}×{Math.round(featuredLive.rules.period_ms / 60_000)}m ·{' '}
                    {Math.round(featuredLive.rules.shot_ms / 1000)}s shot clock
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
              </div>

              <div className="live-stage-right">
                <p className="live-stage-caption">
                  Live score and player box scores update directly from court-side scorer phones. Clocks run drift-free from the operator laptop console.
                </p>

                <div className="live-stage-actions">
                  <Link to={`/games/${featuredLive.id}`} className="btn btn-primary">
                    Open box score
                  </Link>
                  <Link to={`/board/${featuredLive.id}`} className="btn btn-arena">
                    Open scoreboard
                  </Link>
                </div>

                <div className="live-stage-ops">
                  <Link to={`/console/${featuredLive.id}`}>Operator console</Link>
                  <Link to={`/score/${featuredLive.id}/home`}>Home scorer phone</Link>
                  <Link to={`/score/${featuredLive.id}/away`}>Away scorer phone</Link>
                </div>
              </div>
            </section>
          )}

          <section aria-labelledby="schedule-heading">
            <div className="section-head">
              <h2 id="schedule-heading" className="section-title">
                Game schedule
              </h2>
              <span className="section-meta">
                Showing {filtered.length} of {games.length} games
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

              <div style={{ minWidth: 240, flex: '0 1 300px' }}>
                <label htmlFor="games-search" className="sr-only">
                  Search teams
                </label>
                <input
                  id="games-search"
                  type="search"
                  className="input"
                  placeholder="Filter by team name…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                title="No matching games"
                description="Clear the filter or schedule a new game in the Organizer Admin view."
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
                        <Link to={`/console/${g.id}`} className="link">
                          Console
                        </Link>
                        <Link to={`/board/${g.id}`} className="link">
                          Board
                        </Link>
                        <Link to={`/score/${g.id}/home`} className="link">
                          Home
                        </Link>
                        <Link to={`/score/${g.id}/away`} className="link">
                          Away
                        </Link>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  )
}
