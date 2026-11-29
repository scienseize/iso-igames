-- The console owns the clocks: only organizers may broadcast on a game channel, anyone may listen.
-- Game channels (`game:<id>`, src/lib/realtime.ts) are private, so Realtime checks these policies
-- on realtime.messages when a client joins (select) and when it broadcasts (insert).
-- postgres_changes on the same channel are still filtered by each table's own RLS.

create policy "anyone can listen to game channels" on realtime.messages
  for select to anon, authenticated
  using (realtime.topic() like 'game:%');

create policy "organizers broadcast on game channels" on realtime.messages
  for insert to authenticated
  with check (realtime.topic() like 'game:%' and extension = 'broadcast' and public.is_organizer());
