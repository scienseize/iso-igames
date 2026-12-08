// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import type { GameEventRow } from '../data/types'
import { useOutbox, type OutboxEntry } from './outbox'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const stat = (id: string): OutboxEntry => ({
  kind: 'stat',
  event: { id, type: 'ft_made', player_id: 'p', period: 1, clock_ms: 1 },
  row: {
    id, game_id: 'g', side: 'home', type: 'ft_made', player_id: 'p', period: 1, clock_ms: 1, on_court_home: [],
    on_court_away: [], shot_x: null, shot_y: null, voided: false, created_at: '',
  } as GameEventRow,
})
const lineup = (...playerIds: string[]): OutboxEntry => ({ kind: 'lineup', playerIds })

test('unsent entries survive a reload, and an undo hides its stat', () => {
  const first = renderHook(() => useOutbox('g', 'home'))
  act(() => first.result.current.add(stat('a')))
  act(() => first.result.current.add({ kind: 'undo', eventId: 'a' }))
  first.unmount()

  const { result } = renderHook(() => useOutbox('g', 'home'))
  expect(result.current.queued.map((e) => e.kind)).toEqual(['stat', 'undo'])
  expect(result.current.overlay([])).toMatchObject([{ id: 'a', voided: true }])
  expect(renderHook(() => useOutbox('g', 'away')).result.current.queued).toEqual([])
})

test('a confirmed stat counts once, before and after the server copy arrives', () => {
  const { result } = renderHook(() => useOutbox('g', 'home'))
  const entry = stat('a')
  act(() => result.current.add(entry))
  act(() => result.current.confirm(entry))
  expect(result.current.queued).toEqual([])
  expect(result.current.overlay([])).toHaveLength(1)
  expect(result.current.overlay([(entry as { row: GameEventRow }).row])).toHaveLength(1)
})

test('a new lineup replaces a waiting one, but not the entry being sent', () => {
  const { result } = renderHook(() => useOutbox('g', 'home'))
  for (const ids of ['a', 'b', 'c']) act(() => result.current.add(lineup(ids)))
  expect(result.current.queued).toEqual([lineup('a'), lineup('c')])
})
