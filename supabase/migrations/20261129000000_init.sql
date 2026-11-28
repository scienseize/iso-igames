-- ballgame-tracker initial schema.
-- Stats are an event log (game_events); box scores are views over it. Undo = voided.

create extension if not exists pgcrypto with schema extensions;

create type public.side as enum ('home', 'away');
create type public.game_status as enum ('scheduled', 'live', 'final');
create type public.event_type as enum (
  'fg2_made', 'fg2_miss', 'fg3_made', 'fg3_miss', 'ft_made', 'ft_miss',
  'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'foul', 'timeout'
);

-- Organizers: signed-in users allowed to edit. Sign-up is open in Supabase, so
-- being authenticated alone must not grant write access. Add the first one with:
--   insert into organizers (user_id) select id from auth.users where email = '...';
create table public.organizers (
  user_id uuid primary key references auth.users on delete cascade
);

create function public.is_organizer() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.organizers where user_id = auth.uid()) $$;

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default '#888888'
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  jersey_number smallint check (jersey_number between 0 and 99),
  team_id uuid references public.teams on delete set null
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  home_team_id uuid not null references public.teams,
  away_team_id uuid not null references public.teams,
  status public.game_status not null default 'scheduled',
  -- FIBA defaults; editable per game.
  rules jsonb not null default '{
    "periods": 4, "period_ms": 600000, "ot_ms": 300000,
    "shot_ms": 24000, "shot_reset_ms": 14000,
    "foul_out": 5, "team_foul_bonus": 4,
    "timeouts_first_half": 2, "timeouts_second_half": 3, "timeouts_ot": 1
  }',
  -- Clock state persisted by the console on pause / period change (refresh recovery).
  period smallint not null default 1,
  clock_ms integer not null default 600000,
  shot_clock_ms integer not null default 24000,
  possession public.side,
  scheduled_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);

create table public.game_players (
  game_id uuid not null references public.games on delete cascade,
  player_id uuid not null references public.players,
  side public.side not null,
  primary key (game_id, player_id)
);

create table public.game_events (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games on delete cascade,
  side public.side not null,
  player_id uuid references public.players,
  type public.event_type not null,
  period smallint not null,
  clock_ms integer not null,
  -- Lineups at the moment of the event; +/- is computed from these.
  -- ponytail: snapshots instead of sub events; add sub events if minutes played is needed.
  on_court_home uuid[] not null default '{}',
  on_court_away uuid[] not null default '{}',
  voided boolean not null default false,
  created_at timestamptz not null default now(),
  check (type = 'timeout' or player_id is not null)
);
create index on public.game_events (game_id);

create table public.game_scorer_pins (
  game_id uuid not null references public.games on delete cascade,
  side public.side not null,
  pin_hash text not null,
  failed_attempts smallint not null default 0,
  expires_at timestamptz not null,
  primary key (game_id, side)
);

-- Row level security: public read, organizer write. Pins: no direct access at all.
alter table public.organizers enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.game_events enable row level security;
alter table public.game_scorer_pins enable row level security;

create policy "organizers see themselves" on public.organizers
  for select to authenticated using (user_id = auth.uid());

create policy "public read" on public.teams for select to anon, authenticated using (true);
create policy "public read" on public.players for select to anon, authenticated using (true);
create policy "public read" on public.games for select to anon, authenticated using (true);
create policy "public read" on public.game_players for select to anon, authenticated using (true);
create policy "public read" on public.game_events for select to anon, authenticated using (true);

create policy "organizer write" on public.teams for all to authenticated
  using (public.is_organizer()) with check (public.is_organizer());
create policy "organizer write" on public.players for all to authenticated
  using (public.is_organizer()) with check (public.is_organizer());
create policy "organizer write" on public.games for all to authenticated
  using (public.is_organizer()) with check (public.is_organizer());
create policy "organizer write" on public.game_players for all to authenticated
  using (public.is_organizer()) with check (public.is_organizer());
