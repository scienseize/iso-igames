-- Fixes found by simulating whole games (tests/game-simulation.e2e.mjs):
--   1. A null PIN passed every PIN check: crypt(null, hash) is null, and `hash <> null` isn't true.
--   2. Anyone could lock a scorer out mid-game with 10 wrong guesses. A login now returns a session
--      token, and the lockout only stops new PIN logins, not phones that are already in.
--   3. Retrying a stat after a lost reply counted it twice. Phones now send the event's id.
--   4. Phones could undo stats after the game was final.
--   5. Players who never took the court were credited with a game.

-- Sessions ------------------------------------------------------------------

-- sha256 of each logged-in phone's token. A token is 128 random bits, so it needs no salt or
-- attempt limit. It lives and dies with its PIN: same expiry, and a new PIN signs every phone out.
alter table public.game_scorer_pins add column session_hashes text[] not null default '{}';

create or replace function public.set_scorer_pin(p_game_id uuid, p_side public.side)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_pin text;
begin
  if not public.is_organizer() then
    raise exception 'not an organizer';
  end if;
  v_pin := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 10000)::text, 4, '0');
  insert into public.game_scorer_pins (game_id, side, pin_hash, expires_at)
  values (p_game_id, p_side, extensions.crypt(v_pin, extensions.gen_salt('bf')), now() + interval '6 hours')
  on conflict (game_id, side) do update
    set pin_hash = excluded.pin_hash, failed_attempts = 0, expires_at = excluded.expires_at, session_hashes = '{}';
  return v_pin;
end $$;

