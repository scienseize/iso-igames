// Organizer writes (admin CRUD, console) against the local Supabase stack (npm run db:start), so
// RLS, foreign keys, cascades and Realtime are the real ones. Run with `npm run test:admin`; `npm test` skips this file.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { Database } from '../lib/database.types'
import { supabase } from '../lib/supabase'
import { supabaseSource as ds } from './supabaseSource'
import type { ClockBroadcast } from './types'

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }),
) as Record<string, string>

vi.mock('../lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  const { execFileSync } = await import('node:child_process')
  const env = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }))
  if (!['127.0.0.1', 'localhost'].includes(new URL(env.API_URL).hostname)) throw new Error('Use a local test stack')
  return {
    supabaseConfigured: true,
    supabase: createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } }),
  }
})

const admin = createClient<Database>(API_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const tag = randomUUID().slice(0, 8)
const email = `admin-crud-${tag}@example.com`
const password = randomUUID()
let userId = ''

beforeAll(async () => {
  expect(ANON_KEY).toBeTruthy()
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (created.error) throw created.error
  userId = created.data.user.id
  const org = await admin.from('organizers').insert({ user_id: userId })
  if (org.error) throw org.error
  const signIn = await supabase.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
})

afterAll(async () => {
  await supabase.auth.signOut()
  // Fixtures are tagged; games cascade their rosters, then players and teams can go.
  const teams = (await admin.from('teams').select('id').like('name', `%${tag}%`)).data ?? []
  const teamIds = teams.map((t) => t.id)
  if (teamIds.length) {
    await admin.from('games').delete().or(`home_team_id.in.(${teamIds}),away_team_id.in.(${teamIds})`)
    await admin.from('players').delete().like('name', `%${tag}%`)
    await admin.from('teams').delete().in('id', teamIds)
  }
  if (userId) await admin.auth.admin.deleteUser(userId)
})

async function rosterOf(gameId: string) {
  const { data, error } = await admin.from('game_players').select('player_id, side').eq('game_id', gameId)
  if (error) throw error
  return data
}

test('an organizer manages teams, players, games and rosters', async () => {
  const home = await ds.createTeam({ name: `  Home ${tag} `, color: '#006bb6' })
  expect(home.name).toBe(`Home ${tag}`)
  const away = await ds.createTeam({ name: `Away ${tag}` })
  await expect(ds.createTeam({ name: `Home ${tag}` })).rejects.toThrow(`Team "Home ${tag}" already exists.`)
  await expect(ds.createTeam({ name: '   ' })).rejects.toThrow('Team name is required.')
  expect((await ds.updateTeam(home.id, { color: '#ed174c' })).color).toBe('#ed174c')

  const h1 = await ds.createPlayer({ name: `H1 ${tag}`, jersey_number: 1, team_id: home.id })
  const h2 = await ds.createPlayer({ name: `H2 ${tag}`, jersey_number: 2, team_id: home.id })
  const a1 = await ds.createPlayer({ name: `A1 ${tag}`, jersey_number: 3, team_id: away.id })
  await expect(ds.createPlayer({ name: `Bad ${tag}`, jersey_number: 120 })).rejects.toThrow('between 0 and 99')
  expect((await ds.updatePlayer(h2.id, { jersey_number: 22 })).jersey_number).toBe(22)

  await expect(ds.createGame({ home_team_id: home.id, away_team_id: home.id })).rejects.toThrow('must be different')
  const game = await ds.createGame({ home_team_id: home.id, away_team_id: away.id, rules: { period_ms: 720_000 } })
  expect(game.rules).toMatchObject({ period_ms: 720_000, shot_ms: 24_000 })
  expect(game.clock_ms).toBe(720_000)
  expect(game.on_court_home).toEqual(expect.arrayContaining([h1.id, h2.id]))
  expect(await rosterOf(game.id)).toHaveLength(3) // whole team rosters by default

  // Moving a1 to home and dropping h2 is one save.
  await ds.replaceGameRosters(game.id, { homePlayerIds: [h1.id, a1.id], awayPlayerIds: [] })
  expect(await rosterOf(game.id)).toEqual(
    expect.arrayContaining([
      { player_id: h1.id, side: 'home' },
      { player_id: a1.id, side: 'home' },
    ]),
  )
  expect(await rosterOf(game.id)).toHaveLength(2)

  const updated = await ds.updateGame(game.id, { rules: { foul_out: 6 } })
  expect(updated.rules).toMatchObject({ period_ms: 720_000, foul_out: 6 })

  // Started games keep their players; a scheduled one lets go of a deleted player.
  await ds.updateGame(game.id, { status: 'live' })
  await expect(ds.deletePlayer(h1.id)).rejects.toThrow('a game that has started')
  await ds.updateGame(game.id, { status: 'scheduled' })
  await ds.deletePlayer(a1.id)
  expect(await rosterOf(game.id)).toEqual([{ player_id: h1.id, side: 'home' }])
  await expect(ds.deleteTeam(home.id)).rejects.toThrow('This team has games')

  await ds.deleteGame(game.id)
  expect(await rosterOf(game.id)).toHaveLength(0)
  await ds.deletePlayer(h1.id)
  await ds.deleteTeam(home.id)
  expect((await admin.from('players').select('team_id').eq('id', h2.id).single()).data?.team_id).toBeNull()
})

test('failed roster creation rolls back the game and a corrected retry can reuse its ID', async () => {
  const home = await ds.createTeam({ name: `Rollback Home ${tag}` })
  const away = await ds.createTeam({ name: `Rollback Away ${tag}` })
  const player = await ds.createPlayer({ name: `Rollback Player ${tag}`, team_id: home.id })
  const gameId = randomUUID()
  const game = { id: gameId, home_team_id: home.id, away_team_id: away.id, clock_ms: 0, shot_clock_ms: 0 }

  await expect(ds.createGame(game, {
    homePlayerIds: [player.id],
    awayPlayerIds: [randomUUID()],
  })).rejects.toThrow('A roster player no longer exists.')

  const failedGame = await admin.from('games').select('id').eq('id', gameId).maybeSingle()
  expect(failedGame.error).toBeNull()
  expect(failedGame.data).toBeNull()
  expect(await rosterOf(gameId)).toEqual([])

  const retried = await ds.createGame(game, { homePlayerIds: [player.id], awayPlayerIds: [] })
  expect(retried).toMatchObject({ id: gameId, clock_ms: 0, shot_clock_ms: 0, on_court_away: [] })
  expect(await rosterOf(gameId)).toEqual([{ player_id: player.id, side: 'home' }])
})

test('explicit rosters avoid cross-side duplicates and can be emptied independently', async () => {
  const home = await ds.createTeam({ name: `Explicit Home ${tag}` })
  const away = await ds.createTeam({ name: `Explicit Away ${tag}` })
  const h1 = await ds.createPlayer({ name: `Explicit H1 ${tag}`, team_id: home.id })
  await ds.createPlayer({ name: `Explicit H2 ${tag}`, team_id: home.id })
  const a1 = await ds.createPlayer({ name: `Explicit A1 ${tag}`, team_id: away.id })
  const game = await ds.createGame(
    { home_team_id: home.id, away_team_id: away.id },
    { homePlayerIds: [h1.id], awayPlayerIds: [h1.id, a1.id] },
  )
  expect(game).toMatchObject({ on_court_home: [h1.id], on_court_away: [a1.id] })
  expect(await rosterOf(game.id)).toEqual(expect.arrayContaining([
    { player_id: h1.id, side: 'home' },
    { player_id: a1.id, side: 'away' },
  ]))

  await ds.replaceGameRosters(game.id, { homePlayerIds: [h1.id], awayPlayerIds: [a1.id, a1.id] })
  expect(await rosterOf(game.id)).toHaveLength(2)
  await ds.replaceGameRosters(game.id, { homePlayerIds: [], awayPlayerIds: [a1.id] })
  expect(await rosterOf(game.id)).toEqual([{ player_id: a1.id, side: 'away' }])
})

const lineupsOf = async (gameId: string) => {
  const { data, error } = await admin.from('games').select('on_court_home, on_court_away').eq('id', gameId).single()
  if (error) throw error
  return data
}

test('an invalid roster replacement changes neither roster nor lineup', async () => {
  const home = await ds.createTeam({ name: `Atomic Home ${tag}` })
  const away = await ds.createTeam({ name: `Atomic Away ${tag}` })
  const h1 = await ds.createPlayer({ name: `Atomic H1 ${tag}`, team_id: home.id })
  const h2 = await ds.createPlayer({ name: `Atomic H2 ${tag}`, team_id: home.id })
  const a1 = await ds.createPlayer({ name: `Atomic A1 ${tag}`, team_id: away.id })
  const game = await ds.createGame({ home_team_id: home.id, away_team_id: away.id })
  const roster = await rosterOf(game.id)
  const lineups = await lineupsOf(game.id)
  expect(lineups).toEqual({ on_court_home: [h1.id, h2.id], on_court_away: [a1.id] })

  // A missing player on away must not wipe home (the old per-side save deleted home first).
  await expect(ds.replaceGameRosters(game.id, { homePlayerIds: [h2.id], awayPlayerIds: [a1.id, randomUUID()] }))
    .rejects.toThrow('A roster player no longer exists.')
  await expect(ds.replaceGameRosters(game.id, { homePlayerIds: [h1.id, a1.id], awayPlayerIds: [a1.id] }))
    .rejects.toThrow("A player can't be on both rosters.")
  await expect(ds.replaceGameRosters(randomUUID(), { homePlayerIds: [], awayPlayerIds: [] }))
    .rejects.toThrow('This game no longer exists.')

  expect(await rosterOf(game.id)).toEqual(expect.arrayContaining(roster))
  expect(await rosterOf(game.id)).toHaveLength(roster.length)
  expect(await lineupsOf(game.id)).toEqual(lineups)
})

test('removing or moving a player prunes them from the saved lineup, keeping order', async () => {
  const home = await ds.createTeam({ name: `Prune Home ${tag}` })
  const away = await ds.createTeam({ name: `Prune Away ${tag}` })
  const [h1, h2, h3] = await Promise.all(
    [1, 2, 3].map((n) => ds.createPlayer({ name: `Prune H${n} ${tag}`, jersey_number: n, team_id: home.id })),
  )
  const a1 = await ds.createPlayer({ name: `Prune A1 ${tag}`, team_id: away.id })
  const game = await ds.createGame(
    { home_team_id: home.id, away_team_id: away.id, on_court_home: [h3.id, h1.id, h2.id], on_court_away: [a1.id] },
    { homePlayerIds: [h1.id, h2.id, h3.id], awayPlayerIds: [a1.id] },
  )

  // Remove h1 from home; move h2 to away (they're on the away roster but not its lineup).
  await ds.replaceGameRosters(game.id, { homePlayerIds: [h3.id], awayPlayerIds: [a1.id, h2.id] })
  expect(await lineupsOf(game.id)).toEqual({ on_court_home: [h3.id], on_court_away: [a1.id] })
  expect(await rosterOf(game.id)).toEqual(expect.arrayContaining([
    { player_id: h3.id, side: 'home' },
    { player_id: a1.id, side: 'away' },
    { player_id: h2.id, side: 'away' },
  ]))
})

async function consoleGame(label: string) {
  const home = await ds.createTeam({ name: `${label} Home ${tag}` })
  const away = await ds.createTeam({ name: `${label} Away ${tag}` })
  const h1 = await ds.createPlayer({ name: `${label} H1 ${tag}`, team_id: home.id })
  const a1 = await ds.createPlayer({ name: `${label} A1 ${tag}`, team_id: away.id })
  return { game: await ds.createGame({ home_team_id: home.id, away_team_id: away.id }), h1, a1 }
}

test('the console runs a game: status, saved clock, PINs, timeouts and voids', async () => {
  const { game, h1, a1 } = await consoleGame('Console')
  expect(await ds.getScorerPinStatus(game.id, 'home')).toMatchObject({ hasPin: false, lastGeneratedPin: null })

  const live = await ds.updateGame(game.id, { status: 'live', period: 2, clock_ms: 312_000, shot_clock_ms: 9_000 })
  expect(live).toMatchObject({ status: 'live', period: 2, clock_ms: 312_000 })

  const first = await ds.setScorerPin(game.id, 'home')
  expect(first).toMatch(/^\d{4}$/)
  const second = await ds.setScorerPin(game.id, 'home')
  const status = await ds.getScorerPinStatus(game.id, 'home')
  expect(status).toMatchObject({ hasPin: true, locked: false, expired: false, lastGeneratedPin: second })
  expect(Date.parse(status.expiresAt!)).toBeGreaterThan(Date.now())
  expect((await ds.getScorerPinStatus(game.id, 'away')).hasPin).toBe(false)

  // No clock or lineup passed: the event takes the game's saved state, as record_event does.
  const timeout = await ds.recordOrganizerEvent(game.id, 'away', { type: 'timeout' })
  expect(timeout).toMatchObject({
    side: 'away', player_id: null, period: 2, clock_ms: 312_000,
    on_court_home: [h1.id], on_court_away: [a1.id], voided: false,
  })
  const shot = await ds.recordOrganizerEvent(game.id, 'home', {
    type: 'fg3_made', player_id: h1.id, period: 2, clock_ms: 300_000,
    on_court_home: [h1.id], on_court_away: [a1.id], shot_x: 0, shot_y: 9,
  })
  await expect(ds.recordOrganizerEvent(game.id, 'home', { type: 'ft_made', player_id: h1.id, shot_x: 0, shot_y: 2 }))
    .rejects.toThrow('Only field goals take a shot location')

  expect((await ds.voidOrganizerEvent(shot.id)).voided).toBe(true)
  const bundle = await ds.getGameBundle(game.id)
  expect(bundle?.events.map((e) => [e.type, e.voided])).toEqual([['timeout', false], ['fg3_made', true]])
  expect(bundle?.game).toMatchObject({ home_points: 0, away_points: 0 })
})

test('PIN status distinguishes the lockout threshold and expiry, and reissuing clears both', async () => {
  const { game } = await consoleGame('PIN thresholds')
  await ds.setScorerPin(game.id, 'home')
  await ds.setScorerPin(game.id, 'away')

  const updateHomePin = async (patch: { failed_attempts: number; expires_at?: string }) => {
    const { error } = await admin.from('game_scorer_pins').update(patch).eq('game_id', game.id).eq('side', 'home')
    if (error) throw error
  }
  await updateHomePin({ failed_attempts: 9 })
  expect(await ds.getScorerPinStatus(game.id, 'home')).toMatchObject({ hasPin: true, locked: false, expired: false })
  await updateHomePin({ failed_attempts: 10 })
  expect(await ds.getScorerPinStatus(game.id, 'home')).toMatchObject({ hasPin: true, locked: true, expired: false })
  await updateHomePin({ failed_attempts: 10, expires_at: '2000-01-01T00:00:00Z' })
  expect(await ds.getScorerPinStatus(game.id, 'home')).toMatchObject({ hasPin: true, locked: true, expired: true })
  expect(await ds.getScorerPinStatus(game.id, 'away')).toMatchObject({ hasPin: true, locked: false, expired: false })

  const pin = await ds.setScorerPin(game.id, 'home')
  expect(await ds.getScorerPinStatus(game.id, 'home')).toMatchObject({
    hasPin: true, locked: false, expired: false, lastGeneratedPin: pin,
  })
})

test('a timeout keeps explicit zero and empty values and fills only omitted fields', async () => {
  const { game, h1, a1 } = await consoleGame('Timeout overrides')
  await ds.updateGame(game.id, { status: 'live', period: 3, clock_ms: 125_000 })

  const event = await ds.recordOrganizerEvent(game.id, 'home', { type: 'timeout', clock_ms: 0, on_court_home: [] })
  const bundle = await ds.getGameBundle(game.id)
  expect(bundle?.game).toMatchObject({ clock_ms: 125_000, on_court_home: [h1.id] })
  expect(bundle?.events).toEqual([
    expect.objectContaining({
      id: event.id, side: 'home', type: 'timeout', period: 3, clock_ms: 0,
      on_court_home: [], on_court_away: [a1.id], player_id: null, shot_x: null, shot_y: null,
    }),
  ])
})

const joined = (channel: ReturnType<typeof supabase.channel>) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${channel.topic} did not join within 18s`)), 18_000)
    channel.subscribe((state, err) => {
      if (state === 'SUBSCRIBED') { clearTimeout(timer); resolve() }
      if (state === 'CHANNEL_ERROR') { clearTimeout(timer); reject(err ?? new Error(state)) }
    })
  })
const until = async (check: () => boolean, ms = 8_000) => {
  for (const end = Date.now() + ms; !check(); await new Promise((r) => setTimeout(r, 100))) {
    if (Date.now() > end) throw new Error('timed out waiting for Realtime')
  }
}

test('only an organizer console drives the board clock; the board still gets table changes', async () => {
  const { game, h1, a1 } = await consoleGame('Board')
  const topic = `game:${game.id}`
  const anon = () => createClient<Database>(API_URL, ANON_KEY, { auth: { persistSession: false } })

  // A signed-in account that isn't an organizer, to try spoofing with real credentials.
  const stranger = anon()
  const strangerPassword = randomUUID()
  const strangerUser = await admin.auth.admin.createUser({
    email: `stranger-${tag}@example.com`, password: strangerPassword, email_confirm: true,
  })
  if (strangerUser.error) throw strangerUser.error
  await stranger.auth.signInWithPassword({ email: `stranger-${tag}@example.com`, password: strangerPassword })

  const board = anon()
  const clocks: unknown[] = []
  const events: string[] = []
  const boardChannel = board
    .channel(topic, { config: { private: true, postgres_changes_options: { wait: true } } })
    .on('broadcast', { event: 'clock' }, ({ payload }) => clocks.push(payload))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_events', filter: `game_id=eq.${game.id}` },
      (p) => events.push((p.new as { type: string }).type))
  const spoofers = [
    anon().channel(topic, { config: { private: true } }),
    anon().channel(topic), // public channel with the same name
    stranger.channel(topic, { config: { private: true } }),
  ]
  const sub = ds.joinGame(game.id, {})
  try {
    await Promise.all([joined(boardChannel), ...spoofers.map(joined)])
    const spoof = { game: { remainingMs: 1, running: false }, shot: { remainingMs: 1, running: false }, period: 9, possession: null }
    const clock: ClockBroadcast = {
      game: { remainingMs: 431_000, running: true }, shot: { remainingMs: 17_000, running: true },
      period: 3, possession: 'away',
    }
    // The console sends every ~250ms; do the same until the board has heard the organizer.
    const sender = setInterval(() => {
      for (const ch of spoofers) void ch.send({ type: 'broadcast', event: 'clock', payload: spoof })
      sub.sendClock(clock)
    }, 250)
    try {
      await until(() => clocks.length >= 3)
    } finally {
      clearInterval(sender)
    }
    expect(clocks.every((c) => JSON.stringify(c) === JSON.stringify(clock))).toBe(true)

    await ds.recordOrganizerEvent(game.id, 'home', {
      type: 'timeout', period: 1, clock_ms: 0, on_court_home: [h1.id], on_court_away: [a1.id],
    })
    await until(() => events.includes('timeout'))
  } finally {
    sub.leave()
    await Promise.all([board.removeAllChannels(), stranger.removeAllChannels()])
    await admin.auth.admin.deleteUser(strangerUser.data.user.id)
  }
}, 40_000) // Allow the database subscription to start before testing clock and table delivery.

test('a signed-out console sees no PINs and cannot issue PINs or log events', async () => {
  const { game } = await consoleGame('Locked')
  await ds.setScorerPin(game.id, 'home')
  await supabase.auth.signOut()
  try {
    expect(await ds.getScorerPinStatus(game.id, 'home')).toEqual({
      hasPin: false, locked: false, expired: false, expiresAt: null, lastGeneratedPin: null,
    })
    await expect(ds.setScorerPin(game.id, 'away')).rejects.toThrow('Only organizers can make changes')
    await expect(ds.recordOrganizerEvent(game.id, 'home', { type: 'timeout', period: 1, clock_ms: 0 }))
      .rejects.toThrow('Only organizers can make changes')
    await expect(ds.updateGame(game.id, { status: 'final' })).rejects.toThrow('Only organizers can make changes')
  } finally {
    await supabase.auth.signInWithPassword({ email, password })
  }
})

test('scorer phones log in, save lineups, record and undo stats with only a PIN', async () => {
  const { game, h1, a1 } = await consoleGame('Phone')
  const h2 = await ds.createPlayer({ name: `Phone H2 ${tag}`, team_id: game.home_team_id })
  await ds.replaceGameRosters(game.id, { homePlayerIds: [h1.id, h2.id], awayPlayerIds: [a1.id] })
  const homePin = await ds.setScorerPin(game.id, 'home')
  const awayPin = await ds.setScorerPin(game.id, 'away')
  const wrong = (pin: string) => (pin === '0000' ? '1111' : '0000')

  // Phones are not signed in.
  await supabase.auth.signOut()
  try {
    expect(await ds.verifyScorerPin(game.id, 'home', wrong(homePin))).toEqual({ ok: false, reason: 'invalid' })
    expect(await ds.verifyScorerPin(game.id, 'home', homePin)).toEqual({ ok: true, token: expect.stringMatching(/^[0-9a-f]{32}$/) })
    await expect(ds.recordEvent(game.id, 'home', homePin, { type: 'timeout' }))
      .rejects.toThrow("The game isn't live. Wait for the console to start it.")

    await supabase.auth.signInWithPassword({ email, password })
    await ds.updateGame(game.id, { status: 'live', period: 1, clock_ms: 500_000 })
    await supabase.auth.signOut()

    // Home subs h1 out; the away phone's next stat snapshots that saved lineup for +/-.
    expect(await ds.setScorerLineup(game.id, 'home', homePin, [h2.id])).toBe(true)
    expect(await ds.setScorerLineup(game.id, 'home', wrong(homePin), [h1.id])).toBeNull()
    await expect(ds.setScorerLineup(game.id, 'home', homePin, [a1.id]))
      .rejects.toThrow("That player isn't on this team's roster for this game.")
    await expect(ds.setScorerLineup(game.id, 'home', homePin, [h1.id, h1.id]))
      .rejects.toThrow('A lineup is up to 5 different players.')
    const shotId = await ds.recordEvent(game.id, 'away', awayPin, {
      type: 'fg3_made', player_id: a1.id, on_court_away: [a1.id], shot_x: 0, shot_y: 9,
    })
    expect(shotId).toEqual(expect.any(String))
    await expect(ds.recordEvent(game.id, 'away', awayPin, { type: 'fg2_miss', player_id: a1.id }))
      .rejects.toThrow('Tap where the shot was taken.')
    await expect(ds.recordEvent(game.id, 'away', awayPin, { type: 'fg2_made', player_id: h1.id, shot_x: 0, shot_y: 3 }))
      .rejects.toThrow("That player isn't on this team's roster for this game.")
    expect(await ds.recordEvent(game.id, 'away', wrong(awayPin), { type: 'timeout' })).toBeNull()

    // PINs are generated independently, so use a guaranteed non-matching code.
    expect(await ds.voidEvent(shotId!, wrong(awayPin))).toBeNull()
    expect(await ds.voidEvent(shotId!, awayPin)).toBe(true)

    const { data: events, error } = await admin.from('game_events').select('*').eq('game_id', game.id)
    if (error) throw error
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      side: 'away', type: 'fg3_made', period: 1, clock_ms: 500_000,
      on_court_home: [h2.id], on_court_away: [a1.id], voided: true,
    })
  } finally {
    await supabase.auth.signInWithPassword({ email, password })
  }
})

test('an empty saved lineup is used for the opposing phone’s next scoring event', async ({ onTestFinished }) => {
  const { game, h1, a1 } = await consoleGame('Empty lineup')
  await ds.updateGame(game.id, { status: 'live', period: 2 })
  const awayPin = await ds.setScorerPin(game.id, 'away')
  const homePin = await ds.setScorerPin(game.id, 'home')
  onTestFinished(async () => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  })
  await supabase.auth.signOut()
  expect(await ds.setScorerLineup(game.id, 'away', awayPin, [])).toBe(true)
  const id = await ds.recordEvent(game.id, 'home', homePin, {
    type: 'fg2_made', player_id: h1.id, on_court_home: [h1.id], clock_ms: 0, shot_x: 0, shot_y: 3,
  })
  expect(id).toEqual(expect.any(String))

  const bundle = await ds.getGameBundle(game.id)
  expect(bundle?.events).toEqual([expect.objectContaining({
    id, period: 2, clock_ms: 0, on_court_home: [h1.id], on_court_away: [],
  })])
  const { data, error } = await supabase.from('player_game_stats').select('player_id, plus_minus').eq('game_id', game.id)
  if (error) throw error
  expect(data).toHaveLength(2)
  expect(data).toEqual(expect.arrayContaining([
    { player_id: h1.id, plus_minus: 2 },
    { player_id: a1.id, plus_minus: 0 },
  ]))
})

test('a phone can set only its own lineup on a stat; the other side comes from the saved game', async () => {
  const { game, h1, a1 } = await consoleGame('Scope')
  const h2 = await ds.createPlayer({ name: `Scope H2 ${tag}`, team_id: game.home_team_id })
  await ds.replaceGameRosters(game.id, { homePlayerIds: [h1.id, h2.id], awayPlayerIds: [a1.id] })
  await ds.updateGame(game.id, { status: 'live' })
  const pin = await ds.setScorerPin(game.id, 'home')
  await supabase.auth.signOut()
  try {
    // An opposing lineup in the request is ignored, not stored.
    const id = await ds.recordEvent(game.id, 'home', pin, {
      type: 'timeout', on_court_home: [h2.id], on_court_away: [],
    })
    const { data, error } = await admin.from('game_events').select('on_court_home, on_court_away').eq('id', id!).single()
    if (error) throw error
    expect(data).toEqual({ on_court_home: [h2.id], on_court_away: [a1.id] })

    await expect(ds.recordEvent(game.id, 'home', pin, { type: 'timeout', on_court_home: [a1.id] }))
      .rejects.toThrow("That player isn't on this team's roster for this game.")
    await expect(ds.recordEvent(game.id, 'home', pin, { type: 'timeout', on_court_home: [h1.id, h1.id] }))
      .rejects.toThrow('A lineup is up to 5 different players.')
  } finally {
    await supabase.auth.signInWithPassword({ email, password })
  }
})

test('scorer login explains a missing, locked or expired PIN', async () => {
  const { game } = await consoleGame('Reasons')
  expect(await ds.verifyScorerPin(game.id, 'away', '1234')).toEqual({ ok: false, reason: 'missing' })
  const pin = await ds.setScorerPin(game.id, 'home')
  await admin.from('game_scorer_pins').update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
    .eq('game_id', game.id).eq('side', 'home')
  expect(await ds.verifyScorerPin(game.id, 'home', pin)).toEqual({ ok: false, reason: 'expired' })
  await admin.from('game_scorer_pins').update({ expires_at: new Date(Date.now() + 3_600_000).toISOString(), failed_attempts: 9 })
    .eq('game_id', game.id).eq('side', 'home')
  expect(await ds.verifyScorerPin(game.id, 'home', pin === '0000' ? '1111' : '0000')).toEqual({ ok: false, reason: 'locked' })
  expect(await ds.verifyScorerPin(game.id, 'home', pin)).toEqual({ ok: false, reason: 'locked' })
})

test('a signed-out visitor cannot write', async () => {
  const team = await ds.createTeam({ name: `Kept ${tag}` })
  await supabase.auth.signOut()
  try {
    await expect(ds.createTeam({ name: `Nope ${tag}` })).rejects.toThrow('Only organizers can make changes')
    await expect(ds.deleteTeam(team.id)).rejects.toThrow('Only organizers can make changes')
    await expect(ds.updateTeam(team.id, { color: '#000000' })).rejects.toThrow('Only organizers can make changes')
    await expect(ds.replaceGameRosters(randomUUID(), { homePlayerIds: [], awayPlayerIds: [] }))
      .rejects.toThrow('Only organizers can make changes')
  } finally {
    await supabase.auth.signInWithPassword({ email, password })
  }
})
