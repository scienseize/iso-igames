import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { BoxScoreTable } from '../components/BoxScoreTable'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EventFeed } from '../components/EventFeed'
import { PeriodScoreTable } from '../components/PeriodScoreTable'
import { StatusBadge } from '../components/StatusBadge'
import { formatPeriod, isTeamInBonus, timeoutsRemaining } from '../data/rules'
import { formatGameClock, formatShotClock } from '../lib/clock'
import { useBoardClock, useGame } from '../state/hooks'

export function GameDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { game, roster, events, box, teamTotals, onCourtHome, onCourtAway, loading, error } = useGame(id)
  const clock = useBoardClock(id, game)
  const [activeTab, setActiveTab] = useState<'box' | 'pbp'>('box')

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
  const homeFouls = teamTotals.home.fouls[currentPeriod] ?? 0
  const awayFouls = teamTotals.away.fouls[currentPeriod] ?? 0
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)
  const homeToLeft = timeoutsRemaining(teamTotals.home.timeouts, currentPeriod, game.rules)
  const awayToLeft = timeoutsRemaining(teamTotals.away.timeouts, currentPeriod, game.rules)

  return (
    <AppShell>
      <div
        style={{
          marginBottom: 20,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <Link to="/" className="link">
          ← All games
        </Link>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 18 }}>
          <Link to={`/console/${game.id}`} className="link">
            Operator console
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
        </div>
      </div>

      <section className="game-hero stage-enter">
        <div className="game-hero-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <StatusBadge status={game.status} />
            {clock.hasBroadcast && (
              <span style={{ color: '#86efac', fontWeight: 500 }}>Console clock synced</span>
            )}
          </div>
          <span>
            Foul-out at {game.rules.foul_out} · Team bonus at {game.rules.team_foul_bonus} fouls
          </span>
        </div>

        <div className="game-hero-grid">
          <div className="hero-side">
            <div className="hero-side-title">
              <span className="team-swatch" style={{ backgroundColor: game.home_team.color }} />
              <span>{game.home_team.name}</span>
            </div>
            <div className="hero-side-score">{game.home_points}</div>
            <div className="hero-side-meta">
              <span>Fouls {homeFouls}</span>
              <span>Timeouts left {homeToLeft}</span>
              {homeBonus && <span className="bonus-tag">Bonus</span>}
            </div>
          </div>

          <div className="hero-clock-center">
            <div className="hero-period">{formatPeriod(currentPeriod, game.rules.periods)}</div>
            <div className="hero-clock-time">{formatGameClock(clock.gameMs)}</div>
            <div className="hero-shot-time">Shot {formatShotClock(clock.shotMs)}</div>
            <div className="hero-poss">
              {clock.possession === 'home'
                ? `◀ ${game.home_team.name}`
                : clock.possession === 'away'
                  ? `${game.away_team.name} ▶`
                  : 'Possession unset'}
            </div>
          </div>

          <div className="hero-side away">
            <div className="hero-side-title">
              <span>{game.away_team.name}</span>
              <span className="team-swatch" style={{ backgroundColor: game.away_team.color }} />
            </div>
            <div className="hero-side-score">{game.away_points}</div>
            <div className="hero-side-meta">
              {awayBonus && <span className="bonus-tag">Bonus</span>}
              <span>Timeouts left {awayToLeft}</span>
              <span>Fouls {awayFouls}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="game-detail-stack">
        <PeriodScoreTable game={game} events={events} />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div className="tabs" role="tablist">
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
              aria-selected={activeTab === 'pbp'}
              className={`tab-btn${activeTab === 'pbp' ? ' active' : ''}`}
              onClick={() => setActiveTab('pbp')}
            >
              Play-by-play ({events.filter((e) => !e.voided).length})
            </button>
          </div>
          <span className="section-meta">
            Green marker indicates active five on court for +/- calculation.
          </span>
        </div>

        {activeTab === 'box' ? (
          <>
            <BoxScoreTable
              team={game.home_team}
              side="home"
              roster={roster}
              box={box}
              onCourtIds={onCourtHome}
              foulOutLimit={game.rules.foul_out}
            />
            <BoxScoreTable
              team={game.away_team}
              side="away"
              roster={roster}
              box={box}
              onCourtIds={onCourtAway}
              foulOutLimit={game.rules.foul_out}
            />
          </>
        ) : (
          <EventFeed game={game} roster={roster} events={events} />
        )}
      </div>
    </AppShell>
  )
}
