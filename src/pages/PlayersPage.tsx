import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { JerseyBadge, TeamBadge } from '../components/TeamBadge'
import { formatPct, formatPlusMinus } from '../data/rules'
import { usePlayers, useTeams } from '../state/hooks'

type SortKey = 'ppg' | 'rpg' | 'apg' | 'points' | 'fg_pct' | 'fg3_pct' | 'plus_minus' | 'games'

export function PlayersPage() {
  const { players, loading, error } = usePlayers()
  const { teams } = useTeams()
  const [teamFilter, setTeamFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('ppg')

  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    return players
      .filter((p) => {
        if (teamFilter !== 'all' && p.team_id !== teamFilter) return false
        if (!q) return true
        return (
          p.name.toLowerCase().includes(q) ||
          String(p.jersey_number ?? '').includes(q) ||
          (p.team?.name.toLowerCase().includes(q) ?? false)
        )
      })
      .sort((a, b) => {
        const va = a.career[sortBy] ?? -999
        const vb = b.career[sortBy] ?? -999
        if (vb !== va) return vb - va
        return a.name.localeCompare(b.name)
      })
  }, [players, teamFilter, query, sortBy])

  const renderSortHeader = (label: string, key: SortKey) => (
    <button
      type="button"
      className={`sort-btn${sortBy === key ? ' active' : ''}`}
      onClick={() => setSortBy(key)}
    >
      {label}
      {sortBy === key ? ' ▼' : ''}
    </button>
  )

  return (
    <AppShell>
      <div className="page-header">
        <div>
          <h1 className="page-title">Player Career Stats</h1>
          <p className="page-subtitle">
            Aggregated across all live and completed games, matching the official event-log career views.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="games-toolbar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <div style={{ minWidth: 220 }}>
            <label htmlFor="player-search" className="sr-only">
              Search players
            </label>
            <input
              id="player-search"
              type="search"
              className="input"
              placeholder="Search name, #, or team…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={{ minWidth: 180 }}>
            <label htmlFor="team-filter" className="sr-only">
              Filter by team
            </label>
            <select
              id="team-filter"
              className="select"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
            >
              <option value="all">All Teams ({teams.length})</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
          Showing {sorted.length} player{sorted.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <LoadingBlocks rows={5} />
      ) : sorted.length === 0 ? (
        <EmptyState
          title="No players match your filter"
          description="Try clearing the search query or adding players in the Organizer Admin panel."
        />
      ) : (
        <section className="panel">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th style={{ textAlign: 'left' }}>Team</th>
                  <th>{renderSortHeader('GP', 'games')}</th>
                  <th>{renderSortHeader('PPG', 'ppg')}</th>
                  <th>{renderSortHeader('RPG', 'rpg')}</th>
                  <th>{renderSortHeader('APG', 'apg')}</th>
                  <th>{renderSortHeader('PTS', 'points')}</th>
                  <th>{renderSortHeader('FG%', 'fg_pct')}</th>
                  <th>{renderSortHeader('3P%', 'fg3_pct')}</th>
                  <th>FT%</th>
                  <th>STL</th>
                  <th>BLK</th>
                  <th>{renderSortHeader('+/-', 'plus_minus')}</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link
                        to={`/players/${p.id}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                      >
                        <JerseyBadge number={p.jersey_number} color={p.team?.color ?? '#334155'} />
                        <span>{p.name}</span>
                      </Link>
                    </td>
                    <td style={{ textAlign: 'left' }}>
                      {p.team ? <TeamBadge team={p.team} /> : <span style={{ color: 'var(--ink-muted)' }}>Free Agent</span>}
                    </td>
                    <td>{p.career.games ?? 0}</td>
                    <td style={{ fontWeight: 800 }}>{(p.career.ppg ?? 0).toFixed(1)}</td>
                    <td>{(p.career.rpg ?? 0).toFixed(1)}</td>
                    <td>{(p.career.apg ?? 0).toFixed(1)}</td>
                    <td>{p.career.points ?? 0}</td>
                    <td>{formatPct(p.career.fg_pct)}</td>
                    <td>{formatPct(p.career.fg3_pct)}</td>
                    <td>{formatPct(p.career.ft_pct)}</td>
                    <td>{p.career.stl ?? 0}</td>
                    <td>{p.career.blk ?? 0}</td>
                    <td
                      style={{
                        fontWeight: 700,
                        color:
                          (p.career.plus_minus ?? 0) > 0
                            ? 'var(--success)'
                            : (p.career.plus_minus ?? 0) < 0
                              ? 'var(--danger)'
                              : 'var(--ink-muted)',
                      }}
                    >
                      {formatPlusMinus(p.career.plus_minus ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AppShell>
  )
}
