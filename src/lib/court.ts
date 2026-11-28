// FIBA half-court geometry in metres, matching game_events.shot_x/shot_y
// (supabase/migrations/20261201000000_shot_location.sql).
// x: -7.5..7.5 across the court, 0 = basket centre. y: 0..14 from the baseline.

export const COURT_WIDTH = 15
export const HALF_COURT_LENGTH = 14
export const BASKET_Y = 1.575
export const THREE_RADIUS = 6.75
/** The 3-pt line runs straight, parallel to the sideline, 6.6 m from the basket centre... */
export const THREE_CORNER_X = 6.6
/** ...up to where it meets the arc (about 2.99 m from the baseline). */
export const THREE_CORNER_Y = BASKET_Y + Math.sqrt(THREE_RADIUS ** 2 - THREE_CORNER_X ** 2)

export const shotDistance = (x: number, y: number) => Math.hypot(x, y - BASKET_Y)

/** Strictly beyond the line. A foot on the line is a 2. */
export const isThree = (x: number, y: number) =>
  y <= THREE_CORNER_Y ? Math.abs(x) > THREE_CORNER_X : shotDistance(x, y) > THREE_RADIUS
