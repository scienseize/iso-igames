// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { BoardPage } from './BoardPage'

afterEach(cleanup)

function renderBoard(store: MockGameStore, gameId: string = SEED_IDS.games.live) {
  return render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/board/${gameId}`]}>
        <Routes>
          <Route path="/board/:gameId" element={<BoardPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
}

test('renders the 4-panel scoreboard with clock, teams, period, header possession arrows, fouls, and timeouts', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const { container } = renderBoard(store)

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

test('caps the lit foul circles, resets fouls each period, and restores a voided timeout', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const game = await store.createGame({
    home_team_id: SEED_IDS.teams.ravens, away_team_id: SEED_IDS.teams.hornets, status: 'live', period: 2,
  })
  const playerId = game.on_court_home[0]
  for (let count = 0; count < 6; count++) {
    await store.recordOrganizerEvent(game.id, 'home', { type: 'foul', player_id: playerId, period: 2 })
  }
  await store.recordOrganizerEvent(game.id, 'home', { type: 'timeout', period: 1 })
  const secondTimeout = await store.recordOrganizerEvent(game.id, 'home', { type: 'timeout', period: 2 })
  renderBoard(store, game.id)

  const fouls = await screen.findByLabelText('Ravens team fouls: 6 of 5')
  expect(fouls.querySelectorAll('.board-foul-circle.lit.penalty')).toHaveLength(5)
  const timeouts = screen.getByLabelText('Ravens timeouts remaining: 0 of 2')
  expect(timeouts.querySelectorAll('.board-timeout-pill.lit')).toHaveLength(0)
  expect(screen.getByLabelText('Hornets timeouts remaining: 2 of 2').querySelectorAll('.board-timeout-pill.lit')).toHaveLength(2)

  await act(async () => { await store.voidOrganizerEvent(secondTimeout.id) })
  expect(screen.getByLabelText('Ravens timeouts remaining: 1 of 2').querySelectorAll('.board-timeout-pill.lit')).toHaveLength(1)

  await act(async () => { await store.updateGame(game.id, { period: 3 }) })
  expect(screen.getByLabelText('Ravens team fouls: 0 of 5').querySelectorAll('.board-foul-circle.lit')).toHaveLength(0)
  expect(screen.getByLabelText('Ravens timeouts remaining: 3 of 3')).toBeTruthy()
})

test('updates possession, the urgent clock, and overtime allowance from clock broadcasts', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const game = await store.createGame({
    home_team_id: SEED_IDS.teams.ravens, away_team_id: SEED_IDS.teams.hornets, status: 'live', period: 5,
    possession: 'home', clock_ms: 11_000,
  })
  await store.recordOrganizerEvent(game.id, 'away', { type: 'timeout', period: 5 })
  renderBoard(store, game.id)
  expect(await screen.findByLabelText('Ravens possession active')).toBeTruthy()
  expect(screen.getByLabelText('Hornets possession inactive')).toBeTruthy()
  expect(screen.getByLabelText('Hornets timeouts remaining: 0 of 1')).toBeTruthy()
  expect(screen.getByLabelText('Game clock').classList.contains('urgent')).toBe(false)

  const console = store.joinGame(game.id, {})
  const snapshot = {
    game: { remainingMs: 10_000, running: false },
    shot: { remainingMs: 9_000, running: false },
    period: 6,
  }
  try {
    act(() => console.sendClock({ ...snapshot, possession: 'away' }))
    expect(screen.getByLabelText('Period OT2')).toBeTruthy()
    expect(screen.getByLabelText('Ravens possession inactive')).toBeTruthy()
    expect(screen.getByLabelText('Hornets possession active')).toBeTruthy()
    expect(screen.getByLabelText('Hornets timeouts remaining: 1 of 1')).toBeTruthy()
    expect(screen.getByLabelText('Game clock').classList.contains('urgent')).toBe(true)

    act(() => console.sendClock({ ...snapshot, possession: null }))
    expect(screen.getByLabelText('Ravens possession inactive')).toBeTruthy()
    expect(screen.getByLabelText('Hornets possession inactive')).toBeTruthy()
  } finally {
    console.leave()
  }
})
