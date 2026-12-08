import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EventFeed } from '../components/EventFeed'
import { QrPinCard } from '../components/QrPinCard'
import { StatusBadge } from '../components/StatusBadge'
import { formatPeriod, isTeamInBonus, teamFouls, timeoutsAllowance, timeoutsRemaining } from '../data/rules'
import type { ScorerPinStatus, Side } from '../data/types'
import { formatGameClock, formatShotClock, formatTimeoutClock } from '../lib/clock'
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

  const { toggleBoth, toggleShotClock, status } = clocks
  const blockedNotice =
    status === 'final' ? 'The game is over. Press Reopen to run the clock.' : 'Press Start game first, then run the clock.'
  const runClocks = useCallback(() => {
    if (!toggleBoth() && status !== 'live') setConsoleNotice(blockedNotice)
  }, [toggleBoth, status, blockedNotice])
  const runShotClock = useCallback(() => {
    if (!toggleShotClock() && status !== 'live') setConsoleNotice(blockedNotice)
  }, [toggleShotClock, status, blockedNotice])

  // Keyboard shortcuts for court-side laptop operation
  useEffect(() => {
    if (!game || !isOrganizer) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.repeat) {
        if (e.code === 'Space') e.preventDefault() // a held key acts once, and doesn't scroll
        return
      }

      if (e.code === 'Space') {
        e.preventDefault()
        runClocks()
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault()
        clocks.resetShotClock(game.rules.shot_ms)
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault()
        clocks.resetShotClock(game.rules.shot_reset_ms)
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        runShotClock()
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
  }, [game, isOrganizer, clocks, runClocks, runShotClock])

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

  // The console is the official clock and scorer-PIN desk: organizers only. Everyone else can
  // follow the game on the board. (Realtime and RLS enforce this server-side too.)
  if (!isOrganizer) {
    return (
      <div className="arena-page" style={{ padding: 20 }}>
        <EmptyState
          title="Organizer sign-in required"
          description="The console runs the official clock and scorer PINs, so only ISO organizers can open it."
          action={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
              <Link to="/admin" className="btn btn-primary">
                Sign in
              </Link>
              <Link to={`/games/${game.id}`} className="btn btn-secondary">
                View the box score
              </Link>
            </div>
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
      const id = clocks.callTimeout(side) // stops both clocks and starts the 1-minute countdown
      if (!id) return
      await ds.recordOrganizerEvent(game.id, side, {
        id,
        type: 'timeout',
        player_id: null,
        period: clocks.period,
        clock_ms: Math.round(clocks.gameMs),
        on_court_home: onCourtHome,
        on_court_away: onCourtAway,
      })
      setConsoleNotice(`Timeout logged for ${side === 'home' ? game.home_team.name : game.away_team.name}.`)
    } catch (err) {
      const why = err instanceof Error ? err.message : 'no answer from the server'
      setConsoleNotice(`The timeout is running but not charged (${why}). End it and call it again to charge it.`)
    }
  }

  const handleEndGame = () => {
    if (window.confirm('End the game? The phones stop recording. You can reopen it afterwards.')) clocks.setStatus('final')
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

  const homeFouls = teamFouls(teamTotals.home.fouls, clocks.period, game.rules)
  const awayFouls = teamFouls(teamTotals.away.fouls, clocks.period, game.rules)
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
    <div className="arena-page desk-shell">
      {/* Slim Single-Line Architectural Header */}
      <header className="desk-topbar">
        <div className="desk-topbar-left">
          <Link to="/admin" className="desk-back-link mono" aria-label="Back to admin">
            ←
          </Link>
          <img src="/iso.jpg" alt="ISO" className="desk-crest" />
          <div className="desk-match-id">
            <span className="desk-match-names">
              {game.home_team.name} <em className="mono">{game.home_points}–{game.away_points}</em> {game.away_team.name}
            </span>
          </div>
          <StatusBadge status={clocks.status ?? game.status} />
        </div>

        <div className="desk-topbar-right">
          {!clocks.audioUnlocked ? (
            <button type="button" className="desk-head-action desk-head-action--warn mono" onClick={clocks.unlockConsoleAudio}>
              Audio off
            </button>
          ) : (
            <span className="desk-audio-ok mono">Audio on</span>
          )}

          {clocks.status === 'scheduled' && (
            <button
              type="button"
              className="desk-head-action desk-head-action--primary mono"
              onClick={() => {
                clocks.unlockConsoleAudio()
                clocks.setStatus('live')
              }}
              disabled={clocks.following}
            >
              Start game
            </button>
          )}
          {clocks.status === 'live' && (
            <button
              type="button"
              className="desk-head-action desk-head-action--danger mono"
              onClick={handleEndGame}
              disabled={clocks.following}
            >
              End game
            </button>
          )}
          {clocks.status === 'final' && (
            <button
              type="button"
              className="desk-head-action mono"
              onClick={() => clocks.setStatus('live')}
              disabled={clocks.following}
            >
              Reopen
            </button>
          )}

          <Link to={`/board/${game.id}`} target="_blank" rel="noreferrer" className="desk-head-action desk-board-link mono">
            Board ↗
          </Link>
        </div>
      </header>

      {/* Flush Hairline Mode Rail on Mobile / Tablet (zero boxy pill wrappers) */}
      <nav className="desk-mobile-rail mono" aria-label="Console views">
        <button
          type="button"
          className={`desk-rail-tab${mobilePane === 'desk' ? ' active' : ''}`}
          onClick={() => setMobilePane('desk')}
        >
          TIMING DESK
        </button>
        <button
          type="button"
          className={`desk-rail-tab${mobilePane === 'scorers' ? ' active' : ''}`}
          onClick={() => setMobilePane('scorers')}
        >
          SCORERS
        </button>
        <button
          type="button"
          className={`desk-rail-tab${mobilePane === 'tape' ? ' active' : ''}`}
          onClick={() => setMobilePane('tape')}
        >
          TAPE ({activeEventCount})
        </button>
      </nav>

      {clocks.following && (
        <div className="desk-notice desk-notice--warn" role="status">
          <span>Another console is running this clock. This one only follows it.</span>
          <button type="button" className="desk-key" onClick={clocks.takeOver}>
            Take over
          </button>
        </div>
      )}
      {clocks.saveError && (
        <div className="desk-notice desk-notice--warn" role="status">
          <span>The last clock or status change isn't saved yet ({clocks.saveError}). Retrying until it is.</span>
        </div>
      )}
      {consoleNotice && (
        <div className="desk-notice">
          <span>{consoleNotice}</span>
          <button type="button" className="desk-inline-btn mono" onClick={() => setConsoleNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Flush Edge-to-Edge Swiss-Ruled Console Chassis (zero nested cards!) */}
      <main className="desk-chassis" data-mobile-pane={mobilePane}>
        {/* LEFT RAIL: TIMING INSTRUMENT + SCOREBOARD */}
        <div className="desk-pane-primary" inert={clocks.following || undefined}>
          {/* Section A: Flush Dual-Well LED Clocks */}
          <section className="desk-section desk-clocks-section" aria-label="Game and shot clocks">
            <div className="desk-section-bar mono">
              <span>01 · TIMING</span>
              <span className="desk-shortcuts">
                Space Run · R {shotFullSec}s · E {shotResetSec}s · S Shot · P Poss · B Buzz
              </span>
            </div>

            {clocks.timeoutSide && (
              <div className="desk-timeout-strip" role="status" aria-label="Timeout running">
                <span className="mono">
                  TIMEOUT · {(clocks.timeoutSide === 'home' ? game.home_team : game.away_team).name.toUpperCase()}
                </span>
                <span className="desk-timeout-digits mono">{formatTimeoutClock(clocks.timeoutMs)}</span>
                <button type="button" className="desk-key" onClick={clocks.endTimeout}>
                  End timeout
                </button>
              </div>
            )}

            <div className="desk-led-split">
              <div className={`desk-led-cell${clocks.gameRunning ? ' running' : ''}${clocks.gameMs === 0 ? ' expired' : ''}`}>
                <div className="desk-led-meta mono">
                  <span>GAME · {formatPeriod(clocks.period, game.rules.periods)}</span>
                  <span className="desk-led-state">
                    {clocks.gameRunning ? '● LIVE' : clocks.gameMs === 0 ? '0:00' : 'STOPPED'}
                  </span>
                </div>
                <div className="desk-digits-game mono">{formatGameClock(clocks.gameMs)}</div>
              </div>

              <div className={`desk-led-cell desk-led-cell--shot${clocks.shotRunning ? ' running' : ''}${clocks.shotMs === 0 ? ' expired' : ''}`}>
                <div className="desk-led-meta mono">
                  <span>SHOT</span>
                  <span className="desk-led-state">
                    {clocks.shotRunning ? '● RUN' : clocks.shotMs === 0 ? 'VIOL' : 'HOLD'}
                  </span>
                </div>
                <div className="desk-digits-shot mono">{formatShotClock(clocks.shotMs)}</div>
              </div>
            </div>

            {/* Disciplined Hardware Switch Bank (Monochrome Bone + Crimson Running State) */}
            <div className="desk-switch-bank">
              <button
                type="button"
                className={`desk-switch desk-switch--master${clocks.gameRunning ? ' is-running' : ''}`}
                onClick={runClocks}
              >
                <span className="desk-switch-label">{clocks.gameRunning ? 'STOP CLOCKS' : 'START CLOCKS'}</span>
                <span className="desk-switch-key mono">SPACE</span>
              </button>

              <button
                type="button"
                className="desk-switch"
                onClick={() => clocks.resetShotClock(game.rules.shot_ms)}
              >
                <span className="desk-switch-label mono">{shotFullSec}s</span>
                <span className="desk-switch-key mono">RESET [R]</span>
              </button>

              <button
                type="button"
                className="desk-switch"
                onClick={() => clocks.resetShotClock(game.rules.shot_reset_ms)}
              >
                <span className="desk-switch-label mono">{shotResetSec}s</span>
                <span className="desk-switch-key mono">OFF-REB [E]</span>
              </button>
            </div>

            {/* Flush Ruled Utility Matrix: Horn / Shot Hold / Nudge / Exact Time */}
            <div className="desk-tools-grid">
              <div className="desk-tool-group">
                <button type="button" className="desk-key desk-key--signal" onClick={clocks.triggerGameBuzzer}>
                  Buzzer
                </button>
                <button type="button" className="desk-key" onClick={clocks.triggerShotHorn}>
                  Shot horn
                </button>
                <button type="button" className="desk-key" onClick={runShotClock}>
                  {clocks.shotRunning ? 'Hold shot' : 'Run shot'} [S]
                </button>
              </div>

              <div className="desk-tool-group">
                <button type="button" className="desk-key mono" onClick={() => clocks.adjustGameClock(-1000)}>
                  -1s
                </button>
                <button type="button" className="desk-key mono" onClick={() => clocks.adjustGameClock(1000)}>
                  +1s
                </button>
                <button type="button" className="desk-key mono" onClick={() => clocks.adjustGameClock(-100)}>
                  -.1
                </button>
                <button type="button" className="desk-key mono" onClick={() => clocks.adjustGameClock(100)}>
                  +.1
                </button>
                <form onSubmit={handleCustomClockSubmit} className="desk-set-inline">
                  <input
                    type="text"
                    inputMode="numeric"
                    className="desk-time-field mono"
                    aria-label="Set exact game clock (MM:SS or seconds)"
                    placeholder="MM:SS"
                    value={customClockInput}
                    onChange={(e) => setCustomClockInput(e.target.value)}
                  />
                  <button type="submit" className="desk-key">
                    Set
                  </button>
                </form>
              </div>
            </div>

            {/* Period Selector Strip */}
            <div className="desk-period-row">
              <span className="desk-period-tag mono">PERIOD</span>
              <div className="desk-period-strip">
                {periodButtons.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={clocks.period === p}
                    className={`desk-period-btn mono${clocks.period === p ? ' active' : ''}`}
                    onClick={() => clocks.setPeriod(p)}
                  >
                    {formatPeriod(p, game.rules.periods)}
                  </button>
                ))}
                <button
                  type="button"
                  className="desk-period-btn mono"
                  onClick={() => clocks.setPeriod(clocks.period + 1)}
                >
                  +OT
                </button>
              </div>
            </div>
          </section>

          {/* Section B: Flush Score, Fouls, Timeouts & Possession Strip */}
          <section className="desk-section" aria-label="Score, fouls, possession, and timeouts">
            <div className="desk-section-bar mono">
              <span>02 · SCORE & POSSESSION</span>
              <span>BONUS {game.rules.team_foul_bonus} PF · OUT {game.rules.foul_out} PF</span>
            </div>

            <div className="desk-score-grid">
              <div
                className={`desk-team-col${clocks.possession === 'home' ? ' is-poss' : ''}`}
                style={{ '--team-color': game.home_team.color } as React.CSSProperties}
              >
                <div className="desk-team-top">
                  <div className="desk-team-name-row">
                    <span className="desk-team-bar" />
                    <strong className="desk-team-name">{game.home_team.name}</strong>
                  </div>
                  <span className="desk-team-pts mono">{game.home_points}</span>
                </div>

                <div className="desk-team-telemetry mono">
                  <div className="desk-meter-line">
                    <span>PF {homeFouls}</span>
                    <ConsoleFoulPips fouls={homeFouls} bonusAt={game.rules.team_foul_bonus} />
                    {homeBonus && <span className="bonus-tag">BONUS</span>}
                  </div>
                  <div className="desk-meter-line">
                    <span>TO {homeToLeft}/{maxTo}</span>
                    <ConsoleTimeoutPips remaining={homeToLeft} total={maxTo} />
                  </div>
                </div>

                <button
                  type="button"
                  className="desk-to-trigger mono"
                  onClick={() => void handleRecordTimeout('home')}
                  disabled={homeToLeft <= 0 || clocks.timeoutSide === 'home'}
                >
                  Call Home T.O.
                </button>
              </div>

              <div className="desk-poss-col">
                <span className="desk-poss-caption mono">POSS</span>
                <div className="desk-poss-toggle">
                  <button
                    type="button"
                    aria-pressed={clocks.possession === 'home'}
                    className={`desk-poss-dir${clocks.possession === 'home' ? ' active' : ''}`}
                    onClick={() => clocks.setPossession('home')}
                    aria-label="Home possession"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    aria-pressed={clocks.possession === 'away'}
                    className={`desk-poss-dir${clocks.possession === 'away' ? ' active' : ''}`}
                    onClick={() => clocks.setPossession('away')}
                    aria-label="Away possession"
                  >
                    ▶
                  </button>
                </div>
                <button type="button" className="desk-inline-btn mono" onClick={() => clocks.setPossession(null)}>
                  Clear
                </button>
              </div>

              <div
                className={`desk-team-col${clocks.possession === 'away' ? ' is-poss' : ''}`}
                style={{ '--team-color': game.away_team.color } as React.CSSProperties}
              >
                <div className="desk-team-top">
                  <div className="desk-team-name-row">
                    <span className="desk-team-bar" />
                    <strong className="desk-team-name">{game.away_team.name}</strong>
                  </div>
                  <span className="desk-team-pts mono">{game.away_points}</span>
                </div>

                <div className="desk-team-telemetry mono">
                  <div className="desk-meter-line">
                    <span>PF {awayFouls}</span>
                    <ConsoleFoulPips fouls={awayFouls} bonusAt={game.rules.team_foul_bonus} />
                    {awayBonus && <span className="bonus-tag">BONUS</span>}
                  </div>
                  <div className="desk-meter-line">
                    <span>TO {awayToLeft}/{maxTo}</span>
                    <ConsoleTimeoutPips remaining={awayToLeft} total={maxTo} />
                  </div>
                </div>

                <button
                  type="button"
                  className="desk-to-trigger mono"
                  onClick={() => void handleRecordTimeout('away')}
                  disabled={awayToLeft <= 0 || clocks.timeoutSide === 'away'}
                >
                  Call Away T.O.
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT RAIL: FLUSH SCORER ACCESS + EVENT TAPE */}
        <div className="desk-pane-secondary">
          <section className="desk-section desk-scorers-section" aria-label="Phone scorer access">
            <div className="desk-section-bar mono">
              <span>03 · PHONE SCORERS</span>
              <span>6H PIN VALIDITY</span>
            </div>
            <div className="desk-qr-split">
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

          <section className="desk-section desk-tape-section" aria-label="Live game event tape">
            <EventFeed
              game={game}
              roster={roster}
              events={events}
              dark
              canVoid={isOrganizer}
              onVoid={(id) => void handleVoidEvent(id)}
              maxItems={14}
            />
          </section>
        </div>
      </main>
    </div>
  )
}
