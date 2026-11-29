// Compact live-game dashboard for the public "Watch live" button: score, line score, team stats
// and a shot chart filterable by team and quarter. Live via useGame (Realtime) and the board clock.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { isFieldGoalType } from '../data/courtSvg'
import { formatPct, formatPeriod, periodPointsMatrix } from '../data/rules'
import type { Side } from '../data/types'
import { formatGameClock } from '../lib/clock'
import type { Line } from '../lib/stats'
import { useBoardClock, useGame } from '../state/hooks'
import { QuarterShotCourtSvg } from './GameStoryVisuals'

type Totals = Omit<Line, 'side' | 'fg_pct' | 'fg3_pct' | 'ft_pct' | 'plus_minus'>
const ZERO: Totals = {
  points: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0,
  oreb: 0, dreb: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
}

/** Team totals summed from the player box score (stats.ts), so they match the box score exactly. */
function teamTotalsFromBox(box: Map<string, Line>): Record<Side, Totals> {
  const out: Record<Side, Totals> = { home: { ...ZERO }, away: { ...ZERO } }
  for (const line of box.values()) {
    const t = out[line.side]
    for (const k of Object.keys(ZERO) as (keyof Totals)[]) t[k] += line[k]
  }
  return out
}

const pct = (made: number, att: number) => (att === 0 ? null : made / att)

