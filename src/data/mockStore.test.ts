import { describe, expect, test } from 'vitest'
import { boxScore, teamStats } from '../lib/stats'
import { MockGameStore } from './mockStore'
import { DEFAULT_FIBA_RULES, formatPeriod, isTeamInBonus, periodPointsMatrix, timeoutsRemaining } from './rules'
import { SEED_IDS } from './seed'

describe('rules helpers', () => {
  test('formats regulation and overtime periods', () => {
    expect(formatPeriod(1, 4)).toBe('Q1')
    expect(formatPeriod(4, 4)).toBe('Q4')
    expect(formatPeriod(5, 4)).toBe('OT')
    expect(formatPeriod(6, 4)).toBe('OT2')
  })

  test('computes timeouts remaining per half and OT', () => {
    // FIBA: 2 first half (Q1-Q2), 3 second half (Q3-Q4), 1 per OT
    expect(timeoutsRemaining({ 1: 1, 2: 0 }, 2, DEFAULT_FIBA_RULES)).toBe(1)
    expect(timeoutsRemaining({ 1: 2 }, 3, DEFAULT_FIBA_RULES)).toBe(3)
    expect(timeoutsRemaining({ 3: 1, 4: 1 }, 4, DEFAULT_FIBA_RULES)).toBe(1)
    expect(timeoutsRemaining({ 5: 1 }, 5, DEFAULT_FIBA_RULES)).toBe(0)
    expect(timeoutsRemaining({ 5: 1 }, 6, DEFAULT_FIBA_RULES)).toBe(1)
  })

  test('computes team bonus threshold', () => {
    expect(isTeamInBonus(3, DEFAULT_FIBA_RULES)).toBe(false)
    expect(isTeamInBonus(4, DEFAULT_FIBA_RULES)).toBe(true)
  })
})

