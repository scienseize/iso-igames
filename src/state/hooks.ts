import { useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { isFieldGoalType } from '../data/courtSvg'
import { periodDurationMs, TIMEOUT_MS, TIMEOUT_WARNING_MS } from '../data/rules'
import type {
  ClockBroadcast,
  EventType,
  GameEventRow,
  GameRow,
  GameStatus,
  GameWithTeams,
  PlayerGameLogEntry,
  PlayerWithCareer,
  RosterPlayer,
  Side,
  TeamRow,
} from '../data/types'
import { NotLiveError, OfflineError } from '../data/types'
import { buzz, unlockAudio } from '../lib/buzzer'
import {
  type Clock,
  expired,
  fromSnapshot,
  remaining,
  set as setClock,
  snapshot,
  start,
  stop,
  stopped,
} from '../lib/clock'
import type { ClockOwner } from '../lib/realtime'
import { boxScore, type Line, teamStats, type TeamStats } from '../lib/stats'
import { everyMs } from '../lib/ticker'
import { makeUuid } from '../lib/uuid'
import { DataSourceContext } from './context'
import type { Outbox } from './outbox'

const EMPTY_ROSTER: RosterPlayer[] = []
const EMPTY_EVENTS: GameEventRow[] = []
const EMPTY_LINEUP: string[] = []

const SIGNAL_LOST_MS = 5_000

export function useDataSource() {
  return useContext(DataSourceContext)
}

export function useOrganizerAuth() {
  const ds = useDataSource()
  const subscribe = useCallback((cb: () => void) => ds.subscribeAll(cb), [ds])
  const getSnapshot = useCallback(() => ds.getOrganizerUser(), [ds])
  const user = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const signIn = useCallback((email: string, password?: string) => ds.signInOrganizer(email, password), [ds])
  const signOut = useCallback(() => ds.signOutOrganizer(), [ds])

  return {
    user,
    isOrganizer: Boolean(user?.isOrganizer),
    signIn,
    signOut,
  }
}

export function useGames() {
  const ds = useDataSource()
  const [games, setGames] = useState<GameWithTeams[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rev, setRev] = useState(0)

  const refresh = useCallback(() => setRev((r) => r + 1), [])

  useEffect(() => {
    let active = true
    const fetchGames = () => {
      void ds
        .listGames()
        .then((list) => {
          if (!active) return
          setGames(list)
          setError(null)
          setLoading(false)
        })
        .catch((err) => {
          if (!active) return
          setError(err instanceof Error ? err.message : 'Failed to load games.')
          setLoading(false)
        })
    }
    fetchGames()
    const unsub = ds.subscribeAll(fetchGames)
    return () => {
      active = false
      unsub()
    }
  }, [ds, rev])

  return { games, loading, error, refresh }
}

export function useTeams() {
  const ds = useDataSource()
  const [teams, setTeams] = useState<TeamRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rev, setRev] = useState(0)

  const refresh = useCallback(() => setRev((r) => r + 1), [])

  useEffect(() => {
    let active = true
    const fetchTeams = () => {
      void ds
        .listTeams()
        .then((list) => {
          if (!active) return
          setTeams(list)
          setError(null)
          setLoading(false)
        })
        .catch((err) => {
          if (!active) return
          setError(err instanceof Error ? err.message : 'Failed to load teams.')
          setLoading(false)
        })
    }
    fetchTeams()
    const unsub = ds.subscribeAll(fetchTeams)
    return () => {
      active = false
      unsub()
    }
  }, [ds, rev])

  return { teams, loading, error, refresh }
}

export function usePlayers() {
  const ds = useDataSource()
  const [players, setPlayers] = useState<PlayerWithCareer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rev, setRev] = useState(0)

  const refresh = useCallback(() => setRev((r) => r + 1), [])

  useEffect(() => {
    let active = true
    const fetchPlayers = () => {
      void ds
        .listPlayersWithCareer()
        .then((list) => {
          if (!active) return
          setPlayers(list)
          setError(null)
          setLoading(false)
        })
        .catch((err) => {
          if (!active) return
          setError(err instanceof Error ? err.message : 'Failed to load players.')
          setLoading(false)
        })
    }
    fetchPlayers()
    const unsub = ds.subscribeAll(fetchPlayers)
    return () => {
      active = false
      unsub()
    }
  }, [ds, rev])

  return { players, loading, error, refresh }
}

export function usePlayerDetail(playerId: string | undefined) {
  const ds = useDataSource()
  const [state, setState] = useState<{
    loadedId: string | undefined
    player: PlayerWithCareer | null
    gameLog: PlayerGameLogEntry[]
    shots: GameEventRow[]
    error: string | null
  }>({ loadedId: undefined, player: null, gameLog: [], shots: [], error: null })
  const [rev, setRev] = useState(0)

  const refresh = useCallback(() => setRev((r) => r + 1), [])

  useEffect(() => {
    if (!playerId) return
    let active = true
    const fetchDetail = () => {
      void ds
        .getPlayerDetail(playerId)
        .then((detail) => {
          if (!active) return
          setState({
            loadedId: playerId,
            player: detail?.player ?? null,
            gameLog: detail?.gameLog ?? [],
            shots: detail?.shots ?? [],
            error: null,
          })
        })
        .catch((err) => {
          if (!active) return
          setState({
            loadedId: playerId,
            player: null,
            gameLog: [],
            shots: [],
            error: err instanceof Error ? err.message : 'Failed to load player.',
          })
        })
    }
    fetchDetail()
    const unsub = ds.subscribeAll(fetchDetail)
    return () => {
      active = false
      unsub()
    }
  }, [ds, playerId, rev])

  const loading = Boolean(playerId) && state.loadedId !== playerId
  return {
    player: state.loadedId === playerId ? state.player : null,
    gameLog: state.loadedId === playerId ? state.gameLog : [],
    shots: state.shots, // only read once player is loaded
    loading,
    error: state.loadedId === playerId ? state.error : null,
    refresh,
  }
}

