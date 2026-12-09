import type { PlayerWithCareer } from '../data/types'

export type SortKey = Exclude<keyof PlayerWithCareer['career'], 'player_id'>

// Highest first; players without games or a value sink to the bottom, ties fall back to name.
const statOf = (p: PlayerWithCareer, key: SortKey) =>
  (p.career.games ?? 0) > 0 ? ((p.career[key] as number | null) ?? -Infinity) : -Infinity

export const byStat = (key: SortKey) => (a: PlayerWithCareer, b: PlayerWithCareer) =>
  statOf(b, key) - statOf(a, key) || a.name.localeCompare(b.name)

// League-wide rank for a stat: ties share a rank (1, 2, 2, 4), and players with no games or no value get none.
export function rankPlayers(players: PlayerWithCareer[], key: SortKey): Map<string, number> {
  const ranks = new Map<string, number>()
  let prev: number | null = null
  let rank = 0
  players
    .filter((p) => (p.career.games ?? 0) > 0 && p.career[key] !== null)
    .sort(byStat(key))
    .forEach((p, i) => {
      const v = p.career[key] as number
      if (v !== prev) {
        rank = i + 1
        prev = v
      }
      ranks.set(p.id, rank)
    })
  return ranks
}
