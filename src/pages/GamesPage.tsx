import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { computeGameStory } from '../data/gameStory'
import { PeriodScoreTable } from '../components/PeriodScoreTable'
import { StatusBadge } from '../components/StatusBadge'
import { JerseyBadge, TeamBadge } from '../components/TeamBadge'
import {
  formatPct,
  formatPeriod,
  formatPlusMinus,
  isTeamInBonus,
  timeoutsAllowance,
  timeoutsRemaining,
} from '../data/rules'
import type { GameStatus, Side } from '../data/types'
import { formatGameClock, formatShotClock } from '../lib/clock'
import { useBoardClock, useGame, useGames } from '../state/hooks'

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

export function GamesPage() {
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
  const clock = useBoardClock(activeGameId, game)

  // Local interactive states
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [archiveFilter, setArchiveFilter] = useState<'all' | GameStatus>('all')
  const [archiveQuery, setArchiveQuery] = useState('')
  const [sideFilter, setSideFilter] = useState<'both' | Side>('both')
  const [ledgerTab, setLedgerTab] = useState<'box' | 'pbp'>('box')
  const [boxTeamView, setBoxTeamView] = useState<'both' | 'home' | 'away'>('both')
  const [manualQuarterIdx, setManualQuarterIdx] = useState(0)
  const [hoveredFinaleId, setHoveredFinaleId] = useState<string | null>(null)

  // Scroll-driven metrics
  const [pageProgress, setPageProgress] = useState(0)
  const [hoopProgress, setHoopProgress] = useState(0.25)
  const [scrollQuarterIdx, setScrollQuarterIdx] = useState<number | null>(null)

  const hoopSectionRef = useRef<HTMLElement | null>(null)
  const quarterTrackRef = useRef<HTMLElement | null>(null)
  const archiveSectionRef = useRef<HTMLElement | null>(null)

  const story = useMemo(() => {
    if (!game) return null
    return computeGameStory(game, roster, events, box)
  }, [game, roster, events, box])

  const quarterCount = story?.quarters.length ?? 1
  const activeQuarterIdx = Math.min(
    quarterCount - 1,
    Math.max(0, scrollQuarterIdx ?? manualQuarterIdx),
  )

  const selectGame = useCallback(
    (nextId: string) => {
      if (defaultGame && nextId === defaultGame.id) {
        setSearchParams({}, { replace: false })
      } else {
        setSearchParams({ game: nextId }, { replace: false })
      }
      setDrawerOpen(false)
      setManualQuarterIdx(0)
      setScrollQuarterIdx(null)
      setSideFilter('both')
      setHoveredFinaleId(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [defaultGame, setSearchParams],
  )

  const jumpToQuarter = useCallback(
    (idx: number) => {
      setManualQuarterIdx(idx)
      const track = quarterTrackRef.current
      const isDesktopPinned =
        typeof window !== 'undefined' &&
        window.innerWidth >= 960 &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches

      if (track && isDesktopPinned && quarterCount > 1) {
        const rect = track.getBoundingClientRect()
        const trackTop = rect.top + window.scrollY
        const scrollable = Math.max(1, track.offsetHeight - window.innerHeight)
        const targetRatio = quarterCount <= 1 ? 0 : (idx + 0.15) / quarterCount
        const targetY = trackTop + Math.min(1, targetRatio) * scrollable
        window.scrollTo({ top: Math.round(targetY), behavior: 'smooth' })
      } else {
        setScrollQuarterIdx(idx)
      }
    },
    [quarterCount],
  )

  useEffect(() => {
    let rafId = 0
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const update = () => {
      rafId = 0
      const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      setPageProgress(Math.max(0, Math.min(1, window.scrollY / docH)))

      const hoopEl = hoopSectionRef.current
      if (hoopEl) {
        const r = hoopEl.getBoundingClientRect()
        const span = Math.max(1, r.height + window.innerHeight * 0.45)
        const raw = (window.innerHeight * 0.72 - r.top) / span
        setHoopProgress(Math.max(0, Math.min(1, raw)))
      }

      const track = quarterTrackRef.current
      const pinned = window.innerWidth >= 960 && !reduceMotion && quarterCount > 1
      if (track && pinned) {
        const r = track.getBoundingClientRect()
        const scrollable = Math.max(1, r.height - window.innerHeight)
        if (r.top <= 40 && r.bottom >= window.innerHeight - 40) {
          const p = Math.max(0, Math.min(0.999, -r.top / scrollable))
          const idx = Math.min(quarterCount - 1, Math.floor(p * quarterCount))
          setScrollQuarterIdx(idx)
        } else if (r.top > 40) {
          setScrollQuarterIdx(0)
        } else if (r.bottom < window.innerHeight - 40) {
          setScrollQuarterIdx(quarterCount - 1)
        }
      } else {
        setScrollQuarterIdx(null)
      }
    }

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [quarterCount, activeGameId])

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

  if (gamesLoading || (activeGameId && bundleLoading && !game)) {
    return (
      <AppShell>
        <LoadingBlocks rows={5} />
      </AppShell>
    )
  }

  if (gamesError || bundleError) {
    return (
      <AppShell>
        <div className="alert alert-error">{gamesError ?? bundleError}</div>
      </AppShell>
    )
  }

  if (!game || !story) {
    return (
      <AppShell>
        <EmptyState
          title="No iGames fixtures yet"
          description="Schedule the first intramural basketball matchup in Admin to launch the live game story."
          action={
            <Link to="/admin" className="btn btn-primary">
              Create first game
            </Link>
          }
        />
      </AppShell>
    )
  }

  const isLive = game.status === 'live'
  const isFinal = game.status === 'final'
  const isScheduled = game.status === 'scheduled'

  const currentPeriod = clock.period
  const homeFouls = teamTotals.home.fouls[currentPeriod] ?? 0
  const awayFouls = teamTotals.away.fouls[currentPeriod] ?? 0
  const homeBonus = isTeamInBonus(homeFouls, game.rules)
  const awayBonus = isTeamInBonus(awayFouls, game.rules)
  const maxTo = timeoutsAllowance(currentPeriod, game.rules)
  const homeToLeft = timeoutsRemaining(teamTotals.home.timeouts, currentPeriod, game.rules)
  const awayToLeft = timeoutsRemaining(teamTotals.away.timeouts, currentPeriod, game.rules)
  const shotHidden = clock.gameMs < clock.shotMs && clock.gameMs > 0
  const clockUrgent = isLive && clock.gameMs <= 10_000

  const homeLeading = game.home_points > game.away_points
  const awayLeading = game.away_points > game.home_points
  const leadingScore = Math.max(game.home_points, game.away_points)
  const margin = Math.abs(game.home_points - game.away_points)
  const winnerName = homeLeading ? game.home_team.name : awayLeading ? game.away_team.name : 'Tied'

  const activeQuarter = story.quarters[activeQuarterIdx] ?? story.quarters[0]
  const activeFinale =
    story.standouts.find((s) => s.player.id === hoveredFinaleId) ?? story.standouts[0] ?? null
  const topScorer = story.standouts[0] ?? null

  return (
    <AppShell bleed>
      <div className="story-canvas" data-mode={game.status}>
        {/* Sticky Story Switcher & Scroll Progress Rail */}
        <div className="story-switcher-bar" role="region" aria-label="Game mode and past games switcher">
          <div className="wrap story-switcher-inner">
            <div className="story-switcher-now">
              <StatusBadge status={game.status} />
              <span className="story-switcher-match mono">
                {game.home_team.name} <strong>{isScheduled ? '—' : game.home_points}</strong>
                <span className="story-switcher-dash">–</span>
                <strong>{isScheduled ? '—' : game.away_points}</strong> {game.away_team.name}
              </span>
              <span className="story-switcher-mode-tag mono">
                {isLive
                  ? `${formatPeriod(currentPeriod, game.rules.periods)} · ${formatGameClock(clock.gameMs)}`
                  : isFinal
                    ? 'SCROLL RECAP'
                    : formatDateLabel(game.scheduled_at)}
              </span>
            </div>

            <div className="story-switcher-controls">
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
                {pastGames.length > 0 ? `Past games (${pastGames.length})` : `All games (${games.length})`}
                <span aria-hidden="true">{drawerOpen ? ' ↑' : ' ↓'}</span>
              </button>

              <button
                type="button"
                className="switcher-pill switcher-pill--ghost"
                onClick={() => archiveSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
              >
                Schedule
              </button>
            </div>
          </div>

          {/* Expandable Past Games & Fixtures Quick Switcher Drawer */}
          {drawerOpen && (
            <div className="story-drawer" role="dialog" aria-label="Choose a live game or past game recap">
              <div className="wrap story-drawer-inner">
                <div className="story-drawer-head">
                  <div>
                    <span className="story-eyebrow">SWITCH SCROLL EXPERIENCE</span>
                    <p className="story-drawer-sub">
                      Pick the live matchup or any completed game to unfold its full quarter-by-quarter recap.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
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
                        {selected && <span className="drawer-current-tag mono">CURRENTLY UNFOLDING</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Razor 2px top scroll progress bar */}
          <div className="story-progress-track" aria-hidden="true">
            <div
              className="story-progress-fill"
              style={{ transform: `scaleX(${pageProgress.toFixed(4)})` }}
            />
          </div>
        </div>

        {/* ====================================================================
            CHAPTER 1: FULL-VIEWPORT EDITORIAL HERO
            ==================================================================== */}
        <section className="story-hero stage-enter" aria-labelledby="story-hero-title">
          {/* Subtle rotating corner scroll stamp in hero negative space */}
          <ScrollStamp
            label={
              isLive
                ? 'SCROLL TO UNFOLD LIVE GAME • '
                : isFinal
                  ? 'SCROLL TO UNFOLD THE RECAP • '
                  : 'SCROLL TO PREVIEW MATCHUP • '
            }
          />
          {/* Monumental ghost serif watermark */}
          <div className="story-hero-watermark" aria-hidden="true">
            {isScheduled ? 'iG' : leadingScore}
          </div>

          <div className="wrap story-hero-inner">
            <div className="story-hero-top">
              <div className="story-org-lockup">
                <img src="/iso.jpg" alt="ISO — iGames organizer emblem" className="story-org-crest" />
                <div className="story-org-meta mono">
                  <span>iGAMES · ANNUAL INTRAMURALS OF iACADEMY</span>
                  <span className="story-org-sub">ORGANIZED BY ISO · OFFICIAL LIVE & RECAP CHRONICLE</span>
                </div>
              </div>

              <div className="story-hero-pills">
                <StatusBadge status={game.status} />
                <span className="story-clock-chip mono">
                  {isLive
                    ? `${formatPeriod(currentPeriod, game.rules.periods)} · SHOT ${shotHidden ? '—' : formatShotClock(clock.shotMs)}`
                    : isFinal
                      ? `FINAL · ${formatPeriod(game.period, game.rules.periods)}`
                      : formatDateLabel(game.scheduled_at)}
                </span>
              </div>
            </div>

            <div className="story-hero-grid">
              {/* Left: Bam83-style hairline-divided editorial score ledger */}
              <div className="story-hero-ledger">
                <div className="story-eyebrow mono">
                  {isLive
                    ? 'iGAMES BASKETBALL · LIVE COURTSIDE FEED'
                    : isFinal
                      ? 'iGAMES BASKETBALL · OFFICIAL GAME RECAP'
                      : 'iGAMES BASKETBALL · UPCOMING FIXTURE'}
                </div>

                <h1 id="story-hero-title" className="sr-only">
                  {game.home_team.name} vs {game.away_team.name} — iGames Basketball
                </h1>

                <div className="editorial-score-rows">
                  <div
                    className={`editorial-score-row${homeLeading ? ' leading' : ''}`}
                    style={{ '--team-color': game.home_team.color } as React.CSSProperties}
                  >
                    <div className="editorial-team-block">
                      <span className="editorial-team-bar" />
                      <div>
                        <span className="editorial-team-name">{game.home_team.name}</span>
                        <span className="editorial-team-sub mono">
                          HOME · PF {homeFouls} · TO {homeToLeft}/{maxTo}
                          {homeBonus && <strong className="editorial-bonus"> BONUS</strong>}
                          {isLive && clock.possession === 'home' && <strong className="editorial-poss"> ● POSS</strong>}
                        </span>
                      </div>
                    </div>
                    <span className="editorial-team-pts">{isScheduled ? '—' : game.home_points}</span>
                  </div>

                  <div
                    className={`editorial-score-row${awayLeading ? ' leading' : ''}`}
                    style={{ '--team-color': game.away_team.color } as React.CSSProperties}
                  >
                    <div className="editorial-team-block">
                      <span className="editorial-team-bar" />
                      <div>
                        <span className="editorial-team-name">{game.away_team.name}</span>
                        <span className="editorial-team-sub mono">
                          AWAY · PF {awayFouls} · TO {awayToLeft}/{maxTo}
                          {awayBonus && <strong className="editorial-bonus"> BONUS</strong>}
                          {isLive && clock.possession === 'away' && <strong className="editorial-poss"> ● POSS</strong>}
                        </span>
                      </div>
                    </div>
                    <span className="editorial-team-pts">{isScheduled ? '—' : game.away_points}</span>
                  </div>
                </div>

                <div className="editorial-hero-foot mono">
                  <span>
                    {formatDateLabel(game.scheduled_at)} · {game.rules.periods}×
                    {Math.round(game.rules.period_ms / 60_000)}M · {Math.round(game.rules.shot_ms / 1000)}S CLOCK
                  </span>
                </div>
              </div>

              {/* Right: Monumental Serif Display Numeral (Live Clock OR Final Winning Score) */}
              <div className="story-hero-monument">
                <div className="monument-eyebrow mono">
                  {isLive
                    ? `${formatPeriod(currentPeriod, game.rules.periods)} · GAME CLOCK`
                    : isFinal
                      ? `${winnerName.toUpperCase()} WIN BY ${margin}`
                      : 'SCHEDULED TIP-OFF'}
                </div>

                <div
                  className={`monument-figure${clockUrgent ? ' urgent' : ''}${isFinal ? ' final' : ''}`}
                  aria-label={isLive ? `Game clock ${formatGameClock(clock.gameMs)}` : `Leading score ${leadingScore}`}
                >
                  {isLive ? formatGameClock(clock.gameMs) : isFinal ? leadingScore : 'VS'}
                </div>

                <div className="monument-caption mono">
                  {isLive ? (
                    <>
                      <span>
                        SHOT CLOCK <strong className="monument-shot">{shotHidden ? '—' : formatShotClock(clock.shotMs)}</strong>
                      </span>
                      {topScorer && topScorer.line.points > 0 && (
                        <span>
                          HIGH: #{topScorer.player.jersey_number} {topScorer.player.name.toUpperCase()} ({topScorer.line.points} PTS)
                        </span>
                      )}
                    </>
                  ) : isFinal ? (
                    <>
                      <span>FINAL SCORE · {game.home_points}–{game.away_points}</span>
                      {topScorer && topScorer.line.points > 0 && (
                        <span>
                          GAME HIGH: #{topScorer.player.jersey_number} {topScorer.player.name.toUpperCase()} · {topScorer.line.points} PTS
                        </span>
                      )}
                    </>
                  ) : (
                    <span>ROSTERS LOCKED · READY FOR TABLE CONSOLE</span>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Hero Action & Past-Game Recap Strip */}
            <div className="story-hero-bottom">
              <div className="story-hero-actions">
                <a href="#chapter-origin" className="btn btn-primary">
                  {isFinal ? 'Unfold recap ↓' : 'Unfold game ↓'}
                </a>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setDrawerOpen(true)}
                >
                  {pastGames.length > 0 ? `Watch past games (${pastGames.length})` : 'Switch game'}
                </button>
                <Link to={`/board/${game.id}`} className="btn btn-ghost">
                  Big-screen board
                </Link>
                <Link to={`/games/${game.id}`} className="btn btn-ghost">
                  Standalone box score
                </Link>
              </div>

              {pastGames.length > 0 && isLive && (
                <button
                  type="button"
                  className="hero-recap-teaser mono"
                  onClick={() => selectGame(pastGames[0].id)}
                >
                  <span className="hero-teaser-label">PAST RECAP AVAILABLE</span>
                  <span>
                    {pastGames[0].home_team.name} {pastGames[0].home_points}–{pastGames[0].away_points}{' '}
                    {pastGames[0].away_team.name} →
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* ====================================================================
            CHAPTER 2: CONTINUOUS EDITORIAL STAT MARQUEE
            ==================================================================== */}
        <div className="story-marquee" aria-label="Game stat ticker">
          <div className="story-marquee-track mono">
            {[0, 1].map((dup) => (
              <div key={dup} className="story-marquee-group" aria-hidden={dup === 1}>
                {story.marqueeItems.map((item, idx) => (
                  <span key={`${dup}-${idx}`} className={idx % 3 === 0 ? 'marquee-accent' : undefined}>
                    {item}
                    <i className="marquee-dot" aria-hidden="true">
                      •
                    </i>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* ====================================================================
            CHAPTER 3: "HOW THE GAME UNFOLDED" — OPENING BUCKET + HOOP + FLOW
            ==================================================================== */}
        <section id="chapter-origin" ref={hoopSectionRef} className="story-origin" aria-labelledby="origin-heading">
          <div className="wrap">
            <header className="story-chapter-head">
              <span className="story-eyebrow mono">
                01 · {isFinal ? 'THE OPENING NOTE' : 'HOW IT STARTED'}
              </span>
              <h2 id="origin-heading" className="story-serif-title">
                {isFinal ? 'How the night began' : 'How the game unfolded'}
              </h2>
            </header>

            <div className="origin-stage-grid">
              {/* Left: First Basket Editorial Callout */}
              <div className="origin-narrative">
                {story.openingPlay ? (
                  <>
                    <div className="story-eyebrow mono">
                      {formatPeriod(story.openingPlay.event.period, game.rules.periods)} ·{' '}
                      {formatGameClock(story.openingPlay.event.clock_ms)} · FIRST BASKET
                    </div>
                    <div className="origin-italic-callout">{story.openingPlay.headline}</div>
                    <p className="origin-lead">{story.openingPlay.subhead}</p>
                    <p className="origin-body">{story.openingPlay.detail}</p>
                  </>
                ) : (
                  <>
                    <div className="story-eyebrow mono">TIP-OFF PENDING</div>
                    <div className="origin-italic-callout">Ready.</div>
                    <p className="origin-body">
                      As soon as the opening bucket is logged on the courtside scorer console, the live narrative and
                      shot chart populate here automatically.
                    </p>
                  </>
                )}

                <div className="origin-metrics-row">
                  <div className="origin-metric">
                    <span className="origin-metric-val">{story.leadChanges}</span>
                    <span className="origin-metric-lbl mono">LEAD CHANGES</span>
                  </div>
                  <div className="origin-metric">
                    <span className="origin-metric-val">
                      {story.largestLead.margin > 0 ? `+${story.largestLead.margin}` : '—'}
                    </span>
                    <span className="origin-metric-lbl mono">
                      {story.largestLead.side
                        ? `MAX LEAD · ${(story.largestLead.side === 'home' ? game.home_team.name : game.away_team.name).toUpperCase()}`
                        : 'LARGEST LEAD'}
                    </span>
                  </div>
                  <div className="origin-metric">
                    <span className="origin-metric-val">{story.totalThrees}</span>
                    <span className="origin-metric-lbl mono">3PT MADE</span>
                  </div>
                </div>
              </div>

              {/* Center: Scroll-scrubbed Architectural Hoop SVG */}
              <div className="origin-hoop-col">
                <HoopRevealSvg progress={hoopProgress} />
              </div>

              {/* Right: Cumulative Score Momentum Chart */}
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
            CHAPTER 4: PINNED QUARTER-BY-QUARTER SCROLL BREAKDOWN (BAM83 CORE)
            ==================================================================== */}
        <section
          ref={quarterTrackRef}
          className="story-quarters-track"
          style={{ '--q-count': Math.max(1, story.quarters.length) } as React.CSSProperties}
          aria-labelledby="quarters-heading"
        >
          <div className="story-quarters-sticky">
            {/* Top crimson quarter progress hairline */}
            <div className="quarters-progress-rail" aria-hidden="true">
              <div
                className="quarters-progress-fill"
                style={{
                  width: `${(((activeQuarterIdx + 1) / Math.max(1, story.quarters.length)) * 100).toFixed(1)}%`,
                }}
              />
            </div>

            <div className="wrap quarters-stage-inner">
              <h2 id="quarters-heading" className="sr-only">
                Quarter-by-quarter shot map and scoring breakdown
              </h2>

              <div className="quarters-split">
                {/* Left: Half-court interactive shot & FT map */}
                <QuarterShotCourtSvg
                  game={game}
                  roster={roster}
                  shotEvents={activeQuarter.shotEvents}
                  sideFilter={sideFilter}
                  onSideFilter={setSideFilter}
                />

                {/* Right: Giant Editorial Quarter Score & Shooting Strip */}
                <div className="quarter-story-col" key={activeQuarter.period}>
                  <div className="story-eyebrow mono">
                    {activeQuarter.ordinal}
                    {isLive && activeQuarter.period === currentPeriod ? ' · LIVE NOW' : ''}
                  </div>

                  <div className="quarter-giant-score">
                    <span>{activeQuarter.cumHome}</span>
                    <span className="quarter-score-sep">—</span>
                    <span>{activeQuarter.cumAway}</span>
                  </div>

                  <div className="quarter-subline mono">
                    SCORE THROUGH {activeQuarter.label} · FRAME: {game.home_team.name.toUpperCase()}{' '}
                    <strong>{activeQuarter.homePts}</strong> – <strong>{activeQuarter.awayPts}</strong>{' '}
                    {game.away_team.name.toUpperCase()}
                  </div>

                  <p className="quarter-narrative">{activeQuarter.narrative}</p>

                  {activeQuarter.topScorer && (
                    <div className="quarter-top-chip mono">
                      <span>QUARTER HIGH</span>
                      <strong>
                        #{activeQuarter.topScorer.player.jersey_number} {activeQuarter.topScorer.player.name} ·{' '}
                        {activeQuarter.topScorer.pts} PTS
                      </strong>
                    </div>
                  )}

                  {/* Bam83-style 3-column hairline shooting strip */}
                  <div className="quarter-splits-strip">
                    <div className="quarter-split-cell">
                      <span className="quarter-split-val">
                        {activeQuarter.fgm}/{activeQuarter.fga}
                      </span>
                      <span className="quarter-split-lbl mono">FIELD GOALS</span>
                    </div>
                    <div className="quarter-split-cell">
                      <span className="quarter-split-val">
                        {activeQuarter.fg3m}/{activeQuarter.fg3a}
                      </span>
                      <span className="quarter-split-lbl mono">THREES</span>
                    </div>
                    <div className="quarter-split-cell quarter-split-cell--accent">
                      <span className="quarter-split-val">
                        {activeQuarter.ftm}/{activeQuarter.fta}
                      </span>
                      <span className="quarter-split-lbl mono">FREE THROWS</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Quarter Selector Strip (Q1 Q2 Q3 Q4) */}
              <nav className="quarters-nav mono" aria-label="Jump to quarter">
                {story.quarters.map((q, idx) => (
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

        {/* ====================================================================
            CHAPTER 5: THE STANDOUTS (TOP PERFORMERS SPOTLIGHT)
            ==================================================================== */}
        <section className="story-standouts" aria-labelledby="standouts-heading">
          <div className="wrap">
            <header className="story-chapter-head story-chapter-head--center">
              <span className="story-eyebrow mono">03 · ON-COURT IMPACT</span>
              <h2 id="standouts-heading" className="story-serif-title story-serif-title--xl">
                The ones who{' '}
                <em>{isLive ? 'are setting the pace.' : isFinal ? 'sealed the night.' : 'lead the floor.'}</em>
              </h2>
            </header>

            <div className="standouts-grid">
              {story.standouts.map((s) => (
                <article
                  key={s.player.id}
                  className="standout-card"
                  style={{ '--team-color': s.teamColor } as React.CSSProperties}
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
                      <span className="standout-pts-lbl mono">PTS</span>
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
                <span className="story-eyebrow mono">04 · OFFICIAL EVENT LOG</span>
                <h2 id="ledger-heading" className="story-serif-title story-serif-title--md">
                  Full box score & play-by-play
                </h2>
              </div>

              <div className="story-ops-links mono">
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
                    Play-by-play ({events.filter((e) => !e.voided).length})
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
                Active five pinned · Foul-out at {game.rules.foul_out} PF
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

        {/* ====================================================================
            CHAPTER 7: PAST GAMES & SCHEDULE ARCHIVE (LOAD INTO SCROLL RECAP)
            ==================================================================== */}
        <section ref={archiveSectionRef} className="story-archive" aria-labelledby="archive-heading">
          <div className="wrap">
            <div className="section-head">
              <div>
                <span className="story-eyebrow mono">05 · PAST GAMES & SCHEDULE</span>
                <h2 id="archive-heading" className="story-serif-title story-serif-title--md">
                  Unfold another game recap
                </h2>
              </div>
              <span className="section-meta mono">
                {filteredArchive.length} of {games.length} fixtures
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
                  placeholder="Ravens, Hornets…"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                />
              </div>
            </div>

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
                        <span className="archive-viewing-pill mono">Now unfolding</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => selectGame(g.id)}
                        >
                          {g.status === 'live'
                            ? 'Watch live →'
                            : g.status === 'final'
                              ? 'Scroll recap →'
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
            CLOSING CURTAIN: BAM83-STYLE HOVERABLE STANDOUTS FINALE
            ==================================================================== */}
        {story.standouts.length > 0 && (
          <section className="story-finale" aria-label="Game leaders curtain">
            <div className="wrap story-finale-inner">
              <div className="finale-names" role="list">
                {story.standouts.map((s) => {
                  const isActive = activeFinale?.player.id === s.player.id
                  return (
                    <button
                      key={s.player.id}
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
                  )
                })}
              </div>

              {activeFinale && (
                <div className="finale-stat-readout mono" aria-live="polite">
                  <strong>
                    #{activeFinale.player.jersey_number} {activeFinale.player.name.toUpperCase()}
                  </strong>
                  <span>{activeFinale.teamName.toUpperCase()}</span>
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
                HOVER OR TAP EACH NAME FOR OFFICIAL GAME LINE ·{' '}
                <Link to="/players" className="link">
                  ALL iGAMES LEADERS →
                </Link>
              </p>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  )
}
