// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ShotLocationPicker } from './FibaHalfCourt'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderPicker(disabled = false, flipped = false) {
  const onPickPoint = vi.fn()
  render(
    <ShotLocationPicker
      armedPoint={null}
      recentShots={[]}
      disabled={disabled}
      flipped={flipped}
      onPickPoint={onPickPoint}
      onClearPoint={vi.fn()}
      onCommitOutcome={vi.fn()}
    />,
  )
  const court = screen.getByRole('button', { name: /half-court shot location picker/i })
  return { court, onPickPoint }
}

test('maps taps through the inverse SVG transform when the court is letterboxed', () => {
  const transform = { a: 2, d: 2, e: -360, f: -70 }
  const inverse = vi.fn(() => transform)
  vi.stubGlobal('DOMPoint', class {
    x: number
    y: number

    constructor(x: number, y: number) {
      this.x = x
      this.y = y
    }

    matrixTransform({ a, d, e, f }: typeof transform) {
      return { x: this.x * a + e, y: this.y * d + f }
    }
  })
  const { court, onPickPoint } = renderPicker()
  Object.defineProperty(court, 'getScreenCTM', { value: () => ({ inverse }) })
  const bounds = vi.spyOn(court, 'getBoundingClientRect')

  fireEvent.click(court, { clientX: 300, clientY: 170 })

  expect(inverse).toHaveBeenCalledOnce()
  expect(bounds).not.toHaveBeenCalled()
  expect(onPickPoint).toHaveBeenCalledExactlyOnceWith({ x: 0, y: 5.5 })
})

test('falls back to bounds and clamps a tap in the court padding', () => {
  const { court, onPickPoint } = renderPicker()
  Object.defineProperty(court, 'getScreenCTM', { value: () => null })
  vi.spyOn(court, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 240, 225))

  fireEvent.click(court, { clientX: 10, clientY: 20 })

  expect(onPickPoint).toHaveBeenCalledExactlyOnceWith({ x: -7.5, y: 14 })
})

test('a flipped court is turned, not mirrored: its top-left corner is the bottom-right one', () => {
  const { court, onPickPoint } = renderPicker(false, true)
  Object.defineProperty(court, 'getScreenCTM', { value: () => null })
  vi.spyOn(court, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 240, 225))

  fireEvent.click(court, { clientX: 10, clientY: 20 })

  expect(onPickPoint).toHaveBeenCalledExactlyOnceWith({ x: 7.5, y: 0 })
})

test.each([
  { disabled: true, width: 240 },
  { disabled: false, width: 0 },
])('ignores taps with disabled=$disabled and width=$width', ({ disabled, width }) => {
  const { court, onPickPoint } = renderPicker(disabled)
  vi.spyOn(court, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, width, 225))

  fireEvent.click(court, { clientX: 10, clientY: 20 })

  expect(onPickPoint).not.toHaveBeenCalled()
})
