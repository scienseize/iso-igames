import { expect, test } from 'vitest'
import { boxScore, teamStats, type StatEvent } from './stats'

const roster = [
  { player_id: 'h1', side: 'home' as const },
  { player_id: 'h2', side: 'home' as const },
  { player_id: 'a1', side: 'away' as const },
]
const lineups = { on_court_home: ['h1'], on_court_away: ['a1'] }
const ev = (e: Partial<StatEvent> & Pick<StatEvent, 'type' | 'side'>): StatEvent => ({
  player_id: null, period: 1, voided: false, ...lineups, ...e,
})

const events: StatEvent[] = [
  ev({ side: 'home', player_id: 'h1', type: 'fg3_made' }),
  ev({ side: 'home', player_id: 'h1', type: 'fg2_miss' }),
  ev({ side: 'home', player_id: 'h1', type: 'ft_made' }),
  ev({ side: 'home', player_id: 'h1', type: 'ft_miss' }),
  ev({ side: 'home', player_id: 'h1', type: 'oreb' }),
  ev({ side: 'away', player_id: 'a1', type: 'fg2_made' }),
  ev({ side: 'away', player_id: 'a1', type: 'fg3_made', voided: true }),
  ev({ side: 'away', player_id: 'a1', type: 'foul', period: 2 }),
  ev({ side: 'away', type: 'timeout', period: 2 }),
]

test('box score counts, percentages and voided events', () => {
  const box = boxScore(events, roster)
  const h1 = box.get('h1')!
  expect(h1).toMatchObject({ points: 4, fgm: 1, fga: 2, fg3m: 1, fg3a: 1, ftm: 1, fta: 2, oreb: 1, reb: 1 })
  expect(h1.fg_pct).toBe(0.5)
  expect(h1.ft_pct).toBe(0.5)
  expect(box.get('a1')).toMatchObject({ points: 2, fga: 1, pf: 1 }) // voided 3 ignored
})

test('percentages are null with zero attempts', () => {
  expect(boxScore(events, roster).get('h2')).toMatchObject({ points: 0, fg_pct: null, ft_pct: null })
})

test('box score counts all event types and rounds shooting rates to three places', () => {
  const types: StatEvent['type'][] = ['fg3_miss', 'dreb', 'ast', 'stl', 'blk', 'tov']
  const extra = types.map((type) => ev({ side: 'home', player_id: 'h1', type }))

  expect(boxScore([...events, ...extra], roster).get('h1')).toEqual({
    side: 'home', played: true, points: 4, fgm: 1, fga: 3, fg_pct: 0.333, fg3m: 1, fg3a: 2, fg3_pct: 0.5,
    ftm: 1, fta: 2, ft_pct: 0.5, oreb: 1, dreb: 1, reb: 2, ast: 1, stl: 1, blk: 1, tov: 1,
    pf: 0, plus_minus: 2,
  })
})

test('plus/minus counts only points scored while on court', () => {
  const box = boxScore(events, roster)
  expect(box.get('h1')!.plus_minus).toBe(2) // +4 own, -2 opp
  expect(box.get('a1')!.plus_minus).toBe(-2)
  expect(box.get('h2')!.plus_minus).toBe(0) // bench
})

test('a player has played once on court for, or credited with, any event', () => {
  const played = (list: StatEvent[]) => [...boxScore(list, roster)].filter(([, l]) => l.played).map(([id]) => id)
  expect(played([])).toEqual([])
  expect(played([ev({ side: 'away', type: 'timeout' })])).toEqual(['h1', 'a1']) // on court, no points
  expect(played([ev({ side: 'home', player_id: 'h2', type: 'foul', on_court_home: [], on_court_away: [] })])).toEqual(['h2'])
  expect(played([ev({ side: 'home', player_id: 'h1', type: 'foul', voided: true })])).toEqual([])
})

test('team totals: score, fouls and timeouts per period', () => {
  const t = teamStats(events)
  expect(t.home.points).toBe(4)
  expect(t.away).toEqual({ points: 2, fouls: { 2: 1 }, timeouts: { 2: 1 } })
})
