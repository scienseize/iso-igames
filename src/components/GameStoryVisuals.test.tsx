// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { MockGameStore } from '../data/mockStore'
import { SEED_IDS } from '../data/seed'
import { QuarterShotCourtSvg } from './GameStoryVisuals'

afterEach(cleanup)

test('an empty shot chart keeps its accessible name and filters without a visible default title', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const { game } = (await store.getGameBundle(SEED_IDS.games.live))!
  const onSideFilter = vi.fn()
  const props = { game, roster: [], shotEvents: [], sideFilter: 'both' as const, onSideFilter }
  const { rerender } = render(<QuarterShotCourtSvg {...props} />)

  expect(screen.queryByText('FIBA HALF-COURT SHOT MAP')).toBeNull()
  expect(screen.getByRole('img', { name: 'FIBA half-court shot chart' })).toBeTruthy()
  const filters = within(screen.getByRole('group', { name: 'Filter shot map by team' }))
  fireEvent.click(filters.getByRole('button', { name: game.away_team.name }))
  expect(onSideFilter).toHaveBeenCalledExactlyOnceWith('away')

  rerender(<QuarterShotCourtSvg {...props} title="Second-half shots" />)
  expect(screen.getByText('Second-half shots')).toBeTruthy()
})

test('shots without a recorded location stay off the map and are counted as not shown', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const { game, events } = (await store.getGameBundle(SEED_IDS.games.live))!
  const placed = events.find((event) => event.type === 'fg2_made' && event.shot_x !== null)!
  const unplaced = { ...placed, id: 'no-location', shot_x: null, shot_y: null }
  const props = { game, roster: [], sideFilter: 'both' as const, onSideFilter: vi.fn() }
  const { container, rerender } = render(<QuarterShotCourtSvg {...props} shotEvents={[placed, unplaced]} />)

  expect(container.querySelectorAll('.shot-mark')).toHaveLength(1)
  expect(screen.getByText(/^1 shot · .* · 1 not shown, no location recorded$/)).toBeTruthy()

  rerender(<QuarterShotCourtSvg {...props} shotEvents={[unplaced]} />)
  expect(container.querySelectorAll('.shot-mark')).toHaveLength(0)
  expect(screen.getByText('1 not shown, no location recorded')).toBeTruthy()
})
