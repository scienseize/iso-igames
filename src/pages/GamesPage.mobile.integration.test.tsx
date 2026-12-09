// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { DataSourceProvider } from '../state/DataContext'
import { GamesPage } from './GamesPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function renderPhone(gameId: string, reducedMotion = false) {
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? reducedMotion :
      query === '(prefers-reduced-motion: no-preference)' && !reducedMotion,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })))

  const addListenerSpy = vi.spyOn(window, 'addEventListener')
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})

  const store = new MockGameStore({ enableBroadcastChannel: false })
  if (gameId === SEED_IDS.games.scheduled) await store.updateGame(gameId, { status: 'live' })
  await store.signOutOrganizer()
  const view = render(
    <DataSourceProvider source={store}>
      <MemoryRouter initialEntries={[`/?game=${gameId}`]}>
        <GamesPage />
      </MemoryRouter>
    </DataSourceProvider>,
  )
  await act(async () => {})
  const nav = screen.getByRole('navigation', { name: 'Jump to quarter' })

  return {
    ...view,
    store,
    nav,
    scrollTo,
    addListenerSpy,
  }
}

test('mobile landing attaches zero scroll listeners and switches quarters & team shot filters instantaneously', async () => {
  const { nav, scrollTo, addListenerSpy } = await renderPhone(SEED_IDS.games.live)
  const quarters = within(nav)
  const track = nav.closest('section')!
  const chart = within(track).getByRole('img', { name: 'FIBA half-court shot chart' })
  const filters = within(within(track).getByRole('group', { name: 'Filter shot map by team' }))

  // Zero JS scroll listeners registered by GamesPage
  const scrollListeners = addListenerSpy.mock.calls.filter(([type]) => type === 'scroll')
  expect(scrollListeners).toHaveLength(0)

  // Only the active quarter panel is rendered (no 400vw horizontal strip)
  expect(track.querySelectorAll('.quarter-slide')).toHaveLength(1)
  expect(quarters.getByRole('button', { current: 'step' }).textContent).toBe('Q1')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(16)

  // Switch directly to Q3 without scroll-jacking
  fireEvent.click(quarters.getByRole('button', { name: 'Q3' }))
  expect(scrollTo).not.toHaveBeenCalled()
  expect(quarters.getByRole('button', { current: 'step' }).textContent).toBe('Q3')
  expect(track.querySelectorAll('.quarter-slide')).toHaveLength(1)
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(10)

  const shootingRows = () =>
    within(within(track).getByRole('table', { name: 'Q3 shooting by team' }))
      .getAllByRole('rowheader')
      .map((th) => th.textContent)
  expect(shootingRows()).toEqual(['Ravens', 'Hornets'])

  // Team filter narrows both shot markers and shooting splits
  fireEvent.click(filters.getByRole('button', { name: 'Hornets' }))
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(3)
  expect(shootingRows()).toEqual(['Hornets'])

  // Tapping a shot marker reveals its readout on touch devices
  const firstShot = chart.querySelector('.shot-mark')!
  fireEvent.click(firstShot)
  expect(track.querySelector('.court-hover-idle')).toBeNull()

  // Switch back to Q1 cleanly
  fireEvent.click(quarters.getByRole('button', { name: 'Q1' }))
  expect(quarters.getByRole('button', { current: 'step' }).textContent).toBe('Q1')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(8)
})

test('mobile sections reveal once via IntersectionObserver and show immediately under reduced motion', async () => {
  const observed = new Set<Element>()
  let trigger!: IntersectionObserverCallback

  class MockIntersectionObserver implements IntersectionObserver {
    readonly root = null
    readonly rootMargin = ''
    readonly scrollMargin = ''
    readonly thresholds = [0.08]
    constructor(cb: IntersectionObserverCallback) {
      trigger = cb
    }
    observe(el: Element) { observed.add(el) }
    unobserve(el: Element) { observed.delete(el) }
    disconnect() { observed.clear() }
    takeRecords(): IntersectionObserverEntry[] { return [] }
  }

  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
  const { container, unmount } = await renderPhone(SEED_IDS.games.live, false)
  const reveals = Array.from(container.querySelectorAll<HTMLElement>('[data-story-reveal]'))
  expect(reveals.length).toBeGreaterThanOrEqual(4)
  for (const el of reveals) {
    expect(observed.has(el)).toBe(true)
    expect(el.classList.contains('is-visible')).toBe(false)
  }

  // Trigger intersection for the first section: it reveals once and unobserves
  const target = reveals[0]
  act(() => {
    trigger([{ target, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver)
  })
  expect(target.classList.contains('is-visible')).toBe(true)
  expect(observed.has(target)).toBe(false)

  unmount()

  // Reduced motion reveals every chapter immediately without waiting on observer callbacks
  const reduced = await renderPhone(SEED_IDS.games.final, true)
  const reducedReveals = Array.from(reduced.container.querySelectorAll<HTMLElement>('[data-story-reveal]'))
  expect(reducedReveals.length).toBeGreaterThanOrEqual(4)
  for (const el of reducedReveals) {
    expect(el.classList.contains('is-visible')).toBe(true)
  }
})

test('live clock updates stay isolated to the hero scoreboard without remounting the shot chart', async () => {
  const { container, store } = await renderPhone(SEED_IDS.games.live)
  const chartBefore = container.querySelector('.shot-marks-layer')
  expect(chartBefore).toBeTruthy()

  const consoleChan = store.joinGame(SEED_IDS.games.live, {})
  try {
    act(() => {
      consoleChan.sendClock({
        game: { remainingMs: 95_000, running: false },
        shot: { remainingMs: 14_000, running: false },
        period: 3,
        possession: 'away',
      })
    })
    expect(container.querySelector('.monument-figure')?.textContent).toBe('1:35')
    expect(container.querySelector('.shot-marks-layer')).toBe(chartBefore)
  } finally {
    consoleChan.leave()
  }
})
