import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { formatPeriod, isTeamInBonus, teamFouls, timeoutsAllowance, timeoutsRemaining } from '../data/rules'
import { formatGameClock, formatTimeoutClock } from '../lib/clock'
import { useBoardClock, useGame } from '../state/hooks'

const BOARD_FOUL_SLOTS = 5

/**
 * Calibrate a hex team color for high-contrast LED legibility on #06080c while
 * preserving the team's true hue (lifts dark navies/crimsons/blacks cleanly).
 */
function boardTeamInk(hex: string): string {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return hex
  const raw = m[1]
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  let r = parseInt(full.slice(0, 2), 16) / 255
  let g = parseInt(full.slice(2, 4), 16) / 255
  let b = parseInt(full.slice(4, 6), 16) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d > 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
    else if (max === g) h = ((b - r) / d + 2) / 6
    else h = ((r - g) / d + 4) / 6
  }
  let l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))

  // Ensure LED-grade contrast on dark #06080c wells without washing out bright colors
  const minLightness = s < 0.12 ? 0.84 : h > 0.55 && h < 0.78 ? 0.64 : 0.56
  if (l < minLightness) l = minLightness
  const sat = s > 0.08 ? Math.min(1, Math.max(s, 0.72)) : s

  const hue2rgb = (p: number, q: number, t: number) => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat
  const p = 2 * l - q
  r = sat === 0 ? l : hue2rgb(p, q, h + 1 / 3)
  g = sat === 0 ? l : hue2rgb(p, q, h)
  b = sat === 0 ? l : hue2rgb(p, q, h - 1 / 3)

  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v * 255)))
      .toString(16)
      .padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function BoardTeamFoulCircles({
  side,
  teamName,
  fouls,
  inBonus,
}: {
  side: 'home' | 'away'
  teamName: string
  fouls: number
  inBonus: boolean
}) {
  const clamped = Math.min(Math.max(fouls, 0), BOARD_FOUL_SLOTS)
  return (
    <div
      className={`board-meta-group board-fouls-group board-fouls-group--${side}${inBonus ? ' penalty' : ''}`}
      aria-label={`${teamName} team fouls: ${fouls} of ${BOARD_FOUL_SLOTS}`}
    >
      <span className="board-meta-label">FOULS</span>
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

function BoardTeamTimeouts({
  side,
  teamName,
  remaining,
  total,
}: {
  side: 'home' | 'away'
  teamName: string
  remaining: number
  total: number
}) {
  const slots = Math.max(total, 0)
  const clamped = Math.min(Math.max(remaining, 0), slots)
  return (
    <div
      className={`board-meta-group board-timeouts-group board-timeouts-group--${side}`}
      aria-label={`${teamName} timeouts remaining: ${clamped} of ${slots}`}
    >
      <span className="board-meta-label">TIMEOUTS</span>
      <div className="board-timeout-pills" aria-hidden="true">
        {Array.from({ length: slots }, (_, idx) => {
          const lit = idx < clamped
          return <span key={idx} className={`board-timeout-pill${lit ? ' lit' : ''}`} />
        })}
      </div>
    </div>
  )
}

function BoardPossessionArrow({
  side,
  teamName,
  active,
}: {
  side: 'home' | 'away'
  teamName: string
  active: boolean
}) {
  return (
    <span
      className={`board-poss-arrow board-poss-arrow--${side}${active ? ' lit' : ''}`}
      aria-label={`${teamName} possession ${active ? 'active' : 'inactive'}`}
    >
      <svg viewBox="0 0 24 34" aria-hidden="true" focusable="false">
        {side === 'home' ? (
          <polygon points="22,2 2,17 22,32" />
        ) : (
          <polygon points="2,2 22,17 2,32" />
        )}
      </svg>
    </span>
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

  const homeFouls = teamFouls(teamTotals.home.fouls, period, game.rules)
  const awayFouls = teamFouls(teamTotals.away.fouls, period, game.rules)
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)
  const maxTimeouts = timeoutsAllowance(period, game.rules)
  const homeTimeoutsLeft = timeoutsRemaining(teamTotals.home.timeouts, period, game.rules)
  const awayTimeoutsLeft = timeoutsRemaining(teamTotals.away.timeouts, period, game.rules)

  // During a team timeout the clock panel shows the 1-minute countdown instead of the game clock.
  const timeoutTeam = clock.timeoutSide ? (clock.timeoutSide === 'home' ? game.home_team : game.away_team) : null
  const clockText = timeoutTeam ? formatTimeoutClock(clock.timeoutMs) : formatGameClock(clock.gameMs)
  const clockUrgent = !timeoutTeam && clock.gameMs <= 10_000
  const homePoss = clock.possession === 'home'
  const awayPoss = clock.possession === 'away'

  const homeInk = boardTeamInk(game.home_team.color)
  const awayInk = boardTeamInk(game.away_team.color)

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
        {/* Top Full-Width Panel: Game Clock */}
        <section
          className={`board-card board-clock-panel${clockUrgent ? ' urgent' : ''}${timeoutTeam ? ' is-timeout' : ''}${clock.signalLost ? ' is-lost' : ''}`}
          aria-label={timeoutTeam ? `Timeout ${timeoutTeam.name}` : 'Game clock'}
        >
          {timeoutTeam && <span className="board-timeout-label">TIMEOUT · {timeoutTeam.name.toUpperCase()}</span>}
          <span className="board-clock-digits">{clockText}</span>
          {clock.signalLost && (
            <span className="board-signal-lost" role="status">
              NO SIGNAL FROM CONSOLE
            </span>
          )}
        </section>

        {/* Bottom Left Panel: Home Header + Poss Arrow, 3-Digit Score, Fouls & Timeouts Footer */}
        <section
          className="board-card board-team-panel board-team-panel--home"
          style={
            {
              '--team-color': game.home_team.color,
              '--team-ink': homeInk,
            } as React.CSSProperties
          }
          aria-label={`Home team ${game.home_team.name}`}
        >
          <header className="board-team-header board-team-header--home">
            <h1 className="board-team-title">{game.home_team.name}</h1>
            <BoardPossessionArrow side="home" teamName={game.home_team.name} active={homePoss} />
          </header>

          <div className="board-score-well" aria-label={`${game.home_team.name} score`}>
            <span className="board-score-digits">{game.home_points}</span>
          </div>

          <footer className="board-team-footer board-team-footer--home">
            <BoardTeamFoulCircles
              side="home"
              teamName={game.home_team.name}
              fouls={homeFouls}
              inBonus={homeBonus}
            />
            <BoardTeamTimeouts
              side="home"
              teamName={game.home_team.name}
              remaining={homeTimeoutsLeft}
              total={maxTimeouts}
            />
          </footer>
        </section>

        {/* Bottom Center Panel: Period */}
        <section className="board-card board-period-panel" aria-label={`Period ${periodDisplay}`}>
          <span className="board-period-heading">PERIOD</span>
          <div className="board-period-body">
            <span className={`board-period-digits${isOvertime ? ' is-ot' : ''}`}>{periodDisplay}</span>
          </div>
        </section>

        {/* Bottom Right Panel: Away Poss Arrow + Header, 3-Digit Score, Timeouts & Fouls Footer */}
        <section
          className="board-card board-team-panel board-team-panel--away"
          style={
            {
              '--team-color': game.away_team.color,
              '--team-ink': awayInk,
            } as React.CSSProperties
          }
          aria-label={`Away team ${game.away_team.name}`}
        >
          <header className="board-team-header board-team-header--away">
            <BoardPossessionArrow side="away" teamName={game.away_team.name} active={awayPoss} />
            <h1 className="board-team-title">{game.away_team.name}</h1>
          </header>

          <div className="board-score-well" aria-label={`${game.away_team.name} score`}>
            <span className="board-score-digits">{game.away_points}</span>
          </div>

          <footer className="board-team-footer board-team-footer--away">
            <BoardTeamTimeouts
              side="away"
              teamName={game.away_team.name}
              remaining={awayTimeoutsLeft}
              total={maxTimeouts}
            />
            <BoardTeamFoulCircles
              side="away"
              teamName={game.away_team.name}
              fouls={awayFouls}
              inBonus={awayBonus}
            />
          </footer>
        </section>
      </main>
    </div>
  )
}
