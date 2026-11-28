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
      <div className="page-header">
        <div>
          <h1 className="page-title">Games & Live Operations</h1>
          <p className="page-subtitle">
            Official scores, live box scores, and quick links to the operator console, big-screen board, and scorer phones.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link to="/players" className="btn btn-secondary">
            Player Leaders
          </Link>
          <Link to="/admin" className="btn btn-primary">
            Manage Games
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}

      {loading ? (
        <LoadingBlocks rows={4} />
      ) : (
        <>
          {featuredLive && (
            <section className="featured-live-card" aria-label="Featured live game">
              <div>
                <div className="featured-live-meta">
                  <StatusBadge status="live" />
                  <span className="featured-clock-pill">
                    {formatPeriod(featuredLive.period, featuredLive.rules.periods)} ·{' '}
                    {formatGameClock(featuredLive.clock_ms)}
                  </span>
                </div>

                <div className="featured-matchup">
                  <div className="featured-team">
                    <div
                      className="featured-team-bar"
                      style={{ backgroundColor: featuredLive.home_team.color }}
                    />
                    <span className="featured-team-name">{featuredLive.home_team.name}</span>
                    <span className="featured-score">{featuredLive.home_points}</span>
                  </div>

                  <div className="featured-vs">VS</div>

                  <div className="featured-team away">
                    <div
                      className="featured-team-bar"
                      style={{ backgroundColor: featuredLive.away_team.color }}
                    />
                    <span className="featured-team-name">{featuredLive.away_team.name}</span>
                    <span className="featured-score">{featuredLive.away_points}</span>
                  </div>
                </div>
              </div>

              <div className="featured-actions">
                <Link to={`/games/${featuredLive.id}`} className="btn btn-primary">
                  Open Box Score
                </Link>
                <Link to={`/console/${featuredLive.id}`} className="btn btn-arena">
                  Operator Console
                </Link>
                <Link to={`/board/${featuredLive.id}`} className="btn btn-arena">
                  Big-Screen Board
                </Link>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <Link to={`/score/${featuredLive.id}/home`} className="btn btn-sm btn-arena">
                    Home Scorer
                  </Link>
                  <Link to={`/score/${featuredLive.id}/away`} className="btn btn-sm btn-arena">
                    Away Scorer
                  </Link>
                </div>
              </div>
            </section>
          )}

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

            <div style={{ minWidth: 220, flex: '0 1 280px' }}>
              <label htmlFor="games-search" className="sr-only">
                Search teams
              </label>
              <input
                id="games-search"
                type="search"
                className="input"
                placeholder="Search team name…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching games"
              description="Adjust your status filter or create a new game in the Organizer Admin panel."
              action={
                <Link to="/admin" className="btn btn-primary">
                  Create Game
                </Link>
              }
            />
          ) : (
            <div className="games-grid">
              {filtered.map((g) => {
                const homeLeading = g.home_points > g.away_points
                const awayLeading = g.away_points > g.home_points
                return (
                  <article key={g.id} className="game-card">
                    <div className="game-card-top">
                      <StatusBadge status={g.status} />
                      <span className="game-card-time mono">
                        {g.status === 'live'
                          ? `${formatPeriod(g.period, g.rules.periods)} · ${formatGameClock(g.clock_ms)}`
                          : g.status === 'final'
                            ? `Final (${formatPeriod(g.period, g.rules.periods)})`
                            : formatDateLabel(g.scheduled_at)}
                      </span>
                    </div>

                    <Link to={`/games/${g.id}`} className="game-card-teams">
                      <div className="game-card-team-row">
                        <TeamBadge team={g.home_team} sideLabel="Home" />
                        <span className={`game-card-score${homeLeading ? ' leading' : awayLeading ? ' trailing' : ''}`}>
                          {g.status === 'scheduled' ? '—' : g.home_points}
                        </span>
                      </div>
                      <div className="game-card-team-row">
                        <TeamBadge team={g.away_team} sideLabel="Away" />
                        <span className={`game-card-score${awayLeading ? ' leading' : homeLeading ? ' trailing' : ''}`}>
                          {g.status === 'scheduled' ? '—' : g.away_points}
                        </span>
                      </div>
                    </Link>

                    <div className="game-card-links">
                      <Link to={`/games/${g.id}`} className="btn btn-sm btn-secondary">
                        Box Score
                      </Link>
                      <Link to={`/console/${g.id}`} className="btn btn-sm btn-dark">
                        Console
                      </Link>
                      <Link to={`/board/${g.id}`} className="btn btn-sm btn-ghost">
                        Board
                      </Link>
                      <Link to={`/score/${g.id}/home`} className="btn btn-sm btn-ghost">
                        Home Phone
                      </Link>
                      <Link to={`/score/${g.id}/away`} className="btn btn-sm btn-ghost">
                        Away Phone
                      </Link>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}
    </AppShell>
  )
}
