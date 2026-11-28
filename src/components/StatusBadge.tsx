import type { GameStatus } from '../data/types'

export function StatusBadge({ status }: { status: GameStatus }) {
  if (status === 'live') {
    return (
      <span className="status-badge status-live">
        <span className="pulse-dot" aria-hidden="true" />
        Live
      </span>
    )
  }
  if (status === 'final') {
    return <span className="status-badge status-final">Final</span>
  }
  return <span className="status-badge status-scheduled">Scheduled</span>
}
