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

-- One completed game for the home page: Sixers vs Celtics, full 4-quarter event log.
insert into public.teams (id, name, color) values
  ('00000000-0000-0000-0000-0000000000e1', 'Sixers', '#006bb6'),
  ('00000000-0000-0000-0000-0000000000f1', 'Celtics', '#007a33');

-- Roster order matters: first 5 start, the rest come off the bench.
insert into public.players (id, name, jersey_number, team_id)
select ('30000000-0000-0000-0000-000000000' || t.code || lpad(r.ord::text, 2, '0'))::uuid,
  r.name, r.jersey, t.id
from (values
  ('00000000-0000-0000-0000-0000000000e1'::uuid, 'e', array['Tyrese Maxey','VJ Edgecombe','Paul George','Kelly Oubre Jr.','Joel Embiid','Quentin Grimes','Andre Drummond','Kyle Lowry','Jared McCain','Justin Edwards'], array[0,77,8,9,21,5,1,7,20,19]),
  ('00000000-0000-0000-0000-0000000000f1'::uuid, 'f', array['Derrick White','Jaylen Brown','Jayson Tatum','Sam Hauser','Neemias Queta','Payton Pritchard','Anfernee Simons','Jordan Walsh','Luka Garza','Xavier Tillman'], array[9,7,0,30,88,11,4,27,77,26])
) as t(id, code, names, jerseys)
cross join lateral unnest(t.names, t.jerseys) with ordinality as r(name, jersey, ord);

insert into public.games (id, home_team_id, away_team_id, status, period, clock_ms, shot_clock_ms,
  scheduled_at, started_at) values
  ('00000000-0000-0000-0000-000000000004',
   '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', 'final', 4, 0, 0,
   now() - interval '1 day', now() - interval '1 day');

insert into public.game_players (game_id, player_id, side)
select '00000000-0000-0000-0000-000000000004', p.id,
  case when p.team_id = '00000000-0000-0000-0000-0000000000e1' then 'home'::public.side else 'away'::public.side end
from public.players p
where p.team_id in ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1');

-- Deterministic possession-by-possession sim. ponytail: random outcomes, not a real box score.
do $$
declare
  g constant uuid := '00000000-0000-0000-0000-000000000004';
  home uuid[] := array(select id from public.players where team_id = '00000000-0000-0000-0000-0000000000e1' order by id);
  away uuid[] := array(select id from public.players where team_id = '00000000-0000-0000-0000-0000000000f1' order by id);
  on_h uuid[]; on_a uuid[]; off uuid[]; def uuid[];
  s public.side; o public.side;
  per int; k int; clk int; r float; shooter uuid; a float; d float; made boolean;
  t timestamptz := (select started_at from public.games where id = g);
begin
  perform setseed(0.76);
  for per in 1..4 loop
    for k in 1..46 loop
      clk := greatest(600000 - k * 12800 - floor(random() * 3000)::int, 1000);
      t := t + interval '40 seconds';
      -- Starters open and close each quarter; the bench plays the middle.
      if clk between 200000 and 400000 then
        on_h := array[home[1], home[2], home[6], home[7], home[9]];
        on_a := array[away[1], away[2], away[6], away[8], away[10]];
      else
        on_h := home[1:5]; on_a := away[1:5];
      end if;
      s := case when k % 2 = per % 2 then 'home' else 'away' end;
      o := case when s = 'home' then 'away' else 'home' end;
      off := case when s = 'home' then on_h else on_a end;
      def := case when s = 'home' then on_a else on_h end;
      -- Weighted toward the first players in the lineup (the stars).
      shooter := off[1 + floor(power(random(), 1.4) * 5)::int];
      r := random();

      if r < 0.08 then
        insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, created_at)
        values (g, s, shooter, 'tov', per, clk, on_h, on_a, t),
               (g, o, def[1 + floor(random() * 5)::int], 'stl', per, clk, on_h, on_a, t);
      elsif r < 0.18 then
        insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, created_at)
        values (g, o, def[1 + floor(random() * 5)::int], 'foul', per, clk, on_h, on_a, t),
               (g, s, shooter, case when random() < 0.78 then 'ft_made' else 'ft_miss' end::public.event_type, per, clk, on_h, on_a, t),
               (g, s, shooter, case when random() < 0.78 then 'ft_made' else 'ft_miss' end::public.event_type, per, clk, on_h, on_a, t);
      else
        if r < 0.55 then  -- two
          a := radians(-85 + random() * 170); d := 0.4 + random() * 5.4;
          made := random() < 0.53;
        else              -- three
          a := radians(-70 + random() * 140); d := 7.0 + random() * 1.0;
          made := random() < 0.36;
        end if;
        insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, created_at, shot_x, shot_y)
        values (g, s, shooter,
          (case when d > 6.75 then 'fg3' else 'fg2' end || case when made then '_made' else '_miss' end)::public.event_type,
          per, clk, on_h, on_a, t, d * sin(a), 1.575 + d * cos(a));
        if made and random() < 0.6 then
          insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, created_at)
          values (g, s, (select p from unnest(off) p where p <> shooter order by random() limit 1), 'ast', per, clk, on_h, on_a, t);
        elsif not made then
          if d < 3 and random() < 0.25 then
            insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, created_at)
            values (g, o, def[5], 'blk', per, clk, on_h, on_a, t);
          end if;
          if random() < 0.75 then
            insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, created_at)
            values (g, o, def[1 + floor(random() * 5)::int], 'dreb', per, clk - 1500, on_h, on_a, t);
          else
            insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, created_at)
            values (g, s, off[4 + floor(random() * 2)::int], 'oreb', per, clk - 1500, on_h, on_a, t);
          end if;
        end if;
      end if;
      if k in (20, 38) then
        insert into public.game_events (game_id, side, type, period, clock_ms, on_court_home, on_court_away, created_at)
        values (g, o, 'timeout', per, clk, on_h, on_a, t);
      end if;
    end loop;
  end loop;

  update public.games set ended_at = t where id = g;
end $$;
