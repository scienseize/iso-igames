// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { BoardPage } from './BoardPage'

afterEach(cleanup)

test('renders the 4-panel scoreboard with clock, teams, period, header possession arrows, fouls, and timeouts', async () => {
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
  expect(screen.getAllByText('FOULS')).toHaveLength(2)
  expect(screen.getAllByText('TIMEOUTS')).toHaveLength(2)
  expect(screen.getByLabelText('Ravens score')).toBeTruthy()
  expect(screen.getByLabelText('Hornets score')).toBeTruthy()
  expect(screen.getByLabelText(/Ravens possession/)).toBeTruthy()
  expect(screen.getByLabelText(/Hornets possession/)).toBeTruthy()
  expect(screen.getByLabelText(/Ravens team fouls:/)).toBeTruthy()
  expect(screen.getByLabelText(/Hornets team fouls:/)).toBeTruthy()
  expect(screen.getByLabelText(/Ravens timeouts remaining:/)).toBeTruthy()
  expect(screen.getByLabelText(/Hornets timeouts remaining:/)).toBeTruthy()

  const homeDots = container.querySelectorAll('.board-team-panel--home .board-foul-circle')
  const awayDots = container.querySelectorAll('.board-team-panel--away .board-foul-circle')
  const homeToPills = container.querySelectorAll('.board-team-panel--home .board-timeout-pill')
  const awayToPills = container.querySelectorAll('.board-team-panel--away .board-timeout-pill')
  expect(homeDots).toHaveLength(5)
  expect(awayDots).toHaveLength(5)
  expect(homeToPills.length).toBeGreaterThan(0)
  expect(awayToPills.length).toBe(homeToPills.length)
  expect(container.querySelector('.board-team-header--home .board-poss-arrow')).toBeTruthy()
  expect(container.querySelector('.board-team-header--away .board-poss-arrow')).toBeTruthy()
  expect(container.querySelector('.has-3digit-score')).toBeNull()
})
