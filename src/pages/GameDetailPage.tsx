import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { BoxScoreTable } from '../components/BoxScoreTable'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EventFeed } from '../components/EventFeed'
import { QuarterShotCourtSvg } from '../components/GameStoryVisuals'
import { PeriodScoreTable } from '../components/PeriodScoreTable'
import { StatusBadge } from '../components/StatusBadge'
import { isFieldGoalType } from '../data/courtSvg'
import { formatPeriod, isTeamInBonus, teamFouls, timeoutsAllowance, timeoutsRemaining } from '../data/rules'
import type { GameWithTeams, Side } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import { useBoardClock, useGame, useGames, useOrganizerAuth } from '../state/hooks'

function FoulMeter({ fouls, bonusAt }: { fouls: number; bonusAt: number }) {
  const slots = Math.max(bonusAt, 4)
  return (
    <span className="foul-meter" aria-label={`${fouls} team fouls, bonus at ${bonusAt}`}>
      {Array.from({ length: slots }, (_, i) => (
        <span
          key={i}
          className={`foul-meter-pip${i < fouls ? (fouls >= bonusAt ? ' bonus' : ' filled') : ''}`}
        />
      ))}
    </span>
  )
}

function TimeoutMeter({ remaining, total }: { remaining: number; total: number }) {
  return (
    <span className="to-meter" aria-label={`${remaining} of ${total} timeouts remaining`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`to-meter-pip${i < remaining ? ' avail' : ''}`} />
      ))}
    </span>
  )
}

function gameOptionLabel(g: GameWithTeams) {
  const when = new Date(g.started_at ?? g.scheduled_at ?? g.created_at)
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const result = g.status === 'scheduled' ? 'vs' : `${g.home_points}–${g.away_points}`
  const tag = g.status === 'live' ? ' · Live' : g.status === 'scheduled' ? ' · Upcoming' : ''
  return `${when} · ${g.home_team.name} ${result} ${g.away_team.name}${tag}`
}

