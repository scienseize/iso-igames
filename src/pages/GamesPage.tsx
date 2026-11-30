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
  StoryIntroCurtain,
} from '../components/GameStoryVisuals'
import { PeriodScoreTable } from '../components/PeriodScoreTable'
import { StatusBadge } from '../components/StatusBadge'
import { LiveGameDashboard } from '../components/LiveGameDashboard'
import { JerseyBadge, TeamBadge } from '../components/TeamBadge'
import { computeGameStory } from '../data/gameStory'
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
import { useBoardClock, useGame, useGames, useOrganizerAuth } from '../state/hooks'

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
  const clock = useBoardClock(activeGameId, game)

  // Discrete UI state (never continuous scroll values)
  const [dismissedCurtainForId, setDismissedCurtainForId] = useState<string | null>(() =>
    prefersReducedMotion() ? '__all__' : null,
  )
  const [curtainCycle, setCurtainCycle] = useState(0)
  const [heroEntered, setHeroEntered] = useState(() => prefersReducedMotion())
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dashboardOpen, setDashboardOpen] = useState(false)
  const [archiveFilter, setArchiveFilter] = useState<'all' | GameStatus>('all')
  const [archiveQuery, setArchiveQuery] = useState('')
  const [sideFilter, setSideFilter] = useState<'both' | Side>('both')
  const [ledgerTab, setLedgerTab] = useState<'box' | 'pbp'>('box')
  const [boxTeamView, setBoxTeamView] = useState<'both' | 'home' | 'away'>('both')
  const [manualQuarterIdx, setManualQuarterIdx] = useState(0)
  const [scrollQuarterIdx, setScrollQuarterIdx] = useState<number | null>(null)
  const [hoveredFinaleId, setHoveredFinaleId] = useState<string | null>(null)
  const [finaleVisible, setFinaleVisible] = useState(false)

  // Direct DOM refs for 60fps zero-rerender scroll choreography
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const heroRef = useRef<HTMLElement | null>(null)
  const originTrackRef = useRef<HTMLElement | null>(null)
  const quarterTrackRef = useRef<HTMLElement | null>(null)
  const standoutsTrackRef = useRef<HTMLElement | null>(null)
  const archiveSectionRef = useRef<HTMLElement | null>(null)
  const finaleRef = useRef<HTMLElement | null>(null)
  const stampRef = useRef<HTMLDivElement | null>(null)
  const lastScrollQRef = useRef<number | null>(null)

  const story = useMemo(() => {
    if (!game) return null
    return computeGameStory(game, roster, events, box)
  }, [game, roster, events, box])

  const quarterCount = story?.quarters.length ?? 1
  const activeQuarterIdx = Math.min(
    quarterCount - 1,
    Math.max(0, scrollQuarterIdx ?? manualQuarterIdx),
  )

  const isInitialLoading = gamesLoading || (Boolean(activeGameId) && bundleLoading && !game)
  const hasContent = Boolean(game && story && !gamesError && !bundleError)
  const showCurtain =
    dismissedCurtainForId !== '__all__' &&
    (isInitialLoading || (hasContent && dismissedCurtainForId !== game?.id))

  const handleCurtainRevealStart = useCallback(() => {
    setHeroEntered(true)
  }, [])

  const handleCurtainDone = useCallback(() => {
    setHeroEntered(true)
    setDismissedCurtainForId(game?.id ?? '__all__')
  }, [game])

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
      lastScrollQRef.current = null
      setSideFilter('both')
      setHoveredFinaleId(null)
      if (!prefersReducedMotion()) {
        setCurtainCycle((c) => c + 1)
        setHeroEntered(false)
        setDismissedCurtainForId(null)
      }
      window.scrollTo({ top: 0, behavior: 'auto' })
    },
    [defaultGame, setSearchParams],
  )

  const jumpToQuarter = useCallback(
    (idx: number) => {
      setManualQuarterIdx(idx)
      const track = quarterTrackRef.current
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
    [quarterCount],
  )

  // Single passive rAF scroll engine updating CSS custom properties directly (0 React re-renders per frame!)
  useEffect(() => {
    let rafId = 0
    let stampTimer = 0
    const reduceMotion = prefersReducedMotion()
    // Pinned scroll-scrubbing runs on every viewport, phones included; only reduced motion opts out.
    const pinned = !reduceMotion

    const applyProgress = () => {
      rafId = 0
      const vh = Math.max(1, window.innerHeight)

      // 1. Page scroll progress rail
      const canvas = canvasRef.current
      if (canvas) {
        const docH = Math.max(1, document.documentElement.scrollHeight - vh)
        const p = Math.max(0, Math.min(1, window.scrollY / docH))
        canvas.style.setProperty('--page-p', p.toFixed(4))
      }

      // 2. Hero parallax watermark drift
      const hero = heroRef.current
      if (hero) {
        const r = hero.getBoundingClientRect()
        const p = pinned ? Math.max(0, Math.min(1, -r.top / Math.max(1, r.height))) : 0
        hero.style.setProperty('--hero-p', p.toFixed(4))
      }

      // 3. Origin pinned ball-drop -> swish -> narrative & SVG score-flow draw
      const origin = originTrackRef.current
      if (origin) {
        if (pinned) {
          const r = origin.getBoundingClientRect()
          const scrollable = Math.max(1, r.height - vh)
          const p = Math.max(0, Math.min(1, -r.top / scrollable))
          // Ball falls with gravity (ease-in) over the first 70%, then swishes; hysteresis avoids flicker.
          const fall = Math.min(1, p / 0.7)
          const swish = p >= 0.7 || (p >= 0.65 && origin.dataset.swished === 'true') ? 1 : 0
          const revealP = Math.max(0, Math.min(1, (p - 0.66) / 0.14))
          const flowDraw = Math.max(0, Math.min(1, (p - 0.7) / 0.25))
          origin.style.setProperty('--hoop-p', (fall * fall).toFixed(4))
          origin.style.setProperty('--swish', String(swish))
          origin.style.setProperty('--origin-reveal', revealP.toFixed(4))
          origin.style.setProperty('--flow-draw', flowDraw.toFixed(4))
          origin.dataset.swished = swish ? 'true' : 'false'
        } else {
          origin.style.setProperty('--hoop-p', '1')
          origin.style.setProperty('--swish', '1')
          origin.style.setProperty('--origin-reveal', '1')
          origin.style.setProperty('--flow-draw', '1')
          origin.dataset.swished = 'true'
        }
      }

      // 4. Pinned quarter-by-quarter track (discrete state update ONLY when quarter index flips)
      const qTrack = quarterTrackRef.current
      if (qTrack) {
        if (pinned && quarterCount > 1) {
          const r = qTrack.getBoundingClientRect()
          const scrollable = Math.max(1, r.height - vh)
          const rawP = Math.max(0, Math.min(1, -r.top / scrollable))
          qTrack.style.setProperty('--q-p', rawP.toFixed(4))
          qTrack.style.setProperty('--q-pos', (rawP * (quarterCount - 1)).toFixed(4))
          const idx = Math.round(rawP * (quarterCount - 1)) // the panel most in view
          if (lastScrollQRef.current !== idx) {
            lastScrollQRef.current = idx
            setScrollQuarterIdx(idx)
          }
        } else {
          qTrack.style.setProperty('--q-p', '1')
          qTrack.style.removeProperty('--q-pos')
          if (lastScrollQRef.current !== null) {
            lastScrollQRef.current = null
            setScrollQuarterIdx(null)
          }
        }
      }

      // 5. Pinned Standouts choreography (headline fades back -> 3 cards rise -> punchline)
      const stTrack = standoutsTrackRef.current
      if (stTrack) {
        if (pinned) {
          const r = stTrack.getBoundingClientRect()
          const scrollable = Math.max(1, r.height - vh)
          const p = Math.max(0, Math.min(1, -r.top / scrollable))
          stTrack.style.setProperty('--st-p', p.toFixed(4))

          // Headline dims smoothly between p=0.14..0.34
          const headFade = 1 - Math.max(0, Math.min(1, (p - 0.14) / 0.2)) * 0.84
          const headScale = 1 - Math.max(0, Math.min(1, (p - 0.14) / 0.24)) * 0.08
          stTrack.style.setProperty('--st-head-op', headFade.toFixed(4))
          stTrack.style.setProperty('--st-head-scale', headScale.toFixed(4))

          // Staggered card arrivals: card 0 (0.18..0.44), card 1 (0.30..0.56), card 2 (0.42..0.68)
          const c0 = Math.max(0, Math.min(1, (p - 0.16) / 0.26))
          const c1 = Math.max(0, Math.min(1, (p - 0.28) / 0.26))
          const c2 = Math.max(0, Math.min(1, (p - 0.4) / 0.26))
          // Subtle exit lift for punchline at p=0.78..0.96
          const exitFade = 1 - Math.max(0, Math.min(1, (p - 0.78) / 0.16))
          const punchOp = Math.max(0, Math.min(1, (p - 0.76) / 0.18))

          stTrack.style.setProperty('--c0', c0.toFixed(4))
          stTrack.style.setProperty('--c1', c1.toFixed(4))
          stTrack.style.setProperty('--c2', c2.toFixed(4))
          stTrack.style.setProperty('--st-cards-exit', exitFade.toFixed(4))
          stTrack.style.setProperty('--st-punch-op', punchOp.toFixed(4))
        } else {
          stTrack.style.setProperty('--st-p', '0.6')
          stTrack.style.setProperty('--st-head-op', '1')
          stTrack.style.setProperty('--st-head-scale', '1')
          stTrack.style.setProperty('--c0', '1')
          stTrack.style.setProperty('--c1', '1')
          stTrack.style.setProperty('--c2', '1')
          stTrack.style.setProperty('--st-cards-exit', '1')
          stTrack.style.setProperty('--st-punch-op', '1')
        }
      }

      // 6. Floating scroll badge: gone once the finale is near, otherwise hidden while scrolling
      const stamp = stampRef.current
      if (stamp) {
        const finaleTop = finaleRef.current?.getBoundingClientRect().top ?? Infinity
        const done = finaleTop <= vh * 0.75
        stamp.dataset.state = done ? 'gone' : 'hidden'
        window.clearTimeout(stampTimer)
        if (!done) {
          stampTimer = window.setTimeout(() => {
            stamp.dataset.state = 'shown'
          }, 2500)
        }
      }
    }

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(applyProgress)
    }

    applyProgress()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.clearTimeout(stampTimer)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [quarterCount, activeGameId, game?.id])

  // IntersectionObserver for the closing Bam83-style leaders curtain
  const loadedGameId = game?.id ?? null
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
  }, [activeGameId, loadedGameId, standoutCount])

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

  const currentPeriod = clock.period
  const homeFouls = teamTotals.home.fouls[currentPeriod] ?? 0
  const awayFouls = teamTotals.away.fouls[currentPeriod] ?? 0
  const homeBonus = game ? isTeamInBonus(homeFouls, game.rules) : false
  const awayBonus = game ? isTeamInBonus(awayFouls, game.rules) : false
  const maxTo = game ? timeoutsAllowance(currentPeriod, game.rules) : 0
  const homeToLeft = game ? timeoutsRemaining(teamTotals.home.timeouts, currentPeriod, game.rules) : 0
  const awayToLeft = game ? timeoutsRemaining(teamTotals.away.timeouts, currentPeriod, game.rules) : 0
  const shotHidden = clock.gameMs < clock.shotMs && clock.gameMs > 0
  const clockUrgent = Boolean(isLive && clock.gameMs <= 10_000)

  const homeLeading = Boolean(game && game.home_points > game.away_points)
  const awayLeading = Boolean(game && game.away_points > game.home_points)
  const leadingScore = game ? Math.max(game.home_points, game.away_points) : 0
  const margin = game ? Math.abs(game.home_points - game.away_points) : 0
  const winnerName = !game
    ? ''
    : homeLeading
      ? game.home_team.name
      : awayLeading
        ? game.away_team.name
        : 'Tied'

  const activeQuarter = story?.quarters[activeQuarterIdx] ?? story?.quarters[0]
  const activeFinale =
    story?.standouts.find((s) => s.player.id === hoveredFinaleId) ?? story?.standouts[0] ?? null
  const topScorer = story?.standouts[0] ?? null

  const heroLeadLine = !game
    ? ''
    : isLive
      ? margin === 0
        ? `Tied ${game.home_points}–${game.away_points} in ${formatPeriod(currentPeriod, game.rules.periods)} · Live courtside stats for iGames basketball at iAcademy.`
        : `${winnerName} lead by ${margin} in ${formatPeriod(currentPeriod, game.rules.periods)} · Live courtside stats for iGames basketball at iAcademy.`
      : isFinal
        ? margin === 0
          ? `Finished level ${game.home_points}–${game.away_points} · Official iGames box score and quarter-by-quarter shot map.`
          : `${winnerName} won ${game.home_points}–${game.away_points} · Official iGames box score and quarter-by-quarter shot map.`
        : `Scheduled for ${formatDateLabel(game.scheduled_at)} · Official rosters locked for iGames intramurals at iAcademy.`

  return (
    <AppShell bleed>
      {showCurtain && (
        <StoryIntroCurtain
          key={curtainCycle}
          ready={hasContent}
          quarters={story?.quarters ?? []}
          isLive={Boolean(isLive)}
          isFinal={Boolean(isFinal)}
          homeName={game?.home_team.name ?? ''}
          awayName={game?.away_team.name ?? ''}
          onRevealStart={handleCurtainRevealStart}
          onDone={handleCurtainDone}
        />
      )}

      {isInitialLoading || !game || !story || !activeQuarter ? (
        <div className="story-loading-canvas" aria-busy="true" aria-label="Loading live game">
          {!showCurtain && (
            <div className="wrap" style={{ paddingBlock: 32 }}>
              <LoadingBlocks rows={5} />
            </div>
          )}
        </div>
      ) : (
        <>
          {dashboardOpen && <LiveGameDashboard gameId={game.id} onClose={() => setDashboardOpen(false)} />}

          <div ref={canvasRef} className="story-canvas" data-mode={game.status}>
            {/* Razor 2px fixed scroll progress rail pinned cleanly beneath the top nav */}
            <div className="story-scroll-rail" aria-hidden="true">
              <div className="story-progress-fill" />
            </div>

            <div ref={stampRef} className="story-stamp-dock" data-state="hidden">
              <ScrollStamp />
            </div>

            {/* ====================================================================
                CHAPTER 1: FULL-SCREEN TOP-ALIGNED UNFOLD HERO
                ==================================================================== */}
            <section
              ref={heroRef}
              className="story-hero"
              data-enter={heroEntered ? 'ready' : 'waiting'}
              aria-labelledby="story-hero-title"
            >
              {/* Scroll-parallax ISO crest watermark */}
              <div className="story-hero-watermark" aria-hidden="true">
                <img src="/iso.jpg" alt="" className="story-hero-watermark-img" />
              </div>

              <div className="wrap story-hero-inner">
                {/* Top Hero Utility Rail: Live Status + Integrated Past Games Switcher */}
                <div className="story-hero-top hero-anim-1">
                  <div className="story-org-lockup">
                    <img src="/iso.jpg" alt="ISO — iGames organizer emblem" className="story-org-crest" />
                    <div className="story-org-meta mono">
                      <span>iGAMES</span>
                      <span className="story-org-sub">ORGANIZED BY ISO</span>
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

                {drawerOpen && (
                  <div className="story-drawer story-drawer--inline" role="dialog" aria-label="Choose a live game or past game recap">
                    <div className="story-drawer-inner">
                      <div className="story-drawer-head">
                        <div>
                          <span className="story-eyebrow">SWITCH UNFOLD</span>
                          <p className="story-drawer-sub">
                            Pick the live matchup or any completed game to unfold its full quarter-by-quarter recap from the top.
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
                              {selected && <span className="drawer-current-tag mono">CURRENTLY UNFOLDING</span>}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <div className="story-hero-grid">
                  {/* Left: Editorial Matchup Headline + Hairline Score Ledger */}
                  <div className="story-hero-ledger hero-anim-2">
                    <h1 id="story-hero-title" className="story-hero-title">
                      {game.home_team.name} <span className="story-hero-vs">vs</span> {game.away_team.name}
                    </h1>
                    <p className="story-hero-lead">{heroLeadLine}</p>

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
                  </div>

                  {/* Right: Monumental Serif Display with Live Clock / Final Margin */}
                  <div className="story-hero-monument hero-anim-3">
                    <div className="monument-eyebrow mono">
                      {isLive
                        ? `${formatPeriod(currentPeriod, game.rules.periods)} · GAME CLOCK`
                        : isFinal
                          ? margin === 0
                            ? 'FINAL SCORE'
                            : `${winnerName.toUpperCase()} WIN BY ${margin}`
                          : 'SCHEDULED TIP-OFF'}
                    </div>

                    <div
                      key={`${game.id}-${isLive ? 'live' : leadingScore}`}
                      className={`monument-figure monument-glitch${clockUrgent ? ' urgent' : ''}${isFinal ? ' final' : ''}`}
                      data-text={isLive ? formatGameClock(clock.gameMs) : isFinal ? String(leadingScore) : 'VS'}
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
                        <span>
                          {game.rules.periods}×{Math.round(game.rules.period_ms / 60_000)}M · {Math.round(game.rules.shot_ms / 1000)}S CLOCK
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Hero Action Bar + Still Docked Telemetry Strip */}
                <div className="story-hero-bottom hero-anim-4">
                  <div className="story-hero-actions">
                    {isLive ? (
                      <>
                        <button type="button" className="btn btn-live" onClick={() => setDashboardOpen(true)}>
                          <span className="btn-live-dot" aria-hidden="true" />
                          Watch live
                        </button>
                        <a href="#chapter-origin" className="btn btn-secondary">
                          Unfold game ↓
                        </a>
                      </>
                    ) : (
                      <>
                        <a href="#chapter-origin" className="btn btn-primary">
                          {isFinal ? 'Unfold recap ↓' : 'Preview matchup ↓'}
                        </a>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setDrawerOpen(true)}
                        >
                          {pastGames.length > 0 ? `Past games (${pastGames.length})` : 'Switch game'}
                        </button>
                      </>
                    )}
                    <Link to={`/games/${game.id}`} className="link">
                      Full box score →
                    </Link>
                  </div>

                  <dl className="story-hero-dock mono" aria-label="Game highlights">
                    <div>
                      <dt>LEAD CHANGES</dt>
                      <dd>{story.leadChanges}</dd>
                    </div>
                    <div>
                      <dt>MAX LEAD</dt>
                      <dd>
                        {story.largestLead.margin > 0
                          ? `+${story.largestLead.margin}`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt>3PT MADE</dt>
                      <dd>{story.totalThrees}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </section>

        {/* Infinite stat ticker between the hero and the ball drop (decorative duplicate of hero data) */}
        <div className="story-marquee" aria-hidden="true">
          <div className="story-marquee-track mono">
            {[0, 1].map((dup) => (
              <div key={dup} className="story-marquee-group">
                {story.marqueeItems.map((item, idx) => (
                  <span key={`${dup}-${idx}`} className={idx % 3 === 0 ? 'marquee-accent' : undefined}>
                    {item}
                    <i className="marquee-dot">•</i>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* ====================================================================
            CHAPTER 2: PINNED SCROLL-SCRUBBED BALL DROP -> SWISH -> SCORE FLOW
            ==================================================================== */}
        <section
          id="chapter-origin"
          ref={originTrackRef}
          className="story-origin-track"
          aria-labelledby="origin-heading"
        >
          <div className="origin-flash" aria-hidden="true" />
          <div className="story-origin-sticky">
            <div className="wrap origin-wrap">
              <header className="story-chapter-head story-origin-head">
                <span className="story-eyebrow mono">
                  01 · {isFinal ? 'THE OPENING NOTE' : 'HOW IT STARTED'}
                </span>
                <h2 id="origin-heading" className="story-serif-title">
                  {isFinal ? 'How the night began' : 'How the game unfolded'}
                </h2>
              </header>

              <div className="origin-stage-grid">
                {/* Center: Scroll-scrubbed Architectural Hoop SVG + Swish Flash */}
                <div className="origin-hoop-col">
                  <HoopRevealSvg />
                </div>

                {/* display: contents on desktop; on phones this becomes the overlay that replaces the hoop after the swish */}
                <div className="origin-panel">
                {/* Left: First Basket Editorial Callout — slides in as ball swishes through! */}
                <div className="origin-narrative origin-reveal-left">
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

                {/* Right: Scroll-Drawn Cumulative Score Momentum Chart */}
                <div className="origin-flow-col origin-reveal-right">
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
            CHAPTER 4: PINNED QUARTER-BY-QUARTER SCROLL BREAKDOWN WITH DOTPOP
            ==================================================================== */}
        <section
          ref={quarterTrackRef}
          className="story-quarters-track"
          style={{ '--q-count': Math.max(1, story.quarters.length) } as React.CSSProperties}
          aria-labelledby="quarters-heading"
        >
          <div className="story-quarters-sticky">
            {/* Continuous crimson quarter progress hairline driven by --q-p */}
            <div className="quarters-progress-rail" aria-hidden="true">
              <div className="quarters-progress-fill" />
            </div>

            {/* Colossal ghost quarter numeral watermark drifting gently */}
            <div key={`wm-${activeQuarter.period}`} className="quarters-bg-num" aria-hidden="true">
              {activeQuarter.period}
            </div>

            <div className="wrap quarters-stage-inner">
              <h2 id="quarters-heading" className="sr-only">
                Quarter-by-quarter shot map and scoring breakdown
              </h2>

              <div className="quarters-split">
                {/* Left: Half-court interactive shot & FT map with staggered dotPop */}
                <QuarterShotCourtSvg
                  game={game}
                  roster={roster}
                  shotEvents={activeQuarter.shotEvents}
                  sideFilter={sideFilter}
                  onSideFilter={setSideFilter}
                  animateKey={`${game.id}-q${activeQuarter.period}-${sideFilter}`}
                />

                {/* Right: horizontal track of quarter panels, scrubbed sideways by scroll (--q-pos) */}
                <div className="quarters-viewport">
                  <div
                    className="quarters-slide-track"
                    style={{ '--q-active': activeQuarterIdx } as React.CSSProperties}
                  >
                    {story.quarters.map((q, idx) => (
                      <div
                        key={q.period}
                        className="quarter-story-col quarter-slide"
                        aria-hidden={idx !== activeQuarterIdx}
                        inert={idx !== activeQuarterIdx}
                      >
                        <div className="story-eyebrow mono">
                          {q.ordinal}
                          {isLive && q.period === currentPeriod ? ' · LIVE NOW' : ''}
                        </div>

                        <div className="quarter-giant-score">
                          <span>{q.cumHome}</span>
                          <span className="quarter-score-sep">—</span>
                          <span>{q.cumAway}</span>
                        </div>

                        <div className="quarter-subline mono">
                          SCORE THROUGH {q.label} · FRAME: {game.home_team.name.toUpperCase()}{' '}
                          <strong>{q.homePts}</strong> – <strong>{q.awayPts}</strong>{' '}
                          {game.away_team.name.toUpperCase()}
                        </div>

                        <p className="quarter-narrative">{q.narrative}</p>

                        {q.topScorer && (
                          <div className="quarter-top-chip mono">
                            <span>QUARTER HIGH</span>
                            <strong>
                              #{q.topScorer.player.jersey_number} {q.topScorer.player.name} ·{' '}
                              {q.topScorer.pts} PTS
                            </strong>
                          </div>
                        )}

                        <div className="quarter-splits-strip">
                          <div className="quarter-split-cell">
                            <span className="quarter-split-val">
                              {q.fgm}/{q.fga}
                            </span>
                            <span className="quarter-split-lbl mono">FIELD GOALS</span>
                          </div>
                          <div className="quarter-split-cell">
                            <span className="quarter-split-val">
                              {q.fg3m}/{q.fg3a}
                            </span>
                            <span className="quarter-split-lbl mono">THREES</span>
                          </div>
                          <div className="quarter-split-cell quarter-split-cell--accent">
                            <span className="quarter-split-val">
                              {q.ftm}/{q.fta}
                            </span>
                            <span className="quarter-split-lbl mono">FREE THROWS</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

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
            CHAPTER 5: PINNED SCROLL-CHOREOGRAPHED STANDOUTS STAGE (BAM83 QUOTES)
            Headline commands screen -> fades back -> 3 cards rise staggered -> punchline
            ==================================================================== */}
        <section
          ref={standoutsTrackRef}
          className="story-standouts-track"
          aria-labelledby="standouts-heading"
        >
          <div className="story-standouts-sticky">
            <div className="wrap standouts-stage-wrap">
              <header className="story-chapter-head story-chapter-head--center standouts-hero-head">
                <span className="story-eyebrow mono">03 · ON-COURT IMPACT</span>
                <h2 id="standouts-heading" className="story-serif-title story-serif-title--xl">
                  The ones who{' '}
                  <em>{isLive ? 'are setting the pace.' : isFinal ? 'sealed the night.' : 'lead the floor.'}</em>
                </h2>
              </header>

              <div className="standouts-grid standouts-parallax-grid">
                {story.standouts.map((s, idx) => (
                  <article
                    key={s.player.id}
                    className={`standout-card standout-wave standout-wave--${idx}`}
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

              <div className="standouts-punchline" aria-hidden="true">
                <span className="standouts-punch-sub">
                  {isLive ? 'Every possession logged live courtside.' : 'Every bucket verified from the official log.'}
                </span>
                <span className="standouts-punch-big">
                  {isLive ? 'The clock is still running.' : 'Now inspect the full sheet.'}
                </span>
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
                <span className="story-eyebrow mono">04 · OFFICIAL EVENT LOG</span>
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
            CHAPTER 7: PAST GAMES & SCHEDULE ARCHIVE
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
            CLOSING CURTAIN: INTERSECTION-REVEALED BAM83 LEADERS FINALE
            ==================================================================== */}
        {story.standouts.length > 0 && (
          <section
            ref={finaleRef}
            className={`story-finale${finaleVisible ? ' is-visible' : ''}`}
            aria-label="Game leaders curtain"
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
        </>
      )}
    </AppShell>
  )
}
