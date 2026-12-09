// @vitest-environment jsdom
// Organizers edit scheduled games, teams and players from /admin, on the mock store.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { AdminPage } from './AdminPage'

const id = SEED_IDS.games.scheduled
const MATCHUP = 'Harbor Falcons vs Northside Wolves'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function renderAdmin() {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.signInOrganizer('coach@league.org')
  const before = (await store.getGameBundle(id))!
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter>
        <AdminPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )
  return { store, before, edit: await screen.findByRole('button', { name: `Edit ${MATCHUP}` }) }
}

const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
const side = (bundle: { roster: { id: string; side: string }[] }, s: string) =>
  bundle.roster.filter((p) => p.side === s).map((p) => p.id).sort()

test('only scheduled games can be edited or deleted', async () => {
  const { store } = await renderAdmin()
  const scheduled = (await store.listGames()).filter((g) => g.status === 'scheduled').length
  expect(screen.getAllByRole('button', { name: /^Edit .+ vs / })).toHaveLength(scheduled)
  expect(screen.getAllByRole('button', { name: /^Delete .+ vs / })).toHaveLength(scheduled)
})

test('editing the tip-off and rules resets the clock and keeps the rosters', async () => {
  const { store, before, edit } = await renderAdmin()
  fireEvent.click(edit)
  set('Scheduled tip-off', '2027-01-15T18:30')
  set('Period (min)', '7')
  save()
  await screen.findByText('Saved game changes.')

  const after = (await store.getGameBundle(id))!
  expect(after.game.scheduled_at).toBe(new Date('2027-01-15T18:30').toISOString())
  expect(after.game.rules.period_ms).toBe(420_000)
  expect(after.game.clock_ms).toBe(420_000)
  expect(after.roster).toEqual(before.roster)
  expect(screen.getByRole('button', { name: 'Create game' })).toBeTruthy()
})

test('swapping sides moves each roster and lineup with its team', async () => {
  const { store, before, edit } = await renderAdmin()
  fireEvent.click(edit)
  set('Home team', before.game.away_team_id)
  set('Away team', before.game.home_team_id)
  save()
  await screen.findByText('Saved game changes.')

  const after = (await store.getGameBundle(id))!
  expect(after.game.home_team_id).toBe(before.game.away_team_id)
  expect(side(after, 'home')).toEqual(side(before, 'away'))
  expect(side(after, 'away')).toEqual(side(before, 'home'))
  expect(after.game.on_court_home).toEqual(before.game.on_court_away)
})

test('a new team brings its own players, and a failed roster save puts the game back', async () => {
  const { store, before, edit } = await renderAdmin()
  const { game } = before
  const other = (await store.listTeams()).find((t) => t.id !== game.home_team_id && t.id !== game.away_team_id)!
  fireEvent.click(edit)
  set('Home team', other.id)

  vi.spyOn(store, 'replaceGameRosters').mockRejectedValueOnce(new Error('Network down.'))
  save()
  await screen.findByText('Network down.')
  expect((await store.getGameBundle(id))!).toEqual(before)

  save()
  await screen.findByText('Saved game changes.')
  const after = (await store.getGameBundle(id))!
  const squad = (await store.listPlayers()).filter((p) => p.team_id === other.id).map((p) => p.id)
  expect(side(after, 'home')).toEqual([...squad].sort())
  expect(after.game.on_court_home).toEqual(squad.slice(0, 5))
  expect(side(after, 'away')).toEqual(side(before, 'away'))
})

