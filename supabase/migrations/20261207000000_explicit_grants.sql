-- Explicit table and view privileges for the API roles.
-- The local stack grants anon/authenticated everything on public tables by default; a hosted
-- project grants nothing, so every read failed there with "permission denied". RLS only filters
-- rows within these privileges. Start from nothing on both, then grant what the access rules need:
--   - anyone reads every table except game_scorer_pins, plus the stats views;
--   - signed-in users may attempt writes, and RLS lets only organizers through;
--   - phones write only through the security definer RPCs, which need no table grants.
-- New tables and views need their own grants here (see AGENTS.md).

revoke all on all tables in schema public from anon, authenticated;

grant select on public.teams, public.players, public.games, public.game_players, public.game_events
  to anon, authenticated;
grant insert, update, delete on public.teams, public.players, public.games, public.game_players, public.game_events
  to authenticated;

-- "organizers see themselves": the app reads its own row to unlock /admin.
grant select on public.organizers to authenticated;

grant select on public.scored_events, public.player_game_stats, public.player_career_stats,
  public.team_period_stats, public.game_score
  to anon, authenticated;

-- public.game_scorer_pins: no grants. Only the PIN RPCs (security definer) touch it.
