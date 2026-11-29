import { expect, test } from 'vitest'
import { expired, formatGameClock, formatShotClock, formatTimeoutClock, fromSnapshot, remaining, set, snapshot, start, stop, stopped } from './clock'

test('counts down from start time, not from ticks', () => {
  const c = start(stopped(600_000), 1_000)
  expect(remaining(c, 1_000)).toBe(600_000)
  expect(remaining(c, 61_000)).toBe(540_000)
})

test('stop/start pauses without losing time', () => {
  let c = start(stopped(10_000), 0)
  c = stop(c, 3_000)
  expect(remaining(c, 99_999)).toBe(7_000)
  c = start(c, 100_000)
  expect(remaining(c, 102_000)).toBe(5_000)
})

test('clamps at zero and reports expired; cannot start at zero', () => {
  const c = start(stopped(1_000), 0)
  expect(remaining(c, 5_000)).toBe(0)
  expect(expired(c, 5_000)).toBe(true)
  const z = start(stopped(0), 0)
  expect(z.runningSince).toBeNull()
})

test('set keeps running state (14s reset while live)', () => {
  const c = set(start(stopped(24_000), 0), 14_000, 5_000)
  expect(remaining(c, 6_000)).toBe(13_000)
  expect(set(stopped(3_000), 24_000, 0).runningSince).toBeNull()
})

test('snapshot round-trips across devices', () => {
  const s = snapshot(start(stopped(24_000), 0), 4_000)
  expect(s).toEqual({ remainingMs: 20_000, running: true })
  expect(remaining(fromSnapshot(s, 50_000), 51_000)).toBe(19_000)
})

test('display formats', () => {
  expect(formatGameClock(600_000)).toBe('10:00')
  expect(formatGameClock(599_001)).toBe('10:00')
  expect(formatGameClock(60_000)).toBe('1:00')
  expect(formatGameClock(59_999)).toBe('59.9')
  expect(formatGameClock(0)).toBe('0.0')
  expect(formatShotClock(24_000)).toBe('24')
  expect(formatShotClock(5_000)).toBe('5')
  expect(formatShotClock(4_999)).toBe('4.9')
})

test('formatTimeoutClock reads M:SS, 1:00 at the start and 0:00 only at the end', () => {
  expect(formatTimeoutClock(60_000)).toBe('1:00')
  expect(formatTimeoutClock(59_001)).toBe('1:00')
  expect(formatTimeoutClock(59_000)).toBe('0:59')
  expect(formatTimeoutClock(9_400)).toBe('0:10')
  expect(formatTimeoutClock(1)).toBe('0:01')
  expect(formatTimeoutClock(0)).toBe('0:00')
})
