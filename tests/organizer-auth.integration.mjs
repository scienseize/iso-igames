import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY, MAILPIT_URL } = JSON.parse(
  execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' }),
)
for (const endpoint of [API_URL, MAILPIT_URL]) {
  assert.ok(endpoint, 'Start the local Supabase stack with npm run db:start')
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(endpoint).hostname), 'Use a local test stack')
}

const makeClient = (key = ANON_KEY) => createClient(API_URL, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})
const admin = makeClient(SERVICE_ROLE_KEY)
const emailAddress = () => `auth-test-${randomUUID()}@example.com`
const redirectTo = 'http://localhost:3001/admin'
const requestLink = (client, email) => client.auth.signInWithOtp({
  email,
  options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
})

function inbox(email) {
  const url = new URL('/view/latest.html', MAILPIT_URL)
  url.searchParams.set('query', `to:${email}`)
  return fetch(url)
}

async function magicLink(email) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await inbox(email)
    if (response.ok) {
      const href = (await response.text()).match(/href="([^"]+)"/)?.[1]
      assert.ok(href, 'The sign-in email contains a link')
      const link = new URL(href.replaceAll('&amp;', '&'))
      assert.ok(link.origin === new URL(API_URL).origin, 'The link uses the local Auth endpoint')
      return link
    }
    assert.equal(response.status, 404)
    await delay(100)
  }
  assert.fail('Mailpit did not receive the sign-in email')
}

test('uninvited addresses cannot request a link or sign up', async (t) => {
  const client = makeClient()
  const email = emailAddress()
  const linkRequest = await requestLink(client, email)
  assert.equal(linkRequest.error?.code, 'otp_disabled')
  assert.equal((await inbox(email)).status, 404)

  const signup = await client.auth.signUp({ email, password: randomUUID() })
  if (signup.data.user) {
    const id = signup.data.user.id
    t.after(async () => assert.ifError((await admin.auth.admin.deleteUser(id)).error))
  }
  assert.equal(signup.error?.code, 'signup_disabled')
})

test('an existing account can redeem a magic link, with organizer rights determined by membership', async (t) => {
  const email = emailAddress()
  const { data: { user }, error } = await admin.auth.admin.createUser({ email, email_confirm: true })
  assert.ifError(error)
  t.after(async () => assert.ifError((await admin.auth.admin.deleteUser(user.id)).error))

  const client = makeClient()
  const request = await requestLink(client, email)
  assert.ifError(request.error)
  assert.equal(request.data.session, null)

  const response = await fetch(await magicLink(email), { redirect: 'manual' })
  assert.equal(response.status, 303)
  const destination = new URL(response.headers.get('location'))
  assert.equal(destination.origin + destination.pathname, redirectTo)

  const params = new URLSearchParams(destination.hash.slice(1))
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')
  assert.ok(accessToken && refreshToken, 'Redeeming the link establishes a session')
  const session = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
  assert.ifError(session.error)
  assert.equal(session.data.user?.id, user.id)

  const membership = () => client.from('organizers').select('user_id').eq('user_id', user.id).maybeSingle()
  const spectator = await membership()
  assert.ifError(spectator.error)
  assert.equal(spectator.data, null)

  assert.ifError((await admin.from('organizers').insert({ user_id: user.id })).error)
  const organizer = await membership()
  assert.ifError(organizer.error)
  assert.deepEqual(organizer.data, { user_id: user.id })

  assert.ifError((await admin.from('organizers').delete().eq('user_id', user.id)).error)
  const revoked = await membership()
  assert.ifError(revoked.error)
  assert.equal(revoked.data, null)

  assert.ifError((await client.auth.signOut()).error)
  assert.equal((await client.auth.getSession()).data.session, null)
})
