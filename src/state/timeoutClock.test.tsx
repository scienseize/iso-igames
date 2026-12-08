// @vitest-environment jsdom
// Team timeout countdown on the console: starts at 1:00 when a timeout is called, short signal at
// 50 seconds, buzzer and auto-end at 0, ends early on "End timeout" or when play resumes.
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { buzz } from '../lib/buzzer'
import { DataSourceProvider } from './DataContext'
import { useConsoleClocks } from './hooks'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(buzz).mockClear()
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

async function mountOrganizerConsole() {
  const source = new MockGameStore({ enableBroadcastChannel: false })
  await source.signInOrganizer('coach@league.org')
  const game = (await source.getGameBundle(SEED_IDS.games.live))!.game
  const sendClock = vi.fn()
  vi.spyOn(source, 'joinGame').mockReturnValue({ sendClock, leave: vi.fn() })
  const updateGame = vi.spyOn(source, 'updateGame').mockResolvedValue(game)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DataSourceProvider source={source}>{children}</DataSourceProvider>
  )
  const { result } = renderHook(() => useConsoleClocks(game.id, game), { wrapper })
  return { result, sendClock, updateGame }
}

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

test('a timeout stops play, counts down a minute with the 50-second signal, then ends itself', async () => {
  const { result, sendClock, updateGame } = await mountOrganizerConsole()
  act(() => result.current.startBoth())
  advance(1_000)

  act(() => result.current.startTimeout('away'))
  expect(result.current).toMatchObject({ gameRunning: false, shotRunning: false, timeoutSide: 'away', timeoutMs: 60_000 })
  expect(updateGame).toHaveBeenCalled() // the stopped game clock is saved
  expect(sendClock).toHaveBeenLastCalledWith(
    expect.objectContaining({ timeout: { side: 'away', clock: { remainingMs: 60_000, running: true } } }),
  )

  advance(49_000)
  expect(buzz).not.toHaveBeenCalled()
  advance(1_200) // past 50 seconds: one short signal
  expect(buzz).toHaveBeenCalledTimes(1)
  expect(buzz).toHaveBeenLastCalledWith(400, 190)

  advance(10_000) // past 1:00: full buzzer, timeout over, game clock still stopped
  expect(buzz).toHaveBeenCalledTimes(2)
  expect(buzz).toHaveBeenLastCalledWith(1500, 190)
  expect(result.current.timeoutSide).toBeNull()
  expect(result.current.gameRunning).toBe(false)
  expect(sendClock).toHaveBeenLastCalledWith(expect.objectContaining({ timeout: null }))
})

test('End timeout and resuming play both end the countdown early, with no buzzer', async () => {
  const { result } = await mountOrganizerConsole()

  act(() => result.current.startTimeout('home'))
  advance(20_000)
  expect(result.current.timeoutMs).toBeLessThanOrEqual(40_000)
  act(() => result.current.endTimeout())
  expect(result.current.timeoutSide).toBeNull()

  act(() => result.current.startTimeout('home'))
  advance(5_000)
  act(() => result.current.startBoth())
  expect(result.current.timeoutSide).toBeNull()
  expect(result.current.gameRunning).toBe(true)
  advance(60_000)
  expect(buzz).not.toHaveBeenCalledWith(400, 190)
})
