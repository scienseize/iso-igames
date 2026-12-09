-- Minutes played, rebuilt from the lineups each event saves: there is no substitution log, so a
-- sub shows up at the next recorded event. Must match boxScore's sec_played in src/lib/stats.ts.
-- New columns go last so create or replace keeps the views (and their grants) in place.

create or replace view public.player_game_stats with (security_invoker = true) as
with box as (
  select game_id, player_id,
    sum(points)::int as points,
    count(*) filter (where type in ('fg2_made', 'fg3_made'))::int as fgm,
    count(*) filter (where type in ('fg2_made', 'fg2_miss', 'fg3_made', 'fg3_miss'))::int as fga,
    count(*) filter (where type = 'fg3_made')::int as fg3m,
    count(*) filter (where type in ('fg3_made', 'fg3_miss'))::int as fg3a,
    count(*) filter (where type = 'ft_made')::int as ftm,
    count(*) filter (where type in ('ft_made', 'ft_miss'))::int as fta,
    count(*) filter (where type = 'oreb')::int as oreb,
    count(*) filter (where type = 'dreb')::int as dreb,
    count(*) filter (where type = 'ast')::int as ast,
    count(*) filter (where type = 'stl')::int as stl,
    count(*) filter (where type = 'blk')::int as blk,
    count(*) filter (where type = 'tov')::int as tov,
    count(*) filter (where type = 'foul')::int as pf
  from public.scored_events
  where player_id is not null
  group by game_id, player_id
),
stretches as (
  -- Game-clock time each event's lineups were on court, as courtStretches in src/lib/stats.ts:
  -- the stretch since the previous event (or the period start) belongs to this event's lineups,
  -- and once a period is over the time after its last event goes to that event's lineups.
  select s.game_id, s.on_court_home, s.on_court_away,
    greatest(0, coalesce(lag(s.clock_ms) over w,
      case when s.period <= coalesce((g.rules->>'periods')::int, 4)
        then coalesce((g.rules->>'period_ms')::int, 600000)
        else coalesce((g.rules->>'ot_ms')::int, 300000) end) - s.clock_ms)
    + case when lead(s.id) over w is null and (g.status = 'final' or s.period < g.period)
        then greatest(0, s.clock_ms) else 0 end as ms
  from public.scored_events s
  join public.games g on g.id = s.game_id
  window w as (partition by s.game_id, s.period
    order by s.clock_ms desc, date_trunc('milliseconds', s.created_at), s.id)
),
minutes as (
  select gp.game_id, gp.player_id, (sum(st.ms) / 1000)::int as sec_played
  from public.game_players gp
  join stretches st on st.game_id = gp.game_id
    and gp.player_id = any (case gp.side when 'home' then st.on_court_home else st.on_court_away end)
  group by gp.game_id, gp.player_id
),
court as (
  -- One row per player who was on court for any event, with the +/- from the scoring ones.
  select gp.game_id, gp.player_id,
    sum(case when s.side = gp.side then s.points else -s.points end)::int as plus_minus
  from public.game_players gp
  join public.scored_events s on s.game_id = gp.game_id
    and gp.player_id = any (case gp.side when 'home' then s.on_court_home else s.on_court_away end)
  group by gp.game_id, gp.player_id
)
select gp.game_id, gp.player_id, gp.side,
  coalesce(b.points, 0) as points,
  coalesce(b.fgm, 0) as fgm, coalesce(b.fga, 0) as fga,
  round(b.fgm::numeric / nullif(b.fga, 0), 3) as fg_pct,
  coalesce(b.fg3m, 0) as fg3m, coalesce(b.fg3a, 0) as fg3a,
  round(b.fg3m::numeric / nullif(b.fg3a, 0), 3) as fg3_pct,
  coalesce(b.ftm, 0) as ftm, coalesce(b.fta, 0) as fta,
  round(b.ftm::numeric / nullif(b.fta, 0), 3) as ft_pct,
  coalesce(b.oreb, 0) as oreb, coalesce(b.dreb, 0) as dreb,
  coalesce(b.oreb, 0) + coalesce(b.dreb, 0) as reb,
  coalesce(b.ast, 0) as ast, coalesce(b.stl, 0) as stl, coalesce(b.blk, 0) as blk,
  coalesce(b.tov, 0) as tov, coalesce(b.pf, 0) as pf,
  coalesce(c.plus_minus, 0) as plus_minus,
  (b.player_id is not null or c.player_id is not null) as played,
  coalesce(m.sec_played, 0) as sec_played
from public.game_players gp
left join box b using (game_id, player_id)
left join court c using (game_id, player_id)
left join minutes m using (game_id, player_id);

create or replace view public.player_career_stats with (security_invoker = true) as
select s.player_id,
  count(*)::int as games,
  sum(s.points)::int as points, round(avg(s.points), 1) as ppg,
  sum(s.reb)::int as reb, round(avg(s.reb), 1) as rpg,
  sum(s.ast)::int as ast, round(avg(s.ast), 1) as apg,
  sum(s.stl)::int as stl, sum(s.blk)::int as blk, sum(s.tov)::int as tov,
  sum(s.fgm)::int as fgm, sum(s.fga)::int as fga,
  round(sum(s.fgm)::numeric / nullif(sum(s.fga), 0), 3) as fg_pct,
  sum(s.fg3m)::int as fg3m, sum(s.fg3a)::int as fg3a,
  round(sum(s.fg3m)::numeric / nullif(sum(s.fg3a), 0), 3) as fg3_pct,
  sum(s.ftm)::int as ftm, sum(s.fta)::int as fta,
  round(sum(s.ftm)::numeric / nullif(sum(s.fta), 0), 3) as ft_pct,
  sum(s.plus_minus)::int as plus_minus,
  sum(s.sec_played)::int as sec_played,
  round(avg(s.sec_played) / 60, 1) as mpg
from public.player_game_stats s
join public.games g on g.id = s.game_id and g.status <> 'scheduled'
where s.played
group by s.player_id;
