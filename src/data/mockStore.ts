import { boxScore, teamStats } from '../lib/stats'
import { makeUuid } from '../lib/uuid'
import { isFieldGoalType } from './courtSvg'
import { DEFAULT_FIBA_RULES, normalizeRules } from './rules'
import { createSeedData } from './seed'
import { NotLiveError } from './types'
import type {
  ClockBroadcast,
  GameChannelHandlers,
  GameChannelSubscription,
  GameDataSource,
  GameEventRow,
  GameInsert,
  GamePlayerRow,
  GameRow,
  GameUpdate,
  GameWithTeams,
  OrganizerUser,
  PlayerCareerStatsRow,
  PlayerGameLogEntry,
  PlayerGameStatsRow,
  PlayerInsert,
  PlayerRow,
  PlayerUpdate,
  PlayerWithCareer,
  RecordEventInput,
  RosterPlayer,
  ScorerPinStatus,
  Side,
  TeamInsert,
  TeamRow,
  TeamUpdate,
} from './types'

type PinRecord = {
  pin: string
  failedAttempts: number
  expiresAtMs: number
}

type SyncMessage =
  | { kind: 'clock'; gameId: string; payload: ClockBroadcast }
  | { kind: 'event'; gameId: string; payload: GameEventRow }
  | { kind: 'game'; gameId: string; payload: GameRow }
  | { kind: 'pin'; gameId: string; side: Side; record: PinRecord }
  | { kind: 'refresh' }

const PIN_TTL_MS = 6 * 60 * 60 * 1000
const MAX_PIN_FAILURES = 10
const CHANNEL_NAME = 'ballgame-tracker-mock-sync-v1'

function make4DigitPin(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    return String(buf[0] % 10000).padStart(4, '0')
  }
  return String(Math.floor(Math.random() * 10000)).padStart(4, '0')
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

/**
 * Schema-faithful mock implementation of GameDataSource.
 * Enforces every SQL invariant:
 * - Stats are an append-only event log; undo sets voided = true.
 * - Career & box stats are computed directly from game_events matching SQL views.
 * - Scorer PINs lock after 10 wrong attempts, expire after 6h, require live game and valid roster membership.
 * - Supports real-time multi-tab sync via BroadcastChannel when running in a browser.
 */
export class MockGameStore implements GameDataSource {
  readonly mode = 'mock' as const

  private teams: TeamRow[] = []
  private players: PlayerRow[] = []
  private games: GameRow[] = []
  private gamePlayers: GamePlayerRow[] = []
  private events: GameEventRow[] = []
  private pins = new Map<string, PinRecord>()
  private organizer: OrganizerUser | null = {
    id: '90000000-0000-0000-0000-000000000001',
    email: 'iso@iacademy.edu.ph',
    isOrganizer: true,
  }

  private listeners = new Set<() => void>()
  private gameChannels = new Map<string, Set<GameChannelHandlers>>()
  private bc: BroadcastChannel | null = null

  constructor(options?: { enableBroadcastChannel?: boolean }) {
    this.resetToSeed()
    const shouldBroadcast = options?.enableBroadcastChannel ?? true
    if (shouldBroadcast && typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(CHANNEL_NAME)
      this.bc.onmessage = (ev: MessageEvent<SyncMessage>) => {
        this.handleIncomingSync(ev.data)
      }
    }
  }

  resetToSeed() {
    const seed = createSeedData()
    this.teams = seed.teams
    this.players = seed.players
    this.games = seed.games
    this.gamePlayers = seed.gamePlayers
    this.events = seed.events
    this.pins.clear()
    for (const p of seed.initialPins) {
      this.pins.set(this.pinKey(p.gameId, p.side), {
        pin: p.pin,
        failedAttempts: 0,
        expiresAtMs: Date.now() + PIN_TTL_MS,
      })
    }
    this.emitRefresh(false)
  }

  private pinKey(gameId: string, side: Side): string {
    return `${gameId}:${side}`
  }

  private requireOrganizer() {
    if (!this.organizer?.isOrganizer) {
      throw new Error('Organizer sign-in required for write operations.')
    }
  }

