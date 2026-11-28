import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EventFeed } from '../components/EventFeed'
import { QrPinCard } from '../components/QrPinCard'
import { StatusBadge } from '../components/StatusBadge'
import { formatPeriod, isTeamInBonus, timeoutsRemaining } from '../data/rules'
import type { ScorerPinStatus, Side } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import { useConsoleClocks, useDataSource, useGame, useOrganizerAuth } from '../state/hooks'

export function ConsolePage() {
  const { gameId } = useParams<{ gameId: string }>()
  const ds = useDataSource()
  const { isOrganizer } = useOrganizerAuth()
  const { game, roster, events, teamTotals, onCourtHome, onCourtAway, loading, error } = useGame(gameId)
  const clocks = useConsoleClocks(gameId, game)

  const [homePin, setHomePin] = useState<ScorerPinStatus | null>(null)
  const [awayPin, setAwayPin] = useState<ScorerPinStatus | null>(null)
  const [customClockInput, setCustomClockInput] = useState('')
  const [consoleNotice, setConsoleNotice] = useState<string | null>(null)

  const refreshPins = useCallback(async () => {
    if (!gameId) return
    const [hp, ap] = await Promise.all([
      ds.getScorerPinStatus(gameId, 'home'),
      ds.getScorerPinStatus(gameId, 'away'),
    ])
    setHomePin(hp)
    setAwayPin(ap)
  }, [ds, gameId])

  useEffect(() => {
    if (!gameId) return
    let active = true
    void Promise.all([
      ds.getScorerPinStatus(gameId, 'home'),
      ds.getScorerPinStatus(gameId, 'away'),
    ]).then(([hp, ap]) => {
      if (!active) return
      setHomePin(hp)
      setAwayPin(ap)
    })
    return () => {
      active = false
    }
  }, [ds, gameId])

  // Keyboard shortcuts for court-side laptop operation
  useEffect(() => {
    if (!game) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (e.code === 'Space') {
        e.preventDefault()
        clocks.toggleBoth()
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault()
        clocks.resetShotClock(game.rules.shot_ms)
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault()
        clocks.resetShotClock(game.rules.shot_reset_ms)
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault()
        clocks.togglePossession()
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault()
        clocks.triggerGameBuzzer()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [game, clocks])

  if (loading) {
    return (
      <div className="arena-page" style={{ padding: 24 }}>
        <LoadingBlocks rows={5} />
      </div>
    )
  }

  if (error || !game) {
    return (
      <div className="arena-page" style={{ padding: 24 }}>
        <EmptyState
          title="Console unavailable"
          description={error ?? 'Could not find the requested game.'}
          action={
            <Link to="/" className="btn btn-primary">
              Back to Games
            </Link>
          }
        />
      </div>
    )
  }

  const handleGeneratePin = async (side: Side) => {
    try {
      await ds.setScorerPin(game.id, side)
      await refreshPins()
      setConsoleNotice(`Generated fresh 4-digit PIN for ${side.toUpperCase()} scorer.`)
    } catch (err) {
      setConsoleNotice(err instanceof Error ? err.message : 'Failed to generate PIN.')
    }
  }

  const handleRecordTimeout = async (side: Side) => {
    try {
      clocks.stopBoth()
      await ds.recordOrganizerEvent(game.id, side, {
        type: 'timeout',
        player_id: null,
        period: clocks.period,
        clock_ms: Math.round(clocks.gameMs),
        on_court_home: onCourtHome,
        on_court_away: onCourtAway,
      })
      setConsoleNotice(`Timeout logged for ${side === 'home' ? game.home_team.name : game.away_team.name}.`)
    } catch (err) {
      setConsoleNotice(err instanceof Error ? err.message : 'Could not log timeout.')
    }
  }

  const handleVoidEvent = async (eventId: string) => {
    try {
      await ds.voidOrganizerEvent(eventId)
    } catch (err) {
      setConsoleNotice(err instanceof Error ? err.message : 'Could not void event.')
    }
  }

  const handleCustomClockSubmit = (e: FormEvent) => {
    e.preventDefault()
    const raw = customClockInput.trim()
    if (!raw) return
    let ms = 0
    if (raw.includes(':')) {
      const [mStr, sStr] = raw.split(':')
      ms = (Number(mStr) * 60 + Number(sStr)) * 1000
    } else {
      ms = Number(raw) * 1000
    }
    if (!Number.isFinite(ms) || ms < 0) return
    clocks.setGameClockMs(ms)
    setCustomClockInput('')
  }

  const homeFouls = teamTotals.home.fouls[clocks.period] ?? 0
  const awayFouls = teamTotals.away.fouls[clocks.period] ?? 0
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)
  const homeToLeft = timeoutsRemaining(teamTotals.home.timeouts, clocks.period, game.rules)
  const awayToLeft = timeoutsRemaining(teamTotals.away.timeouts, clocks.period, game.rules)
  const shotFullSec = Math.round(game.rules.shot_ms / 1000)
  const shotResetSec = Math.round(game.rules.shot_reset_ms / 1000)

  const periodButtons = Array.from({ length: Math.max(game.rules.periods, clocks.period) }, (_, i) => i + 1)

  return (
    <div className="arena-page">
      <header className="console-topbar">
        <div className="console-topbar-left">
          <Link to={`/games/${game.id}`} className="btn btn-sm btn-arena">
            ← Game
          </Link>
          <strong style={{ fontSize: '0.96rem', letterSpacing: '-0.01em' }}>
            {game.home_team.name} vs {game.away_team.name}
          </strong>
          <StatusBadge status={game.status} />
        </div>

        <div className="console-topbar-right">
          {!clocks.audioUnlocked && (
            <button
              type="button"
              className="btn btn-sm btn-arena-accent"
              onClick={clocks.unlockConsoleAudio}
            >
              Enable Buzzer Audio
            </button>
          )}
          <Link
            to={`/board/${game.id}`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm btn-arena"
          >
            Launch Big Screen ↗
          </Link>
        </div>
      </header>

      {!isOrganizer && (
        <div style={{ maxWidth: 1440, width: '100%', margin: '14px auto 0', padding: '0 20px' }}>
          <div className="alert alert-warn" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span>Signed out of organizer account — clock persistence, PIN generation, and status changes require sign-in.</span>
            <Link to="/admin" className="btn btn-sm btn-dark">
              Sign In
            </Link>
          </div>
        </div>
      )}

      {consoleNotice && (
        <div style={{ maxWidth: 1440, width: '100%', margin: '12px auto 0', padding: '0 20px' }}>
          <div
            style={{
              background: 'var(--arena-panel-2)',
              border: '1px solid var(--arena-border-strong)',
              borderRadius: 'var(--radius-control)',
              padding: '9px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.85rem',
            }}
          >
            <span>{consoleNotice}</span>
            <button
              type="button"
              className="btn btn-sm btn-arena"
              onClick={() => setConsoleNotice(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="console-grid">
        {/* Left Column: Clocks, Buzzer, Scoreboard Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="arena-card">
            <div className="arena-card-title">
              <span>Clocks & Buzzer Control</span>
              <span style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                <span className="kbd-hint">Space</span> Run/Stop · <span className="kbd-hint">R</span> {shotFullSec}s ·{' '}
                <span className="kbd-hint">E</span> {shotResetSec}s · <span className="kbd-hint">P</span> Poss ·{' '}
                <span className="kbd-hint">B</span> Buzz
              </span>
            </div>

            <div className="console-clocks-row">
              <div
                className={`clock-readout-box${clocks.gameRunning ? ' running' : ''}${clocks.gameMs === 0 ? ' expired' : ''}`}
              >
                <div className="clock-label">
                  Game Clock · {formatPeriod(clocks.period, game.rules.periods)}
                </div>
                <div className="clock-digits-main">{formatGameClock(clocks.gameMs)}</div>
              </div>

              <div
                className={`clock-readout-box${clocks.shotRunning ? ' running' : ''}${clocks.shotMs === 0 ? ' expired' : ''}`}
              >
                <div className="clock-label">Shot Clock</div>
                <div className="clock-digits-shot">{formatShotClock(clocks.shotMs)}</div>
              </div>
            </div>

            <div className="console-primary-controls">
              <button
                type="button"
                className={`btn ${clocks.gameRunning ? 'btn-arena-danger' : 'btn-arena-good'}`}
                onClick={clocks.toggleBoth}
              >
                {clocks.gameRunning ? 'STOP CLOCKS' : 'START CLOCKS'}
              </button>
              <button
                type="button"
                className="btn btn-arena-accent"
                onClick={() => clocks.resetShotClock(game.rules.shot_ms)}
              >
                Reset {shotFullSec}s
              </button>
              <button
                type="button"
                className="btn btn-arena"
                onClick={() => clocks.resetShotClock(game.rules.shot_reset_ms)}
              >
                Reset {shotResetSec}s
              </button>
            </div>

            <div className="console-secondary-controls" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button type="button" className="btn btn-sm btn-arena" onClick={clocks.toggleShotClock}>
                  {clocks.shotRunning ? 'Pause Shot Only' : 'Resume Shot Only'}
                </button>
                <button type="button" className="btn btn-sm btn-arena" onClick={() => clocks.adjustGameClock(-1000)}>
                  -1s
                </button>
                <button type="button" className="btn btn-sm btn-arena" onClick={() => clocks.adjustGameClock(1000)}>
                  +1s
                </button>
                <button type="button" className="btn btn-sm btn-arena" onClick={() => clocks.adjustGameClock(-100)}>
                  -0.1s
                </button>
                <button type="button" className="btn btn-sm btn-arena" onClick={() => clocks.adjustGameClock(100)}>
                  +0.1s
                </button>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-sm btn-arena-danger" onClick={clocks.triggerGameBuzzer}>
                  Game Buzzer
                </button>
                <button type="button" className="btn btn-sm btn-arena" onClick={clocks.triggerShotHorn}>
                  Shot Horn
                </button>
              </div>
            </div>

            {/* Period & Custom Clock Set */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                paddingTop: 12,
                borderTop: '1px solid var(--arena-border)',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--arena-ink-muted)', marginRight: 4 }}>
                  PERIOD
                </span>
                {periodButtons.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`btn btn-sm ${clocks.period === p ? 'btn-arena-accent' : 'btn-arena'}`}
                    onClick={() => clocks.setPeriod(p)}
                  >
                    {formatPeriod(p, game.rules.periods)}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-sm btn-arena"
                  onClick={() => clocks.setPeriod(clocks.period + 1)}
                >
                  + Next / OT
                </button>
              </div>

              <form onSubmit={handleCustomClockSubmit} style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="input mono"
                  aria-label="Set exact game clock (MM:SS or seconds)"
                  placeholder="MM:SS"
                  value={customClockInput}
                  onChange={(e) => setCustomClockInput(e.target.value)}
                  style={{
                    width: 96,
                    padding: '5px 8px',
                    fontSize: '0.82rem',
                    background: '#05070c',
                    borderColor: 'var(--arena-border-strong)',
                    color: 'var(--arena-ink)',
                  }}
                />
                <button type="submit" className="btn btn-sm btn-arena">
                  Set Clock
                </button>
              </form>
            </div>
          </section>

          {/* Live Score, Possession, Fouls & Timeouts */}
          <section className="arena-card">
            <div className="arena-card-title">
              <span>Live Score, Possession & Game Status</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {game.status === 'scheduled' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-arena-good"
                    onClick={() => {
                      clocks.unlockConsoleAudio()
                      void clocks.setStatus('live')
                    }}
                    disabled={!isOrganizer}
                  >
                    Start Game (Go Live)
                  </button>
                )}
                {game.status === 'live' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-arena-danger"
                    onClick={() => void clocks.setStatus('final')}
                    disabled={!isOrganizer}
                  >
                    Finalize Game
                  </button>
                )}
                {game.status === 'final' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-arena"
                    onClick={() => void clocks.setStatus('live')}
                    disabled={!isOrganizer}
                  >
                    Reopen Live
                  </button>
                )}
              </div>
            </div>

            <div className="console-score-strip">
              <div
                className="console-team-box"
                style={{ '--team-color': game.home_team.color } as React.CSSProperties}
              >
                <div className="console-team-header">
                  <strong style={{ fontSize: '1.05rem' }}>{game.home_team.name}</strong>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--arena-ink-muted)' }}>
                    HOME
                  </span>
                </div>
                <div className="console-team-score">{game.home_points}</div>
                <div className="console-team-stats">
                  <span>
                    Fouls: <strong>{homeFouls}</strong> {homeBonus && <span className="bonus-tag">Bonus</span>}
                  </span>
                  <span>TO Left: <strong>{homeToLeft}</strong></span>
                </div>
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-arena"
                    style={{ width: '100%' }}
                    onClick={() => void handleRecordTimeout('home')}
                    disabled={!isOrganizer || homeToLeft <= 0}
                  >
                    Call Home Timeout
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--arena-ink-muted)' }}>
                  POSSESSION
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${clocks.possession === 'home' ? 'btn-arena-accent' : 'btn-arena'}`}
                    onClick={() => clocks.setPossession('home')}
                    aria-label="Home possession"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${clocks.possession === 'away' ? 'btn-arena-accent' : 'btn-arena'}`}
                    onClick={() => clocks.setPossession('away')}
                    aria-label="Away possession"
                  >
                    ▶
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-arena"
                  onClick={() => clocks.setPossession(null)}
                >
                  Clear
                </button>
              </div>

              <div
                className="console-team-box"
                style={{ '--team-color': game.away_team.color } as React.CSSProperties}
              >
                <div className="console-team-header">
                  <strong style={{ fontSize: '1.05rem' }}>{game.away_team.name}</strong>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--arena-ink-muted)' }}>
                    AWAY
                  </span>
                </div>
                <div className="console-team-score">{game.away_points}</div>
                <div className="console-team-stats">
                  <span>
                    Fouls: <strong>{awayFouls}</strong> {awayBonus && <span className="bonus-tag">Bonus</span>}
                  </span>
                  <span>TO Left: <strong>{awayToLeft}</strong></span>
                </div>
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-arena"
                    style={{ width: '100%' }}
                    onClick={() => void handleRecordTimeout('away')}
                    disabled={!isOrganizer || awayToLeft <= 0}
                  >
                    Call Away Timeout
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Scorer QR/PIN + Recent Event Feed */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="arena-card">
            <div className="arena-card-title">
              <span>Phone Scorer Access (QR & 4-Digit PIN)</span>
              <span style={{ fontSize: '0.72rem', fontWeight: 600 }}>Expires in 6h</span>
            </div>
            <div className="qr-grid">
              <QrPinCard
                gameId={game.id}
                side="home"
                team={game.home_team}
                status={homePin}
                canGenerate={isOrganizer}
                onGenerate={() => handleGeneratePin('home')}
              />
              <QrPinCard
                gameId={game.id}
                side="away"
                team={game.away_team}
                status={awayPin}
                canGenerate={isOrganizer}
                onGenerate={() => handleGeneratePin('away')}
              />
            </div>
          </section>

          <EventFeed
            game={game}
            roster={roster}
            events={events}
            dark
            canVoid={isOrganizer}
            onVoid={(id) => void handleVoidEvent(id)}
            maxItems={14}
          />
        </div>
      </main>
    </div>
  )
}
