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
