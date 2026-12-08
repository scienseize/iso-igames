// The "Preview matchup" dialog for a scheduled game: how both teams have done so far, and who is playing.
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import type { GameWithTeams, RosterPlayer } from '../data/types'
import { teamRecord } from '../lib/matchup'
import { usePlayers } from '../state/hooks'

const SIDES = ['home', 'away'] as const
const avg = (v: number | null | undefined) => v?.toFixed(1) ?? '—'

export function MatchupPreview({ game, roster, games, onClose }: {
  game: GameWithTeams
  roster: RosterPlayer[]
  games: GameWithTeams[]
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { players, loading } = usePlayers()

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const home = teamRecord(games, game.home_team_id)
  const away = teamRecord(games, game.away_team_id)
  const homeMeetings = teamRecord(games, game.home_team_id, game.away_team_id)
  const awayMeetings = teamRecord(games, game.away_team_id, game.home_team_id)

  const rows = [
    { label: 'Points per game', home: avg(home.ppg), away: avg(away.ppg) },
    { label: 'Points allowed per game', home: avg(home.allowed), away: avg(away.allowed) },
    {
      label: 'Latest results',
      home: home.results.slice(0, 5).join(' ') || '—',
      away: away.results.slice(0, 5).join(' ') || '—',
    },
    ...(homeMeetings.played > 0
      ? [{ label: 'Head-to-head wins', home: String(homeMeetings.wins), away: String(awayMeetings.wins) }]
      : []),
  ]

  const careers = new Map(players.map((p) => [p.id, p.career]))
  const gamesOf = (p: RosterPlayer) => careers.get(p.id)?.games ?? 0
  const ppgOf = (p: RosterPlayer) => (gamesOf(p) > 0 ? (careers.get(p.id)?.ppg ?? 0) : -1)
  const hasAverages = roster.some((p) => gamesOf(p) > 0)

  const tipoff = game.scheduled_at ? new Date(game.scheduled_at) : null

  return (
    <dialog ref={dialogRef} className="live-dash matchup-preview" aria-labelledby="matchup-preview-title" onClose={onClose}>
      <div className="live-dash-top">
        <h2 id="matchup-preview-title" className="matchup-preview-title">Matchup preview</h2>
        <button type="button" className="live-dash-close" aria-label="Close" onClick={() => dialogRef.current?.close()}>
          ×
        </button>
      </div>

      <header className="live-dash-head">
        <div className="live-dash-team">
          <span className="live-dash-swatch" style={{ background: game.home_team.color }} aria-hidden="true" />
          <span className="live-dash-name">{game.home_team.name}</span>
        </div>
        <div className="live-dash-mid matchup-preview-tipoff">
          {tipoff ? (
            <>
              <span>{tipoff.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              <strong>{tipoff.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</strong>
            </>
          ) : (
            <span>Time not set</span>
          )}
        </div>
        <div className="live-dash-team live-dash-team--away">
          <span className="live-dash-name">{game.away_team.name}</span>
          <span className="live-dash-swatch" style={{ background: game.away_team.color }} aria-hidden="true" />
        </div>
        <span className="live-dash-score"><span className="sr-only">Record </span>{home.record}</span>
        <span className="live-dash-score live-dash-score--away"><span className="sr-only">Record </span>{away.record}</span>
      </header>

      {/* Focusable so the keyboard can scroll it. */}
      <div className="matchup-preview-body" tabIndex={0} role="region" aria-label="Team comparison and rosters">
        {home.played + away.played > 0 ? (
          <table className="live-dash-stats" aria-label="Team comparison">
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="live-dash-val">{r.home}</td>
                  <th scope="row">{r.label}</th>
                  <td className="live-dash-val live-dash-val--away">{r.away}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="matchup-preview-note">This is the first game for both teams.</p>
        )}

        {loading ? (
          <p className="live-dash-empty">Loading rosters…</p>
        ) : (
          <div className="matchup-preview-rosters">
            {SIDES.map((side) => {
              const team = side === 'home' ? game.home_team : game.away_team
              // Top scorers first; the sort is stable, so everyone else stays in jersey order.
              const list = roster.filter((p) => p.side === side).sort((a, b) => ppgOf(b) - ppgOf(a))
              if (list.length === 0) {
                return <p key={side} className="matchup-preview-note">{team.name} has no players listed yet.</p>
              }
              return (
                <table key={side} className="matchup-preview-roster" aria-label={`${team.name} roster`}>
                  <thead>
                    <tr>
                      <th scope="col" colSpan={2}>{team.name}</th>
                      {hasAverages && (
                        <>
                          <th scope="col"><abbr title="Points per game">PPG</abbr></th>
                          <th scope="col"><abbr title="Rebounds per game">RPG</abbr></th>
                          <th scope="col"><abbr title="Assists per game">APG</abbr></th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((p) => {
                      const career = gamesOf(p) > 0 ? careers.get(p.id) : undefined
                      return (
                        <tr key={p.id}>
                          <td>{p.jersey_number ?? '—'}</td>
                          <th scope="row"><Link to={`/players/${p.id}`}>{p.name}</Link></th>
                          {hasAverages && (
                            <>
                              <td>{avg(career?.ppg)}</td>
                              <td>{avg(career?.rpg)}</td>
                              <td>{avg(career?.apg)}</td>
                            </>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )
            })}
          </div>
        )}
      </div>
    </dialog>
  )
}
