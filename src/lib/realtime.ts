// One realtime channel per game: `game:<id>`.
//  - postgres_changes on game_events: new stats and voids (UPDATE), for everyone.
//  - broadcast "clock": the console's clock state ~every 250ms (not persisted).
import type { ClockSnapshot } from './clock'
import type { Database } from './database.types'
import type { Side } from './stats'
import { supabase } from './supabase'

export type EventRow = Database['public']['Tables']['game_events']['Row']
export type ClockBroadcast = { game: ClockSnapshot; shot: ClockSnapshot; period: number; possession: Side | null }

/** Join a game's channel. Upsert events by id (voids arrive as updates). The console uses sendClock. */
export function joinGame(
  gameId: string,
  handlers: { onEvent?: (e: EventRow) => void; onClock?: (c: ClockBroadcast) => void } = {},
) {
  const ch = supabase
    .channel(`game:${gameId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_events', filter: `game_id=eq.${gameId}` }, (p) => {
      if (p.new && 'id' in p.new) handlers.onEvent?.(p.new as EventRow)
    })
    .on('broadcast', { event: 'clock' }, ({ payload }) => handlers.onClock?.(payload as ClockBroadcast))
    .subscribe()
  return {
    sendClock: (c: ClockBroadcast) => void ch.send({ type: 'broadcast', event: 'clock', payload: c }),
    leave: () => void supabase.removeChannel(ch),
  }
}
