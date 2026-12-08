import { useEffect, useMemo, useState } from 'react'
import {
  COURT_SVG_H,
  COURT_SVG_W,
  courtToSvg,
  FIBA_FT_LINE_Y,
  isFieldGoalType,
} from '../data/courtSvg'
import type { FlowPoint, QuarterSummary } from '../data/gameStory'
import { EVENT_LABELS, formatPeriod } from '../data/rules'
import type { GameEventRow, GameWithTeams, RosterPlayer, Side } from '../data/types'
import { formatGameClock } from '../lib/clock'
import { shotDistance } from '../lib/court'
import { FibaCourtLines } from './FibaHalfCourt'

/* ============================================================================
   0. Frame-0 Quarter-Progression Intro Curtain (mounts immediately, skippable)
   ============================================================================ */
export function StoryIntroCurtain({
  ready,
  quarters,
  isLive,
  isFinal,
  homeName,
  awayName,
  onRevealStart,
  onDone,
}: {
  ready: boolean
  quarters: QuarterSummary[]
  isLive: boolean
  isFinal: boolean
  homeName: string
  awayName: string
  onRevealStart?: () => void
  onDone: () => void
}) {
  const steps = useMemo(() => {
    if (!ready) {
      return [{ label: 'iACADEMY · Organized by ISO', score: 'iGames' }]
    }
    const list = quarters.map((q, idx) => {
      const isLast = idx === quarters.length - 1
      const label =
        isLast && isFinal
          ? 'Final'
          : isLast && isLive
            ? `${q.label} · Live now`
            : q.ordinal
      const score = `${q.cumHome}–${q.cumAway}`
      return { label, score }
    })
    return list.length > 0 ? list : [{ label: 'iGames', score: 'Tip-off' }]
  }, [ready, quarters, isLive, isFinal])

  const [stepIdx, setStepIdx] = useState(0)
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    if (!ready) return
    const stepMs = Math.max(240, Math.min(340, Math.round(1020 / Math.max(1, steps.length))))
    const timers: number[] = []

    for (let i = 1; i < steps.length; i++) {
      timers.push(window.setTimeout(() => setStepIdx(i), i * stepMs))
    }
    const exitAt = steps.length * stepMs + 240
    timers.push(
      window.setTimeout(() => {
        setExiting(true)
        onRevealStart?.()
      }, exitAt),
    )
    timers.push(window.setTimeout(() => onDone(), exitAt + 480))

    return () => {
      timers.forEach((id) => window.clearTimeout(id))
    }
  }, [ready, steps.length, onDone, onRevealStart])

  const current = steps[Math.min(stepIdx, steps.length - 1)]

  return (
    <div
      className={`story-curtain${exiting ? ' exiting' : ''}`}
      role="status"
      aria-label="Opening game progression"
      onClick={() => {
        onRevealStart?.()
        onDone()
      }}
    >
      <div className="story-curtain-meta mono">
        {ready && homeName && awayName
          ? `${homeName} vs ${awayName}`
          : 'Intramural basketball'}
      </div>
      <div key={`${ready ? 'r' : 'w'}-${stepIdx}`} className="story-curtain-step">
        <span className="story-curtain-label mono">{current.label}</span>
        <span className="story-curtain-num">{current.score}</span>
      </div>
      <button
        type="button"
        className="story-curtain-skip mono"
        onClick={(e) => {
          e.stopPropagation()
          onRevealStart?.()
          onDone()
        }}
      >
        Skip intro
      </button>
    </div>
  )
}

/* ============================================================================
   1. Scroll hint
   ============================================================================ */
export function ScrollStamp() {
  return (
    <div className="scroll-stamp" aria-hidden="true">
      Keep scrolling ↓
    </div>
  )
}

/* ============================================================================
   2. Scroll-Scrubbed Architectural Backboard, Hoop & Basketball SVG
      Driven purely by CSS custom property --hoop-p (0..1) on parent ref!
   ============================================================================ */
