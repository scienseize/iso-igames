import { expect, test } from 'vitest'
import { teamBannerAsset, teamBannerTheme } from './banners'

test('maps team names to jersey banner themes regardless of case or spacing', () => {
  expect(teamBannerTheme('Pythons')).toBe('pythons')
  expect(teamBannerTheme('  PYTHONS ')).toBe('pythons')
  expect(teamBannerTheme('Stallions')).toBe('stallions')
  expect(teamBannerTheme('stallions')).toBe('stallions')
  expect(teamBannerTheme('Ravens')).toBe('default')
  expect(teamBannerTheme(null)).toBe('default')
  expect(teamBannerTheme(undefined)).toBe('default')
})

test('returns banner texture assets only for themes that use an image', () => {
  expect(teamBannerAsset('pythons')).toBe('/banners/python-scales.webp')
  expect(teamBannerAsset('stallions')).toBeNull()
  expect(teamBannerAsset('default')).toBeNull()
})