export function LiveGameDashboard({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { game, roster, events, box, loading } = useGame(gameId)
  const clock = useBoardClock(gameId, game)
  const [tab, setTab] = useState<'stats' | 'shots'>('stats')
  const [sideFilter, setSideFilter] = useState<'both' | Side>('both')
  const [period, setPeriod] = useState<'all' | number>('all')

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const totals = useMemo(() => teamTotalsFromBox(box), [box])
  const maxPeriod = Math.max(game?.rules.periods ?? 4, clock.period)
  const lineScore = useMemo(() => periodPointsMatrix(events, maxPeriod), [events, maxPeriod])
  const shotEvents = useMemo(
    () =>
      events.filter(
        (e) =>
          !e.voided &&
          (isFieldGoalType(e.type) || e.type === 'ft_made' || e.type === 'ft_miss') &&
          (period === 'all' || e.period === period),
      ),
    [events, period],
  )

  const rows: { label: string; home: string; away: string; homePct?: string; awayPct?: string }[] = [
    { label: 'Field goals', home: `${totals.home.fgm}-${totals.home.fga}`, away: `${totals.away.fgm}-${totals.away.fga}`,
      homePct: formatPct(pct(totals.home.fgm, totals.home.fga)), awayPct: formatPct(pct(totals.away.fgm, totals.away.fga)) },
    { label: '3PT field goals', home: `${totals.home.fg3m}-${totals.home.fg3a}`, away: `${totals.away.fg3m}-${totals.away.fg3a}`,
      homePct: formatPct(pct(totals.home.fg3m, totals.home.fg3a)), awayPct: formatPct(pct(totals.away.fg3m, totals.away.fg3a)) },
    { label: 'Free throws', home: `${totals.home.ftm}-${totals.home.fta}`, away: `${totals.away.ftm}-${totals.away.fta}`,
      homePct: formatPct(pct(totals.home.ftm, totals.home.fta)), awayPct: formatPct(pct(totals.away.ftm, totals.away.fta)) },
    { label: 'Rebounds', home: String(totals.home.reb), away: String(totals.away.reb) },
    { label: 'Offensive rebounds', home: String(totals.home.oreb), away: String(totals.away.oreb) },
    { label: 'Assists', home: String(totals.home.ast), away: String(totals.away.ast) },
    { label: 'Blocks', home: String(totals.home.blk), away: String(totals.away.blk) },
    { label: 'Steals', home: String(totals.home.stl), away: String(totals.away.stl) },
    { label: 'Turnovers', home: String(totals.home.tov), away: String(totals.away.tov) },
    { label: 'Fouls', home: String(totals.home.pf), away: String(totals.away.pf) },
  ]

  const status = !game
    ? ''
    : game.status === 'final'
      ? 'FINAL'
      : game.status === 'live'
        ? `${formatPeriod(clock.period, game.rules.periods)} · ${formatGameClock(clock.gameMs)}`
        : 'UPCOMING'

  return (
    <dialog ref={dialogRef} className="live-dash" aria-label="Live game dashboard" onClose={onClose}>
      <div className="live-dash-top">
        <div className="live-dash-tabs" role="tablist" aria-label="Dashboard view">
          <button type="button" role="tab" aria-selected={tab === 'stats'} className={tab === 'stats' ? 'active' : ''}
            onClick={() => setTab('stats')}>
            Team Stats
          </button>
          <button type="button" role="tab" aria-selected={tab === 'shots'} className={tab === 'shots' ? 'active' : ''}
            onClick={() => setTab('shots')}>
            Shot Chart
          </button>
        </div>
        <button type="button" className="live-dash-close" aria-label="Close" onClick={() => dialogRef.current?.close()}>
          ×
        </button>
      </div>

      {loading || !game ? (
        <p className="live-dash-empty">Loading the live game…</p>
      ) : (
        <>
          <header className="live-dash-head">
            <div className="live-dash-team">
              <span className="live-dash-swatch" style={{ background: game.home_team.color }} aria-hidden="true" />
              <span className="live-dash-name">{game.home_team.name}</span>
            </div>
            <div className="live-dash-mid">
              <span className={`live-dash-status${game.status === 'live' ? ' is-live' : ''}`}>{status}</span>
              <table className="live-dash-line" aria-label="Score by period">
                <thead>
                  <tr>
                    <th aria-label="Team" />
                    {lineScore.periods.map((p) => <th key={p}>{formatPeriod(p, game.rules.periods)}</th>)}
                    <th>T</th>
                  </tr>
                </thead>
                <tbody>
                  {(['home', 'away'] as const).map((s) => (
                    <tr key={s}>
                      <th scope="row">{(s === 'home' ? game.home_team : game.away_team).name.slice(0, 3).toUpperCase()}</th>
                      {lineScore.periods.map((p) => <td key={p}>{lineScore[s][p] ?? 0}</td>)}
                      <td className="live-dash-line-total">{s === 'home' ? game.home_points : game.away_points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="live-dash-team live-dash-team--away">
              <span className="live-dash-name">{game.away_team.name}</span>
              <span className="live-dash-swatch" style={{ background: game.away_team.color }} aria-hidden="true" />
            </div>
            <span className={`live-dash-score${game.home_points < game.away_points ? ' is-trailing' : ''}`}
              aria-label={`${game.home_team.name} ${game.home_points}`}>
              {game.home_points}
            </span>
            <span className={`live-dash-score live-dash-score--away${game.away_points < game.home_points ? ' is-trailing' : ''}`}
              aria-label={`${game.away_team.name} ${game.away_points}`}>
              {game.away_points}
            </span>
          </header>

          <div className="live-dash-body">
            {tab === 'stats' ? (
              <table className="live-dash-stats" aria-label="Team stats">
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <td className="live-dash-pct">{r.homePct}</td>
                      <td className="live-dash-val">{r.home}</td>
                      <th scope="row">{r.label}{r.homePct !== undefined && <span className="live-dash-pct"> (%)</span>}</th>
                      <td className="live-dash-val live-dash-val--away">{r.away}</td>
                      <td className="live-dash-pct">{r.awayPct}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="live-dash-shots">
                <div className="court-pills" role="group" aria-label="Filter shot chart by quarter">
                  <button type="button" className={`court-pill${period === 'all' ? ' active' : ''}`}
                    aria-pressed={period === 'all'} onClick={() => setPeriod('all')}>
                    All
                  </button>
                  {lineScore.periods.map((p) => (
                    <button key={p} type="button" className={`court-pill${period === p ? ' active' : ''}`}
                      aria-pressed={period === p} onClick={() => setPeriod(p)}>
                      {formatPeriod(p, game.rules.periods)}
                    </button>
                  ))}
                </div>
                <QuarterShotCourtSvg
                  game={game}
                  roster={roster}
                  shotEvents={shotEvents}
                  sideFilter={sideFilter}
                  onSideFilter={setSideFilter}
                  title={period === 'all' ? 'SHOT CHART · ALL QUARTERS' : `SHOT CHART · ${formatPeriod(period, game.rules.periods)}`}
                />
              </div>
            )}
          </div>

          <footer className="live-dash-foot">
            <Link to={`/games/${game.id}`} onClick={() => dialogRef.current?.close()}>Full game page →</Link>
            <Link to={`/board/${game.id}`} onClick={() => dialogRef.current?.close()}>Big screen ↗</Link>
          </footer>
        </>
      )}
    </dialog>
  )
}
