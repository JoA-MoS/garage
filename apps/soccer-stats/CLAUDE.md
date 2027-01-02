# Soccer Stats Tracker

Full-stack youth soccer statistics tracking system.

**Architecture Pattern:**

- **Backend:** NestJS with GraphQL API (Apollo Server)
- **Frontend:** React with Apollo Client
- **Database:** PostgreSQL with TypeORM entities
- **Code Generation:** GraphQL Code Generator for type-safe queries/mutations

See `api/CLAUDE.md` for backend/DataLoader conventions and `ui/CLAUDE.md` for GraphQL codegen and frontend patterns.

**Gateway** (`gateway/`, for local use only; the app calls the stats API directly unless `VITE_FILM=true`): Hive Gateway joins the stats and video APIs. `pnpm nx serve soccer-stats-gateway` runs it on port 3335, with both APIs expected on 3333 and 3334; `STATS_API_URL` and `VIDEO_API_URL` give it other addresses.

After a schema change in either API, commit what these write:

```bash
pnpm nx schema:export soccer-stats-api        # or soccer-stats-video-api; needs Docker
pnpm nx compose soccer-stats-gateway          # supergraph.graphql, and public.graphql: what clients see
pnpm nx codegen soccer-stats-graphql-codegen  # the UI's types, from public.graphql
```

The tests of the API and of the gateway fail while one of their files is out of date. A running gateway picks up the new supergraph by itself.

**The app with game film**, on this computer only:

```bash
pnpm nx setup soccer-stats-video-api          # once: makes the local secrets
pnpm nx serve-film soccer-stats-ui            # database, both APIs, gateway and UI
pnpm nx serve soccer-stats-video-worker       # in another terminal, to process film
```

`serve-film` sets `VITE_FILM=true`. The dev server then sends `/api/graphql` to the gateway, `/api/film` (uploads and media) to the video API, and the rest of `/api` to the stats API. Without it, everything goes to the stats API, as in the live app. It uses the `soccer-stats-db` container if there is one, from any worktree, and creates the video API's database if it is missing. The addresses are fixed, so nothing else may listen on 3333, 3334, 3335 or 4200.

**Environment** (names only; `setup` writes the local values, never commit them):

| Program      | Variables                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| video API    | `CLERK_SECRET_KEY`, `MEDIA_SECRET`, `VIDEO_WORKER_TOKEN`, `GAME_FILM_DATA`, `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`, `STATS_API_URL`, `PORT` |
| gateway      | `STATS_API_URL`, `VIDEO_API_URL`, `SUPERGRAPH`, `PORT`                                                                                                             |
| video worker | `VIDEO_WORKER_TOKEN`, `VIDEO_API_URL`, `GAME_FILM_DATA`                                                                                                            |
| UI           | `VITE_FILM`, `VITE_ESRI_KEY` (optional: to measure fields on satellite photos)                                                                                     |

**The Film page**: open a game at <http://localhost:4200> as a coach or manager of a team in it, and choose the **Film** tab. Choose the video files there; processing begins when they have arrived. The page shows each step, asks its questions (the field's points, the kits, half-time), and lets you change an answer later: only the steps that depend on it run again.

The worker draws pictures of what each step made, and keeps them in `<step>/pictures` beside the result, never among its `outputs`: a result counts without them. A film processed before there were any offers **Make the missing pictures**, which reuses every result and only draws.

**Fields** are kept for each team, and picked by name for its next game. A game gets a copy of the size, so changing or deleting a field changes no game. **Measure a new field** looks up the field's address, shows Esri's satellite photos and needs a key; without one, type the size. To get a key: make a free account at <https://location.arcgis.com>, create an API key with only the **Basemaps** and **Geocoding (not stored)** privileges, limit it to the referrer `http://localhost:4200`, and put it in the git-ignored `apps/soccer-stats/ui/.env.local` as `VITE_ESRI_KEY`. Whoever opens the page can read the key, which is why it is limited. Esri sees the address that is looked up and the area that is looked at, and nothing of the game. The places clicked never leave the page. Do not store the photos or Esri's answers to an address, and keep the credit line visible.

`pnpm nx test-page soccer-stats-gateway` takes a film through that page in a browser, with both real APIs, the gateway and a made-up worker. It needs Docker, ffmpeg and Playwright's Chromium (`pnpm exec playwright install chromium`), so it is not part of `test` and CI does not run it. Run it after a change to the page, to a film operation or to the queue.

**Trying film without the page** (`try-film`, for developers): start the app with film and the worker, as above. It uploads a video, starts a run and prints each step until the run ends.

1. Sign in to the app as a coach of a team in the game; the game's id is in its page's address.
2. In the browser's console: `copy(await window.Clerk.session.getToken())`.
3. In a terminal, at the root of the repository (the token stays out of the shell history):

   ```bash
   read -rs FILM_TOKEN && export FILM_TOKEN   # paste, Enter
   pnpm nx try-film soccer-stats-video-api -- <game-id> <video-file> --answers answers.json
   ```

The token lasts about a minute, so start at once. The upload and the live updates go on after it has run out; starting the run and answering do not. If the upload took too long, or a question comes later, it stops (exit code 2) and prints the command that goes on (`--resume-video <id>` or `--resume-run <id>`): repeat steps 2 and 3 with that command.

A question is printed with links to its pictures and a proposed answer. The answers file holds one answer for each kind of question, shaped like the proposal, such as `{"halves": {...}}`; it is read when the question comes. Keep it and the film outside the repository.

Other options: `--team <id>` (if you coach both teams), `--gateway`, `--video-api`. The script exits with 0 when done, 1 when it failed and 2 when there is something for you to do, but through nx any failure exits with 1: read its last lines.

**When a step fails**, its error is printed, and the details are in `<GAME_FILM_DATA>/<video-id>/artifacts/<step>/error.txt`. Fix the cause, then `--resume-video <id>` starts a new run, which reuses the finished results. "Waiting for a video worker" means none has called for a minute: start it.

**Key Entities & Relationships:**

- **User:** Authentication and profile
- **Team:** Can be managed (with roster) or unmanaged (ad-hoc)
- **TeamPlayer/TeamCoach:** Junction tables for team rosters
- **Game:** Tracks matches with format, teams, and statistics
- **GameFormat:** Defines rules (e.g., 3v3, 5v5, duration)
