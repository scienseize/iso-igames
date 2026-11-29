import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { formatPeriod, isTeamInBonus } from '../data/rules'
import { formatGameClock } from '../lib/clock'
import { useBoardClock, useGame } from '../state/hooks'

export function BoardPage() {
  const { gameId } = useParams<{ gameId: string }>()
  const { game, teamTotals, loading, error } = useGame(gameId)
  const clock = useBoardClock(gameId, game)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      // Fullscreen API blocked or unsupported
    }
  }

  if (loading) {
    return (
      <div className="arena-page" style={{ padding: 32 }}>
        <LoadingBlocks rows={3} />
      </div>
    )
  }

  if (error || !game) {
    return (
      <div className="arena-page" style={{ padding: 32 }}>
        <EmptyState
          title="Scoreboard unavailable"
          description={error ?? 'Could not find the requested game.'}
          action={
            <Link to="/" className="btn btn-primary">
              Return to games
            </Link>
          }
        />
      </div>
    )
  }

  const period = clock.period
  const isOvertime = period > game.rules.periods
  const periodDisplay = isOvertime ? formatPeriod(period, game.rules.periods) : String(period)

  const homeFouls = teamTotals.home.fouls[period] ?? 0
  const awayFouls = teamTotals.away.fouls[period] ?? 0
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)

  const clockUrgent = clock.gameMs <= 10_000
  const homePoss = clock.possession === 'home'
  const awayPoss = clock.possession === 'away'

  return (
    <div className="board-screen" aria-label={`${game.home_team.name} vs ${game.away_team.name} scoreboard`}>
      <div className="board-hover-bar">
        <button type="button" className="btn btn-sm btn-arena" onClick={() => void toggleFullscreen()}>
          {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
        <Link to={`/console/${game.id}`} className="btn btn-sm btn-arena">
          Console
        </Link>
        <Link to={`/games/${game.id}`} className="btn btn-sm btn-arena">
          Exit
        </Link>
      </div>

      <main className="board-chassis">
        {/* Top-Center Framed Clock Bay */}
        <header className="board-clock-bay">
          <div className="board-wing-label board-wing-label--home">
            <span
              className="board-team-stripe"
              style={{ background: game.home_team.color }}
              aria-hidden="true"
            />
            <span className="board-side-kicker">HOME</span>
            <h1 className="board-team-title">{game.home_team.name}</h1>
          </div>

          <div
            className={`board-clock-frame${clockUrgent ? ' urgent' : ''}`}
            aria-label="Game clock"
          >
            <div className="board-digit-well board-clock-well">
              <span className="board-clock-digits">{formatGameClock(clock.gameMs)}</span>
            </div>
          </div>

          <div className="board-wing-label board-wing-label--away">
            <span
              className="board-team-stripe"
              style={{ background: game.away_team.color }}
              aria-hidden="true"
            />
            <span className="board-side-kicker">GUEST</span>
            <h1 className="board-team-title">{game.away_team.name}</h1>
          </div>
        </header>

        {/* Main 3-Column Scoreboard Stage: HOME SCORE | POSS + PERIOD + POSS | GUEST SCORE */}
        <section className="board-stage" aria-label="Scores, period, possession, and bonus">
          {/* Home Score + Bonus */}
          <div
            className="board-score-col board-score-col--home"
            style={{ '--team-color': game.home_team.color } as React.CSSProperties}
          >
            <div className="board-digit-well board-score-well" aria-label={`${game.home_team.name} score`}>
              <span className="board-score-digits">{game.home_points}</span>
            </div>

            <div
              className={`board-bonus-row board-bonus-row--home${homeBonus ? ' lit' : ''}`}
              aria-label={`Home bonus ${homeBonus ? 'active' : 'inactive'}`}
            >
              <span className="board-lamp-well" aria-hidden="true">
                <span className="board-lamp-dot" />
              </span>
              <span className="board-indicator-label">BONUS</span>
            </div>
          </div>

          {/* Center Period + Left/Right Possession Indicators */}
          <div className="board-center-col">
            <div className="board-period-heading">PERIOD</div>

            <div className="board-period-cluster">
              <div
                className={`board-poss-unit${homePoss ? ' lit' : ''}`}
                aria-label={`Home possession ${homePoss ? 'active' : 'inactive'}`}
              >
                <div className="board-poss-well" aria-hidden="true">
                  <span className="board-poss-tri board-poss-tri--left" />
                </div>
                <span className="board-poss-label">POSS</span>
              </div>

              <div className="board-digit-well board-period-well" aria-label={`Period ${periodDisplay}`}>
                <span className={`board-period-digits${isOvertime ? ' is-ot' : ''}`}>{periodDisplay}</span>
              </div>

              <div
                className={`board-poss-unit${awayPoss ? ' lit' : ''}`}
                aria-label={`Guest possession ${awayPoss ? 'active' : 'inactive'}`}
              >
                <div className="board-poss-well" aria-hidden="true">
                  <span className="board-poss-tri board-poss-tri--right" />
                </div>
                <span className="board-poss-label">POSS</span>
              </div>
            </div>
          </div>

          {/* Guest Score + Bonus */}
          <div
            className="board-score-col board-score-col--away"
            style={{ '--team-color': game.away_team.color } as React.CSSProperties}
          >
            <div className="board-digit-well board-score-well" aria-label={`${game.away_team.name} score`}>
              <span className="board-score-digits">{game.away_points}</span>
            </div>

            <div
              className={`board-bonus-row board-bonus-row--away${awayBonus ? ' lit' : ''}`}
              aria-label={`Guest bonus ${awayBonus ? 'active' : 'inactive'}`}
            >
              <span className="board-indicator-label">BONUS</span>
              <span className="board-lamp-well" aria-hidden="true">
                <span className="board-lamp-dot" />
              </span>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
