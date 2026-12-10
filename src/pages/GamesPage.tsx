import {
  memo,
  type RefObject,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { BoxScoreTable } from '../components/BoxScoreTable'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EventFeed } from '../components/EventFeed'
import {
  HoopRevealSvg,
  MomentumFlowChart,
  QuarterShotCourtSvg,
  ScrollStamp,
} from '../components/GameStoryVisuals'
import { LiveGameDashboard } from '../components/LiveGameDashboard'
import { MatchupPreview } from '../components/MatchupPreview'
import { PeriodScoreTable } from '../components/PeriodScoreTable'
import { StatusBadge } from '../components/StatusBadge'
import { JerseyBadge, TeamBadge } from '../components/TeamBadge'
import { computeGameStory, type QuarterSummary } from '../data/gameStory'
import { playerPhoto } from '../lib/photos'
import {
  formatPct,
  formatPeriod,
  formatPlusMinus,
  isTeamInBonus,
  teamFouls,
  timeoutsAllowance,
  timeoutsRemaining,
} from '../data/rules'
import type { GameStatus, GameWithTeams, RosterPlayer, Side } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import type { TeamStats } from '../lib/stats'
import { useBoardClock, useGame, useGames, useOrganizerAuth } from '../state/hooks'

// Which players are on which side. The framing in views.css is per position, so recheck it when reordering.
const HERO_PHOTOS = {
  home: ['KI6A9805', 'KI6A9793'],
  away: ['KI6A9807', 'KI6A9815', 'KI6A9757'],
}

const STANDOUT_TILTS = [-2, 1.5, -1]
const STANDOUT_OFFSETS = [78, 96, 114]

