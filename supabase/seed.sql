-- Local dev seed: two teams, 8 players each, one scheduled game with full rosters.
insert into public.teams (id, name, color) values
  ('00000000-0000-0000-0000-0000000000a1', 'Ravens', '#1f4e9c'),
  ('00000000-0000-0000-0000-0000000000b1', 'Hornets', '#d98c00');

insert into public.players (name, jersey_number, team_id)
select t.prefix || ' Player ' || n, n * 3, t.id
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'Raven'),
  ('00000000-0000-0000-0000-0000000000b1'::uuid, 'Hornet')
) as t(id, prefix)
cross join generate_series(1, 8) as n;

insert into public.games (id, home_team_id, away_team_id, scheduled_at) values
  ('00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', now());

insert into public.game_players (game_id, player_id, side)
select '00000000-0000-0000-0000-000000000001', p.id,
  case when p.team_id = '00000000-0000-0000-0000-0000000000a1' then 'home'::public.side else 'away'::public.side end
from public.players p;
