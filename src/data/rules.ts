import type { GameRules } from '../lib/api'
import type { EventType, StatEvent } from '../lib/stats'

/** Exact FIBA defaults matching games.rules column default in supabase/migrations/20261129000000_init.sql */
export const DEFAULT_FIBA_RULES: GameRules = {
  periods: 4,
  period_ms: 600_000,
  ot_ms: 300_000,
  shot_ms: 24_000,
  shot_reset_ms: 14_000,
  foul_out: 5,
  team_foul_bonus: 4,
  timeouts_first_half: 2,
  timeouts_second_half: 3,
  timeouts_ot: 1,
  ot_fouls_carry_over: true,
}

export const RULE_PRESETS: Record<string, { label: string; rules: GameRules }> = {
  fiba: {
    label: 'FIBA Official (4×10m · 24s/14s · 5 PF)',
    rules: DEFAULT_FIBA_RULES,
  },
  nba: {
    label: 'Pro / 12-Min (4×12m · 24s/14s · 6 PF)',
    rules: {
      periods: 4,
      period_ms: 720_000,
      ot_ms: 300_000,
      shot_ms: 24_000,
      shot_reset_ms: 14_000,
      foul_out: 6,
      team_foul_bonus: 5,
      timeouts_first_half: 3,
      timeouts_second_half: 4,
      timeouts_ot: 2,
      ot_fouls_carry_over: false,
    },
  },
  rec: {
    label: 'Club / Rec (4×8m · 24s/14s · 5 PF)',
    rules: {
      periods: 4,
      period_ms: 480_000,
      ot_ms: 240_000,
      shot_ms: 24_000,
      shot_reset_ms: 14_000,
      foul_out: 5,
      team_foul_bonus: 4,
      timeouts_first_half: 2,
      timeouts_second_half: 2,
      timeouts_ot: 1,
      ot_fouls_carry_over: true,
    },
  },
}

/** FIBA team timeout: 1 minute, with a warning signal when 50 seconds have passed. */
export const TIMEOUT_MS = 60_000
export const TIMEOUT_WARNING_MS = 10_000 // remaining time at the 50-second warning

export function normalizeRules(partial?: Partial<GameRules> | null): GameRules {
  return { ...DEFAULT_FIBA_RULES, ...(partial ?? {}) }
}

export function formatPeriod(period: number, regulationPeriods = 4): string {
  if (period <= regulationPeriods) return `Q${period}`
  const ot = period - regulationPeriods
  return ot === 1 ? 'OT' : `OT${ot}`
}

export function periodDurationMs(period: number, rules: GameRules): number {
  return period <= rules.periods ? rules.period_ms : rules.ot_ms
}

/** Total timeouts allowed for the current segment (1st half, 2nd half, or current OT period). */
export function timeoutsAllowance(period: number, rules: GameRules): number {
  const halfBoundary = Math.ceil(rules.periods / 2)
  if (period <= halfBoundary) return rules.timeouts_first_half
  if (period <= rules.periods) return rules.timeouts_second_half
  return rules.timeouts_ot
}

/** Count timeouts already consumed in the current half or current OT period. */
export function timeoutsUsedInSegment(
  timeoutsByPeriod: Record<number, number>,
  period: number,
  rules: GameRules,
): number {
  const halfBoundary = Math.ceil(rules.periods / 2)
  if (period <= halfBoundary) {
    let sum = 0
    for (let p = 1; p <= halfBoundary; p++) sum += timeoutsByPeriod[p] ?? 0
    return sum
  }
  if (period <= rules.periods) {
    let sum = 0
    for (let p = halfBoundary + 1; p <= rules.periods; p++) sum += timeoutsByPeriod[p] ?? 0
    return sum
  }
  return timeoutsByPeriod[period] ?? 0
}

export function timeoutsRemaining(
  timeoutsByPeriod: Record<number, number>,
  period: number,
  rules: GameRules,
): number {
  return Math.max(0, timeoutsAllowance(period, rules) - timeoutsUsedInSegment(timeoutsByPeriod, period, rules))
}

/** Team fouls that count toward the bonus now. FIBA overtime continues the last quarter's count. */
export function teamFouls(foulsByPeriod: Record<number, number>, period: number, rules: GameRules): number {
  let sum = 0
  const from = period > rules.periods && rules.ot_fouls_carry_over ? rules.periods : period
  for (let p = from; p <= period; p++) sum += foulsByPeriod[p] ?? 0
  return sum
}

export function isTeamInBonus(foulsInPeriod: number, rules: GameRules): boolean {
  return foulsInPeriod >= rules.team_foul_bonus
}

export function formatPct(val: number | null): string {
  if (val === null || Number.isNaN(val)) return '—'
  return `${(val * 100).toFixed(1)}%`
}

/** Seconds on court as m:ss, like a box score's MIN. */
export function formatMinutes(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

export function formatPlusMinus(val: number): string {
  if (val > 0) return `+${val}`
  return String(val)
}

// short: the uppercase label on scorer buttons; tag: the sentence-case label in play-by-play feeds.
export const EVENT_LABELS: Record<EventType, { short: string; tag: string; verb: string; category: 'score' | 'miss' | 'stat' | 'foul' | 'timeout' }> = {
  fg2_made: { short: '2PT MAKE', tag: '2PT make', verb: 'made a 2-point field goal', category: 'score' },
  fg2_miss: { short: '2PT MISS', tag: '2PT miss', verb: 'missed a 2-point shot', category: 'miss' },
  fg3_made: { short: '3PT MAKE', tag: '3PT make', verb: 'drained a 3-pointer', category: 'score' },
  fg3_miss: { short: '3PT MISS', tag: '3PT miss', verb: 'missed a 3-point shot', category: 'miss' },
  ft_made: { short: 'FT MAKE', tag: 'FT make', verb: 'made a free throw', category: 'score' },
  ft_miss: { short: 'FT MISS', tag: 'FT miss', verb: 'missed a free throw', category: 'miss' },
  oreb: { short: 'OREB', tag: 'Off. rebound', verb: 'grabbed an offensive rebound', category: 'stat' },
  dreb: { short: 'DREB', tag: 'Def. rebound', verb: 'secured a defensive rebound', category: 'stat' },
  ast: { short: 'AST', tag: 'Assist', verb: 'recorded an assist', category: 'stat' },
  stl: { short: 'STL', tag: 'Steal', verb: 'came up with a steal', category: 'stat' },
  blk: { short: 'BLK', tag: 'Block', verb: 'blocked a shot', category: 'stat' },
  tov: { short: 'TOV', tag: 'Turnover', verb: 'committed a turnover', category: 'foul' },
  foul: { short: 'FOUL', tag: 'Foul', verb: 'committed a personal foul', category: 'foul' },
  timeout: { short: 'TIMEOUT', tag: 'Timeout', verb: 'called a team timeout', category: 'timeout' },
}

export function periodPointsMatrix(events: StatEvent[], maxPeriod: number): { home: Record<number, number>; away: Record<number, number>; periods: number[] } {
  const home: Record<number, number> = {}
  const away: Record<number, number> = {}
  let highest = maxPeriod
  for (const e of events) {
    if (e.voided) continue
    if (e.period > highest) highest = e.period
    const pts = e.type === 'fg2_made' ? 2 : e.type === 'fg3_made' ? 3 : e.type === 'ft_made' ? 1 : 0
    if (pts === 0) continue
    const bucket = e.side === 'home' ? home : away
    bucket[e.period] = (bucket[e.period] ?? 0) + pts
  }
  const periods = Array.from({ length: highest }, (_, i) => i + 1)
  return { home, away, periods }
}
