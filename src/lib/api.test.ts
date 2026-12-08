import { expectTypeOf, test } from 'vitest'
import type { GameRules, RecordEventInput } from './api'
import type { Database } from './database.types'

type PublicSchema = Database['public']
type GameInsert = PublicSchema['Tables']['games']['Insert']
type EventInsert = PublicSchema['Tables']['game_events']['Insert']
type RecordEventArgs = PublicSchema['Functions']['record_event']['Args']

test('game rules match the FIBA fields and can be written as JSON', () => {
  expectTypeOf<GameRules>().toEqualTypeOf<{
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
    ot_fouls_carry_over: boolean
  }>()
  expectTypeOf<GameRules>().toExtend<NonNullable<GameInsert['rules']>>()
})

test('scorer payloads use schema event types and allow database defaults', () => {
  expectTypeOf<RecordEventInput>().toEqualTypeOf<{
    id?: string
    type: EventInsert['type']
    player_id?: string | null
    period?: number
    clock_ms?: number
    on_court_home?: string[]
    on_court_away?: string[]
    shot_x?: number
    shot_y?: number
  }>()
  expectTypeOf<RecordEventInput>().toExtend<RecordEventArgs['p_event']>()
})
