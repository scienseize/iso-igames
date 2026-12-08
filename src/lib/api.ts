// Shapes of the jsonb columns/args that database.types.ts can only type as Json.
// Keep in sync with supabase/migrations (games.rules default, record_event's p_event).
import type { EventType, Side } from './stats'
import { supabase } from './supabase'

/** games.rules. FIBA defaults live in the column default. */
export type GameRules = {
  periods: number
  period_ms: number
  ot_ms: number
  shot_ms: number
  shot_reset_ms: number
  foul_out: number
  team_foul_bonus: number
  timeouts_first_half: number
  timeouts_second_half: number
  timeouts_ot: number
  /** FIBA: overtime continues the last quarter's team fouls. Missing on games saved before this rule. */
  ot_fouls_carry_over: boolean
}

/** p_event for record_event. period/clock_ms default to the game's last saved clock. */
export type RecordEventInput = {
  /** Chosen by the sender so a retry can't record the stat twice. */
  id?: string
  type: EventType
  player_id?: string | null // required unless type is 'timeout'
  period?: number
  clock_ms?: number
  on_court_home?: string[]
  on_court_away?: string[]
  /** Metres on a half court (see court.ts). Required for fg2_* and fg3_*, rejected on other types. */
  shot_x?: number
  shot_y?: number
}

// Phone scorer RPCs. Each checks the PIN server-side; a rejected PIN (wrong,
// expired, or locked after 10 misses) comes back as null and throws PinRejected.

export class PinRejected extends Error {
  constructor() {
    super('PIN rejected')
  }
}

function unwrap<T>({ data, error }: { data: T | null; error: Error | null }): T {
  if (error) throw error
  if (data === null) throw new PinRejected()
  return data
}

/** Phone login: 'ok' | 'invalid' | 'locked' | 'expired' | 'missing'. A wrong PIN counts toward lockout. */
export const verifyPin = async (gameId: string, side: Side, pin: string) =>
  unwrap(await supabase.rpc('verify_scorer_pin', { p_game_id: gameId, p_side: side, p_pin: pin }))

/** Returns the new event id. Omit on_court_* to use the stored lineups. */
export const recordEvent = async (gameId: string, side: Side, pin: string, event: RecordEventInput) =>
  unwrap(await supabase.rpc('record_event', { p_game_id: gameId, p_side: side, p_pin: pin, p_event: event }))

export const voidEvent = async (eventId: string, pin: string) =>
  unwrap(await supabase.rpc('void_event', { p_event_id: eventId, p_pin: pin }))

/** Up to 5 players from this side's roster. */
export const setLineup = async (gameId: string, side: Side, pin: string, playerIds: string[]) =>
  unwrap(await supabase.rpc('set_lineup', { p_game_id: gameId, p_side: side, p_pin: pin, p_player_ids: playerIds }))
