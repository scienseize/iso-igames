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
  return <section className="panel panel-pad">
    <h2 className="panel-title">Season Awards</h2>
    <p>Standings include all final games. Players qualify by appearing in at least 70% of their team’s completed games.</p>
    {finals.length === 0 && <p>No final games yet.</p>}
    {finals.length > 0 && (result?.games !== finals ? <p role="status">Loading standings…</p> :
      result.error ? <p role="alert">{result.error} <button type="button" onClick={() => { setResult(undefined); setRetry(retry + 1) }}>Retry</button></p> :
      seasonAwards(finals, result.rows).map(award => <section key={award.title}>
        <h3>{award.title}</h3><p>{award.rule}</p>
        {award.rows.length === 0 ? <p>No qualifying players.</p> : <div className="table-wrap">
          <table className="data-table" aria-label={award.title}>
            <thead><tr><th>Rank</th><th>Player</th><th>Games played</th><th>{award.metric}</th></tr></thead>
            <tbody>{award.rows.map(p => <tr key={p.id}><td>{p.rank}</td><td>{names.get(p.id) ?? p.id}</td><td>{p.gp}</td><td>{p.score.toFixed(2)}</td></tr>)}</tbody>
          </table>
        </div>}
      </section>))}
  </section>
}
