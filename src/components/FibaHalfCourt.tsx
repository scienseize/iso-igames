import { type MouseEvent, useMemo } from 'react'
import {
  buildThreePointArcPath,
  COURT_SVG_H,
  COURT_SVG_PAD,
  COURT_SVG_SCALE,
  COURT_SVG_W,
  type CourtPoint,
  courtToSvg,
  FIBA_BACKBOARD_HALF_W,
  FIBA_BACKBOARD_Y,
  FIBA_FT_CIRCLE_R,
  FIBA_FT_LINE_Y,
  FIBA_PAINT_HALF_W,
  FIBA_RESTRICTED_R,
  FIBA_RIM_R,
  svgToCourt,
} from '../data/courtSvg'
import type { GameEventRow } from '../data/types'
import { BASKET_Y, COURT_WIDTH, HALF_COURT_LENGTH, isThree, shotDistance } from '../lib/court'

/** Reusable to-scale FIBA half-court architectural line group (metres -> SVG). */
export function FibaCourtLines({ highlightZone }: { highlightZone?: '2pt' | '3pt' | null }) {
  const threePath = useMemo(() => buildThreePointArcPath(), [])

  const boundaryW = COURT_WIDTH * COURT_SVG_SCALE
  const boundaryH = HALF_COURT_LENGTH * COURT_SVG_SCALE
  const paintTopLeft = courtToSvg(-FIBA_PAINT_HALF_W, FIBA_FT_LINE_Y)
  const paintW = FIBA_PAINT_HALF_W * 2 * COURT_SVG_SCALE
  const paintH = FIBA_FT_LINE_Y * COURT_SVG_SCALE
  const ftLeft = courtToSvg(-FIBA_FT_CIRCLE_R, FIBA_FT_LINE_Y)
  const ftRight = courtToSvg(FIBA_FT_CIRCLE_R, FIBA_FT_LINE_Y)
  const ftR = FIBA_FT_CIRCLE_R * COURT_SVG_SCALE
  const restrictedLeft = courtToSvg(-FIBA_RESTRICTED_R, BASKET_Y)
  const restrictedRight = courtToSvg(FIBA_RESTRICTED_R, BASKET_Y)
  const restrictedR = FIBA_RESTRICTED_R * COURT_SVG_SCALE
  const bbLeft = courtToSvg(-FIBA_BACKBOARD_HALF_W, FIBA_BACKBOARD_Y)
  const bbRight = courtToSvg(FIBA_BACKBOARD_HALF_W, FIBA_BACKBOARD_Y)
  const basket = courtToSvg(0, BASKET_Y)
  const halfCenterLeft = courtToSvg(-1.8, HALF_COURT_LENGTH)
  const halfCenterRight = courtToSvg(1.8, HALF_COURT_LENGTH)

  const threeStroke =
    highlightZone === '3pt'
      ? 'rgba(244, 63, 94, 0.78)'
      : highlightZone === '2pt'
        ? 'rgba(92, 176, 255, 0.7)'
        : 'rgba(240, 235, 225, 0.3)'

  return (
    <g>
      {/* Court perimeter */}
      <rect
        x={COURT_SVG_PAD}
        y={COURT_SVG_PAD}
        width={boundaryW}
        height={boundaryH}
        fill="none"
        stroke="rgba(240, 235, 225, 0.24)"
        strokeWidth="1.2"
      />

      {/* Baseline */}
      <line
        x1={COURT_SVG_PAD}
        y1={COURT_SVG_PAD + boundaryH}
        x2={COURT_SVG_PAD + boundaryW}
        y2={COURT_SVG_PAD + boundaryH}
        stroke="rgba(240, 235, 225, 0.38)"
        strokeWidth="1.5"
      />

      {/* Half-court center circle arc (top edge) */}
      <path
        d={`M ${halfCenterLeft.sx} ${halfCenterLeft.sy} A ${ftR} ${ftR} 0 0 0 ${halfCenterRight.sx} ${halfCenterRight.sy}`}
        fill="none"
        stroke="rgba(240, 235, 225, 0.18)"
        strokeWidth="1.1"
      />

      {/* Exact FIBA 3-point line (6.6m corners + 6.75m arc) */}
      <path
        d={threePath}
        fill={highlightZone === '2pt' ? 'rgba(92, 176, 255, 0.06)' : 'none'}
        stroke={threeStroke}
        strokeWidth={highlightZone ? 1.8 : 1.3}
      />

      {/* 4.9m x 5.8m FIBA Paint / Key */}
      <rect
        x={paintTopLeft.sx}
        y={paintTopLeft.sy}
        width={paintW}
        height={paintH}
        fill="none"
        stroke="rgba(240, 235, 225, 0.28)"
        strokeWidth="1.2"
      />

      {/* Free-throw circle (solid upper, dashed lower) */}
      <path
        d={`M ${ftLeft.sx} ${ftLeft.sy} A ${ftR} ${ftR} 0 0 1 ${ftRight.sx} ${ftRight.sy}`}
        fill="none"
        stroke="rgba(240, 235, 225, 0.28)"
        strokeWidth="1.2"
      />
      <path
        d={`M ${ftLeft.sx} ${ftLeft.sy} A ${ftR} ${ftR} 0 0 0 ${ftRight.sx} ${ftRight.sy}`}
        fill="none"
        stroke="rgba(240, 235, 225, 0.16)"
        strokeDasharray="4 4"
        strokeWidth="1"
      />

      {/* FIBA lane rebound hash marks (1.75m, 2.6m, 3.45m, 4.3m from baseline) */}
      {[1.75, 2.6, 3.45, 4.3].map((ym) => {
        const l = courtToSvg(-FIBA_PAINT_HALF_W, ym)
        const r = courtToSvg(FIBA_PAINT_HALF_W, ym)
        return (
          <g key={ym} stroke="rgba(240, 235, 225, 0.22)" strokeWidth="1.1">
            <line x1={l.sx - 8} y1={l.sy} x2={l.sx} y2={l.sy} />
            <line x1={r.sx} y1={r.sy} x2={r.sx + 8} y2={r.sy} />
          </g>
        )
      })}

      {/* 1.25m Restricted-area arc */}
      <path
        d={`M ${restrictedLeft.sx} ${restrictedLeft.sy} A ${restrictedR} ${restrictedR} 0 0 1 ${restrictedRight.sx} ${restrictedRight.sy}`}
        fill="none"
        stroke="rgba(240, 235, 225, 0.24)"
        strokeWidth="1.1"
      />

      {/* Backboard + Rim */}
      <line
        x1={bbLeft.sx}
        y1={bbLeft.sy}
        x2={bbRight.sx}
        y2={bbRight.sy}
        stroke="rgba(240, 235, 225, 0.55)"
        strokeWidth="2.2"
      />
      <line
        x1={basket.sx}
        y1={bbLeft.sy}
        x2={basket.sx}
        y2={basket.sy + FIBA_RIM_R * COURT_SVG_SCALE}
        stroke="rgba(240, 235, 225, 0.4)"
        strokeWidth="1.4"
      />
      <circle
        cx={basket.sx}
        cy={basket.sy}
        r={Math.max(6.5, FIBA_RIM_R * COURT_SVG_SCALE)}
        fill="none"
        stroke="rgba(240, 235, 225, 0.55)"
        strokeWidth="1.5"
      />
    </g>
  )
}

