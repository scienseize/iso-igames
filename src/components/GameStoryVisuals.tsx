import { memo, type RefObject, useCallback, useMemo, useState } from 'react'
import {
  COURT_SVG_H,
  COURT_SVG_W,
  courtToSvg,
  FIBA_FT_LINE_Y,
  isFieldGoalType,
} from '../data/courtSvg'
import type { FlowPoint } from '../data/gameStory'
import { EVENT_LABELS, formatPeriod } from '../data/rules'
import type { GameEventRow, GameWithTeams, RosterPlayer, Side } from '../data/types'
import { formatGameClock } from '../lib/clock'
import { shotDistance } from '../lib/court'
import { FibaCourtLines } from './FibaHalfCourt'

/* ============================================================================
   1. Scroll hint
   ============================================================================ */
export const ScrollStamp = memo(function ScrollStamp() {
  return (
    <div className="scroll-stamp" aria-hidden="true">
      Keep scrolling ↓
    </div>
  )
})

/* ============================================================================
   2. Scroll-Scrubbed Architectural Backboard, Hoop & Basketball SVG
   ============================================================================ */
export const HoopRevealSvg = memo(function HoopRevealSvg({
  ballRef,
  netRef,
}: {
  ballRef?: RefObject<SVGSVGElement | null>
  netRef?: RefObject<SVGGElement | null>
}) {
  return (
    <div className="hoop-stage">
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
          stroke="rgba(226, 234, 244, 0.3)"
          strokeWidth="2"
        />
        <rect
          x="42"
          y="44"
          width="276"
          height="152"
          rx="4"
          fill="none"
          stroke="rgba(226, 234, 244, 0.12)"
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
          stroke="rgba(226, 234, 244, 0.36)"
          strokeWidth="1.6"
        />
        {/* Rim bracket */}
        <line x1="180" y1="174" x2="180" y2="202" stroke="rgba(226, 234, 244, 0.52)" strokeWidth="3" />

        {/* Back rim half */}
        <ellipse
          cx="180"
          cy="204"
          rx="62"
          ry="7"
          fill="none"
          stroke="rgba(226, 234, 244, 0.35)"
          strokeWidth="2"
        />
      </svg>

      {/* Ball and net/front rim are separate <svg> layers: a transform on an <svg> box is
          GPU-composited, one on an inner <g> repaints the whole drawing every scroll frame. */}
      <svg ref={ballRef} viewBox="0 0 360 340" className="hoop-svg hoop-ball-group" aria-hidden="true">
        <g transform="translate(180 230)">
          <circle cx="0" cy="0" r="32" fill="#ece5d8" stroke="#0f1217" strokeWidth="2" />
          <line x1="-32" y1="0" x2="32" y2="0" stroke="#0f1217" strokeWidth="1.6" />
          <line x1="0" y1="-32" x2="0" y2="32" stroke="#0f1217" strokeWidth="1.6" />
          <path d="M -21 -24 Q -6 0 -21 24" fill="none" stroke="#0f1217" strokeWidth="1.5" />
          <path d="M 21 -24 Q 6 0 21 24" fill="none" stroke="#0f1217" strokeWidth="1.5" />
        </g>
      </svg>

      <svg viewBox="0 0 360 340" className="hoop-svg" aria-hidden="true">
        {/* Net mesh with one-shot swish flare */}
        <g ref={netRef} className="hoop-net-group" stroke="rgba(226, 234, 244, 0.38)" strokeWidth="1.2" fill="none">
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
          stroke="#eef2f6"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
})

/* ============================================================================
   2. Cumulative Score Momentum Flow SVG
   ============================================================================ */
export const MomentumFlowChart = memo(function MomentumFlowChart({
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

  const { homePath, awayPath, lastX, lastAwayY, lastHomeY } = useMemo(() => {
    const xOf = (p: number) => PAD_L + Math.max(0, Math.min(1, p)) * innerW
    const yOf = (score: number) => PAD_T + innerH - (score / yMax) * innerH
    const last = flowPoints[flowPoints.length - 1] ?? { progress: 0, home: 0, away: 0 }
    return {
      homePath: flowPoints
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.progress).toFixed(1)} ${yOf(pt.home).toFixed(1)}`)
        .join(' '),
      awayPath: flowPoints
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.progress).toFixed(1)} ${yOf(pt.away).toFixed(1)}`)
        .join(' '),
      lastX: xOf(last.progress),
      lastAwayY: yOf(last.away),
      lastHomeY: yOf(last.home),
    }
  }, [flowPoints, innerH, innerW, yMax])

  const xOf = (p: number) => PAD_L + Math.max(0, Math.min(1, p)) * innerW
  const yOf = (score: number) => PAD_T + innerH - (score / yMax) * innerH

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
              <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="rgba(226, 234, 244, 0.1)" strokeWidth="1" />
              <text
                x={PAD_L - 8}
                y={y + 3}
                textAnchor="end"
                fill="rgba(226, 234, 244, 0.45)"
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
                  stroke="rgba(226, 234, 244, 0.14)"
                  strokeDasharray="3 4"
                  strokeWidth="1"
                />
              )}
              <text
                x={midX}
                y={H - 8}
                textAnchor="middle"
                fill="rgba(226, 234, 244, 0.5)"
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
              cx={lastX}
              cy={lastAwayY}
              r="4"
              fill={game.away_team.color}
              stroke="#0f1217"
              strokeWidth="1.5"
            />
            <circle
              className="flow-end-dot"
              cx={lastX}
              cy={lastHomeY}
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
})

