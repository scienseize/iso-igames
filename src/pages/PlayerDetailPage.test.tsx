// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { DataSourceProvider } from '../state/DataContext'
import { PlayerDetailPage } from './PlayerDetailPage'

afterEach(cleanup)

async function renderPlayer(store: MockGameStore, id: string) {
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/players/${id}`]}>
        <Routes>
          <Route path="/players/:id" element={<PlayerDetailPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
  return screen.findByRole('region', { name: 'Shot chart' })
}

test("a player's page charts all their field goals, matching their career attempts", async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const player = (await store.listPlayersWithCareer()).find((p) => p.career.games === 2 && (p.career.fga ?? 0) > 0)!
  const chart = await renderPlayer(store, player.id)
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(player.career.fga!)
})

test('a player with no shots gets an empty chart', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const player = (await store.listPlayersWithCareer()).find((p) => p.career.games === 0)!
  const chart = await renderPlayer(store, player.id)
  expect(within(chart).getByText('No shots recorded yet')).toBeTruthy()
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(0)
})
