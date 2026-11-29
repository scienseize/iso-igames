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
