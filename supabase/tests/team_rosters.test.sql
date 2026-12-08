-- A team's players are on the roster of its games, whichever was created first.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

\set game '20000000-0000-4000-8000-000000000001'
\set done '20000000-0000-4000-8000-000000000002'
\set home '20000000-0000-4000-8000-00000000000a'
\set away '20000000-0000-4000-8000-00000000000b'
\set organizer '20000000-0000-4000-8000-00000000000c'

insert into teams (id, name) values (:'home', 'TAP Roster Home'), (:'away', 'TAP Roster Away');
insert into games (id, home_team_id, away_team_id, status) values
  (:'game', :'home', :'away', 'scheduled'), (:'done', :'home', :'away', 'final');
insert into auth.users (id) values (:'organizer');
insert into organizers (user_id) values (:'organizer');

create temp view roster as
  select p.name, gp.side::text from game_players gp join players p on p.id = gp.player_id
  where gp.game_id = '20000000-0000-4000-8000-000000000001' order by p.name;
create temp view court as
  select array(select p.name from unnest(g.on_court_home) with ordinality c(id, n) join players p using (id) order by n) as home,
    array(select p.name from unnest(g.on_court_away) with ordinality c(id, n) join players p using (id) order by n) as away
  from games g where g.id = '20000000-0000-4000-8000-000000000001';
grant select on roster, court to authenticated;

set local role authenticated;
set local request.jwt.claim.sub = :'organizer';

insert into players (name, jersey_number, team_id) select 'T' || n, n, :'home' from generate_series(1, 6) n;
select is((select count(*)::int from roster where side = 'home'), 6, 'players added after the game join its roster');
select is((select home from court), '{T1,T2,T3,T4,T5}'::text[], 'the first five are on court');
select is((select count(*)::int from game_players where game_id = :'done'), 0, 'a final game is left alone');

update players set team_id = :'away' where name = 'T1' and team_id = :'home';
select is((select side from roster where name = 'T1'), 'away', 'changing teams changes sides');
select results_eq('select home, away from court', $$values ('{T2,T3,T4,T5}'::text[], '{T1}'::text[])$$, 'and lineups');

select lives_ok(format('delete from players where name = %L and team_id = %L', 'T2', :'home'), 'a scheduled game does not block a delete');
select is((select home from court), '{T3,T4,T5}'::text[], 'a deleted player leaves the lineup');

delete from game_players where game_id = :'game' and player_id = (select id from players where name = 'T6' and team_id = :'home');
update players set jersey_number = 66, team_id = team_id where name = 'T6' and team_id = :'home';
select is((select count(*)::int from roster where name = 'T6'), 0, 'a player marked absent stays absent when edited');

update games set status = 'live' where id = :'game';
insert into players (name, team_id) values ('T7', :'home');
select is((select side from roster where name = 'T7'), 'home', 'a late arrival joins a live game');
select is((select home from court), '{T3,T4,T5}'::text[], 'on the bench');
update players set team_id = null where name = 'T3' and team_id = :'home';
select is((select side from roster where name = 'T3'), 'home', 'nobody leaves a live game');
select throws_ok(format('delete from players where name = %L and team_id = %L', 'T7', :'home'), '23503', null, 'nor can be deleted from it');

select * from finish();
rollback;
