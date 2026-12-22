# AGENTS.md: ballgame-tracker

This app runs official basketball games.
- A laptop console runs the game clock, shot clock and buzzer, and drives a big-screen scoreboard.
- Two scorers, one per team, enter stats from their phones over the internet.
- Player stats and game history are public and read-only.

`CLAUDE.md` and `.gemini/GEMINI.md` are symlinks to this file. Edit this file only.

## Where to look

- `docs/CODEMAP.md`: entry points, pages, routes, data flow and environment variables, with file and line references. It was read at one commit, so check a line before you rely on it.
- `PRODUCT.md` and `DESIGN.md`: who the app is for, and how it should look.

## Commands

```bash
npm run check         # typecheck, lint and unit tests
npm run db:start      # local Supabase (Docker must be running); prints the URL and anon key
npm run db:reset      # WIPES local data, then reapplies the migrations and seed.sql
npm run db:types      # regenerates src/lib/database.types.ts; run it after any schema change
npm run test:game     # plays whole games in Chrome: console, board and phones (needs db:start)
```

- With no `.env.local`, every page runs on an in-browser mock store, which is enough for most UI work. For the database, copy `.env.example` to `.env.local` and paste in the values that `db:start` prints.
- In a fresh worktree, run `npm ci` first.
- If you changed the schema, run `npm run db:reset` as well as `npm run check`.

## Easy to miss

- `src/lib/database.types.ts` is generated. Never edit it by hand.
- `src/lib/clock.ts` is pure: the caller passes in `now`, so tests can control time.
- Browsers block sound until the user acts, so call `unlockAudio()` in a click or tap handler before using the buzzer.
- `supabase/seed.sql` holds two real games (Pythons vs Stallions, 2026-12-09) copied from the hosted project. They are real people's stats.

## Invariants

- **Stats are an event log.** Each stat is one row in `game_events`, and an undo sets `voided = true`. Never store totals.
- **Two box-score implementations must agree.** `src/lib/stats.ts` has to match the SQL views (`player_game_stats`, `team_period_stats`, `game_score`). Change both together.
- **Schema changes go in a new migration.** Never edit an applied migration. Run `db:types` afterwards.
- **New tables and views need explicit grants** for `anon` and `authenticated`, as in `20261207000000_explicit_grants.sql`. A hosted project grants nothing by default, even though the local stack grants everything.
- **Access rules:**
  - Anyone can read every table except `game_scorer_pins`.
  - Only users listed in `organizers` can write (`is_organizer()`).
  - Phones write only through the `record_event` and `void_event` RPCs, which check the PIN (or the session token from `scorer_login`).
- **A team's players are on its games' rosters.** The `sync_player_rosters` trigger on `players` keeps `game_players` in step when someone joins, leaves or is deleted; `mockStore.ts` mirrors it. The roster editor is only for marking who isn't playing.
- **The console owns the clocks.** It broadcasts clock snapshots and saves them to `games` on each pause or period change, and every 10 s of play. Other devices rebuild the clock with `fromSnapshot`.
- **One console leads.** Every clock change goes through `commitState` in `useConsoleClocks`, which refuses while another console is in charge. It sends at least once a second during a live game; the board reports a lost signal after 5 s of silence.
- **Phone writes go through the outbox** (`src/state/outbox.ts`) and may be sent more than once, so the RPCs behind it must be idempotent. `record_event` takes the event's id from the phone.
