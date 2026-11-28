import { formatPeriod, periodPointsMatrix } from '../data/rules'
import type { GameEventRow, GameWithTeams } from '../data/types'
import { TeamBadge } from './TeamBadge'

export function PeriodScoreTable({
  game,
  events,
}: {
  game: GameWithTeams
  events: GameEventRow[]
}) {
  const maxPeriod = Math.max(game.rules.periods, game.period)
  const { home, away, periods } = periodPointsMatrix(events, maxPeriod)

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Scoring by Period</h2>
        <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
          {game.rules.periods}×{Math.round(game.rules.period_ms / 60_000)}m · {Math.round(game.rules.shot_ms / 1000)}s shot clock
        </span>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Team</th>
              {periods.map((p) => (
                <th key={p}>{formatPeriod(p, game.rules.periods)}</th>
              ))}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <TeamBadge team={game.home_team} sideLabel="Home" />
              </td>
              {periods.map((p) => (
                <td key={p}>{home[p] ?? 0}</td>
              ))}
              <td style={{ fontWeight: 800, fontSize: '0.96rem' }}>{game.home_points}</td>
            </tr>
            <tr>
              <td>
                <TeamBadge team={game.away_team} sideLabel="Away" />
              </td>
              {periods.map((p) => (
                <td key={p}>{away[p] ?? 0}</td>
              ))}
              <td style={{ fontWeight: 800, fontSize: '0.96rem' }}>{game.away_points}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}
