-- A scorer phone may only describe its own side. record_event used to store whatever lineups the
-- client sent for both sides, so one phone could rewrite the other team's on-court snapshot
-- (and +/-) or list players who aren't on its roster.
-- Now: this side's lineup (from p_event, else the saved one) must be up to 5 distinct players from
-- this side's roster, and the opposing lineup always comes from the saved game; any opposing
-- on_court_* the client sends is ignored. The game row is locked like set_lineup and
-- replace_game_rosters, so the saved lineups and rosters can't change mid-check.
-- Same signature and p_event keys as 20261201000000_shot_location.sql.
create or replace function public.record_event(p_game_id uuid, p_side public.side, p_pin text, p_event jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_game public.games;
  v_player uuid := nullif(p_event->>'player_id', '')::uuid;
  v_type public.event_type := (p_event->>'type')::public.event_type;
  v_x real := (p_event->>'shot_x')::real;
  v_y real := (p_event->>'shot_y')::real;
  v_key text := case when p_side = 'home' then 'on_court_home' else 'on_court_away' end;
  v_own uuid[];
  v_id uuid;
begin
  if not public.check_scorer_pin(p_game_id, p_side, p_pin) then
    return null;
  end if;
  select * into v_game from public.games where id = p_game_id for update;
  if v_game.status is distinct from 'live' then
    raise exception 'game is not live';
  end if;
  if v_player is not null and not exists (
    select 1 from public.game_players where game_id = p_game_id and player_id = v_player and side = p_side
  ) then
    raise exception 'player is not on this team''s roster';
  end if;
  if v_type in ('fg2_made', 'fg2_miss', 'fg3_made', 'fg3_miss') and (v_x is null or v_y is null) then
    raise exception 'shot location required';
  end if;

  v_own := case
    when jsonb_typeof(p_event->v_key) = 'array'
      then array(select jsonb_array_elements_text(p_event->v_key)::uuid)
    when p_side = 'home' then v_game.on_court_home
    else v_game.on_court_away
  end;
  -- count(distinct) skips nulls, so a null entry fails this check too.
  if cardinality(v_own) > 5 or cardinality(v_own) <> (select count(distinct pid) from unnest(v_own) as r(pid)) then
    raise exception 'lineup must be up to 5 distinct players';
  end if;
  if exists (
    select 1 from unnest(v_own) as r(pid)
    where not exists (
      select 1 from public.game_players gp
      where gp.game_id = p_game_id and gp.player_id = r.pid and gp.side = p_side
    )
  ) then
    raise exception 'player is not on this team''s roster';
  end if;

  insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, shot_x, shot_y)
  values (
    p_game_id, p_side, v_player, v_type,
    coalesce((p_event->>'period')::smallint, v_game.period),
    coalesce((p_event->>'clock_ms')::integer, v_game.clock_ms),
    case when p_side = 'home' then v_own else v_game.on_court_home end,
    case when p_side = 'away' then v_own else v_game.on_court_away end,
    v_x, v_y
  )
  returning id into v_id;
  return v_id;
end $$;
