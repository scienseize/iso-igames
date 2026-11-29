-- Replace both rosters of a game in one transaction, and keep the saved lineups valid.
-- The admin page used to save each side with separate delete + upsert requests, so a failed
-- save could drop roster rows, and a removed player stayed in games.on_court_*.

-- Organizer only. Each list is that side's whole roster. Raises (and changes nothing) when a
-- player doesn't exist or is listed on both sides. Lineups keep their order, minus anyone no
-- longer on that side's roster.
create function public.replace_game_rosters(p_game_id uuid, p_home uuid[], p_away uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_home uuid[] := array(select distinct pid from unnest(coalesce(p_home, '{}')) as r(pid));
  v_away uuid[] := array(select distinct pid from unnest(coalesce(p_away, '{}')) as r(pid));
begin
  if not public.is_organizer() then
    raise exception 'not an organizer' using errcode = '42501';
  end if;
  -- set_lineup takes the same row lock, so a scorer's lineup save can't interleave with this.
  perform 1 from public.games where id = p_game_id for update;
  if not found then
    raise exception 'game not found' using errcode = 'P0002';
  end if;
  if v_home && v_away then
    raise exception 'a player cannot be on both rosters' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_home || v_away) as r(pid)
    where not exists (select 1 from public.players p where p.id = r.pid)
  ) then
    raise exception 'roster player does not exist' using errcode = '23503';
  end if;

  delete from public.game_players where game_id = p_game_id;
  insert into public.game_players (game_id, player_id, side)
  select p_game_id, pid, 'home'::public.side from unnest(v_home) as r(pid)
  union all
  select p_game_id, pid, 'away'::public.side from unnest(v_away) as r(pid);

  update public.games set
    on_court_home = array(
      select c.pid from unnest(on_court_home) with ordinality as c(pid, n) where c.pid = any(v_home) order by c.n),
    on_court_away = array(
      select c.pid from unnest(on_court_away) with ordinality as c(pid, n) where c.pid = any(v_away) order by c.n)
  where id = p_game_id;
end $$;

-- Same contract as before; now locks the game row before checking the roster, matching
-- replace_game_rosters, so a lineup can't be validated against a roster that is being replaced.
create or replace function public.set_lineup(p_game_id uuid, p_side public.side, p_pin text, p_player_ids uuid[])
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[] := coalesce(p_player_ids, '{}');
begin
  if not public.check_scorer_pin(p_game_id, p_side, p_pin) then
    return null;
  end if;
  perform 1 from public.games where id = p_game_id for update;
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
