-- Minutes from saved lineups. Same cases and numbers as the minutes tests in src/lib/stats.test.ts,
-- so the view and boxScore agree.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);

\set game '20000000-0000-4000-8000-000000000001'
\set tie_game '20000000-0000-4000-8000-000000000002'
\set ms_game '20000000-0000-4000-8000-000000000003'
\set home_team '20000000-0000-4000-8000-000000000004'
\set away_team '20000000-0000-4000-8000-000000000005'
\set h1 '20000000-0000-4000-8000-000000000006'
\set h2 '20000000-0000-4000-8000-000000000007'
\set a1 '20000000-0000-4000-8000-000000000008'

insert into teams (id, name) values (:'home_team', 'MIN Home'), (:'away_team', 'MIN Away');
insert into games (id, home_team_id, away_team_id, status, period) values
  (:'game', :'home_team', :'away_team', 'live', 2),
  (:'tie_game', :'home_team', :'away_team', 'live', 1),
  (:'ms_game', :'home_team', :'away_team', 'live', 1);
-- The roster trigger puts each player on every game that isn't over yet, so finish them after.
insert into players (id, name, team_id) values
  (:'h1', 'MIN One', :'home_team'), (:'h2', 'MIN Two', :'home_team'), (:'a1', 'MIN Visitor', :'away_team');
update games set status = 'final' where id in (:'tie_game', :'ms_game');

create temp table ev (game_id uuid, period int, clock_ms int, home uuid[], voided boolean, created_at timestamptz, id uuid);
insert into ev values
  (:'game', 1, 420000, array[:'h1'::uuid], false, '2026-12-09T10:00:00Z', gen_random_uuid()),
  (:'game', 1, 300000, array[:'h2'::uuid], false, '2026-12-09T10:00:01Z', gen_random_uuid()),
  (:'game', 1, 240000, array[:'h1'::uuid], true, '2026-12-09T10:00:02Z', gen_random_uuid()),
  (:'game', 1, 120000, array[:'h2'::uuid], false, '2026-12-09T10:00:03Z', gen_random_uuid()),
  (:'game', 2, 540000, array[:'h1'::uuid], false, '2026-12-09T10:00:04Z', gen_random_uuid()),
  -- Tied on the clock: the one recorded last runs the period out.
  (:'tie_game', 1, 60000, array[:'h2'::uuid], false, '2026-12-09T10:00:01Z', '20000000-0000-4000-8000-00000000000b'),
  (:'tie_game', 1, 60000, array[:'h1'::uuid], false, '2026-12-09T10:00:00Z', '20000000-0000-4000-8000-00000000000f'),
  -- Same millisecond (the microseconds differ): the id decides.
  (:'ms_game', 1, 60000, array[:'h2'::uuid], false, '2026-12-09T10:00:00.500001Z', '20000000-0000-4000-8000-00000000001b'),
  (:'ms_game', 1, 60000, array[:'h1'::uuid], false, '2026-12-09T10:00:00.500900Z', '20000000-0000-4000-8000-00000000001a');
insert into game_events (id, game_id, side, type, period, clock_ms, on_court_home, on_court_away, voided, created_at)
select id, game_id, 'home', 'timeout', period, clock_ms, home, array[:'a1'::uuid], voided, created_at from ev;

prepare secs(uuid) as select player_id, sec_played from player_game_stats where game_id = $1 order by player_id;

select results_eq(format('execute secs(%L)', :'game'),
  format('values (%L::uuid, %s), (%L::uuid, %s), (%L::uuid, %s)',
    :'h1', 180 + 60, :'h2', 120 + 180 + 120, :'a1', 600 + 60),
  'live: each stretch goes to the lineup at the next event; finished Q1 runs out, Q2 stops at its last event');

update games set status = 'final', period = 5 where id = :'game';
insert into game_events (game_id, side, type, period, clock_ms, on_court_home, on_court_away, created_at)
values (:'game', 'home', 'timeout', 5, 0, array[:'h2'::uuid], array[:'a1'::uuid], '2026-12-09T10:00:05Z');

select results_eq(format('execute secs(%L)', :'game'),
  format('values (%L::uuid, %s), (%L::uuid, %s), (%L::uuid, %s)',
    :'h1', 180 + 600, :'h2', 420 + 300, :'a1', 600 + 600 + 300),
  'final: every period runs out, and overtime is ot_ms long');
select results_eq(format('execute secs(%L)', :'tie_game'),
  format('values (%L::uuid, 540), (%L::uuid, 60), (%L::uuid, 600)', :'h1', :'h2', :'a1'),
  'a tie on the clock runs out with the lineup recorded last');
select results_eq(format('execute secs(%L)', :'ms_game'),
  format('values (%L::uuid, 540), (%L::uuid, 60), (%L::uuid, 600)', :'h1', :'h2', :'a1'),
  'within one millisecond the id decides, as in the app');

select results_eq(
  format('select games, sec_played, mpg from player_career_stats where player_id = %L', :'h1'),
  'values (3, 780 + 540 + 540, 10.3::numeric)', 'career minutes add up and mpg averages the games played');
select is((select count(*)::int from player_game_stats where sec_played is null), 0, 'minutes are never null');

select * from finish();
rollback;
