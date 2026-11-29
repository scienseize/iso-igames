// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { BoardPage } from './BoardPage'

afterEach(cleanup)

test('renders the 4-panel scoreboard with clock, teams, period, possession arrows, and 5 foul dots', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })

  const { container } = render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/board/${SEED_IDS.games.live}`]}>
        <Routes>
          <Route path="/board/:gameId" element={<BoardPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )

  expect(await screen.findByRole('heading', { name: 'Ravens' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Hornets' })).toBeTruthy()
  expect(screen.getByLabelText('Game clock')).toBeTruthy()
  expect(screen.getByText('PERIOD')).toBeTruthy()
  expect(screen.getByLabelText('Ravens score')).toBeTruthy()
  expect(screen.getByLabelText('Hornets score')).toBeTruthy()
  expect(screen.getByLabelText(/Ravens possession/)).toBeTruthy()
  expect(screen.getByLabelText(/Hornets possession/)).toBeTruthy()
  expect(screen.getByLabelText(/Ravens team fouls:/)).toBeTruthy()
  expect(screen.getByLabelText(/Hornets team fouls:/)).toBeTruthy()

  const homeDots = container.querySelectorAll('.board-team-panel--home .board-foul-circle')
  const awayDots = container.querySelectorAll('.board-team-panel--away .board-foul-circle')
  expect(homeDots).toHaveLength(5)
  expect(awayDots).toHaveLength(5)
  expect(container.querySelector('.has-3digit-score')).toBeNull()
})
