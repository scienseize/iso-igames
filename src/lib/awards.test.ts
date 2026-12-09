import { expect, test } from 'vitest'
import { seasonAwards } from './awards'
import type { PlayerGameStatsRow } from '../data/types'

test('award ranks use appearance-based averages, team eligibility, exact ties and shooting volume', () => {
  const games = Array.from({ length: 10 }, (_, i) => ({ id: String(i), home_team_id: 'h', away_team_id: 'a' }))
  const rows = games.flatMap((g, i) => Array.from({ length: 8 }, (_, n): PlayerGameStatsRow => ({
    game_id: g.id, player_id: String(n), side: 'home', played: i < (n === 7 ? 6 : 7),
    points: 6, fga: n === 6 ? 3 : 4, fgm: 2, reb: 2, dreb: 1, stl: 1, blk: 1, ast: 1, tov: 1,
    fta: 0, ftm: 0, fg_pct: null, ft_pct: null, fg3_pct: null, fg3a: 0, fg3m: 0, oreb: 1, pf: 0, plus_minus: 0, sec_played: 0,
  })))
  const [scoring, mvp, defense, five, shooting] = seasonAwards(games, rows)
  expect(scoring.rows).toHaveLength(7)
  expect(scoring.rows[0].score).toBe(6)
  expect(mvp.rows[0]).toMatchObject({ id: '6', score: 9 })
  expect(defense.rows[0].score).toBe(5)
  expect(five.rows.map(p => p.rank)).toEqual([1, 2, 2, 2, 2, 2, 2])
  expect(shooting.rows).toHaveLength(6)
  expect(shooting.rows[0].score).toBe(75)
})

test('assist and rebound leaders qualify at four of five games and break equal averages by totals', () => {
  const games = Array.from({ length: 5 }, (_, i) => ({ id: String(i), home_team_id: 'h', away_team_id: 'a' }))
  const rows = games.flatMap((game, i) => {
    const base: PlayerGameStatsRow = {
      game_id: game.id, side: 'home', player_id: 'passer', played: true, ast: 2, oreb: 1, dreb: 1, reb: 2,
      points: 0, fgm: 0, fga: 0, fg_pct: null, fg3m: 0, fg3a: 0, fg3_pct: null, ftm: 0, fta: 0,
      ft_pct: null, blk: 0, stl: 0, tov: 0, pf: 0, plus_minus: 0, sec_played: 0,
    }
    return [
      base,
      { ...base, player_id: 'rebounder', ast: 1, oreb: 2, dreb: 2, reb: 4 },
      { ...base, player_id: 'four-games', played: i < 4, ast: 2, oreb: 1, dreb: 3, reb: 4 },
      { ...base, player_id: 'three-games', played: i < 3, ast: 10, oreb: 5, dreb: 5, reb: 10 },
    ]
  })
  const awards = seasonAwards(games, rows)
  expect(awards.find(a => a.title === 'Playmaker of the Season')?.rows).toMatchObject([
    { id: 'passer', score: 2, rank: 1 }, { id: 'four-games', score: 2, rank: 2 }, { id: 'rebounder', score: 1, rank: 3 },
  ])
  expect(awards.find(a => a.title === 'Rebounding King')?.rows).toMatchObject([
    { id: 'rebounder', score: 4, rank: 1 }, { id: 'four-games', score: 4, rank: 2 }, { id: 'passer', score: 2, rank: 3 },
  ])
})
