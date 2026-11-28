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
              Return to players
            </Link>
          }
        />
      </AppShell>
    )
  }

  const c = player.career

  return (
    <AppShell>
      <div style={{ marginBottom: 20 }}>
        <Link to="/players" className="link">
          ← All players
        </Link>
      </div>

      <section className="player-profile-hero stage-enter">
        <div className="player-identity">
          <div
            className="player-jersey-lg"
            style={{ backgroundColor: player.team?.color ?? '#262626' }}
          >
            {player.jersey_number !== null ? `#${player.jersey_number}` : '—'}
          </div>
          <div>
            <h1 className="page-title">{player.name}</h1>
            <div style={{ marginTop: 8 }}>
              {player.team ? (
                <TeamBadge team={player.team} />
              ) : (
                <span style={{ color: 'var(--p-muted)' }}>Unassigned</span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <div>
            <div className="stat-cell-label">Field goals</div>
            <div className="mono" style={{ fontWeight: 500, fontSize: '1.15rem', marginTop: 2 }}>
              {c.fgm ?? 0}-{c.fga ?? 0}
            </div>
          </div>
          <div>
            <div className="stat-cell-label">Three-pointers</div>
            <div className="mono" style={{ fontWeight: 500, fontSize: '1.15rem', marginTop: 2 }}>
              {c.fg3m ?? 0}-{c.fg3a ?? 0}
            </div>
          </div>
          <div>
            <div className="stat-cell-label">Free throws</div>
            <div className="mono" style={{ fontWeight: 500, fontSize: '1.15rem', marginTop: 2 }}>
              {c.ftm ?? 0}-{c.fta ?? 0}
            </div>
          </div>
        </div>
      </section>

      <section className="stat-strip" aria-label="Career averages">
        <div className="stat-cell">
          <div className="stat-cell-label">Games</div>
          <div className="stat-cell-val">{c.games ?? 0}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">PPG</div>
          <div className="stat-cell-val">{(c.ppg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">RPG</div>
          <div className="stat-cell-val">{(c.rpg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">APG</div>
          <div className="stat-cell-val">{(c.apg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">FG%</div>
          <div className="stat-cell-val">{formatPct(c.fg_pct)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">3P%</div>
          <div className="stat-cell-val">{formatPct(c.fg3_pct)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">FT%</div>
          <div className="stat-cell-val">{formatPct(c.ft_pct)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">Career +/-</div>
          <div className="stat-cell-val">{formatPlusMinus(c.plus_minus ?? 0)}</div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Game log</h2>
          <span className="section-meta">
            {gameLog.length} recorded appearance{gameLog.length === 1 ? '' : 's'}
          </span>
        </div>

        {gameLog.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--p-muted)' }}>
            No live or completed games recorded for this player yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Matchup</th>
                  <th style={{ textAlign: 'left' }}>Status</th>
                  <th>Pts</th>
                  <th>FG</th>
                  <th>3PT</th>
                  <th>FT</th>
                  <th>Reb</th>
                  <th>Ast</th>
                  <th>Stl</th>
                  <th>Blk</th>
                  <th>Tov</th>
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
                        <Link to={`/games/${game.id}`} style={{ fontWeight: 500 }}>
                          {side === 'home' ? 'vs' : '@'} {opp.name}{' '}
                          <span className="mono" style={{ color: 'var(--p-muted)', marginLeft: 8 }}>
                            {myScore}–{oppScore}
                          </span>
                        </Link>
                      </td>
                      <td style={{ textAlign: 'left' }}>
                        <StatusBadge status={game.status} />
                      </td>
                      <td style={{ fontWeight: 600 }}>{stats.points ?? 0}</td>
                      <td>{`${stats.fgm ?? 0}-${stats.fga ?? 0}`}</td>
                      <td>{`${stats.fg3m ?? 0}-${stats.fg3a ?? 0}`}</td>
                      <td>{`${stats.ftm ?? 0}-${stats.fta ?? 0}`}</td>
                      <td>{stats.reb ?? 0}</td>
                      <td>{stats.ast ?? 0}</td>
                      <td>{stats.stl ?? 0}</td>
                      <td>{stats.blk ?? 0}</td>
                      <td>{stats.tov ?? 0}</td>
                      <td>{stats.pf ?? 0}</td>
                      <td style={{ fontWeight: 500 }}>{formatPlusMinus(stats.plus_minus ?? 0)}</td>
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
