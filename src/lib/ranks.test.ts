import { expect, test } from 'vitest'
import type { PlayerWithCareer } from '../data/types'
import { rankPlayers } from './ranks'

const player = (id: string, games: number, ppg: number | null) =>
  ({ id, name: id, career: { games, ppg } }) as unknown as PlayerWithCareer

test('ties share a rank and players without games or a value get none', () => {
  const ranks = rankPlayers(
    [player('a', 2, 10), player('b', 1, 12), player('c', 3, 10), player('d', 1, 4), player('e', 0, 0), player('f', 1, null)],
    'ppg',
  )
  expect(Object.fromEntries(ranks)).toEqual({ b: 1, a: 2, c: 2, d: 4 })
})
