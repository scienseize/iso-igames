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
  vi.useRealTimers()
})

async function renderPhone(gameId: string, reducedMotion = false) {
  const height = 640
  const distance = 1000
  let scrollY = 0
  let frame: FrameRequestCallback | undefined
  const tops = { origin: 1000, quarters: 3000, standouts: 5000, finale: 7000 }
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? reducedMotion :
      query === '(prefers-reduced-motion: no-preference)' && !reducedMotion,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })))
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY)
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frame = callback
    return 1
  })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height + distance)
  const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const stage = (Object.keys(tops) as (keyof typeof tops)[]).find((key) =>
      this.classList.contains(`story-${key}${key === 'finale' ? '' : '-track'}`),
    )
    return new DOMRect(0, stage ? tops[stage] - scrollY : 0, 360, height + distance)
  })

  const store = new MockGameStore({ enableBroadcastChannel: false })
  // The quarters only show once a game starts, so tip this one off: live in Q1, with a single panel.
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
    rectSpy,
    scrollAt(stage: keyof typeof tops, progress: number) {
      scrollY = tops[stage] + progress * distance
      fireEvent.scroll(window)
      act(() => frame?.(0))
    },
  }
}

test('phone scroll keeps the horizontal track & shot chart in sync with zero scroll-time layout reflows', async () => {
  const { container, nav, scrollAt, scrollTo, rectSpy } = await renderPhone(SEED_IDS.games.live)
  const canvas = container.querySelector<HTMLElement>('.story-canvas')!
  const quarters = within(nav)
  const track = nav.closest('section')!
  const slideTrack = track.querySelector<HTMLElement>('.quarters-slide-track')!
  const slides = track.querySelectorAll('.quarter-slide')
  const chart = within(track).getByRole('img', { name: 'FIBA half-court shot chart' })
  const filters = within(within(track).getByRole('group', { name: 'Filter shot map by team' }))

  const expectActive = (label: string, idx: number, expectedTranslate: string) => {
    expect(quarters.getByRole('button', { current: 'step' }).textContent).toBe(label)
    expect(slideTrack.style.transform).toBe(expectedTranslate)
    expect(Array.from(slides, (slide) => slide.getAttribute('aria-hidden'))).toEqual(
      Array.from(slides, (_, i) => String(i !== idx)),
    )
    expect(track.querySelectorAll('.quarter-slide[inert]')).toHaveLength(slides.length - 1)
    expect(slides[idx].hasAttribute('inert')).toBe(false)
  }

  // Clear initial mount measurement calls — subsequent scroll frames must trigger ZERO getBoundingClientRect calls
  rectSpy.mockClear()

  scrollAt('quarters', -0.1)
  expectActive('Q1', 0, 'translate3d(0.000%, 0, 0)')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(16)
  scrollAt('quarters', 0.249)
  expectActive('Q1', 0, 'translate3d(-49.800%, 0, 0)')
  scrollAt('quarters', 0.25)
  expectActive('Q2', 1, 'translate3d(-50.000%, 0, 0)')

  // Verify zero scroll-time layout reads and zero ancestor CSS custom property invalidations
  expect(rectSpy).not.toHaveBeenCalled()
  expect(canvas.style.getPropertyValue('--page-p')).toBe('')
  expect(track.style.getPropertyValue('--q-pos')).toBe('')

  fireEvent.click(quarters.getByRole('button', { name: 'Q3' }))
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 4000, behavior: 'smooth' })
  scrollAt('quarters', 1.1)
  expectActive('Q3', 2, 'translate3d(-200.000%, 0, 0)')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(10)
  const shootingRows = () =>
    within(within(track).getByRole('table', { name: 'Q3 shooting by team' })).getAllByRole('rowheader').map((th) => th.textContent)
  expect(shootingRows()).toEqual(['Ravens', 'Hornets'])
  fireEvent.click(filters.getByRole('button', { name: 'Hornets' }))
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(3)
  expect(shootingRows()).toEqual(['Hornets'])

  fireEvent.click(quarters.getByRole('button', { name: 'Q1' }))
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 3000, behavior: 'smooth' })
  scrollAt('quarters', 0)
  expectActive('Q1', 0, 'translate3d(0.000%, 0, 0)')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(8)
})

