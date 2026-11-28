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
              Back to Games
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
      <div style={{ marginBottom: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Link to="/" className="btn btn-sm btn-ghost">
          ← All Games
        </Link>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <Link to={`/console/${game.id}`} className="btn btn-sm btn-dark">
            Operator Console
          </Link>
          <Link to={`/board/${game.id}`} className="btn btn-sm btn-secondary">
            Big-Screen Board
          </Link>
          <Link to={`/score/${game.id}/home`} className="btn btn-sm btn-secondary">
            Home Scorer
          </Link>
          <Link to={`/score/${game.id}/away`} className="btn btn-sm btn-secondary">
            Away Scorer
          </Link>
        </div>
      </div>

      <section className="game-hero">
        <div className="game-hero-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <StatusBadge status={game.status} />
            {clock.hasBroadcast && (
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#6ee7b7' }}>
                Console clock synced
              </span>
            )}
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--arena-ink-muted)', fontWeight: 600 }}>
            Foul-out: {game.rules.foul_out} · Bonus at {game.rules.team_foul_bonus} team fouls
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
              <span>FOULS {homeFouls}</span>
              <span>TO LEFT {homeToLeft}</span>
              {homeBonus && <span className="bonus-tag">Bonus</span>}
            </div>
          </div>

          <div className="hero-clock-center">
            <div className="hero-period">{formatPeriod(currentPeriod, game.rules.periods)}</div>
            <div className="hero-clock-time">{formatGameClock(clock.gameMs)}</div>
            <div className="hero-shot-time">SHOT {formatShotClock(clock.shotMs)}</div>
            <div className="hero-poss">
              {clock.possession === 'home'
                ? `◀ ${game.home_team.name}`
                : clock.possession === 'away'
                  ? `${game.away_team.name} ▶`
                  : 'NO POSSESSION'}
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
              <span>TO LEFT {awayToLeft}</span>
              <span>FOULS {awayFouls}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="game-detail-stack">
        <PeriodScoreTable game={game} events={events} />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'box'}
              className={`tab-btn${activeTab === 'box' ? ' active' : ''}`}
              onClick={() => setActiveTab('box')}
            >
              Box Score
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pbp'}
              className={`tab-btn${activeTab === 'pbp' ? ' active' : ''}`}
              onClick={() => setActiveTab('pbp')}
            >
              Play-by-Play ({events.filter((e) => !e.voided).length})
            </button>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
            Green dot indicates active on-court lineup used for +/- calculation.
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
