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
  const [showAll, setShowAll] = useState(false)

  const playerMap = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster])
  const periods = useMemo(() => {
    const set = new Set<number>(events.map((e) => e.period))
    return Array.from(set).sort((a, b) => a - b)
  }, [events])

  const matching = useMemo(
    () =>
      events
        .filter((e) => (showVoided ? true : !e.voided))
        .filter((e) => (periodFilter === 'all' ? true : e.period === periodFilter))
        .slice()
        .reverse(),
    [events, periodFilter, showVoided],
  )
  const filtered = maxItems && !showAll ? matching.slice(0, maxItems) : matching

  return (
    <section className={dark ? 'arena-card' : 'panel'}>
      <div
        className={dark ? 'arena-card-title' : 'panel-header'}
        style={dark ? { marginBottom: 12 } : undefined}
      >
        <span style={dark ? undefined : { fontWeight: 500, fontSize: 'var(--t-h3)' }}>Play-by-play</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          {periods.length > 1 && (
            <select
              aria-label="Filter period"
              className="select"
              value={String(periodFilter)}
              onChange={(e) => setPeriodFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              style={{
                width: 'auto',
                minHeight: 34,
                padding: '0 10px',
                fontSize: 'var(--t-label)',
                background: dark ? 'var(--p-inv-raised)' : undefined,
                borderColor: dark ? 'var(--p-inv-line-strong)' : undefined,
                color: dark ? 'var(--p-inv-ink)' : undefined,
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
              gap: 6,
              fontSize: 'var(--t-label)',
              fontWeight: 500,
              color: dark ? 'var(--p-inv-muted)' : 'var(--p-muted)',
              cursor: 'pointer',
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
            fontSize: 'var(--t-small)',
            color: dark ? 'var(--p-inv-muted)' : 'var(--p-muted)',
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
                    ? { borderColor: 'var(--p-inv-line)', padding: '10px 4px' }
                    : undefined
                }
              >
                <span className="event-clock-col" style={dark ? { color: 'var(--p-inv-muted)' } : undefined}>
                  {formatPeriod(ev.period, game.rules.periods)} {formatGameClock(ev.clock_ms)}
                </span>

                <div>
                  <span className={`event-tag event-tag--quiet ${meta.category}`}>{meta.tag}</span>
                  <span
                    className="team-swatch"
                    style={{
                      backgroundColor: team.color,
                      display: 'inline-block',
                      height: 12,
                      marginRight: 8,
                      verticalAlign: 'middle',
                    }}
                  />
                  <strong style={{ fontWeight: 600 }}>
                    {player ? `#${player.jersey_number ?? '—'} ${player.name}` : team.name}
                  </strong>{' '}
                  <span style={{ color: dark ? 'var(--p-inv-secondary)' : 'var(--p-muted)' }}>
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
                    <span style={{ fontSize: 'var(--t-label)', fontWeight: 500, color: dark ? 'var(--p-inv-muted)' : 'var(--p-muted)' }}>
                      Voided
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {maxItems && matching.length > maxItems && (
        <button
          type="button"
          className={dark ? 'btn btn-sm btn-arena' : 'btn btn-sm btn-secondary'}
          onClick={() => setShowAll((all) => !all)}
        >
          {showAll ? `Show last ${maxItems}` : `Show all ${matching.length}`}
        </button>
      )}
    </section>
  )
}
