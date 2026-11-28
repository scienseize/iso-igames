import { Link } from 'react-router-dom'
import { formatPct, formatPlusMinus } from '../data/rules'
import type { RosterPlayer, Side, TeamRow } from '../data/types'
import type { Line } from '../lib/stats'
import { JerseyBadge, TeamBadge } from './TeamBadge'

export function BoxScoreTable({
  team,
  side,
  roster,
  box,
  onCourtIds,
  foulOutLimit,
}: {
  team: TeamRow
  side: Side
  roster: RosterPlayer[]
  box: Map<string, Line>
  onCourtIds: string[]
  foulOutLimit: number
}) {
  const players = roster.filter((p) => p.side === side)
  const onCourtSet = new Set(onCourtIds)

  const totals = players.reduce(
    (acc, p) => {
      const l = box.get(p.id)
      if (!l) return acc
      acc.points += l.points
      acc.fgm += l.fgm
      acc.fga += l.fga
      acc.fg3m += l.fg3m
      acc.fg3a += l.fg3a
      acc.ftm += l.ftm
      acc.fta += l.fta
      acc.oreb += l.oreb
      acc.dreb += l.dreb
      acc.reb += l.reb
      acc.ast += l.ast
      acc.stl += l.stl
      acc.blk += l.blk
      acc.tov += l.tov
      acc.pf += l.pf
      return acc
    },
    { points: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 },
  )

  const teamFgPct = totals.fga > 0 ? Math.round((totals.fgm / totals.fga) * 1000) / 1000 : null
  const teamFg3Pct = totals.fg3a > 0 ? Math.round((totals.fg3m / totals.fg3a) * 1000) / 1000 : null
  const teamFtPct = totals.fta > 0 ? Math.round((totals.ftm / totals.fta) * 1000) / 1000 : null

  return (
    <section className="panel">
      <div className="panel-header">
        <TeamBadge team={team} sideLabel={side} />
        <span className="num" style={{ fontWeight: 800, fontSize: '0.95rem' }}>
          {totals.points} PTS
        </span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>PTS</th>
              <th>FG</th>
              <th>FG%</th>
              <th>3PT</th>
              <th>3P%</th>
              <th>FT</th>
              <th>FT%</th>
              <th>OREB</th>
              <th>DREB</th>
              <th>REB</th>
              <th>AST</th>
              <th>STL</th>
              <th>BLK</th>
              <th>TOV</th>
              <th>PF</th>
              <th>+/-</th>
            </tr>
          </thead>
          <tbody>
            {players.length === 0 ? (
              <tr>
                <td colSpan={17} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: '20px' }}>
                  No players assigned to this game roster.
                </td>
              </tr>
            ) : (
              players.map((p) => {
                const l = box.get(p.id)
                const isOnCourt = onCourtSet.has(p.id)
                const fouledOut = (l?.pf ?? 0) >= foulOutLimit
                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <JerseyBadge number={p.jersey_number} color={team.color} />
                        <Link
                          to={`/players/${p.id}`}
                          style={{ fontWeight: 700, color: 'var(--ink-primary)' }}
                        >
                          {isOnCourt && <span className="on-court-dot" title="On court" />}
                          {p.name}
                        </Link>
                        {fouledOut && <span className="foul-out-badge">FO</span>}
                      </div>
                    </td>
                    <td style={{ fontWeight: 800 }}>{l?.points ?? 0}</td>
                    <td>{l ? `${l.fgm}-${l.fga}` : '0-0'}</td>
                    <td>{formatPct(l?.fg_pct ?? null)}</td>
                    <td>{l ? `${l.fg3m}-${l.fg3a}` : '0-0'}</td>
                    <td>{formatPct(l?.fg3_pct ?? null)}</td>
                    <td>{l ? `${l.ftm}-${l.fta}` : '0-0'}</td>
                    <td>{formatPct(l?.ft_pct ?? null)}</td>
                    <td>{l?.oreb ?? 0}</td>
                    <td>{l?.dreb ?? 0}</td>
                    <td style={{ fontWeight: 700 }}>{l?.reb ?? 0}</td>
                    <td>{l?.ast ?? 0}</td>
                    <td>{l?.stl ?? 0}</td>
                    <td>{l?.blk ?? 0}</td>
                    <td>{l?.tov ?? 0}</td>
                    <td style={{ color: fouledOut ? 'var(--danger)' : undefined, fontWeight: fouledOut ? 800 : undefined }}>
                      {l?.pf ?? 0}
                    </td>
                    <td
                      style={{
                        fontWeight: 700,
                        color:
                          (l?.plus_minus ?? 0) > 0
                            ? 'var(--success)'
                            : (l?.plus_minus ?? 0) < 0
                              ? 'var(--danger)'
                              : 'var(--ink-muted)',
                      }}
                    >
                      {formatPlusMinus(l?.plus_minus ?? 0)}
                    </td>
                  </tr>
                )
              })
            )}
            {players.length > 0 && (
              <tr className="totals-row">
                <td>Team Totals</td>
                <td>{totals.points}</td>
                <td>{`${totals.fgm}-${totals.fga}`}</td>
                <td>{formatPct(teamFgPct)}</td>
                <td>{`${totals.fg3m}-${totals.fg3a}`}</td>
                <td>{formatPct(teamFg3Pct)}</td>
                <td>{`${totals.ftm}-${totals.fta}`}</td>
                <td>{formatPct(teamFtPct)}</td>
                <td>{totals.oreb}</td>
                <td>{totals.dreb}</td>
                <td>{totals.reb}</td>
                <td>{totals.ast}</td>
                <td>{totals.stl}</td>
                <td>{totals.blk}</td>
                <td>{totals.tov}</td>
                <td>{totals.pf}</td>
                <td>—</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