  private handleIncomingSync(msg: SyncMessage) {
    if (!msg) return
    if (msg.kind === 'clock') {
      const subs = this.gameChannels.get(msg.gameId)
      subs?.forEach((h) => h.onClock?.(msg.payload))
      return
    }
    if (msg.kind === 'event') {
      const idx = this.events.findIndex((e) => e.id === msg.payload.id)
      if (idx >= 0) this.events[idx] = msg.payload
      else this.events.push(msg.payload)
      const subs = this.gameChannels.get(msg.gameId)
      subs?.forEach((h) => h.onEvent?.(msg.payload))
      this.emitRefresh(false)
      return
    }
    if (msg.kind === 'game') {
      const idx = this.games.findIndex((g) => g.id === msg.payload.id)
      if (idx >= 0) this.games[idx] = msg.payload
      else this.games.push(msg.payload)
      const subs = this.gameChannels.get(msg.gameId)
      subs?.forEach((h) => h.onGame?.(msg.payload))
      this.emitRefresh(false)
      return
    }
    if (msg.kind === 'pin') {
      this.pins.set(this.pinKey(msg.gameId, msg.side), msg.record)
      this.emitRefresh(false)
      return
    }
    if (msg.kind === 'refresh') {
      this.emitRefresh(false)
    }
  }

  private postSync(msg: SyncMessage) {
    try {
      this.bc?.postMessage(msg)
    } catch {
      // Ignore closed channel errors during teardown
    }
  }

  private emitRefresh(broadcast = true) {
    this.listeners.forEach((fn) => fn())
    if (broadcast) this.postSync({ kind: 'refresh' })
  }

  private emitEvent(event: GameEventRow) {
    const subs = this.gameChannels.get(event.game_id)
    subs?.forEach((h) => h.onEvent?.(event))
    this.postSync({ kind: 'event', gameId: event.game_id, payload: event })
    this.emitRefresh(false)
  }

  private emitGame(game: GameRow) {
    const subs = this.gameChannels.get(game.id)
    subs?.forEach((h) => h.onGame?.(game))
    this.postSync({ kind: 'game', gameId: game.id, payload: game })
    this.emitRefresh(false)
  }

  // --- Auth ---
  getOrganizerUser(): OrganizerUser | null {
    return this.organizer
  }

  async signInOrganizer(email: string): Promise<OrganizerUser> {
    const clean = email.trim() || 'iso@iacademy.edu.ph'
    this.organizer = {
      id: '90000000-0000-0000-0000-000000000001',
      email: clean,
      isOrganizer: true,
    }
    this.emitRefresh(false)
    return this.organizer
  }

  async signOutOrganizer(): Promise<void> {
    this.organizer = null
    this.emitRefresh(false)
  }

  // --- Public Reads ---
  async listTeams(): Promise<TeamRow[]> {
    return [...this.teams].sort((a, b) => a.name.localeCompare(b.name))
  }

  async listPlayers(): Promise<PlayerRow[]> {
    return [...this.players].sort((a, b) => {
      const ja = a.jersey_number ?? 999
      const jb = b.jersey_number ?? 999
      return ja - jb || a.name.localeCompare(b.name)
    })
  }

  private buildGameWithTeams(g: GameRow): GameWithTeams {
    const homeTeam = this.teams.find((t) => t.id === g.home_team_id) ?? {
      id: g.home_team_id,
      name: 'Home',
      color: '#1f4e9c',
    }
    const awayTeam = this.teams.find((t) => t.id === g.away_team_id) ?? {
      id: g.away_team_id,
      name: 'Away',
      color: '#d98c00',
    }
    const gameEvents = this.events.filter((e) => e.game_id === g.id)
    const totals = teamStats(gameEvents)
    return {
      ...g,
      home_team: homeTeam,
      away_team: awayTeam,
      home_points: totals.home.points,
      away_points: totals.away.points,
    }
  }

