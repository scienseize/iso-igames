// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { isFieldGoalType } from '../data/courtSvg'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import type { GameEventRow } from '../data/types'
import { DataSourceProvider } from '../state/DataContext'
import { GamesPage } from '../pages/GamesPage'
import { LiveGameDashboard } from './LiveGameDashboard'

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

function renderWithStore(store: MockGameStore, view: ReactNode) {
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter>{view}</MemoryRouter>
    </DataSourceProvider>,
  )
}

async function openDashboard() {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.signOutOrganizer()
  const bundle = (await store.getGameBundle(SEED_IDS.games.live))!
  renderWithStore(store, <GamesPage />)
  const watchLive = await screen.findByRole('button', { name: 'Watch live' })
  expect(document.querySelectorAll('a[href^="/board/"]')).toHaveLength(0) // no board button on the home page
  fireEvent.click(watchLive)
  const dialog = screen.getByRole('dialog', { name: 'Live game dashboard' })
  await within(dialog).findByRole('table', { name: 'Team stats' })
  return { dialog: within(dialog), events: bundle.events, game: bundle.game, store }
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
  // The footer links to the full box score, not the big-screen board.
  expect(dialog.getByRole('link', { name: 'Full box score →' }).getAttribute('href')).toBe(`/games/${SEED_IDS.games.live}`)
  expect(document.querySelectorAll('.live-dash a[href^="/board/"]')).toHaveLength(0)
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

test('team shooting percentages use total makes and attempts and omit a rate for zero attempts', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const game = await store.createGame({
    home_team_id: SEED_IDS.teams.ravens, away_team_id: SEED_IDS.teams.hornets, status: 'live',
  })
  const [first, second] = game.on_court_home
  renderWithStore(store, <LiveGameDashboard gameId={game.id} onClose={vi.fn()} />)
  const stats = within(await screen.findByRole('table', { name: 'Team stats' }))
  const fieldGoals = () => within(stats.getByRole('row', { name: /Field goals/ })).getAllByRole('cell')
    .map((cell) => cell.textContent)
  expect(fieldGoals()).toEqual(['—', '0-0', '0-0', '—'])

  await act(async () => {
    await store.recordOrganizerEvent(game.id, 'home', { type: 'fg2_made', player_id: first, shot_x: 0, shot_y: 3 })
    await store.recordOrganizerEvent(game.id, 'home', { type: 'fg2_miss', player_id: second, shot_x: 0, shot_y: 3 })
    await store.recordOrganizerEvent(game.id, 'home', { type: 'fg2_miss', player_id: second, shot_x: 1, shot_y: 3 })
  })
  expect(fieldGoals()).toEqual(['33.3%', '1-3', '0-0', '—'])
})

test('the open dashboard picks up overtime clock updates, scoring, and undo', async () => {
  const { dialog, store, game } = await openDashboard()
  const console = store.joinGame(game.id, {})
  try {
    act(() => console.sendClock({
      game: { remainingMs: 8_000, running: false }, shot: { remainingMs: 4_000, running: false },
      period: 6, possession: 'home',
    }))
    expect(dialog.getByText('OT2 · 8.0')).toBeTruthy()
    const lineScore = within(dialog.getByRole('table', { name: 'Score by period' }))
    expect(lineScore.getByRole('columnheader', { name: 'OT2' })).toBeTruthy()
    const homeCells = () => within(lineScore.getByRole('row', { name: /^RAV/ })).getAllByRole('cell')
    expect(homeCells().at(-2)?.textContent).toBe('0')

    const shotId = await act(() => store.recordEvent(game.id, 'home', '2401', {
      type: 'fg2_made', player_id: game.on_court_home[0], period: 6, shot_x: 0, shot_y: 3,
    }))
    expect(shotId).toEqual(expect.any(String))
    expect(homeCells().slice(-2).map((cell) => cell.textContent)).toEqual(['2', String(game.home_points + 2)])

    fireEvent.click(dialog.getByRole('tab', { name: 'Shot Chart' }))
    fireEvent.click(dialog.getByRole('button', { name: 'OT2' }))
    const court = dialog.getByRole('img', { name: 'FIBA half-court shot chart' })
    expect(court.querySelectorAll('.shot-mark')).toHaveLength(1)
    await act(async () => { await store.voidEvent(shotId!, '2401') })
    expect(court.querySelectorAll('.shot-mark')).toHaveLength(0)
    expect(homeCells().slice(-2).map((cell) => cell.textContent)).toEqual(['0', String(game.home_points)])
  } finally {
    console.leave()
  }
})

test('a finished game has no Watch live action on the home page', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.updateGame(SEED_IDS.games.live, { status: 'final' })
  await store.signOutOrganizer()
  renderWithStore(store, <GamesPage />)

  expect(await screen.findByRole('link', { name: /Read game recap/ })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Watch live' })).toBeNull()
})
