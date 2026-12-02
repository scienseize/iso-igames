import { memo } from 'react'
import {
  FIBA_BACKBOARD_HALF_W,
  FIBA_BACKBOARD_Y,
  FIBA_FT_CIRCLE_R,
  FIBA_FT_LINE_Y,
  FIBA_PAINT_HALF_W,
  FIBA_RESTRICTED_R,
  FIBA_RIM_R,
  isFieldGoalType,
  shotOnFullCourt,
} from '../data/courtSvg'
import type { GameEventRow } from '../data/types'
import { BASKET_Y, COURT_WIDTH, HALF_COURT_LENGTH, THREE_CORNER_X, THREE_CORNER_Y, THREE_RADIUS } from '../lib/court'

// A full FIBA court in metres, drawn landscape: X runs the 28 m length from the home
// baseline, Y the 15 m width. Home attacks the left basket, away the right one.
const LENGTH = HALF_COURT_LENGTH * 2
const MID_Y = COURT_WIDTH / 2
const PAD = 1

/** One end's markings, at the left basket; the right end is the same group turned 180°. */
function EndLines() {
  const top = MID_Y - THREE_CORNER_X
  const bottom = MID_Y + THREE_CORNER_X
  return (
    <>
      <rect x={0} y={MID_Y - FIBA_PAINT_HALF_W} width={FIBA_FT_LINE_Y} height={FIBA_PAINT_HALF_W * 2} />
      <circle cx={FIBA_FT_LINE_Y} cy={MID_Y} r={FIBA_FT_CIRCLE_R} />
      <path
        d={`M 0 ${top} L ${THREE_CORNER_Y} ${top} A ${THREE_RADIUS} ${THREE_RADIUS} 0 0 1 ${THREE_CORNER_Y} ${bottom} L 0 ${bottom}`}
      />
      <path
        d={`M ${BASKET_Y} ${MID_Y - FIBA_RESTRICTED_R} A ${FIBA_RESTRICTED_R} ${FIBA_RESTRICTED_R} 0 0 1 ${BASKET_Y} ${MID_Y + FIBA_RESTRICTED_R}`}
      />
      <line x1={FIBA_BACKBOARD_Y} y1={MID_Y - FIBA_BACKBOARD_HALF_W} x2={FIBA_BACKBOARD_Y} y2={MID_Y + FIBA_BACKBOARD_HALF_W} />
      <circle cx={BASKET_Y} cy={MID_Y} r={FIBA_RIM_R} />
    </>
  )
}

function CourtLayer({ shots, portrait }: { shots: GameEventRow[]; portrait: boolean }) {
  const viewBox = portrait
    ? `${-PAD} ${-PAD} ${COURT_WIDTH + PAD * 2} ${LENGTH + PAD * 2}`
    : `${-PAD} ${-PAD} ${LENGTH + PAD * 2} ${COURT_WIDTH + PAD * 2}`
  // Portrait turns the court a quarter turn so home is on top: (X, Y) -> (15 - Y, X).
  const turn = portrait ? `translate(${COURT_WIDTH} 0) rotate(90)` : undefined
  const center = portrait ? { x: MID_Y, y: HALF_COURT_LENGTH } : { x: HALF_COURT_LENGTH, y: MID_Y }
  const crestR = FIBA_FT_CIRCLE_R - 0.15

  return (
    <svg
      className={`matchup-court matchup-court--${portrait ? 'portrait' : 'landscape'}`}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={`mc-crest-${portrait ? 'p' : 'l'}`}>
          <circle cx={center.x} cy={center.y} r={crestR} />
        </clipPath>
      </defs>
      <g transform={turn}>
        {/* Each half is its team's field; they run past the court so the poster never shows a gap. */}
        <rect className="mc-field mc-field--home" x={-100} y={-100} width={100 + HALF_COURT_LENGTH} height={COURT_WIDTH + 200} />
        <rect className="mc-field mc-field--away" x={HALF_COURT_LENGTH} y={-100} width={100 + HALF_COURT_LENGTH} height={COURT_WIDTH + 200} />

        <g className="mc-lines">
          <rect x={0} y={0} width={LENGTH} height={COURT_WIDTH} />
          <line x1={HALF_COURT_LENGTH} y1={0} x2={HALF_COURT_LENGTH} y2={COURT_WIDTH} />
          <circle cx={HALF_COURT_LENGTH} cy={MID_Y} r={FIBA_FT_CIRCLE_R} />
          <EndLines />
          <g transform={`rotate(180 ${HALF_COURT_LENGTH} ${MID_Y})`}>
            <EndLines />
          </g>
        </g>

        <g className="mc-shots">
          {shots.map((e) => {
            const { X, Y } = shotOnFullCourt(e.side, e.shot_x!, e.shot_y!)
            const made = e.type === 'fg2_made' || e.type === 'fg3_made'
            return <circle key={e.id} className={made ? 'mc-shot mc-shot--made' : 'mc-shot mc-shot--miss'} cx={X} cy={Y} r={0.2} />
          })}
        </g>
      </g>

      {/* The ISO crest painted in the center circle, kept upright in either orientation. */}
      <image
        className="mc-crest"
        href="/iso.jpg"
        x={center.x - crestR}
        y={center.y - crestR}
        width={crestR * 2}
        height={crestR * 2}
        clipPath={`url(#mc-crest-${portrait ? 'p' : 'l'})`}
        preserveAspectRatio="xMidYMid slice"
      />
    </svg>
  )
}

/**
 * The matchup poster's ground: a split court in the two teams' colours with every recorded
 * field-goal attempt on the half its team attacks (made: dot, missed: ring). Shots without a
 * recorded location are left out rather than guessed. Landscape and portrait layers are both
 * rendered; CSS shows the one that fits the poster.
 */
export const MatchupCourt = memo(function MatchupCourt({ events }: { events: GameEventRow[] }) {
  const shots = events.filter(
    (e) => !e.voided && isFieldGoalType(e.type) && e.shot_x !== null && e.shot_y !== null,
  )
  return (
    <>
      <CourtLayer shots={shots} portrait={false} />
      <CourtLayer shots={shots} portrait />
    </>
  )
})
