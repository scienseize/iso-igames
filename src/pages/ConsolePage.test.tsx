// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { ConsolePage } from './ConsolePage'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))
afterEach(() => {
  cleanup()
  localStorage.clear()
})

test('S runs and holds the shot clock on its own, but not while typing in a field', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.signInOrganizer('coach@league.org')
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/console/${SEED_IDS.games.live}`]}>
        <Routes>
          <Route path="/console/:gameId" element={<ConsolePage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
  // The console is heavy and can take over 1s to render while the whole suite runs in parallel.
  expect(await screen.findByRole('button', { name: 'Run shot [S]' }, { timeout: 5000 })).toBeTruthy()
  // The organizer's home is Admin, so the console's back arrow returns there, not to the box score.
  expect(screen.getByRole('link', { name: 'Back to admin' }).getAttribute('href')).toBe('/admin')

  fireEvent.keyDown(window, { key: 's' })
  expect(screen.getByRole('button', { name: 'Hold shot [S]' })).toBeTruthy()
  fireEvent.keyDown(window, { key: 'S' })
  expect(screen.getByRole('button', { name: 'Run shot [S]' })).toBeTruthy()

  const field = document.createElement('input')
  document.body.appendChild(field)
  fireEvent.keyDown(field, { key: 's' })
  expect(screen.getByRole('button', { name: 'Run shot [S]' })).toBeTruthy()
  field.remove()
})
