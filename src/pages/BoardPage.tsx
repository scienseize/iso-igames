import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { formatPeriod, isTeamInBonus } from '../data/rules'
import { formatGameClock } from '../lib/clock'
import { useBoardClock, useGame } from '../state/hooks'

const BOARD_FOUL_SLOTS = 5

function scoreLenClass(points: number): string {
  const len = String(points).length
  if (len >= 3) return 'is-3digit'
  if (len === 2) return 'is-2digit'
  return 'is-1digit'
}

function BoardTeamFoulCircles({
  side,
  fouls,
  inBonus,
}: {
  side: 'home' | 'away'
  fouls: number
  inBonus: boolean
}) {
  const clamped = Math.min(Math.max(fouls, 0), BOARD_FOUL_SLOTS)
  const label = side === 'home' ? 'Home' : 'Guest'
  return (
    <div
      className={`board-fouls-row board-fouls-row--${side}${inBonus ? ' penalty' : ''}`}
      aria-label={`${label} team fouls: ${fouls} of ${BOARD_FOUL_SLOTS}`}
    >
      <span className="board-indicator-label">FOULS</span>
      <div className="board-foul-circles" aria-hidden="true">
        {Array.from({ length: BOARD_FOUL_SLOTS }, (_, idx) => {
          const lit = idx < clamped
          return (
            <span
              key={idx}
              className={`board-foul-circle${lit ? (inBonus ? ' lit penalty' : ' lit') : ''}`}
            />
          )
        })}
      </div>
    </div>
  )
}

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

  const clockText = formatGameClock(clock.gameMs)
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
        {/* Left Full-Height Column: HOME + Score + Bonus */}
        <section
          className="board-team-col board-team-col--home"
          style={{ '--team-color': game.home_team.color } as React.CSSProperties}
          aria-label={`Home team ${game.home_team.name}`}
        >
          <header className="board-wing-label board-wing-label--home">
            <span className="board-side-kicker">HOME</span>
            <h1 className="board-team-title">{game.home_team.name}</h1>
          </header>

          <div className="board-digit-well board-score-well" aria-label={`${game.home_team.name} score`}>
            <span className={`board-score-digits ${scoreLenClass(game.home_points)}`}>{game.home_points}</span>
          </div>

          <BoardTeamFoulCircles side="home" fouls={homeFouls} inBonus={homeBonus} />
        </section>

        {/* Center Full-Height Column: Framed Game Clock (Top) + Period & Poss (Bottom) */}
        <section className="board-center-stack" aria-label="Game clock, period, and possession">
          <div className={`board-clock-frame${clockUrgent ? ' urgent' : ''}`} aria-label="Game clock">
            <div className="board-digit-well board-clock-well">
              <span className={`board-clock-digits${clockText.length >= 5 ? ' is-5char' : ''}`}>
                {clockText}
              </span>
            </div>
          </div>

          <div className="board-period-bay">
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
        </section>

        {/* Right Full-Height Column: GUEST + Score + Bonus */}
        <section
          className="board-team-col board-team-col--away"
          style={{ '--team-color': game.away_team.color } as React.CSSProperties}
          aria-label={`Guest team ${game.away_team.name}`}
        >
          <header className="board-wing-label board-wing-label--away">
            <span className="board-side-kicker">GUEST</span>
            <h1 className="board-team-title">{game.away_team.name}</h1>
          </header>

          <div className="board-digit-well board-score-well" aria-label={`${game.away_team.name} score`}>
            <span className={`board-score-digits ${scoreLenClass(game.away_points)}`}>{game.away_points}</span>
          </div>

          <BoardTeamFoulCircles side="away" fouls={awayFouls} inBonus={awayBonus} />
        </section>
      </main>
    </div>
  )
}
