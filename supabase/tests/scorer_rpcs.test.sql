-- Smoke test for the phone RPCs against seed.sql. Run: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(28);

-- The first seeded Pythons–Stallions game (final; reopened here, and its events cleared, until the rollback).
\set g '\'c5bd49ca-f8df-4a19-8c4c-ae7c34aecc2c\''

-- Arrange as postgres: known PIN for home, game live. Clear what local use has added (rolled back below).
delete from game_events where game_id = :g;
delete from game_scorer_pins where game_id = :g;
insert into game_scorer_pins (game_id, side, pin_hash, expires_at)
values (:g, 'home', crypt('1234', gen_salt('bf')), now() + interval '1 hour');
update games set status = 'live' where id = :g;

create temp table t as
select (select array_agg(player_id order by player_id) from (
  select player_id from game_players where game_id = :g and side = 'home' order by player_id limit 5) s) as home5,
  (select player_id from game_players where game_id = :g and side = 'away' limit 1) as away1;
grant select on t to anon;

set local role anon;

select is(verify_scorer_pin(:g, 'home', '0000'), 'invalid', 'wrong PIN rejected');
select is(verify_scorer_pin(:g, 'home', '1234'), 'ok', 'right PIN accepted');
select is(set_lineup(:g, 'home', '0000', (select home5 from t)), null, 'set_lineup: wrong PIN returns null');
select is(set_lineup(:g, 'home', '1234', (select home5 from t)), true, 'set_lineup: own roster accepted');
select throws_ok(
  format('select set_lineup(%L, ''home'', ''1234'', array[%L]::uuid[])', :g, (select away1 from t)),
  'player is not on this team''s roster', 'set_lineup: other team''s player rejected');
select is(record_event(:g, 'home', '0000', '{"type":"fg2_made"}'), null, 'record_event: wrong PIN returns null');
select isnt(record_event(:g, 'home', '1234', jsonb_build_object('type', 'fg2_made', 'player_id', (select home5[1] from t), 'shot_x', 1.5, 'shot_y', 3)),
  null, 'record_event: accepted');
select is((select on_court_home from game_events where game_id = :g), (select home5 from t),
  'record_event snapshots the stored lineup');
select is((select array[shot_x, shot_y] from game_events where game_id = :g), array[1.5, 3]::real[],
  'record_event stores the shot location');
select throws_ok(
  format('select record_event(%L, ''home'', ''1234'', %L)', :g,
    jsonb_build_object('type', 'fg3_miss', 'player_id', (select home5[1] from t))),
  'shot location required', 'field goal without a location rejected');
select throws_ok(
  format('select record_event(%L, ''home'', ''1234'', %L)', :g,
    jsonb_build_object('type', 'fg2_miss', 'player_id', (select home5[1] from t)) || location),
  'P0001', 'shot location required', description)
from (values
  ('{"shot_x":0}'::jsonb, 'field goal with only x is rejected'),
  ('{"shot_y":0}', 'field goal with only y is rejected'),
  ('{"shot_x":null,"shot_y":0}', 'field goal with an explicit null coordinate is rejected')
) as cases(location, description);
select throws_ok(
  format('select record_event(%L, ''home'', ''1234'', %L)', :g,
    jsonb_build_object('type', 'foul', 'player_id', (select home5[1] from t), 'shot_x', 0, 'shot_y', 3)),
  '23514', null, 'location on a non-shot event rejected');
select throws_ok(
  format('select record_event(%L, ''home'', ''1234'', %L)', :g,
    jsonb_build_object('type', 'fg3_made', 'player_id', (select home5[1] from t)) || location),
  '23514', null, description)
from (values
  ('{"shot_x":-7.625,"shot_y":3}'::jsonb, 'location beyond the left sideline is rejected'),
  ('{"shot_x":7.625,"shot_y":3}', 'location beyond the right sideline is rejected'),
  ('{"shot_x":0,"shot_y":-0.125}', 'location beyond the baseline is rejected'),
  ('{"shot_x":0,"shot_y":14.125}', 'location beyond half court is rejected'),
  ('{"shot_x":"NaN","shot_y":3}', 'NaN coordinate is rejected'),
  ('{"shot_x":0,"shot_y":"Infinity"}', 'infinite coordinate is rejected')
) as cases(location, description);
select is(
  (select count(record_event(:g, 'home', '1234',
    jsonb_build_object('type', 'fg3_miss', 'player_id', (select home5[1] from t), 'shot_x', x, 'shot_y', y)))
   from (values (-7.5, 0), (7.5, 14)) as edges(x, y)),
  2::bigint, 'both half-court coordinate limits are inclusive');
select results_eq(
  format('select shot_x, shot_y from game_events where game_id = %L and type = ''fg3_miss'' order by shot_x', :g),
  'values (-7.5::real, 0::real), (7.5::real, 14::real)',
  'boundary coordinates are stored exactly and rejected shots leave no rows');

reset role;
select is((select failed_attempts from game_scorer_pins where game_id = :g and side = 'home')::int, 3,
  'wrong PINs counted toward lockout');

-- A shot recorded before locations existed can still be voided.
insert into game_events (id, game_id, side, player_id, type, period, clock_ms)
values ('00000000-0000-0000-0000-00000000ff01', :g, 'home', (select home5[1] from t), 'fg2_made', 1, 1000);
set local role anon;
select is(void_event('00000000-0000-0000-0000-00000000ff01', '1234'), true, 'old location-less shot can be voided');
reset role;

-- verify_scorer_pin says why a login failed.
set local role anon;
select is(verify_scorer_pin(:g, 'away', '1234'), 'missing', 'no PIN issued for the side: missing');
reset role;
update game_scorer_pins set expires_at = now() - interval '1 minute' where game_id = :g and side = 'home';
set local role anon;
select is(verify_scorer_pin(:g, 'home', '1234'), 'expired', 'an expired PIN reports expired, even when correct');
reset role;
update game_scorer_pins set expires_at = now() + interval '1 hour', failed_attempts = 9
where game_id = :g and side = 'home';
set local role anon;
select is(verify_scorer_pin(:g, 'home', '0000'), 'locked', 'the 10th wrong PIN reports locked');
select is(verify_scorer_pin(:g, 'home', '1234'), 'locked', 'a locked PIN stays locked, even when correct');
reset role;

select * from finish();
rollback;
