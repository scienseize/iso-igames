import { expect, test } from 'vitest'
import { BASKET_Y } from '../lib/court'
import { shotOnFullCourt } from './courtSvg'

test('each side shoots at its own basket, mirrored through center court', () => {
  // A layup at the rim lands on each team's basket: home left, away right.
  expect(shotOnFullCourt('home', 0, BASKET_Y)).toEqual({ X: BASKET_Y, Y: 7.5 })
  expect(shotOnFullCourt('away', 0, BASKET_Y)).toEqual({ X: 28 - BASKET_Y, Y: 7.5 })
  // A half-court heave sits on the half-court line for both.
  expect(shotOnFullCourt('home', 2, 14).X).toBe(14)
  expect(shotOnFullCourt('away', 2, 14).X).toBe(14)
  // The away end is the home end turned 180 degrees.
  const home = shotOnFullCourt('home', 3, 5)
  const away = shotOnFullCourt('away', 3, 5)
  expect(home.X + away.X).toBe(28)
  expect(home.Y + away.Y).toBe(15)
})