create policy "organizer write" on public.game_events for all to authenticated
  using (public.is_organizer()) with check (public.is_organizer());

-- Scorer PINs ---------------------------------------------------------------

-- Organizer generates a 4-digit PIN per side; returns it in plain text once.
create function public.set_scorer_pin(p_game_id uuid, p_side public.side)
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
    set pin_hash = excluded.pin_hash, failed_attempts = 0, expires_at = excluded.expires_at;
  return v_pin;
end $$;

-- Returns true if the PIN is valid. Counts failures; locks after 10 (organizer regenerates).
-- Callers must `return null` on false rather than raise, or the failure count rolls back.
create function public.check_scorer_pin(p_game_id uuid, p_side public.side, p_pin text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v public.game_scorer_pins;
begin
  select * into v from public.game_scorer_pins where game_id = p_game_id and side = p_side for update;
  if not found or v.failed_attempts >= 10 or v.expires_at < now() then
    return false;
  end if;
  if v.pin_hash <> extensions.crypt(p_pin, v.pin_hash) then
    update public.game_scorer_pins set failed_attempts = failed_attempts + 1
    where game_id = p_game_id and side = p_side;
    return false;
  end if;
  return true;
end $$;
revoke execute on function public.check_scorer_pin from public, anon, authenticated;

-- Phone scorers write through this. Returns the new event id, or null if the PIN is rejected.
-- p_event: {type, player_id?, period?, clock_ms?, on_court_home?, on_court_away?}
create function public.record_event(p_game_id uuid, p_side public.side, p_pin text, p_event jsonb)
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
    coalesce(array(select jsonb_array_elements_text(p_event->'on_court_home')::uuid), '{}'),
    coalesce(array(select jsonb_array_elements_text(p_event->'on_court_away')::uuid), '{}')
  )
  returning id into v_id;
  return v_id;
end $$;

-- Undo. Returns true on success, null if the PIN is rejected.
create function public.void_event(p_event_id uuid, p_pin text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.game_events;
begin
  select * into v_event from public.game_events where id = p_event_id;
  if not found then
    raise exception 'event not found';
  end if;
  if not public.check_scorer_pin(v_event.game_id, v_event.side, p_pin) then
    return null;
  end if;
  update public.game_events set voided = true where id = p_event_id;
  return true;
end $$;

-- Stats views (keep in sync with src/lib/stats.ts) ---------------------------

create view public.scored_events with (security_invoker = true) as
select e.*,
  case e.type when 'fg2_made' then 2 when 'fg3_made' then 3 when 'ft_made' then 1 else 0 end as points
from public.game_events e
where not e.voided;

create view public.player_game_stats with (security_invoker = true) as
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
pm as (
  select gp.game_id, gp.player_id,
    sum(case when s.side = gp.side then s.points else -s.points end)::int as plus_minus
  from public.game_players gp
  join public.scored_events s on s.game_id = gp.game_id and s.points > 0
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
  coalesce(pm.plus_minus, 0) as plus_minus
from public.game_players gp
left join box b using (game_id, player_id)
left join pm using (game_id, player_id);

create view public.player_career_stats with (security_invoker = true) as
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
group by s.player_id;

-- Per side per period: points, team fouls (bonus), timeouts used.
create view public.team_period_stats with (security_invoker = true) as
select game_id, side, period,
  sum(points)::int as points,
  count(*) filter (where type = 'foul')::int as fouls,
  count(*) filter (where type = 'timeout')::int as timeouts
from public.scored_events
group by game_id, side, period;

create view public.game_score with (security_invoker = true) as
select g.id as game_id,
  coalesce(sum(s.points) filter (where s.side = 'home'), 0)::int as home_points,
  coalesce(sum(s.points) filter (where s.side = 'away'), 0)::int as away_points
from public.games g
left join public.scored_events s on s.game_id = g.id
group by g.id;

-- Realtime: scoreboard and public live view subscribe to these.
alter publication supabase_realtime add table public.game_events, public.games;
