// Drift-free countdown used for both the game clock and the shot clock.
// Remaining time is computed from a start timestamp, never by summing ticks,
// so a slow or throttled render loop can't make the clock run long.
// `now` is always passed in (performance.now() in the app) to keep this pure and testable.

export type Clock = { remainingMs: number; runningSince: number | null }

/** What the console broadcasts: timestamps are device-local, so send remaining time instead. */
export type ClockSnapshot = { remainingMs: number; running: boolean }

export const stopped = (ms: number): Clock => ({ remainingMs: ms, runningSince: null })

export function remaining(c: Clock, now: number): number {
  return c.runningSince === null ? c.remainingMs : Math.max(0, c.remainingMs - (now - c.runningSince))
}

export function start(c: Clock, now: number): Clock {
  return c.runningSince !== null || c.remainingMs <= 0 ? c : { ...c, runningSince: now }
}

export function stop(c: Clock, now: number): Clock {
  return c.runningSince === null ? c : stopped(remaining(c, now))
}

/** Set a new value, keeping the clock running if it was (e.g. 14s shot clock reset). */
export function set(c: Clock, ms: number, now: number): Clock {
  return { remainingMs: ms, runningSince: c.runningSince === null ? null : now }
}

export const expired = (c: Clock, now: number) => remaining(c, now) === 0

export const snapshot = (c: Clock, now: number): ClockSnapshot => ({
  remainingMs: remaining(c, now),
  running: c.runningSince !== null,
})

/** Rebuild a local clock from a broadcast snapshot (ignores network latency, ~100ms). */
export const fromSnapshot = (s: ClockSnapshot, now: number): Clock => ({
  remainingMs: s.remainingMs,
  runningSince: s.running ? now : null,
})

/** Game clock: "M:SS", with tenths ("SS.t") in the last minute (FIBA display). */
export function formatGameClock(ms: number): string {
  if (ms < 60_000) return (Math.floor(ms / 100) / 10).toFixed(1)
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Timeout countdown: always "M:SS", rounded up so it reads 1:00 at the start and 0:00 only at the end. */
export function formatTimeoutClock(ms: number): string {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Shot clock: whole seconds, tenths under 5s. */
export function formatShotClock(ms: number): string {
  if (ms < 5_000) return (Math.floor(ms / 100) / 10).toFixed(1)
  return String(Math.ceil(ms / 1000))
}
