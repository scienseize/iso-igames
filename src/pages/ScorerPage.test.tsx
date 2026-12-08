// @vitest-environment jsdom
// Renders the real ScorerPage so the test covers its wiring (useGame -> useScorerSession), not
// just the session hook with hand-picked arrays.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { ScorerPage } from './ScorerPage'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
})

async function renderScorer(prepare?: (store: MockGameStore) => Promise<unknown>) {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await prepare?.(store)
  const gameId = SEED_IDS.games.live
  sessionStorage.setItem(`ballgame_scorer_pin:${gameId}:away`, '2402') // auto-unlocks like a reload
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/score/${gameId}/away`]}>
        <Routes>
          <Route path="/score/:gameId/:side" element={<ScorerPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
  return store
}

test('a reloaded scorer page keeps an explicitly empty saved lineup', async () => {
  // Events in the seed still have five away players on court; the saved lineup is now empty.
  await renderScorer((store) => store.setScorerLineup(SEED_IDS.games.live, 'away', '2402', []))
  expect(await screen.findByText(/\(0\/5 on court\)/)).toBeTruthy()
})

test('a reloaded scorer page shows the saved lineup, not the last event snapshot', async () => {
  let saved: string[] = []
  await renderScorer(async (store) => {
    const bundle = await store.getGameBundle(SEED_IDS.games.live)
    saved = bundle!.game.on_court_away.slice(0, 3)
    await store.setScorerLineup(SEED_IDS.games.live, 'away', '2402', saved)
  })
  expect(await screen.findByText(/\(3\/5 on court\)/)).toBeTruthy()
})

test('switching mobile sheets closes the previous one and clears the selected substitution', async () => {
  await renderScorer()
  const sub = await screen.findByRole('button', { name: 'Sub' })
  const log = screen.getByRole('button', { name: 'Log' })
  const tape = screen.getByRole('complementary', { name: 'Team event tape and undo' })
  const roster = within(screen.getByRole('region', { name: 'Active on-court players' }))
  const [firstPlayer] = roster.getAllByRole('button', { pressed: true })

  fireEvent.click(sub)
  fireEvent.click(firstPlayer)
  expect(roster.getByText(/Sub in for/)).toBeTruthy()

  fireEvent.click(log)
  expect(roster.queryByRole('button', { name: 'Done' })).toBeNull()
  expect(tape.classList.contains('is-open')).toBe(true)
  fireEvent.click(within(tape).getByRole('button', { name: 'Close' }))
  expect(tape.classList.contains('is-open')).toBe(false)

  fireEvent.click(log)
  fireEvent.click(sub)
  expect(tape.classList.contains('is-open')).toBe(false)
  expect(roster.getByText(/Tap on-court player above/)).toBeTruthy()
  fireEvent.click(roster.getByRole('button', { name: 'Done' }))
  expect(roster.queryByText(/Tap on-court player above/)).toBeNull()
})

test('the court overlay logs a located shot and inline undo voids it with the tape closed', async () => {
  const store = await renderScorer()
  const gameId = SEED_IDS.games.live
  const before = await store.getGameBundle(gameId)
  const beforeIds = new Set(before?.events.map((event) => event.id))
  const court = await screen.findByRole('button', { name: /half-court shot location picker/i })
  vi.spyOn(court, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 480, 450))

  fireEvent.click(court, { clientX: 240, clientY: 165 })
  fireEvent.click(screen.getByRole('button', { name: /\+3 MAKE/ }))

  const undo = await screen.findByRole('button', { name: 'Undo 3PT' })
  const tape = screen.getByRole('complementary', { name: 'Team event tape and undo' })
  expect(tape.classList.contains('is-open')).toBe(false)
  const newShot = async () => (await store.getGameBundle(gameId))?.events.find((event) => !beforeIds.has(event.id))
  expect(await newShot()).toMatchObject({ type: 'fg3_made', shot_x: 0, shot_y: 9, voided: false })

  fireEvent.click(undo)
  await waitFor(async () => expect(await newShot()).toMatchObject({ voided: true }))
  expect(screen.queryByRole('button', { name: 'Undo 3PT' })).toBeNull()
})
