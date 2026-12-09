// GameDataSource backed by Supabase: public reads, realtime, organizer sign-in, admin CRUD, the
// console's writes, and the scorer phones' PIN-checked RPCs.
import { joinGame } from '../lib/realtime'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { normalizeRules } from './rules'
import { NotLiveError, OfflineError } from './types'
import type {
  OrganizerUser,
  GameChannelHandlers,
  GameDataSource,
  GameEventRow,
  GameRow,
  GameRules,
  GameWithTeams,
  PlayerCareerStatsRow,
  PlayerGameLogEntry,
  PlayerWithCareer,
  RosterPlayer,
  ScorerPinStatus,
} from './types'

function must<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error
  return data as T
}

type DbError = { code?: string; message: string }
type Friendly = Partial<Record<'22023' | '23503' | '23505' | '23514' | 'P0002', string>>
const NOT_ALLOWED = 'Not found, or you are not signed in as an organizer.'

/** Postgres/PostgREST errors as messages the admin page can show. */
function friendly(error: DbError, msgs: Friendly = {}) {
  // set_scorer_pin (init migration) raises 'not an organizer' without a SQLSTATE of its own.
  if (error.code === '42501' || error.message === 'not an organizer') {
    return new Error('Only organizers can make changes. Sign in on /admin.')
  }
  if (error.code === 'PGRST116') return new Error(NOT_ALLOWED)
  return new Error(msgs[error.code as keyof Friendly] ?? error.message)
}

/** The written row(s). RLS hides rows from non-organizers, so an empty result means missing or not allowed. */
function written<T>({ data, error }: { data: T; error: DbError | null }, msgs?: Friendly): NonNullable<T> {
  if (error) throw friendly(error, msgs)
  if (data === null || (Array.isArray(data) && data.length === 0)) throw new Error(NOT_ALLOWED)
  return data as NonNullable<T>
}

function requireName(name: string, label: string) {
  const clean = name.trim()
  if (!clean) throw new Error(`${label} name is required.`)
  return clean
}

const JERSEY: Friendly = { '23514': 'Jersey number must be between 0 and 99.', '23503': 'That team no longer exists.' }
const withRules = (row: { rules: unknown }) => ({ ...row, rules: normalizeRules(row.rules as Partial<GameRules>) }) as GameRow

// Plain PINs exist only in the response to set_scorer_pin (the table stores a hash), so the laptop
// that issued one remembers it for the QR card, across reloads, until it expires or is replaced.
type IssuedPin = { pin: string; expiresAt: string | null }
const PIN_PREFIX = 'ballgame_issued_pin:'
const issuedPins = new Map<string, IssuedPin>() // covers for localStorage where it's unavailable
function issuedPin(gameId: string, side: string): IssuedPin | null {
  const key = `${PIN_PREFIX}${gameId}:${side}`
  try {
    const stored = localStorage.getItem(key)
    if (stored) return JSON.parse(stored) as IssuedPin
  } catch {
    // fall through
  }
  return issuedPins.get(key) ?? null
}
function rememberPin(gameId: string, side: string, issued: IssuedPin) {
  const key = `${PIN_PREFIX}${gameId}:${side}`
  issuedPins.set(key, issued)
  try {
    localStorage.setItem(key, JSON.stringify(issued))
  } catch {
    // This tab still has it.
  }
}
function forgetPins() {
  issuedPins.clear()
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PIN_PREFIX)) localStorage.removeItem(key)
  } catch {
    // Nothing stored.
  }
}
const NO_PIN: ScorerPinStatus = { hasPin: false, locked: false, expired: false, expiresAt: null, lastGeneratedPin: null }

type PinReason = 'invalid' | 'locked' | 'expired' | 'missing'

// Phone RPC errors (supabase/migrations) worded for the scorer on court.
const SCORER_ERRORS: Record<string, string> = {
  'game is not live': "The game isn't live. Wait for the console to start it.",
  "player is not on this team's roster": "That player isn't on this team's roster for this game.",
  'shot location required': 'Tap where the shot was taken.',
  'lineup must be up to 5 distinct players': 'A lineup is up to 5 different players.',
  'event not found': 'That stat no longer exists.',
}
// Codes Postgres gives when it looked at the request and refused it. Anything else (no code, a
// gateway error, a full connection pool) says nothing about the stat itself, so it can be retried.
const REFUSED = /^(P0|22|23|42)\w{3}$/
const scorerError = (error: DbError) => {
  if (!REFUSED.test(String(error.code ?? ''))) return new OfflineError("Can't reach the server.")
  const message =
    SCORER_ERRORS[error.message] ?? (error.code === '23514' ? 'Only field goals take a shot location.' : error.message)
  return error.message === 'game is not live' ? new NotLiveError(message) : new Error(message)
}

