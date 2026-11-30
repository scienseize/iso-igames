import type { TeamRow } from '../data/types'
import { contrastInkForColor } from '../lib/color'

export function TeamBadge({ team, sideLabel }: { team: Pick<TeamRow, 'name' | 'color'>; sideLabel?: string }) {
  return (
    <span className="team-chip">
      <span className="team-swatch" style={{ backgroundColor: team.color }} aria-hidden="true" />
      <span>{team.name}</span>
      {sideLabel && (
        <span style={{ fontSize: 'var(--t-label)', fontWeight: 400, color: 'var(--p-muted)' }}>
          {sideLabel}
        </span>
      )}
    </span>
  )
}

export function JerseyBadge({
  number,
  color = '#262626',
}: {
  number: number | null
  color?: string
}) {
  return (
    <span
      className="jersey-pill"
      style={{ backgroundColor: color, color: contrastInkForColor(color) }}
    >
      {number !== null ? `#${number}` : '—'}
    </span>
  )
}
