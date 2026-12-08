import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { GameWithTeams, PlayerGameStatsRow, PlayerRow } from '../data/types'
import { seasonAwards } from '../lib/awards'
import { useDataSource } from '../state/hooks'

export function SeasonAwards({ games, players }: { games: GameWithTeams[]; players: PlayerRow[] }) {
  const ds = useDataSource()
  const [params, setParams] = useSearchParams()
  const finals = useMemo(() => games.filter(g => g.status === 'final'), [games])
  const selected = useMemo(() => {
    const ids = new Set(params.getAll('awardGame'))
    return finals.filter(g => ids.has(g.id))
  }, [finals, params])
  const [result, setResult] = useState<{ games: GameWithTeams[]; rows: PlayerGameStatsRow[]; error?: string }>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    if (selected.length) {
      Promise.all(selected.map(g => ds.listGamePlayerStats(g.id))).then(boxes => {
        if (active) setResult({ games: selected, rows: boxes.flat() })
      }).catch(() => {
        if (active) setResult({ games: selected, rows: [], error: 'Could not load season box scores.' })
      })
    }
    return () => { active = false }
  }, [ds, selected, retry])
  function select(ids: string[]) {
    const next = new URLSearchParams(params)
    next.delete('awardGame')
    for (const id of ids) next.append('awardGame', id)
    setParams(next, { replace: true })
  }
  const names = new Map(players.map(p => [p.id, p.name]))
  return <section className="panel panel-pad">
    <h2 className="panel-title">Season Awards</h2>
    <p>Select the completed regular-season games. Players qualify with appearances in at least 70% of their team’s selected games. For transfers, the longer team schedule applies.</p>
    {finals.length === 0 ? <p>No final games yet.</p> : <fieldset>
      <legend>Regular-season games ({selected.length} selected)</legend>
      <button className="btn" type="button" onClick={() => select(finals.map(g => g.id))}>Select all finals</button>
      <button className="btn" type="button" onClick={() => select([])}>Clear selection</button>
      {finals.map(g => <label key={g.id} style={{ display: 'block' }}>
        <input type="checkbox" checked={selected.includes(g)} onChange={e => select(e.target.checked
          ? [...selected.map(item => item.id), g.id] : selected.filter(item => item.id !== g.id).map(item => item.id))} />
        {' '}{g.home_team.name} vs {g.away_team.name} · {new Date(g.scheduled_at ?? g.ended_at ?? g.created_at).toLocaleDateString()} · {g.home_points}–{g.away_points}
      </label>)}
    </fieldset>}
    {selected.length > 0 && (result?.games !== selected ? <p role="status">Loading standings…</p> :
      result.error ? <p role="alert">{result.error} <button type="button" onClick={() => { setResult(undefined); setRetry(retry + 1) }}>Retry</button></p> :
      seasonAwards(selected, result.rows).map(award => <section key={award.title}>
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
