begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(47);

\set game '10000000-0000-4000-8000-000000000001'
\set home_team '10000000-0000-4000-8000-000000000002'
\set away_team '10000000-0000-4000-8000-000000000003'
\set home_player '10000000-0000-4000-8000-000000000004'
\set away_player '10000000-0000-4000-8000-000000000005'
\set bench_player '10000000-0000-4000-8000-000000000006'
\set organizer '10000000-0000-4000-8000-000000000007'
\set spectator '10000000-0000-4000-8000-000000000008'

insert into teams (id, name) values (:'home_team', 'TAP Home'), (:'away_team', 'TAP Away');
insert into games (id, home_team_id, away_team_id) values (:'game', :'home_team', :'away_team');
insert into players (id, name, team_id) values
  (:'home_player', 'TAP Starter', :'home_team'),
  (:'away_player', 'TAP Visitor', :'away_team'),
  (:'bench_player', 'TAP Reserve', :'home_team');
insert into game_players (game_id, player_id, side) values
  (:'game', :'home_player', 'home'),
  (:'game', :'away_player', 'away'),
  (:'game', :'bench_player', 'home');
insert into auth.users (id) values (:'organizer'), (:'spectator');
insert into organizers (user_id) values (:'organizer');

set local role authenticated;
set local request.jwt.claim.sub = :'spectator';
select is(public.is_organizer(), false, 'a signed-in spectator is not an organizer');
select throws_ok(
  $$insert into public.teams (name) values ('TAP Unauthorized')$$,
  '42501', null, 'a signed-in spectator cannot create a team'
);
select is((select count(*)::int from organizers), 0, 'a non-organizer sees no organizers rows');

set local request.jwt.claim.sub = :'organizer';
select is(public.is_organizer(), true, 'the organizer is recognized');
select is(
  array(select user_id from organizers), array[:'organizer'::uuid],
  'an organizer sees only their own organizers row (the app reads it to unlock /admin)'
);
select public.set_scorer_pin(:'game', 'home') as home_pin \gset
select public.set_scorer_pin(:'game', 'away') as away_pin \gset
select matches(:'home_pin'::text, '^[0-9]{4}$', 'an organizer can issue a four-digit PIN');
select case when :'home_pin' = '0000' then '1111' else '0000' end as wrong_pin \gset

set local role anon;
set local request.jwt.claim.sub = '';
select is(
  (select rules from games where id = :'game'),
  '{"periods":4,"period_ms":600000,"ot_ms":300000,"shot_ms":24000,"shot_reset_ms":14000,
    "foul_out":5,"team_foul_bonus":4,"timeouts_first_half":2,"timeouts_second_half":3,"timeouts_ot":1}'::jsonb,
  'new games expose the FIBA rules to public readers'
);
select results_eq(
  format('select status::text, period::int, clock_ms, shot_clock_ms from public.games where id = %L', :'game'),
  $$values ('scheduled'::text, 1, 600000, 24000)$$,
  'new games start scheduled with the regulation clocks'
);
select results_eq(
  format('select home_points, away_points from public.game_score where game_id = %L', :'game'),
  'values (0, 0)', 'a game without events has a zero score'
);
select is(
  (select count(*) from player_career_stats where player_id = :'home_player'),
  0::bigint, 'scheduled games do not count toward career stats'
);
select throws_ok('select count(*) from public.game_scorer_pins', '42501', null, 'PIN rows are private: no table access at all');
select throws_ok(
  format('select public.set_scorer_pin(%L, %L)', :'game', 'home'),
  'P0001', 'not an organizer', 'anonymous scorers cannot issue PINs'
);
select throws_ok(
  format('select public.record_event(%L, %L, %L, %L)', :'game', 'home', :'home_pin', '{"type":"timeout"}'),
  'P0001', 'game is not live', 'a valid PIN cannot record events before tipoff'
);

