import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { ShotLocationPicker } from '../components/FibaHalfCourt'
import { type CourtPoint, isFieldGoalType } from '../data/courtSvg'
import { EVENT_LABELS, formatPeriod, isTeamInBonus, teamFouls, timeoutsAllowance, timeoutsRemaining } from '../data/rules'
import type { EventType, RosterPlayer, Side } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import { isThree, shotDistance } from '../lib/court'
import { useOutbox } from '../state/outbox'
import { useBoardClock, useDataSource, useGame, useScorerSession } from '../state/hooks'

function shortLastName(name: string): string {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? parts[parts.length - 1] : name
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type FlashFeedback = {
  seq: number
  type: EventType
  label: string
  category: 'score' | 'miss' | 'stat' | 'foul' | 'timeout'
  subject: string
}

export function ScorerPage() {
  const { gameId, side: sideParam } = useParams<{ gameId: string; side: string }>()
  const side: Side = sideParam === 'away' ? 'away' : 'home'
  const invalidSide = sideParam !== 'home' && sideParam !== 'away'

  const ds = useDataSource()
  const outbox = useOutbox(gameId, side)
  const { game, roster, events, box, teamTotals, onCourtHome, onCourtAway, loading, error } = useGame(gameId, outbox.overlay)
  const clock = useBoardClock(gameId, game)
  const scorer = useScorerSession(gameId, side, roster, events, onCourtHome, onCourtAway, outbox)

  const [pinDraft, setPinDraft] = useState('')
  const [mockHintPin, setMockHintPin] = useState<string | null>(null)
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [subMode, setSubMode] = useState(false)
  const [subOutId, setSubOutId] = useState<string | null>(null)
  const [tapeOpenMobile, setTapeOpenMobile] = useState(false)
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 900px)').matches
      : false,
  )
  const [armedShot, setArmedShot] = useState<CourtPoint | null>(null)
  const [pendingFgType, setPendingFgType] = useState<'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' | null>(null)
  const [showAllEvents, setShowAllEvents] = useState(false)
  const [flash, setFlash] = useState<FlashFeedback | null>(null)
  const flashTimerRef = useRef<number | null>(null)
  const flashSeqRef = useRef(0)
  const logBtnRef = useRef<HTMLButtonElement | null>(null)
  const tapeAsideRef = useRef<HTMLElement | null>(null)
  const tapeCloseBtnRef = useRef<HTMLButtonElement | null>(null)
  const wasTapeOpenRef = useRef(false)
  const tapeModalOpen = scorer.pinVerified && tapeOpenMobile

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current)
    }
  }, [])

  // Track mobile breakpoint (<= 900px) for flipped court orientation and closing mobile tape on desktop resize
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 900px)')
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobileViewport(e.matches)
      if (!e.matches) setTapeOpenMobile(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Focus trap, Escape dismissal, and focus restoration for the mobile event tape overlay
  useEffect(() => {
    if (tapeModalOpen) {
      wasTapeOpenRef.current = true
      const target = tapeCloseBtnRef.current ?? tapeAsideRef.current
      target?.focus()

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          setTapeOpenMobile(false)
          return
        }
        if (e.key !== 'Tab') return
        const container = tapeAsideRef.current
        if (!container) return
        const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
        )
        if (focusables.length === 0) {
          e.preventDefault()
          container.focus()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement as HTMLElement | null
        if (e.shiftKey) {
          if (!active || !container.contains(active) || active === first) {
            e.preventDefault()
            last.focus()
          }
        } else if (!active || !container.contains(active) || active === last) {
          e.preventDefault()
          first.focus()
        }
      }

      window.addEventListener('keydown', onKeyDown, true)
      return () => window.removeEventListener('keydown', onKeyDown, true)
    }

    if (wasTapeOpenRef.current) {
      wasTapeOpenRef.current = false
      logBtnRef.current?.focus()
    }
  }, [tapeModalOpen])

  useEffect(() => {
    if (!gameId || ds.mode !== 'mock') return
    let active = true
    void ds.getScorerPinStatus(gameId, side).then((s) => {
      if (active) setMockHintPin(s.lastGeneratedPin)
    })
    return () => {
      active = false
    }
  }, [ds, gameId, side])

  const effectiveSelectedPlayerId =
    selectedPlayerId && scorer.onCourtSide.includes(selectedPlayerId)
      ? selectedPlayerId
      : scorer.onCourtSide[0] ?? null

  const playerMap = useMemo(() => new Map(scorer.sideRoster.map((p) => [p.id, p])), [scorer.sideRoster])

  const onCourtPlayers = useMemo(
    () =>
      scorer.onCourtSide
        .map((id) => playerMap.get(id))
        .filter((p): p is RosterPlayer => Boolean(p)),
    [scorer.onCourtSide, playerMap],
  )

  const benchPlayers = useMemo(
    () => scorer.sideRoster.filter((p) => !scorer.onCourtSide.includes(p.id)),
    [scorer.sideRoster, scorer.onCourtSide],
  )

  const lastRecordedEvent = useMemo(
    () => events.find((e) => e.id === scorer.lastRecordedId && !e.voided) ?? null,
    [events, scorer.lastRecordedId],
  )

  const teamName = game ? (side === 'home' ? game.home_team.name : game.away_team.name) : ''
  const gameIsLive = game?.status === 'live'
  const fouledOut = Boolean(
    game && effectiveSelectedPlayerId && (box.get(effectiveSelectedPlayerId)?.pf ?? 0) >= game.rules.foul_out,
  )
  const canRecord = gameIsLive && Boolean(effectiveSelectedPlayerId) && !fouledOut
  const toLeft = game ? timeoutsRemaining(teamTotals[side].timeouts, clock.period, game.rules) : 0
  // While a timeout runs, the console or this phone has already charged it.
  const canCallTimeout = gameIsLive && toLeft > 0 && clock.timeoutSide !== side

  const triggerFlash = useCallback((type: EventType, subject: string) => {
    const meta = EVENT_LABELS[type]
    flashSeqRef.current += 1
    setFlash({
      seq: flashSeqRef.current,
      type,
      label: meta.short,
      category: meta.category,
      subject,
    })
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current)
    flashTimerRef.current = window.setTimeout(() => {
      setFlash(null)
    }, 900)
  }, [])

  const commitFieldGoal = useCallback(
    (
      type: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss',
      pt: CourtPoint,
    ) => {
      if (!canRecord || !effectiveSelectedPlayerId) return
      const pl = playerMap.get(effectiveSelectedPlayerId)
      const id = scorer.submitStat(type, effectiveSelectedPlayerId, clock.period, clock.gameMs, pt)
      if (id) {
        setArmedShot(null)
        setPendingFgType(null)
        const dist = shotDistance(pt.x, pt.y).toFixed(1)
        triggerFlash(
          type,
          `${pl ? `#${pl.jersey_number ?? '—'} ${shortLastName(pl.name)}` : teamName} (${dist}m)`,
        )
      }
    },
    [canRecord, scorer, clock.period, clock.gameMs, effectiveSelectedPlayerId, playerMap, teamName, triggerFlash],
  )

  const handleStatTap = useCallback(
    (type: EventType) => {
      if (type === 'timeout') {
        if (!canCallTimeout) return
        const id = scorer.submitStat('timeout', null, clock.period, clock.gameMs)
        if (id) triggerFlash('timeout', teamName)
        return
      }
      if (!canRecord || !effectiveSelectedPlayerId) return

      // Field goals require shot_x/shot_y per DB RPC: use armed spot or prompt court tap
      if (isFieldGoalType(type)) {
        if (armedShot) {
          const made = type === 'fg2_made' || type === 'fg3_made'
          const actualType: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' = isThree(armedShot.x, armedShot.y)
            ? made
              ? 'fg3_made'
              : 'fg3_miss'
            : made
              ? 'fg2_made'
              : 'fg2_miss'
          commitFieldGoal(actualType, armedShot)
        } else {
          setPendingFgType((prev) => (prev === type ? null : type))
        }
        return
      }

      setPendingFgType(null)
      const pl = playerMap.get(effectiveSelectedPlayerId)
      const id = scorer.submitStat(type, effectiveSelectedPlayerId, clock.period, clock.gameMs)
      if (id) {
        triggerFlash(type, pl ? `#${pl.jersey_number ?? '—'} ${shortLastName(pl.name)}` : teamName)
      }
    },
    [
      canRecord,
      canCallTimeout,
      scorer,
      clock.period,
      clock.gameMs,
      effectiveSelectedPlayerId,
      armedShot,
      commitFieldGoal,
      playerMap,
      teamName,
      triggerFlash,
    ],
  )

  const handleCourtPick = useCallback(
    (pt: CourtPoint) => {
      if (!canRecord) return
      if (pendingFgType) {
        const made = pendingFgType === 'fg2_made' || pendingFgType === 'fg3_made'
        const classified: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' = isThree(pt.x, pt.y)
          ? made
            ? 'fg3_made'
            : 'fg3_miss'
          : made
            ? 'fg2_made'
            : 'fg2_miss'
        commitFieldGoal(classified, pt)
      } else {
        setArmedShot(pt)
      }
    },
    [canRecord, pendingFgType, commitFieldGoal],
  )

  const handleCourtCommitOutcome = useCallback(
    (made: boolean) => {
      if (!armedShot) return
      const type: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' = isThree(armedShot.x, armedShot.y)
        ? made
          ? 'fg3_made'
          : 'fg3_miss'
        : made
          ? 'fg2_made'
          : 'fg2_miss'
      commitFieldGoal(type, armedShot)
    },
    [armedShot, commitFieldGoal],
  )

  // Courtside keyboard shortcuts when PIN is unlocked on tablet/laptop
  useEffect(() => {
    if (!scorer.pinVerified || !gameIsLive || tapeModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      const k = e.key.toLowerCase()
      const map: Record<string, EventType> = {
        '1': 'ft_made',
        '2': 'fg2_made',
        '3': 'fg3_made',
        o: 'oreb',
        d: 'dreb',
        a: 'ast',
        s: 'stl',
        b: 'blk',
        t: 'tov',
        f: 'foul',
      }
      if (map[k]) {
        e.preventDefault()
        handleStatTap(map[k])
      } else if (k === 'z' && lastRecordedEvent) {
        e.preventDefault()
        scorer.undoEvent(lastRecordedEvent.id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [scorer, gameIsLive, tapeModalOpen, handleStatTap, lastRecordedEvent])

  if (invalidSide) {
    return (
      <div className="scorer-shell" style={{ padding: 24 }}>
        <EmptyState
          title="Invalid scorer side"
          description="Scorer URLs must end in /home or /away."
          action={
            <Link to="/" className="btn btn-primary">
              Return to games
            </Link>
          }
        />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="scorer-shell" style={{ padding: 24 }}>
        <div className="scorer-console">
          <LoadingBlocks rows={4} />
        </div>
      </div>
    )
  }

  if (error || !game) {
    return (
      <div className="scorer-shell" style={{ padding: 24 }}>
        <EmptyState
          title="Game not found"
          description={error ?? 'This game could not be loaded.'}
          action={
            <Link to="/" className="btn btn-primary">
              Return to games
            </Link>
          }
        />
      </div>
    )
  }

  const team = side === 'home' ? game.home_team : game.away_team
  const oppTeam = side === 'home' ? game.away_team : game.home_team
  const selectedPlayer = effectiveSelectedPlayerId ? playerMap.get(effectiveSelectedPlayerId) ?? null : null
  const selectedLine = selectedPlayer ? box.get(selectedPlayer.id) : undefined
  const selectedPf = selectedLine?.pf ?? 0

  const sideStats = teamTotals[side]
  const foulCount = teamFouls(sideStats.fouls, clock.period, game.rules)
  const inBonus = isTeamInBonus(foulCount, game.rules)
  const maxTo = timeoutsAllowance(clock.period, game.rules)
  const shotHidden = clock.gameMs < clock.shotMs && clock.gameMs > 0

  const handlePinKey = (digit: string) => {
    if (pinDraft.length >= 4) return
    const next = pinDraft + digit
    setPinDraft(next)
    if (next.length === 4) {
      // Clear it either way: the pad has to be empty the next time it is shown.
      void scorer.unlockWithPin(next).then(() => setPinDraft(''))
    }
  }

  const keyFiredClass = (type: EventType) => (flash?.type === type ? ' key-fired' : '')
  const statDisabled = !canRecord
  const tapeEvents = showAllEvents ? scorer.teamEvents : scorer.teamEvents.slice(0, 14)

  return (
    <div className="scorer-shell">
      <div className="scorer-console">
        {/* Physical Courtside Telemetry Bar */}
        <header
          className="scorer-topbar"
          style={{ '--team-color': team.color } as React.CSSProperties}
          inert={tapeModalOpen || undefined}
          aria-hidden={tapeModalOpen || undefined}
        >
          <div className="scorer-topbar-team">
            <div className="scorer-team-title-row">
              <span className="scorer-team-name">{team.name}</span>
              <span className="scorer-side-pill">{side === 'home' ? 'HOME' : 'AWAY'}</span>
            </div>
            <div className="scorer-team-meta mono">
              <span>PF {foulCount}</span>
              {inBonus && <span className="bonus-tag">BONUS</span>}
              <span>TO {toLeft}/{maxTo}</span>
            </div>
          </div>

          <div className="scorer-topbar-clock">
            <span className="scorer-period-tag mono">
              {formatPeriod(clock.period, game.rules.periods)}
            </span>
            <span className="scorer-clock-readout mono">{formatGameClock(clock.gameMs)}</span>
            <span className="scorer-shot-readout mono">
              {shotHidden ? '—' : formatShotClock(clock.shotMs)}
            </span>
          </div>

          <div className="scorer-topbar-score">
            <div className="scorer-score-pill mono">
              <span className={side === 'home' ? 'scorer-score-own' : undefined}>{game.home_points}</span>
              <span className="scorer-score-sep">–</span>
              <span className={side === 'away' ? 'scorer-score-own' : undefined}>{game.away_points}</span>
            </div>
            <div className="scorer-topbar-actions">
              <span className="scorer-opp-label">vs {oppTeam.name}</span>
              <Link to={`/games/${game.id}`} className="link scorer-box-link" style={{ fontSize: 'var(--t-label)' }}>
                Box ↗
              </Link>
              {scorer.pinVerified && (
                <>
                  <button
                    type="button"
                    aria-pressed={subMode}
                    className={`scorer-mini-btn mono${subMode ? ' active' : ''}`}
                    onClick={() => {
                      setSubMode((s) => !s)
                      setSubOutId(null)
                      setTapeOpenMobile(false)
                    }}
                  >
                    Sub
                  </button>
                  <button
                    ref={logBtnRef}
                    type="button"
                    className={`scorer-mini-btn mono${tapeModalOpen ? ' active' : ''}`}
                    aria-expanded={tapeModalOpen}
                    aria-controls="scorer-event-tape"
                    onClick={() => {
                      setTapeOpenMobile((t) => !t)
                      setSubMode(false)
                    }}
                  >
                    Log
                  </button>
                  <button type="button" className="btn btn-sm btn-arena scorer-lock-btn" onClick={scorer.lockSession}>
                    Lock
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {!scorer.pinVerified ? (
          <section className="pin-gate-card stage-enter">
            <div>
              <h1 style={{ margin: '0 0 6px', fontSize: '1.35rem', fontWeight: 600 }}>
                Unlock {team.name} scoring deck
              </h1>
              <p style={{ margin: 0, fontSize: 'var(--t-small)', color: 'var(--p-muted)' }}>
                Enter the 4-digit PIN displayed on the operator console.
              </p>
            </div>

            <div className="pin-dots" aria-label="PIN entry progress">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`pin-digit-box${pinDraft[i] ? ' filled' : ''}`}>
                  {pinDraft[i] ?? ''}
                </div>
              ))}
            </div>

            {scorer.pinError && (
              <div className="alert alert-error" style={{ width: '100%' }}>
                {scorer.pinError}
              </div>
            )}

            {ds.mode === 'mock' && mockHintPin && (
              <div style={{ fontSize: 'var(--t-small)', color: 'var(--p-secondary)' }}>
                Local PIN:{' '}
                <button
                  type="button"
                  className="btn btn-sm btn-arena"
                  onClick={() => void scorer.unlockWithPin(mockHintPin)}
                >
                  Use {mockHintPin}
                </button>
              </div>
            )}

            <div className="pin-keypad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  className="pin-key"
                  disabled={scorer.submitting}
                  onClick={() => handlePinKey(d)}
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                className="pin-key"
                style={{ fontSize: 'var(--t-small)' }}
                onClick={() => setPinDraft('')}
              >
                Clear
              </button>
              <button
                type="button"
                className="pin-key"
                disabled={scorer.submitting}
                onClick={() => handlePinKey('0')}
              >
                0
              </button>
              <button
                type="button"
                className="pin-key"
                style={{ fontSize: 'var(--t-small)' }}
                onClick={() => setPinDraft((p) => p.slice(0, -1))}
              >
                Del
              </button>
            </div>

            <Link to={`/console/${game.id}`} className="btn btn-sm btn-arena" style={{ marginTop: 4 }}>
              Open console for PIN
            </Link>
          </section>
        ) : (
          <div className="scorer-deck-layout">
            {/* Primary Hardware Deck: Roster Selector + Armed Target + Tactile Action Zones */}
            <div
              className="scorer-deck-primary"
              inert={tapeModalOpen || undefined}
              aria-hidden={tapeModalOpen || undefined}
            >
              {!gameIsLive && (
                <div className="alert alert-warn">
                  Game status is <strong>{game.status}</strong>. Scoring keys unlock when the table console starts the game.
                </div>
              )}

              {scorer.lastError && <div className="alert alert-error">{scorer.lastError}</div>}

              {scorer.waiting && (
                <div className="alert alert-warn" role="status">
                  {scorer.waiting === 'offline' ? 'No connection. ' : "The game isn't live. "}
                  {scorer.unsent === 1 ? '1 entry is' : `${scorer.unsent} entries are`} saved on this phone and will be sent{' '}
                  {scorer.waiting === 'offline' ? 'when it is back.' : 'if the console reopens the game.'}
                </div>
              )}

              {clock.signalLost && !scorer.waiting && (
                <div className="alert alert-warn" role="status">
                  No signal from the console. You can keep scoring, but the clock here may be off.
                </div>
              )}

              {fouledOut && selectedPlayer && gameIsLive && (
                <div className="alert alert-warn" role="status">
                  #{selectedPlayer.jersey_number ?? '—'} {shortLastName(selectedPlayer.name)} has fouled out. Sub them out, or undo a
                  foul if it was a mistake.
                </div>
              )}

              {/* Zone 0: On-Court 5 Player Selector Deck */}
              <section
                className="deck-zone deck-zone-roster"
                style={{ '--team-color': team.color } as React.CSSProperties}
                aria-label="Active on-court players"
              >
                <div className="deck-zone-head deck-zone-head--desktop">
                  <span className="deck-zone-title">
                    1. Select active player ({onCourtPlayers.length}/5 on court)
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm ${subMode ? 'btn-arena-accent' : 'btn-arena'}`}
                    onClick={() => {
                      setSubMode((s) => !s)
                      setSubOutId(null)
                    }}
                  >
                    {subMode ? 'Done subs' : 'Substitutions'}
                  </button>
                </div>

                <div className="scorer-court-grid">
                  {onCourtPlayers.map((p) => {
                    const line = box.get(p.id)
                    const pf = line?.pf ?? 0
                    const fouledOut = pf >= game.rules.foul_out
                    const foulWarn = !fouledOut && pf === game.rules.foul_out - 1
                    const isActive = subMode ? subOutId === p.id : effectiveSelectedPlayerId === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={isActive}
                        className={`scorer-player-tile${isActive ? ' selected' : ''}${fouledOut ? ' foul-out' : ''}`}
                        onClick={() => {
                          if (subMode) setSubOutId(p.id)
                          else setSelectedPlayerId(p.id)
                        }}
                      >
                        <div className="scorer-tile-top">
                          <span className="scorer-jersey">#{p.jersey_number ?? '—'}</span>
                          {isActive && (
                            <span className="scorer-active-chip">
                              {subMode ? 'OUT' : 'ON'}
                            </span>
                          )}
                          {!isActive && fouledOut && <span className="scorer-fo-chip">FO</span>}
                        </div>
                        <span className="scorer-pname">{shortLastName(p.name)}</span>
                        <div className="scorer-tile-foot">
                          <span className="scorer-pmeta">{line?.points ?? 0}p</span>
                          <span className="scorer-foul-pips" aria-label={`${pf} personal fouls`}>
                            {Array.from({ length: game.rules.foul_out }, (_, idx) => (
                              <span
                                key={idx}
                                className={`foul-pip${idx < pf ? (fouledOut || foulWarn ? ' danger' : ' on') : ''}`}
                              />
                            ))}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>

                {subMode && (
                  <div className="scorer-sub-drawer">
                    <div className="scorer-sub-head">
                      <span className="scorer-sub-hint">
                        {subOutId
                          ? `Sub in for #${playerMap.get(subOutId)?.jersey_number ?? '—'} ${shortLastName(playerMap.get(subOutId)?.name ?? '')}`
                          : 'Tap on-court player above, then tap bench player:'}
                      </span>
                      <button
                        type="button"
                        className="scorer-sheet-close mono"
                        onClick={() => {
                          setSubMode(false)
                          setSubOutId(null)
                        }}
                      >
                        Done
                      </button>
                    </div>
                    {benchPlayers.length === 0 ? (
                      <div style={{ fontSize: 'var(--t-small)', color: 'var(--p-muted)' }}>
                        No bench players available.
                      </div>
                    ) : (
                      <div className="scorer-bench-grid">
                        {benchPlayers.map((bp) => {
                          const bl = box.get(bp.id)
                          return (
                            <button
                              key={bp.id}
                              type="button"
                              className="scorer-bench-btn"
                              disabled={!subOutId && onCourtPlayers.length >= 5}
                              onClick={() => {
                                if (subOutId) {
                                  scorer.swapPlayer(subOutId, bp.id)
                                  setSubOutId(null)
                                } else {
                                  scorer.toggleOnCourt(bp.id)
                                }
                              }}
                            >
                              <span className="mono" style={{ fontWeight: 700 }}>
                                #{bp.jersey_number ?? '—'}
                              </span>
                              <span>{shortLastName(bp.name)}</span>
                              <span className="mono" style={{ color: 'var(--p-muted)', fontSize: '0.72rem' }}>
                                {bl?.points ?? 0}p · {bl?.pf ?? 0}f
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Armed Player Target Strip + Instant Recording Confirmation */}
              <div
                className={`armed-strip${flash ? ` flash-${flash.category}` : ''}`}
                style={{ '--team-color': team.color } as React.CSSProperties}
                aria-live="polite"
              >
                <div className="armed-player-info">
                  <span className="armed-badge">ARMED</span>
                  {selectedPlayer ? (
                    <>
                      <span className="armed-jersey mono">#{selectedPlayer.jersey_number ?? '—'}</span>
                      <span className="armed-name">{selectedPlayer.name}</span>
                      <span className="armed-line mono">
                        {selectedLine?.points ?? 0} PTS · {selectedLine?.reb ?? 0} REB · {selectedLine?.ast ?? 0} AST · {selectedPf} PF
                      </span>
                    </>
                  ) : (
                    <span className="armed-name">Select an on-court player</span>
                  )}
                </div>

                <div className="armed-strip-right">
                  {flash && (
                    <span key={flash.seq} className={`flash-pill flash-pill-${flash.category}`}>
                      ✓ {flash.label} · {flash.subject}
                    </span>
                  )}
                  {lastRecordedEvent && (
                    <button
                      type="button"
                      className="armed-undo-btn mono"
                      disabled={!gameIsLive}
                      onClick={() => scorer.undoEvent(lastRecordedEvent.id)}
                    >
                      Undo {EVENT_LABELS[lastRecordedEvent.type].short.split(' ')[0]}
                    </button>
                  )}
                </div>
              </div>

              {/* Zone 1: +1 / +2 / +3 Scoring Bank + Interactive FIBA Shot Location Picker */}
              <section className="deck-zone deck-zone-scoring" aria-label="Scoring action zone">
                <div className="deck-zone-head deck-zone-head--desktop">
                  <span className="deck-zone-title">2. Scoring (+1 / +2 / +3) & Shot Location</span>
                  <span className="deck-zone-sub">
                    {pendingFgType
                      ? 'Tap shot spot on court to submit'
                      : armedShot
                        ? `${isThree(armedShot.x, armedShot.y) ? '3PT' : '2PT'} spot armed (${shotDistance(armedShot.x, armedShot.y).toFixed(1)}m)`
                        : 'Tap court spot or press +2 / +3'}
                  </span>
                </div>

                <div className="scoring-bank-layout">
                  <ShotLocationPicker
                    armedPoint={armedShot}
                    pendingType={pendingFgType}
                    recentShots={scorer.teamEvents.filter(
                      (e) => !e.voided && e.period === clock.period && isFieldGoalType(e.type),
                    )}
                    disabled={statDisabled}
                    flipped={isMobileViewport}
                    onPickPoint={handleCourtPick}
                    onClearPoint={() => {
                      setArmedShot(null)
                      setPendingFgType(null)
                    }}
                    onCommitOutcome={handleCourtCommitOutcome}
                  />

                  <div className="scoring-columns">
                    <div className="scoring-col">
                      <button
                        type="button"
                        className={`console-key key-score${keyFiredClass('ft_made')}`}
                        disabled={statDisabled}
                        onClick={() => handleStatTap('ft_made')}
                      >
                        <span className="key-kbd">1</span>
                        <span className="key-big mono">+1</span>
                        <span className="key-sub">FT Make</span>
                      </button>
                      <button
                        type="button"
                        className={`console-key key-miss${keyFiredClass('ft_miss')}`}
                        disabled={statDisabled}
                        onClick={() => handleStatTap('ft_miss')}
                      >
                        <span className="key-sub">FT Miss</span>
                      </button>
                    </div>

                    <div className="scoring-col">
                      <button
                        type="button"
                        className={`console-key key-score${keyFiredClass('fg2_made')}${pendingFgType === 'fg2_made' ? ' key-pending' : ''}`}
                        disabled={statDisabled}
                        onClick={() => handleStatTap('fg2_made')}
                      >
                        <span className="key-kbd">2</span>
                        <span className="key-big mono">+2</span>
                        <span className="key-sub">
                          {pendingFgType === 'fg2_made' ? 'Tap court…' : '2PT Make'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`console-key key-miss${keyFiredClass('fg2_miss')}${pendingFgType === 'fg2_miss' ? ' key-pending' : ''}`}
                        disabled={statDisabled}
                        onClick={() => handleStatTap('fg2_miss')}
                      >
                        <span className="key-sub">
                          {pendingFgType === 'fg2_miss' ? 'Tap court…' : '2PT Miss'}
                        </span>
                      </button>
                    </div>

                    <div className="scoring-col">
                      <button
                        type="button"
                        className={`console-key key-score${keyFiredClass('fg3_made')}${pendingFgType === 'fg3_made' ? ' key-pending' : ''}`}
                        disabled={statDisabled}
                        onClick={() => handleStatTap('fg3_made')}
                      >
                        <span className="key-kbd">3</span>
                        <span className="key-big mono">+3</span>
                        <span className="key-sub">
                          {pendingFgType === 'fg3_made' ? 'Tap court…' : '3PT Make'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`console-key key-miss${keyFiredClass('fg3_miss')}${pendingFgType === 'fg3_miss' ? ' key-pending' : ''}`}
                        disabled={statDisabled}
                        onClick={() => handleStatTap('fg3_miss')}
                      >
                        <span className="key-sub">
                          {pendingFgType === 'fg3_miss' ? 'Tap court…' : '3PT Miss'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Zone 2: Rebounds & Playmaking / Defense */}
              <div className="deck-zone-split deck-zone-stats">
                <section className="deck-zone" aria-label="Rebounds action zone">
                  <div className="deck-zone-head deck-zone-head--desktop">
                    <span className="deck-zone-title">3. Rebounds</span>
                  </div>
                  <div className="zone-grid-2">
                    <button
                      type="button"
                      className={`console-key key-board${keyFiredClass('oreb')}`}
                      disabled={statDisabled}
                      onClick={() => handleStatTap('oreb')}
                    >
                      <span className="key-kbd">O</span>
                      <span className="key-mid">OREB</span>
                      <span className="key-sub">Off board</span>
                    </button>
                    <button
                      type="button"
                      className={`console-key key-board${keyFiredClass('dreb')}`}
                      disabled={statDisabled}
                      onClick={() => handleStatTap('dreb')}
                    >
                      <span className="key-kbd">D</span>
                      <span className="key-mid">DREB</span>
                      <span className="key-sub">Def board</span>
                    </button>
                  </div>
                </section>

                <section className="deck-zone" aria-label="Playmaking and defense action zone">
                  <div className="deck-zone-head deck-zone-head--desktop">
                    <span className="deck-zone-title">4. Assists & Defense</span>
                  </div>
                  <div className="zone-grid-3">
                    <button
                      type="button"
                      className={`console-key key-play${keyFiredClass('ast')}`}
                      disabled={statDisabled}
                      onClick={() => handleStatTap('ast')}
                    >
                      <span className="key-kbd">A</span>
                      <span className="key-mid">AST</span>
                      <span className="key-sub">Assist</span>
                    </button>
                    <button
                      type="button"
                      className={`console-key key-play${keyFiredClass('stl')}`}
                      disabled={statDisabled}
                      onClick={() => handleStatTap('stl')}
                    >
                      <span className="key-kbd">S</span>
                      <span className="key-mid">STL</span>
                      <span className="key-sub">Steal</span>
                    </button>
                    <button
                      type="button"
                      className={`console-key key-play${keyFiredClass('blk')}`}
                      disabled={statDisabled}
                      onClick={() => handleStatTap('blk')}
                    >
                      <span className="key-kbd">B</span>
                      <span className="key-mid">BLK</span>
                      <span className="key-sub">Block</span>
                    </button>
                  </div>
                </section>
              </div>

              {/* Zone 3: Turnovers, Fouls & Team Timeout */}
              <section className="deck-zone deck-zone-control" aria-label="Turnovers, fouls, and timeouts zone">
                <div className="deck-zone-head deck-zone-head--desktop">
                  <span className="deck-zone-title">5. Turnovers, Fouls & Team Control</span>
                  <span className="deck-zone-sub mono">
                    Foul-out {game.rules.foul_out} · Bonus {game.rules.team_foul_bonus}
                  </span>
                </div>
                <div className="zone-grid-3">
                  <button
                    type="button"
                    className={`console-key key-danger${keyFiredClass('tov')}`}
                    disabled={statDisabled}
                    onClick={() => handleStatTap('tov')}
                  >
                    <span className="key-kbd">T</span>
                    <span className="key-mid">TOV</span>
                    <span className="key-sub">Turnover</span>
                  </button>
                  <button
                    type="button"
                    className={`console-key key-danger${keyFiredClass('foul')}`}
                    disabled={statDisabled}
                    onClick={() => handleStatTap('foul')}
                  >
                    <span className="key-kbd">F</span>
                    <span className="key-mid">FOUL</span>
                    <span className="key-sub mono">
                      {selectedPlayer ? `PF ${selectedPf}/${game.rules.foul_out}` : 'Personal'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`console-key key-warn${keyFiredClass('timeout')}`}
                    disabled={!canCallTimeout}
                    onClick={() => handleStatTap('timeout')}
                  >
                    <span className="key-mid">T.O.</span>
                    <span className="key-sub mono">{toLeft} left</span>
                  </button>
                </div>
              </section>
            </div>

            {/* Secondary Tape Column: Desktop right rail / Mobile overlay sheet */}
            <aside
              id="scorer-event-tape"
              ref={tapeAsideRef}
              className={`scorer-deck-tape${tapeModalOpen ? ' is-open' : ''}`}
              aria-label="Team event tape and undo"
              role={tapeModalOpen ? 'dialog' : undefined}
              aria-modal={tapeModalOpen ? true : undefined}
              tabIndex={tapeModalOpen ? -1 : undefined}
            >
              <div className="scorer-sheet-bar">
                <span className="mono">{team.name.toUpperCase()} EVENT TAPE</span>
                <button
                  ref={tapeCloseBtnRef}
                  type="button"
                  className="scorer-sheet-close mono"
                  onClick={() => setTapeOpenMobile(false)}
                >
                  Close
                </button>
              </div>
              {lastRecordedEvent && (
                <div className="undo-toast">
                  <div className="undo-toast-text">
                    <span className="undo-toast-kicker">Last recorded</span>
                    <div>
                      <strong>{EVENT_LABELS[lastRecordedEvent.type].short}</strong>
                      {' · '}
                      {lastRecordedEvent.player_id
                        ? `#${playerMap.get(lastRecordedEvent.player_id)?.jersey_number ?? '—'} ${shortLastName(playerMap.get(lastRecordedEvent.player_id)?.name ?? '')}`
                        : team.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-arena-danger"
                    disabled={!gameIsLive}
                    onClick={() => scorer.undoEvent(lastRecordedEvent.id)}
                  >
                    Undo <span className="key-kbd-inline">Z</span>
                  </button>
                </div>
              )}

              <section className="deck-zone scorer-tape-card">
                <div className="deck-zone-head">
                  <span className="deck-zone-title">{team.name} event tape</span>
                  <span className="deck-zone-sub mono">
                    {scorer.teamEvents.filter((e) => !e.voided).length} active
                  </span>
                </div>

                {scorer.teamEvents.length === 0 ? (
                  <div style={{ fontSize: 'var(--t-small)', color: 'var(--p-muted)', textAlign: 'center', padding: 16 }}>
                    Select an active player and tap any action key to log.
                  </div>
                ) : (
                  <ul className="event-feed-list">
                    {tapeEvents.map((ev) => {
                      const meta = EVENT_LABELS[ev.type]
                      const pl = ev.player_id ? playerMap.get(ev.player_id) : null
                      return (
                        <li
                          key={ev.id}
                          className={`event-feed-item scorer-tape-row${ev.voided ? ' voided' : ''}`}
                        >
                          <span className="event-clock-col">
                            {formatPeriod(ev.period, game.rules.periods)} {formatGameClock(ev.clock_ms)}
                          </span>
                          <div className="scorer-tape-desc">
                            <span className={`event-tag ${meta.category}`}>{meta.short}</span>
                            <strong>{pl ? `#${pl.jersey_number ?? '—'} ${shortLastName(pl.name)}` : team.name}</strong>
                            {ev.shot_x !== null && ev.shot_y !== null && (
                              <span className="scorer-tape-dist mono">
                                {shotDistance(ev.shot_x, ev.shot_y).toFixed(1)}m
                              </span>
                            )}
                          </div>
                          {!ev.voided ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-arena"
                              disabled={!gameIsLive}
                              onClick={() => scorer.undoEvent(ev.id)}
                            >
                              Undo
                            </button>
                          ) : (
                            <span style={{ fontSize: 'var(--t-label)', color: 'var(--p-muted)' }}>Void</span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
                {scorer.teamEvents.length > tapeEvents.length && (
                  <button type="button" className="btn btn-sm btn-arena" onClick={() => setShowAllEvents(true)}>
                    Show all {scorer.teamEvents.length}
                  </button>
                )}
              </section>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
