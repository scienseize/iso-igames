# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

iGames serves everyone around iAcademy's intramural basketball, with no single audience leading on the public pages:

- **Students and fans** following scores and stats on their phones, during games and after.
- **Players and teams** looking up their own lines, the leaders and their game history.
- **Spectators in the gym**, watching the big-screen board and live score.

Behind the public pages are the people who run each game:

- **Organizers** (ISO) set up teams, players and games in `/admin`. They sign in with a magic link and are listed in `organizers`.
- **The laptop operator** runs the game clock, shot clock, buzzer, possession and timeouts from `/console/:gameId`, and drives the big-screen board.
- **Two scorers**, one per team, enter stats from their phones at `/score/:gameId/:side` using a per-game 4-digit PIN. They have no accounts.

## Product Purpose

iGames runs the official basketball games of iGames, iAcademy's annual intramurals organized by ISO. It keeps the official clock and score, records every stat as it happens, and publishes live scores, box scores, player stats and game history for anyone to read.

Success means a school intramural that feels like a real league, with official numbers people trust.

## Positioning

A big-league feel for a school intramural: broadcast-style live scoreboards, a big-screen board in the gym, and game stories built from real play-by-play. It's not a generic score app or a shared spreadsheet. The presentation sits on an official record: a drift-free FIBA clock and a stat event log that every box score is computed from.

## Operating Context

- **Game day:** one laptop at the scorer's table runs the clocks and buzzer and is connected to the big screen. Two scorers sit courtside with their phones, on the internet, and scan a QR code shown on the console to start entering stats.
- **Public pages** are mostly read on phones, during games and after them. Stats are public and read-only.
- **The console owns the clocks.** It broadcasts clock snapshots about every 250 ms during play and saves them on each pause or period change, and every 10 seconds of play. One console is in charge at a time. Other devices rebuild the clock from those snapshots.

## Capabilities and Constraints

- **Rules:** FIBA by default (4×10 min, 24 s / 14 s shot clock, foul-out at 5, team bonus at 4, 2 + 3 timeouts). Pro (4×12 min) and Club/Rec (4×8 min) presets are also available.
- **Stats are an event log.** Each stat is one row in `game_events`, and an undo voids that row. Totals are never stored. The client (`src/lib/stats.ts`) and the SQL views must compute the same box score.
- **Scorer security:** phones write only through the `record_event` and `void_event` RPCs, which check the PIN and the roster. After 10 wrong PINs the team is locked out until the PIN is regenerated, and PINs expire after 6 hours.
- **Access:** anyone can read everything except scorer PINs. Only organizers can write.
- **Stack:** React and Vite single-page app on Vercel, with Supabase for Postgres, realtime and auth. There is no app server.

## Brand Commitments

- **Name:** the product is **iGames**, shown together with iAcademy and ISO (the iAcademy Student Organization).
- **Crest:** the ISO bear crest in `public/iso.jpg` is the official mark and stays as it is.

## Evidence on Hand

- **Real rosters:** there is real team and player data for this season, in the hosted Supabase project. `supabase/seed.sql` and `src/data/seed.ts` are invented test data only (Ravens, Hornets, Harbor Falcons and so on) and must never be shown as real teams or results.
- **No testimonials, sponsors, attendance figures or press exist.** Don't invent them.

## Product Principles

1. **The official record comes first.** Presentation can be as big-league as it likes, but it never contradicts or rounds away the event log, the clock or the rules.
2. **Real players, real numbers.** Every name, score and stat on a public page comes from game data, never filler.
3. **Built for the gym.** Game-day screens work under pressure on a laptop, a big screen and phones at courtside, so they need large type, fast input and nothing to misread.
4. **Open to everyone.** Every public page works for students, players and spectators alike, with no sign-in needed.
