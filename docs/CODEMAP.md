# Codemap: ballgame-tracker

Read at commit `76c91f4` (branch `scienseize/matchup-court`) on 2026-12-08. Citations are `path:line` at that commit. Anything not confirmed is marked **UNSURE**.

The app runs official basketball games: a laptop console owns the clocks, two phones enter stats, a big screen shows the score, and the public reads the results. It is a static React app that talks directly to Supabase, with no app server (`README.md`, `PRODUCT.md`).

## 1. Install, run, test

**You need:**
- **Node:** 22.12+, 24, or 26+. This is Vitest's `engines` range; `README.md:26` says only "22+". CI uses Node 26 (`.github/workflows/ci.yml:16`).
- **Docker:** only for the local database.

### Without a database (mock mode)

```bash
npm ci
npm run dev      # http://localhost:3000, or the next free port
npm run check    # typecheck + lint + unit tests
npm run build    # tsc -b && vite build, output in dist/
```

If either Supabase variable is missing (section 4), every page uses an in-browser mock store with invented data (`src/App.tsx:15`, `src/lib/supabase.ts:8`). Locally, that means having no `.env.local`. You start signed in as an organizer (`src/data/mockStore.ts:91`), and a page reload resets the data.

### With local Supabase

```bash
npm run db:start             # prints the API URL and anon key
cp .env.example .env.local   # then paste the anon key
npm run dev
```