/* ============================================================================
   3. Exact FIBA Half-Court Shot & Free-Throw Map
   ============================================================================ */
interface PlottedShot {
  event: GameEventRow
  sx: number
  sy: number
  distanceM: number | null
  kind: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' | 'ft_made' | 'ft_miss'
}

export const QuarterShotCourtSvg = memo(function QuarterShotCourtSvg({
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
  const rosterById = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster])
  const periods = useCallback(() => game.rules.periods, [game.rules.periods])
  const describe = useCallback(
    (e: GameEventRow) => {
      const team = e.side === 'home' ? game.home_team : game.away_team
      const player = e.player_id ? rosterById.get(e.player_id) : undefined
      return player ? `#${player.jersey_number} ${player.name} · ${team.name}` : team.name
    },
    [game.away_team, game.home_team, rosterById],
  )
  const outline = useMemo(
    () =>
      sideFilter === 'both'
        ? (e: GameEventRow) => (e.side === 'home' ? game.home_team.color : game.away_team.color)
        : undefined,
    [game.away_team.color, game.home_team.color, sideFilter],
  )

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
        periods={periods}
        describe={describe}
        outline={outline}
        emptyText="No shots logged in this period yet"
        animateKey={animateKey ?? sideFilter}
      />
    </div>
  )
})

/** The court, its shots and the legend. A shot with no recorded location is counted, not drawn. */
export const ShotMap = memo(function ShotMap({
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

          <g key={animateKey} className="shot-marks-layer">
            {plotted.map((s) => {
              const isActive = hoveredId === s.event.id

              if (s.kind === 'ft_made' || s.kind === 'ft_miss') {
                const stroke = s.kind === 'ft_made' ? '#eef2f6' : 'rgba(226, 234, 244, 0.34)'
                return (
                  <g
                    key={s.event.id}
                    className="shot-mark"
                    onMouseEnter={() => setHoveredId(s.event.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => setHoveredId((prev) => (prev === s.event.id ? null : s.event.id))}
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
              const fill = isMade ? (isThree ? '#e11d48' : '#eef2f6') : 'none'
              const stroke = isThree
                ? (isMade && outline?.(s.event)) || '#e11d48'
                : isMade
                  ? outline?.(s.event) ?? '#0f1217'
                  : 'rgba(226, 234, 244, 0.56)'

              return (
                <circle
                  key={s.event.id}
                  className="shot-mark"
                  cx={s.sx}
                  cy={s.sy}
                  r={isActive ? 9 : isMade ? 6.8 : 6.3}
                  fill={fill}
                  stroke={stroke}
                  strokeOpacity={!isMade && isThree ? 0.72 : 1}
                  strokeWidth={isActive ? 2.4 : 1.6}
                  onMouseEnter={() => setHoveredId(s.event.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => setHoveredId((prev) => (prev === s.event.id ? null : s.event.id))}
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
})
