// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { GameDetailPage } from './GameDetailPage'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))
afterEach(cleanup)

test('the box score lists every game and switches to the one picked', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.signOutOrganizer()
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/games/${SEED_IDS.games.live}`]}>
        <Routes>
          <Route path="/games/:id" element={<GameDetailPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )

  await screen.findByRole('heading', { level: 1, name: 'Ravens' })
  const picker = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Box score for game' })
  await screen.findByRole('option', { name: /Harbor Falcons vs Northside Wolves · Upcoming/ })
  expect(picker.value).toBe(SEED_IDS.games.live)
  expect(screen.getAllByRole('option')).toHaveLength(3)
  expect(screen.getAllByText('Hornets').length).toBeGreaterThan(0)

  fireEvent.change(picker, { target: { value: SEED_IDS.games.final } })

  // Ravens host both games; the away side changes from Hornets to Harbor Falcons.
  expect((await screen.findAllByText('Harbor Falcons')).length).toBeGreaterThan(0)
  expect(screen.queryByText('Hornets')).toBeNull()
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Box score for game' }).value).toBe(SEED_IDS.games.final)
})

test('the box score shows minutes right after the player', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/games/${SEED_IDS.games.final}`]}>
        <Routes>
          <Route path="/games/:id" element={<GameDetailPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
  const [minHeader] = await screen.findAllByRole('columnheader', { name: 'MIN' })
  const table = minHeader.closest('table')!
  const minCol = within(table).getAllByRole('columnheader').indexOf(minHeader)
  expect(minCol).toBe(1) // right after the player
  const mins = within(table).getAllByRole('row').slice(1)
    .map((row) => within(row).queryAllByRole('cell')[minCol]?.textContent)
    .filter((t): t is string => Boolean(t && /^\d+:\d\d$/.test(t)))
  // A final game runs every period out, so the players who got in share its whole length.
  expect(mins.some((t) => t !== '0:00')).toBe(true)
})