export function HoopRevealSvg() {
  return (
    <div className="hoop-stage">
      {/* Swish ring triggered via CSS when --swish flips to 1 */}
      <div className="hoop-swish-flash" aria-hidden="true" />

      <svg
        viewBox="0 0 360 340"
        className="hoop-svg"
        role="img"
        aria-label="Stylized basketball hoop and ball dropping through the net as you scroll"
      >
        {/* Backboard outer & inner frame */}
        <rect
          x="34"
          y="36"
          width="292"
          height="168"
          rx="8"
          fill="none"
          stroke="rgba(240, 235, 225, 0.3)"
          strokeWidth="2"
        />
        <rect
          x="42"
          y="44"
          width="276"
          height="152"
          rx="4"
          fill="none"
          stroke="rgba(240, 235, 225, 0.12)"
          strokeWidth="1"
        />
        {/* Shooter's square */}
        <rect
          x="128"
          y="102"
          width="104"
          height="72"
          rx="2"
          fill="none"
          stroke="rgba(240, 235, 225, 0.36)"
          strokeWidth="1.6"
        />
        {/* Rim bracket */}
        <line x1="180" y1="174" x2="180" y2="202" stroke="rgba(240, 235, 225, 0.52)" strokeWidth="3" />

        {/* Back rim half */}
        <ellipse
          cx="180"
          cy="204"
          rx="62"
          ry="7"
          fill="none"
          stroke="rgba(240, 235, 225, 0.35)"
          strokeWidth="2"
        />

        {/* Scroll-driven basketball (zero React re-renders — pure GPU CSS vars!) */}
        <g className="hoop-ball-group">
          <circle cx="0" cy="0" r="32" fill="#ece5d8" stroke="#0f1217" strokeWidth="2" />
          <line x1="-32" y1="0" x2="32" y2="0" stroke="#0f1217" strokeWidth="1.6" />
          <line x1="0" y1="-32" x2="0" y2="32" stroke="#0f1217" strokeWidth="1.6" />
          <path d="M -21 -24 Q -6 0 -21 24" fill="none" stroke="#0f1217" strokeWidth="1.5" />
          <path d="M 21 -24 Q 6 0 21 24" fill="none" stroke="#0f1217" strokeWidth="1.5" />
        </g>

        {/* Net mesh with scroll-triggered swish flare */}
        <g className="hoop-net-group" stroke="rgba(240, 235, 225, 0.38)" strokeWidth="1.2" fill="none">
          {[-52, -35, -18, 0, 18, 35, 52].map((dx, i) => (
            <path
              key={i}
              d={`M ${180 + dx} 206 Q ${180 + dx * 0.78} 260 ${180 + dx * 0.62} 316`}
            />
          ))}
          {[230, 256, 282, 306].map((y, i) => {
            const half = 50 - i * 5
            return (
              <path
                key={y}
                d={`M ${180 - half} ${y} Q 180 ${y + 6} ${180 + half} ${y}`}
              />
            )
          })}
        </g>

        {/* Foreground rim bar */}
        <path
          d="M 118 213 L 118 203 L 242 203 L 242 213"
          fill="none"
          stroke="#f0ebe1"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}

/* ============================================================================
   3. Scroll-Drawn Cumulative Score Momentum Flow SVG (pathLength="1")
   ============================================================================ */
export function MomentumFlowChart({
  game,
  flowPoints,
  periodsCount,
}: {
  game: GameWithTeams
  flowPoints: FlowPoint[]
  periodsCount: number
}) {
  const W = 520
  const H = 220
  const PAD_L = 36
  const PAD_R = 20
  const PAD_T = 18
  const PAD_B = 28

  const innerW = W - PAD_L - PAD_R
  const innerH = H - PAD_T - PAD_B
  const maxScore = Math.max(10, game.home_points, game.away_points)
  const yMax = Math.ceil(maxScore / 10) * 10

  const xOf = (p: number) => PAD_L + Math.max(0, Math.min(1, p)) * innerW
  const yOf = (score: number) => PAD_T + innerH - (score / yMax) * innerH

  const homePath = flowPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.progress).toFixed(1)} ${yOf(pt.home).toFixed(1)}`)
    .join(' ')
  const awayPath = flowPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.progress).toFixed(1)} ${yOf(pt.away).toFixed(1)}`)
    .join(' ')

  const last = flowPoints[flowPoints.length - 1] ?? { progress: 0, home: 0, away: 0 }

  return (
    <div className="momentum-card">
      <div className="momentum-head">
        <span className="story-eyebrow">Score flow</span>
        <div className="momentum-legend mono">
          <span>
            <i className="momentum-swatch" style={{ backgroundColor: game.home_team.color }} />
            {game.home_team.name} {game.home_points}
          </span>
          <span>
            <i className="momentum-swatch" style={{ backgroundColor: game.away_team.color }} />
            {game.away_team.name} {game.away_points}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="momentum-svg" role="img" aria-label="Game score progression chart">
        {[0, 0.5, 1].map((t) => {
          const val = Math.round(yMax * t)
          const y = yOf(val)
          return (
            <g key={t}>
              <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="rgba(240, 235, 225, 0.1)" strokeWidth="1" />
              <text
                x={PAD_L - 8}
                y={y + 3}
                textAnchor="end"
                fill="rgba(240, 235, 225, 0.45)"
                fontSize="10"
              >
                {val}
              </text>
            </g>
          )
        })}

        {Array.from({ length: Math.max(periodsCount, 1) }, (_, idx) => {
          const x = xOf(idx / Math.max(periodsCount, 1))
          const midX = xOf((idx + 0.5) / Math.max(periodsCount, 1))
          return (
            <g key={idx}>
              {idx > 0 && (
                <line
                  x1={x}
                  y1={PAD_T}
                  x2={x}
                  y2={H - PAD_B}
                  stroke="rgba(240, 235, 225, 0.14)"
                  strokeDasharray="3 4"
                  strokeWidth="1"
                />
              )}
              <text
                x={midX}
                y={H - 8}
                textAnchor="middle"
                fill="rgba(240, 235, 225, 0.5)"
                fontSize="10"
              >
                {formatPeriod(idx + 1, game.rules.periods)}
              </text>
            </g>
          )
        })}

        {flowPoints.length > 1 && (
          <>
            <path
              d={awayPath}
              pathLength={1}
              className="flow-curve flow-curve--away"
              fill="none"
              stroke={game.away_team.color}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path
              d={homePath}
              pathLength={1}
              className="flow-curve flow-curve--home"
              fill="none"
              stroke={game.home_team.color}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <circle
              className="flow-end-dot"
              cx={xOf(last.progress)}
              cy={yOf(last.away)}
              r="4"
              fill={game.away_team.color}
              stroke="#0f1217"
              strokeWidth="1.5"
            />
            <circle
              className="flow-end-dot"
              cx={xOf(last.progress)}
              cy={yOf(last.home)}
              r="4.5"
              fill={game.home_team.color}
              stroke="#0f1217"
              strokeWidth="1.5"
            />
          </>
        )}
      </svg>
    </div>
  )
}