export function GameDetailPage() {
  const { isOrganizer } = useOrganizerAuth()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { games } = useGames()
  const { game, roster, events, box, teamTotals, onCourtHome, onCourtAway, loading, error } = useGame(id)
  const clock = useBoardClock(id, game)
  const [activeTab, setActiveTab] = useState<'box' | 'shots' | 'pbp'>('box')
  const [teamView, setTeamView] = useState<'both' | Side>('both')
  const [shotPeriod, setShotPeriod] = useState<'all' | number>('all')

  const shotEvents = useMemo(
    () =>
      events.filter(
        (e) =>
          !e.voided &&
          (isFieldGoalType(e.type) || e.type === 'ft_made' || e.type === 'ft_miss') &&
          (shotPeriod === 'all' ? true : e.period === shotPeriod),
      ),
    [events, shotPeriod],
  )

  const shotPeriods = useMemo(() => {
    const set = new Set<number>(events.filter((e) => !e.voided).map((e) => e.period))
    return Array.from(set).sort((a, b) => a - b)
  }, [events])

  if (loading) {
    return (
      <AppShell>
        <LoadingBlocks rows={5} />
      </AppShell>
    )
  }

  if (error || !game) {
    return (
      <AppShell>
        <EmptyState
          title="Game not found"
          description={error ?? 'This game ID does not exist or may have been removed.'}
          action={
            <Link to="/" className="btn btn-primary">
              Return to games
            </Link>
          }
        />
      </AppShell>
    )
  }

  const currentPeriod = clock.period
  const homeFouls = teamFouls(teamTotals.home.fouls, currentPeriod, game.rules)
  const awayFouls = teamFouls(teamTotals.away.fouls, currentPeriod, game.rules)
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)
  const maxTo = timeoutsAllowance(currentPeriod, game.rules)
  const homeToLeft = timeoutsRemaining(teamTotals.home.timeouts, currentPeriod, game.rules)
  const awayToLeft = timeoutsRemaining(teamTotals.away.timeouts, currentPeriod, game.rules)
  const shotHidden = clock.gameMs < clock.shotMs && clock.gameMs > 0
  const clockUrgent = game.status === 'live' && clock.gameMs <= 10_000
  const homeLeading = game.home_points > game.away_points
  const awayLeading = game.away_points > game.home_points

  return (
    <AppShell>
      <div className="detail-utility-bar">
        <div className="detail-game-pick">
          <Link to="/" className="link">
            ← All games
          </Link>
          {/* Every game, in the games list order, so any box score is one pick away. */}
          <select
            className="select"
            aria-label="Box score for game"
            value={game.id}
            onChange={(e) => navigate(`/games/${e.target.value}`)}
          >
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {gameOptionLabel(g)}
              </option>
            ))}
          </select>
        </div>
        <div className="detail-ops-links">
          {isOrganizer && (
            <>
              <Link to={`/console/${game.id}`} className="link">
                Open console
              </Link>
              <Link to={`/board/${game.id}`} className="link">
                Big-screen board
              </Link>
              <Link to={`/score/${game.id}/home`} className="link">
                Home scorer
              </Link>
              <Link to={`/score/${game.id}/away`} className="link">
                Away scorer
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Dominant 3-Zone Broadcast Scorebug */}
      <section className="scorebug stage-enter" aria-label="Live game scoreboard">
        <div className="scorebug-main">
          {/* Home Side */}
          <div
            className={`scorebug-team scorebug-team--home${homeLeading ? ' leading' : ''}`}
            style={{ '--team-color': game.home_team.color } as React.CSSProperties}
          >
            <div className="scorebug-team-top">
              <div className="scorebug-team-id">
                <h1 className="scorebug-team-name">{game.home_team.name}</h1>
                <span className="scorebug-side-tag">
                  Home
                  {clock.possession === 'home' && (
                    <span className="scorebug-poss-chip">
                      <span className="scorebug-poss-dot" aria-hidden="true" />
                      Ball
                    </span>
                  )}
                </span>
              </div>
              <div className="scorebug-score mono">{game.home_points}</div>
            </div>

            <div className="scorebug-telemetry">
              <div className="scorebug-stat-group">
                <span className="scorebug-stat-label">Fouls</span>
                <span className="scorebug-foul-val mono">{homeFouls}</span>
                <FoulMeter fouls={homeFouls} bonusAt={game.rules.team_foul_bonus} />
                {homeBonus && <span className="bonus-tag">Bonus</span>}
              </div>
              <div className="scorebug-stat-group">
                <span className="scorebug-stat-label">Timeouts</span>
                <TimeoutMeter remaining={homeToLeft} total={maxTo} />
              </div>
            </div>
          </div>

          {/* Center Timing Command Well: Period + Game Clock + Shot Clock */}
          <div className="scorebug-clock-well">
            <div className="scorebug-clock-meta">
              <span className="scorebug-period-pill mono">
                {formatPeriod(currentPeriod, game.rules.periods)}
              </span>
              <StatusBadge status={game.status} />
            </div>

            <div className={`scorebug-game-clock mono${clockUrgent ? ' urgent' : ''}`}>
              {formatGameClock(clock.gameMs)}
            </div>

            <div className="scorebug-shot-row">
              <span className="scorebug-shot-label">Shot</span>
              <span className="scorebug-shot-clock mono">
                {shotHidden ? '—' : formatShotClock(clock.shotMs)}
              </span>
              {clock.hasBroadcast && <span className="scorebug-sync-tag">Synced</span>}
            </div>
          </div>

          {/* Away Side */}
          <div
            className={`scorebug-team scorebug-team--away${awayLeading ? ' leading' : ''}`}
            style={{ '--team-color': game.away_team.color } as React.CSSProperties}
          >
            <div className="scorebug-team-top">
              <div className="scorebug-score mono">{game.away_points}</div>
              <div className="scorebug-team-id scorebug-team-id--away">
                <div className="scorebug-team-name">{game.away_team.name}</div>
                <span className="scorebug-side-tag">
                  {clock.possession === 'away' && (
                    <span className="scorebug-poss-chip">
                      Ball
                      <span className="scorebug-poss-dot" aria-hidden="true" />
                    </span>
                  )}
                  Away
                </span>
              </div>
            </div>

            <div className="scorebug-telemetry scorebug-telemetry--away">
              <div className="scorebug-stat-group">
                <span className="scorebug-stat-label">Timeouts</span>
                <TimeoutMeter remaining={awayToLeft} total={maxTo} />
              </div>
              <div className="scorebug-stat-group">
                {awayBonus && <span className="bonus-tag">Bonus</span>}
                <FoulMeter fouls={awayFouls} bonusAt={game.rules.team_foul_bonus} />
                <span className="scorebug-foul-val mono">{awayFouls}</span>
                <span className="scorebug-stat-label">Fouls</span>
              </div>
            </div>
          </div>
        </div>

        {/* Embedded Compact Quarter-by-Quarter Line Score */}
        <PeriodScoreTable game={game} events={events} activePeriod={currentPeriod} embedded />
      </section>

      <div className="game-detail-stack">
        <div className="box-controls-bar">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <div className="tabs" role="tablist" aria-label="Game data view">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'box'}
                className={`tab-btn${activeTab === 'box' ? ' active' : ''}`}
                onClick={() => setActiveTab('box')}
              >
                Box score
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'shots'}
                className={`tab-btn${activeTab === 'shots' ? ' active' : ''}`}
                onClick={() => setActiveTab('shots')}
              >
                Shot chart · {events.filter((e) => !e.voided && isFieldGoalType(e.type)).length}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'pbp'}
                className={`tab-btn${activeTab === 'pbp' ? ' active' : ''}`}
                onClick={() => setActiveTab('pbp')}
              >
                Play-by-play · {events.filter((e) => !e.voided).length}
              </button>
            </div>

            {activeTab === 'box' && (
              <div className="tabs" role="tablist" aria-label="Filter box score by team">
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamView === 'both'}
                  className={`tab-btn${teamView === 'both' ? ' active' : ''}`}
                  onClick={() => setTeamView('both')}
                >
                  Both teams
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamView === 'home'}
                  className={`tab-btn${teamView === 'home' ? ' active' : ''}`}
                  onClick={() => setTeamView('home')}
                >
                  {game.home_team.name}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamView === 'away'}
                  className={`tab-btn${teamView === 'away' ? ' active' : ''}`}
                  onClick={() => setTeamView('away')}
                >
                  {game.away_team.name}
                </button>
              </div>
            )}
          </div>

          {activeTab === 'box' && (
            <span className="section-meta">
              <span className="on-court-dot" aria-hidden="true" />
              On court listed first · Foul-out at {game.rules.foul_out} PF
            </span>
          )}
        </div>

        {activeTab === 'box' ? (
          <>
            {(teamView === 'both' || teamView === 'home') && (
              <BoxScoreTable
                team={game.home_team}
                side="home"
                roster={roster}
                box={box}
                onCourtIds={onCourtHome}
                foulOutLimit={game.rules.foul_out}
              />
            )}
            {(teamView === 'both' || teamView === 'away') && (
              <BoxScoreTable
                team={game.away_team}
                side="away"
                roster={roster}
                box={box}
                onCourtIds={onCourtAway}
                foulOutLimit={game.rules.foul_out}
              />
            )}
          </>
        ) : activeTab === 'shots' ? (
          <section className="panel detail-shot-panel">
            <div className="detail-shot-bar">
              <div className="tabs" role="tablist" aria-label="Filter shot chart by period">
                <button
                  type="button"
                  role="tab"
                  aria-selected={shotPeriod === 'all'}
                  className={`tab-btn${shotPeriod === 'all' ? ' active' : ''}`}
                  onClick={() => setShotPeriod('all')}
                >
                  All periods
                </button>
                {shotPeriods.map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="tab"
                    aria-selected={shotPeriod === p}
                    className={`tab-btn${shotPeriod === p ? ' active' : ''}`}
                    onClick={() => setShotPeriod(p)}
                  >
                    {formatPeriod(p, game.rules.periods)}
                  </button>
                ))}
              </div>
            </div>
            <div className="detail-shot-court-wrap">
              <QuarterShotCourtSvg
                game={game}
                roster={roster}
                shotEvents={shotEvents}
                sideFilter={teamView}
                onSideFilter={setTeamView}
              />
            </div>
          </section>
        ) : (
          <EventFeed game={game} roster={roster} events={events} />
        )}
      </div>
    </AppShell>
  )
}
