// Plays real games in real browsers: one Chrome context each for the laptop console, the big-screen
// board and the two scorer phones, against a production build and the local Supabase stack.
// Run with `npm run test:game` (needs `npm run db:start` and Google Chrome; the QR scan
// uses BarcodeDetector, which Chrome has on macOS but not on Linux CI). It makes its own teams,
// game and organizer and deletes them afterwards; existing data is left alone.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' }),
)
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(API_URL).hostname), 'Use a local test stack')

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(API_URL, SERVICE_ROLE_KEY, noSession)
const anon = createClient(API_URL, ANON_KEY, noSession)
const ok = ({ data, error }) => {
  assert.ifError(error)
  return data
}

const outDir = mkdtempSync(join(tmpdir(), 'ballgame-e2e-'))
const tag = randomUUID().slice(0, 8)
const created = { teams: [], games: [] }
const contexts = []
let server, browser, origin, userId, session

before(async () => {
  Object.assign(process.env, { VITE_SUPABASE_URL: API_URL, VITE_SUPABASE_ANON_KEY: ANON_KEY })
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } })
  server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 4317, host: 'localhost' } })
  origin = server.resolvedUrls.local[0].replace(/\/$/, '')
  browser = await chromium.launch({ channel: 'chrome' })

  // An organizer, signed in the way supabase-js stores it, so the console opens unlocked.
  const credentials = { email: `game-sim-${tag}@example.com`, password: randomUUID() }
  userId = ok(await admin.auth.admin.createUser({ ...credentials, email_confirm: true })).user.id
  ok(await admin.from('organizers').insert({ user_id: userId }))
  session = new Map()
  const storage = {
    getItem: (k) => session.get(k) ?? null,
    setItem: (k, v) => void session.set(k, v),
    removeItem: (k) => void session.delete(k),
  }
  const organizer = createClient(API_URL, ANON_KEY, { auth: { storage, autoRefreshToken: false } })
  ok(await organizer.auth.signInWithPassword(credentials))
})

afterEach(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.close()))
})

after(async () => {
  await browser?.close()
  await server?.close()
  rmSync(outDir, { recursive: true, force: true })
  if (created.games.length) ok(await admin.from('games').delete().in('id', created.games))
  if (created.teams.length) {
    ok(await admin.from('players').delete().in('team_id', created.teams))
    ok(await admin.from('teams').delete().in('id', created.teams))
  }
  if (userId) assert.ifError((await admin.auth.admin.deleteUser(userId)).error)
})

// ---------------------------------------------------------------- fixtures

/** Two teams of 8 (jerseys 1-8, the first five start) and one scheduled game under FIBA rules. */
async function newGame(patch = {}) {
  const n = randomUUID().slice(0, 4)
  const teams = ok(
    await admin
      .from('teams')
      .insert([{ name: `Sim Home ${n}`, color: '#1f4e9c' }, { name: `Sim Away ${n}`, color: '#d98c00' }])
      .select(),
  )
  created.teams.push(...teams.map((t) => t.id))
  const roster = {}
  for (const [i, side] of ['home', 'away'].entries()) {
    const rows = Array.from({ length: 8 }, (_, k) => ({ name: `${side} Player${k + 1}`, jersey_number: k + 1, team_id: teams[i].id }))
    roster[side] = ok(await admin.from('players').insert(rows).select()).sort((a, b) => a.jersey_number - b.jersey_number)
  }
  const starters = (side) => roster[side].slice(0, 5).map((p) => p.id)
  const game = ok(
    await admin
      .from('games')
      .insert({
        home_team_id: teams[0].id, away_team_id: teams[1].id, scheduled_at: new Date().toISOString(),
        on_court_home: starters('home'), on_court_away: starters('away'), ...patch,
      })
      .select()
      .single(),
  )
  created.games.push(game.id)
  ok(await admin.from('game_players').insert(['home', 'away'].flatMap((side) => roster[side].map((p) => ({ game_id: game.id, player_id: p.id, side })))))
  return { id: game.id, roster, teams: { home: teams[0], away: teams[1] } }
}

const events = async (g) => ok(await admin.from('game_events').select('*').eq('game_id', g.id).order('created_at'))
const live = async (g) => (await events(g)).filter((e) => !e.voided)
const row = async (g) => ok(await admin.from('games').select('*').eq('id', g.id).single())