test('the roster editor lists only the two teams, with everyone ticked', async () => {
  const { store, before, edit } = await renderAdmin()
  const late = await act(() => store.createPlayer({ name: 'Late Signing', jersey_number: 99, team_id: before.game.home_team_id }))
  fireEvent.click(edit.parentElement!.querySelector('button')!) // Edit rosters, in the same row
  await screen.findByText(/Everyone on each team is included/)
  const boxes = screen.getAllByRole<HTMLInputElement>('checkbox')
  expect(boxes).toHaveLength(before.roster.length + 1)
  expect(boxes.every((b) => b.checked)).toBe(true)

  fireEvent.click(screen.getByRole('checkbox', { name: /Late Signing/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save rosters' }))
  await screen.findByText('Saved game rosters.')
  expect((await store.getGameBundle(id))!.roster.some((p) => p.id === late.id)).toBe(false)
})

test('deleting asks first', async () => {
  const { store } = await renderAdmin()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  const del = screen.getByRole('button', { name: `Delete ${MATCHUP}` })
  fireEvent.click(del)
  expect(await store.getGameBundle(id)).not.toBeNull()

  confirm.mockReturnValue(true)
  fireEvent.click(del)
  await screen.findByText(`Deleted ${MATCHUP}.`)
  expect(await store.getGameBundle(id)).toBeNull()
  await waitFor(() => expect(screen.queryByRole('button', { name: `Delete ${MATCHUP}` })).toBeNull())
})

test('a game that starts while its form is open is left alone', async () => {
  const { store, edit } = await renderAdmin()
  fireEvent.click(edit)
  await act(async () => { await store.updateGame(id, { status: 'live', clock_ms: 500_000 }) })
  set('Period (min)', '7')
  save()
  await screen.findByText(/already started/)
  expect((await store.getGameBundle(id))!.game.clock_ms).toBe(500_000)
})

test('a team and a player can be renamed in place', async () => {
  const { store } = await renderAdmin()
  const [team] = await store.listTeams()
  fireEvent.click(screen.getByRole('tab', { name: /^Teams/ }))
  fireEvent.click(await screen.findByRole('button', { name: `Edit ${team.name}` }))
  set('Team name', 'Metro Comets')
  save()
  await screen.findByText('Saved team "Metro Comets".')
  expect((await store.listTeams()).find((t) => t.id === team.id)).toEqual({ ...team, name: 'Metro Comets' })

  const player = (await store.listPlayers()).find((p) => p.team_id === team.id)!
  fireEvent.click(screen.getByRole('tab', { name: /^Players/ }))
  fireEvent.click(await screen.findByRole('button', { name: `Edit ${player.name}` }))
  set('Full name', 'Jordan Mercer-Cruz')
  save()
  await screen.findByText('Saved player "Jordan Mercer-Cruz".')
  expect((await store.listPlayers()).find((p) => p.id === player.id)).toEqual({ ...player, name: 'Jordan Mercer-Cruz' })
  expect(screen.getByRole('button', { name: 'Add player' })).toBeTruthy()
})

test('organizer sees all season awards automatically from final games', async () => {
  await renderAdmin()
  fireEvent.click(screen.getByRole('tab', { name: 'Season awards' }))
  await screen.findByRole('table', { name: 'Scoring Champion' })
  for (const name of ['MVP', 'Defensive Player', 'Mythical Five', 'Most Efficient', 'Playmaker of the Season', 'Rebounding King']) {
    expect(screen.getByRole('heading', { name })).toBeTruthy()
  }
  expect(screen.queryByRole('checkbox')).toBeNull()
})

test('signed out, the form signs in with a password or emails a link', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.signOutOrganizer()
  Object.defineProperty(store, 'mode', { value: 'supabase' }) // the mock's own form has no password
  const signIn = vi.spyOn(store, 'signInOrganizer')
    .mockRejectedValueOnce(new Error('Invalid login credentials'))
    .mockResolvedValue(null as never)
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter>
        <AdminPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )
  set('Organizer email', 'coach@league.org')
  set('Password', 'secret')
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  await screen.findByText('Invalid login credentials')
  expect(signIn).toHaveBeenLastCalledWith('coach@league.org', 'secret')

  fireEvent.click(screen.getByRole('button', { name: 'Email me a link instead' }))
  await screen.findByText('Check coach@league.org for a sign-in link.')
  expect(signIn).toHaveBeenLastCalledWith('coach@league.org', undefined)
})
