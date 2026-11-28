import { useMemo, useState } from 'react'
import { EVENT_LABELS, formatPeriod } from '../data/rules'
import type { GameEventRow, GameWithTeams, RosterPlayer } from '../data/types'
import { formatGameClock } from '../lib/clock'

export function EventFeed({
  game,
  roster,
  events,
  dark = false,
  canVoid = false,
  onVoid,
  maxItems,
}: {
  game: GameWithTeams
  roster: RosterPlayer[]
  events: GameEventRow[]
  dark?: boolean
  canVoid?: boolean
  onVoid?: (eventId: string) => void
  maxItems?: number
}) {
  const [periodFilter, setPeriodFilter] = useState<'all' | number>('all')
  const [showVoided, setShowVoided] = useState(false)

  const playerMap = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster])
  const periods = useMemo(() => {
    const set = new Set<number>(events.map((e) => e.period))
    return Array.from(set).sort((a, b) => a - b)
  }, [events])

  const filtered = useMemo(() => {
    const list = events
      .filter((e) => (showVoided ? true : !e.voided))
      .filter((e) => (periodFilter === 'all' ? true : e.period === periodFilter))
      .slice()
      .reverse()
    return maxItems ? list.slice(0, maxItems) : list
  }, [events, periodFilter, showVoided, maxItems])

  return (
    <section className={dark ? 'arena-card' : 'panel'}>
      <div
        className={dark ? 'arena-card-title' : 'panel-header'}
        style={dark ? { marginBottom: 10 } : undefined}
      >
        <span style={dark ? undefined : { fontWeight: 700, fontSize: '1rem' }}>Play-by-Play</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {periods.length > 1 && (
            <select
              aria-label="Filter period"
              className="select"
              value={String(periodFilter)}
              onChange={(e) => setPeriodFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              style={{
                width: 'auto',
                padding: '4px 8px',
                fontSize: '0.78rem',
                background: dark ? 'var(--arena-panel-2)' : undefined,
                borderColor: dark ? 'var(--arena-border-strong)' : undefined,
                color: dark ? 'var(--arena-ink)' : undefined,
              }}
            >
              <option value="all">All periods</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {formatPeriod(p, game.rules.periods)}
                </option>
              ))}
            </select>
          )}
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: '0.75rem',
              fontWeight: 600,
              color: dark ? 'var(--arena-ink-muted)' : 'var(--ink-muted)',
              cursor: 'pointer',
              textTransform: 'none',
              letterSpacing: 0,
            }}
          >
            <input
              type="checkbox"
              checked={showVoided}
              onChange={(e) => setShowVoided(e.target.checked)}
            />
            Show voided
          </label>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            fontSize: '0.88rem',
            color: dark ? 'var(--arena-ink-muted)' : 'var(--ink-muted)',
          }}
        >
          No events recorded yet.
        </div>
      ) : (
        <ul className="event-feed-list">
          {filtered.map((ev) => {
            const meta = EVENT_LABELS[ev.type]
            const team = ev.side === 'home' ? game.home_team : game.away_team
            const player = ev.player_id ? playerMap.get(ev.player_id) : null

            return (
              <li
                key={ev.id}
                className={`event-feed-item${ev.voided ? ' voided' : ''}`}
                style={
                  dark
                    ? { borderColor: 'var(--arena-border)', padding: '9px 4px' }
                    : undefined
                }
              >
                <span className="event-clock-col" style={dark ? { color: 'var(--arena-ink-muted)' } : undefined}>
                  {formatPeriod(ev.period, game.rules.periods)} {formatGameClock(ev.clock_ms)}
                </span>

                <div>
                  <span className={`event-tag ${meta.category}`}>{meta.short}</span>
                  <span
                    className="team-swatch"
                    style={{
                      backgroundColor: team.color,
                      display: 'inline-block',
                      marginRight: 6,
                      verticalAlign: 'middle',
                    }}
                  />
                  <strong>
                    {player
                      ? `#${player.jersey_number ?? '—'} ${player.name}`
                      : team.name}
                  </strong>{' '}
                  <span style={{ color: dark ? 'var(--arena-ink-secondary)' : 'var(--ink-secondary)' }}>
                    {meta.verb}
                  </span>
                </div>

                <div>
                  {canVoid && !ev.voided && onVoid && (
                    <button
                      type="button"
                      className={dark ? 'btn btn-sm btn-arena' : 'btn btn-sm btn-danger-outline'}
                      onClick={() => onVoid(ev.id)}
                    >
                      Void
                    </button>
                  )}
                  {ev.voided && (
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                      VOIDED
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
