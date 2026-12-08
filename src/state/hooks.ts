import { useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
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
import { boxScore, type Line, teamStats, type TeamStats } from '../lib/stats'
import { DataSourceContext } from './context'

const EMPTY_ROSTER: RosterPlayer[] = []
const EMPTY_EVENTS: GameEventRow[] = []
const EMPTY_LINEUP: string[] = []

export function useDataSource() {
  return useContext(DataSourceContext)
}

export function useOrganizerAuth() {
  const ds = useDataSource()
  const subscribe = useCallback((cb: () => void) => ds.subscribeAll(cb), [ds])
  const getSnapshot = useCallback(() => ds.getOrganizerUser(), [ds])
  const user = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const signIn = useCallback((email: string) => ds.signInOrganizer(email), [ds])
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

export function useGame(gameId: string | undefined) {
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
    const fetchBundle = () => {
      void ds
        .getGameBundle(gameId)
        .then((bundle) => {
          if (!active) return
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
          setBundleState({
            loadedId: gameId,
            game: null,
            roster: [],
            events: [],
            error: err instanceof Error ? err.message : 'Failed to load game.',
          })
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
      unsubAll()
      channel.leave()
    }
  }, [ds, gameId, rev])

  const isCurrent = bundleState.loadedId === gameId
  const roster = isCurrent ? bundleState.roster : EMPTY_ROSTER
  const events = isCurrent ? bundleState.events : EMPTY_EVENTS
  const game = isCurrent ? bundleState.game : null
  const error = isCurrent ? bundleState.error : null
  const loading = Boolean(gameId) && !isCurrent

  const box: Map<string, Line> = useMemo(
    () => boxScore(events, roster.map((r) => ({ player_id: r.id, side: r.side }))),
    [events, roster],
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

  useEffect(() => {
    if (!gameId) return
    const sub = ds.joinGame(gameId, {
      onClock: (payload: ClockBroadcast) => {
        const t = performance.now()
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

/**
 * Authoritative clock controller for /console/:gameId.
 * Runs both clocks locally via src/lib/clock.ts, broadcasts every ~250ms,
 * triggers Web Audio buzzer on expiration, and saves to games on pause or period change.
 */
export function useConsoleClocks(gameId: string | undefined, game: GameWithTeams | null) {
  const ds = useDataSource()
  // Only an organizer's console is the official clock. A read-only console can still run its
  // clocks on screen, but never publishes or saves them (Realtime policies enforce the same).
  const { isOrganizer } = useOrganizerAuth()
  const isOrganizerRef = useRef(isOrganizer)
  useEffect(() => {
    isOrganizerRef.current = isOrganizer
  }, [isOrganizer])
  const [override, setOverride] = useState<ConsoleClockState | null>(null)
  const [audioUnlocked, setAudioUnlocked] = useState(false)
  const [now, setNow] = useState(() => performance.now())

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

  useEffect(() => {
    stateRef.current = activeState
  }, [activeState])

  // Join realtime channel for broadcasting clocks
  useEffect(() => {
    if (!gameId) return
    const sub = ds.joinGame(gameId, {})
    channelRef.current = sub
    return () => {
      sub.leave()
      channelRef.current = null
    }
  }, [ds, gameId])

  const broadcastNow = useCallback((st: ConsoleClockState, t: number) => {
    if (!isOrganizerRef.current) return
    channelRef.current?.sendClock({
      game: snapshot(st.gameClock, t),
      shot: snapshot(st.shotClock, t),
      period: st.period,
      possession: st.possession,
      timeout: st.timeout ? { side: st.timeout.side, clock: snapshot(st.timeout.clock, t) } : null,
    })
  }, [])

  const persistState = useCallback(
    async (st: ConsoleClockState, extra?: Partial<GameRow>) => {
      if (!gameId || !isOrganizerRef.current) return
      const t = performance.now()
      try {
        await ds.updateGame(gameId, {
          clock_ms: Math.round(remaining(st.gameClock, t)),
          shot_clock_ms: Math.round(remaining(st.shotClock, t)),
          period: st.period,
          possession: st.possession,
          ...extra,
        })
      } catch {
        // Non-fatal if organizer is signed out; UI displays banner
      }
    },
    [ds, gameId],
  )

  const commitState = useCallback(
    (next: ConsoleClockState, t: number, shouldPersist = false, extra?: Partial<GameRow>) => {
      stateRef.current = next
      setOverride(next)
      setNow(t)
      broadcastNow(next, t)
      if (shouldPersist) void persistState(next, extra)
    },
    [broadcastNow, persistState],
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

  const isRunning =
    activeState.gameClock.runningSince !== null ||
    activeState.shotClock.runningSince !== null ||
    activeState.timeout !== null

  useEffect(() => {
    if (!isRunning) return
    let rafId = 0
    const tick = () => {
      const t = performance.now()
      setNow(t)

      const cur = stateRef.current
      if (cur.timeout) {
        const left = remaining(cur.timeout.clock, t)
        if (left <= TIMEOUT_WARNING_MS && !timeoutWarnedRef.current) {
          timeoutWarnedRef.current = true
          buzz(400, 190) // FIBA: short signal at 50 seconds
        }
        if (left === 0) {
          buzz(1500, 190) // end of the timeout
          commitState({ ...cur, timeout: null }, t, false)
          return
        }
      }
      if (cur.gameClock.runningSince !== null && expired(cur.gameClock, t)) {
        const next: ConsoleClockState = {
          ...cur,
          gameClock: stop(cur.gameClock, t),
          shotClock: stop(cur.shotClock, t),
        }
        if (!gameBuzzedRef.current) {
          gameBuzzedRef.current = true
          buzz(1500, 190)
        }
        commitState(next, t, true)
        return
      }

      if (cur.shotClock.runningSince !== null && expired(cur.shotClock, t)) {
        const next: ConsoleClockState = {
          ...cur,
          shotClock: stop(cur.shotClock, t),
        }
        if (!shotBuzzedRef.current) {
          shotBuzzedRef.current = true
          buzz(800, 320)
        }
        commitState(next, t, false)
      }

      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isRunning, commitState])

  // Broadcast every 250ms while mounted on console so newly opened boards sync immediately
  useEffect(() => {
    if (!gameId) return
    const timer = window.setInterval(() => {
      broadcastNow(stateRef.current, performance.now())
    }, 250)
    return () => window.clearInterval(timer)
  }, [gameId, broadcastNow])

  const startBoth = useCallback(() => {
    unlockConsoleAudio()
    const t = performance.now()
    const cur = stateRef.current
    const nextGame = start(cur.gameClock, t)
    const nextShot = start(cur.shotClock, t)
    if (remaining(nextGame, t) > 0) gameBuzzedRef.current = false
    if (remaining(nextShot, t) > 0) shotBuzzedRef.current = false
    // Resuming play ends any running timeout early.
    commitState({ ...cur, gameClock: nextGame, shotClock: nextShot, timeout: null }, t, false)
  }, [unlockConsoleAudio, commitState])

  const stopBoth = useCallback(() => {
    const t = performance.now()
    const cur = stateRef.current
    const next: ConsoleClockState = {
      ...cur,
      gameClock: stop(cur.gameClock, t),
      shotClock: stop(cur.shotClock, t),
    }
    commitState(next, t, true)
  }, [commitState])

  /** Team timeout: stops both clocks (saved) and starts the 1-minute timeout clock. */
  const startTimeout = useCallback(
    (side: Side) => {
      unlockConsoleAudio()
      const t = performance.now()
      const cur = stateRef.current
      timeoutWarnedRef.current = false
      const next: ConsoleClockState = {
        ...cur,
        gameClock: stop(cur.gameClock, t),
        shotClock: stop(cur.shotClock, t),
        timeout: { side, clock: start(stopped(TIMEOUT_MS), t) },
      }
      commitState(next, t, true)
    },
    [unlockConsoleAudio, commitState],
  )

  const endTimeout = useCallback(() => {
    const t = performance.now()
    commitState({ ...stateRef.current, timeout: null }, t, false)
  }, [commitState])

  const toggleBoth = useCallback(() => {
    if (stateRef.current.gameClock.runningSince !== null) stopBoth()
    else startBoth()
  }, [startBoth, stopBoth])

  const toggleShotClock = useCallback(() => {
    unlockConsoleAudio()
    const t = performance.now()
    const cur = stateRef.current
    const nextShot = cur.shotClock.runningSince !== null ? stop(cur.shotClock, t) : start(cur.shotClock, t)
    if (remaining(nextShot, t) > 0) shotBuzzedRef.current = false
    commitState({ ...cur, shotClock: nextShot }, t, false)
  }, [unlockConsoleAudio, commitState])

  const resetShotClock = useCallback(
    (ms: number) => {
      unlockConsoleAudio()
      const t = performance.now()
      const cur = stateRef.current
      const nextShot = setClock(cur.shotClock, ms, t)
      shotBuzzedRef.current = false
      commitState({ ...cur, shotClock: nextShot }, t, cur.gameClock.runningSince === null)
    },
    [unlockConsoleAudio, commitState],
  )

  const adjustGameClock = useCallback(
    (deltaMs: number) => {
      const t = performance.now()
      const cur = stateRef.current
      const nextMs = Math.max(0, remaining(cur.gameClock, t) + deltaMs)
      const nextGame = setClock(cur.gameClock, nextMs, t)
      if (nextMs > 0) gameBuzzedRef.current = false
      commitState({ ...cur, gameClock: nextGame }, t, nextGame.runningSince === null)
    },
    [commitState],
  )

  const setGameClockMs = useCallback(
    (ms: number) => {
      const t = performance.now()
      const cur = stateRef.current
      const clamped = Math.max(0, ms)
      const nextGame = setClock(cur.gameClock, clamped, t)
      if (clamped > 0) gameBuzzedRef.current = false
      commitState({ ...cur, gameClock: nextGame }, t, nextGame.runningSince === null)
    },
    [commitState],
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
    async (nextStatus: GameStatus) => {
      if (!game) return
      const t = performance.now()
      const cur = stateRef.current
      const next: ConsoleClockState =
        nextStatus === 'final'
          ? { ...cur, gameClock: stop(cur.gameClock, t), shotClock: stop(cur.shotClock, t) }
          : cur
      const extra: Partial<GameRow> = { status: nextStatus }
      if (nextStatus === 'live' && !game.started_at) {
        extra.started_at = new Date().toISOString()
      }
      if (nextStatus === 'final') {
        extra.ended_at = new Date().toISOString()
      }
      if (nextStatus === 'live' && game.status === 'final') {
        extra.ended_at = null
      }
      stateRef.current = next
      setOverride(next)
      setNow(t)
      broadcastNow(next, t)
      await persistState(next, extra)
    },
    [game, broadcastNow, persistState],
  )

  const gameMs = remaining(activeState.gameClock, now)
  const shotMs = remaining(activeState.shotClock, now)

  return {
    gameMs,
    shotMs,
    timeoutSide: activeState.timeout?.side ?? null,
    timeoutMs: activeState.timeout ? remaining(activeState.timeout.clock, now) : 0,
    startTimeout,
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

/**
 * Scorer phone session hook for /score/:gameId/:side.
 * Manages PIN storage, PIN verification, active 5-player lineup tracking,
 * recording events via recordEvent RPC, and undoing events via voidEvent RPC.
 */
export function useScorerSession(
  gameId: string | undefined,
  side: Side,
  roster: RosterPlayer[],
  events: GameEventRow[],
  defaultOnCourtHome: string[],
  defaultOnCourtAway: string[],
) {
  const ds = useDataSource()
  const storageKey = gameId ? `ballgame_scorer_pin:${gameId}:${side}` : ''

  const [pin, setPin] = useState<string>(() => {
    if (!storageKey || typeof sessionStorage === 'undefined') return ''
    return sessionStorage.getItem(storageKey) ?? ''
  })
  const [pinVerified, setPinVerified] = useState(false)
  const [pinError, setPinError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [lastError, setLastError] = useState<string | null>(null)
  const [lastRecordedId, setLastRecordedId] = useState<string | null>(null)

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
  const savedLineup = lineupOverride && lineupOverride.key === lineupKey ? onCourtSide : null
  const savedLineupKey = savedLineup?.join(',')
  useEffect(() => {
    if (!gameId || !pin || !pinVerified || !savedLineup) return
    void ds
      .setScorerLineup(gameId, side, pin, savedLineup)
      .then((ok) => {
        if (ok === null) {
          setPinVerified(false)
          setPinError('PIN rejected while saving the lineup. Re-enter the current PIN.')
        }
      })
      .catch((err: unknown) => setLastError(err instanceof Error ? err.message : 'Failed to save lineup.'))
    // savedLineupKey stands in for the array so a re-render with the same five doesn't resave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ds, gameId, side, pin, pinVerified, savedLineupKey])

  // Auto-verify stored PIN on mount
  useEffect(() => {
    if (!gameId || !pin || pinVerified) return
    let active = true
    void ds.verifyScorerPin(gameId, side, pin).then((res) => {
      if (!active) return
      if (res.ok) {
        setPinVerified(true)
        setPinError(null)
      } else {
        setPinVerified(false)
      }
    })
    return () => {
      active = false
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
        setPin(clean)
        setPinVerified(true)
        if (storageKey && typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(storageKey, clean)
        }
        return true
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

  const submitStat = useCallback(
    async (
      type: EventType,
      playerId: string | null,
      period: number,
      clockMs: number,
      shot?: { x: number; y: number },
    ) => {
      if (!gameId || !pin) return null
      setSubmitting(true)
      setLastError(null)
      try {
        // Send only this side's lineup; the server fills in the other side's saved lineup.
        const lineup = side === 'home' ? { on_court_home: onCourtSide } : { on_court_away: onCourtSide }
        const isFieldGoal =
          type === 'fg2_made' || type === 'fg2_miss' || type === 'fg3_made' || type === 'fg3_miss'
        const eventId = await ds.recordEvent(gameId, side, pin, {
          type,
          player_id: playerId,
          period,
          clock_ms: Math.round(clockMs),
          ...lineup,
          ...(isFieldGoal && shot ? { shot_x: shot.x, shot_y: shot.y } : {}),
        })
        if (!eventId) {
          setPinVerified(false)
          setPinError('PIN rejected or expired. Re-enter the current PIN from the console.')
          return null
        }
        setLastRecordedId(eventId)
        return eventId
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Failed to record stat.')
        return null
      } finally {
        setSubmitting(false)
      }
    },
    [ds, gameId, side, pin, onCourtSide],
  )

  const undoEvent = useCallback(
    async (eventId: string) => {
      if (!pin) return false
      setSubmitting(true)
      setLastError(null)
      try {
        const ok = await ds.voidEvent(eventId, pin)
        if (!ok) {
          setPinVerified(false)
          setPinError('PIN rejected while undoing. Re-enter the current PIN.')
          return false
        }
        if (lastRecordedId === eventId) setLastRecordedId(null)
        return true
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Failed to undo event.')
        return false
      } finally {
        setSubmitting(false)
      }
    },
    [ds, pin, lastRecordedId],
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
