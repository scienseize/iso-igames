/**
 * Calls `cb` every `ms`, even while the tab is hidden or covered by another window. Browsers stop
 * animation frames there and slow page timers to as little as one a minute, but not worker timers.
 */
export function everyMs(ms: number, cb: () => void): () => void {
  if (typeof Worker === 'undefined') {
    const id = setInterval(cb, ms)
    return () => clearInterval(id)
  }
  const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' }))
  const worker = new Worker(url)
  worker.onmessage = () => cb()
  return () => {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
}