-- p_pin is the 4-digit PIN or a session token from scorer_login. Same contract as before: true when
-- valid, wrong PINs count toward the lockout, and callers must `return null` on false, not raise.
create or replace function public.check_scorer_pin(p_game_id uuid, p_side public.side, p_pin text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v public.game_scorer_pins;
begin
  if p_pin is null then
    return false;
  end if;
  select * into v from public.game_scorer_pins where game_id = p_game_id and side = p_side for update;
  if not found or v.expires_at < now() then
    return false;
  end if;
  if length(p_pin) = 32 then
    return encode(extensions.digest(p_pin, 'sha256'), 'hex') = any (v.session_hashes);
  end if;
  if v.failed_attempts >= 10 then
    return false;
  end if;
  if v.pin_hash is distinct from extensions.crypt(p_pin, v.pin_hash) then
    update public.game_scorer_pins set failed_attempts = failed_attempts + 1
    where game_id = p_game_id and side = p_side;
    return false;
  end if;
  return true;
end $$;

-- Phone login with the PIN, or with a stored token after a reload.
-- status: 'ok' | 'invalid' | 'locked' | 'expired' | 'missing'; token: what the phone sends from now on.
create function public.scorer_login(p_game_id uuid, p_side public.side, p_pin text)
returns table (status text, token text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
  v_token text;
begin
  if length(p_pin) = 32 and public.check_scorer_pin(p_game_id, p_side, p_pin) then
    return query select 'ok', p_pin;
    return;
  end if;
  v_status := public.verify_scorer_pin(p_game_id, p_side, p_pin);
  if v_status = 'ok' then
    v_token := encode(extensions.gen_random_bytes(16), 'hex');
    update public.game_scorer_pins p
    set session_hashes = p.session_hashes || encode(extensions.digest(v_token, 'sha256'), 'hex')
    where p.game_id = p_game_id and p.side = p_side;
  end if;
  return query select v_status, v_token;
end $$;
grant execute on function public.scorer_login to anon, authenticated;

-- Stats ---------------------------------------------------------------------

-- Same contract as 20261206000000_record_event_lineup_scope.sql, plus an optional p_event.id chosen
-- by the phone. Sending the same id again returns it without recording the stat twice.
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
  v_id uuid := coalesce(nullif(p_event->>'id', '')::uuid, gen_random_uuid());
  v_existing public.game_events;
begin
  if public.check_scorer_pin(p_game_id, p_side, p_pin) is not true then
    return null;
  end if;
  -- The lock also makes two copies of one request wait for each other.
  select * into v_game from public.games where id = p_game_id for update;
  select * into v_existing from public.game_events where id = v_id;
  if found then
    if v_existing.game_id = p_game_id and v_existing.side = p_side then
      return v_id;
    end if;
    raise exception 'event id already used';
  end if;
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

  insert into public.game_events (id, game_id, side, player_id, type, period, clock_ms, on_court_home, on_court_away, shot_x, shot_y)
  values (
    v_id, p_game_id, p_side, v_player, v_type,
    coalesce((p_event->>'period')::smallint, v_game.period),
    coalesce((p_event->>'clock_ms')::integer, v_game.clock_ms),
    case when p_side = 'home' then v_own else v_game.on_court_home end,
    case when p_side = 'away' then v_own else v_game.on_court_away end,
    v_x, v_y
  );
  return v_id;
end $$;

-- Same contract as before, but only while the game is live, like record_event. Organizers can still
-- void from the console at any time. Repeating an undo that already went through is fine.
create or replace function public.void_event(p_event_id uuid, p_pin text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.game_events;
  v_status public.game_status;
begin
  select * into v_event from public.game_events where id = p_event_id;
  if not found then
    raise exception 'event not found';
  end if;
  if public.check_scorer_pin(v_event.game_id, v_event.side, p_pin) is not true then
    return null;
  end if;
  if v_event.voided then
    return true;
  end if;
  select status into v_status from public.games where id = v_event.game_id for update;
  if v_status is distinct from 'live' then
    raise exception 'game is not live';
  end if;
  update public.game_events set voided = true where id = p_event_id;
  return true;
end $$;

-- Box score: adds `played` (last column): on court for, or credited with, at least one event.
-- Keep in sync with src/lib/stats.ts.
create or replace view public.player_game_stats with (security_invoker = true) as
with box as (
  select game_id, player_id,
    sum(points)::int as points,
    count(*) filter (where type in ('fg2_made', 'fg3_made'))::int as fgm,
    count(*) filter (where type in ('fg2_made', 'fg2_miss', 'fg3_made', 'fg3_miss'))::int as fga,
    count(*) filter (where type = 'fg3_made')::int as fg3m,
    count(*) filter (where type in ('fg3_made', 'fg3_miss'))::int as fg3a,
    count(*) filter (where type = 'ft_made')::int as ftm,
    count(*) filter (where type in ('ft_made', 'ft_miss'))::int as fta,
    count(*) filter (where type = 'oreb')::int as oreb,
    count(*) filter (where type = 'dreb')::int as dreb,
    count(*) filter (where type = 'ast')::int as ast,
    count(*) filter (where type = 'stl')::int as stl,
    count(*) filter (where type = 'blk')::int as blk,
    count(*) filter (where type = 'tov')::int as tov,
    count(*) filter (where type = 'foul')::int as pf
  from public.scored_events
  where player_id is not null
  group by game_id, player_id
),
court as (
  -- One row per player who was on court for any event, with the +/- from the scoring ones.
  select gp.game_id, gp.player_id,
    sum(case when s.side = gp.side then s.points else -s.points end)::int as plus_minus
  from public.game_players gp
  join public.scored_events s on s.game_id = gp.game_id
    and gp.player_id = any (case gp.side when 'home' then s.on_court_home else s.on_court_away end)
  group by gp.game_id, gp.player_id
)
select gp.game_id, gp.player_id, gp.side,
  coalesce(b.points, 0) as points,
  coalesce(b.fgm, 0) as fgm, coalesce(b.fga, 0) as fga,
  round(b.fgm::numeric / nullif(b.fga, 0), 3) as fg_pct,
  coalesce(b.fg3m, 0) as fg3m, coalesce(b.fg3a, 0) as fg3a,
  round(b.fg3m::numeric / nullif(b.fg3a, 0), 3) as fg3_pct,
  coalesce(b.ftm, 0) as ftm, coalesce(b.fta, 0) as fta,
  round(b.ftm::numeric / nullif(b.fta, 0), 3) as ft_pct,
  coalesce(b.oreb, 0) as oreb, coalesce(b.dreb, 0) as dreb,
  coalesce(b.oreb, 0) + coalesce(b.dreb, 0) as reb,
  coalesce(b.ast, 0) as ast, coalesce(b.stl, 0) as stl, coalesce(b.blk, 0) as blk,
  coalesce(b.tov, 0) as tov, coalesce(b.pf, 0) as pf,
  coalesce(c.plus_minus, 0) as plus_minus,
  (b.player_id is not null or c.player_id is not null) as played
from public.game_players gp
left join box b using (game_id, player_id)
left join court c using (game_id, player_id);

create or replace view public.player_career_stats with (security_invoker = true) as
select s.player_id,
  count(*)::int as games,
  sum(s.points)::int as points, round(avg(s.points), 1) as ppg,
  sum(s.reb)::int as reb, round(avg(s.reb), 1) as rpg,
  sum(s.ast)::int as ast, round(avg(s.ast), 1) as apg,
  sum(s.stl)::int as stl, sum(s.blk)::int as blk, sum(s.tov)::int as tov,
  sum(s.fgm)::int as fgm, sum(s.fga)::int as fga,
  round(sum(s.fgm)::numeric / nullif(sum(s.fga), 0), 3) as fg_pct,
  sum(s.fg3m)::int as fg3m, sum(s.fg3a)::int as fg3a,
  round(sum(s.fg3m)::numeric / nullif(sum(s.fg3a), 0), 3) as fg3_pct,
  sum(s.ftm)::int as ftm, sum(s.fta)::int as fta,
  round(sum(s.ftm)::numeric / nullif(sum(s.fta), 0), 3) as ft_pct,
  sum(s.plus_minus)::int as plus_minus
from public.player_game_stats s
join public.games g on g.id = s.game_id and g.status <> 'scheduled'
where s.played
group by s.player_id;
