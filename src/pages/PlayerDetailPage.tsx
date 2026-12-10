import type { CSSProperties } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { ShotMap } from '../components/GameStoryVisuals'
import { StatusBadge } from '../components/StatusBadge'
import { TeamBadge } from '../components/TeamBadge'
import { teamBannerAsset, teamBannerTheme } from '../lib/banners'
import { contrastInkForColor } from '../lib/color'
import { playerPhoto } from '../lib/photos'
import { formatMinutes, formatPct, formatPlusMinus } from '../data/rules'
import { usePlayerDetail } from '../state/hooks'

export function PlayerDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { player, gameLog, shots, loading, error } = usePlayerDetail(id)

  if (loading) {
    return (
      <AppShell>
        <LoadingBlocks rows={4} />
      </AppShell>
    )
  }

  if (error || !player) {
    return (
      <AppShell>
        <EmptyState
          title="Player not found"
          description={error ?? 'This player record could not be found.'}
          action={
            <Link to="/players" className="btn btn-primary">
              Return to players
            </Link>
          }
        />
      </AppShell>
    )
  }

  const c = player.career
  const entryOf = (gameId: string) => gameLog.find((entry) => entry.game.id === gameId)
  const photo = playerPhoto(player.name)
  const teamColor = player.team?.color ?? '#0b6bcb'
  const bannerTheme = teamBannerTheme(player.team?.name)
  const bannerAsset = teamBannerAsset(bannerTheme)
  const jerseyWatermark =
    player.jersey_number !== null
      ? bannerTheme === 'stallions'
        ? String(player.jersey_number).padStart(2, '0')
        : String(player.jersey_number)
      : ''

  return (
    <AppShell>
      <div style={{ marginBottom: 14 }}>
        <Link to="/players" className="link">
          ← All players
        </Link>
      </div>

      {/* Broadcast Jersey-Themed Player Banner */}
      <section
        className={`player-profile-hero player-banner player-banner--${bannerTheme}${photo ? ' has-photo' : ''} stage-enter`}
        data-banner-theme={bannerTheme}
        style={{ '--team-color': teamColor } as CSSProperties}
      >
        <div className="player-banner-bg" aria-hidden="true">
          {bannerAsset && (
            <img
              src={bannerAsset}
              alt=""
              className={`player-banner-art player-banner-art--${bannerTheme}`}
            />
          )}
          <div className="player-banner-scrim" />

          {bannerTheme === 'pythons' && (
            <>
              <svg className="player-banner-svg" viewBox="0 0 960 200" preserveAspectRatio="xMidYMid slice">
                <line x1="486" y1="0" x2="416" y2="200" stroke="rgba(216, 192, 255, 0.18)" strokeWidth="1" />
                {jerseyWatermark && (
                  <text
                    x={photo ? 690 : 620}
                    y="176"
                    textAnchor="middle"
                    className="player-banner-bignum"
                  >
                    {jerseyWatermark}
                  </text>
                )}
              </svg>
              <div className="player-banner-trim-top" />
              <div className="player-banner-rail" />
            </>
          )}

          {bannerTheme === 'stallions' && (
            <>
              <svg className="player-banner-svg" viewBox="0 0 960 200" preserveAspectRatio="xMidYMid slice">
                <defs>
                  <linearGradient id="stallion-streak-fade" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0" />
                    <stop offset="28%" stopColor="#e2e8f0" stopOpacity="0.2" />
                    <stop offset="76%" stopColor="#e2e8f0" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="#e2e8f0" stopOpacity="0" />
                  </linearGradient>
                  <pattern id="stallion-speed-grain" width="120" height="8" patternUnits="userSpaceOnUse">
                    <rect width="120" height="1.5" y="0" fill="rgba(226, 232, 240, 0.16)" />
                    <rect width="84" height="1" y="4.5" x="18" fill="rgba(226, 232, 240, 0.09)" />
                  </pattern>
                  <linearGradient id="stallion-grain-mask-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#000" stopOpacity="0" />
                    <stop offset="32%" stopColor="#fff" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#fff" stopOpacity="1" />
                  </linearGradient>
                  <mask id="stallion-grain-mask">
                    <rect width="960" height="200" fill="url(#stallion-grain-mask-grad)" />
                  </mask>
                </defs>
                {/* Bottom-up horizontal speed-line sublimation texture mirroring Pythons' bottom-up scale fade */}
                <rect width="960" height="200" fill="url(#stallion-speed-grain)" mask="url(#stallion-grain-mask)" />
                <g fill="url(#stallion-streak-fade)">
                  <rect x="110" y="64" width="700" height="1.4" />
                  <rect x="180" y="96" width="660" height="2" />
                  <rect x="90" y="128" width="760" height="1.6" />
                  <rect x="150" y="156" width="710" height="2.4" />
                  <rect x="120" y="178" width="730" height="1.4" />
                </g>
                <line x1="486" y1="0" x2="416" y2="200" stroke="rgba(226, 232, 240, 0.18)" strokeWidth="1" />
                {jerseyWatermark && (
                  <text
                    x={photo ? 690 : 620}
                    y="176"
                    textAnchor="middle"
                    className="player-banner-bignum"
                  >
                    {jerseyWatermark}
                  </text>
                )}
                <polygon points="0,196 0,166 20,196" fill="rgba(226, 232, 240, 0.34)" />
                <polygon points="960,196 960,166 940,196" fill="rgba(226, 232, 240, 0.34)" />
              </svg>
              <div className="player-banner-trim-top" />
              <div className="player-banner-hem-bar" />
              <div className="player-banner-rail" />
            </>
          )}

          {bannerTheme === 'default' && (
            <>
              <svg className="player-banner-svg" viewBox="0 0 960 200" preserveAspectRatio="xMidYMid slice">
                <line x1="486" y1="0" x2="416" y2="200" stroke="rgba(226, 234, 244, 0.12)" strokeWidth="1" />
                {jerseyWatermark && (
                  <text
                    x={photo ? 690 : 620}
                    y="176"
                    textAnchor="middle"
                    className="player-banner-bignum"
                  >
                    {jerseyWatermark}
                  </text>
                )}
              </svg>
              <div className="player-banner-rail" />
            </>
          )}
        </div>

        <div className="player-banner-left">
          <div className="player-banner-kicker">
            <span className="player-banner-kicker-team">
              {bannerTheme === 'stallions'
                ? '✳ STALLIONS ✳'
                : (player.team?.name ?? 'Unassigned')}
            </span>
            {player.team && (
              <>
                <span className="player-banner-kicker-dot" aria-hidden="true">·</span>
                <span>iGames</span>
              </>
            )}
          </div>

          <div className="player-identity">
            <div
              className="player-jersey-lg"
              style={{
                backgroundColor: player.team?.color ?? '#262626',
                color: contrastInkForColor(player.team?.color ?? '#262626'),
              }}
            >
              {player.jersey_number !== null ? `#${player.jersey_number}` : '—'}
            </div>
            <div className="player-identity-text">
              <h1 className="page-title">{player.name}</h1>
              <div style={{ marginTop: 6 }}>
                {player.team ? (
                  <TeamBadge team={player.team} />
                ) : (
                  <span style={{ color: 'var(--p-muted)' }}>Unassigned</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {photo && (
          <div className="player-banner-figure-slot" aria-hidden="true">
            <img src={photo} alt="" className="player-hero-figure" />
          </div>
        )}

        <div className="player-splits mono">
          <div className="player-split-item">
            <span className="stat-cell-label">FG</span>
            <strong>{c.fgm ?? 0}-{c.fga ?? 0}</strong>
          </div>
          <div className="player-split-item">
            <span className="stat-cell-label">3PT</span>
            <strong>{c.fg3m ?? 0}-{c.fg3a ?? 0}</strong>
          </div>
          <div className="player-split-item">
            <span className="stat-cell-label">FT</span>
            <strong>{c.ftm ?? 0}-{c.fta ?? 0}</strong>
          </div>
        </div>
      </section>

      <section className="stat-strip" aria-label="Career averages">
        <div className="stat-cell">
          <div className="stat-cell-label">Games</div>
          <div className="stat-cell-val">{c.games ?? 0}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">
            <abbr title="Minutes per game, estimated from the lineup saved with each stat">MPG</abbr>
          </div>
          <div className="stat-cell-val">{(c.mpg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-cell stat-cell-key">
          <div className="stat-cell-label">PPG</div>
          <div className="stat-cell-val">{(c.ppg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">RPG</div>
          <div className="stat-cell-val">{(c.rpg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">APG</div>
          <div className="stat-cell-val">{(c.apg ?? 0).toFixed(1)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">FG%</div>
          <div className="stat-cell-val">{formatPct(c.fg_pct)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">3P%</div>
          <div className="stat-cell-val">{formatPct(c.fg3_pct)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">FT%</div>
          <div className="stat-cell-val">{formatPct(c.ft_pct)}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-cell-label">Career +/-</div>
          <div
            className="stat-cell-val"
            style={{
              color:
                (c.plus_minus ?? 0) > 0
                  ? 'var(--sig-good-ink)'
                  : (c.plus_minus ?? 0) < 0
                    ? 'var(--sig-live-ink)'
                    : 'var(--p-ink)',
            }}
          >
            {formatPlusMinus(c.plus_minus ?? 0)}
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="player-shots" style={{ marginBottom: 16 }}>
        <div className="panel-header">
          <h2 id="player-shots" className="panel-title">Shot chart</h2>
          <span className="section-meta">Field goals, all games</span>
        </div>
        <div className="detail-shot-panel">
          <div className="detail-shot-court-wrap court-stage">
            <ShotMap
              shots={shots}
              periods={(e) => entryOf(e.game_id)?.game.rules.periods ?? 4}
              describe={(e) => {
                const entry = entryOf(e.game_id)
                return entry ? `vs ${(entry.side === 'home' ? entry.game.away_team : entry.game.home_team).name}` : ''
              }}
              emptyText="No shots recorded yet"
            />
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Game log</h2>
          <span className="section-meta">
            {gameLog.length} recorded appearance{gameLog.length === 1 ? '' : 's'}
          </span>
        </div>

        {gameLog.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--p-muted)' }}>
            No live or completed games recorded for this player yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table box-table">
              <thead>
                <tr>
                  <th className="box-player-col">Matchup</th>
                  <th style={{ textAlign: 'left' }}>Status</th>
                  <th>
                    <abbr title="Minutes, estimated from the lineup saved with each stat">MIN</abbr>
                  </th>
                  <th className="box-pts-col">PTS</th>
                  <th>FG</th>
                  <th>3PT</th>
                  <th>FT</th>
                  <th>REB</th>
                  <th>AST</th>
                  <th>STL</th>
                  <th>BLK</th>
                  <th>TOV</th>
                  <th>PF</th>
                  <th>+/-</th>
                </tr>
              </thead>
              <tbody>
                {gameLog.map(({ game, side, stats }) => {
                  const opp = side === 'home' ? game.away_team : game.home_team
                  const myScore = side === 'home' ? game.home_points : game.away_points
                  const oppScore = side === 'home' ? game.away_points : game.home_points
                  const pm = stats.plus_minus ?? 0
                  const outcome =
                    game.status === 'final' ? (myScore > oppScore ? 'W' : myScore < oppScore ? 'L' : 'T') : null
                  return (
                    <tr key={game.id}>
                      <td className="box-player-cell">
                        <Link to={`/games/${game.id}`} className="box-player-wrap">
                          {outcome && (
                            <span className={`outcome-tag outcome-${outcome.toLowerCase()}`}>
                              {outcome}
                            </span>
                          )}
                          <span className="box-player-link">
                            {side === 'home' ? 'vs' : '@'} {opp.name}
                          </span>
                          <span className="mono" style={{ color: 'var(--p-muted)', marginLeft: 4 }}>
                            {myScore}–{oppScore}
                          </span>
                        </Link>
                      </td>
                      <td style={{ textAlign: 'left', fontFamily: 'var(--font-text)' }}>
                        <StatusBadge status={game.status} />
                      </td>
                      <td>{formatMinutes(stats.sec_played ?? 0)}</td>
                      <td className="box-pts-cell">{stats.points ?? 0}</td>
                      <td>{`${stats.fgm ?? 0}-${stats.fga ?? 0}`}</td>
                      <td>{`${stats.fg3m ?? 0}-${stats.fg3a ?? 0}`}</td>
                      <td>{`${stats.ftm ?? 0}-${stats.fta ?? 0}`}</td>
                      <td className="box-key-cell">{stats.reb ?? 0}</td>
                      <td className="box-key-cell">{stats.ast ?? 0}</td>
                      <td>{stats.stl ?? 0}</td>
                      <td>{stats.blk ?? 0}</td>
                      <td className="box-sub-cell">{stats.tov ?? 0}</td>
                      <td>{stats.pf ?? 0}</td>
                      <td
                        className="box-pm-cell"
                        style={{
                          color:
                            pm > 0
                              ? 'var(--sig-good-ink)'
                              : pm < 0
                                ? 'var(--sig-live-ink)'
                                : 'var(--p-muted)',
                        }}
                      >
                        {formatPlusMinus(pm)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  )
}
