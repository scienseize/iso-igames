begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(1);

select ok(
  (select max(e.created_at) = g.ended_at
   from games g
   join game_events e on e.game_id = g.id
   where g.id = '00000000-0000-0000-0000-000000000004' and g.status = 'final'
   group by g.ended_at),
  'the seeded Sixers–Celtics game ends at its final event'
);

select * from finish();
rollback;
