import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { formatPeriod, isTeamInBonus, timeoutsAllowance, timeoutsRemaining } from '../data/rules'
import type { RosterPlayer } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import type { Line } from '../lib/stats'
import { useBoardClock, useGame } from '../state/hooks'

function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  return parts.length > 1 ? parts[parts.length - 1] : fullName
}

function OnCourtStrip({
  players,
  box,
  foulOutLimit,
  teamColor,
}: {
  players: RosterPlayer[]
  box: Map<string, Line>
  foulOutLimit: number
  teamColor: string
}) {
  return (
    <div className="board-lineup-row">
      {players.slice(0, 5).map((p) => {
        const l = box.get(p.id)
        const pf = l?.pf ?? 0
        const fouledOut = pf >= foulOutLimit
        return (
          <div
            key={p.id}
            className={`board-player-pill${fouledOut ? ' foul-out' : ''}`}
            style={{ borderLeft: `3px solid ${fouledOut ? 'var(--sig-shot)' : teamColor}` }}
          >
            <div className="board-player-top">
              <span>#{p.jersey_number ?? '—'}</span>
              <span style={{ color: 'var(--sig-clock)' }}>{l?.points ?? 0}</span>
            </div>
            <div className="board-player-name">{shortName(p.name)}</div>
            <div className="foul-pips" aria-label={`${pf} fouls`}>
              {Array.from({ length: foulOutLimit }, (_, idx) => (
                <span
                  key={idx}
                  className={`foul-pip${idx < pf ? (pf >= foulOutLimit - 1 ? ' danger' : ' on') : ''}`}
                />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function BoardFoulPips({ fouls, bonusAt }: { fouls: number; bonusAt: number }) {
  const slots = Math.max(bonusAt, 4)
  return (
    <div className="board-foul-pips" aria-hidden="true">
      {Array.from({ length: slots }, (_, i) => (
        <span
          key={i}
          className={`board-foul-pip${i < fouls ? (fouls >= bonusAt ? ' bonus' : ' on') : ''}`}
        />
      ))}
    </div>
  )
}

export function BoardPage() {
  const { gameId } = useParams<{ gameId: string }>()
  const { game, roster, box, teamTotals, onCourtHome, onCourtAway, loading, error } = useGame(gameId)
  const clock = useBoardClock(gameId, game)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
        setIsFullscreen(true)
      } else {
        await document.exitFullscreen()
        setIsFullscreen(false)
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
  const homeFouls = teamTotals.home.fouls[period] ?? 0
  const awayFouls = teamTotals.away.fouls[period] ?? 0
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)

  const maxTo = timeoutsAllowance(period, game.rules)
  const homeToLeft = timeoutsRemaining(teamTotals.home.timeouts, period, game.rules)
  const awayToLeft = timeoutsRemaining(teamTotals.away.timeouts, period, game.rules)

  const rosterMap = new Map(roster.map((p) => [p.id, p]))
  const homeFive = onCourtHome.map((id) => rosterMap.get(id)).filter((p): p is RosterPlayer => Boolean(p))
  const awayFive = onCourtAway.map((id) => rosterMap.get(id)).filter((p): p is RosterPlayer => Boolean(p))

  const shotHidden = clock.gameMs < clock.shotMs && clock.gameMs > 0
  const clockUrgent = clock.gameMs <= 10_000

  return (
    <div className="board-screen">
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

      {/* Dominant Timing Header: Period | Giant Game Clock | High-Contrast Shot Clock */}
      <header className="board-top-strip">
        <div className="board-period-box">
          <div className="board-meta-label">Period</div>
          <div className="board-period-val">{formatPeriod(period, game.rules.periods)}</div>
        </div>

        <div className={`board-main-clock${clockUrgent ? ' urgent' : ''}`}>
          <div className="board-clock-val">{formatGameClock(clock.gameMs)}</div>
        </div>

        <div className="board-shot-box">
          <div className="board-meta-label">Shot</div>
          <div className="board-shot-val">{shotHidden ? '—' : formatShotClock(clock.shotMs)}</div>
        </div>
      </header>

      {/* Dominant Team Score Panels + Foul Meters + Bonus Lamps + Possession */}
      <main className="board-teams-grid">
        <section
          className="board-team-panel"
          style={{ '--team-color': game.home_team.color } as React.CSSProperties}
        >
          <div className="board-team-head">
            <div className="board-team-name">{game.home_team.name}</div>
            <span className="board-meta-label">Home</span>
          </div>

          <div className="board-score-num">{game.home_points}</div>

          <div className="board-indicators">
            <div className="board-metric">
              <span className="board-meta-label">Fouls</span>
              <span className="board-foul-num">{homeFouls}</span>
              <BoardFoulPips fouls={homeFouls} bonusAt={game.rules.team_foul_bonus} />
              <span className={`board-bonus-lamp${homeBonus ? ' lit' : ''}`}>BONUS</span>
            </div>

            <div className="board-metric">
              <span className="board-meta-label">TO</span>
              <div className="timeout-pips" aria-label={`${homeToLeft} timeouts left`}>
                {Array.from({ length: maxTo }, (_, i) => (
                  <span key={i} className={`timeout-pip${i < homeToLeft ? ' avail' : ''}`} />
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="board-poss-column" aria-label="Event identity and possession indicator">
          <div className="board-brand-lockup">
            <img src="/iso.jpg" alt="ISO organizer crest" className="board-brand-crest" />
            <span style={{ fontSize: '0.85rem', fontWeight: 600, letterSpacing: '-0.02em' }}>
              iGames
            </span>
          </div>
          <div className="board-meta-label">Poss</div>
          <div className={`poss-arrow${clock.possession === 'home' ? ' active' : ''}`}>◀</div>
          <div className={`poss-arrow${clock.possession === 'away' ? ' active' : ''}`}>▶</div>
        </div>

        <section
          className="board-team-panel"
          style={{ '--team-color': game.away_team.color } as React.CSSProperties}
        >
          <div className="board-team-head">
            <span className="board-meta-label">Away</span>
            <div className="board-team-name" style={{ textAlign: 'right' }}>
              {game.away_team.name}
            </div>
          </div>

          <div className="board-score-num">{game.away_points}</div>

          <div className="board-indicators">
            <div className="board-metric">
              <span className="board-meta-label">TO</span>
              <div className="timeout-pips" aria-label={`${awayToLeft} timeouts left`}>
                {Array.from({ length: maxTo }, (_, i) => (
                  <span key={i} className={`timeout-pip${i < awayToLeft ? ' avail' : ''}`} />
                ))}
              </div>
            </div>

            <div className="board-metric">
              <span className={`board-bonus-lamp${awayBonus ? ' lit' : ''}`}>BONUS</span>
              <BoardFoulPips fouls={awayFouls} bonusAt={game.rules.team_foul_bonus} />
              <span className="board-foul-num">{awayFouls}</span>
              <span className="board-meta-label">Fouls</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="board-lineups-strip" aria-label="Players on court">
        <OnCourtStrip
          players={homeFive}
          box={box}
          foulOutLimit={game.rules.foul_out}
          teamColor={game.home_team.color}
        />
        <OnCourtStrip
          players={awayFive}
          box={box}
          foulOutLimit={game.rules.foul_out}
          teamColor={game.away_team.color}
        />
      </footer>
    </div>
  )
}
