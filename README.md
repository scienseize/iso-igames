# ballgame-tracker

Official basketball game operations: game clock, shot clock, buzzer, scoreboard for the big screen, live stat entry from two phones (one scorer per team), and public player stats and game history.

## Architecture

- **Supabase:** Postgres, realtime, and auth. There is no app server.
- **React + Vite + TypeScript:** a static single-page app, deployed on Vercel.
- **Stats are an event log.** Each stat is one row in `game_events`, and an undo sets `voided`. Box scores come from SQL views (`player_game_stats`, `player_career_stats`, `team_period_stats`, `game_score`). `src/lib/stats.ts` does the same calculation on the client for instant updates.
- **The laptop console owns the clocks.** It runs both clocks locally without drift (`src/lib/clock.ts`), broadcasts them on the realtime channel `game:<id>` (every 250 ms while running, every second while stopped), and saves them to `games` on each pause or period change and every 10 seconds of play. One console is in charge per game: a second one follows it until its operator presses Take over.
- **Scorers need no accounts.** For each game, the console generates a 4-digit PIN per team (`set_scorer_pin`) and shows it with a QR code. Phones write only through `record_event` and `void_event`, which check the PIN and the roster. Logging in (`scorer_login`) gives the phone a session token. After 10 wrong PINs, new logins for that team are locked until the PIN is regenerated; phones already logged in keep working. PINs and their tokens expire after 6 hours, and a new PIN signs that team's phones out.
- **Phones keep unsent stats.** Each stat waits in an outbox on the phone (`src/state/outbox.ts`) until the server has it, so a bad connection delays stats but doesn't lose or double them.
- **Access:** everyone can read. Only users listed in `organizers` can write.

| Route | Who | What |
|---|---|---|
| `/` | public | Games list |
| `/games/:id` | public | Live score and box score |
| `/players`, `/players/:id` | public | Player stats and history |
| `/admin` | organizer | Teams, players, games |
| `/console/:gameId` | organizer (laptop) | Clocks, buzzer, possession, timeouts, scorer QR and PIN |
| `/board/:gameId` | laptop → big screen | Fullscreen scoreboard |
| `/score/:gameId/:side` | scorer phone | Stat entry |

## Local development

Needs Node 22+ and Docker.

```bash
npm install
npm run db:start        # local Supabase; prints the API URL and anon key
cp .env.example .env.local   # paste the anon key
npm run dev             # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run db:reset` | Reapply migrations and `supabase/seed.sql` |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` after a schema change |
| `npm run check` | Run TypeScript checks, lint, and Vitest |
| `npm run test:db` | Run pgTAP integration tests against the local Supabase database |
| `npm run test:game` | Play whole games in Chrome (console, board and two phones) against local Supabase, including reloads, lost connections and wrong taps |
| `npm run test:auth` | Run magic-link integration tests against local Supabase Auth and Mailpit |

Start the stack with `npm run db:start` before running the integration tests. For pgTAP alone, `npx supabase db start` starts Postgres by itself. The pgTAP tests roll back their fixtures, and the Auth tests remove their temporary accounts.

Local Supabase Studio runs at http://127.0.0.1:54323. Magic-link emails go to Mailpit at http://127.0.0.1:54324.

Organizers sign in on `/admin` with their email and password, or with an emailed link. Sign-ups are off, so only accounts you created can sign in. To add an organizer:

1. Create the account in Studio (local) or the Supabase dashboard (hosted): Authentication → Users → Add user → Create new user. Enter their email and a password, and tick "Auto Confirm User". An invited account can't sign in until the person opens the invite link.
2. Give the account edit rights in the SQL editor:

```sql
insert into organizers (user_id) select id from auth.users where email = 'organizer@example.com';
```

To set or reset the password of an existing account, run this in the SQL editor, then delete the saved query because it contains the password:

```sql
update auth.users set encrypted_password = extensions.crypt('new-password', extensions.gen_salt('bf'))
where email = 'organizer@example.com' returning email;
```

Hosted Supabase sends only a few emails an hour unless you set up custom SMTP, so don't rely on emailed links on game day.

An account that isn't in `organizers` can sign in but can't change anything.

## Deploying

1. **Create a Supabase project.** Then link it and push the schema:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push --remote
   ```
2. **Set up auth.** In the Supabase dashboard, go to Auth → URL Configuration. Set the Site URL to your Vercel URL and add `https://<your-app>.vercel.app/**` to the Redirect URLs. Then, under Auth → Sign In / Providers, turn off "Allow new users to sign up". `db push` doesn't carry over `config.jsonc` auth settings, so do this by hand.
3. **Deploy on Vercel.** Import the repo with the Vite preset, then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. `vercel.json` already rewrites every path to `/index.html`, so deep links work.
