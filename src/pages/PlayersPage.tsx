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
      {sortBy === key ? ' ↓' : ''}
    </button>
  )

  return (
    <AppShell>
      <div className="page-header stage-enter">
        <div>
          <h1 className="page-title">Player career statistics</h1>
          <p className="page-subtitle">
            {players.length} registered players across {teams.length} teams, aggregated from live and completed game logs.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      <div className="games-toolbar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div style={{ minWidth: 240 }}>
            <label htmlFor="player-search" className="sr-only">
              Search players
            </label>
            <input
              id="player-search"
              type="search"
              className="input"
              placeholder="Filter by player, #, or team…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={{ minWidth: 190 }}>
            <label htmlFor="team-filter" className="sr-only">
              Filter by team
            </label>
            <select
              id="team-filter"
              className="select"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
            >
              <option value="all">All teams ({teams.length})</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <span className="section-meta">
          Showing {sorted.length} player{sorted.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <LoadingBlocks rows={5} />
      ) : sorted.length === 0 ? (
        <EmptyState
          title="No matching players"
          description="Adjust your search filter or add new players in the Organizer Admin panel."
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
                  <th>{renderSortHeader('Pts', 'points')}</th>
                  <th>{renderSortHeader('FG%', 'fg_pct')}</th>
                  <th>{renderSortHeader('3P%', 'fg3_pct')}</th>
                  <th>FT%</th>
                  <th>Stl</th>
                  <th>Blk</th>
                  <th>{renderSortHeader('+/-', 'plus_minus')}</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link
                        to={`/players/${p.id}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 500 }}
                      >
                        <JerseyBadge number={p.jersey_number} color={p.team?.color ?? '#262626'} />
                        <span>{p.name}</span>
                      </Link>
                    </td>
                    <td style={{ textAlign: 'left' }}>
                      {p.team ? <TeamBadge team={p.team} /> : <span style={{ color: 'var(--p-muted)' }}>Unassigned</span>}
                    </td>
                    <td>{p.career.games ?? 0}</td>
                    <td style={{ fontWeight: 600 }}>{(p.career.ppg ?? 0).toFixed(1)}</td>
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
                        fontWeight: 500,
                        color:
                          (p.career.plus_minus ?? 0) > 0
                            ? 'var(--p-accent)'
                            : (p.career.plus_minus ?? 0) < 0
                              ? 'var(--sig-live)'
                              : 'var(--p-muted)',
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
