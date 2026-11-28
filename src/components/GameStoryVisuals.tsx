import { useMemo, useState } from 'react'
import type { FlowPoint } from '../data/gameStory'
import { EVENT_LABELS, formatPeriod } from '../data/rules'
import type { GameEventRow, GameWithTeams, RosterPlayer, Side } from '../data/types'
import { formatGameClock } from '../lib/clock'

/** Deterministic PRNG from an event ID so shot dots stay stable across re-renders. */
function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rand01(seed: number, salt: number): number {
  let x = (seed ^ (salt * 0x9e3779b1)) >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x7feb352d) >>> 0
  x ^= x >>> 15
  x = Math.imul(x, 0x846ca68b) >>> 0
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/* ============================================================================
   1. Rotating Circular Scroll Stamp (Bam83 top-left signature)
   ============================================================================ */
export function ScrollStamp({ label = 'SCROLL TO UNFOLD THE GAME • ' }: { label?: string }) {
  return (
    <div className="scroll-stamp" aria-hidden="true">
      <svg viewBox="0 0 100 100" className="scroll-stamp-ring">
        <defs>
          <path id="stampCircle" d="M 50, 50 m -36, 0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0" />
        </defs>
        <text className="scroll-stamp-text">
          <textPath href="#stampCircle" startOffset="0%">
            {label}
          </textPath>
        </text>
      </svg>
      <span className="scroll-stamp-arrow">↓</span>
    </div>
  )
}

/* ============================================================================
   2. Architectural Backboard, Hoop & Scroll-Linked Basketball SVG
   ============================================================================ */
export function HoopRevealSvg({ progress }: { progress: number }) {
  const clamped = Math.max(0, Math.min(1, progress))
  // Ball descends smoothly through the rim from y=46 to y=208 as scroll advances
  const ballY = 46 + clamped * 162
  const ballScale = 0.88 + Math.sin(clamped * Math.PI) * 0.14
  const netSway = Math.sin(Math.max(0, clamped - 0.45) * Math.PI * 2.2) * 5

  return (
    <svg
      viewBox="0 0 360 320"
      className="hoop-svg"
      role="img"
      aria-label="Stylized basketball hoop and ball dropping through the net"
    >
      {/* Backboard outer frame */}
      <rect
        x="34"
        y="28"
        width="292"
        height="168"
        rx="8"
        fill="none"
        stroke="rgba(240, 235, 225, 0.28)"
        strokeWidth="2"
      />
      <rect
        x="42"
        y="36"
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
        y="94"
        width="104"
        height="72"
        rx="2"
        fill="none"
        stroke="rgba(240, 235, 225, 0.34)"
        strokeWidth="1.6"
      />
      {/* Rim bracket */}
      <line x1="180" y1="166" x2="180" y2="194" stroke="rgba(240, 235, 225, 0.5)" strokeWidth="3" />

      {/* Animated ball (drawn behind front rim once below rim line) */}
      <g transform={`translate(180, ${ballY.toFixed(1)}) scale(${ballScale.toFixed(3)})`}>
        <circle cx="0" cy="0" r="32" fill="#e6dfd1" stroke="#0f1217" strokeWidth="2" />
        <line x1="-32" y1="0" x2="32" y2="0" stroke="#0f1217" strokeWidth="1.6" />
        <line x1="0" y1="-32" x2="0" y2="32" stroke="#0f1217" strokeWidth="1.6" />
        <path d="M -21 -24 Q -6 0 -21 24" fill="none" stroke="#0f1217" strokeWidth="1.5" />
        <path d="M 21 -24 Q 6 0 21 24" fill="none" stroke="#0f1217" strokeWidth="1.5" />
      </g>

      {/* Net mesh */}
      <g stroke="rgba(240, 235, 225, 0.35)" strokeWidth="1.2" fill="none">
        {[-52, -35, -18, 0, 18, 35, 52].map((dx, i) => (
          <path
            key={i}
            d={`M ${180 + dx} 198 Q ${180 + dx * 0.78 + netSway} 252 ${180 + dx * 0.62 + netSway * 0.5} 308`}
          />
        ))}
        {[222, 248, 274, 298].map((y, i) => {
          const half = 50 - i * 5
          return (
            <path
              key={y}
              d={`M ${180 - half + netSway * 0.3} ${y} Q ${180 + netSway} ${y + 6} ${180 + half + netSway * 0.3} ${y}`}
            />
          )
        })}
      </g>

      {/* Rim bar in foreground */}
      <path
        d="M 118 205 L 118 195 L 242 195 L 242 205"
        fill="none"
        stroke="#f0ebe1"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/* ============================================================================
   3. Cumulative Score Momentum Flow SVG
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
        <span className="story-eyebrow">SCORE FLOW</span>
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
        {/* Horizontal score grid */}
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
                fontFamily="JetBrains Mono, monospace"
              >
                {val}
              </text>
            </g>
          )
        })}

        {/* Period vertical guides */}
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
                fontFamily="JetBrains Mono, monospace"
              >
                {formatPeriod(idx + 1, game.rules.periods)}
              </text>
            </g>
          )
        })}

        {/* Team scoring curves */}
        {flowPoints.length > 1 && (
          <>
            <path d={awayPath} fill="none" stroke={game.away_team.color} strokeWidth="2.2" strokeLinejoin="round" />
            <path d={homePath} fill="none" stroke={game.home_team.color} strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx={xOf(last.progress)} cy={yOf(last.away)} r="4" fill={game.away_team.color} stroke="#0f1217" strokeWidth="1.5" />
            <circle cx={xOf(last.progress)} cy={yOf(last.home)} r="4.5" fill={game.home_team.color} stroke="#0f1217" strokeWidth="1.5" />
          </>
        )}
      </svg>
    </div>
  )
}