test('phone scroll drives leaf ball-drop with swish hysteresis and deals the standout deck directly', async () => {
  const { container, scrollAt, rectSpy } = await renderPhone(SEED_IDS.games.live)
  const origin = container.querySelector<HTMLElement>('.story-origin-track')!
  const ball = origin.querySelector<SVGGElement>('.hoop-ball-group')!
  const panel = origin.querySelector<HTMLElement>('.origin-panel')!
  const deck = container.querySelector<HTMLElement>('.story-standouts-track')!
  const cards = Array.from(deck.querySelectorAll<HTMLElement>('.standout-card'))

  rectSpy.mockClear()

  scrollAt('origin', 0.35)
  expect(ball.style.transform).toContain('rotate(90.0deg)')
  expect(origin.dataset.swished).toBe('false')
  scrollAt('origin', 0.68)
  expect(origin.dataset.swished).toBe('false')
  scrollAt('origin', 0.7)
  expect(origin.dataset.swished).toBe('true')
  scrollAt('origin', 0.68)
  expect(origin.dataset.swished).toBe('true')
  scrollAt('origin', 0.649)
  expect(origin.dataset.swished).toBe('false')
  scrollAt('origin', 1)
  expect(origin.dataset.swished).toBe('true')
  expect(Number(panel.style.opacity)).toBe(1)
  expect(origin.style.getPropertyValue('--hoop-p')).toBe('')

  scrollAt('standouts', 0.34)
  // Card 0 and card 1 have begun rising while card 2 is still hidden below the fold
  expect(cards[0].style.opacity).toBe('1')
  expect(cards[1].style.opacity).toBe('1')
  expect(cards[2].style.opacity).toBe('0')

  scrollAt('standouts', 0.7)
  expect(cards[2].style.opacity).toBe('1')
  expect(cards[2].style.transform).toBe('translate3d(0, 0.0px, 0) rotate(-1deg)')
  scrollAt('standouts', 0.95)
  expect(cards[2].style.transform).toBe('translate3d(0, 0.0px, 0) rotate(-1deg)') // stays dealt to the end
  expect(rectSpy).not.toHaveBeenCalled()
})

test('phone scroll stamp resets its idle delay and stays hidden near the finale', async () => {
  vi.useFakeTimers()
  const { container, scrollAt, unmount } = await renderPhone(SEED_IDS.games.live)
  const stamp = container.querySelector<HTMLElement>('.story-stamp-dock')!
  const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

  expect(stamp.dataset.state).toBe('hidden')
  tick(2500)
  expect(stamp.dataset.state).toBe('hidden')
  scrollAt('origin', 0.1)
  tick(2499)
  expect(stamp.dataset.state).toBe('hidden')
  tick(1)
  expect(stamp.dataset.state).toBe('shown')

  scrollAt('finale', -0.481)
  expect(stamp.dataset.state).toBe('hidden')
  scrollAt('finale', -0.48)
  tick(2500)
  expect(stamp.dataset.state).toBe('gone')

  scrollAt('finale', -0.481)
  unmount()
  tick(2500)
  expect(stamp.dataset.state).toBe('hidden')
})

test.each([
  { gameId: SEED_IDS.games.scheduled, reducedMotion: false, label: 'Q1' },
  { gameId: SEED_IDS.games.final, reducedMotion: true, label: 'Q4' },
])('phone quarter buttons work without scrub geometry ($label)', async ({ gameId, reducedMotion, label }) => {
  const { nav, scrollAt, scrollTo } = await renderPhone(gameId, reducedMotion)
  const track = nav.closest('section')!
  const button = within(nav).getByRole('button', { name: label })
  fireEvent.click(button)
  scrollAt('quarters', 0.75)

  expect(scrollTo).not.toHaveBeenCalled()
  expect(button.getAttribute('aria-current')).toBe('step')
  expect(within(track).getByText(new RegExp(`Score through ${label}`)).closest('.quarter-slide')?.getAttribute('aria-hidden')).toBe('false')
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
