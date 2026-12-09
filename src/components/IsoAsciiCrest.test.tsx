// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { IsoAsciiCrest } from './IsoAsciiCrest'

afterEach(cleanup)

test('IsoAsciiCrest renders an accessible colored ASCII SVG emblem', () => {
  render(<IsoAsciiCrest />)

  const crest = screen.getByRole('img', { name: 'ISO — iAcademy Student Organization' })
  expect(crest.tagName.toLowerCase()).toBe('svg')
  expect(crest.classList.contains('brand-crest')).toBe(true)

  const rows = crest.querySelectorAll('text')
  expect(rows.length).toBeGreaterThanOrEqual(12)

  const fills = new Set(Array.from(crest.querySelectorAll('tspan')).map((el) => el.getAttribute('fill')))
  expect(fills.size).toBeGreaterThanOrEqual(4)

  const content = Array.from(rows)
    .map((row) => row.textContent ?? '')
    .join('')
  expect(content).toMatch(/^[ .:=+*#%@]+$/)
})
