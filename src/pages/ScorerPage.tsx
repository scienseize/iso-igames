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
            <div style={{ fontSize: 'var(--t-label)', color: 'var(--p-inv-muted)' }}>
              {side === 'home' ? 'Home' : 'Away'} scorer · {formatPeriod(clock.period, game.rules.periods)}{' '}
              <span className="mono">{formatGameClock(clock.gameMs)}</span>
            </div>
            <div style={{ fontWeight: 500, fontSize: '1.15rem', letterSpacing: '-0.02em' }}>{team.name}</div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div className="scorer-score-pill">
              {game.home_points} – {game.away_points}
            </div>
            <div style={{ fontSize: 'var(--t-label)', color: 'var(--p-inv-muted)' }}>
              vs {oppTeam.name}
            </div>
          </div>
        </header>

        {!scorer.pinVerified ? (
          <section className="pin-gate-card stage-enter">
            <div>
              <h1 style={{ margin: '0 0 6px', fontSize: '1.35rem', fontWeight: 500 }}>
                Enter 4-digit scorer PIN
              </h1>
              <p style={{ margin: 0, fontSize: 'var(--t-small)', color: 'var(--p-inv-muted)' }}>
                Read the active PIN for <strong style={{ color: 'var(--p-inv-ink)' }}>{team.name}</strong> from the laptop console.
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
              <div style={{ fontSize: 'var(--t-small)', color: 'var(--p-inv-secondary)' }}>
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
          <>
            {!gameIsLive && (
              <div className="alert alert-warn">
                Game status is <strong>{game.status}</strong>. Stat recording unlocks once the console starts the game.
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

            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <span style={{ fontSize: 'var(--t-label)', fontWeight: 500, color: 'var(--p-inv-muted)' }}>
                  On court ({onCourtPlayers.length}/5) · Tap player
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
                    {subMode ? 'Done subs' : 'Subs'}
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

            {subMode && (
              <section className="stat-pad-section">
                <div style={{ fontSize: 'var(--t-label)', color: 'var(--p-inv-secondary)' }}>
                  {subOutId
                    ? `Tap a bench player to replace #${playerMap.get(subOutId)?.jersey_number ?? '—'} ${playerMap.get(subOutId)?.name ?? ''}:`
                    : 'Tap an on-court player above, then tap a bench player below to substitute.'}
                </div>
                {benchPlayers.length === 0 ? (
                  <div style={{ fontSize: 'var(--t-small)', color: 'var(--p-inv-muted)' }}>No bench players available.</div>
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

            <section className="stat-pad-section">
              <div style={{ fontSize: 'var(--t-label)', fontWeight: 500, color: 'var(--p-inv-muted)' }}>
                {selectedPlayer
                  ? `Recording for #${selectedPlayer.jersey_number ?? '—'} ${selectedPlayer.name}`
                  : 'Select an on-court player above'}
              </div>

              <div className="stat-grid-score">
                <button
                  type="button"
                  className="stat-tap-btn make"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg2_made')}
                >
                  +2 Make
                </button>
                <button
                  type="button"
                  className="stat-tap-btn make"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg3_made')}
                >
                  +3 Make
                </button>
                <button
                  type="button"
                  className="stat-tap-btn make"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('ft_made')}
                >
                  +1 FT
                </button>

                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg2_miss')}
                >
                  2 Miss
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('fg3_miss')}
                >
                  3 Miss
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('ft_miss')}
                >
                  FT Miss
                </button>
              </div>

              <div className="stat-grid-hustle">
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('oreb')}
                >
                  OReb
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('dreb')}
                >
                  DReb
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('ast')}
                >
                  Ast
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('stl')}
                >
                  Stl
                </button>
                <button
                  type="button"
                  className="stat-tap-btn"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('blk')}
                >
                  Blk
                </button>
                <button
                  type="button"
                  className="stat-tap-btn foul"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('tov')}
                >
                  Tov
                </button>
                <button
                  type="button"
                  className="stat-tap-btn foul"
                  disabled={!gameIsLive || !selectedPlayer || scorer.submitting}
                  onClick={() => void handleStatTap('foul')}
                >
                  Foul
                </button>
                <button
                  type="button"
                  className="stat-tap-btn timeout"
                  disabled={!gameIsLive || scorer.submitting}
                  onClick={() => void handleStatTap('timeout')}
                >
                  Timeout
                </button>
              </div>
            </section>

            <section className="arena-card" style={{ padding: 14 }}>
              <div className="arena-card-title" style={{ marginBottom: 8 }}>
                <span>Recent {team.name} log</span>
                <span>{scorer.teamEvents.filter((e) => !e.voided).length} events</span>
              </div>

              {scorer.teamEvents.length === 0 ? (
                <div style={{ fontSize: 'var(--t-small)', color: 'var(--p-inv-muted)', textAlign: 'center', padding: 12 }}>
                  Tap a player and stat above to begin recording.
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
                          gridTemplateColumns: '74px 1fr auto',
                          padding: '9px 2px',
                          borderColor: 'var(--p-inv-line)',
                          fontSize: 'var(--t-small)',
                        }}
                      >
                        <span className="event-clock-col" style={{ color: 'var(--p-inv-muted)' }}>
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
                          <span style={{ fontSize: 'var(--t-label)', color: 'var(--p-inv-muted)' }}>Voided</span>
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
