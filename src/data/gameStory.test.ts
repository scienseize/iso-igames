import { expect, test } from 'vitest'
import { computeGameStory } from './gameStory'
import { MockGameStore } from './mockStore'
import { SEED_IDS } from './seed'

test('a scheduled game provides one empty panel and no opening play', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const { game, roster } = (await store.getGameBundle(SEED_IDS.games.scheduled))!
  const story = computeGameStory(game, roster, [], new Map())

  expect(story.openingPlay).toBeNull()
  expect(story.standouts).toEqual([])
  expect(story.quarters).toMatchObject([
    { label: 'Q1', cumHome: 0, cumAway: 0, shotEvents: [], topScorer: null },
  ])
})

test('overtime extends the slider and keeps voided shots out of the score and court', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const { game, roster, events } = (await store.getGameBundle(SEED_IDS.games.final))!
  const shot = events.find((event) => event.type === 'fg2_made' && event.side === 'home')!
  const overtime = { ...shot, id: 'overtime-shot', period: game.rules.periods + 1, voided: false }
  const voided = { ...overtime, id: 'voided-overtime-shot', voided: true }
  const story = computeGameStory(game, roster, [shot, overtime, voided], new Map())

  expect(story.quarters.map((quarter) => quarter.label)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'OT'])
  expect(story.quarters.at(-1)).toMatchObject({
    homePts: 2,
    awayPts: 0,
    cumHome: 4,
    cumAway: 0,
    shotEvents: [overtime],
  })
})

test('a quarter being played is described as a lead, a finished one as a win', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const { game, roster, events } = (await store.getGameBundle(SEED_IDS.games.final))!
  const shot = { ...events.find((event) => event.type === 'fg2_made' && event.side === 'home')!, period: 1 }
  const narrative = (status: 'live' | 'final') =>
    computeGameStory({ ...game, status, period: 1 }, roster, [shot], new Map()).quarters[0].narrative

  expect(narrative('live')).toMatch(`${game.home_team.name} lead Q1 2–0.`)
  expect(narrative('final')).toMatch(`${game.home_team.name} won Q1 2–0.`)
})

test('quarter shooting is kept per team and leaves out undone shots', async () => {
  const store = new MockGameStore({ enableBroadcastChannel: false })
  const { game, roster, events } = (await store.getGameBundle(SEED_IDS.games.final))!
  const base = { ...events[0], period: 1, voided: false }
  const [home, away] = (['home', 'away'] as const).map((side) => roster.find((p) => p.side === side)!)
  const shot = (id: string, player: typeof home, type: (typeof base)['type'], voided = false) =>
    ({ ...base, id, side: player.side, player_id: player.id, type, voided })
  const [q1] = computeGameStory(game, roster, [
    shot('1', home, 'fg3_made'), shot('2', home, 'fg2_miss'), shot('3', home, 'fg2_made', true),
    shot('4', away, 'fg3_miss'), shot('5', away, 'ft_made'), shot('6', away, 'ft_miss'),
  ], new Map()).quarters

  expect(q1.teams.home).toEqual({ fgm: 1, fga: 2, fg3m: 1, fg3a: 1, ftm: 0, fta: 0, topScorer: { player: home, pts: 3 } })
  expect(q1.teams.away).toEqual({ fgm: 0, fga: 1, fg3m: 0, fg3a: 1, ftm: 1, fta: 2, topScorer: { player: away, pts: 1 } })
})
