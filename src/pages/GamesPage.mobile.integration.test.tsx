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
  const tops = { origin: 1000, quarters: 3000, standouts: 5000, finale: 7000, tagline: 9000 }
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: reducedMotion }))
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY)
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frame = callback
    return 1
  })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height + distance)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const stage = (Object.keys(tops) as (keyof typeof tops)[]).find((key) =>
      this.classList.contains(key === 'tagline' ? 'story-tagline-title' : `story-${key}${key === 'finale' ? '' : '-track'}`),
    )
    return new DOMRect(0, stage ? tops[stage] - scrollY : 0, 360, height + distance)
  })

  const store = new MockGameStore({ enableBroadcastChannel: false })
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
  if (!reducedMotion) fireEvent.click(screen.getByRole('button', { name: 'SKIP INTRO' }))

  return {
    ...view,
    nav,
    scrollTo,
    scrollAt(stage: keyof typeof tops, progress: number) {
      scrollY = tops[stage] + progress * distance
      fireEvent.scroll(window)
      act(() => frame?.(0))
    },
  }
}

test('phone scroll and quarter buttons keep the visible panel and shot chart in sync at boundaries', async () => {
  const { container, nav, scrollAt, scrollTo } = await renderPhone(SEED_IDS.games.live)
  const quarters = within(nav)
  const track = nav.closest('section')!
  const slides = track.querySelectorAll('.quarter-slide')
  const chart = within(track).getByRole('img', { name: 'FIBA half-court shot chart' })
  const filters = within(within(track).getByRole('group', { name: 'Filter shot map by team' }))

  const expectActive = (label: string, idx: number, position: string) => {
    expect(quarters.getByRole('button', { current: 'step' }).textContent).toBe(label)
    expect(track.style.getPropertyValue('--q-pos')).toBe(position)
    expect(Array.from(slides, (slide) => slide.getAttribute('aria-hidden'))).toEqual(
      Array.from(slides, (_, i) => String(i !== idx)),
    )
    expect(track.querySelectorAll('.quarter-slide[inert]')).toHaveLength(slides.length - 1)
    expect(slides[idx].hasAttribute('inert')).toBe(false)
  }

  scrollAt('quarters', -0.1)
  expectActive('Q1', 0, '0.0000')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(16)
  scrollAt('quarters', 0.249)
  expectActive('Q1', 0, '0.4980')
  scrollAt('quarters', 0.25)
  expectActive('Q2', 1, '0.5000')

  fireEvent.click(quarters.getByRole('button', { name: 'Q3' }))
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 4000, behavior: 'smooth' })
  scrollAt('quarters', 1.1)
  expectActive('Q3', 2, '2.0000')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(10)
  fireEvent.click(filters.getByRole('button', { name: 'Hornets' }))
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(3)
  expect(container.querySelector('.story-marquee')?.getAttribute('aria-hidden')).toBe('true')

  fireEvent.click(quarters.getByRole('button', { name: 'Q1' }))
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 3000, behavior: 'smooth' })
  scrollAt('quarters', 0)
  expectActive('Q1', 0, '0.0000')
  expect(chart.querySelectorAll('.shot-mark')).toHaveLength(8)
})

test('phone scroll applies swish hysteresis and deals then clears the standout deck', async () => {
  const { container, scrollAt } = await renderPhone(SEED_IDS.games.live)
  const origin = container.querySelector<HTMLElement>('.story-origin-track')!
  const deck = container.querySelector<HTMLElement>('.story-standouts-track')!

  scrollAt('origin', 0.35)
  expect(origin.style.getPropertyValue('--hoop-p')).toBe('0.2500')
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
  expect(origin.style.getPropertyValue('--origin-reveal')).toBe('1.0000')
  expect(origin.style.getPropertyValue('--flow-draw')).toBe('1.0000')

  scrollAt('standouts', 0.34)
  const cards = ['--c0', '--c1', '--c2'].map((name) => Number(deck.style.getPropertyValue(name)))
  expect(cards[0]).toBeGreaterThan(cards[1])
  expect(cards[1]).toBeGreaterThan(cards[2])
  expect(cards[2]).toBe(0)
  scrollAt('standouts', 0.7)
  expect(deck.style.getPropertyValue('--c2')).toBe('1.0000')
  expect(deck.style.getPropertyValue('--st-punch-op')).toBe('0.0000')
  scrollAt('standouts', 0.95)
  expect(deck.style.getPropertyValue('--st-cards-exit')).toBe('0.0000')
  expect(deck.style.getPropertyValue('--st-punch-op')).toBe('1.0000')
})

test('phone scroll stamp resets its idle delay and stays hidden near the finale', async () => {
  vi.useFakeTimers()
  const { container, scrollAt, unmount } = await renderPhone(SEED_IDS.games.live)
  const stamp = container.querySelector<HTMLElement>('.story-stamp-dock')!
  const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

  expect(stamp.dataset.state).toBe('hidden')
  tick(2499)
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

test.each([false, true])('tagline follows scroll with reduced motion set to %s', async (reducedMotion) => {
  const { container, scrollAt } = await renderPhone(SEED_IDS.games.live, reducedMotion)
  const title = container.querySelector<HTMLElement>('.story-tagline-title')!
  const progress = () => title.style.getPropertyValue('--tagline-p')

  scrollAt('tagline', -0.8)
  expect(progress()).toBe(reducedMotion ? '' : '0')
  scrollAt('tagline', -0.4)
  if (!reducedMotion) expect(Number(progress())).toBeGreaterThan(0)
  scrollAt('tagline', 0)
  expect(progress()).toBe(reducedMotion ? '' : '1')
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
  expect(track.style.getPropertyValue('--q-pos')).toBe('')
  expect(within(track).getByText(new RegExp(`SCORE THROUGH ${label}`)).closest('.quarter-slide')?.getAttribute('aria-hidden')).toBe('false')
})