set local role authenticated;
set local request.jwt.claim.sub = :'organizer';
update games set status = 'live', period = 2, clock_ms = 450000, on_court_away = array[:'away_player'::uuid]
where id = :'game';
set local role anon;
set local request.jwt.claim.sub = '';
select is((select status::text from games where id = :'game'), 'live', 'the organizer can start the game');
select is(
  public.record_event(:'game', 'home', :'wrong_pin', '{"type":"timeout"}'),
  null::uuid, 'an incorrect PIN cannot record an event'
);
select throws_ok(
  format('select public.record_event(%L, %L, %L, %L)', :'game', 'home', :'home_pin',
    jsonb_build_object('type', 'fg2_made', 'player_id', :'away_player'::uuid, 'shot_x', 0, 'shot_y', 3)),
  'P0001', 'player is not on this team''s roster', 'a scorer cannot record stats for the opposing roster'
);
select throws_ok(
  format('select public.record_event(%L, %L, %L, %L)', :'game', 'home', :'home_pin', '{"type":"fg2_made","shot_x":0,"shot_y":3}'),
  '23514', null, 'player stats require a player'
);

select coalesce(public.record_event(:'game', 'home', :'home_pin', jsonb_build_object(
  'type', 'fg3_made', 'player_id', :'home_player'::uuid, 'shot_x', 0, 'shot_y', 9,
  -- The opposing lineup sent here is ignored; it comes from the saved game.
  'on_court_home', array[:'home_player'::uuid], 'on_court_away', array[:'bench_player'::uuid]
))::text, '') as shot_id \gset
select results_eq(
  format('select player_id, type::text, period::int, clock_ms, on_court_home, on_court_away, voided
    from public.game_events where id::text = %L', :'shot_id'),
  format('values (%L::uuid, %L::text, 2, 450000, array[%L::uuid], array[%L::uuid], false)',
    :'home_player', 'fg3_made', :'home_player', :'away_player'),
  'record_event saves the lineups and defaults to the console clock'
);
select throws_ok(
  format('select public.record_event(%L, %L, %L, %L)', :'game', 'home', :'home_pin',
    jsonb_build_object('type', 'timeout', 'on_court_home', array[:'away_player'::uuid])),
  'P0001', 'player is not on this team''s roster', 'a phone cannot put an opposing player in its lineup'
);
select throws_ok(
  format('select public.record_event(%L, %L, %L, %L)', :'game', 'home', :'home_pin',
    jsonb_build_object('type', 'timeout', 'on_court_home', array[:'home_player'::uuid, :'home_player'::uuid])),
  'P0001', 'lineup must be up to 5 distinct players', 'a phone lineup cannot repeat a player'
);

select coalesce(public.record_event(:'game', 'away', :'away_pin',
  '{"type":"timeout","player_id":null,"period":1,"clock_ms":120000,"on_court_away":[]}')::text, '') as timeout_id \gset
select results_eq(
  format('select player_id, period::int, clock_ms, on_court_home, on_court_away
    from public.game_events where id::text = %L', :'timeout_id'),
  $$values (null::uuid, 1, 120000, '{}'::uuid[], '{}'::uuid[])$$,
  'a team timeout accepts explicit clock overrides and empty lineups'
);

select is(
  (select count(public.record_event(:'game', 'home', :'home_pin',
    jsonb_build_object('type', event_type, 'player_id', :'home_player'::uuid)
      || case when event_type like 'fg%' then '{"shot_x":0,"shot_y":3}'::jsonb else '{}' end))
   from (values ('fg2_miss'), ('fg3_miss'), ('foul')) as events(event_type)),
  3::bigint, 'missed shots and fouls are saved as events'
);
select results_eq(
  format('select side::text, period::int, points, fouls, timeouts from public.team_period_stats
    where game_id = %L order by period', :'game'),
  $$values ('away'::text, 1, 0, 0, 1), ('home'::text, 2, 3, 1, 0)$$,
  'team totals group points, fouls and timeouts by side and period'
);
select results_eq(
  format('select points, fgm, fga, fg_pct, pf, plus_minus from public.player_game_stats
    where game_id = %L and player_id = %L', :'game', :'home_player'),
  'values (3, 1, 3, 0.333::numeric, 1, 3)', 'the shooter gets points, rounded field goal percentage and plus/minus'
);
select results_eq(
  format('select points, fga, fg_pct, plus_minus from public.player_game_stats
    where game_id = %L and player_id in (%L, %L) order by player_id', :'game', :'away_player', :'bench_player'),
  'values (0, 0, null::numeric, -3), (0, 0, null::numeric, 0)', 'plus/minus includes the opposing lineup and excludes the bench'
);
select results_eq(
  format('select home_points, away_points from public.game_score where game_id = %L', :'game'),
  'values (3, 0)', 'the made three updates the scoreboard'
);
select results_eq(
  format('select games, points, ppg from public.player_career_stats where player_id = %L', :'home_player'),
  'values (1, 3, 3.0::numeric)', 'career stats include the live game'
);
select is(public.void_event(nullif(:'shot_id', '')::uuid, :'wrong_pin'), null::boolean, 'undo rejects an incorrect PIN');
select is(public.void_event(nullif(:'shot_id', '')::uuid, :'home_pin'), true, 'a valid undo succeeds');
select is((select voided from game_events where id::text = :'shot_id'), true, 'undo preserves the event and marks it voided');
select results_eq(
  format('select home_points, away_points from public.game_score where game_id = %L', :'game'),
  'values (0, 0)', 'a voided score is removed from the scoreboard'
);
select results_eq(
  format('select points, fga, fg_pct, plus_minus from public.player_game_stats
    where game_id = %L and player_id = %L', :'game', :'home_player'),
  'values (0, 2, 0.000::numeric, 0)', 'undo removes the shot and its plus/minus from the box score'
);

-- A missing PIN is a wrong PIN.
select is(public.record_event(:'game', 'home', null, '{"type":"timeout"}'), null::uuid, 'a null PIN cannot record');
select is(public.void_event(:'timeout_id'::uuid, null), null::boolean, 'a null PIN cannot undo');
select is(public.set_lineup(:'game', 'home', null, '{}'), null::boolean, 'a null PIN cannot change the lineup');
select is((select status from public.scorer_login(:'game', 'home', null)), 'invalid', 'a null PIN cannot log in');

reset role;
select is(
  (select failed_attempts::int from game_scorer_pins where game_id = :'game' and side = 'home'),
  2, 'rejected writes and undos are counted against the PIN'
);

-- A phone that logged in keeps working after somebody else locks the PIN.
set local role anon;
select token from public.scorer_login(:'game', 'home', :'home_pin') \gset
select matches(:'token'::text, '^[0-9a-f]{32}$', 'a login returns a session token');
reset role;
update game_scorer_pins set failed_attempts = 10 where game_id = :'game' and side = 'home';
set local role anon;
select is((select status from public.scorer_login(:'game', 'home', :'home_pin')), 'locked', 'a locked PIN accepts no new logins');
select is((select status from public.scorer_login(:'game', 'home', :'token')), 'ok', 'a logged-in phone can reload while locked');
select is(public.record_event(:'game', 'away', :'token', '{"type":"timeout"}'), null::uuid, 'a token only works for its own side');

-- Sending a stat again with the same id records it once.
\set retry_id '10000000-0000-4000-8000-000000000009'
select is(
  array(select public.record_event(:'game', 'home', :'token', jsonb_build_object('type', 'timeout', 'id', :'retry_id'))
        from generate_series(1, 2)),
  array[:'retry_id', :'retry_id']::uuid[], 'a resent stat returns the same id, even while locked'
);
select is((select count(*)::int from game_events where id = :'retry_id'), 1, 'a resent stat is recorded once');
select throws_ok(
  format('select public.record_event(%L, %L, %L, %L)', :'game', 'away', :'away_pin',
    jsonb_build_object('type', 'timeout', 'id', :'retry_id')),
  'P0001', 'event id already used', 'a side cannot claim the other side''s event id'
);

-- Final: phones can no longer change the result, and only players who played get the game.
reset role;
update games set status = 'final' where id = :'game';
set local role anon;
select throws_ok(
  format('select public.void_event(%L, %L)', :'retry_id', :'token'),
  'P0001', 'game is not live', 'a phone cannot undo after the final buzzer'
);
select is((select count(*)::int from player_career_stats where player_id = :'bench_player'), 0, 'a player who never played has no career game');

set local role authenticated;
set local request.jwt.claim.sub = :'organizer';
select public.set_scorer_pin(:'game', 'home') as new_pin \gset
set local role anon;
select is((select status from public.scorer_login(:'game', 'home', :'token')), 'invalid', 'a new PIN signs the old phones out');
reset role;

select * from finish();
rollback;
