// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { DataSourceProvider } from '../state/DataContext'
import { GamesPage } from './GamesPage'

vi.mock('../lib/buzzer', () => ({ buzz: vi.fn(), unlockAudio: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('renders the intro curtain immediately on frame 0 before data resolves so no empty skeleton flashes', async () => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })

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

  resolveGames(realGames)

  const skipBtn = await screen.findByRole('button', { name: 'SKIP INTRO' })
  fireEvent.click(skipBtn)

  // Full unfold starts cleanly from the top hero without duplicate switcher bar or marquee strip.
  expect(await screen.findByRole('heading', { level: 1, name: /Ravens\s+vs\s+Hornets/ })).toBeTruthy()
  expect(container.querySelector('.story-switcher-bar')).toBeNull()
  expect(container.querySelector('.story-marquee')).toBeNull()
  expect(container.querySelector('.story-scroll-rail')).toBeTruthy()
  expect(container.querySelector('.story-hero-watermark img')?.getAttribute('src')).toBe('/iso.jpg')
})