/** Poll until the check passes; the last failure is the one reported. */
async function eventually(check, ms = 5_000) {
  const end = Date.now() + ms
  for (;;) {
    try {
      return await check()
    } catch (err) {
      if (Date.now() > end) throw err
      await delay(100)
    }
  }
}

// ---------------------------------------------------------------- devices

async function device(options) {
  const ctx = await browser.newContext(options)
  contexts.push(ctx)
  ctx.setDefaultTimeout(8_000)
  // Count horns: buzz() starts two oscillators each time.
  await ctx.addInitScript(() => {
    window.horns = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      window.horns += 0.5
      return start.apply(this, args)
    }
  })
  const page = await ctx.newPage()
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(String(e)))
  return page
}

const text = (page, selector) => page.locator(selector).first().innerText()
/** "9:58" or "4.2" to seconds. */
const seconds = (s) => s.split(':').reduce((total, part) => total * 60 + Number(part), 0)

function consoleKit(page, g) {
  return Object.assign(page, {
    open: async () => {
      await page.goto(`${origin}/console/${g.id}`)
      await page.getByText('01 · TIMING').waitFor()
    },
    clock: async () => seconds(await text(page, '.desk-digits-game')),
    setClock: async (value) => {
      await page.getByLabel(/Set exact game clock/).fill(value)
      await page.getByRole('button', { name: 'Set', exact: true }).click()
    },
    start: async () => {
      await page.getByRole('button', { name: 'Start game' }).click()
      await page.getByRole('button', { name: 'End game' }).waitFor()
    },
    period: (name) => page.locator('.desk-period-strip').getByRole('button', { name, exact: true }).click(),
    pin: async (side) => {
      const card = page.locator('.qr-col').nth(side === 'home' ? 0 : 1)
      await card.getByRole('button', { name: /Gen PIN|New PIN/ }).click()
      return (await card.locator('.qr-pin-digits').innerText()).trim()
    },
    /** What a phone camera reads off the laptop screen. */
    scanQr: async (side) => {
      const shot = await page.locator('.qr-code-box img').nth(side === 'home' ? 0 : 1).screenshot()
      return page.evaluate(async (b64) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob()
        const codes = await new BarcodeDetector({ formats: ['qr_code'] }).detect(await createImageBitmap(blob))
        return codes[0]?.rawValue
      }, shot.toString('base64'))
    },
  })
}

async function openConsole(g) {
  const page = await device({
    viewport: { width: 1440, height: 900 },
    storageState: { cookies: [], origins: [{ origin, localStorage: [...session].map(([name, value]) => ({ name, value })) }] },
  })
  page.on('dialog', (d) => d.accept()) // "End the game?"
  consoleKit(page, g)
  await page.open()
  return page
}

async function openBoard(g) {
  const page = await device({ viewport: { width: 1920, height: 1080 } })
  // setOffline() leaves open WebSockets alone, so route them to be able to cut the live feed too.
  let down = false
  const sockets = new Set()
  await page.routeWebSocket(/realtime/, (ws) => {
    if (down) return void ws.close()
    ws.connectToServer()
    sockets.add(ws)
  })
  await page.goto(`${origin}/board/${g.id}`)
  await page.locator('.board-clock-digits').waitFor()
  return Object.assign(page, {
    clock: async () => seconds(await text(page, '.board-clock-digits')),
    score: async () => (await page.locator('.board-score-digits').allInnerTexts()).map(Number),
    drop: async () => {
      down = true
      await page.context().setOffline(true)
      for (const ws of sockets) await ws.close()
      sockets.clear()
    },
    restore: async () => {
      down = false
      await page.context().setOffline(false)
    },
  })
}

const KEYS = {
  ft_made: 'FT Make', ft_miss: 'FT Miss',
  oreb: 'OREB', dreb: 'DREB', ast: 'AST', stl: 'STL', blk: 'BLK', tov: 'TOV', foul: 'FOUL', timeout: 'T.O.',
}

