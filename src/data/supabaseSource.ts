// GameDataSource backed by Supabase. Public reads + realtime only for now; the
// organizer/scorer writes still run on the mock store (see App.tsx) and throw here.
import { joinGame } from '../lib/realtime'
import { supabase, supabaseConfigured } from '../lib/supabase'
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
  listeners.forEach((l) => l())
}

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

  createTeam: notYet('createTeam'),
  updateTeam: notYet('updateTeam'),
  deleteTeam: notYet('deleteTeam'),
  createPlayer: notYet('createPlayer'),
  updatePlayer: notYet('updatePlayer'),
  deletePlayer: notYet('deletePlayer'),
  createGame: notYet('createGame'),
  updateGame: notYet('updateGame'),
  setGameRoster: notYet('setGameRoster'),
  deleteGame: notYet('deleteGame'),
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
