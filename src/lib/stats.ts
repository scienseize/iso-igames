// Client-side box score from the event log, so the scoreboard updates instantly.
// Must match the SQL views in supabase/migrations (player_game_stats, team_period_stats).
import type { Database } from './database.types'

type EventRow = Database['public']['Tables']['game_events']['Row']
export type Side = Database['public']['Enums']['side']
export type EventType = Database['public']['Enums']['event_type']
export type StatEvent = Pick<
  EventRow,
  'id' | 'side' | 'player_id' | 'type' | 'period' | 'clock_ms' | 'created_at' | 'voided' | 'on_court_home' | 'on_court_away'
>
export type RosterEntry = { player_id: string; side: Side }

const POINTS: Partial<Record<EventType, number>> = { fg2_made: 2, fg3_made: 3, ft_made: 1 }
export const pointsOf = (t: EventType) => POINTS[t] ?? 0

const COUNTS = {
  fgm: ['fg2_made', 'fg3_made'],
  fga: ['fg2_made', 'fg2_miss', 'fg3_made', 'fg3_miss'],
  fg3m: ['fg3_made'],
  fg3a: ['fg3_made', 'fg3_miss'],
  ftm: ['ft_made'],
  fta: ['ft_made', 'ft_miss'],
  oreb: ['oreb'],
  dreb: ['dreb'],
  ast: ['ast'],
  stl: ['stl'],
  blk: ['blk'],
  tov: ['tov'],
  pf: ['foul'],
} satisfies Record<string, EventType[]>

type CountKey = keyof typeof COUNTS
export type Line = Record<CountKey | 'points' | 'reb' | 'plus_minus' | 'sec_played', number> & {
  side: Side
  /** On court for, or credited with, at least one event. False for a player who never got in. */
  played: boolean
  fg_pct: number | null
  fg3_pct: number | null
  ft_pct: number | null
}

/** What minutes need from the game: which periods are over, and how long each one is. */
export type GameClockInfo = {
  status: Database['public']['Enums']['game_status']
  period: number
  rules: { periods: number; period_ms: number; ot_ms: number }
}

/**
 * Game-clock time each event's lineups were on court. Within a period the stretch since the
 * previous event (or the period start) belongs to the lineups at this event, since subs come at
 * the dead ball before it; once a period is over, the time after its last event goes to that
 * event's lineups. Same ordering and rounding as the minutes CTE in player_game_stats.
 */
function courtStretches(events: StatEvent[], game: GameClockInfo) {
  const byPeriod = new Map<number, StatEvent[]>()
  for (const e of events) {
    if (e.voided) continue
    const list = byPeriod.get(e.period)
    if (list) list.push(e)
    else byPeriod.set(e.period, [e])
  }
  const out: { ms: number; e: StatEvent }[] = []
  for (const [period, list] of byPeriod) {
    // Milliseconds, then id, like the view's date_trunc('milliseconds', created_at), id.
    list.sort((a, b) => b.clock_ms - a.clock_ms || Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    let prev = period <= game.rules.periods ? game.rules.period_ms : game.rules.ot_ms
    const over = game.status === 'final' || period < game.period
    list.forEach((e, i) => {
      const tail = over && i === list.length - 1 ? Math.max(0, e.clock_ms) : 0
      out.push({ ms: Math.max(0, prev - e.clock_ms) + tail, e })
      prev = e.clock_ms
    })
  }
  return out
}

/** Rounded to 3 places like the SQL view; null when there were no attempts. */
const pct = (made: number, att: number) => (att === 0 ? null : Math.round((made / att) * 1000) / 1000)

/** Pass the game to get minutes (sec_played); without it they stay 0. */
export function boxScore(events: StatEvent[], roster: RosterEntry[], game?: GameClockInfo): Map<string, Line> {
  const lines = new Map<string, Line>()
  for (const r of roster) {
    const zero = Object.fromEntries(Object.keys(COUNTS).map((k) => [k, 0])) as Record<CountKey, number>
    lines.set(r.player_id, { ...zero, side: r.side, played: false, points: 0, reb: 0, plus_minus: 0, sec_played: 0, fg_pct: null, fg3_pct: null, ft_pct: null })
  }
  for (const e of events) {
    if (e.voided) continue
    const pts = pointsOf(e.type)
    const line = e.player_id ? lines.get(e.player_id) : undefined
    if (line) {
      line.played = true
      line.points += pts
      for (const k of Object.keys(COUNTS) as CountKey[]) if ((COUNTS[k] as EventType[]).includes(e.type)) line[k]++
    }
    for (const [id, l] of lines) {
      if (!(l.side === 'home' ? e.on_court_home : e.on_court_away).includes(id)) continue
      l.played = true
      l.plus_minus += l.side === e.side ? pts : -pts
    }
  }
  const msPlayed = new Map<string, number>()
  if (game) {
    for (const { ms, e } of courtStretches(events, game)) {
      for (const [id, l] of lines) {
        if ((l.side === 'home' ? e.on_court_home : e.on_court_away).includes(id)) msPlayed.set(id, (msPlayed.get(id) ?? 0) + ms)
      }
    }
  }
  for (const [id, l] of lines) {
    l.sec_played = Math.floor((msPlayed.get(id) ?? 0) / 1000)
    l.reb = l.oreb + l.dreb
    l.fg_pct = pct(l.fgm, l.fga)
    l.fg3_pct = pct(l.fg3m, l.fg3a)
    l.ft_pct = pct(l.ftm, l.fta)
  }
  return lines
}

export type TeamStats = { points: number; fouls: Record<number, number>; timeouts: Record<number, number> }

/** Score, team fouls per period (for the bonus) and timeouts used per period. */
export function teamStats(events: StatEvent[]): Record<Side, TeamStats> {
  const out: Record<Side, TeamStats> = {
    home: { points: 0, fouls: {}, timeouts: {} },
    away: { points: 0, fouls: {}, timeouts: {} },
  }
  for (const e of events) {
    if (e.voided) continue
    const t = out[e.side]
    t.points += pointsOf(e.type)
    if (e.type === 'foul') t.fouls[e.period] = (t.fouls[e.period] ?? 0) + 1
    if (e.type === 'timeout') t.timeouts[e.period] = (t.timeouts[e.period] ?? 0) + 1
  }
  return out
}
