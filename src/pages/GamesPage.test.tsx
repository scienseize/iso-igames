// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { GamesPage } from './GamesPage'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('renders the intro curtain immediately on frame 0 before data resolves so no empty skeleton flashes', async () => {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))

  const store = new MockGameStore({ enableBroadcastChannel: false })
  let resolveGames!: (value: Awaited<ReturnType<MockGameStore['listGames']>>) => void
  const pendingGames = new Promise<Awaited<ReturnType<MockGameStore['listGames']>>>((res) => {
    resolveGames = res
  })
  const realGames = await store.listGames()
  vi.spyOn(store, 'listGames').mockReturnValue(pendingGames)

  const { container } = render(
    <DataSourceProvider source={store}>
      <MemoryRouter>
        <GamesPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )

  // Frame 0 while loading: curtain is already covering the viewport, no skeleton blocks shown.
  expect(screen.getByRole('status', { name: 'Opening game progression' })).toBeTruthy()
  expect(container.querySelector('.skeleton')).toBeNull()
  expect(container.querySelector('.story-hero-watermark')).toBeNull()

  resolveGames(realGames)

  const skipBtn = await screen.findByRole('button', { name: 'Skip intro' })
  fireEvent.click(skipBtn)

  // Full unfold starts cleanly from the top hero without a duplicate switcher bar.
  expect(await screen.findByRole('heading', { level: 1, name: /Ravens\s+vs\s+Hornets/ })).toBeTruthy()
  expect(container.querySelector('.story-switcher-bar')).toBeNull()
  expect(container.querySelector('.story-scroll-rail')).toBeTruthy()
  const watermark = container.querySelector('.story-hero-watermark')
  expect(watermark?.getAttribute('aria-hidden')).toBe('true')
  expect(watermark?.querySelector('img')?.getAttribute('alt')).toBe('')
  expect(watermark?.querySelector('img')?.getAttribute('src')).toBe('/iso.jpg')
  expect(watermark?.textContent).toBe('')
})

test('the hero keeps one ISO watermark when switching from a scheduled game to a recap and back to live', async () => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const store = new MockGameStore({ enableBroadcastChannel: false })
  await store.signOutOrganizer()
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/?game=${SEED_IDS.games.scheduled}`]}>
        <GamesPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )

  const expectHero = async (matchup: RegExp, display: string) => {
    const hero = within(await screen.findByRole('region', { name: matchup }))
    const watermarks = hero.getAllByAltText('').filter((img) => img.matches('.story-hero-watermark-img'))
    expect(watermarks).toHaveLength(1)
    expect(watermarks[0].getAttribute('src')).toBe('/iso.jpg')
    expect(hero.getByText(display, { selector: '.monument-figure' })).toBeTruthy()
  }

  const switcher = () => within(screen.getByRole('region', { name: 'Game mode and past games switcher' }))
  await expectHero(/Harbor Falcons\s+vs\s+Northside Wolves/, 'VS')
  fireEvent.click(switcher().getByRole('button', { name: /^Past games/ }))
  const drawer = within(screen.getByRole('dialog', { name: 'Choose a live game or past game recap' }))
  fireEvent.click(drawer.getByRole('button', { name: /Watch recap/ }))
  await expectHero(/Ravens\s+vs\s+Harbor Falcons/, 'Final')

  fireEvent.click(switcher().getByRole('button', { name: 'Back to live' }))
  await expectHero(/Ravens\s+vs\s+Hornets/, '4:18')
})

test('the recap sections stay hidden until a scheduled game starts', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/?game=${SEED_IDS.games.scheduled}`]}>
        <GamesPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )
  const recap = ['How the game unfolded', 'Top performers', 'Full box score & play-by-play']

  expect(await screen.findByRole('heading', { name: 'Game schedule and results' })).toBeTruthy()
  for (const name of recap) expect(screen.queryByRole('heading', { name })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Game leaders' })).toBeNull()

  await act(async () => { await store.updateGame(SEED_IDS.games.scheduled, { status: 'live' }) })
  for (const name of recap) expect(await screen.findByRole('heading', { name })).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Game leaders' })).toBeTruthy()
})
