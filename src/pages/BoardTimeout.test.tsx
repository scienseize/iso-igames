// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import type { ClockBroadcast } from '../data/types'
import { DataSourceProvider } from '../state/DataContext'
import { BoardPage } from './BoardPage'

afterEach(cleanup)

test('the board swaps the game clock for the timeout countdown while one runs', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/board/${SEED_IDS.games.live}`]}>
        <Routes>
          <Route path="/board/:gameId" element={<BoardPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
  expect(await screen.findByLabelText('Game clock')).toBeTruthy()

  // The console's broadcast (stand-in for the organizer console on the same game channel).
  const consoleChannel = store.joinGame(SEED_IDS.games.live, {})
  const base: ClockBroadcast = {
    game: { remainingMs: 258_000, running: false }, shot: { remainingMs: 17_000, running: false },
    period: 3, possession: 'home',
  }
  act(() => consoleChannel.sendClock({ ...base, timeout: { side: 'away', clock: { remainingMs: 42_000, running: true } } }))
  const panel = screen.getByLabelText('Timeout Hornets')
  expect(panel.textContent).toContain('TIMEOUT · HORNETS')
  expect(panel.textContent).toContain('0:42')
  expect(screen.queryByLabelText('Game clock')).toBeNull()

  act(() => consoleChannel.sendClock({ ...base, timeout: null }))
  expect(screen.getByLabelText('Game clock').textContent).toContain('4:18')
  consoleChannel.leave()
})