describe('MockGameStore schema invariants', () => {
  test('seed bundle scores agree with stats.ts teamStats and boxScore', async () => {
    const store = new MockGameStore({ enableBroadcastChannel: false })
    const bundle = await store.getGameBundle(SEED_IDS.games.live)
    expect(bundle).not.toBeNull()
    const { game, roster, events } = bundle!

    const totals = teamStats(events)
    expect(game.home_points).toBe(totals.home.points)
    expect(game.away_points).toBe(totals.away.points)

    const box = boxScore(events, roster.map((r) => ({ player_id: r.id, side: r.side })))
    let sumHome = 0
    for (const line of box.values()) {
      if (line.side === 'home') sumHome += line.points
    }
    expect(sumHome).toBe(game.home_points)

    const matrix = periodPointsMatrix(events, game.rules.periods)
    const matrixHomeTotal = matrix.periods.reduce((s, p) => s + (matrix.home[p] ?? 0), 0)
    expect(matrixHomeTotal).toBe(game.home_points)
  })

  test('recordEvent and voidEvent enforce PIN, live status, roster membership, and 10-failure lockout', async () => {
    const store = new MockGameStore({ enableBroadcastChannel: false })
    const liveBundle = (await store.getGameBundle(SEED_IDS.games.live))!
    const homePlayer = liveBundle.roster.find((r) => r.side === 'home')!
    const awayPlayer = liveBundle.roster.find((r) => r.side === 'away')!

    const pin = await store.setScorerPin(SEED_IDS.games.live, 'home')
    expect(pin).toMatch(/^\d{4}$/)

    // Valid event recorded and increments score
    const beforePts = liveBundle.game.home_points
    const evId = await store.recordEvent(SEED_IDS.games.live, 'home', pin, {
      type: 'fg3_made',
      player_id: homePlayer.id,
      period: 3,
      clock_ms: 120_000,
      on_court_home: [homePlayer.id],
      on_court_away: [awayPlayer.id],
      shot_x: 0,
      shot_y: 9,
    })
    expect(evId).toBeTruthy()
    const afterAdd = (await store.getGameBundle(SEED_IDS.games.live))!
    expect(afterAdd.game.home_points).toBe(beforePts + 3)
    expect(afterAdd.events.find((event) => event.id === evId)).toMatchObject({ shot_x: 0, shot_y: 9 })

    // Wrong roster rejected
    await expect(
      store.recordEvent(SEED_IDS.games.live, 'home', pin, {
        type: 'fg2_made',
        player_id: awayPlayer.id,
      }),
    ).rejects.toThrow(/roster/)

    // Scheduled game rejected
    const schedPin = await store.setScorerPin(SEED_IDS.games.scheduled, 'home')
    await expect(
      store.recordEvent(SEED_IDS.games.scheduled, 'home', schedPin, {
        type: 'timeout',
        player_id: null,
      }),
    ).rejects.toThrow(/not live/)

    // Void event restores previous score
    const voided = await store.voidEvent(evId!, pin)
    expect(voided).toBe(true)
    const afterVoid = (await store.getGameBundle(SEED_IDS.games.live))!
    expect(afterVoid.game.home_points).toBe(beforePts)
    expect(afterVoid.events.find((event) => event.id === evId)).toMatchObject({ shot_x: 0, shot_y: 9, voided: true })

    // 10 wrong PIN attempts lock out the scorer until regenerated
    const wrongPin = pin === '0000' ? '9999' : '0000'
    for (let i = 0; i < 10; i++) {
      const res = await store.recordEvent(SEED_IDS.games.live, 'home', wrongPin, {
        type: 'timeout',
        player_id: null,
      })
      expect(res).toBeNull()
    }
    const status = await store.getScorerPinStatus(SEED_IDS.games.live, 'home')
    expect(status.locked).toBe(true)

    // Even the old valid PIN is rejected while locked
    const rejectedWhileLocked = await store.recordEvent(SEED_IDS.games.live, 'home', pin, {
      type: 'timeout',
      player_id: null,
    })
    expect(rejectedWhileLocked).toBeNull()

    // Regenerating clears lockout
    const freshPin = await store.setScorerPin(SEED_IDS.games.live, 'home')
    const okAfterRegen = await store.recordEvent(SEED_IDS.games.live, 'home', freshPin, {
      type: 'timeout',
      player_id: null,
    })
    expect(okAfterRegen).toBeTruthy()
  })

  test('organizer events preserve a boundary location and leave timeouts unlocated', async () => {
    const store = new MockGameStore({ enableBroadcastChannel: false })
    const gameId = SEED_IDS.games.live
    const bundle = (await store.getGameBundle(gameId))!
    const player = bundle.roster.find((entry) => entry.side === 'home')!

    const shot = await store.recordOrganizerEvent(gameId, 'home', {
      type: 'fg3_miss',
      player_id: player.id,
      shot_x: -7.5,
      shot_y: 0,
    })
    const timeout = await store.recordOrganizerEvent(gameId, 'home', { type: 'timeout' })

    expect((await store.getGameBundle(gameId))?.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: shot.id, shot_x: -7.5, shot_y: 0 }),
      expect.objectContaining({ id: timeout.id, shot_x: null, shot_y: null }),
    ]))
  })

  test('organizer auth gates write operations', async () => {
    const store = new MockGameStore({ enableBroadcastChannel: false })
    await store.signOutOrganizer()
    expect(store.getOrganizerUser()).toBeNull()
    await expect(store.createTeam({ name: 'Unauthorized FC', color: '#111111' })).rejects.toThrow(/Organizer/)

    await store.signInOrganizer('coach@league.org')
    const team = await store.createTeam({ name: 'Metro Comets', color: '#0369a1' })
    expect(team.name).toBe('Metro Comets')
  })

  test('replaceGameRosters matches the RPC: atomic on bad input, prunes lineups in order', async () => {
    const store = new MockGameStore({ enableBroadcastChannel: false })
    await store.signInOrganizer('coach@league.org')
    const gameId = SEED_IDS.games.live
    const before = (await store.getGameBundle(gameId))!
    const home = before.roster.filter((r) => r.side === 'home').map((r) => r.id)
    const away = before.roster.filter((r) => r.side === 'away').map((r) => r.id)
    const lineup = before.game.on_court_home

    await expect(store.replaceGameRosters(gameId, { homePlayerIds: home, awayPlayerIds: [...away, 'missing'] }))
      .rejects.toThrow('no longer exists')
    await expect(store.replaceGameRosters(gameId, { homePlayerIds: home, awayPlayerIds: [home[0]] }))
      .rejects.toThrow('both rosters')
    const unchanged = (await store.getGameBundle(gameId))!
    expect(unchanged.roster).toHaveLength(before.roster.length)
    expect(unchanged.game.on_court_home).toEqual(lineup)

    // Drop the second starter and move the first to away: both leave the home lineup, order kept.
    const [first, second] = lineup
    await store.replaceGameRosters(gameId, {
      homePlayerIds: home.filter((id) => id !== first && id !== second),
      awayPlayerIds: [...away, first],
    })
    const after = (await store.getGameBundle(gameId))!
    expect(after.game.on_court_home).toEqual(lineup.slice(2))
    expect(after.game.on_court_away).toEqual(before.game.on_court_away)
    expect(after.roster.find((r) => r.id === first)?.side).toBe('away')
  })

  test('a player added, moved or deleted updates the rosters of games still to come', async () => {
    const store = new MockGameStore({ enableBroadcastChannel: false })
    await store.signInOrganizer('coach@league.org')
    const [home, away] = [await store.createTeam({ name: 'Early Home' }), await store.createTeam({ name: 'Early Away' })]
    const { id } = await store.createGame({ home_team_id: home.id, away_team_id: away.id })
    const bundle = async () => (await store.getGameBundle(id))!
    const squad = []
    for (let n = 1; n <= 6; n++) squad.push(await store.createPlayer({ name: `P${n}`, jersey_number: n, team_id: home.id }))
    const ids = squad.map((p) => p.id)
    expect((await bundle()).roster.map((p) => [p.id, p.side])).toEqual(ids.map((p) => [p, 'home']))
    expect((await bundle()).game.on_court_home).toEqual(ids.slice(0, 5))

    await store.updatePlayer(ids[0], { team_id: away.id })
    await store.deletePlayer(ids[1])
    expect((await bundle()).game).toMatchObject({ on_court_home: ids.slice(2, 5), on_court_away: [ids[0]] })

    // Someone marked absent stays off when their details are edited.
    await store.replaceGameRosters(id, { homePlayerIds: ids.slice(3), awayPlayerIds: [ids[0]] })
    await store.updatePlayer(ids[2], { name: 'Renamed', team_id: home.id })
    expect((await bundle()).roster.some((p) => p.id === ids[2])).toBe(false)

    // A late arrival joins a live game on the bench; nobody leaves one.
    await store.updateGame(id, { status: 'live' })
    const late = await store.createPlayer({ name: 'Late', team_id: home.id })
    expect((await bundle()).roster.find((p) => p.id === late.id)?.side).toBe('home')
    expect((await bundle()).game.on_court_home).not.toContain(late.id)
    await expect(store.deletePlayer(late.id)).rejects.toThrow('has started')
  })

  test('career stats exclude scheduled games and match game logs', async () => {
    const store = new MockGameStore({ enableBroadcastChannel: false })
    const players = await store.listPlayersWithCareer()
    // Wolves only appear in the scheduled game so career games must be 0
    const wolf = players.find((p) => p.team_id === SEED_IDS.teams.wolves)!
    expect(wolf.career.games).toBe(0)
    expect(wolf.career.points).toBe(0)

    // Ravens appear in both the live game and final game => 2 games
    const raven = players.find((p) => p.team_id === SEED_IDS.teams.ravens)!
    const detail = await store.getPlayerDetail(raven.id)
    expect(detail?.player.career.games).toBe(2)
    expect(detail?.gameLog).toHaveLength(2)
  })
})
