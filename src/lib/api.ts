// Shapes of the jsonb columns/args that database.types.ts can only type as Json.
// Keep in sync with supabase/migrations (games.rules default, record_event's p_event).
import type { EventType } from './stats'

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
}

/** p_event for record_event. period/clock_ms default to the game's last saved clock. */
export type RecordEventInput = {
  type: EventType
  player_id?: string | null // required unless type is 'timeout'
  period?: number
  clock_ms?: number
  on_court_home?: string[]
  on_court_away?: string[]
}
