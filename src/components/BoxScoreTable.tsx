import { Link } from 'react-router-dom'
import { formatMinutes, formatPct, formatPlusMinus } from '../data/rules'
import type { RosterPlayer, Side, TeamRow } from '../data/types'
import type { Line } from '../lib/stats'
import { TeamBadge } from './TeamBadge'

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

  const onCourtPlayers = players.filter((p) => onCourtSet.has(p.id))
  const benchPlayers = players.filter((p) => !onCourtSet.has(p.id))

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

  const renderPlayerRow = (p: RosterPlayer, isOnCourt: boolean) => {
    const l = box.get(p.id)
    const pf = l?.pf ?? 0
    const fouledOut = pf >= foulOutLimit
    const foulTrouble = !fouledOut && pf === foulOutLimit - 1
    const pm = l?.plus_minus ?? 0

    return (
      <tr key={p.id} className={isOnCourt ? 'box-row-active' : 'box-row-bench'}>
        <td className="box-player-cell">
          <div className="box-player-wrap">
            <span
              className={`court-state-indicator${isOnCourt ? ' on' : ''}`}
              title={isOnCourt ? 'Active on court' : 'On bench'}
              aria-label={isOnCourt ? 'On court' : 'Bench'}
            />
            <span className="box-jersey mono">{p.jersey_number !== null ? `#${p.jersey_number}` : '—'}</span>
            <Link to={`/players/${p.id}`} className="box-player-link">
              {p.name}
            </Link>
            {fouledOut && <span className="foul-out-badge">Fouled out</span>}
          </div>
        </td>
        {/* Estimated from the lineup saved with each stat; a player who never got in gets a dash. */}
        <td>{l?.played ? formatMinutes(l.sec_played) : '—'}</td>
        <td className="box-pts-cell">{l?.points ?? 0}</td>
        <td>{l ? `${l.fgm}-${l.fga}` : '0-0'}</td>
        <td className="box-pct-cell">{formatPct(l?.fg_pct ?? null)}</td>
        <td>{l ? `${l.fg3m}-${l.fg3a}` : '0-0'}</td>
        <td className="box-pct-cell">{formatPct(l?.fg3_pct ?? null)}</td>
        <td>{l ? `${l.ftm}-${l.fta}` : '0-0'}</td>
        <td className="box-pct-cell">{formatPct(l?.ft_pct ?? null)}</td>
        <td className="box-sub-cell">{l?.oreb ?? 0}</td>
        <td className="box-sub-cell">{l?.dreb ?? 0}</td>
        <td className="box-key-cell">{l?.reb ?? 0}</td>
        <td className="box-key-cell">{l?.ast ?? 0}</td>
        <td>{l?.stl ?? 0}</td>
        <td>{l?.blk ?? 0}</td>
        <td className="box-sub-cell">{l?.tov ?? 0}</td>
        <td
          className={
            fouledOut
              ? 'box-pf-out'
              : foulTrouble
                ? 'box-pf-warn'
                : undefined
          }
        >
          {pf}
        </td>
        <td
          className="box-pm-cell"
          style={{
            color:
              pm > 0
                ? 'var(--sig-good-ink)'
                : pm < 0
                  ? 'var(--sig-live-ink)'
                  : 'var(--p-muted)',
          }}
        >
          {formatPlusMinus(pm)}
        </td>
      </tr>
    )
  }

  return (
    <section
      className="panel box-panel"
      style={{ '--team-color': team.color } as React.CSSProperties}
    >
      <div className="box-panel-head">
        <div className="box-panel-team">
          <TeamBadge team={team} sideLabel={side === 'home' ? 'Home' : 'Away'} />
          <span className="box-team-pts mono">{totals.points}</span>
        </div>

        <div className="box-team-summary mono" aria-label="Team shooting and rebounding summary">
          <span>
            FG <strong>{totals.fgm}-{totals.fga}</strong> ({formatPct(teamFgPct)})
          </span>
          <span>
            3PT <strong>{totals.fg3m}-{totals.fg3a}</strong> ({formatPct(teamFg3Pct)})
          </span>
          <span>
            FT <strong>{totals.ftm}-{totals.fta}</strong> ({formatPct(teamFtPct)})
          </span>
          <span>
            REB <strong>{totals.reb}</strong>
          </span>
          <span>
            AST <strong>{totals.ast}</strong>
          </span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table box-table">
          <thead>
            <tr>
              <th className="box-player-col">Player</th>
              <th>
                <abbr title="Minutes, estimated from the lineup saved with each stat">MIN</abbr>
              </th>
              <th className="box-pts-col">PTS</th>
              <th>FG</th>
              <th>FG%</th>
              <th>3PT</th>
              <th>3P%</th>
              <th>FT</th>
              <th>FT%</th>
              <th>OR</th>
              <th>DR</th>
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
                <td colSpan={18} style={{ textAlign: 'center', color: 'var(--p-muted)', padding: '24px' }}>
                  No players on this game's roster
                </td>
              </tr>
            ) : (
              <>
                {onCourtPlayers.length > 0 && (
                  <tr className="box-group-row box-group-active">
                    <td colSpan={18}>
                      <span className="on-court-dot" aria-hidden="true" />
                      Active on court ({onCourtPlayers.length})
                    </td>
                  </tr>
                )}
                {onCourtPlayers.map((p) => renderPlayerRow(p, true))}

                {benchPlayers.length > 0 && (
                  <tr className="box-group-row">
                    <td colSpan={18}>Bench ({benchPlayers.length})</td>
                  </tr>
                )}
                {benchPlayers.map((p) => renderPlayerRow(p, false))}

                <tr className="totals-row">
                  <td className="box-player-cell">Team totals</td>
                  <td>—</td>
                  <td className="box-pts-cell">{totals.points}</td>
                  <td>{`${totals.fgm}-${totals.fga}`}</td>
                  <td className="box-pct-cell">{formatPct(teamFgPct)}</td>
                  <td>{`${totals.fg3m}-${totals.fg3a}`}</td>
                  <td className="box-pct-cell">{formatPct(teamFg3Pct)}</td>
                  <td>{`${totals.ftm}-${totals.fta}`}</td>
                  <td className="box-pct-cell">{formatPct(teamFtPct)}</td>
                  <td>{totals.oreb}</td>
                  <td>{totals.dreb}</td>
                  <td className="box-key-cell">{totals.reb}</td>
                  <td className="box-key-cell">{totals.ast}</td>
                  <td>{totals.stl}</td>
                  <td>{totals.blk}</td>
                  <td>{totals.tov}</td>
                  <td>{totals.pf}</td>
                  <td>—</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
