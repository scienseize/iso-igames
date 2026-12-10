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

test('renders team-specific jersey banners for Pythons, Stallions, and default fallback teams', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const pythons = await store.createTeam({ name: 'Pythons', color: '#462B7C' })
  const stallions = await store.createTeam({ name: 'Stallions', color: '#ffffff' })
  const pythonPlayer = await store.createPlayer({ name: 'John Michael Ramos', jersey_number: 1, team_id: pythons.id })
  const stallionPlayer = await store.createPlayer({ name: 'Pablo Viriña', jersey_number: 7, team_id: stallions.id })
  const defaultPlayer = (await store.listPlayersWithCareer()).find((p) => p.team?.name === 'Ravens')!

  await renderPlayer(store, pythonPlayer.id)
  const pyHero = document.querySelector('.player-profile-hero')!
  expect(pyHero.getAttribute('data-banner-theme')).toBe('pythons')
  expect(pyHero.querySelector('.player-banner-art')?.getAttribute('src')).toBe('/banners/python-scales.webp')
  expect(pyHero.querySelector('.player-banner-bignum')?.textContent).toBe('1')
  expect(pyHero.querySelector('.player-banner-wordmark')).toBeNull()
  expect(pyHero.querySelector('.player-banner-kicker')).toBeNull()
  cleanup()

  await renderPlayer(store, stallionPlayer.id)
  const stHero = document.querySelector('.player-profile-hero')!
  expect(stHero.getAttribute('data-banner-theme')).toBe('stallions')
  expect(stHero.querySelector('.player-banner-art')).toBeNull()
  expect(stHero.querySelector('.player-banner-bignum')?.textContent).toBe('7')
  expect(stHero.querySelector('.player-banner-wordmark')).toBeNull()
  expect(stHero.querySelector('.player-banner-kicker')).toBeNull()
  expect(stHero.querySelector('.player-banner-trim-top')).toBeNull()
  expect(stHero.querySelector('.player-banner-rail')).toBeNull()
  expect(stHero.querySelector('.player-banner-hem-bar')).toBeNull()
  cleanup()

  await renderPlayer(store, defaultPlayer.id)
  const defHero = document.querySelector('.player-profile-hero')!
  expect(defHero.getAttribute('data-banner-theme')).toBe('default')
  expect(defHero.querySelector('.player-banner-art')).toBeNull()
})
