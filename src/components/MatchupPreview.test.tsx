// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { GamesPage } from '../pages/GamesPage'
import { DataSourceProvider } from '../state/DataContext'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))

beforeAll(() => {
  // jsdom has no modal dialog support.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(cleanup)

async function openPreview(store: MockGameStore) {
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/?game=${SEED_IDS.games.scheduled}`]}>
        <GamesPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Preview matchup' }))
  return within(screen.getByRole('dialog', { name: 'Matchup preview' }))
}

test('Preview matchup opens both teams’ form and rosters, and closes', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const past = (await store.getGameBundle(SEED_IDS.games.final))!.game // the Falcons' only finished game, away
  const { roster } = (await store.getGameBundle(SEED_IDS.games.scheduled))!
  const dialog = await openPreview(store)

  const ppg = within(dialog.getByRole('row', { name: /^\S+ Points per game/ })).getAllByRole('cell')
  expect(ppg.map((c) => c.textContent)).toEqual([past.away_points.toFixed(1), '—']) // the Wolves haven't played
  for (const [side, team] of [['home', 'Harbor Falcons'], ['away', 'Northside Wolves']] as const) {
    const table = within(await dialog.findByRole('table', { name: `${team} roster` }))
    expect(table.getAllByRole('link').map((a) => a.textContent).sort())
      .toEqual(roster.filter((p) => p.side === side).map((p) => p.name).sort())
  }

  fireEvent.click(dialog.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Matchup preview' })).toBeNull())
})

test('before anyone has played, it shows the rosters without empty stats', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.deleteGame(SEED_IDS.games.final)
  await store.deleteGame(SEED_IDS.games.live)
  const dialog = await openPreview(store)

  expect(dialog.getByText('This is the first game for both teams.')).toBeTruthy()
  expect(dialog.queryByRole('table', { name: 'Team comparison' })).toBeNull()
  expect(await dialog.findByRole('table', { name: 'Harbor Falcons roster' })).toBeTruthy()
  expect(dialog.queryByRole('columnheader', { name: 'PPG' })).toBeNull()
})
