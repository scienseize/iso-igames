import { useEffect, useMemo, useState } from 'react'
import type { GameWithTeams, PlayerGameStatsRow, PlayerRow } from '../data/types'
import { seasonAwards } from '../lib/awards'
import { useDataSource } from '../state/hooks'

export function SeasonAwards({ games, players }: { games: GameWithTeams[]; players: PlayerRow[] }) {
  const ds = useDataSource()
  const finals = useMemo(() => games.filter(g => g.status === 'final'), [games])
  const [result, setResult] = useState<{ games: GameWithTeams[]; rows: PlayerGameStatsRow[]; error?: string }>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    if (finals.length) {
      Promise.all(finals.map(g => ds.listGamePlayerStats(g.id))).then(boxes => {
        if (active) setResult({ games: finals, rows: boxes.flat() })
      }).catch(() => {
        if (active) setResult({ games: finals, rows: [], error: 'Could not load season box scores.' })
      })
    }
    return () => { active = false }
  }, [ds, finals, retry])
  const names = new Map(players.map(p => [p.id, p.name]))
  return <section className="panel panel-pad awards">
    <h2 className="panel-title">Season awards</h2>
    <p className="awards-note">Standings include all final games. Players qualify by appearing in at least 70% of their team’s completed games.</p>
    {finals.length === 0 && <p className="awards-note">No final games yet</p>}
    {finals.length > 0 && (result?.games !== finals ? <p className="awards-note" role="status">Loading standings…</p> :
      result.error ? <p className="awards-note" role="alert">{result.error} <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setResult(undefined); setRetry(retry + 1) }}>Retry</button></p> :
      <div className="awards-grid">{seasonAwards(finals, result.rows).map(award => {
        // Mythical Five is won by the whole list; every other award by whoever is ranked first.
        const five = award.title === 'Mythical Five'
        const winners = five ? award.rows : award.rows.filter(p => p.rank === 1)
        return <section key={award.title} className="awards-block">
          <h3 className="awards-title">{award.title}</h3>
          {winners.length === 0 ? <p className="awards-note">No qualifying players</p> : <p className="awards-leader">
            <span className="awards-leader-name">{winners.map(p => names.get(p.id) ?? p.id).join(', ')}</span>
            {!five && <span className="awards-leader-figure">{winners[0].score.toFixed(2)}<small>{award.metric}</small></span>}
          </p>}
          <p className="awards-note">{award.rule}</p>
          {award.rows.length > 0 ? <div className="table-wrap">
            {/* Two decimals, so a tie-break by the rule above never looks like two equal scores. */}
            <table className="data-table" aria-label={award.title}>
              <colgroup><col className="awards-col-rank" /><col /><col className="awards-col-gp" /><col className="awards-col-metric" /></colgroup>
              <thead><tr><th>Rank</th><th className="awards-player">Player</th><th><abbr title="Games played">GP</abbr></th><th className="awards-metric">{award.metric}</th></tr></thead>
              <tbody>{award.rows.map(p => <tr key={p.id}><td className="awards-rank">{p.rank}</td><td className="awards-player">{names.get(p.id) ?? p.id}</td><td>{p.gp}</td><td>{p.score.toFixed(2)}</td></tr>)}</tbody>
            </table>
          </div> : <div />}
        </section>
      })}</div>)}
  </section>
}