  private computePlayerGameStats(gameId: string): Map<string, PlayerGameStatsRow> {
    const roster = this.gamePlayers.filter((gp) => gp.game_id === gameId)
    const gameEvents = this.events.filter((e) => e.game_id === gameId)
    const box = boxScore(gameEvents, roster, this.games.find((g) => g.id === gameId))
    const out = new Map<string, PlayerGameStatsRow>()
    for (const [playerId, line] of box) {
      out.set(playerId, {
        game_id: gameId,
        player_id: playerId,
        side: line.side,
        points: line.points,
        fgm: line.fgm,
        fga: line.fga,
        fg_pct: line.fg_pct,
        fg3m: line.fg3m,
        fg3a: line.fg3a,
        fg3_pct: line.fg3_pct,
        ftm: line.ftm,
        fta: line.fta,
        ft_pct: line.ft_pct,
        oreb: line.oreb,
        dreb: line.dreb,
        reb: line.reb,
        ast: line.ast,
        stl: line.stl,
        blk: line.blk,
        tov: line.tov,
        pf: line.pf,
        plus_minus: line.plus_minus,
        played: line.played,
        sec_played: line.sec_played,
      })
    }
    return out
  }

  private computeCareerMap(): Map<string, PlayerCareerStatsRow> {
    const activeGames = this.games.filter((g) => g.status !== 'scheduled')
    const acc = new Map<
      string,
      {
        games: number
        points: number
        reb: number
        ast: number
        stl: number
        blk: number
        tov: number
        fgm: number
        fga: number
        fg3m: number
        fg3a: number
        ftm: number
        fta: number
        plus_minus: number
        sec_played: number
      }
    >()

    for (const g of activeGames) {
      const statsMap = this.computePlayerGameStats(g.id)
      for (const [playerId, s] of statsMap) {
        if (!s.played) continue
        const cur = acc.get(playerId) ?? {
          games: 0,
          points: 0,
          reb: 0,
          ast: 0,
          stl: 0,
          blk: 0,
          tov: 0,
          fgm: 0,
          fga: 0,
          fg3m: 0,
          fg3a: 0,
          ftm: 0,
          fta: 0,
          plus_minus: 0,
          sec_played: 0,
        }
        cur.games += 1
        cur.points += s.points ?? 0
        cur.reb += s.reb ?? 0
        cur.ast += s.ast ?? 0
        cur.stl += s.stl ?? 0
        cur.blk += s.blk ?? 0
        cur.tov += s.tov ?? 0
        cur.fgm += s.fgm ?? 0
        cur.fga += s.fga ?? 0
        cur.fg3m += s.fg3m ?? 0
        cur.fg3a += s.fg3a ?? 0
        cur.ftm += s.ftm ?? 0
        cur.fta += s.fta ?? 0
        cur.plus_minus += s.plus_minus ?? 0
        cur.sec_played += s.sec_played ?? 0
        acc.set(playerId, cur)
      }
    }

    const result = new Map<string, PlayerCareerStatsRow>()
    for (const [playerId, c] of acc) {
      result.set(playerId, {
        player_id: playerId,
        games: c.games,
        points: c.points,
        ppg: c.games > 0 ? round1(c.points / c.games) : 0,
        reb: c.reb,
        rpg: c.games > 0 ? round1(c.reb / c.games) : 0,
        ast: c.ast,
        apg: c.games > 0 ? round1(c.ast / c.games) : 0,
        stl: c.stl,
        blk: c.blk,
        tov: c.tov,
        fgm: c.fgm,
        fga: c.fga,
        fg_pct: c.fga > 0 ? round3(c.fgm / c.fga) : null,
        fg3m: c.fg3m,
        fg3a: c.fg3a,
        fg3_pct: c.fg3a > 0 ? round3(c.fg3m / c.fg3a) : null,
        ftm: c.ftm,
        fta: c.fta,
        ft_pct: c.fta > 0 ? round3(c.ftm / c.fta) : null,
        plus_minus: c.plus_minus,
        sec_played: c.sec_played,
        mpg: c.games > 0 ? round1(c.sec_played / c.games / 60) : 0,
      })
    }
    return result
  }

  private emptyCareer(playerId: string): PlayerCareerStatsRow {
    return {
      player_id: playerId,
      games: 0,
      points: 0,
      ppg: 0,
      reb: 0,
      rpg: 0,
      ast: 0,
      apg: 0,
      stl: 0,
      blk: 0,
      tov: 0,
      fgm: 0,
      fga: 0,
      fg_pct: null,
      fg3m: 0,
      fg3a: 0,
      fg3_pct: null,
      ftm: 0,
      fta: 0,
      ft_pct: null,
      plus_minus: 0,
      sec_played: 0,
      mpg: 0,
    }
  }