const GAME_SELECT = '*, home_team:teams!games_home_team_id_fkey(*), away_team:teams!games_away_team_id_fkey(*)'
const STATUS_ORDER = { live: 0, scheduled: 1, final: 2 } as const
const gameTime = (g: GameRow) => Date.parse(g.started_at ?? g.scheduled_at ?? g.created_at)

/** Games with both teams and the score from the game_score view. All games when ids is omitted. */
async function gamesWithTeams(ids?: string[]): Promise<GameWithTeams[]> {
  const games = supabase.from('games').select(GAME_SELECT)
  const scores = supabase.from('game_score').select('*')
  const [g, s] = await Promise.all(ids ? [games.in('id', ids), scores.in('game_id', ids)] : [games, scores])
  const byGame = new Map(must(s).map((r) => [r.game_id, r]))
  return must(g).map((row) => ({
    ...row,
    rules: normalizeRules(row.rules as Partial<GameRules>),
    home_points: byGame.get(row.id)?.home_points ?? 0,
    away_points: byGame.get(row.id)?.away_points ?? 0,
  }))
}

const emptyCareer = (player_id: string): PlayerCareerStatsRow => ({
  player_id, games: 0, points: 0, ppg: 0, reb: 0, rpg: 0, ast: 0, apg: 0, stl: 0, blk: 0, tov: 0,
  fgm: 0, fga: 0, fg_pct: null, fg3m: 0, fg3a: 0, fg3_pct: null, ftm: 0, fta: 0, ft_pct: null, plus_minus: 0,
  sec_played: 0, mpg: 0,
})

const byJersey = (a: { jersey_number: number | null; name: string }, b: typeof a) =>
  (a.jersey_number ?? 999) - (b.jersey_number ?? 999) || a.name.localeCompare(b.name)

// subscribeAll: one shared channel for every table change, fanned out to listeners.
// ponytail: listeners refetch everything, debounced to 1s; switch hot pages to joinGame deltas if load matters.
const listeners = new Set<() => void>()
let allChannel: ReturnType<typeof supabase.channel> | null = null
let debounce: ReturnType<typeof setTimeout> | undefined
const notifyAll = () => {
  clearTimeout(debounce)
  debounce = setTimeout(() => listeners.forEach((l) => l()), 1000)
}

// Organizer session. Sign-ups are off (supabase/config.jsonc), so only accounts made in Supabase can sign in;
// write access still comes from the organizers table (RLS), this flag only drives the UI.
let organizer: OrganizerUser | null = null
const setOrganizer = (next: OrganizerUser | null) => {
  const same = next?.id === organizer?.id && next?.email === organizer?.email && next?.isOrganizer === organizer?.isOrganizer
  if (same) return // keep the snapshot stable for useSyncExternalStore
  organizer = next
  notify()
}
// Teams, players and rosters aren't in the realtime publication, so writes refresh this tab directly.
// ponytail: other organizers' tabs see them on their next refetch; publish those tables if that matters.
const notify = () => listeners.forEach((l) => l())

if (supabaseConfigured) {
  supabase.auth.onAuthStateChange((_event, session) => {
    const user = session?.user
    if (!user) return setOrganizer(null)
    // Defer: awaiting a query inside this callback deadlocks supabase-js's auth lock.
    setTimeout(async () => {
      const { data } = await supabase.from('organizers').select('user_id').eq('user_id', user.id).maybeSingle()
      setOrganizer({ id: user.id, email: user.email ?? '', isOrganizer: Boolean(data) })
    }, 0)
  })
}

