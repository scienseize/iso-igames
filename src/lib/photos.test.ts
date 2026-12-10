import { expect, test } from 'vitest'
import { playerPhoto } from './photos'

test('matches names regardless of accents, case and spacing', () => {
  expect(playerPhoto('Pablo Viriña')).toBe('/hero/cutout/KI6A9757.webp')
  expect(playerPhoto('  pablo   VIRINA ')).toBe('/hero/cutout/KI6A9757.webp')
  expect(playerPhoto('Zil Hyde Buenaventura')).toBe('/hero/cutout/KI6A9815.webp')
  expect(playerPhoto('Tyrese Maxey')).toBeNull()
})
