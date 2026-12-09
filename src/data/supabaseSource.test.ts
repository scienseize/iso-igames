import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { supabaseSource } from './supabaseSource'

type AuthUser = { id: string; email?: string }

const { auth, from, select, eq, maybeSingle, insert, single, rpc, channel, removeChannel } = vi.hoisted(() => {
  const maybeSingle = vi.fn()
  const single = vi.fn()
  const eq = vi.fn(() => ({ maybeSingle, single }))
  const select = vi.fn(() => ({ eq }))
  const insert = vi.fn(() => ({ select: () => ({ single }) }))
  return {
    auth: {
      onAuthStateChange: vi.fn<(callback: (event: string, session: { user: AuthUser } | null) => void) => void>(),
      signInWithOtp: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
    from: vi.fn(() => ({ select, insert })),
    select,
    eq,
    maybeSingle,
    insert,
    single,
    rpc: vi.fn(),
    channel: { on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() },
    removeChannel: vi.fn(),
  }
})

vi.mock('../lib/supabase', () => ({
  supabaseConfigured: true,
  supabase: { auth, from, rpc, channel: () => channel, removeChannel },
}))

const onAuthChange = auth.onAuthStateChange.mock.calls[0][0]
const user = { id: 'account', email: 'organizer@example.com' }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('location', { origin: 'http://localhost:3001' })
  vi.clearAllMocks()
  maybeSingle.mockReset()
})

afterEach(() => {
  onAuthChange('SIGNED_OUT', null)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('requests a link for an existing account without creating a session', async () => {
  auth.signInWithOtp.mockResolvedValueOnce({ error: null })

  await expect(supabaseSource.signInOrganizer('  organizer@example.com  ')).resolves.toBeNull()
  expect(auth.signInWithOtp).toHaveBeenCalledWith({
    email: user.email,
    options: { shouldCreateUser: false, emailRedirectTo: 'http://localhost:3001/admin' },
  })
  expect(supabaseSource.getOrganizerUser()).toBeNull()
})

test('signs in with a password without sending an email', async () => {
  auth.signInWithPassword.mockResolvedValueOnce({ error: null })
  await supabaseSource.signInOrganizer(' organizer@example.com ', ' secret ')
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: user.email, password: ' secret ' })
  expect(auth.signInWithOtp).not.toHaveBeenCalled()

  auth.signInWithPassword.mockResolvedValueOnce({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } })
  await expect(supabaseSource.signInOrganizer(user.email, 'wrong')).rejects.toThrow('Invalid login credentials')
})

test.each([
  ['otp_disabled', 'Signups not allowed for otp', 'This email is not an organizer account.'],
  ['signup_disabled', 'Signups not allowed for this instance', "This account's email isn't confirmed yet."],
  ['over_email_send_rate_limit', 'email rate limit exceeded', 'Use your password, or try again in an hour.'],
  ['unexpected_failure', 'Try again later', 'Try again later'],
])('handles the %s auth error', async (code, message, expected) => {
  auth.signInWithOtp.mockResolvedValueOnce({ error: { code, message } })
  await expect(supabaseSource.signInOrganizer(user.email)).rejects.toThrow(expected)
})

test.each([
  ['a missing organizer row', null, null],
  ['an unsuccessful membership lookup', null, new Error('Unavailable')],
])('keeps an authenticated account read-only with %s', async (_, data, error) => {
  maybeSingle.mockResolvedValueOnce({ data, error })

  onAuthChange('INITIAL_SESSION', { user })
  expect(from).not.toHaveBeenCalled()
  await vi.runAllTimersAsync()

  expect(from).toHaveBeenCalledWith('organizers')
  expect(select).toHaveBeenCalledWith('user_id')
  expect(eq).toHaveBeenCalledWith('user_id', user.id)
  expect(supabaseSource.getOrganizerUser()).toEqual({ ...user, isOrganizer: false })
})

test('keeps the session snapshot stable on token refresh and clears it on sign-out', async () => {
  const listener = vi.fn()
  const unsubscribe = supabaseSource.subscribeAll(listener)
  try {
    maybeSingle.mockResolvedValue({ data: { user_id: user.id }, error: null })
    onAuthChange('SIGNED_IN', { user })
    await vi.runAllTimersAsync()
    const snapshot = supabaseSource.getOrganizerUser()
    expect(snapshot).toEqual({ ...user, isOrganizer: true })

    onAuthChange('TOKEN_REFRESHED', { user: { ...user } })
    await vi.runAllTimersAsync()
    expect(supabaseSource.getOrganizerUser()).toBe(snapshot)
    expect(listener).toHaveBeenCalledTimes(1)

    auth.signOut.mockResolvedValueOnce({ error: null })
    await supabaseSource.signOutOrganizer()
    expect(auth.signOut).toHaveBeenCalledOnce()
    onAuthChange('SIGNED_OUT', null)

    expect(supabaseSource.getOrganizerUser()).toBeNull()
    expect(listener).toHaveBeenCalledTimes(2)
  } finally {
    unsubscribe()
  }
})

