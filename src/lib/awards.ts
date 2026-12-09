import type { GameWithTeams, PlayerGameStatsRow } from '../data/types'

type Game = Pick<GameWithTeams, 'id' | 'home_team_id' | 'away_team_id'>
type Candidate = { id: string; gp: number; teamGames: number; points: number; assists: number; rebounds: number; eff: number; defense: number; stops: number; attempts: number }

export function seasonAwards(games: Game[], rows: PlayerGameStatsRow[]) {
  const byId = new Map(games.map(g => [g.id, g]))
  const schedule = new Map<string, number>()
  for (const g of byId.values()) {
    for (const team of [g.home_team_id, g.away_team_id]) schedule.set(team, (schedule.get(team) ?? 0) + 1)
  }
  const totals = new Map<string, Candidate>()
  for (const row of rows) {
    const game = byId.get(row.game_id ?? '')
    if (!row.played || !row.player_id || !game) continue
    const p = totals.get(row.player_id) ?? { id: row.player_id, gp: 0, teamGames: 0, points: 0, assists: 0, rebounds: 0, eff: 0, defense: 0, stops: 0, attempts: 0 }
    const team = row.side === 'home' ? game.home_team_id : game.away_team_id
    p.teamGames = schedule.get(team)!
    p.gp++
    const points = row.points ?? 0
    const assists = row.ast ?? 0
    const rebounds = row.reb ?? 0
    const stops = (row.stl ?? 0) + (row.blk ?? 0)
    p.points += points
    p.assists += assists
    p.rebounds += rebounds
    p.stops += stops
    p.defense += 2 * stops + (row.dreb ?? 0)
    p.eff += points + rebounds + assists + stops - (row.tov ?? 0)
      - ((row.fga ?? 0) - (row.fgm ?? 0)) - ((row.fta ?? 0) - (row.ftm ?? 0))
    // Scale weighted attempts by 25 so the 0.44 free-throw weight stays exact.
    p.attempts += 25 * (row.fga ?? 0) + 11 * (row.fta ?? 0)
    totals.set(p.id, p)
  }
  const eligible = [...totals.values()].filter(p => p.gp * 10 >= p.teamGames * 7)
  function rank(scoreOf: (p: Candidate) => number, tieOf: (p: Candidate) => number, pool = eligible) {
    const sorted = pool.map(p => ({ ...p, score: scoreOf(p), tie: tieOf(p), rank: 0 }))
      .sort((a, b) => b.score - a.score || b.tie - a.tie || a.id.localeCompare(b.id))
    sorted.forEach((p, i) => {
      const prev = sorted[i - 1]
      p.rank = prev && prev.score === p.score && prev.tie === p.tie ? prev.rank : i + 1
    })
    return sorted
  }
  const mvp = rank(p => p.eff / p.gp, p => p.gp)
  return [
    { title: 'Scoring Champion', metric: 'Points per game', rule: 'Ties favor more total points.', rows: rank(p => p.points / p.gp, p => p.points) },
    { title: 'MVP', metric: 'EFF per game played', rule: 'FIBA efficiency credits points, rebounds, assists, steals and blocks, then subtracts misses and turnovers. Ties favor more games played.', rows: mvp },
    { title: 'Defensive Player', metric: 'Defensive score per game', rule: 'Each steal and block counts twice, plus one per defensive rebound. Ties favor more combined steals and blocks.', rows: rank(p => p.defense / p.gp, p => p.stops) },
    { title: 'Mythical Five', metric: 'EFF per game played', rule: 'Top five MVP ranks, including players tied for fifth.', rows: mvp.filter(p => p.rank <= 5) },
    { title: 'Most Efficient', metric: 'True shooting %', rule: 'Points divided by twice the weighted attempts (FGA + 0.44 × FTA). Requires four weighted attempts per appearance. Ties favor more weighted attempts.', rows: rank(p => 1250 * p.points / p.attempts, p => p.attempts, eligible.filter(p => p.attempts >= 100 * p.gp)) },
    { title: 'Playmaker of the Season', metric: 'Assists per game', rule: 'Ties favor more total assists.', rows: rank(p => p.assists / p.gp, p => p.assists) },
    { title: 'Rebounding King', metric: 'Rebounds per game', rule: 'Includes offensive and defensive rebounds. Ties favor more total rebounds.', rows: rank(p => p.rebounds / p.gp, p => p.rebounds) },
  ]
}