  async listPlayersWithCareer(): Promise<PlayerWithCareer[]> {
    const careerMap = this.computeCareerMap()
    const teamMap = new Map(this.teams.map((t) => [t.id, t]))
    return this.players.map((p) => ({
      ...p,
      team: p.team_id ? teamMap.get(p.team_id) ?? null : null,
      career: careerMap.get(p.id) ?? this.emptyCareer(p.id),
    }))
  }

  async getPlayerDetail(playerId: string): Promise<{
    player: PlayerWithCareer
    gameLog: PlayerGameLogEntry[]
    shots: GameEventRow[]
  } | null> {
    const all = await this.listPlayersWithCareer()
    const player = all.find((p) => p.id === playerId)
    if (!player) return null

    const playedRows = this.gamePlayers.filter((gp) => gp.player_id === playerId)
    const gameLog: PlayerGameLogEntry[] = []

    for (const gp of playedRows) {
      const game = this.games.find((g) => g.id === gp.game_id)
      if (!game || game.status === 'scheduled') continue
      const statsMap = this.computePlayerGameStats(game.id)
      const stats = statsMap.get(playerId)
      if (!stats?.played) continue
      gameLog.push({
        game: this.buildGameWithTeams(game),
        side: gp.side,
        stats,
      })
    }

    gameLog.sort((a, b) => {
      const ta = Date.parse(a.game.started_at ?? a.game.scheduled_at ?? a.game.created_at)
      const tb = Date.parse(b.game.started_at ?? b.game.scheduled_at ?? b.game.created_at)
      return tb - ta
    })

    const played = new Set(gameLog.map((entry) => entry.game.id))
    const shots = this.events.filter(
      (e) => e.player_id === playerId && !e.voided && played.has(e.game_id) && isFieldGoalType(e.type),
    )
    return { player, gameLog, shots }
  }

  async listGames(): Promise<GameWithTeams[]> {
    const order = { live: 0, scheduled: 1, final: 2 } as const
    return this.games
      .map((g) => this.buildGameWithTeams(g))
      .sort((a, b) => {
        const diff = order[a.status] - order[b.status]
        if (diff !== 0) return diff
        const ta = Date.parse(a.scheduled_at ?? a.created_at)
        const tb = Date.parse(b.scheduled_at ?? b.created_at)
        return tb - ta
      })
  }

  async listGamePlayerStats(gameId: string) {
    return [...this.computePlayerGameStats(gameId).values()]
  }

