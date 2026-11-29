// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { isFieldGoalType } from '../data/courtSvg'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import type { GameEventRow } from '../data/types'
import { DataSourceProvider } from '../state/DataContext'
import { GamesPage } from '../pages/GamesPage'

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

const isShot = (e: GameEventRow) => !e.voided && (isFieldGoalType(e.type) || e.type === 'ft_made' || e.type === 'ft_miss')

async function openDashboard() {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.signOutOrganizer()
  const bundle = (await store.getGameBundle(SEED_IDS.games.live))!
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter>
        <GamesPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Watch live' }))
  const dialog = screen.getByRole('dialog', { name: 'Live game dashboard' })
  await within(dialog).findByRole('table', { name: 'Team stats' })
  return { dialog: within(dialog), events: bundle.events }
}

test('Watch live on the home page opens team stats that add up from the event log', async () => {
  const { dialog, events } = await openDashboard()
  const live = events.filter((e) => !e.voided && e.side === 'home')
  const fga = live.filter((e) => isFieldGoalType(e.type)).length
  const fgm = live.filter((e) => e.type === 'fg2_made' || e.type === 'fg3_made').length
  const row = dialog.getByRole('row', { name: /Field goals/ })
  expect(within(row).getByText(`${fgm}-${fga}`)).toBeTruthy()
  expect(dialog.getByRole('table', { name: 'Score by period' })).toBeTruthy()
  expect(dialog.getByText(/Q3 · /)).toBeTruthy() // the seeded live game is in the 3rd quarter
})

test('the shot chart filters by quarter and by team', async () => {
  const { dialog, events } = await openDashboard()
  fireEvent.click(dialog.getByRole('tab', { name: 'Shot Chart' }))
  const marks = () => document.querySelectorAll('.live-dash .shot-mark').length

  await waitFor(() => expect(marks()).toBe(events.filter(isShot).length))
  fireEvent.click(dialog.getByRole('button', { name: 'Q1' }))
  expect(marks()).toBe(events.filter((e) => isShot(e) && e.period === 1).length)

  const home = dialog.getByRole('group', { name: 'Filter shot map by team' })
  fireEvent.click(within(home).getAllByRole('button')[1]) // home team
  expect(marks()).toBe(events.filter((e) => isShot(e) && e.period === 1 && e.side === 'home').length)
  expect(marks()).toBeGreaterThan(0)
})

test('closing the dashboard removes it', async () => {
  const { dialog } = await openDashboard()
  fireEvent.click(dialog.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Live game dashboard' })).toBeNull())
})
