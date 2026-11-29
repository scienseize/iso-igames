// GameDataSource backed by Supabase: public reads, realtime, organizer sign-in and admin CRUD.
// Console and scorer writes still run on the mock store (see App.tsx) and throw here.
import { joinGame } from '../lib/realtime'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { normalizeRules } from './rules'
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
} from './types'

function must<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error
  return data as T
}

type DbError = { code?: string; message: string }
type Friendly = Partial<Record<'23503' | '23505' | '23514', string>>
const NOT_ALLOWED = 'Not found, or you are not signed in as an organizer.'

/** Postgres/PostgREST errors as messages the admin page can show. */
function friendly(error: DbError, msgs: Friendly = {}) {
  if (error.code === '42501') return new Error('Only organizers can make changes. Sign in on /admin.')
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
const withRules = (row: { rules: unknown }) => ({ ...row, rules: row.rules as GameRules }) as GameRow

const notYet = (name: string) => () => Promise.reject(new Error(`${name} is not wired to Supabase yet`))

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
    rules: row.rules as GameRules,
    home_points: byGame.get(row.id)?.home_points ?? 0,
    away_points: byGame.get(row.id)?.away_points ?? 0,
  }))
}

const emptyCareer = (player_id: string): PlayerCareerStatsRow => ({
  player_id, games: 0, points: 0, ppg: 0, reb: 0, rpg: 0, ast: 0, apg: 0, stl: 0, blk: 0, tov: 0,
  fgm: 0, fga: 0, fg_pct: null, fg3m: 0, fg3a: 0, fg3_pct: null, ftm: 0, fta: 0, ft_pct: null, plus_minus: 0,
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

// Organizer session. Sign-ups are off (supabase/config.jsonc), so only invited accounts get a link;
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

export const supabaseSource: GameDataSource = {
  mode: 'supabase',

  getOrganizerUser: () => organizer,

  async signInOrganizer(email) {
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/admin` },
    })
    if (error) throw new Error(error.code === 'otp_disabled' ? 'This email is not an organizer account.' : error.message)
    return null
  },

  async signOutOrganizer() {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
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
    const [p, c, s] = await Promise.all([
      supabase.from('players').select('*, team:teams(*)').eq('id', playerId).maybeSingle(),
      supabase.from('player_career_stats').select('*').eq('player_id', playerId).maybeSingle(),
      supabase.from('player_game_stats').select('*').eq('player_id', playerId),
    ])
    const row = must(p)
    if (!row) return null
    const player: PlayerWithCareer = { ...row, career: must(c) ?? emptyCareer(playerId) }
    const stats = must(s)
    const games = new Map((await gamesWithTeams(stats.map((r) => r.game_id))).map((g) => [g.id, g]))
    const gameLog: PlayerGameLogEntry[] = stats.flatMap((st) => {
      const game = games.get(st.game_id)
      return game && game.status !== 'scheduled' ? [{ game, side: st.side, stats: st }] : []
    })
    gameLog.sort((a, b) => gameTime(b.game) - gameTime(a.game))
    return { player, gameLog }
  },

  async listGames() {
    const games = await gamesWithTeams()
    return games.sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        Date.parse(b.scheduled_at ?? b.created_at) - Date.parse(a.scheduled_at ?? a.created_at),
    )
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
      '23503': 'This player is on a game roster or has game stats, so they can\'t be deleted.',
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

  async setGameRoster(gameId, side, playerIds) {
    const ids = [...new Set(playerIds)]
    // The list is the whole roster for this side: drop everyone else on it, then upsert the list,
    // which also moves a player over from the other side (one row per player per game).
    let drop = supabase.from('game_players').delete().eq('game_id', gameId).eq('side', side)
    if (ids.length) drop = drop.not('player_id', 'in', `(${ids.join(',')})`)
    const { error } = await drop
    if (error) throw friendly(error)
    if (ids.length) {
      const { error: upsertError } = await supabase
        .from('game_players')
        .upsert(ids.map((player_id) => ({ game_id: gameId, player_id, side })))
      if (upsertError) throw friendly(upsertError, { '23503': 'A player or the game no longer exists.' })
    }
    notify()
  },

  async deleteGame(id) {
    // Rosters, events and scorer PINs go with it (on delete cascade).
    written(await supabase.from('games').delete().eq('id', id).select('id'))
    notify()
  },

  recordOrganizerEvent: notYet('recordOrganizerEvent'),
  voidOrganizerEvent: notYet('voidOrganizerEvent'),
  setScorerPin: notYet('setScorerPin'),
  getScorerPinStatus: notYet('getScorerPinStatus'),
  verifyScorerPin: notYet('verifyScorerPin'),
  recordEvent: notYet('recordEvent'),
  voidEvent: notYet('voidEvent'),

  joinGame(gameId, handlers: GameChannelHandlers) {
    return joinGame(gameId, {
      onEvent: handlers.onEvent,
      onClock: handlers.onClock,
      onGame: handlers.onGame && ((g) => handlers.onGame?.({ ...g, rules: g.rules as GameRules })),
    })
  },

  subscribeAll(listener) {
    listeners.add(listener)
    if (!allChannel) {
      allChannel = supabase
        .channel('all-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, notifyAll)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'game_events' }, notifyAll)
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
