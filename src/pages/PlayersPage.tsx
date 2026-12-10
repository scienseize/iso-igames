import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { formatPct, formatPlusMinus } from '../data/rules'
import type { PlayerWithCareer } from '../data/types'
import { playerPhoto } from '../lib/photos'
import { byStat, rankPlayers, type SortKey } from '../lib/ranks'
import { usePlayers, useTeams } from '../state/hooks'

const fixed1 = (v: number | null) => (v ?? 0).toFixed(1)
const whole = (v: number | null) => String(v ?? 0)
const pm = (v: number | null) => formatPlusMinus(v ?? 0)

const COLUMNS: { key: SortKey; label: string; title: string; fmt: (v: number | null) => string }[] = [
  { key: 'games', label: 'GP', title: 'Games played', fmt: whole },
  { key: 'mpg', label: 'MPG', title: 'Minutes per game, estimated from the lineup saved with each stat', fmt: fixed1 },
  { key: 'ppg', label: 'PPG', title: 'Points per game', fmt: fixed1 },
  { key: 'rpg', label: 'RPG', title: 'Rebounds per game', fmt: fixed1 },
  { key: 'apg', label: 'APG', title: 'Assists per game', fmt: fixed1 },
  { key: 'points', label: 'PTS', title: 'Total points', fmt: whole },
  { key: 'fg_pct', label: 'FG%', title: 'Field goal percentage', fmt: formatPct },
  { key: 'fg3_pct', label: '3P%', title: 'Three-point percentage', fmt: formatPct },
  { key: 'ft_pct', label: 'FT%', title: 'Free throw percentage', fmt: formatPct },
  { key: 'stl', label: 'STL', title: 'Total steals', fmt: whole },
  { key: 'blk', label: 'BLK', title: 'Total blocks', fmt: whole },
  { key: 'plus_minus', label: '+/-', title: 'Plus/minus', fmt: pm },
]

const CATEGORIES: { key: SortKey; title: string; unit: string; fmt: (v: number | null) => string }[] = [
  { key: 'ppg', title: 'Points', unit: 'per game', fmt: fixed1 },
  { key: 'rpg', title: 'Rebounds', unit: 'per game', fmt: fixed1 },
  { key: 'apg', title: 'Assists', unit: 'per game', fmt: fixed1 },
  { key: 'plus_minus', title: 'Plus/minus', unit: 'all games', fmt: pm },
]

const teamColor = (p: PlayerWithCareer) => p.team?.color ?? 'var(--p-muted)'

