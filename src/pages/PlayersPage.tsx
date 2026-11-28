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

  const leaders = useMemo(() => {
    const active = players.filter((p) => (p.career.games ?? 0) > 0)
    const topOf = (key: 'ppg' | 'rpg' | 'apg' | 'plus_minus') =>
      active.slice().sort((a, b) => (b.career[key] ?? -999) - (a.career[key] ?? -999))[0] ?? null
    return {
      ppg: topOf('ppg'),
      rpg: topOf('rpg'),
      apg: topOf('apg'),
      pm: topOf('plus_minus'),
    }
  }, [players])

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
            {players.length} registered players across {teams.length} teams, aggregated from live and completed iGames event logs.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Broadcast Tournament Leaders Strip */}
      {!loading && leaders.ppg && (
        <section className="leaders-strip" aria-label="Tournament statistical leaders">
          {[
            { label: 'Scoring leader (PPG)', player: leaders.ppg, val: (leaders.ppg.career.ppg ?? 0).toFixed(1) },
            { label: 'Rebounding leader (RPG)', player: leaders.rpg, val: (leaders.rpg?.career.rpg ?? 0).toFixed(1) },
            { label: 'Assists leader (APG)', player: leaders.apg, val: (leaders.apg?.career.apg ?? 0).toFixed(1) },
            { label: 'Plus/minus leader (+/-)', player: leaders.pm, val: formatPlusMinus(leaders.pm?.career.plus_minus ?? 0) },
          ].map(({ label, player, val }) =>
            player ? (
              <Link
                key={label}
                to={`/players/${player.id}`}
                className="leader-cell"
                style={{ '--team-color': player.team?.color ?? '#0b6bcb' } as React.CSSProperties}
              >
                <div className="leader-label">{label}</div>
                <div className="leader-main">
                  <div className="leader-player">
                    <JerseyBadge number={player.jersey_number} color={player.team?.color ?? '#334155'} />
                    <div>
                      <div className="leader-name">{player.name}</div>
                      <div className="leader-team">{player.team?.name ?? 'Unassigned'}</div>
                    </div>
                  </div>
                  <div className="leader-val mono">{val}</div>
                </div>
              </Link>
            ) : null,
          )}
        </section>
      )}

      <div className="games-toolbar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end', flex: '1 1 480px' }}>
          <div className="search-field" style={{ flex: '0 1 260px' }}>
            <label htmlFor="player-search">Find player</label>
            <input
              id="player-search"
              type="search"
              className="input"
              placeholder="Name, jersey #, or team…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="search-field" style={{ flex: '0 1 210px', minWidth: 180 }}>
            <label htmlFor="team-filter">Team</label>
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
            <table className="data-table box-table">
              <thead>
                <tr>
                  <th className="box-player-col">Player</th>
                  <th style={{ textAlign: 'left' }}>Team</th>
                  <th className={sortBy === 'games' ? 'box-pts-col' : undefined}>{renderSortHeader('GP', 'games')}</th>
                  <th className={sortBy === 'ppg' ? 'box-pts-col' : undefined}>{renderSortHeader('PPG', 'ppg')}</th>
                  <th className={sortBy === 'rpg' ? 'box-pts-col' : undefined}>{renderSortHeader('RPG', 'rpg')}</th>
                  <th className={sortBy === 'apg' ? 'box-pts-col' : undefined}>{renderSortHeader('APG', 'apg')}</th>
                  <th className={sortBy === 'points' ? 'box-pts-col' : undefined}>{renderSortHeader('PTS', 'points')}</th>
                  <th className={sortBy === 'fg_pct' ? 'box-pts-col' : undefined}>{renderSortHeader('FG%', 'fg_pct')}</th>
                  <th className={sortBy === 'fg3_pct' ? 'box-pts-col' : undefined}>{renderSortHeader('3P%', 'fg3_pct')}</th>
                  <th>FT%</th>
                  <th>STL</th>
                  <th>BLK</th>
                  <th className={sortBy === 'plus_minus' ? 'box-pts-col' : undefined}>{renderSortHeader('+/-', 'plus_minus')}</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.id}>
                    <td className="box-player-cell">
                      <Link
                        to={`/players/${p.id}`}
                        className="box-player-wrap"
                      >
                        <JerseyBadge number={p.jersey_number} color={p.team?.color ?? '#262626'} />
                        <span className="box-player-link">{p.name}</span>
                      </Link>
                    </td>
                    <td style={{ textAlign: 'left', fontFamily: 'var(--font-text)' }}>
                      {p.team ? <TeamBadge team={p.team} /> : <span style={{ color: 'var(--p-muted)' }}>Unassigned</span>}
                    </td>
                    <td className={sortBy === 'games' ? 'box-pts-cell' : undefined}>{p.career.games ?? 0}</td>
                    <td className={sortBy === 'ppg' ? 'box-pts-cell' : 'box-key-cell'}>{(p.career.ppg ?? 0).toFixed(1)}</td>
                    <td className={sortBy === 'rpg' ? 'box-pts-cell' : undefined}>{(p.career.rpg ?? 0).toFixed(1)}</td>
                    <td className={sortBy === 'apg' ? 'box-pts-cell' : undefined}>{(p.career.apg ?? 0).toFixed(1)}</td>
                    <td className={sortBy === 'points' ? 'box-pts-cell' : undefined}>{p.career.points ?? 0}</td>
                    <td className={sortBy === 'fg_pct' ? 'box-pts-cell' : 'box-pct-cell'}>{formatPct(p.career.fg_pct)}</td>
                    <td className={sortBy === 'fg3_pct' ? 'box-pts-cell' : 'box-pct-cell'}>{formatPct(p.career.fg3_pct)}</td>
                    <td className="box-pct-cell">{formatPct(p.career.ft_pct)}</td>
                    <td>{p.career.stl ?? 0}</td>
                    <td>{p.career.blk ?? 0}</td>
                    <td
                      className={sortBy === 'plus_minus' ? 'box-pts-cell' : 'box-pm-cell'}
                      style={{
                        color:
                          (p.career.plus_minus ?? 0) > 0
                            ? 'var(--sig-good-ink)'
                            : (p.career.plus_minus ?? 0) < 0
                              ? 'var(--sig-live-ink)'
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
