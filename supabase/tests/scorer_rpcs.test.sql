-- Smoke test for the phone RPCs against seed.sql. Run: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

\set g '\'00000000-0000-0000-0000-000000000001\''

-- Arrange as postgres: known PIN for home, game live.
insert into game_scorer_pins (game_id, side, pin_hash, expires_at)
values (:g, 'home', crypt('1234', gen_salt('bf')), now() + interval '1 hour');
update games set status = 'live' where id = :g;

create temp table t as
select (select array_agg(player_id order by player_id) from (
  select player_id from game_players where game_id = :g and side = 'home' order by player_id limit 5) s) as home5,
  (select player_id from game_players where game_id = :g and side = 'away' limit 1) as away1;
grant select on t to anon;

set local role anon;

select is(verify_scorer_pin(:g, 'home', '0000'), false, 'wrong PIN rejected');
select is(verify_scorer_pin(:g, 'home', '1234'), true, 'right PIN accepted');
select is(set_lineup(:g, 'home', '0000', (select home5 from t)), null, 'set_lineup: wrong PIN returns null');
select is(set_lineup(:g, 'home', '1234', (select home5 from t)), true, 'set_lineup: own roster accepted');
select throws_ok(
  format('select set_lineup(%L, ''home'', ''1234'', array[%L]::uuid[])', :g, (select away1 from t)),
  'player is not on this team''s roster', 'set_lineup: other team''s player rejected');
select is(record_event(:g, 'home', '0000', '{"type":"fg2_made"}'), null, 'record_event: wrong PIN returns null');
select isnt(record_event(:g, 'home', '1234', jsonb_build_object('type', 'fg2_made', 'player_id', (select home5[1] from t))),
  null, 'record_event: accepted');
select is((select on_court_home from game_events where game_id = :g), (select home5 from t),
  'record_event snapshots the stored lineup');

reset role;
select is((select failed_attempts from game_scorer_pins where game_id = :g and side = 'home')::int, 3,
  'wrong PINs counted toward lockout');

select * from finish();
rollback;
