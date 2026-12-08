import { useCallback, useEffect, useMemo, useState } from 'react'
import type { GameEventRow, RecordEventInput, Side } from '../data/types'

/** Something a scorer did that the server has to hear about. Safe to send more than once. */
export type OutboxEntry =
  | { kind: 'stat'; event: RecordEventInput & { id: string }; row: GameEventRow }
  | { kind: 'undo'; eventId: string }
  | { kind: 'lineup'; playerIds: string[] }

type State = { key: string; queued: OutboxEntry[]; sent: OutboxEntry[] }

function load(key: string): State {
  let queued: OutboxEntry[] = []
  try {
    queued = JSON.parse(localStorage.getItem(key) ?? '[]') as OutboxEntry[]
  } catch {
    // No storage: entries live only as long as the page.
  }
  return { key, queued, sent: [] }
}

function save({ key, queued }: State) {
  try {
    if (queued.length) localStorage.setItem(key, JSON.stringify(queued))
    else localStorage.removeItem(key)
  } catch {
    // As above.
  }
}

/**
 * A scorer phone's entries, in order, kept on the phone until the server has them: a slow or dropped
 * connection delays stats but never loses them. useScorerSession sends them.
 * ponytail: two tabs scoring the same side overwrite each other's stored copy; each still sends its own.
 */
export function useOutbox(gameId: string | undefined, side: Side) {
  const key = `ballgame_outbox:${gameId ?? ''}:${side}`
  const [stored, setState] = useState(() => load(key))
  let state = stored
  if (stored.key !== key) {
    state = load(key)
    setState(state)
  }

  useEffect(() => save(state), [state])

  const add = useCallback(
    (entry: OutboxEntry) =>
      setState((s) => ({
        ...s,
        // Only the latest lineup matters: each stat carries its own. The first entry stays, as it may
        // be on its way: a replacement sent alongside it could arrive first.
        queued: [...(entry.kind === 'lineup' ? s.queued.filter((e, i) => i === 0 || e.kind !== 'lineup') : s.queued), entry],
      })),
    [],
  )

  /** The server has it. It still shows from here until the server's own copy arrives. */
  const confirm = useCallback(
    (entry: OutboxEntry) =>
      setState((s) => ({ ...s, queued: s.queued.filter((e) => e !== entry), sent: entry.kind === 'lineup' ? s.sent : [...s.sent, entry] })),
    [],
  )

  /** The server refused it for good, so undoing it is moot too. */
  const drop = useCallback(
    (entry: OutboxEntry) =>
      setState((s) => ({
        ...s,
        queued: s.queued.filter(
          (e) => e !== entry && !(entry.kind === 'stat' && e.kind === 'undo' && e.eventId === entry.event.id),
        ),
      })),
    [],
  )

  const { queued, sent } = state
  const overlay = useMemo(() => {
    const entries = [...sent, ...queued]
    const rows = entries.flatMap((e) => (e.kind === 'stat' ? [e.row] : []))
    const undone = new Set(entries.flatMap((e) => (e.kind === 'undo' ? [e.eventId] : [])))
    return (events: GameEventRow[]): GameEventRow[] => {
      if (!rows.length && !undone.size) return events
      const known = new Set(events.map((e) => e.id))
      return [...events, ...rows.filter((r) => !known.has(r.id))].map((e) =>
        undone.has(e.id) && !e.voided ? { ...e, voided: true } : e,
      )
    }
  }, [queued, sent])

  return { queued, add, confirm, drop, overlay }
}

export type Outbox = ReturnType<typeof useOutbox>
