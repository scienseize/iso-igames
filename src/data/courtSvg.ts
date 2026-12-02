import {
  BASKET_Y,
  COURT_WIDTH,
  HALF_COURT_LENGTH,
  isThree,
  THREE_CORNER_X,
  THREE_CORNER_Y,
  THREE_RADIUS,
} from '../lib/court'
import type { EventType, Side } from '../lib/stats'

export const COURT_SVG_SCALE = 30
export const COURT_SVG_PAD = 15
export const COURT_SVG_W = COURT_WIDTH * COURT_SVG_SCALE + COURT_SVG_PAD * 2 // 480
export const COURT_SVG_H = HALF_COURT_LENGTH * COURT_SVG_SCALE + COURT_SVG_PAD * 2 // 450

export const FIBA_PAINT_HALF_W = 2.45 // 4.9m wide FIBA key
export const FIBA_FT_LINE_Y = 5.8
export const FIBA_FT_CIRCLE_R = 1.8
export const FIBA_RESTRICTED_R = 1.25
export const FIBA_BACKBOARD_Y = 1.2
export const FIBA_BACKBOARD_HALF_W = 0.9
export const FIBA_RIM_R = 0.225

export type CourtPoint = { x: number; y: number }

/**
 * Place a recorded shot (half-court metres: x across, 0 = basket centre; y from the
 * baseline) on a full landscape court: X along the 28 m length from the home baseline,
 * Y across the 15 m width. Home attacks the left basket, away the right one.
 */
export function shotOnFullCourt(side: Side, x: number, y: number): { X: number; Y: number } {
  const length = HALF_COURT_LENGTH * 2
  const midY = COURT_WIDTH / 2
  return side === 'home' ? { X: y, Y: midY - x } : { X: length - y, Y: midY + x }
}

export function isFieldGoalType(type: EventType): type is 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss' {
  return type === 'fg2_made' || type === 'fg2_miss' || type === 'fg3_made' || type === 'fg3_miss'
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

/** Convert FIBA court metres (x: -7.5..7.5, y: 0..14 from baseline) to SVG viewBox coords. */
export function courtToSvg(x: number, y: number): { sx: number; sy: number } {
  return {
    sx: COURT_SVG_PAD + (x + COURT_WIDTH / 2) * COURT_SVG_SCALE,
    sy: COURT_SVG_PAD + (HALF_COURT_LENGTH - y) * COURT_SVG_SCALE,
  }
}

/** Convert SVG viewBox coords back into clamped FIBA metres matching SQL shot_location_shape. */
export function svgToCourt(sx: number, sy: number): CourtPoint {
  const halfW = COURT_WIDTH / 2
  const rawX = (sx - COURT_SVG_PAD) / COURT_SVG_SCALE - halfW
  const rawY = HALF_COURT_LENGTH - (sy - COURT_SVG_PAD) / COURT_SVG_SCALE
  return {
    x: round2(clamp(rawX, -halfW, halfW)),
    y: round2(clamp(rawY, 0, HALF_COURT_LENGTH)),
  }
}

/** Exact SVG path for the FIBA 3-point line (6.6m corner straights + 6.75m arc). */
export function buildThreePointArcPath(): string {
  const leftBase = courtToSvg(-THREE_CORNER_X, 0)
  const leftCorner = courtToSvg(-THREE_CORNER_X, THREE_CORNER_Y)
  const rightCorner = courtToSvg(THREE_CORNER_X, THREE_CORNER_Y)
  const rightBase = courtToSvg(THREE_CORNER_X, 0)
  const r = THREE_RADIUS * COURT_SVG_SCALE
  return [
    `M ${leftBase.sx.toFixed(2)} ${leftBase.sy.toFixed(2)}`,
    `L ${leftCorner.sx.toFixed(2)} ${leftCorner.sy.toFixed(2)}`,
    `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${rightCorner.sx.toFixed(2)} ${rightCorner.sy.toFixed(2)}`,
    `L ${rightBase.sx.toFixed(2)} ${rightBase.sy.toFixed(2)}`,
  ].join(' ')
}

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

/**
 * Deterministic FIBA-accurate shot coordinates in metres for seed data or legacy
 * location-less events. Strictly satisfies isThree(x, y) === is3pt and court bounds.
 */
export function generateFibaShotCoords(
  seedKey: string,
  type: 'fg2_made' | 'fg2_miss' | 'fg3_made' | 'fg3_miss',
): CourtPoint {
  const seed = hashSeed(seedKey)
  const r1 = rand01(seed, 1)
  const r2 = rand01(seed, 2)
  const wantThree = type === 'fg3_made' || type === 'fg3_miss'
  const halfW = COURT_WIDTH / 2

  if (wantThree) {
    // 22% corner threes (|x| > 6.6m, y <= 2.9m), 78% wing & top-of-arc threes (dist 7.0..8.1m)
    if (r1 < 0.22) {
      const sideSign = rand01(seed, 3) < 0.5 ? -1 : 1
      const x = sideSign * (THREE_CORNER_X + 0.25 + r2 * 0.45)
      const y = 0.75 + rand01(seed, 4) * 1.9
      return { x: round2(clamp(x, -halfW + 0.15, halfW - 0.15)), y: round2(y) }
    }
    const angleDeg = 20 + rand01(seed, 5) * 140 // 20..160 deg above basket
    const rad = (angleDeg * Math.PI) / 180
    const dist = THREE_RADIUS + 0.35 + r2 * 1.15
    const x = Math.cos(rad) * dist
    const y = BASKET_Y + Math.sin(rad) * dist
    const pt = {
      x: round2(clamp(x, -halfW + 0.2, halfW - 0.2)),
      y: round2(clamp(y, THREE_CORNER_Y + 0.2, HALF_COURT_LENGTH - 1.2)),
    }
    return isThree(pt.x, pt.y) ? pt : { x: 0, y: round2(BASKET_Y + THREE_RADIUS + 0.5) }
  }

  // 2PT: 58% rim/paint (dist 0.35..2.6m), 42% midrange elbows & baseline (dist 3.0..5.7m)
  if (r1 < 0.58) {
    const angleDeg = 10 + rand01(seed, 6) * 160
    const rad = (angleDeg * Math.PI) / 180
    const dist = 0.4 + r2 * 2.2
    const x = Math.cos(rad) * dist
    const y = Math.max(0.7, BASKET_Y + Math.sin(rad) * dist)
    return { x: round2(clamp(x, -FIBA_PAINT_HALF_W, FIBA_PAINT_HALF_W)), y: round2(y) }
  }

  const angleDeg = 12 + rand01(seed, 7) * 156
  const rad = (angleDeg * Math.PI) / 180
  const dist = 3.0 + r2 * 2.7
  const x = Math.cos(rad) * dist
  const y = Math.max(0.8, BASKET_Y + Math.sin(rad) * dist)
  const pt = { x: round2(clamp(x, -THREE_CORNER_X + 0.4, THREE_CORNER_X - 0.4)), y: round2(y) }
  return !isThree(pt.x, pt.y) ? pt : { x: 0, y: round2(FIBA_FT_LINE_Y - 0.4) }
}
