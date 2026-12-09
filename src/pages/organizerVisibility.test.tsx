// @vitest-environment jsdom
// Two views: the public sees Games, Players and a game's Box score; organizers see Admin plus a
// game's Console, Board and Box score. Renders the real pages on the mock store.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { AdminPage } from './AdminPage'
import { ConsolePage } from './ConsolePage'
import { GameDetailPage } from './GameDetailPage'
import { GamesPage } from './GamesPage'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))
afterEach(cleanup)

const live = SEED_IDS.games.live

async function renderAt(path: string, organizer: boolean, prepare?: (store: MockGameStore) => Promise<unknown>) {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  if (organizer) await store.signInOrganizer('coach@league.org')
  else await store.signOutOrganizer()
  await prepare?.(store)
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<GamesPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/console/:gameId" element={<ConsolePage />} />
          <Route path="/games/:id" element={<GameDetailPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
  return store
}

/** Changes a game the way an organizer would, then leaves the store signed out again. */
async function asOrganizer(store: MockGameStore, change: () => Promise<unknown>) {
  await store.signInOrganizer('coach@league.org')
  await change()
  await store.signOutOrganizer()
}

const linkTo = (href: string) => document.querySelectorAll(`a[href="${href}"]`).length
/** The header's primary nav: link label -> href. */
const primaryNav = () =>
  Object.fromEntries(
    within(screen.getByRole('navigation', { name: 'Primary' }))
      .getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')]),
  )
const brandHref = () => document.querySelector('a.brand-mark')?.getAttribute('href')

test('the public header has Games, Players and the live Box score, plus Sign in', async () => {
  await renderAt(`/games/${live}`, false)
  await screen.findByText('← All games')
  expect(primaryNav()).toEqual({ Games: '/', Players: '/players', 'Box score': `/games/${live}` })
  expect(brandHref()).toBe('/')
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
})

test('an organizer header has Admin and the live game Console, Board and Box score, not Games or Players', async () => {
  await renderAt('/admin', true)
  await screen.findByRole('tablist')
  expect(primaryNav()).toEqual({
    Admin: '/admin',
    Console: `/console/${live}`,
    'Board ↗': `/board/${live}`,
    'Box score': `/games/${live}`,
  })
  expect(brandHref()).toBe('/admin')
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
})

test('with no live game, the guest Box score opens the latest finished game', async () => {
  await renderAt('/', false, (store) => asOrganizer(store, () => store.updateGame(live, { status: 'final' })))
  await screen.findAllByRole('heading', { level: 1 })
  // The live game just finished and is newer than the seed's other final game.
  expect(primaryNav()['Box score']).toBe(`/games/${live}`)
})

test('with nothing live, the guest Box score skips the scheduled game for the last result', async () => {
  await renderAt('/', false, (store) => asOrganizer(store, () => store.updateGame(live, { status: 'scheduled' })))
  await screen.findAllByRole('heading', { level: 1 })
  expect(primaryNav()['Box score']).toBe(`/games/${SEED_IDS.games.final}`)
})

test('with no live game, the organizer header points at the next scheduled game', async () => {
  const next = SEED_IDS.games.scheduled
  await renderAt('/admin', true, (store) => store.updateGame(live, { status: 'final' }))
  await screen.findByRole('tablist')
  expect(primaryNav()).toEqual({
    Admin: '/admin',
    Console: `/console/${next}`,
    'Board ↗': `/board/${next}`,
    'Box score': `/games/${next}`,
  })
})

test('with nothing live or scheduled, the organizer header points at the latest game', async () => {
  await renderAt('/admin', true, async (store) => {
    await store.updateGame(live, { status: 'final' })
    await store.updateGame(SEED_IDS.games.scheduled, { status: 'final' })
  })
  await screen.findByRole('tablist')
  const latest = within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('link', { name: 'Console' })
  // The scheduled game is the newest by date, so it is the latest once it is final.
  expect(latest.getAttribute('href')).toBe(`/console/${SEED_IDS.games.scheduled}`)
})

test('the home page updates board links as organizer access changes', async () => {
  const store = await renderAt('/', false)
  const header = within(screen.getByRole('banner'))
  const ledger = within(await screen.findByRole('region', { name: 'Full box score & play-by-play' }))
  expect(screen.getByRole('heading', { level: 1, name: /Ravens.*vs.*Hornets/ })).toBeTruthy()
  expect(linkTo(`/board/${live}`)).toBe(0)

  await act(async () => { await store.signInOrganizer('coach@league.org') })

  expect(header.getByRole('link', { name: 'Board ↗' }).getAttribute('href'))
    .toBe(`/board/${live}`)
  expect(ledger.getByRole('link', { name: 'Big-screen board' }).getAttribute('href')).toBe(`/board/${live}`)
  expect(linkTo(`/board/${live}`)).toBe(2) // The hero has no board link, even for an organizer.

  await act(async () => { await store.signOutOrganizer() })

  expect(linkTo(`/board/${live}`)).toBe(0)
  expect(screen.getByRole('button', { name: 'Watch live' })).toBeTruthy()
})

test('the public sees no organizer tools or big-screen board links on a game page', async () => {
  await renderAt(`/games/${live}`, false)
  expect(await screen.findByText('← All games')).toBeTruthy()
  expect(screen.queryByText('Big-screen board')).toBeNull()
  expect(linkTo(`/board/${live}`)).toBe(0)
  expect(screen.queryByText('Admin')).toBeNull()
  expect(screen.queryByText('Manage games')).toBeNull()
  expect(screen.queryByText('Open console')).toBeNull()
  expect(linkTo(`/console/${live}`)).toBe(0)
  expect(linkTo(`/score/${live}/home`) + linkTo(`/score/${live}/away`)).toBe(0)
  expect(screen.queryByText('Watch live')).toBeNull() // it lives on the home page, not the header
  expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/admin')
  expect(document.querySelector('.site-footer')).toBeNull()
})

test('an organizer sees Admin, the console and scorer links', async () => {
  await renderAt(`/games/${live}`, true)
  expect(await screen.findByText('Big-screen board')).toBeTruthy()
  expect(screen.getAllByText('Admin').length).toBeGreaterThan(0)
  expect(linkTo(`/console/${live}`)).toBeGreaterThan(0)
  expect(linkTo(`/score/${live}/home`)).toBeGreaterThan(0)
  expect(screen.queryByText('Organizer sign-in')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
})

test('the public box score keeps period controls and the court without telemetry copy', async () => {
  await renderAt(`/games/${live}`, false)
  fireEvent.click(await screen.findByRole('tab', { name: /^Shot chart/ }))
  expect(screen.getByRole('tablist', { name: 'Filter shot chart by period' })).toBeTruthy()
  expect(screen.getByRole('img', { name: 'FIBA half-court shot chart' })).toBeTruthy()
  expect(screen.queryByText(/shot_x \/ shot_y telemetry/i)).toBeNull()
})

test('signed out, /admin shows only the sign-in form', async () => {
  await renderAt('/admin', false)
  expect(await screen.findByRole('button', { name: 'Sign in as organizer' })).toBeTruthy()
  expect(screen.queryByRole('tablist')).toBeNull()
  expect(screen.queryByText(/Create team|Schedule game|Games \(/)).toBeNull()
})

test('an organizer gets the management tabs on /admin', async () => {
  await renderAt('/admin', true)
  expect(await screen.findByRole('tablist')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Sign in as organizer' })).toBeNull()
})

test('the console asks non-organizers to sign in instead of showing the desk', async () => {
  await renderAt(`/console/${live}`, false)
  expect(await screen.findByText('Organizer sign-in required')).toBeTruthy()
  expect(linkTo(`/board/${live}`)).toBe(0)
  expect(linkTo(`/games/${live}`)).toBe(1)
  expect(screen.queryByText('Game buzzer')).toBeNull()
})