/**
 * One game, live. `overlay` adds changes that this device has made but the server hasn't confirmed yet
 * (the scorer phone's outbox), so they count in the score, fouls and timeouts at once.
 */
export function useGame(gameId: string | undefined, overlay?: (events: GameEventRow[]) => GameEventRow[]) {
  const ds = useDataSource()
  const [bundleState, setBundleState] = useState<{
    loadedId: string | undefined
    game: GameWithTeams | null
    roster: RosterPlayer[]
    events: GameEventRow[]
    error: string | null
  }>({ loadedId: undefined, game: null, roster: [], events: [], error: null })
  const [rev, setRev] = useState(0)

  const refresh = useCallback(() => setRev((r) => r + 1), [])

  useEffect(() => {
    if (!gameId) return
    let active = true
    let retry: ReturnType<typeof setTimeout> | undefined
    let asked = 0
    let shown = 0
    const fetchBundle = () => {
      clearTimeout(retry)
      const request = ++asked
      void ds
        .getGameBundle(gameId)
        .then((bundle) => {
          if (!active || request < shown) return // a newer answer is already on screen
          shown = request
          setBundleState({
            loadedId: gameId,
            game: bundle?.game ?? null,
            roster: bundle?.roster ?? [],
            events: bundle?.events ?? [],
            error: null,
          })
        })
        .catch((err) => {
          if (!active) return
          retry = setTimeout(fetchBundle, 3000)
          // A failed refresh must not take a running game off the screen: keep what we have.
          setBundleState((prev) =>
            prev.loadedId === gameId && prev.game
              ? prev
              : {
                  loadedId: gameId,
                  game: null,
                  roster: [],
                  events: [],
                  error: err instanceof Error ? err.message : 'Failed to load game.',
                },
          )
        })
    }

    fetchBundle()
    const unsubAll = ds.subscribeAll(fetchBundle)

    const channel = ds.joinGame(gameId, {
      onEvent: (incoming) => {
        if (!active) return
        setBundleState((prev) => {
          if (prev.loadedId !== gameId) return prev
          const idx = prev.events.findIndex((e) => e.id === incoming.id)
          const nextEvents =
            idx >= 0
              ? prev.events.map((e, i) => (i === idx ? incoming : e))
              : [...prev.events, incoming]
          return { ...prev, events: nextEvents }
        })
      },
      onGame: (updatedGame: GameRow) => {
        if (!active) return
        setBundleState((prev) => {
          if (prev.loadedId !== gameId || !prev.game) return prev
          return { ...prev, game: { ...prev.game, ...updatedGame } }
        })
      },
    })

    return () => {
      active = false
      clearTimeout(retry)
      unsubAll()
      channel.leave()
    }
  }, [ds, gameId, rev])

  const isCurrent = bundleState.loadedId === gameId
  const roster = isCurrent ? bundleState.roster : EMPTY_ROSTER
  const savedEvents = isCurrent ? bundleState.events : EMPTY_EVENTS
  const events = useMemo(() => (overlay ? overlay(savedEvents) : savedEvents), [overlay, savedEvents])
  const game = isCurrent ? bundleState.game : null
  const error = isCurrent ? bundleState.error : null
  const loading = Boolean(gameId) && !isCurrent

  const box: Map<string, Line> = useMemo(
    () => boxScore(events, roster.map((r) => ({ player_id: r.id, side: r.side })), game ?? undefined),
    [events, roster, game],
  )

  const teamTotals: Record<Side, TeamStats> = useMemo(() => teamStats(events), [events])

  const liveGame: GameWithTeams | null = useMemo(() => {
    if (!game) return null
    return {
      ...game,
      home_points: teamTotals.home.points,
      away_points: teamTotals.away.points,
    }
  }, [game, teamTotals])

  return {
    game: liveGame,
    roster,
    events,
    box,
    teamTotals,
    // The saved lineups (phones save theirs on every change; Realtime pushes game updates), kept
    // as-is when empty. Event snapshots lag behind a substitution made without a stat.
    onCourtHome: game?.on_court_home ?? EMPTY_LINEUP,
    onCourtAway: game?.on_court_away ?? EMPTY_LINEUP,
    loading,
    error,
    refresh,
  }
}

type BroadcastClockState = {
  gameId: string
  gameClock: Clock
  shotClock: Clock
  period: number
  possession: Side | null
  timeout: { side: Side; clock: Clock } | null
}

/**
 * Receiver-side clock hook for /board/:gameId, /games/:id, and /score/:gameId/:side.
 * Rebuilds local drift-free clocks using fromSnapshot() whenever the console broadcasts.
 */