function formatDateLabel(iso: string | null): string {
  if (!iso) return 'Unscheduled'
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function lastNameOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  return parts[parts.length - 1] ?? fullName
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Where this holds, views.css scrubs every scroll chapter on the compositor and the JS loop
// below only tracks discrete state (swish, active quarter, scroll hint).
function supportsCssScrollTimeline(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline', 'view()')
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

/**
 * Isolated live scoreboard strip. Owns `useBoardClock` so 60-120fps clock ticks
 * only re-render this compact bar instead of the entire landing page.
 */
const HeroMatchupLedger = memo(function HeroMatchupLedger({
  game,
  teamTotals,
  onPeriodChange,
}: {
  game: GameWithTeams
  teamTotals: Record<Side, TeamStats>
  onPeriodChange: (period: number) => void
}) {
  const clock = useBoardClock(game.id, game)
  const isLive = game.status === 'live'
  const isFinal = game.status === 'final'
  const isScheduled = game.status === 'scheduled'

  const currentPeriod = clock.period
  useEffect(() => {
    onPeriodChange(currentPeriod)
  }, [currentPeriod, onPeriodChange])

  const homeFouls = teamFouls(teamTotals.home.fouls, currentPeriod, game.rules)
  const awayFouls = teamFouls(teamTotals.away.fouls, currentPeriod, game.rules)
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)
  const maxTo = timeoutsAllowance(currentPeriod, game.rules)
  const homeToLeft = timeoutsRemaining(teamTotals.home.timeouts, currentPeriod, game.rules)
  const awayToLeft = timeoutsRemaining(teamTotals.away.timeouts, currentPeriod, game.rules)
  const shotHidden = clock.gameMs < clock.shotMs && clock.gameMs > 0
  const clockUrgent = isLive && clock.gameMs <= 10_000

  const homeLeading = game.home_points > game.away_points
  const awayLeading = game.away_points > game.home_points
  const margin = Math.abs(game.home_points - game.away_points)
  const winnerName = homeLeading ? game.home_team.name : awayLeading ? game.away_team.name : 'Tied'

  return (
    <div className="matchup-ledger">
      <div className="court">
        {(['home', 'away'] as const).map((side) => {
          const team = side === 'home' ? game.home_team : game.away_team
          const pts = side === 'home' ? game.home_points : game.away_points
          const leading = side === 'home' ? homeLeading : awayLeading
          return (
            <div key={side} className={`court-side court-side--${side}`}>
              <span className="court-team-name">{team.name}</span>
              <span
                className={`court-pts${leading ? ' leading' : ''}`}
                aria-label={isScheduled ? undefined : `${team.name} ${pts}`}
              >
                {isScheduled ? '—' : pts}
              </span>
              {!isScheduled && (
                <p className="court-meta">
                  <span>Fouls {side === 'home' ? homeFouls : awayFouls}</span>
                  <span>Timeouts {side === 'home' ? homeToLeft : awayToLeft}/{maxTo}</span>
                  {(side === 'home' ? homeBonus : awayBonus) && <strong className="court-bonus">Bonus</strong>}
                </p>
              )}
            </div>
          )
        })}

        <div className="court-center">
          <div className="story-hero-watermark" aria-hidden="true">
            <img src="/iso.jpg" alt="" decoding="async" className="story-hero-watermark-img" />
          </div>
          {!isFinal && (
            <span className="court-period">
              {isLive ? `Live · ${formatPeriod(currentPeriod, game.rules.periods)}` : 'Tipoff'}
            </span>
          )}
          <div
            className={`monument-figure${clockUrgent ? ' urgent' : ''}${isFinal ? ' final' : ''}`}
            aria-label={isLive ? `Game clock ${formatGameClock(clock.gameMs)}` : undefined}
          >
            {isLive ? formatGameClock(clock.gameMs) : isFinal ? 'Final' : 'VS'}
          </div>
          <span className="court-caption">
            {isLive
              ? <>Shot <strong className="monument-shot">{shotHidden ? '—' : formatShotClock(clock.shotMs)}</strong></>
              : isFinal
                ? margin === 0 ? 'Tied at the buzzer' : `${winnerName} win by ${margin}`
                : formatDateLabel(game.scheduled_at)}
          </span>
          {isLive && clock.possession && (
            <span className="court-poss" data-side={clock.possession}>
              <span aria-hidden="true">{clock.possession === 'home' ? '◀' : '▶'}</span>
              <span className="sr-only">
                {(clock.possession === 'home' ? game.home_team : game.away_team).name} ball
              </span>
            </span>
          )}
        </div>
      </div>

      <div className="matchup-links">
        {isLive && <a href="#chapter-origin">Follow the plays <span aria-hidden="true">↓</span></a>}
        <Link to={`/games/${game.id}`}>Full box score <span aria-hidden="true">→</span></Link>
      </div>
    </div>
  )
})

/**
 * Isolated pinned quarter stage. Quarter switches triggered by scrolling run
 * inside `startTransition` and only re-render this chapter — never the rest of GamesPage.
 */
const QuarterBreakdownStage = memo(function QuarterBreakdownStage({
  game,
  roster,
  quarters,
  isLive,
  currentPeriod,
  trackRef,
  progressFillRef,
  slideTrackRef,
  scrollSetterRef,
}: {
  game: GameWithTeams
  roster: RosterPlayer[]
  quarters: QuarterSummary[]
  isLive: boolean
  currentPeriod: number
  trackRef: RefObject<HTMLElement | null>
  progressFillRef: RefObject<HTMLDivElement | null>
  slideTrackRef: RefObject<HTMLDivElement | null>
  scrollSetterRef: RefObject<((idx: number | null) => void) | null>
}) {
  const [sideFilter, setSideFilter] = useState<'both' | Side>('both')
  const [manualQuarterIdx, setManualQuarterIdx] = useState(0)
  const [scrollQuarterIdx, setScrollQuarterIdx] = useState<number | null>(null)

  const quarterCount = Math.max(1, quarters.length)
  const activeQuarterIdx = Math.min(quarterCount - 1, Math.max(0, scrollQuarterIdx ?? manualQuarterIdx))
  const activeQuarter = quarters[activeQuarterIdx] ?? quarters[0]

  useEffect(() => {
    scrollSetterRef.current = (idx: number | null) => {
      startTransition(() => setScrollQuarterIdx(idx))
    }
    return () => {
      scrollSetterRef.current = null
    }
  }, [scrollSetterRef])

  // Keep slide position synced when static (reduced motion or single quarter)
  useEffect(() => {
    const slideTrack = slideTrackRef.current
    if (!slideTrack) return
    if (prefersReducedMotion() || quarterCount <= 1) {
      slideTrack.style.transform = `translate3d(${-activeQuarterIdx * 100}%, 0, 0)`
    }
  }, [activeQuarterIdx, quarterCount, slideTrackRef])

  const jumpToQuarter = useCallback(
    (idx: number) => {
      setManualQuarterIdx(idx)
      const track = trackRef.current
      if (track && !prefersReducedMotion() && quarterCount > 1) {
        const rect = track.getBoundingClientRect()
        const trackTop = rect.top + window.scrollY
        const scrollable = Math.max(1, track.offsetHeight - window.innerHeight)
        const targetRatio = idx / (quarterCount - 1)
        const targetY = trackTop + Math.min(1, targetRatio) * scrollable
        window.scrollTo({ top: Math.round(targetY), behavior: 'smooth' })
      } else {
        setScrollQuarterIdx(idx)
      }
    },
    [quarterCount, trackRef],
  )

  if (!activeQuarter) return null

  return (
    <section
      ref={trackRef}
      className="story-quarters-track"
      style={{ '--q-count': quarterCount } as React.CSSProperties}
      data-scrub={quarterCount > 1 || undefined}
      aria-labelledby="quarters-heading"
    >
      <div className="story-quarters-sticky">
        <div className="quarters-progress-rail" aria-hidden="true">
          <div ref={progressFillRef} className="quarters-progress-fill" />
        </div>

        <div className="wrap quarters-stage-inner">
          <h2 id="quarters-heading" className="sr-only">
            Quarter-by-quarter shot map and scoring breakdown
          </h2>

          <div className="quarters-split">
            <QuarterShotCourtSvg
              game={game}
              roster={roster}
              shotEvents={activeQuarter.shotEvents}
              sideFilter={sideFilter}
              onSideFilter={setSideFilter}
              animateKey={`${game.id}-q${activeQuarter.period}-${sideFilter}`}
            />

            <div className="quarters-viewport">
              <div ref={slideTrackRef} className="quarters-slide-track">
                {quarters.map((q, idx) => {
                  const scorer = sideFilter === 'both' ? q.topScorer : q.teams[sideFilter].topScorer
                  return (
                    <div
                      key={q.period}
                      className="quarter-story-col quarter-slide"
                      aria-hidden={idx !== activeQuarterIdx}
                      inert={idx !== activeQuarterIdx}
                    >
                      <div className="story-eyebrow mono">
                        {q.ordinal}
                        {isLive && q.period === currentPeriod ? ' · Live now' : ''}
                      </div>

                      <div className="quarter-giant-score">
                        <span>{q.cumHome}</span>
                        <span className="quarter-score-sep">–</span>
                        <span>{q.cumAway}</span>
                      </div>

                      <div className="quarter-subline mono">
                        Score through {q.label} · {q.label} only: {game.home_team.name}{' '}
                        <strong>{q.homePts}</strong> – <strong>{q.awayPts}</strong> {game.away_team.name}
                      </div>

                      <p className="quarter-narrative">{q.narrative}</p>

                      {scorer && (
                        <div className="quarter-top-chip mono">
                          <span>Top scorer</span>
                          <strong>
                            #{scorer.player.jersey_number} {scorer.player.name} · {scorer.pts} pts
                          </strong>
                        </div>
                      )}

                      <table className="quarter-splits" aria-label={`${q.label} shooting by team`}>
                        <thead>
                          <tr>
                            <th scope="col"><span className="sr-only">Team</span></th>
                            <th scope="col">Field goals</th>
                            <th scope="col">Threes</th>
                            <th scope="col">Free throws</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(['home', 'away'] as const)
                            .filter((side) => sideFilter === 'both' || side === sideFilter)
                            .map((side) => {
                              const team = side === 'home' ? game.home_team : game.away_team
                              const t = q.teams[side]
                              return (
                                <tr key={side}>
                                  <th scope="row">
                                    <i className="momentum-swatch" style={{ backgroundColor: team.color }} />
                                    {team.name}
                                  </th>
                                  <td>{t.fgm}/{t.fga}</td>
                                  <td>{t.fg3m}/{t.fg3a}</td>
                                  <td>{t.ftm}/{t.fta}</td>
                                </tr>
                              )
                            })}
                        </tbody>
                      </table>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          <nav className="quarters-nav mono" aria-label="Jump to quarter">
            {quarters.map((q, idx) => (
              <button
                key={q.period}
                type="button"
                aria-current={idx === activeQuarterIdx ? 'step' : undefined}
                className={`quarter-nav-btn${idx === activeQuarterIdx ? ' active' : ''}`}
                onClick={() => jumpToQuarter(idx)}
              >
                {q.label}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </section>
  )
})

interface TrackMetric {
  top: number
  scrollable: number
}

interface LayoutMetrics {
  vh: number
  isCompact: boolean
  docScrollable: number
  origin: TrackMetric | null
  quarters: TrackMetric | null
  standouts: TrackMetric | null
  finaleTop: number | null
}

export function GamesPage() {
  const { isOrganizer } = useOrganizerAuth()
  const { games, loading: gamesLoading, error: gamesError } = useGames()
  const [searchParams, setSearchParams] = useSearchParams()

  const liveGame = useMemo(() => games.find((g) => g.status === 'live') ?? null, [games])
  const pastGames = useMemo(() => games.filter((g) => g.status === 'final'), [games])
  const defaultGame = useMemo(
    () => liveGame ?? pastGames[0] ?? games[0] ?? null,
    [liveGame, pastGames, games],
  )

  const requestedId = searchParams.get('game')
  const activeGameId = useMemo(() => {
    if (requestedId && games.some((g) => g.id === requestedId)) return requestedId
    return defaultGame?.id
  }, [requestedId, games, defaultGame])

  const {
    game,
    roster,
    events,
    box,
    teamTotals,
    onCourtHome,
    onCourtAway,
    loading: bundleLoading,
    error: bundleError,
  } = useGame(activeGameId)

  // Discrete UI state (zero per-frame scroll or clock state)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dashboardOpen, setDashboardOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [archiveFilter, setArchiveFilter] = useState<'all' | GameStatus>('all')
  const [archiveQuery, setArchiveQuery] = useState('')
  const [ledgerTab, setLedgerTab] = useState<'box' | 'pbp'>('box')
  const [boxTeamView, setBoxTeamView] = useState<'both' | 'home' | 'away'>('both')
  const [hoveredFinaleId, setHoveredFinaleId] = useState<string | null>(null)
  const [finaleVisible, setFinaleVisible] = useState(false)
  const [periodSync, setPeriodSync] = useState<{ gameId: string; period: number } | null>(null)

  // Container refs (measured once per resize/layout change, never mutated with CSS vars on scroll!)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const originTrackRef = useRef<HTMLElement | null>(null)
  const quarterTrackRef = useRef<HTMLElement | null>(null)
  const standoutsTrackRef = useRef<HTMLElement | null>(null)
  const archiveSectionRef = useRef<HTMLElement | null>(null)
  const finaleRef = useRef<HTMLElement | null>(null)

  // Direct leaf DOM refs for zero-reflow, zero-subtree-invalidation 60/120fps scroll choreography
  const pageProgressRef = useRef<HTMLDivElement | null>(null)
  const hoopBallRef = useRef<SVGSVGElement | null>(null)
  const hoopNetRef = useRef<SVGGElement | null>(null)
  const originHoopColRef = useRef<HTMLDivElement | null>(null)
  const originPanelRef = useRef<HTMLDivElement | null>(null)
  const originLeftRef = useRef<HTMLDivElement | null>(null)
  const originRightRef = useRef<HTMLDivElement | null>(null)
  const quartersProgressRef = useRef<HTMLDivElement | null>(null)
  const quartersSlideTrackRef = useRef<HTMLDivElement | null>(null)
  const standoutsHeadRef = useRef<HTMLElement | null>(null)
  const standoutCardRefs = useRef<(HTMLElement | null)[]>([])
  const stampRef = useRef<HTMLDivElement | null>(null)
  const scrollQuarterSetterRef = useRef<((idx: number | null) => void) | null>(null)

  const story = useMemo(() => {
    if (!game) return null
    return computeGameStory(game, roster, events, box)
  }, [game, roster, events, box])

  const activeEventsCount = useMemo(
    () => events.filter((e) => !e.voided).length,
    [events],
  )

  const quarterCount = story?.quarters.length ?? 1
  const isInitialLoading = gamesLoading || (Boolean(activeGameId) && bundleLoading && !game)
  const loadedGameId = game?.id ?? null
  const currentPeriod =
    periodSync && periodSync.gameId === loadedGameId ? periodSync.period : (game?.period ?? 1)

  const handlePeriodChange = useCallback(
    (period: number) => {
      if (!loadedGameId) return
      setPeriodSync((prev) =>
        prev && prev.gameId === loadedGameId && prev.period === period ? prev : { gameId: loadedGameId, period },
      )
    },
    [loadedGameId],
  )

  const selectGame = useCallback(
    (nextId: string) => {
      if (defaultGame && nextId === defaultGame.id) {
        setSearchParams({}, { replace: false })
      } else {
        setSearchParams({ game: nextId }, { replace: false })
      }
      setDrawerOpen(false)
      setPreviewOpen(false)
      setHoveredFinaleId(null)
      window.scrollTo({ top: 0, behavior: 'auto' })
    },
    [defaultGame, setSearchParams],
  )

  // Zero-reflow scroll choreography: caches track geometry via ResizeObserver/resize and writes
  // GPU-only transform/opacity directly to visible leaf elements (zero ancestor CSS var recalc!).
  useEffect(() => {
    let rafId = 0
    let stampTimer = 0
    const reduceMotion = prefersReducedMotion()
    const pinned = !reduceMotion
    const nativeScrub = supportsCssScrollTimeline()

    let metrics: LayoutMetrics | null = null
    let metricsDirty = true

    // Clamped progress caches so off-screen chapters execute ZERO DOM writes per scroll frame
    let prevPageP = -1
    let prevOriginP = -1
    let prevSwished: boolean | null = null
    let prevQuartersP = -1
    let prevScrollQ: number | null = null
    let prevStandoutsP = -1
    let prevStampState: string | null = null
    let prevCompact: boolean | null = null

    const clearStaleOriginModeStyles = (isCompact: boolean) => {
      if (isCompact) {
        if (originLeftRef.current) {
          originLeftRef.current.style.opacity = ''
          originLeftRef.current.style.transform = ''
        }
        if (originRightRef.current) {
          originRightRef.current.style.opacity = ''
          originRightRef.current.style.transform = ''
        }
      } else {
        if (originHoopColRef.current) originHoopColRef.current.style.opacity = ''
        if (originPanelRef.current) originPanelRef.current.style.opacity = ''
      }
    }

    const measure = () => {
      metricsDirty = false
      const sy = window.scrollY
      const vh = Math.max(1, window.innerHeight)
      const isCompact = window.innerWidth <= 960
      const docScrollable = Math.max(1, document.documentElement.scrollHeight - vh)

      const readTrack = (el: HTMLElement | null): TrackMetric | null => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { top: r.top + sy, scrollable: Math.max(1, r.height - vh) }
      }

      const finaleEl = finaleRef.current
      metrics = {
        vh,
        isCompact,
        docScrollable,
        origin: readTrack(originTrackRef.current),
        quarters: readTrack(quarterTrackRef.current),
        standouts: readTrack(standoutsTrackRef.current),
        finaleTop: finaleEl ? finaleEl.getBoundingClientRect().top + sy : null,
      }

      if (prevCompact !== null && prevCompact !== isCompact) {
        clearStaleOriginModeStyles(isCompact)
      }
      prevCompact = isCompact
      prevPageP = -1
      prevOriginP = -1
      prevQuartersP = -1
      prevStandoutsP = -1
    }

    const setStampState = (next: 'hidden' | 'shown' | 'gone') => {
      const stamp = stampRef.current
      if (!stamp || prevStampState === next) return
      prevStampState = next
      stamp.dataset.state = next
    }

    const applyProgress = () => {
      rafId = 0
      if (metricsDirty || !metrics) measure()
      const m = metrics!
      const sy = window.scrollY

      // 1. Page scroll progress rail (only via JS when CSS animation-timeline: scroll() isn't supported)
      if (!nativeScrub && pageProgressRef.current) {
        const p = clamp01(sy / m.docScrollable)
        if (Math.abs(p - prevPageP) > 0.0005) {
          prevPageP = p
          pageProgressRef.current.style.transform = `scaleX(${p.toFixed(4)})`
        }
      }

      // 2. Origin pinned ball-drop -> swish -> narrative & score-flow reveal
      const origin = originTrackRef.current
      if (origin && m.origin) {
        if (pinned) {
          const rectTop = m.origin.top - sy
          const p = clamp01(-rectTop / m.origin.scrollable)
          if (Math.abs(p - prevOriginP) > 0.0005) {
            prevOriginP = p
            const fall = Math.min(1, p / 0.7)
            const hoopP = fall * fall
            const swished = p >= 0.7 || (p >= 0.65 && prevSwished === true)
            const revealP = clamp01((p - 0.66) / 0.14)

            if (!nativeScrub && hoopBallRef.current) {
              // Drops 750 viewBox units (220.6% of the 340-unit-tall layer) into the net.
              const ballY = -(1 - hoopP) * 220.6
              const rot = hoopP * 360
              hoopBallRef.current.style.transform = `translate3d(0, ${ballY.toFixed(1)}%, 0) rotate(${rot.toFixed(1)}deg)`
              hoopBallRef.current.style.opacity = hoopP <= 0 ? '0' : String(Math.min(1, hoopP * 50))
            }

            if (prevSwished !== swished) {
              prevSwished = swished
              origin.dataset.swished = swished ? 'true' : 'false'
              if (hoopNetRef.current) {
                hoopNetRef.current.style.transform = swished
                  ? 'scaleX(1.08) scaleY(1.05)'
                  : 'scaleX(1) scaleY(1)'
              }
            }

            if (nativeScrub) {
              // views.css scrubs the reveal
            } else if (m.isCompact) {
              if (originHoopColRef.current) {
                originHoopColRef.current.style.opacity = (1 - revealP).toFixed(3)
              }
              if (originPanelRef.current) {
                originPanelRef.current.style.opacity = revealP.toFixed(3)
              }
            } else {
              if (originLeftRef.current) {
                originLeftRef.current.style.opacity = (0.2 + revealP * 0.8).toFixed(3)
                originLeftRef.current.style.transform = `translate3d(${((1 - revealP) * -28).toFixed(1)}px, 0, 0)`
              }
              if (originRightRef.current) {
                originRightRef.current.style.opacity = (0.25 + revealP * 0.75).toFixed(3)
                originRightRef.current.style.transform = `translate3d(${((1 - revealP) * 28).toFixed(1)}px, 0, 0)`
              }
            }
          }
        } else if (prevSwished !== true) {
          prevSwished = true
          origin.dataset.swished = 'true'
          if (hoopBallRef.current) {
            hoopBallRef.current.style.transform = 'none'
            hoopBallRef.current.style.opacity = '1'
          }
          if (originLeftRef.current) {
            originLeftRef.current.style.opacity = '1'
            originLeftRef.current.style.transform = 'none'
          }
          if (originRightRef.current) {
            originRightRef.current.style.opacity = '1'
            originRightRef.current.style.transform = 'none'
          }
          if (originPanelRef.current) originPanelRef.current.style.opacity = '1'
        }
      }

      // 3. Pinned quarter-by-quarter horizontal track (discrete transition ONLY when index flips)
      if (m.quarters) {
        if (pinned && quarterCount > 1) {
          const rectTop = m.quarters.top - sy
          const rawP = clamp01(-rectTop / m.quarters.scrollable)
          if (Math.abs(rawP - prevQuartersP) > 0.0005) {
            prevQuartersP = rawP
            if (!nativeScrub && quartersProgressRef.current) {
              quartersProgressRef.current.style.transform = `scaleX(${rawP.toFixed(4)})`
            }
            if (!nativeScrub && quartersSlideTrackRef.current) {
              quartersSlideTrackRef.current.style.transform = `translate3d(${(-rawP * (quarterCount - 1) * 100).toFixed(3)}%, 0, 0)`
            }
            const idx = Math.round(rawP * (quarterCount - 1))
            if (prevScrollQ !== idx) {
              prevScrollQ = idx
              scrollQuarterSetterRef.current?.(idx)
            }
          }
        } else if (prevQuartersP !== 1) {
          prevQuartersP = 1
          if (quartersProgressRef.current) quartersProgressRef.current.style.transform = 'scaleX(1)'
          if (prevScrollQ !== null) {
            prevScrollQ = null
            scrollQuarterSetterRef.current?.(null)
          }
        }
      }

      // 4. Pinned Standouts card-deck choreography (leaf transforms only, zero blur shadows)
      if (m.standouts) {
        // views.css deals the cards when it can scrub
        if (pinned && !nativeScrub) {
          const rectTop = m.standouts.top - sy
          const p = clamp01(-rectTop / m.standouts.scrollable)
          if (Math.abs(p - prevStandoutsP) > 0.0005) {
            prevStandoutsP = p
            const headFade = 1 - clamp01((p - 0.14) / 0.2) * 0.3
            const headScale = 1 - clamp01((p - 0.14) / 0.24) * 0.08
            if (standoutsHeadRef.current) {
              standoutsHeadRef.current.style.opacity = headFade.toFixed(3)
              standoutsHeadRef.current.style.transform = `scale(${headScale.toFixed(4)})`
            }

            const cardProgress = [
              clamp01((p - 0.16) / 0.26),
              clamp01((p - 0.28) / 0.26),
              clamp01((p - 0.4) / 0.26),
            ]
            const mobileRise = m.vh * 0.7
            for (let i = 0; i < cardProgress.length; i++) {
              const card = standoutCardRefs.current[i]
              if (!card) continue
              const c = cardProgress[i]
              const tilt = STANDOUT_TILTS[i] ?? 0
              if (m.isCompact) {
                card.style.opacity = c > 0.005 ? '1' : '0'
                card.style.transform = `translate3d(0, ${((1 - c) * mobileRise).toFixed(1)}px, 0) rotate(${tilt}deg)`
                // A covered card's cutout would stand over the card on top: fade it as the next one lands.
                card.style.setProperty('--peek-op', (1 - (cardProgress[i + 1] ?? 0)).toFixed(3))
              } else {
                const offset = STANDOUT_OFFSETS[i] ?? 96
                card.style.opacity = c.toFixed(3)
                card.style.transform = `translate3d(0, ${((1 - c) * offset).toFixed(1)}px, 0) rotate(${(tilt * (1 - c)).toFixed(2)}deg) scale(${(0.9 + c * 0.1).toFixed(4)})`
                card.style.setProperty('--peek-op', '1')
              }
            }
          }
        } else if (!pinned && prevStandoutsP !== 1) {
          prevStandoutsP = 1
          if (standoutsHeadRef.current) {
            standoutsHeadRef.current.style.opacity = '1'
            standoutsHeadRef.current.style.transform = 'none'
          }
          for (const card of standoutCardRefs.current) {
            if (!card) continue
            card.style.opacity = '1'
            card.style.transform = 'none'
            card.style.setProperty('--peek-op', '1')
          }
        }
      }

      // 5. Floating scroll badge: uses cached coordinates (zero getBoundingClientRect calls!)
      if (stampRef.current) {
        const finaleTop = m.finaleTop !== null ? m.finaleTop - sy : Infinity
        const done = finaleTop <= m.vh * 0.75
        setStampState(done ? 'gone' : 'hidden')
        window.clearTimeout(stampTimer)
        if (!done && m.origin && m.origin.top - sy <= 0) {
          stampTimer = window.setTimeout(() => setStampState('shown'), 2500)
        }
      }
    }

    const scheduleFrame = () => {
      if (!rafId) rafId = window.requestAnimationFrame(applyProgress)
    }

    const onResize = () => {
      metricsDirty = true
      scheduleFrame()
    }

    applyProgress()
    window.addEventListener('scroll', scheduleFrame, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined' && canvasRef.current) {
      ro = new ResizeObserver(onResize)
      ro.observe(canvasRef.current)
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.clearTimeout(stampTimer)
      window.removeEventListener('scroll', scheduleFrame)
      window.removeEventListener('resize', onResize)
      ro?.disconnect()
    }
  }, [quarterCount, activeGameId, game?.id, game?.status])

  // IntersectionObserver for the closing Bam83-style leaders curtain
  const standoutCount = story?.standouts.length ?? 0

  useEffect(() => {
    const el = finaleRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      return
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setFinaleVisible(true)
          obs.disconnect()
        }
      },
      { threshold: 0.15 },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [activeGameId, loadedGameId, standoutCount, game?.status])

  const filteredArchive = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase()
    return games.filter((g) => {
      if (archiveFilter !== 'all' && g.status !== archiveFilter) return false
      if (!q) return true
      return (
        g.home_team.name.toLowerCase().includes(q) ||
        g.away_team.name.toLowerCase().includes(q)
      )
    })
  }, [games, archiveFilter, archiveQuery])

  if (gamesError || bundleError) {
    return (
      <AppShell>
        <div className="alert alert-error">{gamesError ?? bundleError}</div>
      </AppShell>
    )
  }

  if (!isInitialLoading && (!game || !story)) {
    return (
      <AppShell>
        <EmptyState
          title="No iGames fixtures yet"
          description={
            isOrganizer
              ? 'Schedule the first intramural basketball matchup in Admin to launch the live game story.'
              : 'Games will appear here once the organizers schedule them.'
          }
          action={
            isOrganizer ? (
              <Link to="/admin" className="btn btn-primary">
                Create first game
              </Link>
            ) : undefined
          }
        />
      </AppShell>
    )
  }

  const isLive = game?.status === 'live'
  const isFinal = game?.status === 'final'
  const isScheduled = game?.status === 'scheduled'

  const activeFinale =
    story?.standouts.find((s) => s.player.id === hoveredFinaleId) ?? story?.standouts[0] ?? null
  const topScorer = story?.standouts[0] ?? null

  return (
    <AppShell bleed>
      {isInitialLoading || !game || !story ? (
        <div className="story-loading-canvas" aria-busy="true" aria-label="Loading live game">
          <div className="wrap" style={{ paddingBlock: 32 }}>
            <LoadingBlocks rows={5} />
          </div>
        </div>
      ) : (
        <>
          {dashboardOpen && <LiveGameDashboard gameId={game.id} onClose={() => setDashboardOpen(false)} />}
          {previewOpen && isScheduled && (
            <MatchupPreview game={game} roster={roster} games={games} onClose={() => setPreviewOpen(false)} />
          )}

          <div ref={canvasRef} className="story-canvas" data-mode={game.status}>
            {/* Razor 2px fixed scroll progress rail pinned cleanly beneath the top nav */}
            <div className="story-scroll-rail" aria-hidden="true">
              <div ref={pageProgressRef} className="story-progress-fill" />
            </div>

            <div ref={stampRef} className="story-stamp-dock" data-state="hidden">
              <ScrollStamp />
            </div>

            <section
              className="story-hero"
              aria-labelledby="story-hero-title"
            >
              <div
                className="matchup-poster"
                style={{ '--home': game.home_team.color, '--away': game.away_team.color } as React.CSSProperties}
              >
                <div className="matchup-photos" aria-hidden="true">
                  {(['home', 'away'] as const).map((side) => (
                    <div key={side} className={`matchup-photos-${side}`}>
                      {HERO_PHOTOS[side].map((name, idx) => (
                        <img
                          key={name}
                          src={`/hero/${name}.webp`}
                          alt=""
                          decoding="async"
                          fetchPriority={idx === 0 ? 'high' : 'auto'}
                        />
                      ))}
                    </div>
                  ))}
                </div>
                <h1 key={game.id} id="story-hero-title" className="matchup-title">
                  <span
                    className="matchup-team matchup-home"
                    style={{ '--chars': game.home_team.name.length } as React.CSSProperties}
                  >
                    <small aria-hidden="true">Home team</small>
                    {game.home_team.name}
                  </span>{' '}
                  <span className="matchup-vs">vs</span>{' '}
                  <span
                    className="matchup-team matchup-away"
                    style={{ '--chars': game.away_team.name.length } as React.CSSProperties}
                  >
                    <small aria-hidden="true">Away team</small>
                    {game.away_team.name}
                  </span>
                </h1>

                <div className="matchup-menu">
                  <div className="story-switcher-controls" role="region" aria-label="Game mode and past games switcher">
                    {liveGame && liveGame.id !== game.id && (
                      <button
                        type="button"
                        className="switcher-pill switcher-pill--live"
                        onClick={() => selectGame(liveGame.id)}
                      >
                        <span className="live-dot" aria-hidden="true" />
                        Back to live
                      </button>
                    )}

                    <button
                      type="button"
                      className={`switcher-pill${drawerOpen ? ' active' : ''}`}
                      aria-expanded={drawerOpen}
                      onClick={() => setDrawerOpen((v) => !v)}
                    >
                      {pastGames.length > 0 ? `Past games · ${pastGames.length}` : `All games · ${games.length}`}
                      <span aria-hidden="true">{drawerOpen ? ' ↑' : ' ↓'}</span>
                    </button>

                    <button
                      type="button"
                      className="switcher-pill switcher-pill--ghost"
                      onClick={() => archiveSectionRef.current?.scrollIntoView({
                        behavior: prefersReducedMotion() ? 'instant' : 'smooth',
                      })}
                    >
                      Schedule
                    </button>
                  </div>

                  {drawerOpen && (
                    <div className="story-drawer story-drawer--inline" role="dialog" aria-label="Choose a live game or past game recap">
                      <div className="story-drawer-inner">
                        <div className="story-drawer-head">
                          <div>
                            <span className="story-eyebrow">Choose a game</span>
                            <p className="story-drawer-sub">
                              Switch to a live score, a game recap, or an upcoming matchup.
                            </p>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => setDrawerOpen(false)}
                          >
                            Close
                          </button>
                        </div>

                        <div className="story-drawer-grid">
                          {games.map((g) => {
                            const selected = g.id === game.id
                            return (
                              <button
                                key={g.id}
                                type="button"
                                className={`drawer-game-card${selected ? ' selected' : ''}`}
                                onClick={() => selectGame(g.id)}
                              >
                                <div className="drawer-card-top">
                                  <StatusBadge status={g.status} />
                                  <span className="mono drawer-card-time">
                                    {g.status === 'live'
                                      ? `${formatPeriod(g.period, g.rules.periods)} · ${formatGameClock(g.clock_ms)}`
                                      : g.status === 'final'
                                        ? 'Watch recap →'
                                        : formatDateLabel(g.scheduled_at)}
                                  </span>
                                </div>
                                <div className="drawer-card-teams">
                                  <div className="drawer-team-line">
                                    <span className="drawer-dot" style={{ backgroundColor: g.home_team.color }} />
                                    <span>{g.home_team.name}</span>
                                    <strong className="mono">{g.status === 'scheduled' ? '—' : g.home_points}</strong>
                                  </div>
                                  <div className="drawer-team-line">
                                    <span className="drawer-dot" style={{ backgroundColor: g.away_team.color }} />
                                    <span>{g.away_team.name}</span>
                                    <strong className="mono">{g.status === 'scheduled' ? '—' : g.away_points}</strong>
                                  </div>
                                </div>
                                {selected && <span className="drawer-current-tag mono">Viewing now</span>}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="matchup-intro">
                  {isLive ? (
                    <button type="button" className="matchup-action" onClick={() => setDashboardOpen(true)}>
                      Watch live <span aria-hidden="true">↗</span>
                    </button>
                  ) : isFinal ? (
                    <a href="#chapter-origin" className="matchup-action">Read game recap</a>
                  ) : (
                    <button type="button" className="matchup-action" onClick={() => setPreviewOpen(true)}>
                      Preview matchup
                    </button>
                  )}
                </div>
              </div>

              <HeroMatchupLedger
                game={game}
                teamTotals={teamTotals}
                onPeriodChange={handlePeriodChange}
              />

              {!isScheduled && (
                <dl className="story-hero-dock" aria-label="Game highlights">
                  {topScorer && topScorer.line.points > 0 && (
                    <div>
                      <dt>#{topScorer.player.jersey_number} {topScorer.player.name}, top scorer</dt>
                      <dd>{topScorer.line.points}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Lead changes</dt>
                    <dd>{story.leadChanges}</dd>
                  </div>
                  <div>
                    <dt>Largest lead</dt>
                    <dd>{story.largestLead.margin > 0 ? `+${story.largestLead.margin}` : '—'}</dd>
                  </div>
                  <div>
                    <dt>Threes</dt>
                    <dd>{story.totalThrees}</dd>
                  </div>
                </dl>
              )}
            </section>

            {/* Chapters 2-6 tell the story of a game, so they wait until it has started. */}
            {!isScheduled && (
              <>
                {/* ====================================================================
                    CHAPTER 2: PINNED SCROLL-SCRUBBED BALL DROP -> SWISH -> SCORE FLOW
                    ==================================================================== */}
                <section
                  id="chapter-origin"
                  ref={originTrackRef}
                  className="story-origin-track"
                  aria-labelledby="origin-heading"
                >
                  <div className="story-origin-sticky">
                    <div className="wrap origin-wrap">
                      <header className="story-chapter-head story-origin-head">
                        <h2 id="origin-heading" className="story-serif-title">
                          How the game unfolded
                        </h2>
                      </header>

                      <div className="origin-stage-grid">
                        {/* Center: Scroll-scrubbed Architectural Hoop SVG + Swish Flash */}
                        <div ref={originHoopColRef} className="origin-hoop-col">
                          <HoopRevealSvg ballRef={hoopBallRef} netRef={hoopNetRef} />
                        </div>

                        {/* display: contents on desktop; on phones this overlays cleanly after the swish */}
                        <div ref={originPanelRef} className="origin-panel">
                          {/* Left: First Basket Editorial Callout */}
                          <div ref={originLeftRef} className="origin-narrative origin-reveal-left">
                            {story.openingPlay ? (
                              <>
                                <div className="story-eyebrow mono">
                                  {formatPeriod(story.openingPlay.event.period, game.rules.periods)} ·{' '}
                                  {formatGameClock(story.openingPlay.event.clock_ms)} · First basket
                                </div>
                                <div className="origin-callout">{story.openingPlay.headline}</div>
                                <p className="origin-lead">{story.openingPlay.subhead}</p>
                                <p className="origin-body">{story.openingPlay.detail}</p>
                              </>
                            ) : (
                              <>
                                <div className="origin-callout">No basket yet</div>
                                <p className="origin-body">The first basket and the score flow show up here once a team scores.</p>
                              </>
                            )}

                            <div className="origin-metrics-row">
                              <div className="origin-metric">
                                <span className="origin-metric-val">{story.leadChanges}</span>
                                <span className="origin-metric-lbl mono">Lead changes</span>
                              </div>
                              <div className="origin-metric">
                                <span className="origin-metric-val">
                                  {story.largestLead.margin > 0 ? `+${story.largestLead.margin}` : '—'}
                                </span>
                                <span className="origin-metric-lbl mono">
                                  {story.largestLead.side
                                    ? `Largest lead, ${story.largestLead.side === 'home' ? game.home_team.name : game.away_team.name}`
                                    : 'Largest lead'}
                                </span>
                              </div>
                              <div className="origin-metric">
                                <span className="origin-metric-val">{story.totalThrees}</span>
                                <span className="origin-metric-lbl mono">Threes</span>
                              </div>
                            </div>
                          </div>

                          {/* Right: Cumulative Score Momentum Chart (one-shot GPU-friendly draw on swish) */}
                          <div ref={originRightRef} className="origin-flow-col origin-reveal-right">
                            <MomentumFlowChart
                              game={game}
                              flowPoints={story.flowPoints}
                              periodsCount={story.quarters.length}
                            />
                            <div className="origin-linescore-wrap">
                              <PeriodScoreTable game={game} events={events} activePeriod={currentPeriod} embedded />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* ====================================================================
                    CHAPTER 4: ISOLATED PINNED QUARTER-BY-QUARTER HORIZONTAL TRACK
                    ==================================================================== */}
                <QuarterBreakdownStage
                  key={game.id}
                  game={game}
                  roster={roster}
                  quarters={story.quarters}
                  isLive={Boolean(isLive)}
                  currentPeriod={currentPeriod}
                  trackRef={quarterTrackRef}
                  progressFillRef={quartersProgressRef}
                  slideTrackRef={quartersSlideTrackRef}
                  scrollSetterRef={scrollQuarterSetterRef}
                />

                {/* ====================================================================
                    CHAPTER 5: PINNED SCROLL-CHOREOGRAPHED STANDOUTS DECK
                    ==================================================================== */}
                <section
                  ref={standoutsTrackRef}
                  className="story-standouts-track"
                  aria-labelledby="standouts-heading"
                >
                  <div className="story-standouts-sticky">
                    <div className="wrap standouts-stage-wrap">
                      <header
                        ref={standoutsHeadRef}
                        className="story-chapter-head story-chapter-head--center standouts-hero-head"
                      >
                        <h2 id="standouts-heading" className="story-serif-title story-serif-title--xl">
                          Top performers
                        </h2>
                      </header>

                      <div className="standouts-grid standouts-parallax-grid">
                        {story.standouts.map((s, idx) => {
                          const photo = playerPhoto(s.player.name)
                          return (
                          <article
                            key={s.player.id}
                            ref={(el) => {
                              standoutCardRefs.current[idx] = el
                            }}
                            className={`standout-card standout-wave standout-wave--${idx}`}
                            style={{ '--team-color': s.teamColor } as React.CSSProperties}
                          >
                            {photo && <span className="player-peek" aria-hidden="true"><img src={photo} alt="" /></span>}
                            <div className="standout-card-top">
                              <span className="story-eyebrow mono">{s.roleLabel}</span>
                              <span className="standout-team mono">{s.teamName}</span>
                            </div>

                            <div className="standout-hero-row">
                              <div className="standout-identity">
                                <JerseyBadge number={s.player.jersey_number} color={s.teamColor} />
                                <div>
                                  <Link to={`/players/${s.player.id}`} className="standout-name">
                                    {s.player.name}
                                  </Link>
                                  <div className="standout-fg mono">
                                    FG {s.line.fgm}-{s.line.fga} ({formatPct(s.line.fg_pct)}) · 3PT {s.line.fg3m}-{s.line.fg3a}
                                  </div>
                                </div>
                              </div>

                              <div className="standout-pts-block">
                                <span className="standout-pts">{s.line.points}</span>
                                <span className="standout-pts-lbl mono">pts</span>
                              </div>
                            </div>

                            <div className="standout-stats-bar mono">
                              <div>
                                <strong>{s.line.reb}</strong>
                                <span>REB</span>
                              </div>
                              <div>
                                <strong>{s.line.ast}</strong>
                                <span>AST</span>
                              </div>
                              <div>
                                <strong>{s.line.stl + s.line.blk}</strong>
                                <span>DEF</span>
                              </div>
                              <div>
                                <strong
                                  style={{
                                    color:
                                      s.line.plus_minus > 0
                                        ? 'var(--sig-good-ink)'
                                        : s.line.plus_minus < 0
                                          ? 'var(--sig-live-ink)'
                                          : undefined,
                                  }}
                                >
                                  {formatPlusMinus(s.line.plus_minus)}
                                </strong>
                                <span>+/-</span>
                              </div>
                            </div>
                          </article>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </section>

                {/* ====================================================================
                    CHAPTER 6: FULL OFFICIAL BOX SCORE & PLAY-BY-PLAY LEDGER
                    ==================================================================== */}
                <section className="story-ledger" aria-labelledby="ledger-heading">
                  <div className="wrap">
                    <div className="story-ledger-head">
                      <div>
                        <h2 id="ledger-heading" className="story-serif-title story-serif-title--md">
                          Full box score & play-by-play
                        </h2>
                      </div>

                      <div className="story-ops-links mono">
                        {isOrganizer && (
                          <>
                            <Link to={`/console/${game.id}`} className="link">
                              Console
                            </Link>
                            <Link to={`/board/${game.id}`} className="link">
                              Big-screen board
                            </Link>
                            <Link to={`/score/${game.id}/home`} className="link">
                              Home scorer
                            </Link>
                            <Link to={`/score/${game.id}/away`} className="link">
                              Away scorer
                            </Link>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="box-controls-bar" style={{ marginBottom: 16 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                        <div className="tabs" role="tablist" aria-label="Game data view">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={ledgerTab === 'box'}
                            className={`tab-btn${ledgerTab === 'box' ? ' active' : ''}`}
                            onClick={() => setLedgerTab('box')}
                          >
                            Box score
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={ledgerTab === 'pbp'}
                            className={`tab-btn${ledgerTab === 'pbp' ? ' active' : ''}`}
                            onClick={() => setLedgerTab('pbp')}
                          >
                            Play-by-play ({activeEventsCount})
                          </button>
                        </div>

                        {ledgerTab === 'box' && (
                          <div className="tabs" role="tablist" aria-label="Filter box score by team">
                            <button
                              type="button"
                              role="tab"
                              aria-selected={boxTeamView === 'both'}
                              className={`tab-btn${boxTeamView === 'both' ? ' active' : ''}`}
                              onClick={() => setBoxTeamView('both')}
                            >
                              Both teams
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={boxTeamView === 'home'}
                              className={`tab-btn${boxTeamView === 'home' ? ' active' : ''}`}
                              onClick={() => setBoxTeamView('home')}
                            >
                              {game.home_team.name}
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={boxTeamView === 'away'}
                              className={`tab-btn${boxTeamView === 'away' ? ' active' : ''}`}
                              onClick={() => setBoxTeamView('away')}
                            >
                              {game.away_team.name}
                            </button>
                          </div>
                        )}
                      </div>

                      <span className="section-meta">
                        <span className="on-court-dot" aria-hidden="true" />
                        On court listed first · {game.rules.foul_out} fouls and out
                      </span>
                    </div>

                    <div className="game-detail-stack">
                      {ledgerTab === 'box' ? (
                        <>
                          {(boxTeamView === 'both' || boxTeamView === 'home') && (
                            <BoxScoreTable
                              team={game.home_team}
                              side="home"
                              roster={roster}
                              box={box}
                              onCourtIds={onCourtHome}
                              foulOutLimit={game.rules.foul_out}
                            />
                          )}
                          {(boxTeamView === 'both' || boxTeamView === 'away') && (
                            <BoxScoreTable
                              team={game.away_team}
                              side="away"
                              roster={roster}
                              box={box}
                              onCourtIds={onCourtAway}
                              foulOutLimit={game.rules.foul_out}
                            />
                          )}
                        </>
                      ) : (
                        <EventFeed game={game} roster={roster} events={events} />
                      )}
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* ====================================================================
                CHAPTER 7: PAST GAMES & SCHEDULE ARCHIVE
                ==================================================================== */}
            <section ref={archiveSectionRef} className="story-archive" aria-labelledby="archive-heading">
              <div className="wrap">
                <div className="section-head">
                  <div>
                    <h2 id="archive-heading" className="story-serif-title story-serif-title--md">
                      Game schedule and results
                    </h2>
                  </div>
                  <span className="section-meta mono">
                    {filteredArchive.length} of {games.length} games
                  </span>
                </div>

                <div className="games-toolbar">
                  <div className="tabs" role="tablist" aria-label="Filter games by status">
                    {(['all', 'live', 'final', 'scheduled'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={archiveFilter === tab}
                        className={`tab-btn${archiveFilter === tab ? ' active' : ''}`}
                        onClick={() => setArchiveFilter(tab)}
                      >
                        {tab === 'all'
                          ? `All (${games.length})`
                          : tab === 'final'
                            ? `Past recaps (${pastGames.length})`
                            : tab.charAt(0).toUpperCase() + tab.slice(1)}
                      </button>
                    ))}
                  </div>

                  <div className="search-field">
                    <label htmlFor="archive-search">Find team</label>
                    <input
                      id="archive-search"
                      type="search"
                      className="input"
                      placeholder="Team name"
                      value={archiveQuery}
                      onChange={(e) => setArchiveQuery(e.target.value)}
                    />
                  </div>
                </div>

                {filteredArchive.length === 0 && (
                  <EmptyState
                    title="No games match"
                    description="Try another team name or choose a different game status."
                  />
                )}

                <div className="fixture-ledger">
                  {filteredArchive.map((g) => {
                    const isViewing = g.id === game.id
                    const gHomeLead = g.home_points > g.away_points
                    const gAwayLead = g.away_points > g.home_points
                    return (
                      <article
                        key={g.id}
                        className={`fixture-row${isViewing ? ' fixture-row--viewing' : ''}`}
                      >
                        <div className="fixture-status-col">
                          <StatusBadge status={g.status} />
                          <span className="fixture-time">
                            {g.status === 'live'
                              ? `${formatPeriod(g.period, g.rules.periods)} · ${formatGameClock(g.clock_ms)}`
                              : g.status === 'final'
                                ? `Final · ${formatPeriod(g.period, g.rules.periods)}`
                                : formatDateLabel(g.scheduled_at)}
                          </span>
                        </div>

                        <button
                          type="button"
                          className="fixture-matchup fixture-matchup-btn"
                          onClick={() => selectGame(g.id)}
                        >
                          <div className="fixture-team-line">
                            <TeamBadge team={g.home_team} sideLabel="Home" />
                          </div>
                          <div className="fixture-team-line">
                            <TeamBadge team={g.away_team} sideLabel="Away" />
                          </div>
                        </button>

                        <div className="fixture-score-col">
                          <span className={gAwayLead ? 'trailing' : undefined}>
                            {g.status === 'scheduled' ? '—' : g.home_points}
                          </span>
                          <span className={gHomeLead ? 'trailing' : undefined}>
                            {g.status === 'scheduled' ? '—' : g.away_points}
                          </span>
                        </div>

                        <div className="fixture-actions-col">
                          {isViewing ? (
                            <span className="archive-viewing-pill mono">Viewing now</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => selectGame(g.id)}
                            >
                              {g.status === 'live'
                                ? 'Watch live →'
                                : g.status === 'final'
                                  ? 'Read recap →'
                                  : 'Preview →'}
                            </button>
                          )}
                          <Link to={`/games/${g.id}`} className="link">
                            Box score
                          </Link>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
            </section>

            {/* ====================================================================
                CLOSING CURTAIN: INTERSECTION-REVEALED BAM83 LEADERS FINALE
                ==================================================================== */}
            {!isScheduled && story.standouts.length > 0 && (
              <section
                ref={finaleRef}
                className={`story-finale${finaleVisible ? ' is-visible' : ''}`}
                aria-label="Game leaders"
              >
                <div className="wrap story-finale-inner">
                  <div className="finale-names" role="list">
                    {story.standouts.map((s, idx) => {
                      const isActive = activeFinale?.player.id === s.player.id
                      return (
                        <span key={s.player.id} className="finale-name-clip" style={{ '--fn-i': idx } as React.CSSProperties}>
                          <button
                            type="button"
                            role="listitem"
                            className={`finale-name-btn${isActive ? ' active' : ''}`}
                            onMouseEnter={() => setHoveredFinaleId(s.player.id)}
                            onFocus={() => setHoveredFinaleId(s.player.id)}
                            onClick={() => setHoveredFinaleId(s.player.id)}
                          >
                            {lastNameOf(s.player.name)}
                            <span className="finale-dot" style={{ color: s.teamColor }}>
                              .
                            </span>
                          </button>
                        </span>
                      )
                    })}
                  </div>

                  {activeFinale && (
                    <div key={activeFinale.player.id} className="finale-stat-readout mono" aria-live="polite">
                      <strong>
                        #{activeFinale.player.jersey_number} {activeFinale.player.name}
                      </strong>
                      <span>{activeFinale.teamName}</span>
                      <span>{activeFinale.line.points} PTS</span>
                      <span>{activeFinale.line.reb} REB</span>
                      <span>{activeFinale.line.ast} AST</span>
                      <span>
                        {activeFinale.line.fgm}-{activeFinale.line.fga} FG
                      </span>
                      <span>{formatPlusMinus(activeFinale.line.plus_minus)} +/-</span>
                    </div>
                  )}

                  <p className="finale-hint mono">
                    Pick a name to see their stats ·{' '}
                    <Link to="/players" className="link">
                      All players →
                    </Link>
                  </p>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </AppShell>
  )
}
