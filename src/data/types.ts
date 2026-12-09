import type { GameRules, RecordEventInput } from '../lib/api'
import type { Database } from '../lib/database.types'
import type { ClockBroadcast } from '../lib/realtime'
import type { EventType, Side } from '../lib/stats'

export type TeamRow = Database['public']['Tables']['teams']['Row']
export type TeamInsert = Database['public']['Tables']['teams']['Insert']
export type TeamUpdate = Database['public']['Tables']['teams']['Update']

export type PlayerRow = Database['public']['Tables']['players']['Row']
export type PlayerInsert = Database['public']['Tables']['players']['Insert']
export type PlayerUpdate = Database['public']['Tables']['players']['Update']

export type GameStatus = Database['public']['Enums']['game_status']
export type GameRow = Omit<Database['public']['Tables']['games']['Row'], 'rules'> & {
  rules: GameRules
}
export type GameInsert = Omit<Database['public']['Tables']['games']['Insert'], 'rules'> & {
  rules?: Partial<GameRules>
}
export type GameUpdate = Omit<Database['public']['Tables']['games']['Update'], 'rules'> & {
  rules?: Partial<GameRules>
}

export type GamePlayerRow = Database['public']['Tables']['game_players']['Row']
export type GameEventRow = Database['public']['Tables']['game_events']['Row']

export type GameScoreRow = Database['public']['Views']['game_score']['Row']
export type PlayerGameStatsRow = Database['public']['Views']['player_game_stats']['Row']
export type PlayerCareerStatsRow = Database['public']['Views']['player_career_stats']['Row']
export type TeamPeriodStatsRow = Database['public']['Views']['team_period_stats']['Row']

export type { ClockBroadcast, EventType, GameRules, RecordEventInput, Side }

export type GameWithTeams = GameRow & {
  home_team: TeamRow
  away_team: TeamRow
  home_points: number
  away_points: number
}

export type RosterPlayer = PlayerRow & {
  side: Side
}

export type PlayerWithCareer = PlayerRow & {
  team: TeamRow | null
  career: PlayerCareerStatsRow
}

export type PlayerGameLogEntry = {
  game: GameWithTeams
  side: Side
  stats: PlayerGameStatsRow
}

export type ScorerPinStatus = {
  hasPin: boolean
  locked: boolean
  expired: boolean
  expiresAt: string | null
  /** Only populated in mock/local mode or immediately after generation on the console. */
  lastGeneratedPin: string | null
}

export type GameChannelHandlers = {
  onEvent?: (event: GameEventRow) => void
  onClock?: (clock: ClockBroadcast) => void
  onGame?: (game: GameRow) => void
}

export type GameChannelSubscription = {
  sendClock: (clock: ClockBroadcast) => void
  leave: () => void
}

export type OrganizerUser = {
  id: string
  email: string
  isOrganizer: boolean
}

/** The request never got a clear answer (offline, timed out, server down), so it is safe to retry. */
export class OfflineError extends Error {}

/** The server refused because the game isn't live: it may be (re)opened, so the stat is worth keeping. */
export class NotLiveError extends Error {}

/**
 * Schema-faithful data source contract matching Supabase tables, views, RPCs, and realtime.
 * MockStore implements this in-memory (+ BroadcastChannel); a live Supabase adapter can drop right in.
 */
export interface GameDataSource {
  readonly mode: 'mock' | 'supabase'

  // Auth / organizer session
  getOrganizerUser(): OrganizerUser | null
  /**
   * Signs in with the password, or emails a magic link when there isn't one. Only the mock resolves to the
   * user; otherwise the session shows up in getOrganizerUser() once it starts.
   */
  signInOrganizer(email: string, password?: string): Promise<OrganizerUser | null>
  signOutOrganizer(): Promise<void>

  // Public reads
  listTeams(): Promise<TeamRow[]>
  listPlayers(): Promise<PlayerRow[]>
  listPlayersWithCareer(): Promise<PlayerWithCareer[]>
  getPlayerDetail(playerId: string): Promise<{
    player: PlayerWithCareer
    gameLog: PlayerGameLogEntry[]
    /** Their field goals in those games, undone ones left out. */
    shots: GameEventRow[]
  } | null>
  listGames(): Promise<GameWithTeams[]>
  listGamePlayerStats(gameId: string): Promise<PlayerGameStatsRow[]>
  getGameBundle(gameId: string): Promise<{
    game: GameWithTeams
    roster: RosterPlayer[]
    events: GameEventRow[]
  } | null>

  // Organizer CRUD (requires organizer auth)
  createTeam(input: TeamInsert): Promise<TeamRow>
  updateTeam(id: string, input: TeamUpdate): Promise<TeamRow>
  deleteTeam(id: string): Promise<void>

  createPlayer(input: PlayerInsert): Promise<PlayerRow>
  updatePlayer(id: string, input: PlayerUpdate): Promise<PlayerRow>
  deletePlayer(id: string): Promise<void>

  createGame(input: GameInsert, roster?: { homePlayerIds: string[]; awayPlayerIds: string[] }): Promise<GameRow>
  updateGame(id: string, patch: GameUpdate): Promise<GameRow>
  /** Both sides' whole rosters, saved together; lineups drop anyone no longer on their side. */
  replaceGameRosters(gameId: string, rosters: { homePlayerIds: string[]; awayPlayerIds: string[] }): Promise<void>
  deleteGame(id: string): Promise<void>

  // Console organizer event actions (direct game_events RLS for organizers)
  recordOrganizerEvent(
    gameId: string,
    side: Side,
    event: RecordEventInput,
  ): Promise<GameEventRow>
  voidOrganizerEvent(eventId: string): Promise<GameEventRow>

  // Scorer PIN RPCs (exact signatures matching supabase/migrations)
  setScorerPin(gameId: string, side: Side): Promise<string>
  getScorerPinStatus(gameId: string, side: Side): Promise<ScorerPinStatus>
  // Scorer calls take the PIN, or the session token that verifyScorerPin returned for it. They throw
  // OfflineError when there was no answer and NotLiveError when the game isn't live.
  verifyScorerPin(
    gameId: string,
    side: Side,
    pin: string,
  ): Promise<{ ok: boolean; token?: string; reason?: 'invalid' | 'locked' | 'expired' | 'missing' }>
  recordEvent(gameId: string, side: Side, pin: string, event: RecordEventInput): Promise<string | null>
  voidEvent(eventId: string, pin: string): Promise<boolean | null>
  /** Save this side's on-court players (0-5 from its roster) so the other phone's stats snapshot them. */
  setScorerLineup(gameId: string, side: Side, pin: string, playerIds: string[]): Promise<boolean | null>

  // Realtime channel (events, game updates, and ephemeral clock broadcasts)
  joinGame(gameId: string, handlers: GameChannelHandlers): GameChannelSubscription
  subscribeAll(listener: () => void): () => void
}
