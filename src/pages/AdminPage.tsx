import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { StatusBadge } from '../components/StatusBadge'
import { JerseyBadge, TeamBadge } from '../components/TeamBadge'
import { DEFAULT_FIBA_RULES, RULE_PRESETS } from '../data/rules'
import type { GameRules } from '../data/types'
import { useDataSource, useGames, useOrganizerAuth, usePlayers, useTeams } from '../state/hooks'

const TEAM_SWATCHES = ['#1f4e9c', '#d98c00', '#b91c1c', '#0f766e', '#1f6b3a', '#0369a1', '#9f1239', '#262626']

export function AdminPage() {
  const ds = useDataSource()
  const { user, isOrganizer, signIn, signOut } = useOrganizerAuth()
  const { teams } = useTeams()
  const { players } = usePlayers()
  const { games } = useGames()

  const [tab, setTab] = useState<'games' | 'teams' | 'players'>('games')
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [loginEmail, setLoginEmail] = useState('iso@iacademy.edu.ph')

  // Team form
  const [teamName, setTeamName] = useState('')
  const [teamColor, setTeamColor] = useState('#1f4e9c')

  // Player form
  const [playerName, setPlayerName] = useState('')
  const [playerJersey, setPlayerJersey] = useState('')
  const [playerTeamId, setPlayerTeamId] = useState('')

  // Game form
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

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const signedIn = await signIn(loginEmail)
      showMessage('success', signedIn ? 'Signed in as organizer.' : `Check ${loginEmail.trim()} for a sign-in link.`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Sign-in failed.')
    }
  }

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const created = await ds.createTeam({ name: teamName, color: teamColor })
      setTeamName('')
      showMessage('success', `Created team "${created.name}".`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not create team.')
    }
  }

  const handleDeleteTeam = async (id: string, name: string) => {
    try {
      await ds.deleteTeam(id)
      showMessage('success', `Deleted team "${name}".`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not delete team.')
    }
  }

  const handleCreatePlayer = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const jerseyNum = playerJersey.trim() === '' ? null : Number(playerJersey)
      const created = await ds.createPlayer({
        name: playerName,
        jersey_number: jerseyNum,
        team_id: playerTeamId || null,
      })
      setPlayerName('')
      setPlayerJersey('')
      showMessage('success', `Added player "${created.name}".`)
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not add player.')
    }
  }

  const handleDeletePlayer = async (id: string, name: string) => {
    try {
      await ds.deletePlayer(id)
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

  return (
    <AppShell>
      <div className="page-header stage-enter">
        <div>
          <h1 className="page-title">{isOrganizer ? 'iGames Administration' : 'Organizer sign-in'}</h1>
          <p className="page-subtitle">
            {isOrganizer
              ? `iAcademy annual intramurals organized by ISO · ${teams.length} teams, ${players.length} players, and ${games.length} fixtures.`
              : 'For ISO organizers who run games. Scores and stats are public on the Games and Players pages.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {isOrganizer && user ? (
            <>
              <span className="section-meta">
                Signed in as <strong style={{ color: 'var(--p-ink)' }}>{user.email}</strong>
              </span>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => void signOut()}>
                Sign out
              </button>
            </>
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
        <section className="panel panel-pad" style={{ marginBottom: 24 }}>
          <p style={{ margin: '0 0 16px', fontSize: 'var(--t-small)', color: 'var(--p-muted)', maxWidth: '60ch' }}>
            Enter your organizer email and we'll send you a sign-in link.
            {ds.mode === 'mock' && ' In mock mode, enter any email to unlock organizer actions.'}
          </p>
          <form onSubmit={handleSignIn} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, maxWidth: 480 }}>
            <input
              type="email"
              className="input"
              aria-label="Organizer email"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              required
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn btn-primary">
              {ds.mode === 'mock' ? 'Sign in as organizer' : 'Email me a sign-in link'}
            </button>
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
          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'games'}
              className={`tab-btn${tab === 'games' ? ' active' : ''}`}
              onClick={() => setTab('games')}
            >
              Games ({games.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'teams'}
              className={`tab-btn${tab === 'teams' ? ' active' : ''}`}
              onClick={() => setTab('teams')}
            >
              Teams ({teams.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'players'}
              className={`tab-btn${tab === 'players' ? ' active' : ''}`}
              onClick={() => setTab('players')}
            >
              Players ({players.length})
            </button>
          </div>
        </div>

        {tab === 'games' && (
          <div className="admin-split">
            <section className="panel panel-pad">
              <h2 className="panel-title" style={{ marginBottom: 16 }}>
                Schedule a game
              </h2>
              <form className="form-stack" onSubmit={handleCreateGame}>
                <div className="field">
                  <label htmlFor="home-team">Home team</label>
                  <select
                    id="home-team"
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
                  Create game
                </button>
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
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14 }}>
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

                  <div className="roster-grid">
                    <div>
                      <div style={{ fontWeight: 500, marginBottom: 8 }}>
                        Home ({homeRosterIds.length} selected)
                      </div>
                      <div className="roster-check-list">
                        {players.map((p) => (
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
                        Away ({awayRosterIds.length} selected)
                      </div>
                      <div className="roster-check-list">
                        {players.map((p) => (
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
                Add team
              </h2>
              <form className="form-stack" onSubmit={handleCreateTeam}>
                <div className="field">
                  <label htmlFor="team-name">Team name</label>
                  <input
                    id="team-name"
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
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    {TEAM_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select colour ${hex}`}
                        onClick={() => setTeamColor(hex)}
                        disabled={!isOrganizer}
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 4,
                          backgroundColor: hex,
                          border: teamColor === hex ? '2px solid var(--p-ink)' : '1px solid var(--p-line-strong)',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                </div>

                <button type="submit" className="btn btn-primary" disabled={!isOrganizer}>
                  Create team
                </button>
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
                            <button
                              type="button"
                              className="btn btn-sm btn-danger-outline"
                              onClick={() => void handleDeleteTeam(t.id, t.name)}
                              disabled={!isOrganizer}
                            >
                              Delete
                            </button>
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
                Add player
              </h2>
              <form className="form-stack" onSubmit={handleCreatePlayer}>
                <div className="field">
                  <label htmlFor="player-name">Full name</label>
                  <input
                    id="player-name"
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
                  Add player
                </button>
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
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                            <JerseyBadge number={p.jersey_number} color={p.team?.color ?? '#262626'} />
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
                          <button
                            type="button"
                            className="btn btn-sm btn-danger-outline"
                            onClick={() => void handleDeletePlayer(p.id, p.name)}
                            disabled={!isOrganizer}
                          >
                            Delete
                          </button>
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