export function useBoardClock(gameId: string | undefined, game: GameWithTeams | null) {
  const ds = useDataSource()
  const [broadcast, setBroadcast] = useState<BroadcastClockState | null>(null)
  const [now, setNow] = useState(() => performance.now())
  const heardAtRef = useRef(0)
  const [signalLost, setSignalLost] = useState(false)

  useEffect(() => {
    if (!gameId) return
    const sub = ds.joinGame(gameId, {
      onClock: (payload: ClockBroadcast) => {
        const t = performance.now()
        heardAtRef.current = t
        setSignalLost(false)
        setBroadcast({
          gameId,
          gameClock: fromSnapshot(payload.game, t),
          shotClock: fromSnapshot(payload.shot, t),
          period: payload.period,
          possession: payload.possession,
          timeout: payload.timeout ? { side: payload.timeout.side, clock: fromSnapshot(payload.timeout.clock, t) } : null,
        })
        setNow(t)
      },
    })
    return () => {
      sub.leave()
    }
  }, [ds, gameId])

  // The console sends at least once a second during a live game, so silence means it (or this
  // device's connection) is gone and the clock shown here is a guess.
  const isLive = game?.status === 'live'
  useEffect(() => {
    if (!isLive) return
    heardAtRef.current = performance.now()
    const timer = setInterval(() => setSignalLost(performance.now() - heardAtRef.current > SIGNAL_LOST_MS), 1000)
    return () => clearInterval(timer)
  }, [isLive, gameId])

  const activeBroadcast = broadcast && broadcast.gameId === gameId ? broadcast : null
  const gameClock = activeBroadcast ? activeBroadcast.gameClock : stopped(game?.clock_ms ?? 600_000)
  const shotClock = activeBroadcast ? activeBroadcast.shotClock : stopped(game?.shot_clock_ms ?? 24_000)
  const period = activeBroadcast ? activeBroadcast.period : (game?.period ?? 1)
  const possession = activeBroadcast ? activeBroadcast.possession : (game?.possession ?? null)
  const timeout = activeBroadcast?.timeout ?? null

  const isRunning =
    gameClock.runningSince !== null || shotClock.runningSince !== null || timeout?.clock.runningSince != null

  useEffect(() => {
    if (!isRunning) return
    let rafId = 0
    const tick = () => {
      setNow(performance.now())
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isRunning])

  const gameMs = remaining(gameClock, now)
  const shotMs = remaining(shotClock, now)
  const timeoutMs = timeout ? remaining(timeout.clock, now) : 0

  return {
    gameMs,
    shotMs,
    gameRunning: gameClock.runningSince !== null && gameMs > 0,
    shotRunning: shotClock.runningSince !== null && shotMs > 0,
    period,
    possession,
    /** The team on a running timeout, or null. The console ends it at 0 or early. */
    timeoutSide: timeout && timeoutMs > 0 ? timeout.side : null,
    timeoutMs,
    hasBroadcast: Boolean(activeBroadcast),
    /** Live game, but nothing heard from the console for a few seconds. */
    signalLost: isLive && signalLost,
  }
}

type ConsoleClockState = {
  gameId: string
  gameClock: Clock
  shotClock: Clock
  period: number
  possession: Side | null
  /** A running team timeout. Broadcast only, never saved: it isn't official game state. */
  timeout: { side: Side; clock: Clock } | null
}

const LISTEN_MS = 2_500 // a console in charge is heard at least once a second
const SAVE_EVERY_MS = 10_000 // while the clock runs, for a replacement laptop
const RETRY_SAVE_MS = 3_000
const RESTORE_WITHIN_MS = 60_000
const PHONE_TIMEOUT_WINDOW_MS = 5_000

const toBroadcast = (st: ConsoleClockState, t: number): ClockBroadcast => ({
  game: snapshot(st.gameClock, t),
  shot: snapshot(st.shotClock, t),
  period: st.period,
  possession: st.possession,
  timeout: st.timeout ? { side: st.timeout.side, clock: snapshot(st.timeout.clock, t) } : null,
})

const fromBroadcast = (gameId: string, c: ClockBroadcast, t: number): ConsoleClockState => ({
  gameId,
  gameClock: fromSnapshot(c.game, t),
  shotClock: fromSnapshot(c.shot, t),
  period: c.period,
  possession: c.possession,
  timeout: c.timeout ? { side: c.timeout.side, clock: fromSnapshot(c.timeout.clock, t) } : null,
})

/** Should `a` run the clock rather than `b`? Both consoles evaluate this and reach the same answer. */
function outranks(a: ClockOwner, b: ClockOwner) {
  if (a.takeovers !== b.takeovers) return a.takeovers > b.takeovers
  if (Math.abs(a.ageMs - b.ageMs) > 2_000) return a.ageMs > b.ageMs
  return a.id < b.id
}

// This laptop's copy of the clock, kept so that a reload or crash doesn't lose the game time.
type ClockBackup = { at: number; takeovers: number; clock: ClockBroadcast }
const backupKey = (gameId: string) => `ballgame_clock:${gameId}`

function writeBackup(gameId: string, backup: ClockBackup | null) {
  try {
    if (backup) localStorage.setItem(backupKey(gameId), JSON.stringify(backup))
    else localStorage.removeItem(backupKey(gameId))
  } catch {
    // No storage: the clock saved to the game every few seconds is the fallback.
  }
}

/** The clock as it would read now had the page not been reloaded. Play goes on during a reload. */
function readBackup(gameId: string | undefined): { state: ConsoleClockState; takeovers: number } | null {
  if (!gameId) return null
  try {
    const backup = JSON.parse(localStorage.getItem(backupKey(gameId)) ?? 'null') as ClockBackup | null
    const away = backup ? Date.now() - backup.at : 0
    if (!backup || away < 0 || away > RESTORE_WITHIN_MS) return null
    const t = performance.now()
    const state = fromBroadcast(gameId, backup.clock, t)
    const late = (c: Clock): Clock => (c.runningSince === null ? c : { ...c, runningSince: t - away })
    return {
      takeovers: backup.takeovers,
      state: {
        ...state,
        gameClock: late(state.gameClock),
        shotClock: late(state.shotClock),
        timeout: state.timeout && { ...state.timeout, clock: late(state.timeout.clock) },
      },
    }
  } catch {
    return null
  }
}

/**
 * Authoritative clock controller for /console/:gameId.
 * Runs both clocks locally via src/lib/clock.ts, broadcasts them, triggers the Web Audio buzzer on
 * expiration, and saves to games on every pause or period change and every few seconds in between.
 *
 * Only one console runs the clock. A newly opened one listens first; if another is in charge it
 * follows along (`following`) until the operator takes over.
 */
export function useConsoleClocks(gameId: string | undefined, game: GameWithTeams | null) {
  const ds = useDataSource()
  // Only an organizer's console is the official clock. A read-only console can still run its
  // clocks on screen, but never publishes or saves them (Realtime policies enforce the same).
  const { isOrganizer } = useOrganizerAuth()
  const isOrganizerRef = useRef(isOrganizer)
  const [restored] = useState(() => readBackup(gameId))
  const [override, setOverride] = useState<ConsoleClockState | null>(restored?.state ?? null)
  const [audioUnlocked, setAudioUnlocked] = useState(false)
  const [now, setNow] = useState(() => performance.now())
  const [following, setFollowing] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // A status change shows (and the clock obeys it) at once, even while saving it has to wait for wifi.
  const [pendingStatus, setPendingStatus] = useState<GameStatus | null>(null)
  if (pendingStatus && pendingStatus === game?.status) setPendingStatus(null)
  const status = pendingStatus ?? game?.status
  const statusRef = useRef(status)
  useEffect(() => {
    statusRef.current = status
  }, [status])

  const activeState: ConsoleClockState = useMemo(() => {
    if (override && override.gameId === gameId) return override
    return {
      gameId: gameId ?? '',
      gameClock: stopped(game?.clock_ms ?? 600_000),
      shotClock: stopped(game?.shot_clock_ms ?? 24_000),
      period: game?.period ?? 1,
      possession: game?.possession ?? null,
      timeout: null,
    }
  }, [override, gameId, game?.clock_ms, game?.shot_clock_ms, game?.period, game?.possession])

  const stateRef = useRef<ConsoleClockState>(activeState)
  const channelRef = useRef<ReturnType<typeof ds.joinGame> | null>(null)
  const gameBuzzedRef = useRef(false)
  const shotBuzzedRef = useRef(false)
  const timeoutWarnedRef = useRef(false)
  const ownTimeoutsRef = useRef(new Set<string>())

  // Who runs the clock: this console ('leading'), another ('following'), or not known yet.
  const roleRef = useRef<'listening' | 'leading' | 'following'>('listening')
  const meRef = useRef({ id: '', takeovers: restored?.takeovers ?? 0, since: 0 })
  const leaderRef = useRef<ClockOwner | null>(null)

  useEffect(() => {
    stateRef.current = activeState
  }, [activeState])

  const lead = useCallback(() => {
    roleRef.current = 'leading'
    meRef.current.since = performance.now()
    setFollowing(false)
  }, [])

  const broadcastNow = useCallback((st: ConsoleClockState, t: number) => {
    if (!isOrganizerRef.current) return
    const { id, takeovers, since } = meRef.current
    const clock = toBroadcast(st, t)
    channelRef.current?.sendClock({ ...clock, owner: { id, takeovers, ageMs: t - since } })
    writeBackup(st.gameId, { at: Date.now(), takeovers, clock })
  }, [])

  // Saves go out one at a time, newest values last, and are retried until they get through.
  const saveRef = useRef<{ patch: Partial<GameRow> | null; busy: boolean; at: number; retry?: ReturnType<typeof setTimeout> }>({
    patch: null,
    busy: false,
    at: 0,
  })
  const flushSaves = useCallback(function flush() {
    const save = saveRef.current
    if (!gameId || save.busy || !save.patch || !isOrganizerRef.current) return
    clearTimeout(save.retry)
    const patch = save.patch
    save.patch = null
    save.busy = true
    void ds.updateGame(gameId, patch).then(
      () => {
        save.busy = false
        setSaveError(null)
        flush()
      },
      (err: unknown) => {
        save.busy = false
        save.patch = { ...patch, ...save.patch }
        setSaveError(err instanceof Error ? err.message : 'no answer from the server')
        save.retry = setTimeout(flush, RETRY_SAVE_MS)
      },
    )
  }, [ds, gameId])
  useEffect(() => () => clearTimeout(saveRef.current.retry), [])

  useEffect(() => {
    isOrganizerRef.current = isOrganizer
    flushSaves()
  }, [isOrganizer, flushSaves])

  const persistState = useCallback(
    (st: ConsoleClockState, extra?: Partial<GameRow>) => {
      const t = performance.now()
      const save = saveRef.current
      save.at = t
      save.patch = {
        ...save.patch,
        clock_ms: Math.round(remaining(st.gameClock, t)),
        shot_clock_ms: Math.round(remaining(st.shotClock, t)),
        period: st.period,
        possession: st.possession,
        ...extra,
      }
      flushSaves()
    },
    [flushSaves],
  )

  /** Every change to the clock goes through here. Refused (false) while another console is in charge. */
  const commitState = useCallback(
    (next: ConsoleClockState, t: number, shouldPersist = false, extra?: Partial<GameRow>) => {
      if (roleRef.current === 'following') return false
      if (roleRef.current === 'listening') lead()
      stateRef.current = next
      setOverride(next)
      setNow(t)
      broadcastNow(next, t)
      if (shouldPersist) persistState(next, extra)
      return true
    },
    [broadcastNow, persistState, lead],
  )

  const unlockConsoleAudio = useCallback(() => {
    try {
      unlockAudio()
      setAudioUnlocked(true)
    } catch {
      // AudioContext unavailable in headless test environments
    }
  }, [])

  const triggerGameBuzzer = useCallback(() => {
    unlockConsoleAudio()
    buzz(1500, 190)
  }, [unlockConsoleAudio])

  const triggerShotHorn = useCallback(() => {
    unlockConsoleAudio()
    buzz(800, 320)
  }, [unlockConsoleAudio])

  /** Team timeout: stops both clocks (saved) and starts the 1-minute timeout clock. */
  const startTimeout = useCallback(
    (side: Side) => {
      const t = performance.now()
      const cur = stateRef.current
      timeoutWarnedRef.current = false
      const next: ConsoleClockState = {
        ...cur,
        gameClock: stop(cur.gameClock, t),
        shotClock: stop(cur.shotClock, t),
        timeout: { side, clock: start(stopped(TIMEOUT_MS), t) },
      }
      return commitState(next, t, true)
    },
    [commitState],
  )

  /** The same, called by this console's operator. Returns the id to record the timeout under. */
  const callTimeout = useCallback(
    (side: Side) => {
      unlockConsoleAudio()
      if (!startTimeout(side)) return null
      const id = makeUuid()
      ownTimeoutsRef.current.add(id)
      return id
    },
    [unlockConsoleAudio, startTimeout],
  )

  // Join the game channel: to broadcast clocks, hear other consoles, and stop the clock for a
  // timeout called on a phone.
  useEffect(() => {
    if (!gameId) return
    roleRef.current = 'listening'
    meRef.current.id = makeUuid()
    const sub = ds.joinGame(gameId, {
      onClock: (clock) => {
        if (!clock.owner) return
        const t = performance.now()
        const { id, takeovers, since } = meRef.current
        if (roleRef.current === 'leading' && !outranks(clock.owner, { id, takeovers, ageMs: t - since })) return
        roleRef.current = 'following'
        leaderRef.current = clock.owner
        saveRef.current.patch = null // an unsent save is out of date now
        setSaveError(null)
        writeBackup(gameId, null)
        setFollowing(true)
        stateRef.current = fromBroadcast(gameId, clock, t)
        setOverride(stateRef.current)
        setNow(t)
      },
      onEvent: (e) => {
        if (e.type !== 'timeout' || e.voided || ownTimeoutsRef.current.has(e.id)) return
        // Not one that reaches us late, sent by a phone that was offline when it was called.
        const cur = stateRef.current
        const off = Math.abs(remaining(cur.gameClock, performance.now()) - e.clock_ms)
        if (statusRef.current !== 'live' || cur.period !== e.period || off > PHONE_TIMEOUT_WINDOW_MS) return
        if (cur.timeout?.side === e.side) return // already running
        startTimeout(e.side)
      },
    })
    channelRef.current = sub
    const settle = setTimeout(() => {
      if (roleRef.current === 'listening') lead()
    }, LISTEN_MS)
    return () => {
      clearTimeout(settle)
      sub.leave()
      channelRef.current = null
    }
  }, [ds, gameId, lead, startTimeout])

  const takeOver = useCallback(() => {
    if (roleRef.current !== 'following') return
    meRef.current.takeovers = (leaderRef.current?.takeovers ?? 0) + 1
    lead()
    commitState(stateRef.current, performance.now(), true)
  }, [lead, commitState])

  const isRunning =
    activeState.gameClock.runningSince !== null ||
    activeState.shotClock.runningSince !== null ||
    activeState.timeout !== null

  /** Horns, and stopping the clocks at zero. */
  const checkExpiry = useCallback(() => {
    if (roleRef.current === 'following') return // the console in charge does this
    const t = performance.now()
    const cur = stateRef.current
    if (cur.timeout) {
      const left = remaining(cur.timeout.clock, t)
      if (left <= TIMEOUT_WARNING_MS && !timeoutWarnedRef.current) {
        timeoutWarnedRef.current = true
        buzz(400, 190) // FIBA: short signal at 50 seconds
      }
      if (left === 0) {
        buzz(1500, 190) // end of the timeout
        commitState({ ...cur, timeout: null }, t)
        return
      }
    }
    if (cur.gameClock.runningSince !== null && expired(cur.gameClock, t)) {
      if (!gameBuzzedRef.current) {
        gameBuzzedRef.current = true
        buzz(1500, 190)
      }
      commitState({ ...cur, gameClock: stop(cur.gameClock, t), shotClock: stop(cur.shotClock, t) }, t, true)
      return
    }
    if (cur.shotClock.runningSince !== null && expired(cur.shotClock, t)) {
      if (!shotBuzzedRef.current) {
        shotBuzzedRef.current = true
        buzz(800, 320)
      }
      commitState({ ...cur, shotClock: stop(cur.shotClock, t) }, t)
    }
  }, [commitState])

  // Animation frames draw the digits and stop in a hidden tab; the ticker keeps the horn on time there.
  useEffect(() => {
    if (!isRunning) return
    let rafId = 0
    const draw = () => {
      setNow(performance.now())
      checkExpiry()
      rafId = requestAnimationFrame(draw)
    }
    rafId = requestAnimationFrame(draw)
    const stopTicker = everyMs(50, checkExpiry)
    return () => {
      cancelAnimationFrame(rafId)
      stopTicker()
    }
  }, [isRunning, checkExpiry])

  // Keep boards and phones in sync, including ones opened just now: 4 times a second while a clock
  // runs, once a second while stopped, and not at all once the game is over.
  useEffect(() => {
    if (!gameId) return
    let beat = 0
    return everyMs(250, () => {
      beat++
      const cur = stateRef.current
      const running = cur.gameClock.runningSince !== null || cur.shotClock.runningSince !== null || cur.timeout !== null
      if (roleRef.current !== 'leading' || statusRef.current === 'final' || (!running && beat % 4 !== 0)) return
      const t = performance.now()
      broadcastNow(cur, t)
      if (cur.gameClock.runningSince !== null && t - saveRef.current.at >= SAVE_EVERY_MS) persistState(cur)
    })
  }, [gameId, broadcastNow, persistState])

  /** False when the clock can't start: the game isn't live, or another console is in charge. */
  const startBoth = useCallback(() => {
    unlockConsoleAudio()
    if (statusRef.current !== 'live') return false
    const t = performance.now()
    const cur = stateRef.current
    const nextGame = start(cur.gameClock, t)
    const nextShot = start(cur.shotClock, t)
    if (remaining(nextGame, t) > 0) gameBuzzedRef.current = false
    if (remaining(nextShot, t) > 0) shotBuzzedRef.current = false
    saveRef.current.at = t
    // Resuming play ends any running timeout early.
    return commitState({ ...cur, gameClock: nextGame, shotClock: nextShot, timeout: null }, t)
  }, [unlockConsoleAudio, commitState])

  const stopBoth = useCallback(() => {
    const t = performance.now()
    const cur = stateRef.current
    const next: ConsoleClockState = {
      ...cur,
      gameClock: stop(cur.gameClock, t),
      shotClock: stop(cur.shotClock, t),
    }
    return commitState(next, t, true)
  }, [commitState])

  const endTimeout = useCallback(() => {
    commitState({ ...stateRef.current, timeout: null }, performance.now())
  }, [commitState])

  const toggleBoth = useCallback(
    () => (stateRef.current.gameClock.runningSince !== null ? stopBoth() : startBoth()),
    [startBoth, stopBoth],
  )

  const toggleShotClock = useCallback(() => {
    unlockConsoleAudio()
    const t = performance.now()
    const cur = stateRef.current
    const wasRunning = cur.shotClock.runningSince !== null
    if (!wasRunning && statusRef.current !== 'live') return false
    const nextShot = wasRunning ? stop(cur.shotClock, t) : start(cur.shotClock, t)
    if (remaining(nextShot, t) > 0) shotBuzzedRef.current = false
    return commitState({ ...cur, shotClock: nextShot }, t)
  }, [unlockConsoleAudio, commitState])

  const resetShotClock = useCallback(
    (ms: number) => {
      unlockConsoleAudio()
      const t = performance.now()
      const cur = stateRef.current
      const playing = cur.gameClock.runningSince !== null
      // It stops itself at 0. If play went on, a reset sets it going again; one held by hand stays held.
      const ranOut = playing && expired(cur.shotClock, t)
      const nextShot = ranOut ? start(stopped(ms), t) : setClock(cur.shotClock, ms, t)
      shotBuzzedRef.current = false
      commitState({ ...cur, shotClock: nextShot }, t, !playing)
    },
    [unlockConsoleAudio, commitState],
  )

  const setGameClockMs = useCallback(
    (ms: number) => {
      const t = performance.now()
      const cur = stateRef.current
      const clamped = Math.max(0, ms)
      if (clamped > 0) gameBuzzedRef.current = false
      commitState({ ...cur, gameClock: setClock(cur.gameClock, clamped, t) }, t, true)
    },
    [commitState],
  )

  const adjustGameClock = useCallback(
    (deltaMs: number) => setGameClockMs(remaining(stateRef.current.gameClock, performance.now()) + deltaMs),
    [setGameClockMs],
  )

  const setPeriod = useCallback(
    (nextPeriod: number) => {
      if (!game) return
      const t = performance.now()
      const cur = stateRef.current
      const safePeriod = Math.max(1, nextPeriod)
      gameBuzzedRef.current = false
      shotBuzzedRef.current = false
      const next: ConsoleClockState = {
        ...cur,
        period: safePeriod,
        gameClock: stopped(periodDurationMs(safePeriod, game.rules)),
        shotClock: stopped(game.rules.shot_ms),
      }
      commitState(next, t, true)
    },
    [game, commitState],
  )

  const setPossession = useCallback(
    (nextPos: Side | null) => {
      const t = performance.now()
      const cur = stateRef.current
      commitState({ ...cur, possession: nextPos }, t, true)
    },
    [commitState],
  )

  const togglePossession = useCallback(() => {
    const nextPos: Side = stateRef.current.possession === 'home' ? 'away' : 'home'
    setPossession(nextPos)
  }, [setPossession])

  const setStatus = useCallback(
    (nextStatus: GameStatus) => {
      if (!game) return
      const t = performance.now()
      const cur = stateRef.current
      const next: ConsoleClockState =
        nextStatus === 'final'
          ? { ...cur, gameClock: stop(cur.gameClock, t), shotClock: stop(cur.shotClock, t), timeout: null }
          : cur
      const extra: Partial<GameRow> = { status: nextStatus }
      if (nextStatus === 'live' && !game.started_at) {
        extra.started_at = new Date().toISOString()
      }
      if (nextStatus === 'final') {
        extra.ended_at = new Date().toISOString()
      }
      if (nextStatus === 'live' && statusRef.current === 'final') {
        extra.ended_at = null
      }
      if (commitState(next, t, true, extra)) {
        statusRef.current = nextStatus
        setPendingStatus(nextStatus)
      }
    },
    [game, commitState],
  )

  const gameMs = remaining(activeState.gameClock, now)
  const shotMs = remaining(activeState.shotClock, now)

  return {
    gameMs,
    shotMs,
    /** The game's status, including a change still being saved. */
    status,
    /** Why the last change hasn't reached the server yet, or null. It is retried until it does. */
    saveError,
    /** Another console runs the clock; this one shows it and changes nothing until takeOver(). */
    following,
    takeOver,
    timeoutSide: activeState.timeout?.side ?? null,
    timeoutMs: activeState.timeout ? remaining(activeState.timeout.clock, now) : 0,
    startTimeout,
    callTimeout,
    endTimeout,
    gameRunning: activeState.gameClock.runningSince !== null && gameMs > 0,
    shotRunning: activeState.shotClock.runningSince !== null && shotMs > 0,
    period: activeState.period,
    possession: activeState.possession,
    audioUnlocked,
    unlockConsoleAudio,
    triggerGameBuzzer,
    triggerShotHorn,
    startBoth,
    stopBoth,
    toggleBoth,
    toggleShotClock,
    resetShotClock,
    adjustGameClock,
    setGameClockMs,
    setPeriod,
    setPossession,
    togglePossession,
    setStatus,
  }
}

const RESEND_MS = 2_000
const DOUBLE_TAP_MS = 200

/**
 * Scorer phone session hook for /score/:gameId/:side.
 * Manages the PIN login, the 5-player lineup, and sending the outbox: stats, undos and lineups go
 * through it in order, one at a time, and are retried until the server has them.
 */
export function useScorerSession(
  gameId: string | undefined,
  side: Side,
  roster: RosterPlayer[],
  events: GameEventRow[],
  defaultOnCourtHome: string[],
  defaultOnCourtAway: string[],
  outbox: Outbox,
) {
  const ds = useDataSource()
  const { queued, add, confirm, drop } = outbox
  const storageKey = gameId ? `ballgame_scorer_pin:${gameId}:${side}` : ''

  // The session token from the PIN login (the PIN itself with the mock store).
  const [pin, setPin] = useState<string>(() => {
    if (!storageKey || typeof sessionStorage === 'undefined') return ''
    return sessionStorage.getItem(storageKey) ?? ''
  })
  const [pinVerified, setPinVerified] = useState(false)
  const [pinError, setPinError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [lastError, setLastError] = useState<string | null>(null)
  const [lastRecordedId, setLastRecordedId] = useState<string | null>(null)
  /** Why the outbox is stuck for now, or null. */
  const [waiting, setWaiting] = useState<'offline' | 'not-live' | null>(null)
  const lastTapRef = useRef({ what: '', at: -Infinity })

  const sideRoster = useMemo(() => roster.filter((r) => r.side === side), [roster, side])
  const [lineupOverride, setLineupOverride] = useState<{ key: string; ids: string[] } | null>(null)
  const lineupKey = `${gameId ?? ''}:${side}`

  // The saved lineup as-is, even when empty: an empty saved lineup means nobody is on court,
  // and stats and +/- use the saved state (record_event fills in from it).
  const defaultSideLineup = useMemo(() => {
    const saved = side === 'home' ? defaultOnCourtHome : defaultOnCourtAway
    return saved.filter((id) => sideRoster.some((r) => r.id === id))
  }, [side, sideRoster, defaultOnCourtHome, defaultOnCourtAway])

  const onCourtSide = useMemo(() => {
    if (lineupOverride && lineupOverride.key === lineupKey) {
      return lineupOverride.ids.filter((id) => sideRoster.some((r) => r.id === id))
    }
    return defaultSideLineup
  }, [lineupOverride, lineupKey, sideRoster, defaultSideLineup])

  // Save this phone's lineup whenever the scorer changes it, so stats from the other phone
  // (and the console) snapshot the right five for +/-.
  const changedLineup = lineupOverride && lineupOverride.key === lineupKey ? onCourtSide : null
  const changedLineupKey = changedLineup?.join(',')
  useEffect(() => {
    if (changedLineup) add({ kind: 'lineup', playerIds: changedLineup })
    // changedLineupKey stands in for the array so a re-render with the same five doesn't resave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [add, lineupKey, changedLineupKey])

  // Send the oldest entry; confirming or dropping it brings up the next one.
  const next = queued[0]
  useEffect(() => {
    if (!gameId || !pin || !pinVerified || !next) return
    let active = true
    let retry: ReturnType<typeof setTimeout> | undefined
    const send = async () => {
      clearTimeout(retry)
      try {
        const accepted =
          next.kind === 'stat'
            ? await ds.recordEvent(gameId, side, pin, next.event)
            : next.kind === 'undo'
              ? await ds.voidEvent(next.eventId, pin)
              : await ds.setScorerLineup(gameId, side, pin, next.playerIds)
        if (!active) return
        setWaiting(null)
        if (accepted === null) {
          // It stays in the outbox and goes out after the next login.
          const doing = { stat: 'recording a stat', undo: 'undoing', lineup: 'saving the lineup' }[next.kind]
          setPinVerified(false)
          setPinError(`PIN rejected while ${doing}. Re-enter the current PIN from the console.`)
          return
        }
        confirm(next)
      } catch (err) {
        if (!active) return
        if (err instanceof OfflineError || err instanceof NotLiveError) {
          setWaiting(err instanceof OfflineError ? 'offline' : 'not-live')
          retry = setTimeout(() => void send(), RESEND_MS)
          return
        }
        setWaiting(null)
        setLastError(err instanceof Error ? err.message : 'The server refused the last entry.')
        drop(next)
      }
    }
    void send()
    return () => {
      active = false
      clearTimeout(retry)
    }
  }, [ds, gameId, side, pin, pinVerified, next, confirm, drop])

  // Auto-verify a stored session on mount
  useEffect(() => {
    if (!gameId || !pin || pinVerified) return
    let active = true
    let retry: ReturnType<typeof setTimeout> | undefined
    const verify = () => {
      void ds.verifyScorerPin(gameId, side, pin).then(
        (res) => {
          if (!active || !res.ok) return
          setPinVerified(true)
          setPinError(null)
        },
        () => {
          if (active) retry = setTimeout(verify, RESEND_MS)
        },
      )
    }
    verify()
    return () => {
      active = false
      clearTimeout(retry)
    }
  }, [ds, gameId, side, pin, pinVerified])

  const unlockWithPin = useCallback(
    async (candidate: string) => {
      if (!gameId) return false
      const clean = candidate.trim()
      if (!/^\d{4}$/.test(clean)) {
        setPinError('Enter the 4-digit scorer PIN from the console.')
        return false
      }
      setSubmitting(true)
      setPinError(null)
      try {
        const res = await ds.verifyScorerPin(gameId, side, clean)
        if (!res.ok) {
          if (res.reason === 'locked') {
            setPinError('PIN locked after 10 failed attempts. Ask the console operator to regenerate it.')
          } else if (res.reason === 'expired') {
            setPinError('PIN expired. Ask the console operator to regenerate a fresh PIN.')
          } else if (res.reason === 'missing') {
            setPinError('No PIN has been generated yet for this team. Generate one in the Console.')
          } else {
            setPinError('Incorrect PIN. Check the 4-digit code on the laptop console.')
          }
          setPinVerified(false)
          return false
        }
        const credential = res.token ?? clean
        setPin(credential)
        setPinVerified(true)
        if (storageKey && typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(storageKey, credential)
        }
        return true
      } catch {
        setPinError("Can't reach the server. Check this phone's connection, then enter the PIN again.")
        return false
      } finally {
        setSubmitting(false)
      }
    },
    [ds, gameId, side, storageKey],
  )

  const lockSession = useCallback(() => {
    setPin('')
    setPinVerified(false)
    setPinError(null)
    if (storageKey && typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(storageKey)
    }
  }, [storageKey])

  const swapPlayer = useCallback(
    (outPlayerId: string, inPlayerId: string) => {
      setLineupOverride((prev) => {
        const base = prev && prev.key === lineupKey ? prev.ids : defaultSideLineup
        if (!base.includes(outPlayerId) || base.includes(inPlayerId)) return prev
        return { key: lineupKey, ids: base.map((id) => (id === outPlayerId ? inPlayerId : id)) }
      })
    },
    [lineupKey, defaultSideLineup],
  )

  const toggleOnCourt = useCallback(
    (playerId: string) => {
      setLineupOverride((prev) => {
        const base = prev && prev.key === lineupKey ? prev.ids : defaultSideLineup
        if (base.includes(playerId)) {
          return { key: lineupKey, ids: base.filter((id) => id !== playerId) }
        }
        if (base.length >= 5) return { key: lineupKey, ids: base }
        return { key: lineupKey, ids: [...base, playerId] }
      })
    },
    [lineupKey, defaultSideLineup],
  )

  /** Puts the stat in the outbox and returns its id. It counts on this phone at once. */
  const submitStat = useCallback(
    (type: EventType, playerId: string | null, period: number, clockMs: number, shot?: { x: number; y: number }) => {
      if (!gameId || !pin) return null
      // One finger can register twice; nobody means the same stat twice this fast.
      const what = `${type}:${playerId}`
      const t = performance.now()
      if (lastTapRef.current.what === what && t - lastTapRef.current.at < DOUBLE_TAP_MS) return null
      lastTapRef.current = { what, at: t }

      setLastError(null)
      const id = makeUuid()
      const clock_ms = Math.round(clockMs)
      const at = shot && isFieldGoalType(type) ? { shot_x: shot.x, shot_y: shot.y } : null
      // Send only this side's lineup; the server fills in the other side's saved lineup.
      const lineup = side === 'home' ? { on_court_home: onCourtSide } : { on_court_away: onCourtSide }
      add({
        kind: 'stat',
        event: { id, type, player_id: playerId, period, clock_ms, ...lineup, ...at },
        row: {
          id, game_id: gameId, side, type, player_id: playerId, period, clock_ms,
          on_court_home: defaultOnCourtHome, on_court_away: defaultOnCourtAway, ...lineup,
          shot_x: at?.shot_x ?? null, shot_y: at?.shot_y ?? null,
          voided: false, created_at: new Date().toISOString(),
        },
      })
      setLastRecordedId(id)
      return id
    },
    [add, gameId, side, pin, onCourtSide, defaultOnCourtHome, defaultOnCourtAway],
  )

  const undoEvent = useCallback(
    (eventId: string) => {
      setLastError(null)
      add({ kind: 'undo', eventId })
      setLastRecordedId((last) => (last === eventId ? null : last))
    },
    [add],
  )

  const teamEvents = useMemo(
    () => events.filter((e) => e.side === side).slice().reverse(),
    [events, side],
  )

  return {
    pin,
    pinVerified,
    pinError,
    submitting,
    lastError,
    lastRecordedId,
    /** Entries not yet on the server, and what they are waiting for. */
    unsent: queued.length,
    waiting,
    onCourtSide,
    sideRoster,
    teamEvents,
    unlockWithPin,
    lockSession,
    swapPlayer,
    toggleOnCourt,
    submitStat,
    undoEvent,
  }
}
