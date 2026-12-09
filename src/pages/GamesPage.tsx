import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { BoxScoreTable } from '../components/BoxScoreTable'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { EventFeed } from '../components/EventFeed'
import {
  HoopRevealSvg,
  MomentumFlowChart,
  QuarterShotCourtSvg,
} from '../components/GameStoryVisuals'
import { LiveGameDashboard } from '../components/LiveGameDashboard'
import { MatchupPreview } from '../components/MatchupPreview'
import { PeriodScoreTable } from '../components/PeriodScoreTable'
import { StatusBadge } from '../components/StatusBadge'
import { JerseyBadge, TeamBadge } from '../components/TeamBadge'
import { computeGameStory } from '../data/gameStory'
import {
  formatPct,
  formatPeriod,
  formatPlusMinus,
  isTeamInBonus,
  teamFouls,
  timeoutsAllowance,
  timeoutsRemaining,
} from '../data/rules'
import type { GameStatus, GameWithTeams, Side } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import type { TeamStats } from '../lib/stats'
import { useBoardClock, useGame, useGames, useOrganizerAuth } from '../state/hooks'

// Which players are on which side. The framing in views.css is per position, so recheck it when reordering.
const HERO_PHOTOS = {
  home: ['KI6A9805', 'KI6A9793'],
  away: ['KI6A9807', 'KI6A9815', 'KI6A9757'],
}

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
  const [sideFilter, setSideFilter] = useState<'both' | Side>('both')
  const [ledgerTab, setLedgerTab] = useState<'box' | 'pbp'>('box')
  const [boxTeamView, setBoxTeamView] = useState<'both' | 'home' | 'away'>('both')
  const [selectedQuarterIdx, setSelectedQuarterIdx] = useState(0)
  const [hoveredFinaleId, setHoveredFinaleId] = useState<string | null>(null)
  const [periodSync, setPeriodSync] = useState<{ gameId: string; period: number } | null>(null)

  const canvasRef = useRef<HTMLDivElement | null>(null)
  const archiveSectionRef = useRef<HTMLElement | null>(null)

  const story = useMemo(() => {
    if (!game) return null
    return computeGameStory(game, roster, events, box)
  }, [game, roster, events, box])

  const activeEventsCount = useMemo(
    () => events.filter((e) => !e.voided).length,
    [events],
  )

  const quarterCount = story?.quarters.length ?? 1
  const activeQuarterIdx = Math.min(quarterCount - 1, Math.max(0, selectedQuarterIdx))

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
      setSelectedQuarterIdx(0)
      setSideFilter('both')
      setHoveredFinaleId(null)
      window.scrollTo({ top: 0, behavior: 'auto' })
    },
    [defaultGame, setSearchParams],
  )

  // Single lightweight IntersectionObserver for one-shot section reveals (0 scroll listeners!)
  const standoutCount = story?.standouts.length ?? 0
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const targets = Array.from(canvas.querySelectorAll<HTMLElement>('[data-story-reveal]'))
    if (targets.length === 0) return

    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      for (const el of targets) el.classList.add('is-visible')
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.08 },
    )

    for (const el of targets) {
      if (!el.classList.contains('is-visible')) observer.observe(el)
    }
    return () => observer.disconnect()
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

  const activeQuarter = story?.quarters[activeQuarterIdx] ?? story?.quarters[0]
  const activeQuarterScorer =
    activeQuarter && (sideFilter === 'both' ? activeQuarter.topScorer : activeQuarter.teams[sideFilter].topScorer)
  const activeFinale =
    story?.standouts.find((s) => s.player.id === hoveredFinaleId) ?? story?.standouts[0] ?? null
  const topScorer = story?.standouts[0] ?? null

  return (
    <AppShell bleed>
      {isInitialLoading || !game || !story || !activeQuarter ? (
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
            {/* Razor 2px compositor-driven scroll progress rail pinned cleanly beneath the top nav */}
            <div className="story-scroll-rail" aria-hidden="true">
              <div className="story-progress-fill" />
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
                    CHAPTER 2: OPENING PLAY & SCORE FLOW (NATURAL SCROLL, ONE-SHOT REVEAL)
                    ==================================================================== */}
                <section
                  id="chapter-origin"
                  data-story-reveal=""
                  className="story-origin-track story-reveal"
                  aria-labelledby="origin-heading"
                >
                  <div className="wrap origin-wrap">
                    <header className="story-chapter-head story-origin-head">
                      <h2 id="origin-heading" className="story-serif-title">
                        How the game unfolded
                      </h2>
                    </header>

                    <div className="origin-stage-grid">
                      {/* Left: First Basket Editorial Callout */}
                      <div className="origin-narrative">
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

                      {/* Center: Architectural Hoop SVG (desktop ornament, hidden on narrow phones) */}
                      <div className="origin-hoop-col" aria-hidden="true">
                        <HoopRevealSvg />
                      </div>

                      {/* Right: Cumulative Score Momentum Chart & Period Line Score */}
                      <div className="origin-flow-col">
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
                </section>

                {/* ====================================================================
                    CHAPTER 4: QUARTER-BY-QUARTER SHOT MAP & BREAKDOWN (INSTANT TABS)
                    ==================================================================== */}
                <section
                  data-story-reveal=""
                  className="story-quarters-track story-reveal"
                  aria-labelledby="quarters-heading"
                >
                  <div className="wrap quarters-stage-inner">
                    <div className="quarters-header-row">
                      <h2 id="quarters-heading" className="story-serif-title story-serif-title--md">
                        Quarter breakdown
                      </h2>

                      <nav className="quarters-nav mono" aria-label="Jump to quarter">
                        {story.quarters.map((q, idx) => (
                          <button
                            key={q.period}
                            type="button"
                            aria-current={idx === activeQuarterIdx ? 'step' : undefined}
                            className={`quarter-nav-btn${idx === activeQuarterIdx ? ' active' : ''}`}
                            onClick={() => setSelectedQuarterIdx(idx)}
                          >
                            {q.label}
                          </button>
                        ))}
                      </nav>
                    </div>

                    <div className="quarters-split">
                      {/* Left: Half-court interactive shot & FT map */}
                      <QuarterShotCourtSvg
                        game={game}
                        roster={roster}
                        shotEvents={activeQuarter.shotEvents}
                        sideFilter={sideFilter}
                        onSideFilter={setSideFilter}
                        animateKey={`${game.id}-q${activeQuarter.period}-${sideFilter}`}
                      />

                      {/* Right: Active quarter panel (single panel rendered — zero 400vw strip) */}
                      <div
                        key={activeQuarter.period}
                        className="quarter-story-col quarter-slide"
                      >
                        <div className="story-eyebrow mono">
                          {activeQuarter.ordinal}
                          {isLive && activeQuarter.period === currentPeriod ? ' · Live now' : ''}
                        </div>

                        <div className="quarter-giant-score">
                          <span>{activeQuarter.cumHome}</span>
                          <span className="quarter-score-sep">–</span>
                          <span>{activeQuarter.cumAway}</span>
                        </div>

                        <div className="quarter-subline mono">
                          Score through {activeQuarter.label} · {activeQuarter.label} only: {game.home_team.name}{' '}
                          <strong>{activeQuarter.homePts}</strong> – <strong>{activeQuarter.awayPts}</strong> {game.away_team.name}
                        </div>

                        <p className="quarter-narrative">{activeQuarter.narrative}</p>

                        {activeQuarterScorer && (
                          <div className="quarter-top-chip mono">
                            <span>Top scorer</span>
                            <strong>
                              #{activeQuarterScorer.player.jersey_number} {activeQuarterScorer.player.name} · {activeQuarterScorer.pts} pts
                            </strong>
                          </div>
                        )}

                        <table className="quarter-splits" aria-label={`${activeQuarter.label} shooting by team`}>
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
                                const t = activeQuarter.teams[side]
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
                    </div>
                  </div>
                </section>

                {/* ====================================================================
                    CHAPTER 5: TOP PERFORMERS (FLAT BROADCAST CARDS, ONE-SHOT REVEAL)
                    ==================================================================== */}
                <section
                  data-story-reveal=""
                  className="story-standouts-track story-reveal"
                  aria-labelledby="standouts-heading"
                >
                  <div className="wrap standouts-stage-wrap">
                    <header className="story-chapter-head standouts-hero-head">
                      <h2 id="standouts-heading" className="story-serif-title story-serif-title--xl">
                        Top performers
                      </h2>
                    </header>

                    <div className="standouts-grid">
                      {story.standouts.map((s, idx) => (
                        <article
                          key={s.player.id}
                          className="standout-card standout-wave"
                          style={{ '--team-color': s.teamColor, '--stagger-i': idx } as React.CSSProperties}
                        >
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
                      ))}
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
                CLOSING CURTAIN: INTERSECTION-REVEALED LEADERS FINALE
                ==================================================================== */}
            {!isScheduled && story.standouts.length > 0 && (
              <section
                data-story-reveal=""
                className="story-finale story-reveal"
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
