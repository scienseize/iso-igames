import { expect, test } from 'vitest'
import { BASKET_Y, isThree, shotDistance, THREE_CORNER_Y } from './court'

test('isThree follows the FIBA line: corners at 6.6 m, arc at 6.75 m', () => {
  expect(isThree(0, BASKET_Y)).toBe(false) // at the rim
  expect(isThree(6.7, 0.5)).toBe(true) // corner three
  expect(isThree(-6.5, 1)).toBe(false) // just inside the corner
  expect(isThree(0, BASKET_Y + 6.7)).toBe(false) // top of key, inside the arc
  expect(isThree(0, BASKET_Y + 6.8)).toBe(true) // top of key, beyond the arc
  expect(isThree(5, BASKET_Y + 5)).toBe(true) // wing, 7.07 m
})

test.each([
  ['left corner line', -6.6, 0, false],
  ['right corner line', 6.6, 0, false],
  ['outside the left corner', -6.601, 0, true],
  ['outside the right corner', 6.601, 0, true],
  ['centre of the arc', 0, 8.325, false],
  ['just outside the arc', 0, 8.326, true],
  ['corner-to-arc junction', 6.6, THREE_CORNER_Y, false],
  ['baseline side of the junction', 6.6, THREE_CORNER_Y - 0.001, false],
  ['half-court side of the junction', 6.6, THREE_CORNER_Y + 0.001, true],
] as const)('%s classifies the three-point boundary', (_, x, y, expected) => {
  expect(isThree(x, y)).toBe(expected)
})

test('shotDistance is measured from the basket centre', () => {
  expect(shotDistance(3, BASKET_Y + 4)).toBeCloseTo(5)
  expect(shotDistance(-3, BASKET_Y - 4)).toBeCloseTo(5)
  expect(shotDistance(0, BASKET_Y)).toBe(0)
})