test('propagates sign-out failures', async () => {
  const error = new Error('Network unavailable')
  auth.signOut.mockResolvedValueOnce({ error })
  await expect(supabaseSource.signOutOrganizer()).rejects.toBe(error)
})

test.each([
  ['team creation', () => supabaseSource.createTeam({ name: ' \t ' }), 'Team name is required.'],
  ['team rename', () => supabaseSource.updateTeam('team', { name: ' \n ' }), 'Team name is required.'],
  ['player creation', () => supabaseSource.createPlayer({ name: ' \t ' }), 'Player name is required.'],
  ['player rename', () => supabaseSource.updatePlayer('player', { name: ' \n ' }), 'Player name is required.'],
  ['same-team matchup', () => supabaseSource.createGame({ home_team_id: 'team', away_team_id: 'team' }),
    'Home team and away team must be different.'],
] as const)('rejects invalid %s before calling Supabase', async (_, write, message) => {
  await expect(write()).rejects.toThrow(message)
  expect(from).not.toHaveBeenCalled()
})

test('refreshes local subscribers only after a successful admin write', async () => {
  const listener = vi.fn()
  const unsubscribe = supabaseSource.subscribeAll(listener)
  try {
    single.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key' } })
    await expect(supabaseSource.createTeam({ name: '  Ravens  ' })).rejects.toThrow('Team "Ravens" already exists.')
    expect(listener).not.toHaveBeenCalled()

    const team = { id: 'team', name: 'Hornets', color: '#123456' }
    single.mockResolvedValueOnce({ data: team, error: null })
    await expect(supabaseSource.createTeam({ name: '  Hornets  ', color: '#123456' })).resolves.toEqual(team)
    expect(insert).toHaveBeenLastCalledWith({ name: 'Hornets', color: '#123456' })
    expect(listener).toHaveBeenCalledOnce()
  } finally {
    unsubscribe()
  }
})

test('records an explicit zero clock and empty lineups without loading the game', async () => {
  const event = { type: 'timeout' as const, period: 4, clock_ms: 0, on_court_home: [], on_court_away: [] }
  const row = { ...event, game_id: 'game', side: 'away', player_id: null, shot_x: null, shot_y: null }
  single.mockResolvedValueOnce({ data: row, error: null })

  await expect(supabaseSource.recordOrganizerEvent('game', 'away', event)).resolves.toEqual(row)
  expect(from.mock.calls).toEqual([['game_events']])
  expect(insert).toHaveBeenCalledExactlyOnceWith(row)
})

test('does not insert an event when its required game defaults cannot be loaded', async () => {
  single.mockResolvedValueOnce({ data: null, error: { code: 'PGRST116', message: 'No rows' } })

  await expect(supabaseSource.recordOrganizerEvent('missing', 'home', { type: 'timeout' }))
    .rejects.toThrow('Not found')
  expect(from.mock.calls).toEqual([['games']])
  expect(insert).not.toHaveBeenCalled()
})

test('hides a cached PIN when the server returns no visible status', async () => {
  rpc.mockResolvedValueOnce({ data: '0007', error: null })
  await expect(supabaseSource.setScorerPin('cached-game', 'home')).resolves.toBe('0007')
  const expiresAt = '2026-12-03T18:00:00Z'
  maybeSingle.mockResolvedValueOnce({ data: { locked: false, expired: false, expires_at: expiresAt }, error: null })
  rpc.mockReturnValueOnce({ maybeSingle })
  expect(await supabaseSource.getScorerPinStatus('cached-game', 'home')).toMatchObject({
    hasPin: true, expiresAt, lastGeneratedPin: '0007',
  })

  maybeSingle.mockResolvedValueOnce({ data: null, error: null })
  rpc.mockReturnValueOnce({ maybeSingle })
  expect(await supabaseSource.getScorerPinStatus('cached-game', 'home')).toEqual({
    hasPin: false, locked: false, expired: false, expiresAt: null, lastGeneratedPin: null,
  })
})
