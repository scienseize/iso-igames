import { type FormEvent, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { SeasonAwards } from './SeasonAwards'
import { AppShell } from '../components/AppShell'
import { StatusBadge } from '../components/StatusBadge'
import { TeamBadge } from '../components/TeamBadge'
import { DEFAULT_FIBA_RULES, RULE_PRESETS } from '../data/rules'
import type { GameRules, GameUpdate, GameWithTeams, PlayerRow, TeamRow } from '../data/types'
import { useDataSource, useGames, useOrganizerAuth, usePlayers, useTeams } from '../state/hooks'

const TEAM_SWATCHES = ['#1f4e9c', '#d98c00', '#b91c1c', '#0f766e', '#1f6b3a', '#0369a1', '#9f1239', '#262626']

/** An ISO time as a datetime-local value, in this browser's time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/** The preset these rules match, or '' for custom ones. */
function presetFor(rules: GameRules): string {
  const keys = Object.keys(DEFAULT_FIBA_RULES) as (keyof GameRules)[]
  return Object.entries(RULE_PRESETS).find(([, p]) => keys.every((k) => p.rules[k] === rules[k]))?.[0] ?? ''
}

export function AdminPage() {
  const ds = useDataSource()
  const { user, isOrganizer, signIn, signOut } = useOrganizerAuth()
  const { teams } = useTeams()
  const { players } = usePlayers()
  const { games, loading: gamesLoading, error: gamesError } = useGames()

  const [tab, setTab] = useState<'games' | 'teams' | 'players' | 'awards'>('games')
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [loginEmail, setLoginEmail] = useState('iso@iacademy.edu.ph')
  const [loginPassword, setLoginPassword] = useState('')
  const loginEmailRef = useRef<HTMLInputElement>(null)

  // Team form: adds a team, or edits the one in editingTeamId
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null)
  const teamNameRef = useRef<HTMLInputElement>(null)
  const [teamName, setTeamName] = useState('')
  const [teamColor, setTeamColor] = useState('#1f4e9c')

  // Player form: adds a player, or edits the one in editingPlayerId
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null)
  const playerNameRef = useRef<HTMLInputElement>(null)
  const [playerName, setPlayerName] = useState('')
  const [playerJersey, setPlayerJersey] = useState('')
  const [playerTeamId, setPlayerTeamId] = useState('')

  // Game form: schedules a new game, or edits the scheduled game in editingGameId
  const [editingGameId, setEditingGameId] = useState<string | null>(null)
  const homeTeamRef = useRef<HTMLSelectElement>(null)
  const [homeTeamId, setHomeTeamId] = useState('')
  const [awayTeamId, setAwayTeamId] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [presetKey, setPresetKey] = useState('fiba')
  const [rules, setRules] = useState<GameRules>({ ...DEFAULT_FIBA_RULES })

  // Roster editor
  const [editingRosterGameId, setEditingRosterGameId] = useState<string | null>(null)
  const [homeRosterIds, setHomeRosterIds] = useState<string[]>([])
  const [awayRosterIds, setAwayRosterIds] = useState<string[]>([])

  const showMessage = (kind: 'success' | 'error', text: string) => {
    setFeedback({ kind, text })
  }

  /** With a password, signs in; without one, emails a link. */
  const handleSignIn = async (password?: string) => {
    try {
      const signedIn = await signIn(loginEmail, password)
      setLoginPassword('')
      if (signedIn || password) showMessage('success', 'Signed in.')
      else showMessage('success', `Check ${loginEmail.trim()} for a sign-in link.`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Sign-in failed.')
    }
  }

  const resetTeamForm = () => {
    setEditingTeamId(null)
    setTeamName('')
    setTeamColor('#1f4e9c')
  }

  const startEditTeam = (t: TeamRow) => {
    setEditingTeamId(t.id)
    setTeamName(t.name)
    setTeamColor(t.color)
    teamNameRef.current?.focus()
  }

  const handleSaveTeam = async (e: FormEvent) => {
    e.preventDefault()
    const input = { name: teamName, color: teamColor }
    try {
      if (editingTeamId) {
        const saved = await ds.updateTeam(editingTeamId, input)
        resetTeamForm()
        showMessage('success', `Saved team "${saved.name}".`)
      } else {
        const created = await ds.createTeam(input)
        setTeamName('')
        showMessage('success', `Created team "${created.name}".`)
      }
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not save team.')
    }
  }

  const handleDeleteTeam = async (id: string, name: string) => {
    try {
      await ds.deleteTeam(id)
      if (editingTeamId === id) resetTeamForm()
      showMessage('success', `Deleted team "${name}".`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not delete team.')
    }
  }

  const resetPlayerForm = () => {
    setEditingPlayerId(null)
    setPlayerName('')
    setPlayerJersey('')
    setPlayerTeamId('')
  }

  const startEditPlayer = (p: PlayerRow) => {
    setEditingPlayerId(p.id)
    setPlayerName(p.name)
    setPlayerJersey(p.jersey_number?.toString() ?? '')
    setPlayerTeamId(p.team_id ?? '')
    playerNameRef.current?.focus()
  }

  const handleSavePlayer = async (e: FormEvent) => {
    e.preventDefault()
    const input = {
      name: playerName,
      jersey_number: playerJersey.trim() === '' ? null : Number(playerJersey),
      team_id: playerTeamId || null,
    }
    try {
      if (editingPlayerId) {
        const saved = await ds.updatePlayer(editingPlayerId, input)
        resetPlayerForm()
        showMessage('success', `Saved player "${saved.name}".`)
      } else {
        const created = await ds.createPlayer(input)
        setPlayerName('')
        setPlayerJersey('')
        showMessage('success', `Added player "${created.name}".`)
      }
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not save player.')
    }
  }

  const handleDeletePlayer = async (id: string, name: string) => {
    try {
      await ds.deletePlayer(id)
      if (editingPlayerId === id) resetPlayerForm()
      showMessage('success', `Deleted player "${name}".`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not delete player.')
    }
  }

  const handlePresetChange = (key: string) => {
    setPresetKey(key)
    const found = RULE_PRESETS[key]
    if (found) setRules({ ...found.rules })
  }

  const handleCreateGame = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const effectiveHome = homeTeamId || teams[0]?.id || ''
      const effectiveAway = awayTeamId || teams[1]?.id || ''
      if (!effectiveHome || !effectiveAway) {
        showMessage('error', 'Create at least two teams before scheduling a game.')
        return
      }
      const created = await ds.createGame({
        home_team_id: effectiveHome,
        away_team_id: effectiveAway,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : new Date().toISOString(),
        rules,
      })
      showMessage('success', `Scheduled new game (${created.id.slice(0, 8)}).`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not create game.')
    }
  }

  const resetGameForm = () => {
    setEditingGameId(null)
    setHomeTeamId('')
    setAwayTeamId('')
    setScheduledAt('')
    handlePresetChange('fiba')
  }

  const startEditGame = (g: GameWithTeams) => {
    setEditingGameId(g.id)
    setHomeTeamId(g.home_team_id)
    setAwayTeamId(g.away_team_id)
    setScheduledAt(toLocalInput(g.scheduled_at))
    setPresetKey(presetFor(g.rules))
    setRules({ ...g.rules })
    homeTeamRef.current?.focus() // also scrolls the form into view on phones
  }

  /** Read fresh: the console may have started the game since this page loaded it. */
  const loadScheduled = async (gameId: string) => {
    const bundle = await ds.getGameBundle(gameId)
    if (!bundle) throw new Error('This game no longer exists.')
    if (bundle.game.status !== 'scheduled') {
      throw new Error('This game has already started, so it can\'t be edited or deleted.')
    }
    return bundle
  }

  const handleUpdateGame = async (e: FormEvent) => {
    e.preventDefault()
    if (!editingGameId) return
    try {
      const { game, roster, events } = await loadScheduled(editingGameId)
      const patch: GameUpdate = {
        home_team_id: homeTeamId,
        away_team_id: awayTeamId,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        rules,
      }
      // The saved clocks were set from the old rules.
      if (rules.period_ms !== game.rules.period_ms) patch.clock_ms = rules.period_ms
      if (rules.shot_ms !== game.rules.shot_ms) patch.shot_clock_ms = rules.shot_ms

      if (homeTeamId === game.home_team_id && awayTeamId === game.away_team_id) {
        await ds.updateGame(game.id, patch)
      } else {
        if (events.some((ev) => !ev.voided)) throw new Error('This game already has stats, so its teams can\'t change.')
        // A team that stays in the game keeps its roster and lineup, even when it changes sides.
        const squad = (teamId: string) => {
          const side = teamId === game.home_team_id ? 'home' : teamId === game.away_team_id ? 'away' : null
          if (side) {
            return { ids: roster.filter((p) => p.side === side).map((p) => p.id), lineup: game[`on_court_${side}`] }
          }
          const ids = players.filter((p) => p.team_id === teamId).map((p) => p.id)
          return { ids, lineup: ids.slice(0, 5) }
        }
        const home = squad(homeTeamId)
        const away = squad(awayTeamId)
        await ds.updateGame(game.id, { ...patch, on_court_home: home.lineup, on_court_away: away.lineup })
        try {
          await ds.replaceGameRosters(game.id, {
            homePlayerIds: home.ids,
            awayPlayerIds: away.ids.filter((id) => !home.ids.includes(id)),
          })
        } catch (err) {
          // Two requests, no transaction: put the game back so it doesn't keep the old teams' rosters.
          const { home_team_id, away_team_id, scheduled_at, clock_ms, shot_clock_ms, on_court_home, on_court_away } = game
          await ds.updateGame(game.id, {
            home_team_id, away_team_id, scheduled_at, clock_ms, shot_clock_ms, on_court_home, on_court_away,
            rules: game.rules,
          })
          throw err
        }
        if (editingRosterGameId === game.id) setEditingRosterGameId(null) // it holds the old rosters
      }
      resetGameForm()
      showMessage('success', 'Saved game changes.')
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not save the game.')
    }
  }

  const handleDeleteGame = async (g: GameWithTeams) => {
    const matchup = `${g.home_team.name} vs ${g.away_team.name}`
    if (!window.confirm(`Delete ${matchup}? Its rosters and scorer PINs go too. This can't be undone.`)) return
    try {
      await loadScheduled(g.id)
      await ds.deleteGame(g.id)
      if (editingGameId === g.id) resetGameForm()
      showMessage('success', `Deleted ${matchup}.`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not delete game.')
    }
  }

  const openRosterEditor = async (gameId: string) => {
    const bundle = await ds.getGameBundle(gameId)
    if (!bundle) return
    setEditingRosterGameId(gameId)
    setHomeRosterIds(bundle.roster.filter((r) => r.side === 'home').map((r) => r.id))
    setAwayRosterIds(bundle.roster.filter((r) => r.side === 'away').map((r) => r.id))
  }

  const saveRosterEditor = async () => {
    if (!editingRosterGameId) return
    try {
      await ds.replaceGameRosters(editingRosterGameId, { homePlayerIds: homeRosterIds, awayPlayerIds: awayRosterIds })
      setEditingRosterGameId(null)
      showMessage('success', 'Saved game rosters.')
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not save rosters.')
    }
  }

  const toggleInList = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id]

  const editingGame = games.find((g) => g.id === editingRosterGameId) ?? null
  /** A team's players, plus anyone already on its roster for this game. */
  const squadOf = (teamId: string, rosterIds: string[]) =>
    players.filter((p) => p.team_id === teamId || rosterIds.includes(p.id))

  return (
    <AppShell>
      <div className="page-header stage-enter">
        {isOrganizer ? (
          // Organizers know where they are; the heading stays for screen readers only.
          <h1 className="sr-only">Admin</h1>
        ) : (
          <div>
            <h1 className="page-title">Organizer sign-in</h1>
            <p className="page-subtitle">
              For ISO organizers who run games. Scores and stats are public on the Games and Players pages.
            </p>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {isOrganizer && user ? (
            // Sign out lives in the header for organizers.
            <span className="section-meta">
              Signed in as <strong style={{ color: 'var(--p-ink)' }}>{user.email}</strong>
            </span>
          ) : user ? (
            <>
              <span className="section-meta">
                Signed in as <strong style={{ color: 'var(--p-ink)' }}>{user.email}</strong>, not an organizer
              </span>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => void signOut()}>
                Sign out
              </button>
            </>
          ) : null}
        </div>
      </div>

      {!user && (
        <section className="panel panel-pad" style={{ marginBottom: 24, maxWidth: 400 }}>
          {ds.mode === 'mock' && (
            <p style={{ margin: '0 0 16px', fontSize: 'var(--t-small)', color: 'var(--p-muted)' }}>
              In mock mode, enter any email to unlock organizer actions
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void handleSignIn(loginPassword)
            }}
            style={{ display: 'grid', gap: 16 }}
          >
            <div className="field">
              <label htmlFor="login-email">Organizer email</label>
              <input
                id="login-email"
                ref={loginEmailRef}
                type="email"
                className="input"
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                required
              />
            </div>
            {ds.mode !== 'mock' && (
              <div className="field">
                <label htmlFor="login-password">Password</label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                />
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button type="submit" className="btn btn-primary">
                {ds.mode === 'mock' ? 'Sign in as organizer' : 'Sign in'}
              </button>
              {ds.mode !== 'mock' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    if (loginEmailRef.current?.reportValidity()) void handleSignIn()
                  }}
                >
                  Email me a link instead
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {feedback && (
        <div
          className={`alert ${feedback.kind === 'error' ? 'alert-error' : 'alert-success'}`}
          style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setFeedback(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Management tools exist only for organizers; everyone else sees the sign-in card or a note. */}
      {user && !isOrganizer && (
        <section className="panel panel-pad">
          <h2 className="panel-title" style={{ marginBottom: 8 }}>
            Not an organizer account
          </h2>
          <p style={{ margin: 0, fontSize: 'var(--t-small)', color: 'var(--p-muted)', maxWidth: '60ch' }}>
            {user.email} can sign in but has no organizer access. Ask an ISO organizer to add this account, or sign out
            and use your organizer email.
          </p>
        </section>
      )}

      {isOrganizer && (
        <>
        <div style={{ marginBottom: 24 }}>
          <div className="tabs" role="tablist" style={{ maxWidth: '100%', overflowX: 'auto' }}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'games'}
              className={`tab-btn${tab === 'games' ? ' active' : ''}`}
              onClick={() => setTab('games')}
            >
              Games · {games.length}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'teams'}
              className={`tab-btn${tab === 'teams' ? ' active' : ''}`}
              onClick={() => setTab('teams')}
            >
              Teams · {teams.length}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'players'}
              className={`tab-btn${tab === 'players' ? ' active' : ''}`}
              onClick={() => setTab('players')}
            >
              Players · {players.length}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'awards'}
              className={`tab-btn${tab === 'awards' ? ' active' : ''}`} onClick={() => setTab('awards')}>
              Season awards
            </button>
          </div>
        </div>

        {tab === 'awards' && (gamesError ? <p role="alert">{gamesError}</p> : gamesLoading ? <p>Loading games…</p> :
          <SeasonAwards games={games} players={players} />)}
        {tab === 'games' && (
          <div className="admin-split">
            <section className="panel panel-pad">
              <h2 className="panel-title" style={{ marginBottom: 16 }}>
                {editingGameId ? 'Edit game' : 'Schedule a game'}
              </h2>
              <form className="form-stack" onSubmit={editingGameId ? handleUpdateGame : handleCreateGame}>
                <div className="field">
                  <label htmlFor="home-team">Home team</label>
                  <select
                    id="home-team"
                    ref={homeTeamRef}
                    className="select"
                    value={homeTeamId || teams[0]?.id || ''}
                    onChange={(e) => setHomeTeamId(e.target.value)}
                    disabled={!isOrganizer}
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="away-team">Away team</label>
                  <select
                    id="away-team"
                    className="select"
                    value={awayTeamId || teams[1]?.id || ''}
                    onChange={(e) => setAwayTeamId(e.target.value)}
                    disabled={!isOrganizer}
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="game-datetime">Scheduled tip-off</label>
                  <input
                    id="game-datetime"
                    type="datetime-local"
                    className="input"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    disabled={!isOrganizer}
                  />
                </div>

                <div className="field">
                  <label htmlFor="rule-preset">Ruleset</label>
                  <select
                    id="rule-preset"
                    className="select"
                    value={presetKey}
                    onChange={(e) => handlePresetChange(e.target.value)}
                    disabled={!isOrganizer}
                  >
                    {presetKey === '' && <option value="">Custom</option>}
                    {Object.entries(RULE_PRESETS).map(([k, p]) => (
                      <option key={k} value={k}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-row-3">
                  <div className="field">
                    <label htmlFor="rule-periods">Periods</label>
                    <input
                      id="rule-periods"
                      type="number"
                      min={1}
                      max={8}
                      className="input mono"
                      value={rules.periods}
                      onChange={(e) => setRules((r) => ({ ...r, periods: Number(e.target.value) || 4 }))}
                      disabled={!isOrganizer}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="rule-period-min">Period (min)</label>
                    <input
                      id="rule-period-min"
                      type="number"
                      min={1}
                      max={20}
                      className="input mono"
                      value={Math.round(rules.period_ms / 60_000)}
                      onChange={(e) =>
                        setRules((r) => ({ ...r, period_ms: (Number(e.target.value) || 10) * 60_000 }))
                      }
                      disabled={!isOrganizer}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="rule-ot-min">OT (min)</label>
                    <input
                      id="rule-ot-min"
                      type="number"
                      min={1}
                      max={15}
                      className="input mono"
                      value={Math.round(rules.ot_ms / 60_000)}
                      onChange={(e) =>
                        setRules((r) => ({ ...r, ot_ms: (Number(e.target.value) || 5) * 60_000 }))
                      }
                      disabled={!isOrganizer}
                    />
                  </div>
                </div>

                <div className="form-row-3">
                  <div className="field">
                    <label htmlFor="rule-shot">Shot (s)</label>
                    <input
                      id="rule-shot"
                      type="number"
                      min={10}
                      max={45}
                      className="input mono"
                      value={Math.round(rules.shot_ms / 1000)}
                      onChange={(e) =>
                        setRules((r) => ({ ...r, shot_ms: (Number(e.target.value) || 24) * 1000 }))
                      }
                      disabled={!isOrganizer}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="rule-foulout">Foul out</label>
                    <input
                      id="rule-foulout"
                      type="number"
                      min={3}
                      max={10}
                      className="input mono"
                      value={rules.foul_out}
                      onChange={(e) => setRules((r) => ({ ...r, foul_out: Number(e.target.value) || 5 }))}
                      disabled={!isOrganizer}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="rule-bonus">Bonus PF</label>
                    <input
                      id="rule-bonus"
                      type="number"
                      min={1}
                      max={10}
                      className="input mono"
                      value={rules.team_foul_bonus}
                      onChange={(e) =>
                        setRules((r) => ({ ...r, team_foul_bonus: Number(e.target.value) || 4 }))
                      }
                      disabled={!isOrganizer}
                    />
                  </div>
                </div>

                <button type="submit" className="btn btn-primary" disabled={!isOrganizer}>
                  {editingGameId ? 'Save changes' : 'Create game'}
                </button>
                {editingGameId && (
                  <button type="button" className="btn btn-secondary" onClick={resetGameForm}>
                    Cancel
                  </button>
                )}
              </form>
            </section>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <section className="panel">
                <div className="panel-header">
                  <h2 className="panel-title">Scheduled and active games</h2>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Matchup</th>
                        <th style={{ textAlign: 'left' }}>Status</th>
                        <th>Score</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {games.map((g) => (
                        <tr key={g.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <TeamBadge team={g.home_team} />
                              <span style={{ color: 'var(--p-muted)' }}>vs</span>
                              <TeamBadge team={g.away_team} />
                            </div>
                          </td>
                          <td style={{ textAlign: 'left' }}>
                            <StatusBadge status={g.status} />
                          </td>
                          <td className="mono" style={{ fontWeight: 600 }}>
                            {g.home_points} – {g.away_points}
                          </td>
                          <td>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
                              <Link to={`/console/${g.id}`} className="link">
                                Console
                              </Link>
                              <Link to={`/board/${g.id}`} className="link">
                                Board
                              </Link>
                              <button
                                type="button"
                                className="btn btn-sm btn-secondary"
                                onClick={() => void openRosterEditor(g.id)}
                                disabled={!isOrganizer}
                              >
                                Edit rosters
                              </button>
                              {g.status === 'scheduled' && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-secondary"
                                    aria-label={`Edit ${g.home_team.name} vs ${g.away_team.name}`}
                                    onClick={() => startEditGame(g)}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger-outline"
                                    aria-label={`Delete ${g.home_team.name} vs ${g.away_team.name}`}
                                    onClick={() => void handleDeleteGame(g)}
                                  >
                                    Delete
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {editingGame && (
                <section className="panel panel-pad">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <h3 className="panel-title">
                      Game roster · {editingGame.home_team.name} vs {editingGame.away_team.name}
                    </h3>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => setEditingRosterGameId(null)}
                    >
                      Close
                    </button>
                  </div>

                  <p style={{ color: 'var(--p-muted)', marginBottom: 12 }}>
                    Everyone on each team is included. Untick anyone who isn't playing.
                  </p>
                  <div className="roster-grid">
                    <div>
                      <div style={{ fontWeight: 500, marginBottom: 8 }}>
                        {editingGame.home_team.name} ({homeRosterIds.length} playing)
                      </div>
                      <div className="roster-check-list">
                        {squadOf(editingGame.home_team_id, homeRosterIds).map((p) => (
                          <label key={p.id} className="roster-check-item">
                            <input
                              type="checkbox"
                              checked={homeRosterIds.includes(p.id)}
                              disabled={awayRosterIds.includes(p.id)}
                              onChange={() => setHomeRosterIds((prev) => toggleInList(prev, p.id))}
                            />
                            <span className="mono">#{p.jersey_number ?? '—'}</span>
                            <span>{p.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontWeight: 500, marginBottom: 8 }}>
                        {editingGame.away_team.name} ({awayRosterIds.length} playing)
                      </div>
                      <div className="roster-check-list">
                        {squadOf(editingGame.away_team_id, awayRosterIds).map((p) => (
                          <label key={p.id} className="roster-check-item">
                            <input
                              type="checkbox"
                              checked={awayRosterIds.includes(p.id)}
                              disabled={homeRosterIds.includes(p.id)}
                              onChange={() => setAwayRosterIds((prev) => toggleInList(prev, p.id))}
                            />
                            <span className="mono">#{p.jersey_number ?? '—'}</span>
                            <span>{p.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-primary" onClick={() => void saveRosterEditor()}>
                      Save rosters
                    </button>
                  </div>
                </section>
              )}
            </div>
          </div>
        )}

        {tab === 'teams' && (
          <div className="admin-split">
            <section className="panel panel-pad">
              <h2 className="panel-title" style={{ marginBottom: 16 }}>
                {editingTeamId ? 'Edit team' : 'Add team'}
              </h2>
              <form className="form-stack" onSubmit={handleSaveTeam}>
                <div className="field">
                  <label htmlFor="team-name">Team name</label>
                  <input
                    id="team-name"
                    ref={teamNameRef}
                    type="text"
                    className="input"
                    placeholder="Metro Comets"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    disabled={!isOrganizer}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="team-color">Team colour</label>
                  <div className="color-picker-row">
                    <input
                      id="team-color"
                      type="color"
                      className="color-input-swatch"
                      value={teamColor}
                      onChange={(e) => setTeamColor(e.target.value)}
                      disabled={!isOrganizer}
                    />
                    <input
                      type="text"
                      className="input mono"
                      aria-label="Team colour hex"
                      value={teamColor}
                      onChange={(e) => setTeamColor(e.target.value)}
                      disabled={!isOrganizer}
                    />
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {TEAM_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select colour ${hex}`}
                        onClick={() => setTeamColor(hex)}
                        disabled={!isOrganizer}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 2,
                          backgroundColor: hex,
                          border: teamColor === hex ? '2px solid var(--p-ink)' : '1px solid var(--p-line-strong)',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                </div>

                <button type="submit" className="btn btn-primary" disabled={!isOrganizer}>
                  {editingTeamId ? 'Save changes' : 'Create team'}
                </button>
                {editingTeamId && (
                  <button type="button" className="btn btn-secondary" onClick={resetTeamForm}>
                    Cancel
                  </button>
                )}
              </form>
            </section>

            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Registered teams</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Team</th>
                      <th>Colour</th>
                      <th>Players</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((t) => {
                      const count = players.filter((p) => p.team_id === t.id).length
                      return (
                        <tr key={t.id}>
                          <td>
                            <TeamBadge team={t} />
                          </td>
                          <td className="mono">{t.color}</td>
                          <td>{count}</td>
                          <td>
                            <div style={{ display: 'inline-flex', gap: 8 }}>
                              <button
                                type="button"
                                className="btn btn-sm btn-secondary"
                                aria-label={`Edit ${t.name}`}
                                onClick={() => startEditTeam(t)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger-outline"
                                onClick={() => void handleDeleteTeam(t.id, t.name)}
                                disabled={!isOrganizer}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === 'players' && (
          <div className="admin-split">
            <section className="panel panel-pad">
              <h2 className="panel-title" style={{ marginBottom: 16 }}>
                {editingPlayerId ? 'Edit player' : 'Add player'}
              </h2>
              <form className="form-stack" onSubmit={handleSavePlayer}>
                <div className="field">
                  <label htmlFor="player-name">Full name</label>
                  <input
                    id="player-name"
                    ref={playerNameRef}
                    type="text"
                    className="input"
                    placeholder="Jordan Mercer"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    disabled={!isOrganizer}
                    required
                  />
                </div>

                <div className="form-row-2">
                  <div className="field">
                    <label htmlFor="player-jersey">Jersey # (0–99)</label>
                    <input
                      id="player-jersey"
                      type="number"
                      min={0}
                      max={99}
                      className="input mono"
                      placeholder="23"
                      value={playerJersey}
                      onChange={(e) => setPlayerJersey(e.target.value)}
                      disabled={!isOrganizer}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="player-team">Team</label>
                    <select
                      id="player-team"
                      className="select"
                      value={playerTeamId}
                      onChange={(e) => setPlayerTeamId(e.target.value)}
                      disabled={!isOrganizer}
                    >
                      <option value="">Unassigned</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button type="submit" className="btn btn-primary" disabled={!isOrganizer}>
                  {editingPlayerId ? 'Save changes' : 'Add player'}
                </button>
                {editingPlayerId && (
                  <button type="button" className="btn btn-secondary" onClick={resetPlayerForm}>
                    Cancel
                  </button>
                )}
              </form>
            </section>

            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Roster directory</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Player</th>
                      <th style={{ textAlign: 'left' }}>Team</th>
                      <th>GP</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {players.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span className="mono" style={{ minWidth: 32, color: 'var(--p-muted)' }}>
                              {p.jersey_number !== null ? `#${p.jersey_number}` : '—'}
                            </span>
                            <Link to={`/players/${p.id}`} style={{ fontWeight: 500 }}>
                              {p.name}
                            </Link>
                          </div>
                        </td>
                        <td style={{ textAlign: 'left' }}>
                          {p.team ? <TeamBadge team={p.team} /> : <span style={{ color: 'var(--p-muted)' }}>—</span>}
                        </td>
                        <td>{p.career.games ?? 0}</td>
                        <td>
                          <div style={{ display: 'inline-flex', gap: 8 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              aria-label={`Edit ${p.name}`}
                              onClick={() => startEditPlayer(p)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger-outline"
                              onClick={() => void handleDeletePlayer(p.id, p.name)}
                              disabled={!isOrganizer}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
        </>
      )}
    </AppShell>
  )
}
