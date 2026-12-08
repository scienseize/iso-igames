import { expect, test } from 'vitest'
import type { GameStatus } from '../data/types'
import { teamRecord } from './matchup'

const game = (home: string, away: string, home_points: number, away_points: number, status: GameStatus = 'final') => ({
  status, home_team_id: home, away_team_id: away, home_points, away_points,
})

const games = [
  game('a', 'b', 90, 0, 'live'),
  game('a', 'b', 0, 0, 'scheduled'),
  game('b', 'a', 50, 60),
  game('a', 'c', 40, 55),
  game('c', 'b', 70, 10),
  game('a', 'c', 50, 50),
]

test('counts only finished games, home or away, and averages points both ways', () => {
  expect(teamRecord(games, 'a')).toEqual({
    played: 3, results: ['W', 'L', 'T'], wins: 1, record: '1-1-1', ppg: 50, allowed: 155 / 3,
  })
})

test('can be limited to one opponent', () => {
  expect(teamRecord(games, 'b', 'a')).toMatchObject({ played: 1, wins: 0, record: '0-1' })
  expect(teamRecord(games, 'a', 'c')).toMatchObject({ played: 2, record: '0-1-1' })
})

test('a team that has not played has no averages', () => {
  expect(teamRecord(games, 'new')).toMatchObject({ played: 0, record: '0-0', ppg: null, allowed: null })
})
