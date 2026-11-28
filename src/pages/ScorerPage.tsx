import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EVENT_LABELS, formatPeriod } from '../data/rules'
import type { EventType, RosterPlayer, Side } from '../data/types'
import { formatGameClock } from '../lib/clock'
import { useBoardClock, useDataSource, useGame, useScorerSession } from '../state/hooks'

function shortLastName(name: string): string {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? parts[parts.length - 1] : name
}

export function ScorerPage() {
  const { gameId, side: sideParam } = useParams<{ gameId: string; side: string }>()
  const side: Side = sideParam === 'away' ? 'away' : 'home'
  const invalidSide = sideParam !== 'home' && sideParam !== 'away'

  const ds = useDataSource()
  const { game, roster, events, box, onCourtHome, onCourtAway, loading, error } = useGame(gameId)
  const clock = useBoardClock(gameId, game)
  const scorer = useScorerSession(gameId, side, roster, events, onCourtHome, onCourtAway)

  const [pinDraft, setPinDraft] = useState('')
  const [mockHintPin, setMockHintPin] = useState<string | null>(null)
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [subMode, setSubMode] = useState(false)
  const [subOutId, setSubOutId] = useState<string | null>(null)

  useEffect(() => {
    if (!gameId || ds.mode !== 'mock') return
    void ds.getScorerPinStatus(gameId, side).then((s) => {
      setMockHintPin(s.lastGeneratedPin)
    })
  }, [ds, gameId, side])

  // Derive active player during render so lineup changes never need a cascading effect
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

  if (invalidSide) {
    return (
      <div className="scorer-shell" style={{ padding: 24 }}>
        <EmptyState
          title="Invalid scorer side"
          description="Scorer URLs must end in /home or /away."
          action={
            <Link to="/" className="btn btn-primary">
              Back to Games
            </Link>
          }
        />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="scorer-shell" style={{ padding: 24 }}>
        <div className="scorer-app">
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
              Back to Games
            </Link>
          }
        />
      </div>
    )
  }

  const team = side === 'home' ? game.home_team : game.away_team
  const oppTeam = side === 'home' ? game.away_team : game.home_team
  const selectedPlayer = effectiveSelectedPlayerId ? playerMap.get(effectiveSelectedPlayerId) ?? null : null
  const gameIsLive = game.status === 'live'

  const handlePinKey = (digit: string) => {
    if (pinDraft.length >= 4) return
    const next = pinDraft + digit
    setPinDraft(next)
    if (next.length === 4) {
      void scorer.unlockWithPin(next).then((ok) => {
        if (!ok) setPinDraft('')
      })
    }
  }

  const handleStatTap = async (type: EventType) => {
    if (type === 'timeout') {
      await scorer.submitStat('timeout', null, clock.period, clock.gameMs)
      return
    }
    if (!effectiveSelectedPlayerId) return
    await scorer.submitStat(type, effectiveSelectedPlayerId, clock.period, clock.gameMs)
  }

  return (
    <div className="scorer-shell">
      <div className="scorer-app">
        <header
          className="scorer-header"
          style={{ '--team-color': team.color } as React.CSSProperties}
        >
          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--arena-ink-muted)', letterSpacing: '0.08em' }}>
              {side.toUpperCase()} SCORER · {formatPeriod(clock.period, game.rules.periods)} {formatGameClock(clock.gameMs)}
            </div>
            <div style={{ fontWeight: 900, fontSize: '1.1rem' }}>{team.name}</div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div className="scorer-score-pill">
              {game.home_points} – {game.away_points}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--arena-ink-muted)' }}>
              vs {oppTeam.name}
            </div>
          </div>
        </header>

        {!scorer.pinVerified ? (
          <section className="pin-gate-card">
            <div>
              <h1 style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>Enter 4-Digit Scorer PIN</h1>
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--arena-ink-muted)' }}>
                Get the active PIN for <strong>{team.name}</strong> from the laptop operator console.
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
              <div style={{ fontSize: '0.8rem', color: 'var(--arena-ink-secondary)' }}>
                Mock demo PIN:{' '}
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
                style={{ fontSize: '0.85rem' }}
                onClick={() => setPinDraft('')}
              >
                CLR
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
                style={{ fontSize: '0.9rem' }}
                onClick={() => setPinDraft((p) => p.slice(0, -1))}
              >
                DEL
              </button>
            </div>

            <Link to={`/console/${game.id}`} className="btn btn-sm btn-arena" style={{ marginTop: 6 }}>
              Open Console to Generate PIN
            </Link>
          </section>
        ) : (
          <>
            {!gameIsLive && (
              <div className="alert alert-warn">
                Game status is <strong>{game.status.toUpperCase()}</strong>. Stat recording is locked until the console starts the game.
              </div>
            )}

            {scorer.lastError && <div className="alert alert-error">{scorer.lastError}</div>}

            {lastRecordedEvent && (
              <div className="undo-toast">
                <div>
                  <strong>{EVENT_LABELS[lastRecordedEvent.type].short}</strong>
                  {' · '}
                  {lastRecordedEvent.player_id
                    ? `#${playerMap.get(lastRecordedEvent.player_id)?.jersey_number ?? '—'} ${shortLastName(playerMap.get(lastRecordedEvent.player_id)?.name ?? '')}`
                    : team.name}
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-arena-danger"
                  disabled={scorer.submitting}
                  onClick={() => void scorer.undoEvent(lastRecordedEvent.id)}
                >
                  Undo
                </button>
              </div>
            )}

            {/* On-Court 5 Selector */}
            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--arena-ink-muted)', letterSpacing: '0.08em' }}>
                  ON COURT ({onCourtPlayers.length}/5) — TAP PLAYER
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${subMode ? 'btn-arena-accent' : 'btn-arena'}`}
                    onClick={() => {
                      setSubMode((s) => !s)
                      setSubOutId(null)
                    }}
                  >
                    {subMode ? 'Done Subs' : 'Subs'}
                  </button>
                  <button type="button" className="btn btn-sm btn-arena" onClick={scorer.lockSession}>
                    Lock PIN
                  </button>
                </div>
              </div>

              <div className="scorer-court-grid">
                {onCourtPlayers.map((p) => {
                  const line = box.get(p.id)
                  const pf = line?.pf ?? 0
                  const fouledOut = pf >= game.rules.foul_out
                  const isActive = subMode ? subOutId === p.id : effectiveSelectedPlayerId === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`scorer-player-tile${isActive ? ' selected' : ''}${fouledOut ? ' foul-out' : ''}`}
                      onClick={() => {
                        if (subMode) setSubOutId(p.id)
                        else setSelectedPlayerId(p.id)
                      }}
                    >
                      <span className="scorer-jersey">#{p.jersey_number ?? '—'}</span>
                      <span className="scorer-pname">{shortLastName(p.name)}</span>
                      <span className="scorer-pmeta">
                        {line?.points ?? 0}p · {pf}f
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Substitution Drawer */}
            {subMode && (
              <section className="stat-pad-section">
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--arena-ink-secondary)' }}>
                  {subOutId
                    ? `Tap a bench player to replace #${playerMap.get(subOutId)?.jersey_number ?? '—'} ${playerMap.get(subOutId)?.name ?? ''}:`
                    : '1. Tap an on-court player above, then tap a bench player below to substitute.'}
                </div>
                {benchPlayers.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--arena-ink-muted)' }}>No bench players available.</div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {benchPlayers.map((bp) => (
                      <button
                        key={bp.id}
                        type="button"
                        className="btn btn-sm btn-arena"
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
                        #{bp.jersey_number ?? '—'} {shortLastName(bp.name)}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Fast 2-Tap Stat Pad */}
            <section className="stat-pad-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--arena-ink-muted)' }}>
                  {selectedPlayer
                    ? `RECORD FOR #${selectedPlayer.jersey_number ?? '—'} ${selectedPlayer.name.toUpperCase()}`
                    : 'SELECT A PLAYER ABOVE'}
                </span>
              </div>

              <div className="stat-grid-score">
                <button
                  type="button"
                  className="stat-tap-btn make"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg2_made')}
                >
                  <span>+2 MAKE</span>
                </button>
                <button
                  type="button"
                  className="stat-tap-btn make"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg3_made')}
                >
                  <span>+3 MAKE</span>
                </button>
                <button
                  type="button"
                  className="stat-tap-btn make"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('ft_made')}
                >
                  <span>+1 FT</span>
                </button>

                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg2_miss')}
                >
                  <span>2 MISS</span>
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg3_miss')}
                >
                  <span>3 MISS</span>
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('ft_miss')}
                >
                  <span>FT MISS</span>
                </button>
              </div>

              <div className="stat-grid-hustle">
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('oreb')}
                >
                  OREB
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('dreb')}
                >
                  DREB
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('ast')}
                >
                  AST
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('stl')}
                >
                  STL
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('blk')}
                >
                  BLK
                </button>
                <button
                  type="button"
                  className="stat-tap-btn foul"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('tov')}
                >
                  TOV
                </button>
                <button
                  type="button"
                  className="stat-tap-btn foul"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('foul')}
                >
                  FOUL
                </button>
                <button
                  type="button"
                  className="stat-tap-btn timeout"
                  disabled={!gameIsLive || scorer.submitting}
                  onClick={() => void handleStatTap('timeout')}
                >
                  T.O.
                </button>
              </div>
            </section>

            {/* Recent Team Events with 1-Tap Undo */}
            <section className="arena-card" style={{ padding: 12 }}>
              <div className="arena-card-title" style={{ marginBottom: 8 }}>
                <span>Recent {team.name} Log</span>
                <span>{scorer.teamEvents.filter((e) => !e.voided).length} events</span>
              </div>

              {scorer.teamEvents.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--arena-ink-muted)', textAlign: 'center', padding: 12 }}>
                  Tap a player and stat above to start logging.
                </div>
              ) : (
                <ul className="event-feed-list">
                  {scorer.teamEvents.slice(0, 12).map((ev) => {
                    const meta = EVENT_LABELS[ev.type]
                    const pl = ev.player_id ? playerMap.get(ev.player_id) : null
                    return (
                      <li
                        key={ev.id}
                        className={`event-feed-item${ev.voided ? ' voided' : ''}`}
                        style={{
                          gridTemplateColumns: '64px 1fr auto',
                          padding: '8px 2px',
                          borderColor: 'var(--arena-border)',
                          fontSize: '0.82rem',
                        }}
                      >
                        <span className="event-clock-col" style={{ color: 'var(--arena-ink-muted)' }}>
                          {formatPeriod(ev.period, game.rules.periods)} {formatGameClock(ev.clock_ms)}
                        </span>
                        <div>
                          <span className={`event-tag ${meta.category}`}>{meta.short}</span>
                          <strong>{pl ? `#${pl.jersey_number ?? '—'} ${shortLastName(pl.name)}` : team.name}</strong>
                        </div>
                        {!ev.voided ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-arena"
                            disabled={scorer.submitting}
                            onClick={() => void scorer.undoEvent(ev.id)}
                          >
                            Undo
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.7rem', color: 'var(--arena-ink-muted)' }}>VOID</span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
