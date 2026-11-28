import { generateFibaShotCoords, isFieldGoalType } from './courtSvg'
import { DEFAULT_FIBA_RULES } from './rules'
import type { EventType, GameEventRow, GamePlayerRow, GameRow, PlayerRow, Side, TeamRow } from './types'

export const SEED_IDS = {
  teams: {
    ravens: '00000000-0000-0000-0000-0000000000a1',
    hornets: '00000000-0000-0000-0000-0000000000b1',
    falcons: '00000000-0000-0000-0000-0000000000c1',
    wolves: '00000000-0000-0000-0000-0000000000d1',
  },
  games: {
    live: '00000000-0000-0000-0000-000000000002',
    scheduled: '00000000-0000-0000-0000-000000000001',
    final: '00000000-0000-0000-0000-000000000003',
  },
} as const

export function createSeedData(): {
  teams: TeamRow[]
  players: PlayerRow[]
  games: GameRow[]
  gamePlayers: GamePlayerRow[]
  events: GameEventRow[]
  initialPins: { gameId: string; side: Side; pin: string }[]
} {
  const teams: TeamRow[] = [
    { id: SEED_IDS.teams.ravens, name: 'Ravens', color: '#1f4e9c' },
    { id: SEED_IDS.teams.hornets, name: 'Hornets', color: '#d98c00' },
    { id: SEED_IDS.teams.falcons, name: 'Harbor Falcons', color: '#b91c1c' },
    { id: SEED_IDS.teams.wolves, name: 'Northside Wolves', color: '#0f766e' },
  ]

  const rosterSpecs: { teamId: string; prefix: string; players: [number, string][] }[] = [
    {
      teamId: SEED_IDS.teams.ravens,
      prefix: '10000000-0000-0000-0000-000000000a',
      players: [
        [3, 'Marcus Cole'],
        [6, 'Devon Brooks'],
        [9, 'Tariq Mensah'],
        [12, 'Julian Park'],
        [15, 'Andre Vasquez'],
        [18, 'Lukas Lindqvist'],
        [21, 'Caleb Okafor'],
        [24, 'Noah Reyes'],
      ],
    },
    {
      teamId: SEED_IDS.teams.hornets,
      prefix: '10000000-0000-0000-0000-000000000b',
      players: [
        [1, 'Malik Carter'],
        [4, 'Jalen Pierce'],
        [7, 'Mateo Silva'],
        [11, 'Kieran Walsh'],
        [14, 'Dante Morales'],
        [20, 'Samir Patel'],
        [23, 'Owen Grant'],
        [30, 'Xavier Chen'],
      ],
    },
    {
      teamId: SEED_IDS.teams.falcons,
      prefix: '10000000-0000-0000-0000-000000000c',
      players: [
        [2, 'Eliot Navarro'],
        [5, 'Jordan Hayes'],
        [8, 'Roman Petrov'],
        [10, 'Chris Boateng'],
        [13, 'Toby Kim'],
        [22, 'Victor Alvarez'],
        [33, 'Benji Foster'],
      ],
    },
    {
      teamId: SEED_IDS.teams.wolves,
      prefix: '10000000-0000-0000-0000-000000000d',
      players: [
        [0, 'Isaiah Mercer'],
        [4, 'Liam Gallagher'],
        [9, 'Kenji Sato'],
        [16, 'Gabriel Costa'],
        [19, 'Miles Bennett'],
        [25, 'Hector Ruiz'],
        [34, 'Soren Bakke'],
      ],
    },
  ]

  const players: PlayerRow[] = []
  const byTeam = new Map<string, PlayerRow[]>()

  for (const spec of rosterSpecs) {
    const teamList: PlayerRow[] = []
    spec.players.forEach(([jersey, name], idx) => {
      const p: PlayerRow = {
        id: `${spec.prefix}${String(idx + 1).padStart(2, '0')}`,
        name,
        jersey_number: jersey,
        team_id: spec.teamId,
      }
      players.push(p)
      teamList.push(p)
    })
    byTeam.set(spec.teamId, teamList)
  }

  const ravens = byTeam.get(SEED_IDS.teams.ravens)!
  const hornets = byTeam.get(SEED_IDS.teams.hornets)!
  const falcons = byTeam.get(SEED_IDS.teams.falcons)!
  const wolves = byTeam.get(SEED_IDS.teams.wolves)!

  const now = Date.now()
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString()

  const games: GameRow[] = [
    // Live featured game: Ravens vs Hornets in Q3 with 4:18 remaining
    {
      id: SEED_IDS.games.live,
      home_team_id: SEED_IDS.teams.ravens,
      away_team_id: SEED_IDS.teams.hornets,
      status: 'live',
      rules: { ...DEFAULT_FIBA_RULES },
      period: 3,
      clock_ms: 258_000,
      shot_clock_ms: 17_000,
      possession: 'home',
      on_court_home: ravens.slice(0, 5).map((p) => p.id),
      on_court_away: hornets.slice(0, 5).map((p) => p.id),
      scheduled_at: iso(-45 * 60_000),
      started_at: iso(-42 * 60_000),
      ended_at: null,
      created_at: iso(-2 * 86_400_000),
    },
    // Scheduled game matching supabase/seed.sql UUID
    {
      id: SEED_IDS.games.scheduled,
      home_team_id: SEED_IDS.teams.falcons,
      away_team_id: SEED_IDS.teams.wolves,
      status: 'scheduled',
      rules: { ...DEFAULT_FIBA_RULES },
      period: 1,
      clock_ms: DEFAULT_FIBA_RULES.period_ms,
      shot_clock_ms: DEFAULT_FIBA_RULES.shot_ms,
      possession: null,
      on_court_home: falcons.slice(0, 5).map((p) => p.id),
      on_court_away: wolves.slice(0, 5).map((p) => p.id),
      scheduled_at: iso(90 * 60_000),
      started_at: null,
      ended_at: null,
      created_at: iso(-86_400_000),
    },
    // Completed game for rich career stats & history
    {
      id: SEED_IDS.games.final,
      home_team_id: SEED_IDS.teams.ravens,
      away_team_id: SEED_IDS.teams.falcons,
      status: 'final',
      rules: { ...DEFAULT_FIBA_RULES },
      period: 4,
      clock_ms: 0,
      shot_clock_ms: 0,
      possession: 'away',
      on_court_home: ravens.slice(0, 5).map((p) => p.id),
      on_court_away: falcons.slice(0, 5).map((p) => p.id),
      scheduled_at: iso(-3 * 86_400_000),
      started_at: iso(-3 * 86_400_000),
      ended_at: iso(-3 * 86_400_000 + 95 * 60_000),
      created_at: iso(-5 * 86_400_000),
    },
  ]

  const gamePlayers: GamePlayerRow[] = [
    ...ravens.map((p): GamePlayerRow => ({ game_id: SEED_IDS.games.live, player_id: p.id, side: 'home' })),
    ...hornets.map((p): GamePlayerRow => ({ game_id: SEED_IDS.games.live, player_id: p.id, side: 'away' })),
    ...falcons.map((p): GamePlayerRow => ({ game_id: SEED_IDS.games.scheduled, player_id: p.id, side: 'home' })),
    ...wolves.map((p): GamePlayerRow => ({ game_id: SEED_IDS.games.scheduled, player_id: p.id, side: 'away' })),
    ...ravens.map((p): GamePlayerRow => ({ game_id: SEED_IDS.games.final, player_id: p.id, side: 'home' })),
    ...falcons.map((p): GamePlayerRow => ({ game_id: SEED_IDS.games.final, player_id: p.id, side: 'away' })),
  ]

  const events: GameEventRow[] = []
  let seq = 1
  const pushEvent = (
    gameId: string,
    side: Side,
    playerId: string | null,
    type: EventType,
    period: number,
    clockMs: number,
    onHome: PlayerRow[],
    onAway: PlayerRow[],
    baseOffsetMs: number,
    voided = false,
  ) => {
    const id = `20000000-0000-0000-0000-${String(seq).padStart(12, '0')}`
    const shot = isFieldGoalType(type) ? generateFibaShotCoords(id, type) : null
    events.push({
      id,
      game_id: gameId,
      side,
      player_id: playerId,
      type,
      period,
      clock_ms: clockMs,
      on_court_home: onHome.map((p) => p.id),
      on_court_away: onAway.map((p) => p.id),
      shot_x: shot ? shot.x : null,
      shot_y: shot ? shot.y : null,
      voided,
      created_at: iso(baseOffsetMs + seq * 15_000),
    })
    seq++
  }

  // Live Game (Ravens vs Hornets) events across Q1, Q2, Q3
  const rStart = ravens.slice(0, 5)
  const rBenchMix = [ravens[0], ravens[1], ravens[5], ravens[6], ravens[7]]
  const hStart = hornets.slice(0, 5)
  const hBenchMix = [hornets[0], hornets[2], hornets[5], hornets[6], hornets[7]]

  const liveScript: Array<[Side, PlayerRow | null, EventType, number, number, PlayerRow[], PlayerRow[], boolean?]> = [
    // Q1
    ['home', ravens[0], 'fg3_made', 1, 565_000, rStart, hStart],
    ['home', ravens[1], 'ast', 1, 565_000, rStart, hStart],
    ['away', hornets[0], 'fg2_made', 1, 540_000, rStart, hStart],
    ['home', ravens[2], 'fg2_miss', 1, 512_000, rStart, hStart],
    ['away', hornets[4], 'dreb', 1, 510_000, rStart, hStart],
    ['away', hornets[1], 'fg3_made', 1, 492_000, rStart, hStart],
    ['away', hornets[0], 'ast', 1, 492_000, rStart, hStart],
    ['home', ravens[4], 'fg2_made', 1, 455_000, rStart, hStart],
    ['away', hornets[3], 'foul', 1, 455_000, rStart, hStart],
    ['home', ravens[4], 'ft_made', 1, 455_000, rStart, hStart],
    ['away', hornets[2], 'tov', 1, 420_000, rStart, hStart],
    ['home', ravens[1], 'stl', 1, 420_000, rStart, hStart],
    ['home', ravens[1], 'fg2_made', 1, 412_000, rStart, hStart],
    ['away', hornets[0], 'fg2_made', 1, 360_000, rBenchMix, hStart],
    ['home', ravens[5], 'fg3_made', 1, 315_000, rBenchMix, hBenchMix],
    ['away', hornets[5], 'fg2_miss', 1, 270_000, rBenchMix, hBenchMix],
    ['away', hornets[6], 'oreb', 1, 268_000, rBenchMix, hBenchMix],
    ['away', hornets[6], 'fg2_made', 1, 265_000, rBenchMix, hBenchMix],
    ['home', ravens[6], 'foul', 1, 180_000, rBenchMix, hBenchMix],
    ['away', hornets[0], 'ft_made', 1, 180_000, rBenchMix, hBenchMix],
    ['away', hornets[0], 'ft_made', 1, 180_000, rBenchMix, hBenchMix],
    ['home', ravens[0], 'fg2_made', 1, 110_000, rStart, hBenchMix],
    ['away', hornets[7], 'fg3_made', 1, 48_000, rStart, hBenchMix],
    ['home', ravens[2], 'fg2_made', 1, 12_000, rStart, hStart],
    // Q2
    ['away', hornets[1], 'fg2_made', 2, 570_000, rStart, hStart],
    ['home', ravens[3], 'fg3_miss', 2, 530_000, rStart, hStart],
    ['home', ravens[4], 'oreb', 2, 528_000, rStart, hStart],
    ['home', ravens[4], 'fg2_made', 2, 525_000, rStart, hStart],
    ['away', hornets[2], 'fg3_made', 2, 480_000, rStart, hStart],
    ['home', ravens[0], 'fg2_made', 2, 430_000, rStart, hStart],
    ['home', ravens[2], 'blk', 2, 390_000, rStart, hStart],
    ['away', hornets[4], 'fg2_miss', 2, 390_000, rStart, hStart],
    ['home', ravens[3], 'dreb', 2, 388_000, rStart, hStart],
    ['home', ravens[0], 'fg3_made', 2, 375_000, rStart, hStart],
    ['home', ravens[3], 'ast', 2, 375_000, rStart, hStart],
    ['away', null, 'timeout', 2, 372_000, rStart, hStart],
    ['away', hornets[0], 'fg3_made', 2, 310_000, rBenchMix, hStart],
    ['home', ravens[7], 'fg2_made', 2, 260_000, rBenchMix, hBenchMix],
    ['away', hornets[1], 'fg2_made', 2, 200_000, rBenchMix, hBenchMix],
    ['home', ravens[1], 'fg3_made', 2, 145_000, rStart, hStart],
    ['away', hornets[4], 'fg2_made', 2, 95_000, rStart, hStart],
    ['home', ravens[2], 'foul', 2, 95_000, rStart, hStart],
    ['away', hornets[4], 'ft_miss', 2, 95_000, rStart, hStart],
    ['home', ravens[4], 'dreb', 2, 93_000, rStart, hStart],
    ['home', ravens[0], 'ft_made', 2, 32_000, rStart, hStart],
    ['home', ravens[0], 'ft_made', 2, 32_000, rStart, hStart],
    ['away', hornets[3], 'foul', 2, 32_000, rStart, hStart],
    // Q3 (currently live at 4:18; Hornets near bonus with 4 fouls!)
    ['home', ravens[2], 'fg3_made', 3, 560_000, rStart, hStart],
    ['home', ravens[0], 'ast', 3, 560_000, rStart, hStart],
    ['away', hornets[0], 'fg2_made', 3, 520_000, rStart, hStart],
    ['away', hornets[3], 'foul', 3, 470_000, rStart, hStart],
    ['home', ravens[4], 'ft_made', 3, 470_000, rStart, hStart],
    ['home', ravens[4], 'ft_miss', 3, 470_000, rStart, hStart],
    ['away', hornets[4], 'dreb', 3, 468_000, rStart, hStart],
    ['away', hornets[1], 'fg3_made', 3, 430_000, rStart, hStart],
    ['away', hornets[2], 'foul', 3, 395_000, rStart, hStart],
    ['home', ravens[1], 'fg2_made', 3, 360_000, rStart, hStart],
    ['away', hornets[0], 'tov', 3, 330_000, rStart, hStart],
    ['home', ravens[0], 'stl', 3, 330_000, rStart, hStart],
    ['away', hornets[4], 'foul', 3, 315_000, rStart, hStart],
    ['home', ravens[0], 'fg2_made', 3, 315_000, rStart, hStart],
    ['away', hornets[1], 'foul', 3, 285_000, rStart, hStart],
    ['home', ravens[2], 'ft_made', 3, 285_000, rStart, hStart],
    ['home', ravens[2], 'ft_made', 3, 285_000, rStart, hStart],
    ['home', ravens[3], 'foul', 3, 270_000, rStart, hStart],
    ['away', hornets[0], 'fg2_made', 3, 266_000, rStart, hStart],
    // One voided mistake to show undo log fidelity
    ['home', ravens[0], 'fg3_made', 3, 262_000, rStart, hStart, true],
  ]

  for (const [side, player, type, period, clockMs, onH, onA, voided] of liveScript) {
    pushEvent(SEED_IDS.games.live, side, player?.id ?? null, type, period, clockMs, onH, onA, -40 * 60_000, Boolean(voided))
  }

  // Final Game (Ravens vs Harbor Falcons) — Ravens won 68-61
  const fStart = falcons.slice(0, 5)
  const finalScript: Array<[Side, PlayerRow | null, EventType, number, number]> = [
    ['home', ravens[0], 'fg3_made', 1, 550_000],
    ['home', ravens[0], 'fg2_made', 1, 480_000],
    ['home', ravens[1], 'fg2_made', 1, 410_000],
    ['home', ravens[4], 'fg2_made', 1, 300_000],
    ['home', ravens[4], 'dreb', 1, 290_000],
    ['home', ravens[2], 'fg3_made', 1, 180_000],
    ['home', ravens[0], 'ast', 1, 180_000],
    ['home', ravens[5], 'fg2_made', 1, 60_000],
    ['away', falcons[0], 'fg3_made', 1, 520_000],
    ['away', falcons[1], 'fg2_made', 1, 440_000],
    ['away', falcons[2], 'fg2_made', 1, 340_000],
    ['away', falcons[0], 'fg2_made', 1, 220_000],
    ['away', falcons[3], 'fg3_made', 1, 90_000],
    ['away', falcons[4], 'dreb', 1, 40_000],

    ['home', ravens[0], 'fg3_made', 2, 510_000],
    ['home', ravens[1], 'fg3_made', 2, 420_000],
    ['home', ravens[3], 'fg2_made', 2, 330_000],
    ['home', ravens[4], 'fg2_made', 2, 240_000],
    ['home', ravens[2], 'fg2_made', 2, 160_000],
    ['home', ravens[2], 'ft_made', 2, 160_000],
    ['home', ravens[1], 'ast', 2, 240_000],
    ['away', falcons[1], 'fg3_made', 2, 490_000],
    ['away', falcons[0], 'fg2_made', 2, 390_000],
    ['away', falcons[4], 'fg2_made', 2, 290_000],
    ['away', falcons[2], 'fg3_made', 2, 175_000],
    ['away', falcons[5], 'fg2_made', 2, 55_000],

    ['home', ravens[0], 'fg2_made', 3, 530_000],
    ['home', ravens[0], 'fg2_miss', 3, 470_000],
    ['home', ravens[4], 'oreb', 3, 468_000],
    ['home', ravens[4], 'fg2_made', 3, 465_000],
    ['home', ravens[1], 'fg2_made', 3, 380_000],
    ['home', ravens[2], 'fg3_made', 3, 280_000],
    ['home', ravens[6], 'fg2_made', 3, 120_000],
    ['away', falcons[0], 'fg3_made', 3, 500_000],
    ['away', falcons[1], 'fg2_made', 3, 400_000],
    ['away', falcons[3], 'fg2_made', 3, 300_000],
    ['away', falcons[2], 'fg2_made', 3, 200_000],
    ['away', falcons[0], 'ft_made', 3, 110_000],
    ['away', falcons[0], 'ft_made', 3, 110_000],
    ['away', falcons[1], 'ast', 3, 300_000],

    ['home', ravens[0], 'fg3_made', 4, 490_000],
    ['home', ravens[4], 'fg2_made', 4, 380_000],
    ['home', ravens[1], 'fg2_made', 4, 280_000],
    ['home', ravens[2], 'fg2_made', 4, 170_000],
    ['home', ravens[0], 'ft_made', 4, 42_000],
    ['home', ravens[0], 'ft_made', 4, 42_000],
    ['home', ravens[3], 'stl', 4, 90_000],
    ['away', falcons[0], 'fg3_made', 4, 460_000],
    ['away', falcons[1], 'fg2_made', 4, 350_000],
    ['away', falcons[2], 'fg2_made', 4, 240_000],
    ['away', falcons[4], 'fg2_made', 4, 150_000],
    ['away', falcons[0], 'fg2_made', 4, 65_000],
    ['away', falcons[3], 'foul', 4, 42_000],
  ]

  for (const [side, player, type, period, clockMs] of finalScript) {
    pushEvent(SEED_IDS.games.final, side, player?.id ?? null, type, period, clockMs, rStart, fStart, -3 * 86_400_000)
  }

  return {
    teams,
    players,
    games,
    gamePlayers,
    events,
    // Pre-generate demo PINs for the live game so scorer views work immediately too
    initialPins: [
      { gameId: SEED_IDS.games.live, side: 'home', pin: '2401' },
      { gameId: SEED_IDS.games.live, side: 'away', pin: '2402' },
    ],
  }
}
