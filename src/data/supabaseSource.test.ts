import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { supabaseSource } from './supabaseSource'

type AuthUser = { id: string; email?: string }

const { auth, from, select, eq, maybeSingle, channel, removeChannel } = vi.hoisted(() => {
  const maybeSingle = vi.fn()
  const eq = vi.fn(() => ({ maybeSingle }))
  const select = vi.fn(() => ({ eq }))
  return {
    auth: {
      onAuthStateChange: vi.fn<(callback: (event: string, session: { user: AuthUser } | null) => void) => void>(),
      signInWithOtp: vi.fn(),
      signOut: vi.fn(),
    },
    from: vi.fn(() => ({ select })),
    select,
    eq,
    maybeSingle,
    channel: { on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() },
    removeChannel: vi.fn(),
  }
})

vi.mock('../lib/supabase', () => ({
  supabaseConfigured: true,
  supabase: { auth, from, channel: () => channel, removeChannel },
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

test.each([
  ['otp_disabled', 'Signups not allowed for otp', 'This email is not an organizer account.'],
  ['over_email_send_rate_limit', 'Try again later', 'Try again later'],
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