/* ============================================================================
   4. Exact FIBA Half-Court Shot & Free-Throw Map with Staggered dotPop Entrance
   ============================================================================ */
interface PlottedShot {
  event: GameEventRow
  sx: number
  sy: number
  distanceM: number | null
  kind: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' | 'ft_made' | 'ft_miss'
}

export function QuarterShotCourtSvg({
  game,
  roster,
  shotEvents,
  sideFilter,
  onSideFilter,
  title,
  animateKey,
}: {
  game: GameWithTeams
  roster: RosterPlayer[]
  shotEvents: GameEventRow[]
  sideFilter: 'both' | Side
  onSideFilter: (next: 'both' | Side) => void
  title?: string
  animateKey?: string | number
}) {
  const shots = useMemo(
    () => (sideFilter === 'both' ? shotEvents : shotEvents.filter((e) => e.side === sideFilter)),
    [shotEvents, sideFilter],
  )
  const teamOf = (e: GameEventRow) => (e.side === 'home' ? game.home_team : game.away_team)

  return (
    <div className="court-stage">
      <div className="court-filter-row">
        {title && <span className="story-eyebrow">{title}</span>}
        <div className="court-pills" role="group" aria-label="Filter shot map by team">
          <button
            type="button"
            className={`court-pill${sideFilter === 'both' ? ' active' : ''}`}
            onClick={() => onSideFilter('both')}
          >
            Both
          </button>
          <button
            type="button"
            className={`court-pill${sideFilter === 'home' ? ' active' : ''}`}
            onClick={() => onSideFilter('home')}
          >
            <i className="momentum-swatch" style={{ backgroundColor: game.home_team.color }} />
            {game.home_team.name}
          </button>
          <button
            type="button"
            className={`court-pill${sideFilter === 'away' ? ' active' : ''}`}
            onClick={() => onSideFilter('away')}
          >
            <i className="momentum-swatch" style={{ backgroundColor: game.away_team.color }} />
            {game.away_team.name}
          </button>
        </div>
      </div>

      <ShotMap
        shots={shots}
        periods={() => game.rules.periods}
        describe={(e) => {
          const player = roster.find((p) => p.id === e.player_id)
          return player ? `#${player.jersey_number} ${player.name} · ${teamOf(e).name}` : teamOf(e).name
        }}
        outline={sideFilter === 'both' ? (e) => teamOf(e).color : undefined}
        emptyText="No shots logged in this period yet"
        animateKey={animateKey ?? sideFilter}
      />
    </div>
  )
}

