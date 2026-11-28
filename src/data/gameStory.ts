import { formatPct, formatPeriod, periodDurationMs } from './rules'
import type { GameEventRow, GameWithTeams, RosterPlayer, Side } from './types'
import { formatGameClock } from '../lib/clock'
import { type Line, pointsOf } from '../lib/stats'

export interface QuarterSummary {
  period: number
  label: string
  ordinal: string
  homePts: number
  awayPts: number
  cumHome: number
  cumAway: number
  fgm: number
  fga: number
  fg3m: number
  fg3a: number
  ftm: number
  fta: number
  homeFgm: number
  homeFga: number
  awayFgm: number
  awayFga: number
  homeFouls: number
  awayFouls: number
  shotEvents: GameEventRow[]
  topScorer: { player: RosterPlayer; pts: number } | null
  narrative: string
}

export interface StandoutPlayer {
  player: RosterPlayer
  teamName: string
  teamColor: string
  line: Line
  roleLabel: string
  impact: number
}

export interface OpeningPlay {
  event: GameEventRow
  player: RosterPlayer | null
  assistPlayer: RosterPlayer | null
  teamName: string
  teamColor: string
  headline: string
  subhead: string
  detail: string
}

export interface FlowPoint {
  step: number
  progress: number
  home: number
  away: number
  period: number
}

export interface GameStoryData {
  openingPlay: OpeningPlay | null
  quarters: QuarterSummary[]
  standouts: StandoutPlayer[]
  marqueeItems: string[]
  flowPoints: FlowPoint[]
  leadChanges: number
  largestLead: { side: Side | null; margin: number }
  totalThrees: number
  totalFgm: number
  totalFga: number
  totalFtm: number
  totalFta: number
}

const ORDINALS: Record<number, string> = {
  1: 'FIRST QUARTER',
  2: 'SECOND QUARTER',
  3: 'THIRD QUARTER',
  4: 'FOURTH QUARTER',
}

function periodOrdinal(period: number, regulation: number): string {
  if (period <= regulation) return ORDINALS[period] ?? `PERIOD ${period}`
  const ot = period - regulation
  return ot === 1 ? 'OVERTIME' : `OVERTIME ${ot}`
}

