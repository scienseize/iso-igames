// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { contrastInkForColor } from '../lib/color'
import { JerseyBadge } from './TeamBadge'

afterEach(cleanup)

test('JerseyBadge uses dark ink on white and light team colors and light ink on dark colors', () => {
  expect(contrastInkForColor('#ffffff')).toBe('#0f1217')
  expect(contrastInkForColor('#fff')).toBe('#0f1217')
  expect(contrastInkForColor('white')).toBe('#0f1217')
  expect(contrastInkForColor('#facc15')).toBe('#0f1217')
  expect(contrastInkForColor('#5b21b6')).toBe('#f8fafc')
  expect(contrastInkForColor('#1f4e9c')).toBe('#f8fafc')
  expect(contrastInkForColor('#111111')).toBe('#f8fafc')

  render(
    <>
      <JerseyBadge number={7} color="#ffffff" />
      <JerseyBadge number={6} color="#5b21b6" />
    </>,
  )

  expect(screen.getByText('#7').style.color).toBe('rgb(15, 18, 23)')
  expect(screen.getByText('#6').style.color).toBe('rgb(248, 250, 252)')
})
