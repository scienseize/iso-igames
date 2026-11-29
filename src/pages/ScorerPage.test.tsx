// @vitest-environment jsdom
// Renders the real ScorerPage so the test covers its wiring (useGame -> useScorerSession), not
// just the session hook with hand-picked arrays.
import { cleanup, render, screen } from '@testing-library/react'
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
})

async function renderScorer(prepare: (store: MockGameStore) => Promise<unknown>) {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await prepare(store)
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
