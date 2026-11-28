import { Link, useParams } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { StatusBadge } from '../components/StatusBadge'
import { TeamBadge } from '../components/TeamBadge'
import { formatPct, formatPlusMinus } from '../data/rules'
import { usePlayerDetail } from '../state/hooks'

export function PlayerDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { player, gameLog, loading, error } = usePlayerDetail(id)

  if (loading) {
    return (
      <AppShell>
        <LoadingBlocks rows={4} />
      </AppShell>
    )
  }

  if (error || !player) {
    return (
      <AppShell>
        <EmptyState
          title="Player not found"
          description={error ?? 'This player record could not be found.'}
          action={
            <Link to="/players" className="btn btn-primary">
              Back to Players
            </Link>
          }
        />
      </AppShell>
    )
  }

  const c = player.career

  return (
    <AppShell>
      <div style={{ marginBottom: 14 }}>
        <Link to="/players" className="btn btn-sm btn-ghost">
          ← All Players
        </Link>
      </div>

      <section className="player-profile-hero">
        <div className="player-identity">
          <div
            className="player-jersey-lg"
            style={{ backgroundColor: player.team?.color ?? '#334155' }}
          >
            {player.jersey_number !== null ? `#${player.jersey_number}` : '—'}
          </div>
          <div>
            <h1 className="page-title" style={{ fontSize: '1.8rem' }}>
              {player.name}
            </h1>
            <div style={{ marginTop: 6 }}>
              {player.team ? (
                <TeamBadge team={player.team} />
              ) : (
                <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>Unassigned</span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          <div>
            <div className="stat-tile-label">FG Made-Att</div>
            <div className="mono" style={{ fontWeight: 800, fontSize: '1.1rem' }}>
              {c.fgm ?? 0}-{c.fga ?? 0}
            </div>
          </div>
          <div>
            <div className="stat-tile-label">3PT Made-Att</div>
            <div className="mono" style={{ fontWeight: 800, fontSize: '1.1rem' }}>
              {c.fg3m ?? 0}-{c.fg3a ?? 0}
            </div>
          </div>
          <div>
            <div className="stat-tile-label">FT Made-Att</div>
            <div className="mono" style={{ fontWeight: 800, fontSize: '1.1rem' }}>
              {c.ftm ?? 0}-{c.fta ?? 0}
            </div>
          </div>
        </div>
      </section>

      <section className="stat-tiles" aria-label="Career averages">
        <div className="stat-tile">
          <div className="stat-tile-label">Games</div>
          <div className="stat-tile-val">{c.games ?? 0}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">PPG</div>
          <div className="stat-tile-val">{(c.ppg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">RPG</div>
          <div className="stat-tile-val">{(c.rpg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">APG</div>
          <div className="stat-tile-val">{(c.apg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">FG%</div>
          <div className="stat-tile-val">{formatPct(c.fg_pct)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">3P%</div>
          <div className="stat-tile-val">{formatPct(c.fg3_pct)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">FT%</div>
          <div className="stat-tile-val">{formatPct(c.ft_pct)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">Career +/-</div>
          <div className="stat-tile-val">{formatPlusMinus(c.plus_minus ?? 0)}</div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Game Log</h2>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
            {gameLog.length} recorded appearance{gameLog.length === 1 ? '' : 's'}
          </span>
        </div>

        {gameLog.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink-muted)' }}>
            No live or completed games recorded for this player yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Matchup</th>
                  <th style={{ textAlign: 'left' }}>Status</th>
                  <th>PTS</th>
                  <th>FG</th>
                  <th>3PT</th>
                  <th>FT</th>
                  <th>REB</th>
                  <th>AST</th>
                  <th>STL</th>
                  <th>BLK</th>
                  <th>TOV</th>
                  <th>PF</th>
                  <th>+/-</th>
                </tr>
              </thead>
              <tbody>
                {gameLog.map(({ game, side, stats }) => {
                  const opp = side === 'home' ? game.away_team : game.home_team
                  const myScore = side === 'home' ? game.home_points : game.away_points
                  const oppScore = side === 'home' ? game.away_points : game.home_points
                  return (
                    <tr key={game.id}>
                      <td>
                        <Link to={`/games/${game.id}`} style={{ fontWeight: 700 }}>
                          {side === 'home' ? 'vs' : '@'} {opp.name}{' '}
                          <span className="mono" style={{ color: 'var(--ink-muted)', marginLeft: 6 }}>
                            {myScore}-{oppScore}
                          </span>
                        </Link>
                      </td>
                      <td style={{ textAlign: 'left' }}>
                        <StatusBadge status={game.status} />
                      </td>
                      <td style={{ fontWeight: 800 }}>{stats.points ?? 0}</td>
                      <td>{`${stats.fgm ?? 0}-${stats.fga ?? 0}`}</td>
                      <td>{`${stats.fg3m ?? 0}-${stats.fg3a ?? 0}`}</td>
                      <td>{`${stats.ftm ?? 0}-${stats.fta ?? 0}`}</td>
                      <td>{stats.reb ?? 0}</td>
                      <td>{stats.ast ?? 0}</td>
                      <td>{stats.stl ?? 0}</td>
                      <td>{stats.blk ?? 0}</td>
                      <td>{stats.tov ?? 0}</td>
                      <td>{stats.pf ?? 0}</td>
                      <td style={{ fontWeight: 700 }}>{formatPlusMinus(stats.plus_minus ?? 0)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  )
}