export function PlayersPage() {
  const { players, loading, error } = usePlayers()
  const { teams } = useTeams()
  const [teamFilter, setTeamFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('ppg')

  const leaders = useMemo(() => {
    const active = players.filter((p) => (p.career.games ?? 0) > 0)
    return CATEGORIES.map((cat) => ({ ...cat, top: active.slice().sort(byStat(cat.key)).slice(0, 3) }))
  }, [players])

  const ranks = useMemo(() => rankPlayers(players, sortBy), [players, sortBy])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return players
      .filter(
        (p) =>
          (teamFilter === 'all' || p.team_id === teamFilter) &&
          (!q ||
            p.name.toLowerCase().includes(q) ||
            String(p.jersey_number ?? '').includes(q) ||
            (p.team?.name.toLowerCase().includes(q) ?? false)),
      )
      .sort(byStat(sortBy))
  }, [players, teamFilter, query, sortBy])

  return (
    <AppShell bleed>
      <div className="players-canvas">
        <div className="wrap">
          <h1 className="players-title">Players</h1>

          {error && <div className="alert alert-error">{error}</div>}

          {!loading && leaders[0].top.length > 0 && (
            <section className="players-leaders" aria-labelledby="leaders-heading">
              <h2 id="leaders-heading" className="players-section-title">
                League leaders
              </h2>
              <div className="players-leaders-grid">
                {leaders.map(({ key, title, unit, fmt, top: [first, ...rest] }) => {
                  const photo = playerPhoto(first.name)
                  return (
                  <article key={key} className="players-cat">
                    {photo && <span className="player-peek" aria-hidden="true"><img src={photo} alt="" /></span>}
                    <h3 className="players-cat-title">
                      {title} <span>{unit}</span>
                    </h3>
                    <Link
                      to={`/players/${first.id}`}
                      className="players-cat-lead"
                      style={{ '--team-color': teamColor(first) } as React.CSSProperties}
                    >
                      <span className="editorial-team-bar" aria-hidden="true" />
                      <span className="players-cat-who">
                        <span className="players-cat-name">{first.name}</span>
                        <span className="players-cat-team">
                          {first.jersey_number !== null && `#${first.jersey_number} `}
                          {first.team?.name ?? 'Unassigned'}
                        </span>
                      </span>
                      <span className="players-cat-val">{fmt(first.career[key] as number | null)}</span>
                    </Link>
                    {rest.length > 0 && (
                      <ol className="players-cat-rest" start={2}>
                        {rest.map((p) => (
                          <li key={p.id}>
                            <Link to={`/players/${p.id}`}>
                              <span className="players-dot" style={{ background: teamColor(p) }} aria-hidden="true" />
                              <span className="players-cat-rest-name">{p.name}</span>
                              <span className="players-cat-rest-val">{fmt(p.career[key] as number | null)}</span>
                            </Link>
                          </li>
                        ))}
                      </ol>
                    )}
                  </article>
                  )
                })}
              </div>
            </section>
          )}

          <section className="players-table-section" aria-labelledby="all-players-heading">
            <div className="players-table-head">
              <h2 id="all-players-heading" className="players-section-title">
                All players {!loading && <span className="players-count">{rows.length}</span>}
              </h2>
              <div className="players-filters">
                <label className="search-field">
                  <span>Find player</span>
                  <input
                    type="search"
                    className="input"
                    placeholder="Name, jersey or team"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <label className="search-field">
                  <span>Team</span>
                  <select className="select" value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
                    <option value="all">All teams</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {loading ? (
              <LoadingBlocks rows={5} />
            ) : rows.length === 0 ? (
              <EmptyState title="No matching players" description="Try a different name or team." />
            ) : (
              <div className="table-wrap">
                <table className="data-table box-table players-table">
                  <thead>
                    <tr>
                      <th className="players-rank">Rk</th>
                      <th className="box-player-col">Player</th>
                      {COLUMNS.map((c) => (
                        <th
                          key={c.key}
                          aria-sort={sortBy === c.key ? 'descending' : undefined}
                          className={sortBy === c.key ? 'is-sorted' : undefined}
                        >
                          <button type="button" className="sort-btn" title={`Sort by ${c.title.toLowerCase()}`} onClick={() => setSortBy(c.key)}>
                            {c.label}
                            <span aria-hidden="true">{sortBy === c.key ? '▾' : ''}</span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.id}>
                        <td className="players-rank">{ranks.get(p.id) ?? '—'}</td>
                        <td className="box-player-cell">
                          <Link
                            to={`/players/${p.id}`}
                            className="players-row-who"
                            style={{ '--team-color': teamColor(p) } as React.CSSProperties}
                          >
                            <span className="players-row-bar" aria-hidden="true" />
                            <span>
                              <span className="players-row-name">{p.name}</span>
                              <span className="players-row-team">
                                {p.jersey_number !== null && `#${p.jersey_number} `}
                                {p.team?.name ?? 'Unassigned'}
                              </span>
                            </span>
                          </Link>
                        </td>
                        {COLUMNS.map((c) => {
                          const v = p.career[c.key] as number | null
                          const tone = c.key === 'plus_minus' ? ((v ?? 0) > 0 ? ' is-up' : (v ?? 0) < 0 ? ' is-down' : '') : ''
                          return (
                            <td key={c.key} className={`${sortBy === c.key ? 'is-sorted' : ''}${tone}`}>
                              {c.fmt(v)}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  )
}