To use `/admin`, create a user in Studio (http://127.0.0.1:54323), then add them to `organizers` with the SQL in `README.md:53`. Sign-in emails arrive in Mailpit at http://127.0.0.1:54324.

### What was verified

| Command | What it does | Result on 2026-12-08 |
|---|---|---|
| `npm ci` | Clean install | Works (scratch copy, Node 22.23.5) |
| `npm run check` | `typecheck`, `lint`, `test` (`package.json:16`) | Passes: 24 files, 103 tests |
| `npm run build` | Production build | Works; warns about a 782 kB JS chunk (229 kB gzipped) |
| `npm run dev` | Dev server | Vite started on a spare port; `/` and a deep link returned 200. Pages were not opened in a browser |
| `npm run db:start` | Starts the local stack | **UNSURE**: not run, Docker was off |
| `npm run db:reset` | **Wipes local data**, then reapplies migrations and seed | **UNSURE**: not run |
| `npm run db:types` | Regenerates `src/lib/database.types.ts`; a failed run still overwrites it (`package.json:19`) | **UNSURE**: not run |
| `npm run test:db` | pgTAP tests in `supabase/tests/` | **UNSURE**: not run |
| `npm run test:auth` | Magic-link tests, `tests/organizer-auth.integration.mjs` | **UNSURE**: not run |
| `npm run test:admin` | Real-database tests, `src/data/supabaseSource.integration.test.ts` | **UNSURE**: not run |

Run one test file with `npx vitest run src/lib/clock.test.ts`. A bare `npx vitest` also picks up the real-database test, which `npm test` excludes (`package.json:12`).

## 2. Entry points and main modules

### Entry points

| File | Role |
|---|---|
| `index.html` | HTML shell; loads fonts and `/src/main.tsx` |
| `src/main.tsx` | Mounts `<App />` in StrictMode |
| `src/App.tsx` | Defines the routes and picks the Supabase or mock data source |
| `supabase/migrations/` | Server-side logic: tables, RLS, RPCs, stats views |

### Pages (`src/pages/`)

| File | Route | Role |
|---|---|---|
| `GamesPage.tsx` | `/` | Scroll-driven live game or recap, plus the games archive |
| `GameDetailPage.tsx` | `/games/:id` | Score, box score, shot chart, play-by-play |
| `PlayersPage.tsx` | `/players` | League leaders and a sortable stats table |
| `PlayerDetailPage.tsx` | `/players/:id` | One player's career stats and game log |
| `AdminPage.tsx` | `/admin` | Organizer sign-in; teams, players, games, rosters |
| `ConsolePage.tsx` | `/console/:gameId` | Clocks, buzzer, possession, timeouts, scorer PINs |
| `BoardPage.tsx` | `/board/:gameId` | Big-screen scoreboard |
| `ScorerPage.tsx` | `/score/:gameId/:side` | PIN login and stat entry |
| `NotFoundPage.tsx` | `*` | "Page not found" screen |

`/index.html` redirects to `/` (`src/App.tsx`).

### State and data

| File | Role |
|---|---|
| `src/state/hooks.ts` | All app hooks: loading, live game, both clock roles, scorer session |
| `src/state/context.ts`, `src/state/DataContext.tsx` | React context holding the active data source; defaults to the mock |
| `src/data/types.ts` | `GameDataSource`, the interface both data sources implement, and row types |
| `src/data/supabaseSource.ts` | Real data source: queries, RPCs, auth, readable errors |
| `src/data/mockStore.ts` | In-memory data source. Clocks, events, game rows and PINs sync between tabs; teams, players and rosters don't (`:140`) |
| `src/data/seed.ts` | Invented data for the mock store and tests |
| `src/data/rules.ts` | Rule presets, timeout and bonus math, labels, formatters |
| `src/data/gameStory.ts` | Builds the home page story from the event log |
| `src/data/courtSvg.ts` | Converts between court metres and SVG coordinates |

### Library (`src/lib/`)

| File | Role |
|---|---|
| `clock.ts` | Drift-free countdown; pure functions with `now` passed in |
| `stats.ts` | Box score and team totals from events; must match the SQL views |
| `realtime.ts` | One shared private channel per game, `game:<id>` |
| `supabase.ts` | Typed client and the `supabaseConfigured` flag |
| `api.ts` | `GameRules` and `RecordEventInput` types; its RPC wrappers are unused (section 6) |
| `court.ts` | FIBA court geometry and the 2 or 3 point decision |
| `buzzer.ts` | Synthesized buzzer (Web Audio) |
| `ranks.ts`, `color.ts` | Player ranking; readable text on team colors |
| `database.types.ts` | Generated by `npm run db:types`; don't edit |

### Components (`src/components/`)

| File | Role |
|---|---|
| `AppShell.tsx` | Header and navigation, public or organizer version |
| `LiveGameDashboard.tsx` | "Watch live" dialog |
| `GameStoryVisuals.tsx` | Intro curtain, hoop, score flow chart, shot chart |
| `FibaHalfCourt.tsx` | Court drawing and the shot location picker |
| `BoxScoreTable.tsx`, `PeriodScoreTable.tsx`, `EventFeed.tsx` | Box score, line score, play-by-play |
| `QrPinCard.tsx` | Scorer QR code and PIN |
| `TeamBadge.tsx`, `StatusBadge.tsx`, `EmptyState.tsx` | Small shared pieces |

## 3. Main data flows

### A. A scorer records a stat

1. `ScorerPage` checks the PIN through `useScorerSession`, which keeps it in `sessionStorage` (`src/state/hooks.ts:869`).
2. The scorer picks a player and a stat. For field goals, the court location decides 2 or 3 points (`src/pages/ScorerPage.tsx:214`, `src/lib/court.ts`).
3. `submitStat` sends the stat, the clock and this side's lineup (`src/state/hooks.ts:941`). `supabaseSource.recordEvent` calls the `record_event` RPC (`src/data/supabaseSource.ts:400`).
4. Postgres checks the PIN, live status, roster, shot location and lineup. It takes the other side's lineup from the saved game, then inserts one `game_events` row (`supabase/migrations/20261206000000_record_event_lineup_scope.sql`).
5. Realtime sends the row to every connected device that has this game open (`src/lib/realtime.ts:40`). `useGame` adds or replaces it by id, then recomputes the box score and score (`src/state/hooks.ts:266`, `:302`).
6. Pages also refetch their full data one second after the last change to any game or event. Each new change restarts that timer (`src/data/supabaseSource.ts:105`, `:428`).

**Undo** calls `void_event`, which sets `voided = true`. The row is kept, but the stats code and views skip it (`supabase/migrations/20261129000000_init.sql:204`, `src/lib/stats.ts:48`).

### B. The console drives every clock

1. `useConsoleClocks` starts from the saved `games` row and runs the clocks locally (`src/state/hooks.ts:427`).
2. Clock actions go through `commitState`, which updates the screen, broadcasts and sometimes saves (`src/state/hooks.ts:503`). `setStatus` does the same steps itself and always tries to save (`src/state/hooks.ts:728`).
3. It also broadcasts every 250 ms, running or not (`src/state/hooks.ts:590`). Each message carries remaining time, not timestamps (`src/lib/clock.ts`).
4. Only organizers may broadcast. The client checks this (`src/state/hooks.ts:474`) and Realtime policies enforce it (`supabase/migrations/20261204000000_realtime_clock_authority.sql`).
5. The board, phones and public pages rebuild the clock in `useBoardClock`. Before the first broadcast they show the saved clock (`src/state/hooks.ts:347`).

| Saved to `games` | Not saved |
|---|---|
| Pausing both clocks, or the game clock reaching zero | Starting the clocks |
| Starting a timeout (saves the stopped clocks) | The timeout countdown, or ending it |
| Period, possession and status changes | Running or pausing the shot clock on its own, or it reaching zero |
| Game clock edits and shot clock resets while the game clock is stopped | The same edits while it runs |

Evidence: `src/state/hooks.ts:538` to `:754`.

### C. Organizer sign-in and setup

1. `/admin` requests a magic link for existing accounts only (`src/data/supabaseSource.ts:140`).
2. On sign-in, the app looks the user up in `organizers`. That flag only controls the UI; RLS decides who can write (`src/data/supabaseSource.ts:110`, `supabase/migrations/20261129000000_init.sql:113`).
3. `createGame` inserts the game and then its roster, and tries to delete the game if the roster fails. It doesn't check that the delete worked, so a game without a roster can remain (`src/data/supabaseSource.ts:282`). Later roster edits use one transactional RPC, `replace_game_rosters` (`supabase/migrations/20261202000000_replace_game_rosters.sql`).
4. The console issues a PIN per side with `set_scorer_pin`. Only a hash is stored, so the PIN can't be shown again after a reload (`src/data/supabaseSource.ts:56`, `:373`).

### Who can read and write

| Data | Read | Write |
|---|---|---|
| Teams, players, games, rosters, events | Anyone | Organizers; phones only through PIN-checked RPCs |
| `organizers` | Signed-in users, their own row only | No client access |
| `game_scorer_pins` | No client access | Only inside the RPCs; PINs expire after 6 hours |

Evidence: `supabase/migrations/20261207000000_explicit_grants.sql`, `supabase/migrations/20261129000000_init.sql:95` and `:139`.

Only `games` and `game_events` are published to Realtime (`supabase/migrations/20261129000000_init.sql:312`). Team, player and roster edits refresh the tab that made them; other tabs wait for their next refetch (`src/data/supabaseSource.ts:119`).

## 4. Services, config and environment variables

### Services

| Service | Used for | Where |
|---|---|---|
| Supabase | Postgres, Auth, Realtime | `src/lib/supabase.ts`, `supabase/` |
| Vercel | Static hosting; all paths go to `index.html` | `vercel.json`, `README.md` |
| Google Fonts | Web fonts | `index.html:21` |
| onlinewebfonts.com | The "Sreda" font | `index.html:28` |
| GitHub Actions | Checks and database tests; no production build step | `.github/workflows/ci.yml` |

### Environment variables

| Variable | Needed for | Where |
|---|---|---|
| `VITE_SUPABASE_URL` | Real data; without it the app uses the mock | `src/lib/supabase.ts:4` |
| `VITE_SUPABASE_ANON_KEY` | Same | `src/lib/supabase.ts:5` |

Both are built into the public bundle, so never put a service-role key there. `supabase/config.jsonc` also names optional variables (`OPENAI_API_KEY`, `S3_*`, Twilio, Apple); the app code reads none of them.

### Config files

| File | Sets |
|---|---|
| `vite.config.ts` | React plugin and dev port 3000 |
| `tsconfig.app.json`, `tsconfig.node.json` | TypeScript settings; unused locals and parameters are errors |
| `.oxlintrc.json` | Lint rules; warnings also fail (`package.json`, `lint`) |
| `supabase/config.jsonc` | Local ports, sign-ups off, 1,000-row API limit |

Hosted auth settings must be set by hand in the Supabase dashboard (`README.md:65`).

## 5. Conventions

### Naming

- Components and pages are `PascalCase.tsx` with named exports; `App` is the exception. Other modules are `camelCase.ts`, and hooks start with `use`.
- Database fields stay `snake_case` in TypeScript; local variables are `camelCase`.
- Migrations are `<timestamp>_<snake_case>.sql`.

Example, `src/data/types.ts:42`:

```ts
export type RosterPlayer = PlayerRow & {
  side: Side
}

export type PlayerWithCareer = PlayerRow & {
  team: TeamRow | null
  career: PlayerCareerStatsRow
}
```

### Error handling

- Writes in the data source turn database errors into readable messages. Most reads rethrow the original error (`src/data/supabaseSource.ts:21`).
- Most hooks and pages catch errors and show the text. Clock saves and PIN checks don't (section 6).
- PIN login returns `{ ok: false, reason }` for a bad PIN. The other three phone calls (record, undo, lineup) return `null` (`src/data/supabaseSource.ts:393`). Raising in SQL would roll back the failed-attempt count (`supabase/migrations/20261129000000_init.sql:145`).

Example, `src/data/supabaseSource.ts:40`:

```ts
/** The written row(s). RLS hides rows from non-organizers, so an empty result means missing or not allowed. */
function written<T>({ data, error }: { data: T; error: DbError | null }, msgs?: Friendly): NonNullable<T> {
  if (error) throw friendly(error, msgs)
  if (data === null || (Array.isArray(data) && data.length === 0)) throw new Error(NOT_ALLOWED)
  return data as NonNullable<T>
}
```

### Logging

There is none: no `console.log`-style calls in `src/` or `tests/`, and no error-reporting package in `package.json`. A failure is either shown on screen or lost.

Example, `src/pages/ConsolePage.tsx:181`:

```ts
  const handleVoidEvent = async (eventId: string) => {
    try {
      await ds.voidOrganizerEvent(eventId)
    } catch (err) {
      setConsoleNotice(err instanceof Error ? err.message : 'Could not void event.')
    }
  }
```

### Test style

- Vitest files sit next to the code. Most use flat `test()` calls named as full sentences.
- UI tests opt in to jsdom on line 1. Page and hook tests run on a real `MockGameStore`, usually with the buzzer mocked. Small component tests just pass props (`src/components/TeamBadge.test.tsx`).
- Database tests are pgTAP files that roll back (`supabase/tests/`).

Example, `src/lib/clock.test.ts:10`:

```ts
test('stop/start pauses without losing time', () => {
  let c = start(stopped(10_000), 0)
  c = stop(c, 3_000)
  expect(remaining(c, 99_999)).toBe(7_000)
  c = start(c, 100_000)
  expect(remaining(c, 102_000)).toBe(5_000)
})
```

### Folder layout

```
src/pages/       one file per route
src/components/  shared UI
src/state/       hooks and data source context
src/data/        data sources, rules, derived game data
src/lib/         clock, stats, court, Supabase client, realtime
src/styles/      tokens.css, base.css, views.css (plain CSS)
supabase/        migrations, seed, pgTAP tests, local config
tests/           Node test for organizer auth
```

Pages get data through hooks or `useDataSource()`, never from the Supabase client directly. The imports in `src/pages/BoardPage.tsx:1` show the layers:

```ts
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, LoadingBlocks } from '../components/EmptyState'
import { formatPeriod, isTeamInBonus, timeoutsAllowance, timeoutsRemaining } from '../data/rules'
import { formatGameClock, formatTimeoutClock } from '../lib/clock'
import { useBoardClock, useGame } from '../state/hooks'
```

## 6. Risky zones

These come from reading the code; none were reproduced in a running game.

### Game-day behavior

1. **Reloading the console while the clock runs puts time back on it.** Starting the clock isn't saved, so a reload returns to the last saved value, stopped, and broadcasts that (`src/state/hooks.ts:440`, `:591`, `:608`).
2. **If the console drops out, other screens keep counting.** They run on from the last broadcast with no staleness check, and prefer it to the saved clock (`src/state/hooks.ts:373`).
3. **A refetch can briefly undo a newer stat.** A slow response replaces the whole event list, even if Realtime or a later refetch has already delivered something newer (`src/state/hooks.ts:238`).
4. **A very long event log would show the wrong score.** Events load oldest first without pagination, so past the API row limit (1,000 locally) the newest are dropped. `useGame` then computes the score from that short list (`src/data/supabaseSource.ts:198`, `src/state/hooks.ts:309`).
5. **Failed clock and status saves are silent.** `persistState` swallows every error, including for Start game and End game (`src/state/hooks.ts:484`, `:728`).
6. **One failed refetch replaces the live screen with an error.** `useGame` clears the loaded game on any error, which affects the board, console and phones. It stays that way until another refetch succeeds (`src/state/hooks.ts:251`).
7. **Two organizer consoles on one game would compete.** Both broadcast every 250 ms, and nothing picks one (`src/state/hooks.ts:590`).
8. **A timeout entered on both the phone and the console counts twice.** Each logs its own event. Only the console's button stops the clocks and starts the countdown (`src/pages/ScorerPage.tsx:206`, `src/pages/ConsolePage.tsx:164`).
9. **Anyone with the game id can lock out a scorer.** Ten wrong PINs lock that side until a new PIN is issued, and the RPC is meant for callers without an account (`supabase/migrations/20261205000000_scorer_pin_reason.sql`).
10. **PIN checks don't handle network errors.** Neither `verifyScorerPin` call has a `catch`, so a scorer gets no message (`src/state/hooks.ts:855`, `:880`).
11. **A deploy without the environment variables looks healthy.** It serves invented games, with every visitor signed in as a mock organizer (`src/App.tsx:15`, `src/data/mockStore.ts:91`).

### Logic kept in more than one place

- **Box score:** `src/lib/stats.ts` and the SQL views. Each has tests, but no test runs the same events through both (`src/lib/stats.test.ts`, `supabase/tests/game_schema.test.sql`).
- **Point values:** `src/lib/stats.ts:11`, `src/data/rules.ts:147` and the `scored_events` view (`supabase/migrations/20261129000000_init.sql:224`).
- **Server rules:** `mockStore.ts` reimplements the RPCs and has drifted. It accepts field goals without a location, which `record_event` rejects (`src/data/mockStore.ts:785`). Most UI tests run on this mock.
- **Shots without a location:** the shot charts draw them at a generated spot (`src/components/GameStoryVisuals.tsx:460`).

### Little or no test coverage

No coverage tool is installed, so this is based on what the tests import and do.

| Code | Gap |
|---|---|
| `src/pages/PlayersPage.tsx`, `src/pages/PlayerDetailPage.tsx` | No page tests. Ranking and the mock's career stats are tested (`src/lib/ranks.test.ts`, `src/data/mockStore.test.ts:191`) |
| `src/pages/AdminPage.tsx` | Only who sees what is tested, not the forms or roster editor (`src/pages/organizerVisibility.test.tsx`) |
| `src/lib/buzzer.ts` | No test of the real sound code |
| `src/App.tsx` | Routes and data source choice are untested |
| `src/components/QrPinCard.tsx` | No test of its own |

### Very large files

| File | Lines | Why it's risky |
|---|---|---|
| `src/styles/views.css` | 7,375 | Styles for every page; console, scorer and home rules are each spread over several distant sections |
| `src/pages/GamesPage.tsx` | 1,301 | One component handles data, scroll animation, archive and box score |
| `src/pages/ScorerPage.tsx` | 1,047 | One component handles PIN entry, stats, substitutions and shortcuts |
| `src/state/hooks.ts` | 1,028 | Every page with data depends on it; holds the official clock |
| `src/data/mockStore.ts` | 901 | A second copy of the server's behavior |
| `src/pages/AdminPage.tsx` | 788 | All admin forms in one component |

### Tangled or leftover code

- `src/lib` and `src/data` import each other's types: `src/data/types.ts` uses `lib`, and `src/lib/ranks.ts` uses `data`. These are type-only, so there is no runtime cycle.
- The context imports the mock store directly, so mock and seed data load in production too (`src/state/context.ts:2`).
- `supabaseSource.ts` keeps the session, listeners and issued PINs in module-level variables, shared across the whole tab (`src/data/supabaseSource.ts:58`, `:102`, `:112`).
- The RPC wrappers in `src/lib/api.ts` (`verifyPin`, `recordEvent`, `voidEvent`, `setLineup`) have no callers. The live versions are in `src/data/supabaseSource.ts:393`.
- `package.json` defines `test:db` twice, with the same command (lines 15 and 20).

### Docs that are out of date

- `AGENTS.md:24` calls the pages stubs. They are fully built pages now, and its folder list omits `pages`, `components`, `state`, `data` and `styles`.
- `AGENTS.md:37` describes one seeded game with two teams. `supabase/seed.sql` now has two games and four teams.
- `AGENTS.md:80`, `README.md:11` and `PRODUCT.md:43` say phones write through two RPCs. They also use `set_lineup` (`src/data/supabaseSource.ts:412`).
- A comment in `supabase/migrations/20261129000000_init.sql:13` says sign-up is open. Local config turns it off (`supabase/config.jsonc:206`).

## 7. UNSURE

A second read-only review on 2026-12-08 settled what the code alone can answer. These remain:

| Question | What is known | What would settle it |
|---|---|---|
| **UNSURE:** do the database commands and tests pass? | The scripts and test files exist; Docker was off | Run them against a disposable local stack |
| **UNSURE:** does CI pass? | The workflow is active and set to run on every push and pull request, but GitHub reports zero runs | The repo's Actions settings, then one run |
| **UNSURE:** does the hosted project match this repo? | Not checked | Read access to Supabase and Vercel settings |
| **UNSURE:** can phones without an account call the RPCs on the hosted project? | No migration grants them explicitly, so they rely on default function permissions | `has_function_privilege` for `anon` on each scorer RPC |
| **UNSURE:** does a device recover missed stats after a dropped connection? | The clock recovers on the next broadcast. Nothing refetches on reconnect, so missed stats wait for a later change or a reload (`src/lib/realtime.ts:49`) | Disconnect a device, record the last stat, reconnect |
| **UNSURE:** can real games reach the row limit? | The local limit is 1,000 (`supabase/config.jsonc:20`); the effect is risk 4 in section 6 | The hosted limit and real event counts |
| **UNSURE:** who should enter timeouts? | `PRODUCT.md` gives timeouts to the laptop operator, but phones have the button too | A product decision |
| **UNSURE:** are team and player editing and game deletion planned for `/admin`? | The data source supports them and tests cover them, but no page calls them (`src/data/types.ts:113`, `:117`, `:124`) | A product decision |