export function computeGameStory(
  game: GameWithTeams,
  roster: RosterPlayer[],
  events: GameEventRow[],
  box: Map<string, Line>,
): GameStoryData {
  const active = events.filter((e) => !e.voided)
  const playerMap = new Map(roster.map((p) => [p.id, p]))

  // 1. Opening scoring play
  const firstScore = active.find((e) => pointsOf(e.type) > 0) ?? null
  let openingPlay: OpeningPlay | null = null
  if (firstScore) {
    const scorer = firstScore.player_id ? (playerMap.get(firstScore.player_id) ?? null) : null
    const assistEv =
      active.find(
        (e) =>
          e.type === 'ast' &&
          e.side === firstScore.side &&
          e.period === firstScore.period &&
          Math.abs(e.clock_ms - firstScore.clock_ms) <= 3_000,
      ) ?? null
    const assistPlayer = assistEv?.player_id ? (playerMap.get(assistEv.player_id) ?? null) : null
    const team = firstScore.side === 'home' ? game.home_team : game.away_team

    const headline =
      firstScore.type === 'fg3_made'
        ? 'Splash.'
        : firstScore.type === 'fg2_made'
          ? 'Swish.'
          : 'On the board.'
    const shotNoun =
      firstScore.type === 'fg3_made'
        ? 'three-pointer from deep'
        : firstScore.type === 'fg2_made'
          ? 'two-point bucket'
          : 'free throw'
    const subhead =
      firstScore.type === 'fg3_made'
        ? 'Nothing but net from beyond the arc.'
        : firstScore.type === 'fg2_made'
          ? 'Clean look. First points on the board.'
          : 'Early trip to the stripe sets the pace.'

    const scorerLabel = scorer ? `#${scorer.jersey_number} ${scorer.name}` : team.name
    const assistClause = assistPlayer ? `, set up by #${assistPlayer.jersey_number} ${assistPlayer.name}` : ''
    const detail = `${scorerLabel} opened the scoring for ${team.name} with a ${shotNoun}${assistClause} at ${formatGameClock(firstScore.clock_ms)} in ${formatPeriod(firstScore.period, game.rules.periods)}.`

    openingPlay = {
      event: firstScore,
      player: scorer,
      assistPlayer,
      teamName: team.name,
      teamColor: team.color,
      headline,
      subhead,
      detail,
    }
  }

  // 2. Played periods breakdown
  const maxEventPeriod = active.reduce((m, e) => Math.max(m, e.period), 0)
  const maxPeriod = Math.max(game.status === 'scheduled' ? 1 : game.period, maxEventPeriod)

  const quarters: QuarterSummary[] = []
  let cumHome = 0
  let cumAway = 0

  for (let p = 1; p <= maxPeriod; p++) {
    const pEvents = active.filter((e) => e.period === p)
    let homePts = 0
    let awayPts = 0
    let fgm = 0
    let fga = 0
    let fg3m = 0
    let fg3a = 0
    let ftm = 0
    let fta = 0
    let homeFgm = 0
    let homeFga = 0
    let awayFgm = 0
    let awayFga = 0
    let homeFouls = 0
    let awayFouls = 0
    const ptsByPlayer = new Map<string, number>()
    const shotEvents: GameEventRow[] = []

    for (const e of pEvents) {
      const pts = pointsOf(e.type)
      if (e.side === 'home') homePts += pts
      else awayPts += pts

      if (e.player_id && pts > 0) {
        ptsByPlayer.set(e.player_id, (ptsByPlayer.get(e.player_id) ?? 0) + pts)
      }

      if (e.type === 'fg2_made' || e.type === 'fg3_made') {
        fgm++
        fga++
        if (e.side === 'home') {
          homeFgm++
          homeFga++
        } else {
          awayFgm++
          awayFga++
        }
        shotEvents.push(e)
      } else if (e.type === 'fg2_miss' || e.type === 'fg3_miss') {
        fga++
        if (e.side === 'home') homeFga++
        else awayFga++
        shotEvents.push(e)
      }

      if (e.type === 'fg3_made') {
        fg3m++
        fg3a++
      } else if (e.type === 'fg3_miss') {
        fg3a++
      }

      if (e.type === 'ft_made') {
        ftm++
        fta++
        shotEvents.push(e)
      } else if (e.type === 'ft_miss') {
        fta++
        shotEvents.push(e)
      }

      if (e.type === 'foul') {
        if (e.side === 'home') homeFouls++
        else awayFouls++
      }
    }

    cumHome += homePts
    cumAway += awayPts

    let topScorer: { player: RosterPlayer; pts: number } | null = null
    for (const [pid, pts] of ptsByPlayer.entries()) {
      const pl = playerMap.get(pid)
      if (pl && (!topScorer || pts > topScorer.pts)) {
        topScorer = { player: pl, pts }
      }
    }

    const periodMargin = homePts - awayPts
    const leadTeam =
      periodMargin > 0
        ? game.home_team.name
        : periodMargin < 0
          ? game.away_team.name
          : null

    let narrative = ''
    if (pEvents.length === 0) {
      narrative =
        game.status === 'scheduled'
          ? `Tip-off upcoming between ${game.home_team.name} and ${game.away_team.name}. Official live play-by-play and shot map will stream here once the clock starts.`
          : `No scoring plays logged yet in ${formatPeriod(p, game.rules.periods)}.`
    } else {
      const opener = leadTeam
        ? `${leadTeam} won the frame ${Math.max(homePts, awayPts)}–${Math.min(homePts, awayPts)}`
        : `Both sides traded buckets evenly at ${homePts}–${awayPts}`
      const scorerNote = topScorer
        ? `, paced by #${topScorer.player.jersey_number} ${topScorer.player.name} with ${topScorer.pts} pts in the quarter`
        : ''
      const threeNote =
        fg3m >= 3 ? `. ${fg3m} three-pointers stretched the floor` : fg3m > 0 ? `. ${fg3m} made from deep` : ''
      const foulNote =
        homeFouls >= game.rules.team_foul_bonus || awayFouls >= game.rules.team_foul_bonus
          ? ' with bonus pressure at the stripe.'
          : '.'
      narrative = `${opener}${scorerNote}${threeNote}${foulNote}`
    }

    quarters.push({
      period: p,
      label: formatPeriod(p, game.rules.periods),
      ordinal: periodOrdinal(p, game.rules.periods),
      homePts,
      awayPts,
      cumHome,
      cumAway,
      fgm,
      fga,
      fg3m,
      fg3a,
      ftm,
      fta,
      homeFgm,
      homeFga,
      awayFgm,
      awayFga,
      homeFouls,
      awayFouls,
      shotEvents,
      topScorer,
      narrative,
    })
  }

  // 3. Cumulative score flow chart points, lead changes, largest lead
  const flowPoints: FlowPoint[] = [{ step: 0, progress: 0, home: 0, away: 0, period: 1 }]
  let runHome = 0
  let runAway = 0
  let prevLeader: Side | null = null
  let leadChanges = 0
  let largestLead: { side: Side | null; margin: number } = { side: null, margin: 0 }

  const totalSpanPeriods = Math.max(maxPeriod, 1)
  const scoreEvents = active.filter((e) => pointsOf(e.type) > 0)

  scoreEvents.forEach((e, idx) => {
    const pts = pointsOf(e.type)
    if (e.side === 'home') runHome += pts
    else runAway += pts

    const leader: Side | null = runHome > runAway ? 'home' : runAway > runHome ? 'away' : null
    if (leader && prevLeader && leader !== prevLeader) leadChanges++
    if (leader) prevLeader = leader

    const margin = Math.abs(runHome - runAway)
    if (margin > largestLead.margin && leader) {
      largestLead = { side: leader, margin }
    }

    const dur = Math.max(periodDurationMs(e.period, game.rules), 1)
    const elapsedInPeriod = Math.max(0, Math.min(1, 1 - e.clock_ms / dur))
    const progress = (e.period - 1 + elapsedInPeriod) / totalSpanPeriods

    flowPoints.push({
      step: idx + 1,
      progress,
      home: runHome,
      away: runAway,
      period: e.period,
    })
  })

  // 4. Standout players
  const ranked: StandoutPlayer[] = roster
    .map((p) => {
      const line = box.get(p.id)
      if (!line) return null
      const impact =
        line.points + line.reb * 1.2 + line.ast * 1.5 + (line.stl + line.blk) * 2 - line.tov * 0.8
      const team = p.side === 'home' ? game.home_team : game.away_team
      return {
        player: p,
        teamName: team.name,
        teamColor: team.color,
        line,
        roleLabel: '',
        impact,
      }
    })
    .filter((x): x is StandoutPlayer => x !== null)
    .sort((a, b) => b.line.points - a.line.points || b.impact - a.impact)

  const standouts = ranked.slice(0, 3).map((item, idx) => {
    let roleLabel = idx === 0 ? 'LEADING SCORER' : 'KEY CONTRIBUTOR'
    if (idx > 0) {
      if (item.line.ast >= 2 && item.line.ast >= item.line.reb) roleLabel = 'PLAYMAKER'
      else if (item.line.reb >= 3) roleLabel = 'GLASS ANCHOR'
      else if (item.line.stl + item.line.blk >= 2) roleLabel = 'DEFENSIVE SPARK'
      else if (item.line.fg3m >= 2) roleLabel = 'PERIMETER THREAT'
    }
    return { ...item, roleLabel }
  })

  // 5. Totals & Marquee
  const totalFgm = quarters.reduce((s, q) => s + q.fgm, 0)
  const totalFga = quarters.reduce((s, q) => s + q.fga, 0)
  const totalThrees = quarters.reduce((s, q) => s + q.fg3m, 0)
  const totalFtm = quarters.reduce((s, q) => s + q.ftm, 0)
  const totalFta = quarters.reduce((s, q) => s + q.fta, 0)

  const top = standouts[0]
  const marqueeItems = [
    `${game.home_team.name.toUpperCase()} ${game.home_points} — ${game.away_points} ${game.away_team.name.toUpperCase()}`,
    game.status === 'live'
      ? `LIVE IN ${formatPeriod(game.period, game.rules.periods)} · COURT-SIDE SYNC`
      : game.status === 'final'
        ? `OFFICIAL FINAL RECAP · ${formatPeriod(game.period, game.rules.periods)}`
        : 'SCHEDULED INTRAMURAL FIXTURE',
    top && top.line.points > 0
      ? `HIGH SCORER · #${top.player.jersey_number} ${top.player.name.toUpperCase()} (${top.line.points} PTS)`
      : 'iGAMES BASKETBALL · iACADEMY',
    `${totalFgm}-${totalFga} COMBINED FIELD GOALS`,
    `${totalThrees} THREE-POINTERS MADE`,
    totalFta > 0 ? `${totalFtm}-${totalFta} FREE THROWS (${formatPct(totalFtm / totalFta)})` : 'FIBA 4×10M · 24S SHOT CLOCK',
    leadChanges > 0 ? `${leadChanges} LEAD ${leadChanges === 1 ? 'CHANGE' : 'CHANGES'}` : 'ORGANIZED BY ISO · iACADEMY',
  ]

  return {
    openingPlay,
    quarters,
    standouts,
    marqueeItems,
    flowPoints,
    leadChanges,
    largestLead,
    totalThrees,
    totalFgm,
    totalFga,
    totalFtm,
    totalFta,
  }
}
