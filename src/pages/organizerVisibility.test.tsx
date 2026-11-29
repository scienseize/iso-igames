// @vitest-environment jsdom
// Organizer tools (Admin, Manage games, console and scorer links, the console itself) are not
// shown to the public; the board stays public. Renders the real pages on the mock store.
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { AdminPage } from './AdminPage'
import { ConsolePage } from './ConsolePage'
import { GameDetailPage } from './GameDetailPage'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))
afterEach(cleanup)

const live = SEED_IDS.games.live

async function renderAt(path: string, organizer: boolean) {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  if (organizer) await store.signInOrganizer('coach@league.org')
  else await store.signOutOrganizer()
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/console/:gameId" element={<ConsolePage />} />
          <Route path="/games/:id" element={<GameDetailPage />} />
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  )
}

const linkTo = (href: string) => document.querySelectorAll(`a[href="${href}"]`).length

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
  // Sign-in is in the header (desktop and mobile) and the footer.
  expect(screen.getAllByRole('link', { name: 'Sign in' })).toHaveLength(2)
  expect(screen.getByText('Organizer sign-in')).toBeTruthy()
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
