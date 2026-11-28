-- Current lineups live on games, so each phone only manages its own side and
-- record_event can snapshot both sides for +/-. Adds a PIN check for the phone login.

alter table public.games
  add column on_court_home uuid[] not null default '{}',
  add column on_court_away uuid[] not null default '{}';

-- Phone login. A wrong PIN counts toward the 10-attempt lockout.
create function public.verify_scorer_pin(p_game_id uuid, p_side public.side, p_pin text)
returns boolean
language sql security definer set search_path = ''
as $$ select public.check_scorer_pin(p_game_id, p_side, p_pin) $$;

-- Set one side's on-court players (0-5, from that side's roster).
-- Returns true on success, null if the PIN is rejected.
create function public.set_lineup(p_game_id uuid, p_side public.side, p_pin text, p_player_ids uuid[])
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[] := coalesce(p_player_ids, '{}');
begin
  if not public.check_scorer_pin(p_game_id, p_side, p_pin) then
    return null;
  end if;
  if cardinality(v_ids) > 5 or cardinality(v_ids) <> (select count(distinct id) from unnest(v_ids) as id) then
    raise exception 'lineup must be up to 5 distinct players';
  end if;
  if exists (
    select 1 from unnest(v_ids) as id
    where not exists (
      select 1 from public.game_players gp
      where gp.game_id = p_game_id and gp.player_id = id and gp.side = p_side
    )
  ) then
    raise exception 'player is not on this team''s roster';
  end if;
  update public.games set
    on_court_home = case when p_side = 'home' then v_ids else on_court_home end,
    on_court_away = case when p_side = 'away' then v_ids else on_court_away end
  where id = p_game_id;
  return true;
end $$;

-- Same contract as before; on_court_* now default to the stored lineups when omitted.
-- (The old version's coalesce never fired: array() over no rows is '{}', not null.)
create or replace function public.record_event(p_game_id uuid, p_side public.side, p_pin text, p_event jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_game public.games;
  v_player uuid := nullif(p_event->>'player_id', '')::uuid;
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
  insert into public.game_events (game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away)
  values (
    p_game_id, p_side, v_player,
    (p_event->>'type')::public.event_type,
    coalesce((p_event->>'period')::smallint, v_game.period),
    coalesce((p_event->>'clock_ms')::integer, v_game.clock_ms),
    case when p_event ? 'on_court_home'
      then array(select jsonb_array_elements_text(p_event->'on_court_home')::uuid)
      else v_game.on_court_home end,
    case when p_event ? 'on_court_away'
      then array(select jsonb_array_elements_text(p_event->'on_court_away')::uuid)
      else v_game.on_court_away end
  )
  returning id into v_id;
  return v_id;
end $$;