/* ============================================================================
   4. Bam83-Inspired Architectural Half-Court Shot & Free-Throw Map
   ============================================================================ */
interface PlottedShot {
  event: GameEventRow
  x: number
  y: number
  kind: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' | 'ft_made' | 'ft_miss'
  playerLabel: string
  teamName: string
  teamColor: string
}

export function QuarterShotCourtSvg({
  game,
  roster,
  shotEvents,
  sideFilter,
  onSideFilter,
}: {
  game: GameWithTeams
  roster: RosterPlayer[]
  shotEvents: GameEventRow[]
  sideFilter: 'both' | Side
  onSideFilter: (next: 'both' | Side) => void
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const playerMap = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster])

  const plotted = useMemo<PlottedShot[]>(() => {
    const visible = shotEvents.filter((e) => (sideFilter === 'both' ? true : e.side === sideFilter))
    const ftList = visible.filter((e) => e.type === 'ft_made' || e.type === 'ft_miss')
    const fgList = visible.filter((e) => e.type !== 'ft_made' && e.type !== 'ft_miss')

    const out: PlottedShot[] = []

    // Free throws plotted as crisp `+` tallies in rows inside the FT circle (just like Bam83!)
    const cols = 6
    ftList.forEach((e, idx) => {
      const row = Math.floor(idx / cols)
      const col = idx % cols
      const rowCount = Math.min(cols, ftList.length - row * cols)
      const spacing = 16
      const startX = 220 - ((rowCount - 1) * spacing) / 2
      const x = startX + col * spacing
      const y = 168 + row * 16
      const pl = e.player_id ? playerMap.get(e.player_id) : null
      const team = e.side === 'home' ? game.home_team : game.away_team
      out.push({
        event: e,
        x,
        y,
        kind: e.type as PlottedShot['kind'],
        playerLabel: pl ? `#${pl.jersey_number} ${pl.name}` : team.name,
        teamName: team.name,
        teamColor: team.color,
      })
    })

    // Field goals deterministically placed in authentic basketball zones from event.id
    fgList.forEach((e) => {
      const seed = hashSeed(e.id)
      const r1 = rand01(seed, 1)
      const r2 = rand01(seed, 2)
      const isThree = e.type === 'fg3_made' || e.type === 'fg3_miss'
      // Rim center at (220, 326)
      const rimX = 220
      const rimY = 326
      let x = rimX
      let y = rimY

      if (isThree) {
        // Beyond 3PT arc: radius 172..196, angle from -172deg to -8deg (upper arc & corners)
        const angleDeg = -170 + r1 * 160
        const rad = (angleDeg * Math.PI) / 180
        const dist = 172 + r2 * 24
        x = Math.max(26, Math.min(414, rimX + Math.cos(rad) * dist))
        y = Math.max(48, Math.min(344, rimY + Math.sin(rad) * dist))
      } else {
        // 2PT: 55% in the paint / rim area, 45% midrange elbows & baseline
        if (r1 < 0.55) {
          const angleDeg = -165 + rand01(seed, 3) * 150
          const rad = (angleDeg * Math.PI) / 180
          const dist = 16 + r2 * 56
          x = rimX + Math.cos(rad) * dist
          y = Math.min(340, rimY + Math.sin(rad) * dist)
        } else {
          const angleDeg = -168 + rand01(seed, 4) * 156
          const rad = (angleDeg * Math.PI) / 180
          const dist = 84 + r2 * 58
          x = rimX + Math.cos(rad) * dist
          y = Math.min(340, rimY + Math.sin(rad) * dist)
        }
      }

      const pl = e.player_id ? playerMap.get(e.player_id) : null
      const team = e.side === 'home' ? game.home_team : game.away_team
      out.push({
        event: e,
        x,
        y,
        kind: e.type as PlottedShot['kind'],
        playerLabel: pl ? `#${pl.jersey_number} ${pl.name}` : team.name,
        teamName: team.name,
        teamColor: team.color,
      })
    })

    return out
  }, [shotEvents, sideFilter, playerMap, game.home_team, game.away_team])

  const hovered = plotted.find((p) => p.event.id === hoveredId) ?? null

  return (
    <div className="court-stage">
      <div className="court-filter-row">
        <span className="story-eyebrow">HALF-COURT SHOT MAP</span>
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

      <div className="court-frame">
        <svg viewBox="0 0 440 380" className="court-svg" role="img" aria-label="Quarter shot chart">
          {/* Outer court boundary */}
          <rect
            x="16"
            y="16"
            width="408"
            height="348"
            fill="none"
            stroke="rgba(240, 235, 225, 0.22)"
            strokeWidth="1.2"
          />

          {/* Baseline */}
          <line x1="16" y1="364" x2="424" y2="364" stroke="rgba(240, 235, 225, 0.34)" strokeWidth="1.4" />

          {/* 3-point line (corners + arc) */}
          <path
            d="M 52 364 L 52 290 A 170 170 0 0 1 388 290 L 388 364"
            fill="none"
            stroke="rgba(240, 235, 225, 0.28)"
            strokeWidth="1.2"
          />

          {/* Key / Paint */}
          <rect
            x="156"
            y="196"
            width="128"
            height="168"
            fill="none"
            stroke="rgba(240, 235, 225, 0.26)"
            strokeWidth="1.2"
          />

          {/* Free throw circle (solid upper, dashed lower) */}
          <path
            d="M 164 196 A 56 56 0 0 1 276 196"
            fill="none"
            stroke="rgba(240, 235, 225, 0.26)"
            strokeWidth="1.2"
          />
          <path
            d="M 164 196 A 56 56 0 0 0 276 196"
            fill="none"
            stroke="rgba(240, 235, 225, 0.16)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {/* Lane hash marks */}
          {[242, 272, 302].map((y) => (
            <g key={y} stroke="rgba(240, 235, 225, 0.22)" strokeWidth="1.1">
              <line x1="146" y1={y} x2="156" y2={y} />
              <line x1="284" y1={y} x2="294" y2={y} />
            </g>
          ))}

          {/* Restricted area arc + backboard + rim */}
          <path
            d="M 192 332 A 28 28 0 0 1 248 332"
            fill="none"
            stroke="rgba(240, 235, 225, 0.24)"
            strokeWidth="1.1"
          />
          <line x1="196" y1="342" x2="244" y2="342" stroke="rgba(240, 235, 225, 0.48)" strokeWidth="2" />
          <circle cx="220" cy="326" r="8" fill="none" stroke="rgba(240, 235, 225, 0.45)" strokeWidth="1.4" />

          {/* Plotted shots */}
          {plotted.map((s) => {
            const isActive = hoveredId === s.event.id
            if (s.kind === 'ft_made' || s.kind === 'ft_miss') {
              const stroke = s.kind === 'ft_made' ? '#f0ebe1' : 'rgba(240, 235, 225, 0.34)'
              return (
                <g
                  key={s.event.id}
                  className="shot-mark"
                  transform={`translate(${s.x.toFixed(1)}, ${s.y.toFixed(1)})`}
                  onMouseEnter={() => setHoveredId(s.event.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <circle r="9" fill="transparent" />
                  <line x1="-5" y1="0" x2="5" y2="0" stroke={stroke} strokeWidth={isActive ? 2.6 : 1.8} />
                  <line x1="0" y1="-5" x2="0" y2="5" stroke={stroke} strokeWidth={isActive ? 2.6 : 1.8} />
                </g>
              )
            }

            if (s.kind === 'fg3_made') {
              return (
                <circle
                  key={s.event.id}
                  className="shot-mark"
                  cx={s.x}
                  cy={s.y}
                  r={isActive ? 8.5 : 6.5}
                  fill="#e11d48"
                  stroke={sideFilter === 'both' ? s.teamColor : '#f0ebe1'}
                  strokeWidth={isActive ? 2.2 : 1.4}
                  onMouseEnter={() => setHoveredId(s.event.id)}
                  onMouseLeave={() => setHoveredId(null)}
                />
              )
            }

            if (s.kind === 'fg3_miss') {
              return (
                <circle
                  key={s.event.id}
                  className="shot-mark"
                  cx={s.x}
                  cy={s.y}
                  r={isActive ? 8 : 6.2}
                  fill="none"
                  stroke="#e11d48"
                  strokeOpacity="0.65"
                  strokeWidth={isActive ? 2.2 : 1.4}
                  onMouseEnter={() => setHoveredId(s.event.id)}
                  onMouseLeave={() => setHoveredId(null)}
                />
              )
            }

            if (s.kind === 'fg2_made') {
              return (
                <circle
                  key={s.event.id}
                  className="shot-mark"
                  cx={s.x}
                  cy={s.y}
                  r={isActive ? 8.5 : 6.2}
                  fill="#f0ebe1"
                  stroke={sideFilter === 'both' ? s.teamColor : '#0f1217'}
                  strokeWidth={isActive ? 2.2 : 1.4}
                  onMouseEnter={() => setHoveredId(s.event.id)}
                  onMouseLeave={() => setHoveredId(null)}
                />
              )
            }

            // fg2_miss
            return (
              <circle
                key={s.event.id}
                className="shot-mark"
                cx={s.x}
                cy={s.y}
                r={isActive ? 8 : 6}
                fill="none"
                stroke="rgba(240, 235, 225, 0.52)"
                strokeWidth={isActive ? 2 : 1.3}
                onMouseEnter={() => setHoveredId(s.event.id)}
                onMouseLeave={() => setHoveredId(null)}
              />
            )
          })}
        </svg>

        <div className="court-hover-readout mono" aria-live="polite">
          {hovered ? (
            <>
              <span>{formatGameClock(hovered.event.clock_ms)}</span>
              <strong>{EVENT_LABELS[hovered.event.type].short}</strong>
              <span>
                {hovered.playerLabel} · {hovered.teamName}
              </span>
            </>
          ) : (
            <span className="court-hover-idle">
              {plotted.length > 0
                ? `${plotted.length} plotted shots · Hover any marker for play details`
                : 'No shots logged in this period yet'}
            </span>
          )}
        </div>
      </div>

      <div className="court-legend mono" aria-label="Shot map legend">
        <span>
          <i className="leg-dot leg-fg-made" /> 2PT MADE
        </span>
        <span>
          <i className="leg-dot leg-fg-miss" /> 2PT MISS
        </span>
        <span>
          <i className="leg-dot leg-3p-made" /> 3PT MADE
        </span>
        <span>
          <i className="leg-dot leg-3p-miss" /> 3PT MISS
        </span>
        <span>+ FT MADE</span>
        <span style={{ opacity: 0.55 }}>+ FT MISS</span>
      </div>
    </div>
  )
}
