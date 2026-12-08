// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import type { Side } from '../data/types'
import { DataSourceProvider } from './DataContext'
import { useScorerSession } from './hooks'
import { useOutbox } from './outbox'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
})

async function mountScorer(side: Side = 'home') {
  const source = new MockGameStore({ enableBroadcastChannel: false })
  const gameId = SEED_IDS.games.live
  const bundle = await source.getGameBundle(gameId)
  if (!bundle) throw new Error('Missing seeded live game')
  const { game, roster, events } = bundle
  const setScorerLineup = vi.spyOn(source, 'setScorerLineup')
  const recordEvent = vi.spyOn(source, 'recordEvent')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DataSourceProvider source={source}>{children}</DataSourceProvider>
  )
  const { result } = renderHook(
    () => useScorerSession(gameId, side, roster, events, game.on_court_home, game.on_court_away, useOutbox(gameId, side)),
    { wrapper },
  )
  return { result, source, game, setScorerLineup, recordEvent }
}

test('a lineup change is saved for the other phone, but only after the PIN is verified', async () => {
  const { result, source, game, setScorerLineup } = await mountScorer()
  const [first, ...rest] = game.on_court_home

  act(() => result.current.toggleOnCourt(first))
  expect(setScorerLineup).not.toHaveBeenCalled()

  await act(() => result.current.unlockWithPin('2401'))
  await waitFor(() => expect(setScorerLineup).toHaveBeenCalledWith(game.id, 'home', '2401', rest))
  const saved = await source.getGameBundle(game.id)
  expect(saved?.game.on_court_home).toEqual(rest)
  expect(saved?.game.on_court_away).toEqual(game.on_court_away)

  // Putting the player back saves the new lineup too, appended at the end.
  act(() => result.current.toggleOnCourt(first))
  await waitFor(() => expect(setScorerLineup).toHaveBeenCalledTimes(2))
  expect(setScorerLineup).toHaveBeenLastCalledWith(game.id, 'home', '2401', [...rest, first])
})

test("a stat carries only this phone's lineup; the other side comes from the saved game", async () => {
  const { result, source, game, recordEvent } = await mountScorer()
  await act(() => result.current.unlockWithPin('2401'))

  // The away phone saved a new lineup the home phone never saw.
  const awayFour = game.on_court_away.slice(1)
  await source.setScorerLineup(game.id, 'away', '2402', awayFour)

  const shooter = game.on_court_home[0]
  let id: string | null = null
  await act(async () => {
    id = result.current.submitStat('fg2_made', shooter, 3, 200_000, { x: 0, y: 3 })
  })
  expect(recordEvent).toHaveBeenCalledWith(game.id, 'home', '2401', expect.not.objectContaining({ on_court_away: expect.anything() }))
  const event = (await source.getGameBundle(game.id))?.events.find((e) => e.id === id)
  expect(event).toMatchObject({ on_court_home: game.on_court_home, on_court_away: awayFour, shot_x: 0, shot_y: 3 })
})

test('an away scorer can save an empty lineup and submit a stat at zero on the clock', async () => {
  const { result, game, setScorerLineup, recordEvent } = await mountScorer('away')

  await act(() => result.current.unlockWithPin(' 2402 '))
  await act(async () => {
    for (const id of game.on_court_away) result.current.toggleOnCourt(id)
  })
  expect(setScorerLineup).toHaveBeenCalledExactlyOnceWith(game.id, 'away', '2402', [])

  await act(async () => void result.current.submitStat('timeout', null, 4, 0))
  expect(recordEvent).toHaveBeenCalledExactlyOnceWith(game.id, 'away', '2402', {
    id: expect.any(String), type: 'timeout', player_id: null, period: 4, clock_ms: 0, on_court_away: [],
  })
})

test('a rejected lineup save locks the scorer until they enter a valid PIN', async () => {
  const { result, source, game, setScorerLineup } = await mountScorer()
  const [first, ...rest] = game.on_court_home
  await act(() => result.current.unlockWithPin('2401'))
  const verify = vi.spyOn(source, 'verifyScorerPin').mockResolvedValueOnce({ ok: false, reason: 'expired' })
  setScorerLineup.mockResolvedValueOnce(null)

  await act(async () => { result.current.toggleOnCourt(first) })
  expect(result.current.pinVerified).toBe(false)
  expect(result.current.pinError).toContain('PIN rejected while saving the lineup')

  await act(() => result.current.unlockWithPin('2401'))
  expect(verify).toHaveBeenCalledTimes(2)
  expect(result.current.pinVerified).toBe(true)
  expect(result.current.pinError).toBeNull()
  expect(setScorerLineup).toHaveBeenLastCalledWith(game.id, 'home', '2401', rest)
})

test('a reloaded scorer keeps an explicitly empty saved lineup instead of picking five', async () => {
  const source = new MockGameStore({ enableBroadcastChannel: false })
  const gameId = SEED_IDS.games.live
  await source.setScorerLineup(gameId, 'away', '2402', [])
  const bundle = await source.getGameBundle(gameId)
  if (!bundle) throw new Error('Missing seeded live game')
  const { game, roster, events } = bundle
  expect(game.on_court_away).toEqual([])
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DataSourceProvider source={source}>{children}</DataSourceProvider>
  )
  const { result } = renderHook(
    () => useScorerSession(gameId, 'away', roster, events, game.on_court_home, game.on_court_away, useOutbox(gameId, 'away')),
    { wrapper },
  )
  expect(result.current.onCourtSide).toEqual([])
})
