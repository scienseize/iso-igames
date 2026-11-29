import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EventFeed } from '../components/EventFeed'
import { QrPinCard } from '../components/QrPinCard'
import { StatusBadge } from '../components/StatusBadge'
import { formatPeriod, isTeamInBonus, timeoutsAllowance, timeoutsRemaining } from '../data/rules'
import type { ScorerPinStatus, Side } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import { useConsoleClocks, useDataSource, useGame, useOrganizerAuth } from '../state/hooks'

function ConsoleFoulPips({ fouls, bonusAt }: { fouls: number; bonusAt: number }) {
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

function ConsoleTimeoutPips({ remaining, total }: { remaining: number; total: number }) {
  return (
    <span className="to-meter" aria-label={`${remaining} of ${total} timeouts remaining`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`to-meter-pip${i < remaining ? ' avail' : ''}`} />
      ))}
    </span>
  )
}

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
  const [mobilePane, setMobilePane] = useState<'desk' | 'scorers' | 'tape'>('desk')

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
      <div className="arena-page" style={{ padding: 20 }}>
        <LoadingBlocks rows={5} />
      </div>
    )
  }

  if (error || !game) {
    return (
      <div className="arena-page" style={{ padding: 20 }}>
        <EmptyState
          title="Console unavailable"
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

  const handleGeneratePin = async (side: Side) => {
    try {
      await ds.setScorerPin(game.id, side)
      await refreshPins()
      setConsoleNotice(`Generated fresh 4-digit PIN for ${side} scorer.`)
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
  const maxTo = timeoutsAllowance(clocks.period, game.rules)
  const homeToLeft = timeoutsRemaining(teamTotals.home.timeouts, clocks.period, game.rules)
  const awayToLeft = timeoutsRemaining(teamTotals.away.timeouts, clocks.period, game.rules)
  const shotFullSec = Math.round(game.rules.shot_ms / 1000)
  const shotResetSec = Math.round(game.rules.shot_reset_ms / 1000)
  const activeEventCount = events.filter((e) => !e.voided).length

  const periodButtons = Array.from({ length: Math.max(game.rules.periods, clocks.period) }, (_, i) => i + 1)

  return (
    <div className="arena-page console-shell">
      {/* Sticky Broadcast Console Topbar */}
      <header className="console-topbar">
        <div className="console-topbar-left">
          <Link to={`/games/${game.id}`} className="btn btn-sm btn-arena">
            ← Game
          </Link>
          <img src="/iso.jpg" alt="ISO emblem" className="console-brand-crest" />
          <div className="console-match-meta">
            <span className="console-match-title">
              {game.home_team.name} vs {game.away_team.name}
            </span>
            <span className="console-match-sub mono">
              iGames Console · {formatPeriod(clocks.period, game.rules.periods)}
            </span>
          </div>
          <StatusBadge status={game.status} />
        </div>

        <div className="console-topbar-right">
          {!clocks.audioUnlocked ? (
            <button
              type="button"
              className="btn btn-sm console-audio-btn"
              onClick={clocks.unlockConsoleAudio}
            >
              Enable audio
            </button>
          ) : (
            <span className="console-audio-ready mono">● Audio ready</span>
          )}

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
              Start game
            </button>
          )}
          {game.status === 'live' && (
            <button
              type="button"
              className="btn btn-sm btn-arena-danger"
              onClick={() => void clocks.setStatus('final')}
              disabled={!isOrganizer}
            >
              Finalize
            </button>
          )}
          {game.status === 'final' && (
            <button
              type="button"
              className="btn btn-sm btn-arena"
              onClick={() => void clocks.setStatus('live')}
              disabled={!isOrganizer}
            >
              Reopen
            </button>
          )}

          <Link
            to={`/board/${game.id}`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm btn-arena console-board-link"
          >
            Big screen ↗
          </Link>
        </div>
      </header>

      {/* Mobile / iPhone Segmented Switcher (Desk | Scorers | Tape) */}
      <nav className="console-mobile-tabs" aria-label="Console views">
        <button
          type="button"
          className={`console-mtab${mobilePane === 'desk' ? ' active' : ''}`}
          onClick={() => setMobilePane('desk')}
        >
          Timing Desk
        </button>
        <button
          type="button"
          className={`console-mtab${mobilePane === 'scorers' ? ' active' : ''}`}
          onClick={() => setMobilePane('scorers')}
        >
          Scorers (PIN)
        </button>
        <button
          type="button"
          className={`console-mtab${mobilePane === 'tape' ? ' active' : ''}`}
          onClick={() => setMobilePane('tape')}
        >
          Tape ({activeEventCount})
        </button>
      </nav>

      {!isOrganizer && (
        <div className="console-banner-wrap">
          <div className="alert alert-warn console-banner-row">
            <span>Sign in as an ISO organizer to persist clocks, generate PINs, or change game status.</span>
            <Link to="/admin" className="btn btn-sm btn-primary">
              Sign in
            </Link>
          </div>
        </div>
      )}

      {consoleNotice && (
        <div className="console-banner-wrap">
          <div className="console-notice-bar">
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

      <main className="console-grid" data-mobile-pane={mobilePane}>
        {/* Primary Column: Timing Desk + Live Scoreboard & Timeouts */}
        <div className="console-col-primary">
          <section className="arena-card console-clock-card stage-enter" aria-label="Clocks and buzzer control">
            <div className="arena-card-title">
              <span>TIMING COMMAND DESK</span>
              <span className="console-shortcuts-bar">
                <span className="kbd-hint">Space</span> Run/Stop · <span className="kbd-hint">R</span> {shotFullSec}s ·{' '}
                <span className="kbd-hint">E</span> {shotResetSec}s · <span className="kbd-hint">P</span> Poss ·{' '}
                <span className="kbd-hint">B</span> Buzz
              </span>
            </div>

            {/* Dual Recessed LED Clock Wells */}
            <div className="console-clocks-row">
              <div
                className={`clock-readout-box${clocks.gameRunning ? ' running' : ''}${clocks.gameMs === 0 ? ' expired' : ''}`}
              >
                <div className="clock-well-head mono">
                  <span>GAME CLOCK · {formatPeriod(clocks.period, game.rules.periods)}</span>
                  <span className={`clock-state-chip${clocks.gameRunning ? ' live' : clocks.gameMs === 0 ? ' expired' : ''}`}>
                    {clocks.gameRunning ? 'RUNNING' : clocks.gameMs === 0 ? 'EXPIRED' : 'STOPPED'}
                  </span>
                </div>
                <div className="clock-digits-main">{formatGameClock(clocks.gameMs)}</div>
              </div>

              <div
                className={`clock-readout-box${clocks.shotRunning ? ' running' : ''}${clocks.shotMs === 0 ? ' expired' : ''}`}
              >
                <div className="clock-well-head mono">
                  <span>SHOT CLOCK</span>
                  <span className={`clock-state-chip${clocks.shotRunning ? ' live' : clocks.shotMs === 0 ? ' expired' : ''}`}>
                    {clocks.shotRunning ? 'RUN' : clocks.shotMs === 0 ? 'VIOL' : 'HOLD'}
                  </span>
                </div>
                <div className="clock-digits-shot">{formatShotClock(clocks.shotMs)}</div>
              </div>
            </div>

            {/* Dominant Hardware Primary Triggers */}
            <div className="console-primary-controls">
              <button
                type="button"
                className={`console-hw-btn console-hw-master ${clocks.gameRunning ? 'is-running' : 'is-stopped'}`}
                onClick={clocks.toggleBoth}
              >
                <span className="hw-main">{clocks.gameRunning ? 'STOP CLOCKS' : 'START CLOCKS'}</span>
                <span className="hw-sub mono">Spacebar</span>
              </button>

              <button
                type="button"
                className="console-hw-btn console-hw-reset24"
                onClick={() => clocks.resetShotClock(game.rules.shot_ms)}
              >
                <span className="hw-main mono">{shotFullSec}s</span>
                <span className="hw-sub">Full reset [R]</span>
              </button>

              <button
                type="button"
                className="console-hw-btn console-hw-reset14"
                onClick={() => clocks.resetShotClock(game.rules.shot_reset_ms)}
              >
                <span className="hw-main mono">{shotResetSec}s</span>
                <span className="hw-sub">Off-reb [E]</span>
              </button>
            </div>

            {/* Grouped Utility Strip 1: Horn / Shot Hold */}
            <div className="console-util-strip">
              <div className="console-util-group">
                <button
                  type="button"
                  className="btn btn-sm btn-arena-danger"
                  onClick={clocks.triggerGameBuzzer}
                >
                  Game buzzer
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-arena"
                  onClick={clocks.triggerShotHorn}
                >
                  Shot horn
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-arena"
                  onClick={clocks.toggleShotClock}
                >
                  {clocks.shotRunning ? 'Hold shot' : 'Resume shot'}
                </button>
              </div>

              {/* Grouped Utility Strip 2: Precision Nudge + Exact Set */}
              <div className="console-util-group">
                <div className="console-nudge-cluster">
                  <button type="button" className="btn btn-sm btn-arena mono" onClick={() => clocks.adjustGameClock(-1000)}>
                    -1s
                  </button>
                  <button type="button" className="btn btn-sm btn-arena mono" onClick={() => clocks.adjustGameClock(1000)}>
                    +1s
                  </button>
                  <button type="button" className="btn btn-sm btn-arena mono" onClick={() => clocks.adjustGameClock(-100)}>
                    -.1
                  </button>
                  <button type="button" className="btn btn-sm btn-arena mono" onClick={() => clocks.adjustGameClock(100)}>
                    +.1
                  </button>
                </div>

                <form onSubmit={handleCustomClockSubmit} className="console-set-form">
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input mono console-time-input"
                    aria-label="Set exact game clock (MM:SS or seconds)"
                    placeholder="MM:SS"
                    value={customClockInput}
                    onChange={(e) => setCustomClockInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-sm btn-arena">
                    Set
                  </button>
                </form>
              </div>
            </div>

            {/* Period Selector Bar */}
            <div className="console-period-bar">
              <span className="console-period-lbl mono">PERIOD</span>
              <div className="console-period-pills">
                {periodButtons.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={clocks.period === p}
                    className={`btn btn-sm mono ${clocks.period === p ? 'btn-arena-accent' : 'btn-arena'}`}
                    onClick={() => clocks.setPeriod(p)}
                  >
                    {formatPeriod(p, game.rules.periods)}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-sm btn-arena mono"
                  onClick={() => clocks.setPeriod(clocks.period + 1)}
                >
                  + OT
                </button>
              </div>
            </div>
          </section>

          {/* Zone 2: Live Scoreboard, Team Fouls, Possession & Timeouts */}
          <section className="arena-card" aria-label="Score, fouls, possession, and timeouts">
            <div className="arena-card-title">
              <span>LIVE SCORE, POSSESSION & TIMEOUTS</span>
              <span className="mono">
                Bonus at {game.rules.team_foul_bonus} PF · Foul-out {game.rules.foul_out}
              </span>
            </div>

            <div className="console-score-strip">
              <div
                className={`console-team-box${clocks.possession === 'home' ? ' has-poss' : ''}`}
                style={{ '--team-color': game.home_team.color } as React.CSSProperties}
              >
                <div className="console-team-header">
                  <strong>{game.home_team.name}</strong>
                  <span className="mono console-side-tag">HOME</span>
                </div>
                <div className="console-team-score">{game.home_points}</div>
                <div className="console-team-meters">
                  <div className="console-meter-row">
                    <span className="mono">PF {homeFouls}</span>
                    <ConsoleFoulPips fouls={homeFouls} bonusAt={game.rules.team_foul_bonus} />
                    {homeBonus && <span className="bonus-tag">BONUS</span>}
                  </div>
                  <div className="console-meter-row">
                    <span className="mono">TO {homeToLeft}/{maxTo}</span>
                    <ConsoleTimeoutPips remaining={homeToLeft} total={maxTo} />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-arena console-to-btn"
                  onClick={() => void handleRecordTimeout('home')}
                  disabled={!isOrganizer || homeToLeft <= 0}
                >
                  Call Home T.O.
                </button>
              </div>

              {/* Center Possession Toggle */}
              <div className="console-poss-box">
                <span className="console-poss-lbl mono">POSSESSION</span>
                <div className="console-poss-arrows">
                  <button
                    type="button"
                    aria-pressed={clocks.possession === 'home'}
                    className={`console-poss-btn${clocks.possession === 'home' ? ' active' : ''}`}
                    onClick={() => clocks.setPossession('home')}
                    aria-label="Home possession"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    aria-pressed={clocks.possession === 'away'}
                    className={`console-poss-btn${clocks.possession === 'away' ? ' active' : ''}`}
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
                className={`console-team-box${clocks.possession === 'away' ? ' has-poss' : ''}`}
                style={{ '--team-color': game.away_team.color } as React.CSSProperties}
              >
                <div className="console-team-header">
                  <strong>{game.away_team.name}</strong>
                  <span className="mono console-side-tag">AWAY</span>
                </div>
                <div className="console-team-score">{game.away_points}</div>
                <div className="console-team-meters">
                  <div className="console-meter-row">
                    <span className="mono">PF {awayFouls}</span>
                    <ConsoleFoulPips fouls={awayFouls} bonusAt={game.rules.team_foul_bonus} />
                    {awayBonus && <span className="bonus-tag">BONUS</span>}
                  </div>
                  <div className="console-meter-row">
                    <span className="mono">TO {awayToLeft}/{maxTo}</span>
                    <ConsoleTimeoutPips remaining={awayToLeft} total={maxTo} />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-arena console-to-btn"
                  onClick={() => void handleRecordTimeout('away')}
                  disabled={!isOrganizer || awayToLeft <= 0}
                >
                  Call Away T.O.
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Secondary Column: Phone Scorer QR/PIN Access + Live Event Tape */}
        <div className="console-col-secondary">
          <section className="arena-card console-scorers-card" aria-label="Phone scorer QR and PIN access">
            <div className="arena-card-title">
              <span>PHONE SCORER ACCESS (QR & 4-DIGIT PIN)</span>
              <span className="mono">6h validity</span>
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

          <div className="console-tape-card">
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
        </div>
      </main>
    </div>
  )
}