async function openPhone(url, pin) {
  const page = await device({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const digit = (d) => page.locator('.pin-keypad').getByRole('button', { name: d, exact: true })
  Object.assign(page, {
    enterPin: async (code) => {
      for (const d of code) await digit(d).tap()
    },
    select: (jersey) => page.locator('.scorer-player-tile', { hasText: new RegExp(`#${jersey}(?!\\d)`) }).tap(),
    key: (type) => page.locator('.console-key', { hasText: KEYS[type] }).first(),
    /** Tap a court position given in metres, through the SVG's own transform. */
    tapCourt: async ([x, y]) => {
      const svg = page.locator('.shot-picker-svg')
      await svg.scrollIntoViewIfNeeded()
      const at = await svg.evaluate((el, [mx, my]) => {
        const flipped = el.querySelector(':scope > g').hasAttribute('transform')
        const sy = 15 + (14 - my) * 30
        const p = new DOMPoint(15 + (mx + 7.5) * 30, flipped ? 450 - sy : sy).matrixTransform(el.getScreenCTM())
        return [p.x, p.y]
      }, [x, y])
      await page.touchscreen.tap(...at)
    },
    /** Select the player, then tap the stat, or the court and Made/Miss for a field goal, and wait for the save. */
    record: async (jersey, type, spot) => {
      if (jersey !== null) await page.select(jersey)
      const saved = page.waitForResponse((r) => r.url().includes('/rpc/record_event'))
      if (spot) {
        await page.tapCourt(spot)
        await page.locator(`.shot-commit-btn.${type.endsWith('_made') ? 'key-score' : 'key-miss'}`).tap()
      } else await page.key(type).tap()
      const res = await saved
      assert.equal(res.status(), 200, `${type} by #${jersey}: ${await res.text()}`)
      await delay(200) // the same key again any sooner is taken for a double tap
      return res.json()
    },
    sub: async (out, into) => {
      const saved = page.waitForResponse((r) => r.url().includes('/rpc/set_lineup'))
      await page.locator('.scorer-mini-btn', { hasText: 'Sub' }).tap()
      await page.select(out)
      await page.locator('.scorer-bench-btn', { hasText: new RegExp(`#${into}(?!\\d)`) }).tap()
      await page.getByRole('button', { name: 'Done', exact: true }).tap()
      assert.equal((await saved).status(), 200)
    },
    score: async () => (await page.locator('.scorer-score-pill').innerText()).split('–').map((s) => Number(s.trim())),
  })
  await page.goto(url)
  await digit('1').waitFor()
  if (pin) {
    await page.enterPin(pin)
    await page.locator('.scorer-court-grid').waitFor()
  }
  return page
}

/** A live game with the console open and, per side asked for, an unlocked phone. */
async function tipOff(sides = ['home'], patch) {
  const g = await newGame(patch)
  const desk = await openConsole(g)
  await desk.start()
  const phones = {}
  for (const side of sides) {
    const pin = await desk.pin(side)
    phones[side] = Object.assign(await openPhone(`${origin}/score/${g.id}/${side}`, pin), { pin })
  }
  return { g, desk, ...phones }
}

// ---------------------------------------------------------------- the game

const RIM = [0.5, 2.5]
const ELBOW = [2.4, 5.6]
const TOP = [0, 9]
const CORNER = [7, 1]
const PTS = { fg2_made: 2, fg3_made: 3, ft_made: 1 }

// Each step: [side, jersey, stat, court spot]. ['sub', side, out, in] substitutes.
const SCRIPT = {
  Q1: [
    ['home', 1, 'fg2_made', RIM], ['home', 2, 'ast'], ['away', 3, 'fg3_miss', TOP], ['home', 5, 'dreb'],
    ['home', 3, 'fg3_made', CORNER], ['away', 1, 'fg2_made', ELBOW], ['away', 2, 'ast'],
    ['home', 4, 'foul'], ['away', 5, 'ft_made'], ['away', 5, 'ft_miss'], ['home', 5, 'dreb'], ['home', 1, 'tov'], ['away', 4, 'stl'],
  ],
  Q2: [
    ['sub', 'home', 1, 6], ['sub', 'away', 5, 7],
    ['home', 6, 'fg3_made', TOP], ['away', 7, 'fg2_made', RIM], ['home', 2, 'fg2_miss', ELBOW], ['away', 3, 'blk'], ['home', 6, 'oreb'],
    ['home', 4, 'foul'], ['home', 4, 'foul'], ['home', 3, 'foul'], ['home', 2, 'foul'], ['away', 7, 'ft_made'], ['away', 7, 'ft_made'],
  ],
  Q3: [
    ['sub', 'home', 6, 1], ['away', 1, 'fg3_made', TOP], ['home', 1, 'fg2_made', RIM], ['away', 2, 'foul'], ['home', 1, 'ft_made'],
    ['away', 4, 'tov'], ['home', 3, 'stl'],
  ],
  Q4: [['away', 1, 'fg2_made', RIM], ['home', 5, 'fg2_miss', RIM], ['away', 7, 'dreb'], ['away', 2, 'foul'], ['home', 5, 'ft_made']],
  OT: [['home', 3, 'fg3_made', TOP], ['away', 1, 'fg2_made', RIM]],
}

test('a full game: QR, PINs, four quarters, overtime, final box score', { timeout: 240_000 }, async () => {
  const g = await newGame()
  const desk = await openConsole(g)
  const board = await openBoard(g)
  await desk.start()

  // Phones join the way scorers do: scan the QR off the laptop, then type the PIN.
  const phone = {}
  for (const side of ['home', 'away']) {
    const url = await desk.scanQr(side)
    assert.equal(url, `${origin}/score/${g.id}/${side}`)
    phone[side] = await openPhone(url, await desk.pin(side))
  }

  // The test keeps its own book, from the script alone.
  const book = { score: { home: 0, away: 0 }, periods: {}, players: new Map() }
  const court = { home: [1, 2, 3, 4, 5], away: [1, 2, 3, 4, 5] }
  const line = (side, jersey) => {
    const id = g.roster[side][jersey - 1].id
    if (!book.players.has(id)) book.players.set(id, { points: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fga: 0, plus_minus: 0 })
    return book.players.get(id)
  }
  const tally = (q, side, jersey, type) => {
    const l = line(side, jersey)
    const pts = PTS[type] ?? 0
    l.points += pts
    if (type.startsWith('fg')) l.fga++
    if (type.endsWith('reb')) l.reb++
    if (type === 'foul') l.pf++
    if (['ast', 'stl', 'blk', 'tov'].includes(type)) l[type]++
    book.score[side] += pts
    const per = (book.periods[q] ??= { home: 0, away: 0 })
    per[side] += pts
    if (pts) for (const s of ['home', 'away']) for (const j of court[s]) line(s, j).plus_minus += s === side ? pts : -pts
  }
  const agree = (where) =>
    eventually(async () => {
      const want = [book.score.home, book.score.away]
      assert.deepEqual(await board.score(), want, `board score ${where}`)
      assert.deepEqual((await desk.locator('.desk-team-pts').allInnerTexts()).map(Number), want, `console score ${where}`)
      for (const side of ['home', 'away']) assert.deepEqual(await phone[side].score(), want, `${side} phone score ${where}`)
    })

  for (const [i, [q, steps]] of Object.entries(SCRIPT).entries()) {
    if (i > 0) await desk.period(q === 'OT' ? '+OT' : q)
    const full = q === 'OT' ? 300 : 600
    await eventually(async () => assert.equal(await board.clock(), full, 'the board shows a fresh period clock'))

    await desk.keyboard.press('Space')
    await eventually(async () => assert.ok((await board.clock()) < full, 'the board clock runs'))
    for (const step of steps) {
      if (step[0] === 'sub') {
        const [, side, out, into] = step
        await phone[side].sub(out, into)
        court[side] = court[side].map((j) => (j === out ? into : j))
        continue
      }
      const [side, jersey, type, spot] = step
      await phone[side].record(jersey, type, spot)
      tally(q, side, jersey, type)
    }
    await agree(`during ${q}`)
    const drift = Math.abs((await desk.clock()) - (await board.clock()))
    assert.ok(drift <= 1, `board is ${drift}s away from the console`)

    if (q === 'Q1') {
      // A wrong stat, undone on the phone.
      await phone.home.record(2, 'fg2_made', RIM)
      await eventually(async () => assert.equal((await board.score())[0], book.score.home + 2))
      await phone.home.locator('.armed-undo-btn').tap()
      await agree('after an undo')
    }
    if (q === 'Q2') {
      assert.equal(await board.locator('.board-fouls-group--home.penalty').count(), 1, 'home is in the bonus')
      await desk.getByRole('button', { name: 'Call Away T.O.' }).click()
      await board.getByText(/TIMEOUT · SIM AWAY/).waitFor()
      await desk.getByRole('button', { name: 'End timeout' }).click()
      await board.getByText(/TIMEOUT · SIM AWAY/).waitFor({ state: 'detached' })
      await desk.keyboard.press('Space')
    }

    // Run out the period.
    const horns = await desk.evaluate(() => window.horns)
    await desk.setClock('1')
    await eventually(async () => assert.equal(await board.clock(), 0))
    await eventually(async () => assert.ok((await desk.evaluate(() => window.horns)) > horns, 'the horn sounds'))
    await eventually(async () => assert.deepEqual([(await row(g)).clock_ms, (await row(g)).period], [0, i + 1]))
    if (q === 'Q4') assert.equal(book.score.home, book.score.away, 'the script ties regulation')
  }

  await desk.getByRole('button', { name: 'End game' }).click()
  await eventually(async () => assert.equal((await row(g)).status, 'final'))

  // The database agrees with the test's own book...
  const score = ok(await anon.from('game_score').select('*').eq('game_id', g.id).single())
  assert.deepEqual([score.home_points, score.away_points], [book.score.home, book.score.away])
  const box = ok(await anon.from('player_game_stats').select('*').eq('game_id', g.id))
  assert.equal(box.length, 16)
  for (const l of box) {
    const want = book.players.get(l.player_id) ?? { points: 0, plus_minus: 0 }
    for (const [k, v] of Object.entries(want)) assert.equal(l[k], v, `${k} for ${l.player_id}`)
  }
  for (const p of ok(await anon.from('team_period_stats').select('*').eq('game_id', g.id))) {
    assert.equal(p.points, book.periods[Object.keys(SCRIPT)[p.period - 1]][p.side], `${p.side} points in period ${p.period}`)
  }
  // ...and so does the public page a fan opens afterwards.
  const fan = await device({ viewport: { width: 1280, height: 900 } })
  await fan.goto(`${origin}/games/${g.id}`)
  await eventually(async () => {
    const totals = await fan.locator('.period-table tbody .box-pts-cell').allInnerTexts()
    assert.deepEqual(totals.map(Number), [book.score.home, book.score.away])
  })
  for (const page of [desk, board, phone.home, phone.away, fan]) assert.deepEqual(page.problems, [])
})

// ---------------------------------------------------------------- what goes wrong courtside

const wrongPin = (pin) => String((Number(pin) + 1) % 10_000).padStart(4, '0')
const REST = /\/rest\/v1\//

test('reloading the console while the clock runs keeps the game time', { timeout: 60_000 }, async () => {
  const { g, desk } = await tipOff([])
  const board = await openBoard(g)
  await desk.keyboard.press('Space')
  await delay(5_000)
  const before = await desk.clock()
  await desk.reload()
  await desk.locator('.desk-digits-game').waitFor()
  await delay(500)
  const [onDesk, onBoard] = [await desk.clock(), await board.clock()]
  assert.ok(onDesk <= before, `the console clock went from ${before}s back up to ${onDesk}s (board: ${onBoard}s)`)
})

test('a failed refresh does not take down the console, board or phone mid-game', { timeout: 60_000 }, async () => {
  const { g, desk, home } = await tipOff()
  const board = await openBoard(g)
  await desk.keyboard.press('Space')
  // Reads fail for a while (venue wifi, a slow database) as a stat arrives.
  for (const page of [desk, board, home]) {
    await page.route(REST, (r) => (r.request().method() === 'GET' ? r.abort() : r.continue()))
  }
  await home.record(1, 'ft_made')
  await delay(10_000) // past the 1s refetch delay and any client retries
  const gone = []
  if (!(await desk.locator('.desk-digits-game').count())) gone.push('console')
  if (!(await board.locator('.board-clock-digits').count())) gone.push('board')
  if (!(await home.locator('.scorer-court-grid').count())) gone.push('phone')
  assert.deepEqual(gone, [], 'screens replaced by an error page')
})

test('a stranger guessing PINs cannot lock out the scorer', { timeout: 60_000 }, async () => {
  const { g, home } = await tipOff()
  await home.record(1, 'ft_made')
  for (let i = 0; i < 10; i++) {
    ok(await anon.rpc('verify_scorer_pin', { p_game_id: g.id, p_side: 'home', p_pin: wrongPin(home.pin) }))
  }
  await home.record(1, 'ft_made')
  assert.equal((await live(g)).length, 2, 'the scorer with the right PIN was rejected')
})

test('a timeout called on a phone stops the clock', { timeout: 60_000 }, async () => {
  const { g, desk, home } = await tipOff()
  const board = await openBoard(g)
  await desk.keyboard.press('Space')
  await home.record(null, 'timeout')
  await delay(1_000)
  assert.equal(await desk.locator('.desk-led-cell.running').count(), 0, 'the clocks are still running')
  await board.getByText(/TIMEOUT ·/).waitFor({ timeout: 1_000 })
})

test('holding Space down toggles the clock once', { timeout: 60_000 }, async () => {
  const { desk } = await tipOff([])
  for (let i = 0; i < 4; i++) await desk.keyboard.down('Space') // the first press, then auto-repeat
  await desk.keyboard.up('Space')
  assert.equal(await desk.locator('.desk-led-cell.running').count(), 2, 'the clocks should be running')
})

test('quick taps on a slow connection are all recorded', { timeout: 60_000 }, async () => {
  const { g, home } = await tipOff()
  await home.route(/record_event/, async (r) => {
    await delay(800)
    await r.continue()
  })
  for (const [jersey, type] of [[5, 'dreb'], [1, 'ast'], [2, 'stl']]) {
    await home.select(jersey)
    const key = await home.key(type).boundingBox()
    await home.touchscreen.tap(key.x + key.width / 2, key.y + key.height / 2)
    await delay(150)
  }
  await delay(4_000)
  assert.deepEqual((await live(g)).map((e) => e.type), ['dreb', 'ast', 'stl'])
})

test('a stat entered while the phone is offline is sent when it reconnects', { timeout: 60_000 }, async () => {
  const { g, home } = await tipOff()
  await home.context().setOffline(true)
  await home.select(3)
  await home.key('stl').tap()
  await delay(2_000)
  await home.context().setOffline(false)
  await eventually(async () => assert.equal((await live(g)).length, 1), 8_000)
})

test('resending after a lost reply does not count the basket twice', { timeout: 60_000 }, async () => {
  const { g, home } = await tipOff()
  // The server saves the stat, but the reply never reaches the phone.
  await home.route(/record_event/, async (r) => {
    await r.fetch()
    await r.abort()
  }, { times: 1 })
  await home.select(1)
  await home.key('ft_made').tap()
  // The phone sends it again by itself.
  const resent = await home.waitForResponse((r) => r.url().includes('/rpc/record_event'))
  assert.equal(resent.status(), 200)
  await delay(1_500)
  assert.equal((await live(g)).length, 1)
  await eventually(async () => assert.deepEqual(await home.score(), [1, 0]))
})

test('a board that lost its connection catches up on its own', { timeout: 60_000 }, async () => {
  const { g, desk, home } = await tipOff()
  const board = await openBoard(g)
  await home.record(1, 'ft_made')
  await eventually(async () => assert.deepEqual(await board.score(), [1, 0]))
  await delay(2_500) // let the refetch for that stat finish, or its retry would hide the problem
  await board.drop()
  await home.record(1, 'ft_made')
  await desk.setClock('7:00')
  await delay(2_000)
  await board.restore()
  await eventually(async () => assert.equal(await board.clock(), 420, 'the live feed is back'), 30_000)
  await eventually(async () => assert.deepEqual(await board.score(), [2, 0], 'the clock is live again but the score is stale'))
})

test('the result cannot be changed from a phone after the final buzzer', { timeout: 60_000 }, async () => {
  const { g, desk, home } = await tipOff()
  await home.record(1, 'ft_made')
  await desk.getByRole('button', { name: 'End game' }).click()
  await home.getByText(/Game status is/).waitFor()
  await home.locator('.armed-undo-btn').tap({ timeout: 2_000 }).catch(() => {})
  const [{ id }] = await live(g)
  const { error } = await anon.rpc('void_event', { p_event_id: id, p_pin: home.pin })
  assert.match(error?.message ?? '', /not live/)
  assert.equal((await live(g)).length, 1, 'the phone removed a point from a final game')
})

test('locking the phone clears the PIN so it can be typed again', { timeout: 60_000 }, async () => {
  const { home } = await tipOff()
  await home.getByRole('button', { name: 'Lock', exact: true }).tap()
  assert.equal((await home.locator('.pin-dots').innerText()).replace(/\s/g, ''), '', 'the old PIN is still on screen')
  await home.enterPin(home.pin)
  await home.locator('.scorer-court-grid').waitFor({ timeout: 3_000 })
})

test('a failed PIN check on a bad connection says so', { timeout: 60_000 }, async () => {
  const { g, desk } = await tipOff([])
  const pin = await desk.pin('home')
  const phone = await openPhone(`${origin}/score/${g.id}/home`)
  await phone.context().setOffline(true)
  await phone.enterPin(pin)
  await phone.locator('.alert-error').waitFor({ timeout: 4_000 })
})

test('the console can still show the PIN after a reload', { timeout: 60_000 }, async () => {
  const { desk, home } = await tipOff()
  await desk.reload()
  await desk.locator('.qr-pin-col').first().getByText('ACTIVE').or(desk.locator('.qr-pin-digits').first()).waitFor()
  assert.equal(await desk.locator('.qr-pin-digits').count(), 1, `shows "ACTIVE" instead of ${home.pin}`)
})

test('a player who fouled out cannot be given more stats', { timeout: 60_000 }, async () => {
  const { g, home } = await tipOff()
  for (let i = 0; i < 5; i++) await home.record(4, 'foul')
  await home.locator('.scorer-player-tile.foul-out').waitFor()
  await home.key('foul').tap({ timeout: 2_000 }).catch(() => {})
  await delay(1_000)
  assert.equal((await live(g)).length, 5, 'a 6th foul was recorded')
})

test('a phone cannot call more timeouts than the team has', { timeout: 60_000 }, async () => {
  const { g, desk, home } = await tipOff()
  for (let i = 0; i < 2; i++) {
    await home.record(null, 'timeout')
    await desk.getByRole('button', { name: 'End timeout' }).click()
  }
  await home.getByText('0 left').waitFor()
  await home.key('timeout').tap({ timeout: 2_000 }).catch(() => {})
  await delay(1_000)
  assert.equal((await live(g)).length, 2, 'a 3rd first-half timeout was recorded')
})

test('a second console does not fight the first over the clock', { timeout: 60_000 }, async () => {
  const { g, desk } = await tipOff([])
  const board = await openBoard(g)
  await desk.setClock('5:00')
  await desk.keyboard.press('Space')
  await desk.keyboard.press('Space')
  await desk.keyboard.press('Space')
  await delay(3_000)
  const second = await openConsole(g) // e.g. an organizer checks the console on another laptop
  const seen = []
  for (let i = 0; i < 30; i++) {
    seen.push(await board.clock())
    await delay(100)
  }
  const jumps = seen.filter((s, i) => i > 0 && s > seen[i - 1]).length
  assert.equal(jumps, 0, `the board clock jumped back up ${jumps} times in 3s: ${seen.join(' ')}`)

  // If the first laptop is in trouble, the second can take the clock over, and only it then drives.
  await second.getByRole('button', { name: 'Take over' }).click()
  await desk.getByRole('button', { name: 'Take over' }).waitFor()
  await second.keyboard.press('Space') // stop
  await second.setClock('3:00')
  await eventually(async () => assert.deepEqual([await board.clock(), await desk.clock()], [180, 180]))
  await delay(2_000)
  assert.deepEqual([await board.clock(), await desk.clock()], [180, 180])
})

test('the horn sounds and the period is saved while the console tab is in the background', { timeout: 60_000 }, async () => {
  const { g, desk } = await tipOff([])
  await desk.setClock('3')
  await desk.keyboard.press('Space')
  await delay(300)
  // Browsers stop animation frames in a hidden or fully covered window. Playwright keeps every page
  // visible, so stop them by hand (checked against a really hidden Chrome tab: same result).
  await desk.evaluate(() => {
    window.horns = 0
    window.requestAnimationFrame = () => 0
  })
  await delay(5_000)
  assert.ok((await desk.evaluate(() => window.horns)) > 0, 'no horn')
  assert.equal((await row(g)).clock_ms, 0)
})

test('the clock cannot run before the game is started', { timeout: 60_000 }, async () => {
  const g = await newGame()
  const desk = await openConsole(g)
  await desk.keyboard.press('Space')
  await delay(1_000)
  const { status } = await row(g)
  const running = (await desk.locator('.desk-led-cell.running').count()) > 0
  assert.ok(!running || status === 'live', `the clock runs while the game is "${status}", so phones cannot record`)
})

test('a mistake from earlier in the period can still be undone', { timeout: 60_000 }, async () => {
  const { desk, home } = await tipOff()
  await home.record(4, 'tov')
  for (let i = 0; i < 15; i++) await home.record(1, 'dreb')
  await desk.getByRole('button', { name: /^Show all/ }).click()
  const onDesk = await desk.locator('.event-feed-item', { hasText: 'Turnover' }).count()
  await home.locator('.scorer-mini-btn', { hasText: 'Log' }).tap()
  await home.getByRole('button', { name: /^Show all/ }).tap()
  const onPhone = await home.locator('.scorer-tape-row', { hasText: 'TOV' }).count()
  assert.deepEqual([onDesk, onPhone], [1, 1], 'listed on the console and the phone')
})

test('resetting an expired shot clock during play starts it again', { timeout: 60_000 }, async () => {
  const { desk } = await tipOff([], { shot_clock_ms: 1_000 })
  await desk.keyboard.press('Space')
  await desk.locator('.desk-led-cell--shot.expired').waitFor()
  await desk.keyboard.press('r')
  await delay(300)
  assert.equal(await desk.locator('.desk-led-cell.running').count(), 2, 'the game clock runs but the shot clock is stuck at 24')
})

test('overtime continues the fourth-quarter team fouls (FIBA)', { timeout: 60_000 }, async () => {
  const { g, desk, home } = await tipOff(['home'], { period: 4 })
  const board = await openBoard(g)
  for (const jersey of [1, 2, 3, 4]) await home.record(jersey, 'foul')
  await board.locator('.board-fouls-group--home.penalty').waitFor()
  await desk.period('+OT')
  await board.getByLabel('Period OT').waitFor()
  assert.equal(await board.locator('.board-fouls-group--home.penalty').count(), 1, 'the bonus was cleared for overtime')
})

test('a player who never played is not credited with a game', { timeout: 60_000 }, async () => {
  const { g, desk, home } = await tipOff()
  await home.record(1, 'ft_made')
  await desk.getByRole('button', { name: 'End game' }).click()
  await eventually(async () => assert.equal((await row(g)).status, 'final'))
  const career = ok(await anon.from('player_career_stats').select('games').eq('player_id', g.roster.home[7].id).maybeSingle())
  assert.equal(career?.games ?? 0, 0)
})

test('the operator is told when the clock or status fails to save', { timeout: 60_000 }, async () => {
  const g = await newGame()
  const desk = await openConsole(g)
  await desk.route(REST, (r) => (r.request().method() === 'PATCH' ? r.abort() : r.continue()))
  await desk.getByRole('button', { name: 'Start game' }).click()
  await desk.locator('.desk-notice').waitFor({ timeout: 3_000 })
})

test('the board says so when the console goes away', { timeout: 60_000 }, async () => {
  const { g, desk } = await tipOff([])
  const board = await openBoard(g)
  await desk.keyboard.press('Space')
  await delay(1_000)
  await desk.context().close()
  contexts.splice(contexts.indexOf(desk.context()), 1)
  await board.getByText(/no signal from console/i).waitFor({ timeout: 9_000 })
})

test('a finished game stops streaming the clock', { timeout: 60_000 }, async () => {
  const g = await newGame({ status: 'final', clock_ms: 0, period: 4 })
  const desk = await device({
    viewport: { width: 1440, height: 900 },
    storageState: { cookies: [], origins: [{ origin, localStorage: [...session].map(([name, value]) => ({ name, value })) }] },
  })
  let sent = 0
  desk.on('websocket', (ws) => ws.on('framesent', ({ payload }) => {
    if (String(payload).includes('remainingMs')) sent++
  }))
  await consoleKit(desk, g).open()
  await delay(2_000)
  sent = 0
  await delay(5_000)
  assert.equal(sent, 0, `${sent} clock messages in 5s`)
})

test('a missing PIN is refused', { timeout: 60_000 }, async () => {
  const { g, home } = await tipOff()
  const id = await home.record(1, 'ft_made')
  assert.equal(ok(await anon.rpc('void_event', { p_event_id: id, p_pin: null })), null)
  assert.equal(ok(await anon.rpc('record_event', { p_game_id: g.id, p_side: 'home', p_pin: null, p_event: { type: 'timeout' } })), null)
  assert.deepEqual((await live(g)).map((e) => e.type), ['ft_made'])
})
