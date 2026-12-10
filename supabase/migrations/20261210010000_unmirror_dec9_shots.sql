-- The phone scorer court was mirrored top to bottom instead of turned, so every shot entered on a
-- phone was stored on the wrong side of the court (x negated). The games before the fix (2026-12-09
-- and the first of 2026-12-10) were scored on phones only: flip their shots back. Later games are
-- recorded with the fixed court. Mirroring x keeps each shot's distance, so its 2PT/3PT type still
-- matches its spot.
update public.game_events
set shot_x = -shot_x
where shot_x is not null
  and game_id in (
    'c5bd49ca-f8df-4a19-8c4c-ae7c34aecc2c',
    '0cce98ce-a66e-41f9-b242-1e5fba438dbf',
    'e895b01a-f06a-4882-b7da-c1a8b4713efa'
  );
