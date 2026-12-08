import type { GameWithTeams } from '../data/types'

type Game = Pick<GameWithTeams, 'status' | 'home_team_id' | 'away_team_id' | 'home_points' | 'away_points'>

/** A team's finished games. `results` keeps the order of `games`, which listGames sorts newest first. */
export function teamRecord(games: Game[], teamId: string, opponentId?: string) {
  const results: ('W' | 'L' | 'T')[] = []
  let scored = 0
  let allowed = 0
  for (const g of games) {
    const home = g.home_team_id === teamId
    if (g.status !== 'final' || (!home && g.away_team_id !== teamId)) continue
    if (opponentId && (home ? g.away_team_id : g.home_team_id) !== opponentId) continue
    const us = home ? g.home_points : g.away_points
    const them = home ? g.away_points : g.home_points
    scored += us
    allowed += them
    results.push(us > them ? 'W' : us < them ? 'L' : 'T')
  }
  const count = (r: string) => results.filter((x) => x === r).length
  const played = results.length
  return {
    played,
    results,
    wins: count('W'),
    record: `${count('W')}-${count('L')}${count('T') ? `-${count('T')}` : ''}`,
    ppg: played ? scored / played : null,
    allowed: played ? allowed / played : null,
  }
}
