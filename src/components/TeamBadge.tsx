import type { TeamRow } from '../data/types'

export function TeamBadge({ team, sideLabel }: { team: Pick<TeamRow, 'name' | 'color'>; sideLabel?: string }) {
  return (
    <span className="team-chip">
      <span className="team-swatch" style={{ backgroundColor: team.color }} aria-hidden="true" />
      <span>{team.name}</span>
      {sideLabel && (
        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
          {sideLabel}
        </span>
      )}
    </span>
  )
}

export function JerseyBadge({
  number,
  color = '#334155',
}: {
  number: number | null
  color?: string
}) {
  return (
    <span className="jersey-pill" style={{ backgroundColor: color }}>
      {number !== null ? `#${number}` : '—'}
    </span>
  )
}
