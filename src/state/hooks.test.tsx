// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from './DataContext'
import { useConsoleClocks } from './hooks'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

async function mountConsole(isOrganizer: boolean) {
  const source = new MockGameStore({ enableBroadcastChannel: false })
  if (!isOrganizer) {
    vi.spyOn(source, 'getOrganizerUser').mockReturnValue({
      id: 'spectator', email: 'spectator@example.com', isOrganizer: false,
    })
  }
  const gameId = SEED_IDS.games.live
  const bundle = await source.getGameBundle(gameId)
  if (!bundle) throw new Error('Missing seeded live game')
  const { game } = bundle
  const sendClock = vi.fn()
  const joinGame = vi.spyOn(source, 'joinGame').mockReturnValue({ sendClock, leave: vi.fn() })
  const updateGame = vi.spyOn(source, 'updateGame').mockResolvedValue(game)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DataSourceProvider source={source}>{children}</DataSourceProvider>
  )
  const { result } = renderHook(() => useConsoleClocks(game.id, game), { wrapper })
  return { result, source, game, joinGame, sendClock, updateGame }
}

function tick() {
  act(() => {
    vi.advanceTimersByTime(250)
  })
}

test('a read-only console runs locally without broadcasting or saving clocks', async () => {
  const { result, game, sendClock, updateGame } = await mountConsole(false)

  act(() => result.current.startBoth())
  expect(result.current.gameRunning).toBe(true)
  tick()
  expect(result.current.gameMs).toBeLessThan(game.clock_ms)

  act(() => result.current.stopBoth())
  expect(result.current.gameRunning).toBe(false)
  act(() => result.current.setPeriod(4))
  expect(result.current.period).toBe(4)
  tick()

  expect(sendClock).not.toHaveBeenCalled()
  expect(updateGame).not.toHaveBeenCalled()
})

test('an organizer broadcasts on commits and ticks, and saves on pause and period change', async () => {
  const { result, game, sendClock, updateGame } = await mountConsole(true)

  act(() => result.current.startBoth())
  expect(sendClock).toHaveBeenCalledOnce()
  expect(sendClock).toHaveBeenLastCalledWith(expect.objectContaining({
    game: { remainingMs: game.clock_ms, running: true },
  }))
  tick()
  expect(sendClock).toHaveBeenCalledTimes(2)
  expect(sendClock).toHaveBeenLastCalledWith(expect.objectContaining({
    game: { remainingMs: game.clock_ms - 250, running: true },
  }))
  expect(updateGame).not.toHaveBeenCalled()

  act(() => result.current.stopBoth())
  expect(sendClock).toHaveBeenCalledTimes(3)
  expect(sendClock).toHaveBeenLastCalledWith(expect.objectContaining({
    game: { remainingMs: game.clock_ms - 250, running: false },
  }))
  expect(updateGame).toHaveBeenNthCalledWith(1, game.id, expect.objectContaining({
    clock_ms: game.clock_ms - 250, shot_clock_ms: game.shot_clock_ms - 250, period: game.period,
  }))

  await act(async () => result.current.setPeriod(4)) // saves go out one at a time
  expect(sendClock).toHaveBeenCalledTimes(4)
  expect(sendClock).toHaveBeenLastCalledWith(expect.objectContaining({
    period: 4, game: { remainingMs: game.rules.period_ms, running: false },
  }))
  expect(updateGame).toHaveBeenNthCalledWith(2, game.id, expect.objectContaining({
    period: 4, clock_ms: game.rules.period_ms, shot_clock_ms: game.rules.shot_ms,
  }))
})

test('a mounted console stops and resumes publishing on organizer session changes', async () => {
  const { result, source, joinGame, sendClock, updateGame } = await mountConsole(true)
  act(() => result.current.startBoth())
  tick()
  expect(sendClock).toHaveBeenCalledTimes(2)

  await act(async () => { await source.signOutOrganizer() })
  tick()
  expect(result.current.gameRunning).toBe(true)
  expect(sendClock).toHaveBeenCalledTimes(2)
  expect(updateGame).not.toHaveBeenCalled()

  await act(async () => { await source.signInOrganizer('organizer@example.com') })
  tick()
  expect(sendClock).toHaveBeenCalledTimes(3)
  expect(joinGame).toHaveBeenCalledOnce()
  expect(updateGame).not.toHaveBeenCalled()
})
