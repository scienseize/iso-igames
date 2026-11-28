import { expect, test } from 'vitest'
import { BASKET_Y, isThree, shotDistance } from './court'

test('isThree follows the FIBA line: corners at 6.6 m, arc at 6.75 m', () => {
  expect(isThree(0, BASKET_Y)).toBe(false) // at the rim
  expect(isThree(6.7, 0.5)).toBe(true) // corner three
  expect(isThree(-6.5, 1)).toBe(false) // just inside the corner
  expect(isThree(0, BASKET_Y + 6.7)).toBe(false) // top of key, inside the arc
  expect(isThree(0, BASKET_Y + 6.8)).toBe(true) // top of key, beyond the arc
  expect(isThree(5, BASKET_Y + 5)).toBe(true) // wing, 7.07 m
  expect(isThree(0, BASKET_Y + 6.74)).toBe(false) // on the line is a two
})

test('shotDistance is measured from the basket centre', () => {
  expect(shotDistance(3, BASKET_Y + 4)).toBeCloseTo(5)
})