  async getGameBundle(gameId: string): Promise<{
    game: GameWithTeams
    roster: RosterPlayer[]
    events: GameEventRow[]
  } | null> {
    const raw = this.games.find((g) => g.id === gameId)
    if (!raw) return null
    const playerMap = new Map(this.players.map((p) => [p.id, p]))
    const roster: RosterPlayer[] = this.gamePlayers
      .filter((gp) => gp.game_id === gameId)
      .map((gp) => {
        const p = playerMap.get(gp.player_id)
        if (!p) return null
        return { ...p, side: gp.side }
      })
      .filter((x): x is RosterPlayer => x !== null)
      .sort((a, b) => (a.jersey_number ?? 999) - (b.jersey_number ?? 999) || a.name.localeCompare(b.name))

    const events = this.events
      .filter((e) => e.game_id === gameId)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))

    return {
      game: this.buildGameWithTeams(raw),
      roster,
      events,
    }
  }

  // --- Organizer CRUD ---
  async createTeam(input: TeamInsert): Promise<TeamRow> {
    this.requireOrganizer()
    const name = input.name.trim()
    if (!name) throw new Error('Team name is required.')
    if (this.teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`Team "${name}" already exists.`)
    }
    const team: TeamRow = {
      id: input.id ?? makeUuid(),
      name,
      color: input.color ?? '#1f4e9c',
    }
    this.teams.push(team)
    this.emitRefresh()
    return team
  }

  async updateTeam(id: string, input: TeamUpdate): Promise<TeamRow> {
    this.requireOrganizer()
    const idx = this.teams.findIndex((t) => t.id === id)
    if (idx < 0) throw new Error('Team not found.')
    const nextName = input.name !== undefined ? input.name.trim() : this.teams[idx].name
    if (!nextName) throw new Error('Team name is required.')
    if (this.teams.some((t) => t.id !== id && t.name.toLowerCase() === nextName.toLowerCase())) {
      throw new Error(`Team "${nextName}" already exists.`)
    }
    const updated: TeamRow = {
      ...this.teams[idx],
      name: nextName,
      color: input.color ?? this.teams[idx].color,
    }
    this.teams[idx] = updated
    this.emitRefresh()
    return updated
  }

  async deleteTeam(id: string): Promise<void> {
    this.requireOrganizer()
    if (this.games.some((g) => g.home_team_id === id || g.away_team_id === id)) {
      throw new Error('Cannot delete a team that is referenced by existing games.')
    }
    this.teams = this.teams.filter((t) => t.id !== id)
    this.players = this.players.map((p) => (p.team_id === id ? { ...p, team_id: null } : p))
    this.emitRefresh()
  }

  async createPlayer(input: PlayerInsert): Promise<PlayerRow> {
    this.requireOrganizer()
    const name = input.name.trim()
    if (!name) throw new Error('Player name is required.')
    if (input.jersey_number !== undefined && input.jersey_number !== null) {
      if (input.jersey_number < 0 || input.jersey_number > 99) {
        throw new Error('Jersey number must be between 0 and 99.')
      }
    }
    const player: PlayerRow = {
      id: input.id ?? makeUuid(),
      name,
      jersey_number: input.jersey_number ?? null,
      team_id: input.team_id ?? null,
    }
    this.players.push(player)
    this.joinTeamGames(player)
    this.emitRefresh()
    return player
  }

  async updatePlayer(id: string, input: PlayerUpdate): Promise<PlayerRow> {
    this.requireOrganizer()
    const idx = this.players.findIndex((p) => p.id === id)
    if (idx < 0) throw new Error('Player not found.')
    if (input.jersey_number !== undefined && input.jersey_number !== null) {
      if (input.jersey_number < 0 || input.jersey_number > 99) {
        throw new Error('Jersey number must be between 0 and 99.')
      }
    }
    const updated: PlayerRow = {
      ...this.players[idx],
      name: input.name !== undefined ? input.name.trim() : this.players[idx].name,
      jersey_number: input.jersey_number !== undefined ? input.jersey_number : this.players[idx].jersey_number,
      team_id: input.team_id !== undefined ? input.team_id : this.players[idx].team_id,
    }
    if (!updated.name) throw new Error('Player name is required.')
    const oldTeam = this.players[idx].team_id
    this.players[idx] = updated
    if (updated.team_id !== oldTeam) {
      this.leaveScheduledGames(id, oldTeam)
      this.joinTeamGames(updated)
    }
    this.emitRefresh()
    return updated
  }

  // These two mirror the sync_player_rosters trigger: a team's players are on the roster of its games.
  private joinTeamGames(player: PlayerRow) {
    this.games = this.games.map((g) => {
      const side = g.home_team_id === player.team_id ? 'home' : g.away_team_id === player.team_id ? 'away' : null
      if (!side || g.status === 'final') return g
      if (this.gamePlayers.some((gp) => gp.game_id === g.id && gp.player_id === player.id)) return g
      this.gamePlayers.push({ game_id: g.id, player_id: player.id, side })
      const lineup = g[`on_court_${side}`]
      return g.status === 'scheduled' && lineup.length < 5 ? { ...g, [`on_court_${side}`]: [...lineup, player.id] } : g
    })
  }

  /** From one team's scheduled games, or from all of them when the player is deleted. */
  private leaveScheduledGames(playerId: string, teamId?: string | null) {
    this.games = this.games.map((g) => {
      const entry = this.gamePlayers.find((gp) => gp.game_id === g.id && gp.player_id === playerId)
      if (!entry || g.status !== 'scheduled') return g
      if (teamId !== undefined && g[`${entry.side}_team_id`] !== teamId) return g
      this.gamePlayers = this.gamePlayers.filter((gp) => gp !== entry)
      return {
        ...g,
        on_court_home: g.on_court_home.filter((id) => id !== playerId),
        on_court_away: g.on_court_away.filter((id) => id !== playerId),
      }
    })
  }

  async deletePlayer(id: string): Promise<void> {
    this.requireOrganizer()
    const started = new Set(this.games.filter((g) => g.status !== 'scheduled').map((g) => g.id))
    if (this.gamePlayers.some((gp) => gp.player_id === id && started.has(gp.game_id))) {
      throw new Error('This player is on the roster of a game that has started, so they can\'t be deleted.')
    }
    this.leaveScheduledGames(id)
    this.players = this.players.filter((p) => p.id !== id)
    this.emitRefresh()
  }

  async createGame(
    input: GameInsert,
    roster?: { homePlayerIds: string[]; awayPlayerIds: string[] },
  ): Promise<GameRow> {
    this.requireOrganizer()
    if (input.home_team_id === input.away_team_id) {
      throw new Error('Home team and away team must be different.')
    }
    const rules = normalizeRules(input.rules ?? DEFAULT_FIBA_RULES)
    const homeIds =
      roster?.homePlayerIds ??
      this.players.filter((p) => p.team_id === input.home_team_id).map((p) => p.id)
    const awayIds =
      roster?.awayPlayerIds ??
      this.players.filter((p) => p.team_id === input.away_team_id).map((p) => p.id)

    const game: GameRow = {
      id: input.id ?? makeUuid(),
      home_team_id: input.home_team_id,
      away_team_id: input.away_team_id,
      status: input.status ?? 'scheduled',
      rules,
      period: input.period ?? 1,
      clock_ms: input.clock_ms ?? rules.period_ms,
      shot_clock_ms: input.shot_clock_ms ?? rules.shot_ms,
      possession: input.possession ?? null,
      on_court_home: input.on_court_home ?? homeIds.slice(0, 5),
      on_court_away: input.on_court_away ?? awayIds.slice(0, 5),
      scheduled_at: input.scheduled_at ?? new Date().toISOString(),
      started_at: input.started_at ?? null,
      ended_at: input.ended_at ?? null,
      created_at: new Date().toISOString(),
    }
    this.games.push(game)

    for (const pid of homeIds) {
      this.gamePlayers.push({ game_id: game.id, player_id: pid, side: 'home' })
    }
    for (const pid of awayIds) {
      if (!homeIds.includes(pid)) {
        this.gamePlayers.push({ game_id: game.id, player_id: pid, side: 'away' })
      }
    }

    this.emitGame(game)
    return game
  }

  async updateGame(id: string, patch: GameUpdate): Promise<GameRow> {
    this.requireOrganizer()
    const idx = this.games.findIndex((g) => g.id === id)
    if (idx < 0) throw new Error('Game not found.')
    const prev = this.games[idx]
    const next: GameRow = {
      ...prev,
      ...patch,
      rules: patch.rules ? normalizeRules({ ...prev.rules, ...patch.rules }) : prev.rules,
    }
    if (next.home_team_id === next.away_team_id) {
      throw new Error('Home team and away team must be different.')
    }
    this.games[idx] = next
    this.emitGame(next)
    return next
  }

  // Mirrors the replace_game_rosters RPC: validate first, then swap both sides and prune lineups.
  async replaceGameRosters(
    gameId: string,
    rosters: { homePlayerIds: string[]; awayPlayerIds: string[] },
  ): Promise<void> {
    this.requireOrganizer()
    const idx = this.games.findIndex((g) => g.id === gameId)
    if (idx < 0) throw new Error('This game no longer exists.')
    const home = [...new Set(rosters.homePlayerIds)]
    const away = [...new Set(rosters.awayPlayerIds)]
    if (home.some((id) => away.includes(id))) throw new Error("A player can't be on both rosters.")
    if ([...home, ...away].some((id) => !this.players.some((p) => p.id === id))) {
      throw new Error('A roster player no longer exists.')
    }
    this.gamePlayers = [
      ...this.gamePlayers.filter((gp) => gp.game_id !== gameId),
      ...home.map((player_id): GamePlayerRow => ({ game_id: gameId, player_id, side: 'home' })),
      ...away.map((player_id): GamePlayerRow => ({ game_id: gameId, player_id, side: 'away' })),
    ]
    const game = this.games[idx]
    this.games[idx] = {
      ...game,
      on_court_home: game.on_court_home.filter((id) => home.includes(id)),
      on_court_away: game.on_court_away.filter((id) => away.includes(id)),
    }
    this.emitGame(this.games[idx])
  }

  async deleteGame(id: string): Promise<void> {
    this.requireOrganizer()
    this.games = this.games.filter((g) => g.id !== id)
    this.gamePlayers = this.gamePlayers.filter((gp) => gp.game_id !== id)
    this.events = this.events.filter((e) => e.game_id !== id)
    this.pins.delete(this.pinKey(id, 'home'))
    this.pins.delete(this.pinKey(id, 'away'))
    this.emitRefresh()
  }

  // --- Direct Organizer Event Actions ---
  async recordOrganizerEvent(gameId: string, side: Side, event: RecordEventInput): Promise<GameEventRow> {
    this.requireOrganizer()
    const game = this.games.find((g) => g.id === gameId)
    if (!game) throw new Error('Game not found.')
    if (event.type !== 'timeout' && !event.player_id) {
      throw new Error('player_id is required unless event type is timeout.')
    }
    const row: GameEventRow = {
      id: event.id ?? makeUuid(),
      game_id: gameId,
      side,
      player_id: event.player_id ?? null,
      type: event.type,
      period: event.period ?? game.period,
      clock_ms: event.clock_ms ?? game.clock_ms,
      on_court_home: event.on_court_home ?? [],
      on_court_away: event.on_court_away ?? [],
      shot_x: event.shot_x ?? null,
      shot_y: event.shot_y ?? null,
      voided: false,
      created_at: new Date().toISOString(),
    }
    this.events.push(row)
    this.emitEvent(row)
    return row
  }

  async voidOrganizerEvent(eventId: string): Promise<GameEventRow> {
    this.requireOrganizer()
    const idx = this.events.findIndex((e) => e.id === eventId)
    if (idx < 0) throw new Error('Event not found.')
    const updated: GameEventRow = { ...this.events[idx], voided: true }
    this.events[idx] = updated
    this.emitEvent(updated)
    return updated
  }

  // --- Scorer PIN RPCs (mirrors supabase/migrations/20261129000000_init.sql) ---
  async setScorerPin(gameId: string, side: Side): Promise<string> {
    this.requireOrganizer()
    const pin = make4DigitPin()
    const record: PinRecord = {
      pin,
      failedAttempts: 0,
      expiresAtMs: Date.now() + PIN_TTL_MS,
    }
    this.pins.set(this.pinKey(gameId, side), record)
    this.postSync({ kind: 'pin', gameId, side, record })
    this.emitRefresh(false)
    return pin
  }

  async getScorerPinStatus(gameId: string, side: Side): Promise<ScorerPinStatus> {
    const rec = this.pins.get(this.pinKey(gameId, side))
    if (!rec) {
      return { hasPin: false, locked: false, expired: false, expiresAt: null, lastGeneratedPin: null }
    }
    return {
      hasPin: true,
      locked: rec.failedAttempts >= MAX_PIN_FAILURES,
      expired: rec.expiresAtMs < Date.now(),
      expiresAt: new Date(rec.expiresAtMs).toISOString(),
      lastGeneratedPin: rec.pin,
    }
  }

  private checkScorerPinInternal(
    gameId: string,
    side: Side,
    pin: string,
  ): { ok: boolean; reason?: 'invalid' | 'locked' | 'expired' | 'missing' } {
    const key = this.pinKey(gameId, side)
    const rec = this.pins.get(key)
    if (!rec) return { ok: false, reason: 'missing' }
    if (rec.failedAttempts >= MAX_PIN_FAILURES) return { ok: false, reason: 'locked' }
    if (rec.expiresAtMs < Date.now()) return { ok: false, reason: 'expired' }
    if (rec.pin !== pin) {
      rec.failedAttempts += 1
      this.postSync({ kind: 'pin', gameId, side, record: rec })
      return { ok: false, reason: rec.failedAttempts >= MAX_PIN_FAILURES ? 'locked' : 'invalid' }
    }
    return { ok: true }
  }

  async verifyScorerPin(
    gameId: string,
    side: Side,
    pin: string,
  ): Promise<{ ok: boolean; reason?: 'invalid' | 'locked' | 'expired' | 'missing' }> {
    return this.checkScorerPinInternal(gameId, side, pin)
  }

  async recordEvent(
    gameId: string,
    side: Side,
    pin: string,
    event: RecordEventInput,
  ): Promise<string | null> {
    const check = this.checkScorerPinInternal(gameId, side, pin)
    if (!check.ok) return null
    if (event.id && this.events.some((e) => e.id === event.id)) return event.id

    const game = this.games.find((g) => g.id === gameId)
    if (!game) throw new Error('game not found')
    if (game.status !== 'live') {
      throw new NotLiveError('game is not live')
    }
    const playerId = event.player_id ?? null
    if (event.type !== 'timeout' && !playerId) {
      throw new Error('player_id is required unless type is timeout')
    }
    if (
      playerId !== null &&
      !this.gamePlayers.some((gp) => gp.game_id === gameId && gp.player_id === playerId && gp.side === side)
    ) {
      throw new Error("player is not on this team's roster")
    }

    // Like record_event: this side's lineup (sent, else saved) must be up to 5 distinct players from
    // its roster; the opposing lineup always comes from the saved game.
    const own = (side === 'home' ? event.on_court_home : event.on_court_away) ??
      (side === 'home' ? game.on_court_home : game.on_court_away)
    if (own.length > 5 || new Set(own).size !== own.length) {
      throw new Error('lineup must be up to 5 distinct players')
    }
    if (!own.every((id) => this.gamePlayers.some((gp) => gp.game_id === gameId && gp.player_id === id && gp.side === side))) {
      throw new Error("player is not on this team's roster")
    }

    const row: GameEventRow = {
      id: event.id ?? makeUuid(),
      game_id: gameId,
      side,
      player_id: playerId,
      type: event.type,
      period: event.period ?? game.period,
      clock_ms: event.clock_ms ?? game.clock_ms,
      on_court_home: side === 'home' ? [...own] : game.on_court_home,
      on_court_away: side === 'away' ? [...own] : game.on_court_away,
      shot_x: event.shot_x ?? null,
      shot_y: event.shot_y ?? null,
      voided: false,
      created_at: new Date().toISOString(),
    }
    this.events.push(row)
    this.emitEvent(row)
    return row.id
  }

  async voidEvent(eventId: string, pin: string): Promise<boolean | null> {
    const idx = this.events.findIndex((e) => e.id === eventId)
    if (idx < 0) throw new Error('event not found')
    const ev = this.events[idx]
    const check = this.checkScorerPinInternal(ev.game_id, ev.side, pin)
    if (!check.ok) return null
    if (ev.voided) return true
    if (this.games.find((g) => g.id === ev.game_id)?.status !== 'live') throw new NotLiveError('game is not live')
    const updated: GameEventRow = { ...ev, voided: true }
    this.events[idx] = updated
    this.emitEvent(updated)
    return true
  }

  // Mirrors set_lineup.
  async setScorerLineup(gameId: string, side: Side, pin: string, playerIds: string[]): Promise<boolean | null> {
    if (!this.checkScorerPinInternal(gameId, side, pin).ok) return null
    if (playerIds.length > 5 || new Set(playerIds).size !== playerIds.length) {
      throw new Error('lineup must be up to 5 distinct players')
    }
    if (!playerIds.every((id) => this.gamePlayers.some((gp) => gp.game_id === gameId && gp.player_id === id && gp.side === side))) {
      throw new Error("player is not on this team's roster")
    }
    const idx = this.games.findIndex((g) => g.id === gameId)
    if (idx < 0) throw new Error('game not found')
    this.games[idx] = { ...this.games[idx], [side === 'home' ? 'on_court_home' : 'on_court_away']: [...playerIds] }
    this.emitGame(this.games[idx])
    return true
  }

  // --- Realtime Channel ---
  joinGame(gameId: string, handlers: GameChannelHandlers): GameChannelSubscription {
    let set = this.gameChannels.get(gameId)
    if (!set) {
      set = new Set()
      this.gameChannels.set(gameId, set)
    }
    set.add(handlers)

    return {
      sendClock: (clock: ClockBroadcast) => {
        const subs = this.gameChannels.get(gameId)
        subs?.forEach((h) => {
          if (h !== handlers) h.onClock?.(clock)
        })
        this.postSync({ kind: 'clock', gameId, payload: clock })
      },
      leave: () => {
        set?.delete(handlers)
        if (set && set.size === 0) this.gameChannels.delete(gameId)
      },
    }
  }

  subscribeAll(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

export const defaultMockStore = new MockGameStore()
