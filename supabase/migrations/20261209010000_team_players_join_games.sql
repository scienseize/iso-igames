-- Everyone on a team is on the roster of its games. A new game copies both teams' players, but a
-- player added to a team afterwards never reached it, so games scheduled early had empty rosters.
--   - Joining a team adds the player to its games that aren't final (on court while fewer than five
--     are, before tip-off only).
--   - Leaving a team, or being deleted, takes them off its scheduled games. Games that have started
--     keep their roster.
-- Edit rosters still works for who isn't playing: only a change of team runs this.
create function public.sync_player_rosters()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.team_id is not distinct from old.team_id then
    return new;
  end if;

  if tg_op <> 'INSERT' then
    with dropped as (
      delete from public.game_players gp using public.games g
      where gp.player_id = old.id and g.id = gp.game_id and g.status = 'scheduled'
        and (tg_op = 'DELETE' or old.team_id = case gp.side when 'home' then g.home_team_id else g.away_team_id end)
      returning gp.game_id
    )
    update public.games set
      on_court_home = array_remove(on_court_home, old.id),
      on_court_away = array_remove(on_court_away, old.id)
    where id in (select game_id from dropped);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  with added as (
    insert into public.game_players (game_id, player_id, side)
    select g.id, new.id, (case when g.home_team_id = new.team_id then 'home' else 'away' end)::public.side
    from public.games g
    where g.status <> 'final' and new.team_id in (g.home_team_id, g.away_team_id)
    on conflict do nothing
    returning game_id, side
  )
  -- Updates live games too, without changing their lineup: that is what tells open screens to refetch.
  update public.games g set
    on_court_home = case when a.side = 'home' and g.status = 'scheduled' and cardinality(g.on_court_home) < 5
      then g.on_court_home || new.id else g.on_court_home end,
    on_court_away = case when a.side = 'away' and g.status = 'scheduled' and cardinality(g.on_court_away) < 5
      then g.on_court_away || new.id else g.on_court_away end
  from added a
  where g.id = a.game_id;
  return new;
end $$;

create trigger sync_rosters after insert or update of team_id on public.players
  for each row execute function public.sync_player_rosters();
-- Before, so that a scheduled game doesn't block the delete (game_players references players).
create trigger sync_rosters_on_delete before delete on public.players
  for each row execute function public.sync_player_rosters();

-- Catch up the games that already missed players.
insert into public.game_players (game_id, player_id, side)
select g.id, p.id, (case when g.home_team_id = p.team_id then 'home' else 'away' end)::public.side
from public.games g
join public.players p on p.team_id in (g.home_team_id, g.away_team_id)
where g.status <> 'final'
on conflict do nothing;

update public.games g set
  on_court_home = (g.on_court_home || array(
    select p.id from public.game_players gp join public.players p on p.id = gp.player_id
    where gp.game_id = g.id and gp.side = 'home' and p.id <> all (g.on_court_home)
    order by p.jersey_number, p.name))[1:5],
  on_court_away = (g.on_court_away || array(
    select p.id from public.game_players gp join public.players p on p.id = gp.player_id
    where gp.game_id = g.id and gp.side = 'away' and p.id <> all (g.on_court_away)
    order by p.jersey_number, p.name))[1:5]
where g.status = 'scheduled';