/** The court, its shots and the legend. A shot with no recorded location is counted, not drawn. */
export function ShotMap({
  shots,
  periods,
  describe,
  outline,
  emptyText,
  animateKey,
}: {
  shots: GameEventRow[]
  /** Regulation periods in the shot's game, to label overtime. */
  periods: (e: GameEventRow) => number
  describe: (e: GameEventRow) => string
  /** Ring color for made shots, when two teams share the map. */
  outline?: (e: GameEventRow) => string
  emptyText: string
  animateKey?: string | number
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const plotted = useMemo<PlottedShot[]>(() => {
    const ftList = shots.filter((e) => e.type === 'ft_made' || e.type === 'ft_miss')
    const out: PlottedShot[] = []

    const cols = 6
    const ftCenter = courtToSvg(0, FIBA_FT_LINE_Y + 0.85)
    ftList.forEach((e, idx) => {
      const row = Math.floor(idx / cols)
      const col = idx % cols
      const rowCount = Math.min(cols, ftList.length - row * cols)
      const spacing = 16
      const startX = ftCenter.sx - ((rowCount - 1) * spacing) / 2
      out.push({
        event: e,
        sx: startX + col * spacing,
        sy: ftCenter.sy - row * 15,
        distanceM: null,
        kind: e.type as PlottedShot['kind'],
      })
    })

    shots.forEach((e) => {
      if (!isFieldGoalType(e.type) || e.shot_x === null || e.shot_y === null) return
      out.push({
        event: e,
        ...courtToSvg(e.shot_x, e.shot_y),
        distanceM: shotDistance(e.shot_x, e.shot_y),
        kind: e.type,
      })
    })

    return out
  }, [shots])

  const hovered = plotted.find((p) => p.event.id === hoveredId) ?? null
  const unplaced = shots.length - plotted.length

  return (
    <>
      <div className="court-frame">
        <svg viewBox={`0 0 ${COURT_SVG_W} ${COURT_SVG_H}`} className="court-svg" role="img" aria-label="FIBA half-court shot chart">
          <FibaCourtLines />

          <g key={animateKey}>
            {plotted.map((s, idx) => {
              const isActive = hoveredId === s.event.id
              const popDelay = `${Math.min(idx, 24) * 34}ms`

              if (s.kind === 'ft_made' || s.kind === 'ft_miss') {
                const stroke = s.kind === 'ft_made' ? '#f0ebe1' : 'rgba(240, 235, 225, 0.34)'
                return (
                  <g
                    key={s.event.id}
                    className="shot-mark shot-dot-pop"
                    style={{
                      transformOrigin: `${s.sx.toFixed(1)}px ${s.sy.toFixed(1)}px`,
                      animationDelay: popDelay,
                    }}
                    onMouseEnter={() => setHoveredId(s.event.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  >
                    <g transform={`translate(${s.sx.toFixed(1)}, ${s.sy.toFixed(1)})`}>
                      <circle r="9" fill="transparent" />
                      <line x1="-5" y1="0" x2="5" y2="0" stroke={stroke} strokeWidth={isActive ? 2.6 : 1.8} />
                      <line x1="0" y1="-5" x2="0" y2="5" stroke={stroke} strokeWidth={isActive ? 2.6 : 1.8} />
                    </g>
                  </g>
                )
              }

              const isThree = s.kind === 'fg3_made' || s.kind === 'fg3_miss'
              const isMade = s.kind === 'fg2_made' || s.kind === 'fg3_made'
              const fill = isMade ? (isThree ? '#e11d48' : '#f0ebe1') : 'none'
              const stroke = isThree
                ? (isMade && outline?.(s.event)) || '#e11d48'
                : isMade
                  ? outline?.(s.event) ?? '#0f1217'
                  : 'rgba(240, 235, 225, 0.56)'

              return (
                <circle
                  key={s.event.id}
                  className="shot-mark shot-dot-pop"
                  cx={s.sx}
                  cy={s.sy}
                  r={isActive ? 9 : isMade ? 6.8 : 6.3}
                  fill={fill}
                  stroke={stroke}
                  strokeOpacity={!isMade && isThree ? 0.72 : 1}
                  strokeWidth={isActive ? 2.4 : 1.6}
                  style={{
                    transformOrigin: `${s.sx.toFixed(1)}px ${s.sy.toFixed(1)}px`,
                    animationDelay: popDelay,
                  }}
                  onMouseEnter={() => setHoveredId(s.event.id)}
                  onMouseLeave={() => setHoveredId(null)}
                />
              )
            })}
          </g>
        </svg>

        <div className="court-hover-readout mono" aria-live="polite">
          {hovered ? (
            <>
              <span>
                {formatPeriod(hovered.event.period, periods(hovered.event))} {formatGameClock(hovered.event.clock_ms)}
              </span>
              <strong>{EVENT_LABELS[hovered.event.type].short}</strong>
              <span>{describe(hovered.event)}</span>
              {hovered.distanceM !== null && (
                <span style={{ color: 'var(--p-accent-text)' }}>{hovered.distanceM.toFixed(1)}m</span>
              )}
            </>
          ) : (
            <span className="court-hover-idle">
              {[
                plotted.length > 0 && `${plotted.length} ${plotted.length === 1 ? 'shot' : 'shots'} · Hover a marker for the play`,
                unplaced > 0 && `${unplaced} not shown, no location recorded`,
              ]
                .filter(Boolean)
                .join(' · ') || emptyText}
            </span>
          )}
        </div>
      </div>

      <div className="court-legend mono" aria-label="Shot map legend">
        <span>
          <i className="leg-dot leg-fg-made" /> 2PT made
        </span>
        <span>
          <i className="leg-dot leg-fg-miss" /> 2PT missed
        </span>
        <span>
          <i className="leg-dot leg-3p-made" /> 3PT made
        </span>
        <span>
          <i className="leg-dot leg-3p-miss" /> 3PT missed
        </span>
        {shots.some((e) => !isFieldGoalType(e.type)) && (
          <>
            <span>+ FT made</span>
            <span style={{ opacity: 0.55 }}>+ FT missed</span>
          </>
        )}
      </div>
    </>
  )
}