const NOT_CONFIRMED = "This account's email isn't confirmed yet. Confirm it in Supabase, or use the link in the invite email."
const SIGN_IN_ERRORS: Record<string, string> = {
  otp_disabled: 'This email is not an organizer account.',
  signup_disabled: NOT_CONFIRMED, // what Supabase answers when an unconfirmed account asks for a link
  email_not_confirmed: NOT_CONFIRMED,
  over_email_send_rate_limit: 'Too many sign-in emails were sent. Use your password, or try again in an hour.',
}

export const supabaseSource: GameDataSource = {
  mode: 'supabase',

  getOrganizerUser: () => organizer,

  async signInOrganizer(email, password) {
    const { error } = password
      ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
      : await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/admin` },
        })
    if (error) throw new Error(SIGN_IN_ERRORS[error.code ?? ''] ?? error.message)
    return null
  },

  async signOutOrganizer() {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    forgetPins()
  },

  listTeams: async () => must(await supabase.from('teams').select('*').order('name')),
  listPlayers: async () => must(await supabase.from('players').select('*')).sort(byJersey),

  async listPlayersWithCareer() {
    const [players, careers] = await Promise.all([
      supabase.from('players').select('*, team:teams(*)'),
      supabase.from('player_career_stats').select('*'),
    ])
    const careerMap = new Map(must(careers).map((c) => [c.player_id, c]))
    return must(players).map((p) => ({ ...p, career: careerMap.get(p.id) ?? emptyCareer(p.id) }))
  },

  async getPlayerDetail(playerId) {
    const [p, c, s, ev] = await Promise.all([
      supabase.from('players').select('*, team:teams(*)').eq('id', playerId).maybeSingle(),
      supabase.from('player_career_stats').select('*').eq('player_id', playerId).maybeSingle(),
      supabase.from('player_game_stats').select('*').eq('player_id', playerId),
      // ponytail: PostgREST returns at most 1000 rows; page this if a player ever takes more shots than that.
      supabase
        .from('game_events')
        .select('*')
        .eq('player_id', playerId)
        .eq('voided', false)
        .in('type', ['fg2_made', 'fg2_miss', 'fg3_made', 'fg3_miss'])
        .order('created_at', { ascending: false }),
    ])
    const row = must(p)
    if (!row) return null
    const player: PlayerWithCareer = { ...row, career: must(c) ?? emptyCareer(playerId) }
    const stats = must(s)
    const games = new Map((await gamesWithTeams(stats.map((r) => r.game_id))).map((g) => [g.id, g]))
    const gameLog: PlayerGameLogEntry[] = stats.flatMap((st) => {
      const game = games.get(st.game_id)
      return game && game.status !== 'scheduled' && st.played ? [{ game, side: st.side, stats: st }] : []
    })
    gameLog.sort((a, b) => gameTime(b.game) - gameTime(a.game))
    const played = new Set(gameLog.map((entry) => entry.game.id))
    return { player, gameLog, shots: must(ev).filter((e) => played.has(e.game_id)) }
  },

  async listGames() {
    const games = await gamesWithTeams()
    return games.sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        Date.parse(b.scheduled_at ?? b.created_at) - Date.parse(a.scheduled_at ?? a.created_at),
    )
  },

  async listGamePlayerStats(gameId) {
    return must(await supabase.from('player_game_stats').select('*').eq('game_id', gameId))
  },

  async getGameBundle(gameId) {
    const [games, gp, ev] = await Promise.all([
      gamesWithTeams([gameId]),
      supabase.from('game_players').select('side, player:players!inner(*)').eq('game_id', gameId),
      supabase.from('game_events').select('*').eq('game_id', gameId).order('created_at'),
    ])
    const game = games[0]
    if (!game) return null
    const roster: RosterPlayer[] = must(gp).map((r) => ({ ...r.player, side: r.side })).sort(byJersey)
    return { game, roster, events: must(ev) as GameEventRow[] }
  },

  async createTeam(input) {
    const name = requireName(input.name, 'Team')
    const team = written(await supabase.from('teams').insert({ ...input, name }).select().single(), {
      '23505': `Team "${name}" already exists.`,
    })
    notify()
    return team
  },

  async updateTeam(id, input) {
    const patch = input.name === undefined ? input : { ...input, name: requireName(input.name, 'Team') }
    const team = written(await supabase.from('teams').update(patch).eq('id', id).select().single(), {
      '23505': `Team "${patch.name}" already exists.`,
    })
    notify()
    return team
  },

  async deleteTeam(id) {
    // Its players stay, with team_id set to null (players.team_id is on delete set null).
    written(await supabase.from('teams').delete().eq('id', id).select('id'), {
      '23503': 'This team has games, so it can\'t be deleted. Delete its games first.',
    })
    notify()
  },

  async createPlayer(input) {
    const name = requireName(input.name, 'Player')
    const player = written(await supabase.from('players').insert({ ...input, name }).select().single(), JERSEY)
    notify()
    return player
  },

  async updatePlayer(id, input) {
    const patch = input.name === undefined ? input : { ...input, name: requireName(input.name, 'Player') }
    const player = written(await supabase.from('players').update(patch).eq('id', id).select().single(), JERSEY)
    notify()
    return player
  },

  async deletePlayer(id) {
    written(await supabase.from('players').delete().eq('id', id).select('id'), {
      '23503': 'This player is on the roster of a game that has started, so they can\'t be deleted.',
    })
    notify()
  },

  async createGame(input, roster) {
    if (input.home_team_id === input.away_team_id) throw new Error('Home team and away team must be different.')
    const rules = normalizeRules(input.rules)
    const teamPlayerIds = async (teamId: string) =>
      must(await supabase.from('players').select('id').eq('team_id', teamId)).map((p) => p.id)
    // Same defaults as the mock store: whole team rosters, first five on court.
    const home = roster?.homePlayerIds ?? (await teamPlayerIds(input.home_team_id))
    const away = (roster?.awayPlayerIds ?? (await teamPlayerIds(input.away_team_id))).filter((id) => !home.includes(id))

    const game = written(
      await supabase
        .from('games')
        .insert({
          ...input,
          rules,
          clock_ms: input.clock_ms ?? rules.period_ms,
          shot_clock_ms: input.shot_clock_ms ?? rules.shot_ms,
          on_court_home: input.on_court_home ?? home.slice(0, 5),
          on_court_away: input.on_court_away ?? away.slice(0, 5),
          scheduled_at: input.scheduled_at ?? new Date().toISOString(),
        })
        .select()
        .single(),
      { '23503': 'That team no longer exists.' },
    )
    const rows = [
      ...home.map((player_id) => ({ game_id: game.id, player_id, side: 'home' as const })),
      ...away.map((player_id) => ({ game_id: game.id, player_id, side: 'away' as const })),
    ]
    if (rows.length) {
      const { error } = await supabase.from('game_players').insert(rows)
      if (error) {
        // Two requests, no transaction: undo the game so a failed roster doesn't leave half a game.
        await supabase.from('games').delete().eq('id', game.id)
        throw friendly(error, { '23503': 'A roster player no longer exists.' })
      }
    }
    notify()
    return withRules(game)
  },

  async updateGame(id, patch) {
    const { rules: rulesPatch, ...rest } = patch
    let rules: GameRules | undefined
    if (rulesPatch) {
      const current = written(await supabase.from('games').select('rules').eq('id', id).single())
      rules = normalizeRules({ ...(current.rules as Partial<GameRules>), ...rulesPatch })
    }
    const game = written(
      await supabase
        .from('games')
        .update(rules ? { ...rest, rules } : rest)
        .eq('id', id)
        .select()
        .single(),
      { '23514': 'Home team and away team must be different.', '23503': 'That team no longer exists.' },
    )
    notify()
    return withRules(game)
  },

  async replaceGameRosters(gameId, { homePlayerIds, awayPlayerIds }) {
    // One RPC so a failed save changes nothing (supabase/migrations/20261202000000_replace_game_rosters.sql).
    const { error } = await supabase.rpc('replace_game_rosters', {
      p_game_id: gameId,
      p_home: homePlayerIds,
      p_away: awayPlayerIds,
    })
    if (error) {
      throw friendly(error, {
        '22023': 'A player can\'t be on both rosters.',
        '23503': 'A roster player no longer exists.',
        P0002: 'This game no longer exists.',
      })
    }
    notify()
  },

  async deleteGame(id) {
    // Rosters, events and scorer PINs go with it (on delete cascade).
    written(await supabase.from('games').delete().eq('id', id).select('id'))
    notify()
  },

  async recordOrganizerEvent(gameId, side, event) {
    // Organizers write game_events directly (RLS); the table's checks cover player and shot rules.
    // Missing clock or lineup fields default to the game's saved state, as in record_event.
    const { period, clock_ms, on_court_home, on_court_away } = event
    const saved =
      period === undefined || clock_ms === undefined || !on_court_home || !on_court_away
        ? written(
            await supabase.from('games').select('period, clock_ms, on_court_home, on_court_away').eq('id', gameId).single(),
          )
        : null
    const row = written(
      await supabase
        .from('game_events')
        .insert({
          ...(event.id ? { id: event.id } : {}),
          game_id: gameId,
          side,
          type: event.type,
          player_id: event.player_id ?? null,
          period: period ?? saved!.period,
          clock_ms: clock_ms ?? saved!.clock_ms,
          on_court_home: on_court_home ?? saved!.on_court_home,
          on_court_away: on_court_away ?? saved!.on_court_away,
          shot_x: event.shot_x ?? null,
          shot_y: event.shot_y ?? null,
        })
        .select()
        .single(),
      { '23514': 'Only field goals take a shot location, and every stat except a timeout needs a player.' },
    )
    return row
  },

  async voidOrganizerEvent(eventId) {
    return written(await supabase.from('game_events').update({ voided: true }).eq('id', eventId).select().single())
  },

  async setScorerPin(gameId, side) {
    const pin = written(await supabase.rpc('set_scorer_pin', { p_game_id: gameId, p_side: side }))
    rememberPin(gameId, side, { pin, expiresAt: null }) // the next status read fills in its expiry
    return pin
  },

  async getScorerPinStatus(gameId, side) {
    const { data, error } = await supabase
      .rpc('get_scorer_pin_status', { p_game_id: gameId, p_side: side })
      .maybeSingle()
    if (error) throw friendly(error)
    if (!data) return NO_PIN // no PIN yet, or not an organizer
    // A different expiry means another organizer has issued a newer PIN since.
    let issued = issuedPin(gameId, side)
    if (issued && !issued.expiresAt) rememberPin(gameId, side, (issued = { ...issued, expiresAt: data.expires_at }))
    return {
      hasPin: true,
      locked: data.locked,
      expired: data.expired,
      expiresAt: data.expires_at,
      lastGeneratedPin: issued?.expiresAt === data.expires_at ? issued.pin : null,
    }
  },
  async verifyScorerPin(gameId, side, pin) {
    const { data, error } = await supabase
      .rpc('scorer_login', { p_game_id: gameId, p_side: side, p_pin: pin })
      .single()
    if (error) throw scorerError(error)
    return data.status === 'ok' ? { ok: true, token: data.token } : { ok: false, reason: data.status as PinReason }
  },

  // The three writes below return null when the PIN is rejected, and throw on any other error.
  async recordEvent(gameId, side, pin, event) {
    const { data, error } = await supabase.rpc('record_event', { p_game_id: gameId, p_side: side, p_pin: pin, p_event: event })
    if (error) throw scorerError(error)
    return data
  },

  async voidEvent(eventId, pin) {
    const { data, error } = await supabase.rpc('void_event', { p_event_id: eventId, p_pin: pin })
    if (error) throw scorerError(error)
    return data
  },

  async setScorerLineup(gameId, side, pin, playerIds) {
    const { data, error } = await supabase.rpc('set_lineup', {
      p_game_id: gameId, p_side: side, p_pin: pin, p_player_ids: playerIds,
    })
    if (error) throw scorerError(error)
    return data
  },

  joinGame(gameId, handlers: GameChannelHandlers) {
    return joinGame(gameId, {
      onEvent: handlers.onEvent,
      onClock: handlers.onClock,
      onGame: handlers.onGame && ((g) => handlers.onGame?.(withRules(g))),
    })
  },

  subscribeAll(listener) {
    listeners.add(listener)
    if (!allChannel) {
      allChannel = supabase
        .channel('all-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, notifyAll)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'game_events' }, notifyAll)
        // Sent when table changes start flowing, on every (re)connect: catch up on what was missed.
        .on('system', {}, (p: { extension?: string; status?: string }) => {
          if (p.extension === 'postgres_changes' && p.status === 'ok') notifyAll()
        })
        .subscribe()
    }
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0 && allChannel) {
        void supabase.removeChannel(allChannel)
        allChannel = null
      }
    }
  },
}