/**
 * Interactive FIBA half-court shot location picker for /score/:gameId/:side.
 * Tap anywhere on the court to set exact (shot_x, shot_y) metres classified via isThree().
 */
export function ShotLocationPicker({
  armedPoint,
  pendingType,
  recentShots,
  disabled,
  flipped = false,
  onPickPoint,
  onClearPoint,
  onCommitOutcome,
}: {
  armedPoint: CourtPoint | null
  pendingType: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' | null
  recentShots: GameEventRow[]
  disabled: boolean
  flipped?: boolean
  onPickPoint: (pt: CourtPoint) => void
  onClearPoint: () => void
  onCommitOutcome: (made: boolean) => void
}) {
  const armedIsThree = armedPoint ? isThree(armedPoint.x, armedPoint.y) : false
  const armedDist = armedPoint ? shotDistance(armedPoint.x, armedPoint.y) : null
  const armedSvg = armedPoint ? courtToSvg(armedPoint.x, armedPoint.y) : null

  const highlightZone: '2pt' | '3pt' | null = pendingType
    ? pendingType === 'fg3_made' || pendingType === 'fg3_miss'
      ? '3pt'
      : '2pt'
    : armedPoint
      ? armedIsThree
        ? '3pt'
        : '2pt'
      : null

  const handleSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    if (disabled) return
    const svg = e.currentTarget
    const ctm = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null
    if (ctm && typeof DOMPoint !== 'undefined') {
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
      onPickPoint(svgToCourt(pt.x, flipped ? COURT_SVG_H - pt.y : pt.y))
      return
    }
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const sx = ((e.clientX - rect.left) / rect.width) * COURT_SVG_W
    const rawSy = ((e.clientY - rect.top) / rect.height) * COURT_SVG_H
    onPickPoint(svgToCourt(sx, flipped ? COURT_SVG_H - rawSy : rawSy))
  }

  return (
    <div className={`shot-picker${pendingType ? ' awaiting' : ''}${armedPoint ? ' armed' : ''}`}>
      <div className="shot-picker-head">
        <span className="shot-picker-status mono">
          {pendingType ? (
            <strong className="shot-picker-prompt">
              TAP COURT TO LOG {pendingType.replace('_', ' ').toUpperCase()}
            </strong>
          ) : armedPoint ? (
            <>
              <span className={`shot-zone-badge ${armedIsThree ? 'zone-3' : 'zone-2'}`}>
                {armedIsThree ? '3PT' : '2PT'}
              </span>
              <span>{armedDist !== null ? `${armedDist.toFixed(1)}m` : ''}</span>
              <span className="shot-coord-dim">
                ({armedPoint.x.toFixed(1)}, {armedPoint.y.toFixed(1)})
              </span>
            </>
          ) : (
            <span>TAP COURT FOR SHOT SPOT · AUTO 2PT / 3PT</span>
          )}
        </span>

        {armedPoint && (
          <button type="button" className="shot-clear-btn mono" onClick={onClearPoint}>
            Clear
          </button>
        )}
      </div>

      <div className="shot-picker-canvas">
        <svg
          viewBox={`0 0 ${COURT_SVG_W} ${COURT_SVG_H}`}
          preserveAspectRatio="xMidYMid meet"
          className={`shot-picker-svg${disabled ? ' disabled' : ''}`}
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-label="Interactive FIBA half-court shot location picker"
          onClick={handleSvgClick}
        >
          <g transform={flipped ? `translate(0 ${COURT_SVG_H}) scale(1 -1)` : undefined}>
            <FibaCourtLines highlightZone={highlightZone} />

            {/* Recent team field goals with recorded locations for spatial context */}
            {recentShots.map((ev) => {
              if (ev.shot_x === null || ev.shot_y === null) return null
              const pos = courtToSvg(ev.shot_x, ev.shot_y)
              const made = ev.type === 'fg2_made' || ev.type === 'fg3_made'
              const three = ev.type === 'fg3_made' || ev.type === 'fg3_miss'
              return (
                <circle
                  key={ev.id}
                  cx={pos.sx}
                  cy={pos.sy}
                  r={4.5}
                  fill={made ? (three ? '#e11d48' : '#f0ebe1') : 'none'}
                  stroke={three ? '#e11d48' : '#f0ebe1'}
                  strokeWidth="1.2"
                  opacity="0.45"
                  pointerEvents="none"
                />
              )
            })}

            {/* Armed crosshair */}
            {armedSvg && (
              <g transform={`translate(${armedSvg.sx.toFixed(1)}, ${armedSvg.sy.toFixed(1)})`} pointerEvents="none">
                <circle
                  r="14"
                  fill={armedIsThree ? 'rgba(244, 63, 94, 0.22)' : 'rgba(92, 176, 255, 0.22)'}
                  stroke={armedIsThree ? '#fb7185' : '#5cb0ff'}
                  strokeWidth="1.8"
                />
                <line x1="-9" y1="0" x2="9" y2="0" stroke="#f8fafc" strokeWidth="1.5" />
                <line x1="0" y1="-9" x2="0" y2="9" stroke="#f8fafc" strokeWidth="1.5" />
                <circle r="3" fill={armedIsThree ? '#f43f5e' : '#5cb0ff'} />
              </g>
            )}
          </g>
        </svg>

        {/* Non-shifting Make/Miss commit overlay once a spot is placed */}
        {armedPoint && !pendingType && (
          <div className="shot-picker-commit">
            <button
              type="button"
              className="console-key key-score shot-commit-btn"
              disabled={disabled}
              onClick={() => onCommitOutcome(true)}
            >
              <span className="key-mid">{armedIsThree ? '+3 MAKE' : '+2 MAKE'}</span>
              <span className="key-sub mono">{armedDist !== null ? `${armedDist.toFixed(1)}m` : ''}</span>
            </button>
            <button
              type="button"
              className="console-key key-miss shot-commit-btn"
              disabled={disabled}
              onClick={() => onCommitOutcome(false)}
            >
              <span className="key-mid">{armedIsThree ? '3PT MISS' : '2PT MISS'}</span>
              <span className="key-sub mono">Miss</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
