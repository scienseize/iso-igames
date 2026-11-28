-- Shot locations for shot charts. Metres on a FIBA half court:
--   x in [-7.5, 7.5], 0 = basket centre; y in [0, 14] from the baseline; basket at (0, 1.575).
-- Keep the court constants in sync with src/lib/court.ts.

alter table public.game_events
  add column shot_x real,
  add column shot_y real,
  add constraint shot_location_shape check (
    (shot_x is null and shot_y is null)
    or (
      shot_x between -7.5 and 7.5 and shot_y between 0 and 14
      and type in ('fg2_made', 'fg2_miss', 'fg3_made', 'fg3_miss')
    )
  );

-- "Required" lives here, not in a table constraint: an UPDATE (void_event) re-checks
-- the row, so a NOT NULL-style rule would block voiding older location-less shots.
-- Same signature as before; shot_x/shot_y are new optional p_event keys.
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
  v_id uuid;
begin
  if not public.check_scorer_pin(p_game_id, p_side, p_pin) then
    return null;
  end if;
  select * into v_game from public.games where id = p_game_id;
  if v_game.status <> 'live' then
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
  insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, shot_x, shot_y)
  values (
    p_game_id, p_side, v_player, v_type,
    coalesce((p_event->>'period')::smallint, v_game.period),
    coalesce((p_event->>'clock_ms')::integer, v_game.clock_ms),
    case when p_event ? 'on_court_home'
      then array(select jsonb_array_elements_text(p_event->'on_court_home')::uuid)
      else v_game.on_court_home end,
    case when p_event ? 'on_court_away'
      then array(select jsonb_array_elements_text(p_event->'on_court_away')::uuid)
      else v_game.on_court_away end,
    v_x, v_y
  )
  returning id into v_id;
  return v_id;
end $$;
