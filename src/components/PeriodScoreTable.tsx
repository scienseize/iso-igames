import { formatPeriod, periodPointsMatrix } from '../data/rules'
import type { GameEventRow, GameWithTeams } from '../data/types'
import { TeamBadge } from './TeamBadge'

export function PeriodScoreTable({
  game,
  events,
  activePeriod,
  embedded = false,
}: {
  game: GameWithTeams
  events: GameEventRow[]
  activePeriod?: number
  embedded?: boolean
}) {
  const maxPeriod = Math.max(game.rules.periods, activePeriod ?? game.period)
  const { home, away, periods } = periodPointsMatrix(events, maxPeriod)
  const currentP = activePeriod ?? game.period

  const table = (
    <div className="table-wrap">
      <table className="data-table period-table">
        <thead>
          <tr>
            <th>Line score</th>
            {periods.map((p) => (
              <th key={p} className={game.status === 'live' && p === currentP ? 'period-col-live' : undefined}>
                {formatPeriod(p, game.rules.periods)}
              </th>
            ))}
            <th className="box-pts-col">T</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <TeamBadge team={game.home_team} sideLabel="Home" />
            </td>
            {periods.map((p) => (
              <td key={p} className={game.status === 'live' && p === currentP ? 'period-col-live' : undefined}>
                {home[p] ?? 0}
              </td>
            ))}
            <td className="box-pts-cell">{game.home_points}</td>
          </tr>
          <tr>
            <td>
              <TeamBadge team={game.away_team} sideLabel="Away" />
            </td>
            {periods.map((p) => (
              <td key={p} className={game.status === 'live' && p === currentP ? 'period-col-live' : undefined}>
                {away[p] ?? 0}
              </td>
            ))}
            <td className="box-pts-cell">{game.away_points}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )

  if (embedded) {
    return <div className="scorebug-linescore">{table}</div>
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Scoring by period</h2>
        <span className="section-meta mono">
          {game.rules.periods}×{Math.round(game.rules.period_ms / 60_000)}m · {Math.round(game.rules.shot_ms / 1000)}s shot clock
        </span>
      </div>
      {table}
    </section>
  )
}
