// One realtime channel per game: `game:<id>`.
//  - postgres_changes on game_events: new stats and voids (UPDATE), for everyone.
//  - postgres_changes on games (UPDATE): status, saved clock, lineups.
//  - broadcast "clock": the console's clock state, every 250ms while a clock runs and every second
//    otherwise, until the game is final (not persisted).
// supabase.channel() returns the *same* channel for a repeated topic, and callbacks can't be
// added after subscribe(), so several components on one page share one channel here.
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { ClockSnapshot } from './clock'
import type { Database } from './database.types'
import type { Side } from './stats'
import { supabase } from './supabase'

export type EventRow = Database['public']['Tables']['game_events']['Row']
type GameRow = Database['public']['Tables']['games']['Row']
export type ClockBroadcast = {
  game: ClockSnapshot
  shot: ClockSnapshot
  period: number
  possession: Side | null
  /** A running team timeout (1 minute), shown on the board in place of the game clock. */
  timeout?: { side: Side; clock: ClockSnapshot } | null
  /** Which console sent this. Two open consoles use it to agree on one that runs the clock. */
  owner?: ClockOwner
}
export type ClockOwner = {
  id: string
  /** Goes up each time an operator presses "Take over"; the highest wins. */
  takeovers: number
  /** How long it has been in charge. A duration, so laptops with different clocks still agree. */
  ageMs: number
}
export type GameHandlers = {
  onEvent?: (e: EventRow) => void
  onGame?: (g: GameRow) => void
  onClock?: (c: ClockBroadcast) => void
}

const channels = new Map<string, { ch: RealtimeChannel; subs: Set<GameHandlers> }>()

/** Join a game's channel. Upsert events by id (voids arrive as updates). The console uses sendClock. */
export function joinGame(gameId: string, handlers: GameHandlers = {}) {
  let entry = channels.get(gameId)
  if (!entry) {
    const subs = new Set<GameHandlers>()
    const ch = supabase
      // Private: Realtime policies let anyone listen but only organizers broadcast the clock
      // (supabase/migrations/20261204000000_realtime_clock_authority.sql).
      .channel(`game:${gameId}`, { config: { private: true } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_events', filter: `game_id=eq.${gameId}` }, (p) => {
        if (p.new && 'id' in p.new) for (const h of subs) h.onEvent?.(p.new as EventRow)
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` }, (p) => {
        for (const h of subs) h.onGame?.(p.new as GameRow)
      })
      .on('broadcast', { event: 'clock' }, ({ payload }) => {
        for (const h of subs) h.onClock?.(payload as ClockBroadcast)
      })
      .subscribe()
    entry = { ch, subs }
    channels.set(gameId, entry)
  }
  const { ch, subs } = entry
  subs.add(handlers)
  return {
    sendClock: (c: ClockBroadcast) => void ch.send({ type: 'broadcast', event: 'clock', payload: c }),
    leave: () => {
      subs.delete(handlers)
      if (subs.size === 0) {
        channels.delete(gameId)
        void supabase.removeChannel(ch)
      }
    },
  }
}
