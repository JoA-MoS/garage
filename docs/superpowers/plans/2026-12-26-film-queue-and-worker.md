# Film Queue and Worker Implementation Plan (milestone 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upload a game's video through a video API, have a separate Python worker process it from a queue, and follow it live through one GraphQL gateway.

**Architecture:** The stats API becomes a Federation 2 subgraph. A new NestJS video API owns a second database, uploads, media and the job queue. The Python worker calls the video API to claim one step at a time and reuses the milestone 1 pipeline. Hive Gateway joins both APIs from a committed supergraph.

**Tech Stack:** Nx 22, NestJS 11, Apollo (`ApolloFederationDriver`, `@apollo/subgraph`), Hive Gateway, `@theguild/federation-composition`, TypeORM, Postgres 16, tus, Ajv, Testcontainers, Python 3.12, httpx.

**Spec:** [2026-12-23-soccer-stats-video-design.md](../specs/2026-12-23-soccer-stats-video-design.md)

## Two pull requests

| PR    | Tasks | Why apart                                                                               |
| ----- | ----- | --------------------------------------------------------------------------------------- |
| **A** | 1–3   | Task 1 decides whether Hive stays. Tasks 2–3 are the only ones that change the live app |
| **B** | 4–14  | New projects that are not deployed. Starts from main after A is merged and checked live |

Merging A redeploys the live app, so the coach merges it, when no game is on.

## Where this plan differs from the spec

Each is the author's call. Challenge any of them.

1. **The UI reaches the gateway through the Vite proxy, not `VITE_API_URL`.** The app also uses `VITE_API_URL` for its settings, build info and warm-up calls, which the gateway does not serve.
2. **Left for later:** `Venue` and a video's duration (milestone 3); `TrackedPlayer` with its team member ids, `Clip` and tracking windows (milestone 4, with the viewer). Nothing reads them before that.
3. **No new role query in `stats`.** `myTeamMemberships` already returns the caller's teams and roles.
4. **Two extra worker calls:** `releaseStep`, so stopping the worker does not use up a try, and `saveRunSettings`, so an answer is turned into settings by the existing Python code instead of a copy of it in TypeScript. It updates the run's copy and the video's own settings, so the next run does not ask again.
5. **The list of steps is copied into a run when a worker first claims it**, not when the run is created. A run can then be started with no worker online, and always matches the worker that runs it.
6. **A run that waits only for the coach does not hold up the next one.** The spec says one run at a time per worker. That still holds while a run has anything to do.
7. **A lease is lost when its step is handed back, not at the 60th second.** Otherwise a two-minute API restart would throw away an hour of GPU work. Two workers still cannot finish the same step.
8. **A worker offers one CPU and one GPU slot**, as `film run` does, not a count of cores.

## Global Constraints

- The garage repo is **public**. No roster, footage, name, team, venue or game date in code, tests, fixtures, logs or commit messages. Run `python3 tools/film-checks/check_private.py --staged` before every commit.
- Every task, Python included, runs through Nx (`pnpm nx …`), never `uv`, `jest` or `tsc` directly. New projects use the target names `lint`, `test` and `build`, so CI needs no change.
- Nothing in the video feature is deployed: no `docker-build`, `release`, `up` or `deploy` target in the new projects.
- The stats API's existing queries, mutations, subscriptions and tests do not change.
- Ports: stats 3333, video 3334, gateway 3335. Path `/api/graphql` on all three.
- Database `soccer_video` on the same Postgres server, with its own migrations. No cross-service joins. `synchronize` is never on.
- Lease 60 s, heartbeat 10 s, three tries at most. `runUpdated` at most once a second per run. NOTIFY carries only the run id.
- Step states: `WAITING`, `READY`, `RUNNING`, `NEEDS_INPUT`, `DONE`, `REUSED`, `FAILED`, `CANCELLED`.
- Film access needs an owner, manager or coach role on the video's team. Access answers are cached for 60 s.
- Uploads are refused when free disk space is under twice their size.
- Stored files and keys never contain an original file name. Logs contain ids only.
- New dependencies must be compatible with AGPL-3.0. Do **not** add `@apollo/composition` or `@apollo/gateway` (Elastic licence).
- Tests that need Postgres start `postgres:16-alpine` with Testcontainers. Tests never use the developer's own database.
- Conventional commits. Check `git status` after each commit: the hook's `lint --fix` can change unrelated files.

## Review Focus

1. **A sign-in token expires (they last about 60 s) before the page subscribes, or the connection drops.** Live updates must still start, as the right person. (Task 1)
2. **Two people use the gateway at once.** Neither ever receives data fetched with the other's sign-in. (Task 1, Task 14)
3. **Someone signed in, but not on the team, asks for a video through `_entities`, a copied media link or a guessed upload address.** Refused each time. (Tasks 3, 7, 10, 14)
4. **The API restarts or the network drops while a long step runs.** The worker goes on, reports when it can, and never repeats finished work. (Task 12)
5. **The laptop sleeps mid-step and another worker takes the step over.** The first worker's late report is refused, and only one result is written. (Tasks 8, 12)

## File Structure

```
libs/soccer-stats/api-common/src/           used by both APIs
  clerk.service.ts                          moved from the stats API
  postgres-pubsub.ts  pubsub.module.ts      moved from the stats API
apps/soccer-stats/api/
  schema.graphql                            committed subgraph schema
  src/modules/federation/                   entity lookups with their access checks
apps/soccer-stats/gateway/
  src/subgraph-subscriptions.ts             live updates from the subgraphs
  src/compose.ts                            subgraph schemas -> supergraph
  gateway.config.ts  supergraph.graphql  public.graphql
  tests/                                    spike tests, whole-system test
apps/soccer-stats/video-api/
  schema.graphql  settings.schema.json      committed, checked by tests
  src/database/                             TypeORM config, migrations
  src/entities/                             video, game-settings, run, step-run, question, worker
  src/access/                               stats client, sign-in, team role, worker token
  src/videos/                               video queries, settings, tus uploads
  src/media/                                signed links, file route
  src/runs/                                 queue, coach's actions, live updates
  src/worker/                               the worker's mutations
apps/soccer-stats/video-worker/src/video_worker/
  execute.py                                one step: check, work, publish (from runner.py)
  api.py                                    the video API's worker calls
  serve.py                                  claim, run, report
```

---

## PR A: gateway decision and the stats subgraph

### Task 1: Prove Hive Gateway passes live updates and sign-in

This is a gate. Nothing else starts until it passes.

**Files:**

- Create: `apps/soccer-stats/gateway/{project.json,tsconfig*.json,jest.config.ts,eslint.config.mjs,gateway.config.ts}`, `src/subgraph-subscriptions.ts`
- Create: `tests/support/{fake-subgraph,fake-token,gateway-process}.ts`, `tests/gateway.spec.ts`
- Modify: `package.json` (`@graphql-hive/gateway`, `@theguild/federation-composition`, `@apollo/subgraph`)

**Interfaces:**

- Produces: `subgraphSubscriptions`, the gateway's `ws` transport: one connection per subscription, no retries. A refused token reaches the browser as `UNAUTHENTICATED`, a lost or silent subgraph as `DOWNSTREAM_SERVICE_ERROR`; both are logged with the subgraph, close code and reason.
- Produces: `gateway.config.ts` reading `SUPERGRAPH` (default `./supergraph.graphql`), `PORT` (default 3335), `STATS_API_URL`, `VIDEO_API_URL`.
- Produces: `startFakeSubgraph({ name, port })` and `fakeToken(user, lifeMs)`. The subgraph checks the token once, in `onConnect`, exactly as `apps/soccer-stats/api/src/app/app.module.ts` does, and its subscription returns the token's user on every event.

**How the token travels:** the browser sends one token when its socket opens (`connectionParams.authorization`) and a fresh one with each subscription (`extensions.authorization`). A plugin puts the most specific one on the context as `subgraphAuthorization`: the operation's `extensions.authorization`, else the HTTP `authorization` header, else the connection's. The tokens are not decoded or compared, for they may belong to different people. A bad operation token is refused by the subgraph; the gateway never falls back to another. `subgraphSubscriptions` opens each subgraph connection with `subgraphAuthorization`:

```ts
transportEntries: {
  '*.http': {
    options: { subscriptions: { kind: 'ws', location: '/api/graphql' } },
  },
},
transports: { http: HTTPTransport, ws: subgraphSubscriptions },
```

- [ ] **Step 1: Cover the choice of token in `gateway.spec.ts`:** user A's connection with user B's operation token gives only B's data, whichever expires later; an unusable operation token is refused although the connection's is valid.
- [ ] **Step 2: Write `gateway.spec.ts`** against the real gateway process and two fake subgraphs:

| Test                                                         | Must hold                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `query forwards the Authorization header`                    | the subgraph sees the caller's token; without one its error reaches the client |
| `subscription delivers events from each subgraph`            | three events in order from both                                                |
| `subscription starts after the connection token has expired` | connect with a 2 s token, wait 3 s, subscribe with a fresh one: events arrive  |
| `an expired token alone is refused`                          | the subscription ends with an error, never with data                           |
| `two users never share a subgraph connection`                | A and B run the same subscription; each only ever sees their own user          |
| `a restarted subgraph does not hang the client`              | the client gets an error or completion within 15 s, then can subscribe again   |
| `an idle subscription survives 90 s`                         | an event sent after 90 s of silence arrives                                    |

- [ ] **Step 3: Run** `pnpm nx test soccer-stats-gateway`. Expected: FAIL, no gateway config.
- [ ] **Step 4: Implement** the plugin, `subgraphSubscriptions` and the config. Set the gateway's query header forwarding with `propagateHeaders.fromClientToSubgraphs`, `authorization` only.
- [ ] **Step 5: Run again.** Expected: PASS, five times in a row with `--skip-nx-cache`.
- [ ] **Step 6: Decide.** All seven pass: Hive stays; add a line saying so under "Gateway choice" in the spec. Any fails and has no fix in the gateway's own configuration: **stop and show the coach** what failed, with the spec's two fallbacks (Cosmo Router, or live updates straight from each API). Do not pick one alone.
- [ ] **Step 7: Commit** `feat(soccer-stats): prove live updates and sign-in through Hive Gateway`

### Task 2: Share sign-in and pub/sub between the APIs

**Files:**

- Create: `libs/soccer-stats/api-common/` (alias `@garage/soccer-stats/api-common`; targets `lint`, `test`)
- Move: `clerk.service.ts`, `postgres-pubsub.ts`, `pubsub.module.ts` and their specs out of `apps/soccer-stats/api/src/modules/`
- Modify: the stats files that import them

**Interfaces:**

- Produces: `ClerkService` with the constructor `(options: { secretKey: string; apiUrl?: string })`; methods unchanged (`verifyToken`, `getUser`, `getUserFromToken`).
- Produces: `PubSubModule.forRoot(connection: () => PgListenConnection)`, still global, still providing `'PUB_SUB'`.
- `CLERK_API_URL` sets `apiUrl` so tests can use a fake sign-in service. With `NODE_ENV=production` it must make the app **refuse to start**.

- [ ] **Step 1: Write tests:** `refuses CLERK_API_URL in production`; `verifies a token against a local key server` (a small HTTP server with `/v1/jwks`).
- [ ] **Step 2: Move the files.** Stats keeps one-line re-exports at the old paths, so no other stats file changes.
- [ ] **Step 3: Run** `pnpm nx run-many -t lint test build -p soccer-stats-api soccer-stats-api-common`. Expected: PASS, with no stats test edited except import paths, the new constructors in the two moved specs, and the allowed file in `pubsub-singleton.architectural.spec.ts`.
- [ ] **Step 4: Commit** `refactor(soccer-stats): share sign-in and pub/sub between APIs`

### Task 3: Make the stats API a subgraph

**Files:**

- Modify: `apps/soccer-stats/api/src/app/app.module.ts`, `src/entities/{game,team,team-member}.entity.ts`, `src/modules/auth/sign-in.architectural.spec.ts`
- Create: `src/modules/federation/{federation.module.ts,entity-lookups.resolver.ts,entity-lookups.spec.ts}`, `schema.graphql`, `tests/support/api-under-test.ts`, target `schema:export`

**Interfaces:**

- Produces: `Game`, `Team` and `TeamMember` with `@key(fields: "id")`.
- Produces: `startStatsApi(): Promise<{ url, pool, tokenFor(userId), stop }>`: the real app on Testcontainers Postgres with a fake sign-in service. Tasks 5 and 14 use it.

**What must be known:**

- **Guards do not run on `@ResolveReference` methods** in `@nestjs/graphql` 13 (they count as field resolvers). Each lookup must check sign-in itself: `context.req.user`, or else `AuthenticationService.authenticate(req.headers.authorization)`.
- `ApolloFederationDriver` loads `@apollo/subgraph` while running, so webpack leaves it out of the production `package.json`. Import it directly in `app.module.ts`, as is done there for `@as-integrations/express5`.
- `autoSchemaFile` becomes `{ path, federation: 2 }`.

| Lookup       | Who gets it                                       | Otherwise |
| ------------ | ------------------------------------------------- | --------- |
| `Game`       | members of one of its teams (`assertCanViewGame`) | `null`    |
| `Team`       | anyone signed in, as with the `team` query        | error     |
| `TeamMember` | members of that team (`canSeeTeam`)               | `null`    |

All three use DataLoaders. Signed out is always an `UNAUTHENTICATED` error.

- [ ] **Step 1: Save the present schema** and add `schema.spec.ts`: every type, field, argument and enum value in it still exists unchanged. Only `_service`, `_entities`, `_Any`, `_Entity` and the key directives may be new.
- [ ] **Step 2: Write `entity-lookups.spec.ts`** for each row of the table, for signed out, and `ten games cost one query`.
- [ ] **Step 3: Extend the sign-in architecture test:** every `@ResolveReference` method is in `EntityLookupsResolver`, and calling any of them without a user throws.
- [ ] **Step 4: Run** `pnpm nx test soccer-stats-api`. Expected: the new tests FAIL.
- [ ] **Step 5: Implement**, then add `schema:export`, which starts the API with `startStatsApi`, asks for `{ _service { sdl } }` and writes `schema.graphql`. A test fails when the committed file is out of date.
- [ ] **Step 6: Run all stats tests.** Expected: PASS, existing ones unedited.
- [ ] **Step 7: Check the production image:** `pnpm nx docker-build soccer-stats-api`, run it against a throwaway Postgres, and confirm that `/api/health` answers, a query works, and a `gameUpdated` subscription delivers. Record memory use beside the same check on main; it must stay under the container's 512 MB with a similar margin.
- [ ] **Step 8: Commit** `feat(soccer-stats): serve the stats API as a federation subgraph`, then open PR A as a draft.

**After the coach merges A:** confirm the live `/api/version` shows the merged commit, and that the app loads a game and receives a live update, before starting PR B.

---

## PR B: video API, queue, worker and gateway

### Task 4: Video API project and database

**Files:**

- Create: `apps/soccer-stats/video-api/` (`main.ts`, `app.module.ts`, `environment.ts`, `src/database/`, `src/entities/`, first migration, `tests/support/database.ts`)
- Create: targets `lint`, `test`, `build`, `serve`, `db:create`, `migration:generate`, `migration:run`, `setup`

**Interfaces:**

- Environment: `PORT=3334`, `DB_*` as in the stats API with `DB_NAME=soccer_video`, `STATS_API_URL=http://localhost:3333/api/graphql`, `GAME_FILM_DATA`, `CLERK_SECRET_KEY`, `VIDEO_WORKER_TOKEN`, `MEDIA_SECRET`. The API refuses to start if one of the last three is empty.
- `setup` writes random `VIDEO_WORKER_TOKEN` and `MEDIA_SECRET` values to the git-ignored `.env.local` of the API and of the worker, and never overwrites existing ones.
- `db:create` creates the database if it is missing. The init scripts in `docker-compose.yml` cannot do it: they point to a folder that no longer exists, and they never run on an existing volume.
- Produces: `testDatabase(): Promise<{ dataSource, stop }>`, migrated.

**Entities** (all with `id` uuid, `createdAt`, `updatedAt`):

| Entity         | Columns                                                                                                                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Video`        | `gameId`, `teamId`, `ownerId` (stats ids), `files` jsonb `{ key, size, uploaded }[]`, `state` `UPLOADING` \| `READY`                                                                                                                                                        |
| `GameSettings` | `videoId` unique, `document` jsonb, `schemaVersion`                                                                                                                                                                                                                         |
| `Run`          | `videoId`, `state`, `settings` jsonb, `manifest` jsonb null, `force` text[], `workerId` null, `startedAt`, `finishedAt`                                                                                                                                                     |
| `StepRun`      | `runId`, `stepId`, `position`, `state`, `lease` uuid null, `leaseExpiresAt`, `tries`, `progressDone`, `progressTotal`, `progressNote`, `cacheKey`, `outputs` jsonb, `measurements` jsonb, `warnings` text[], `error`, `startedAt`, `finishedAt`; unique (`runId`, `stepId`) |
| `Question`     | `stepRunId`, `kind`, `message`, `pictures` text[], `details` jsonb, `proposed` jsonb, `settingsPath`, `answer` jsonb null, `answeredBy` null, `answeredAt`                                                                                                                  |
| `Worker`       | `name` unique, `manifest` jsonb, `resources` jsonb, `lastSeenAt`                                                                                                                                                                                                            |

`Run.state`: `QUEUED`, `RUNNING`, `NEEDS_INPUT`, `DONE`, `FAILED`, `CANCELLED`. A partial unique index allows one unfinished run per video. Deleting a video cascades to everything below it.

- [ ] **Step 1: Write tests:** `refuses a second unfinished run of a video`; `deleting a video deletes its runs, steps and questions`; `the entities match the migrations` (TypeORM's schema diff is empty); `refuses to start without a worker token`.
- [ ] **Step 2: Implement** until `pnpm nx run-many -t lint test build -p soccer-stats-video-api` passes.
- [ ] **Step 3: Commit** `feat(soccer-stats): add the video API and its database`

### Task 5: Who may see film

**Files:** Create `src/access/{stats-client.ts,film-access.service.ts,signed-in.guard.ts,worker.guard.ts}` and specs.

**Interfaces:**

- `StatsClient.viewer(authorization): Promise<{ userId: string; filmTeamIds: Set<string> }>`. It asks `my { user { id } }` and `myTeamMemberships { teamId isActive roles { role } }` with the caller's own token, and keeps active owner, manager and coach memberships.
- `StatsClient.game(authorization, gameId)` returns `{ id, playersPerTeam, teams: { teamId, name }[] }`, and `.shirtNumbers(authorization, teamId)` returns `number[]`. **It asks for no player names.**
- `FilmAccess.viewer(context)` verifies the token locally, then uses a 60 s cache keyed by the verified user id. `FilmAccess.assertTeam(context, teamId)` throws `FORBIDDEN`.
- `SignedInGuard` for people and `WorkerGuard` (compares `Authorization: Worker <token>` in constant time) for the worker.
- Subscriptions: `onConnect` verifies the token **and** loads the viewer, because the token is too old to ask `stats` later. Access is therefore fixed for the life of a connection.

- [ ] **Step 1: Write tests:** `coach, manager and owner have access`; `guest coach, player, guardian and fan have not`; `an inactive membership does not count`; `a forged token never reaches the cache`; `stats being down gives SERVICE_UNAVAILABLE, not UNAUTHENTICATED` (the app signs people out on the latter); `a role removed in stats is gone after 60 s`; `the queries sent to stats name no person fields`.
- [ ] **Step 2: Write the architecture test:** every Query, Mutation and Subscription carries `SignedInGuard` or `WorkerGuard`, never neither.
- [ ] **Step 3: Implement; run** `pnpm nx test soccer-stats-video-api`; expected PASS. One test runs the client against `startStatsApi`.
- [ ] **Step 4: Commit** `feat(soccer-stats): limit film to a team's staff`

### Task 6: Settings documents

**Files:** Create `src/videos/settings.service.ts`, `settings.schema.json`; modify `apps/soccer-stats/video-worker/project.json` (target `export-schema`, which runs `film schema`).

**Interfaces:**

- `SettingsService.create(video, game, numbers): GameSettingsDocument` gives `schema_version: 1`, `game_id` = the video's id, `sources` = `part-1.mp4` and so on, `players_on_field`, `us` and `them` with team names, and our numbers. `them.numbers` is empty.
- `SettingsService.save(videoId, document)` validates with Ajv (draft 2020-12) against `settings.schema.json`. `game_id` and `sources` cannot be changed.
- A failed validation reports where and why, without quoting values.

- [ ] **Step 1: Write tests:** `a new game's settings are valid`; `an unknown key is refused without being quoted`; `sources cannot be changed`; `shirt numbers that are not 0 to 99 are left out`. In the video-worker's tests: `settings.schema.json is what film schema prints`.
- [ ] **Step 2: Implement; run both projects' tests; expected PASS.**
- [ ] **Step 3: Commit** `feat(soccer-stats): build a game's film settings from its stats`

### Task 7: Uploads and media links

**Files:** Create `src/videos/{videos.resolver.ts,videos.service.ts,uploads.controller.ts}`, `src/media/{signed-links.ts,media.controller.ts}`, `src/storage/film-files.ts`, specs.

**Interfaces:**

- `sign(scope: 'upload' | 'media', id: string, path: string, expiresAt: Date): string` and `verify(...)`: HMAC-SHA256 over all four, compared in constant time.
- `createVideo(gameId, teamId, files: [{ size, extension }]): { video, uploadUrls }`. It checks the caller's role, that the team plays in that game, that the extension is `mp4`, `mov` or `mkv`, and free disk space. Links last 24 h, because an 18 GB upload outlives a sign-in token.
- `deleteVideo(id)`: refused while a run is unfinished; removes the files, then the rows.
- `POST|PATCH|HEAD /api/film/uploads`: `@tus/server` with `@tus/file-store` in `<data>/_uploads`. `onIncomingRequest` verifies the link, `onUploadCreate` checks the length against the declared size, `generateUrl` and `getFileIdFromRequest` keep the signature in the address. `onUploadFinish` moves the file to `<data>/<videoId>/part-<n>.<ext>` and, after the last one, sets `READY`.
- `GET /api/film/media/:videoId/*`: byte ranges, `Cache-Control: private`, 4 h links. Serves only `part-<n>`, `<step>/<file>` and `<step>/question/<file>`.

This folder layout is the one `LocalStorage.for_game(<videoId>)` already reads, so the worker needs no change for it.

- [ ] **Step 1: Write tests:** `resumes an upload after a broken connection` (stop halfway, `HEAD`, go on; same hash); `two files become part-1 and part-2`; `refuses when free space is under twice the size`; `refuses more bytes than declared`; `refuses a changed, expired or other video's signature`; `a media link cannot upload, and an upload link cannot read`; `serves a byte range`; `refuses .., encoded .., dot files and done.json`; `the original file name is nowhere in storage, the database or the logs`; `an unfinished upload is removed after its link expires`.
- [ ] **Step 2: Implement; run; expected PASS.**
- [ ] **Step 3: Commit** `feat(soccer-stats): upload film and serve it with signed links`

### Task 8: The queue

**Files:** Create `src/runs/{queue.service.ts,run-state.ts}` and specs. No GraphQL yet.

**Interfaces:**

```ts
type Resource = 'cpu' | 'gpu';
register(name: string, manifest: Manifest, resources: Resource[]): Promise<Worker>
claim(workerId: string, free: Resource[]): Promise<Claim | null>
// Claim: { lease, runId, videoId, stepId, version, force, settings, answer: Question | null }
progress(lease, { done, total, note } | null): Promise<{ cancel: boolean }>
ask(lease, question): Promise<void>
complete(lease, { reused, cacheKey, outputs, measurements, warnings }): Promise<void>
fail(lease, error: string): Promise<void>
release(lease): Promise<void>
saveSettings(lease, changes: Record<string, unknown>): Promise<void>
```

**Rules:**

- `claim` runs in one transaction with `FOR UPDATE SKIP LOCKED` and first puts back expired leases: `READY` again, or `FAILED` with "The processing machine stopped responding three times" after the third try.
- First come, first served. A worker keeps to one run until that run has nothing ready or running; then it may take another. So a run that waits only for the coach holds up nobody. `Run.workerId` is freed when that worker holds no lease and has been silent for 60 s.
- The first claim of a run copies the worker's manifest and creates its `StepRun`s. A step is `READY` when all its `needs` are `DONE` or `REUSED`.
- A lease whose step was handed back throws `LEASE_LOST` on every report and changes nothing. An expired lease that no `claim` has handed back yet is renewed by the next report.
- `saveSettings` replaces whole top-level sections in the run's copy and in the video's `GameSettings`, and validates both. An edit the coach made to another section meanwhile stays.
- When one step fails, steps that do not need it go on. `run-state.ts` holds `runState(steps): RunState` as a pure function: any running or ready → `RUNNING`; else any question → `NEEDS_INPUT`; else any failure → `FAILED`; else `DONE`.
- A question sets `tries` back to 0 once it is answered.

- [ ] **Step 1: Write tests** on real Postgres: `two workers claiming at once never get the same step` (50 rounds); `a cpu and a gpu step of one run overlap, two gpu steps do not`; `an expired lease is offered again`; `the third expiry fails the step`; `a report after the step was handed back is refused and changes nothing`; `a report after an outage renews a lease nobody took`; `an answer is kept for the next run and leaves the coach's other edits alone`; `a worker takes the next run while the first waits for the coach`; `the older run goes first`; `a failed step leaves independent steps running`; `cancel reaches the worker with its next progress report`; `releasing does not use up a try`; and a table test of `runState`.
- [ ] **Step 2: Implement; run; expected PASS** ten times with `--skip-nx-cache`.
- [ ] **Step 3: Commit** `feat(soccer-stats): add the film job queue`

### Task 9: GraphQL for the worker and the coach

**Files:** Create `src/worker/worker.resolver.ts`, `src/runs/{runs.resolver.ts,runs.service.ts}`, `schema.graphql`, target `schema:export`, specs.

**Interfaces:**

- Worker mutations, one per queue method: `registerWorker`, `claimStep`, `reportProgress`, `askQuestion`, `completeStep`, `failStep`, `releaseStep`, `saveRunSettings`. All carry `WorkerGuard` and `@inaccessible`, so the gateway never shows them.
- Coach: queries `run(id)`, `video(id)`; mutations `saveSettings(videoId, document)`, `startRun(videoId)`, `cancelRun(id)`, `rerunFrom(runId, stepId)`, `answerQuestion(id, answer)`.
- `startRun` refreshes our shirt numbers from `stats`, then copies the settings into the run. `rerunFrom` starts a new run that forces that step; the cache reuses the rest.
- `Run.steps` gives id, label, description, needs, resource, state, progress, duration, warnings, error and question. `Run.waitingForWorker` is true when no worker was seen in the last 60 s. `Question.pictures` are signed links.
- `answerQuestion` stores the answer as given, with who gave it, and makes the step `READY`. Answering twice is refused.
- Scalar `JSON` for settings, details and answers.

- [ ] **Step 1: Write tests:** `a run copies its settings` (editing afterwards leaves the run alone); `editing settings never changes a finished run`; `a person cannot call a worker mutation, nor the worker a person's`; `every coach operation refuses another team's staff`; `cancelling a queued run ends it at once`; `steps have no invented progress` (none reported gives `null`); `the schema file is current`.
- [ ] **Step 2: Implement; run; expected PASS.**
- [ ] **Step 3: Commit** `feat(soccer-stats): control film runs through GraphQL`

### Task 10: Live updates and `Game.videos`

**Files:** Create `src/runs/run-events.ts`, `src/videos/game-videos.resolver.ts`, specs.

**Interfaces:**

- `RunEvents.changed(runId)`: sends at once, then at most once a second, and always sends the last change. The payload is `{ runId }`; the subscriber's resolver reads the run again.
- `Subscription.runUpdated(runId): Run` sends the current run first, then changes.
- `Game @key(fields: "id") { id videos: [Video!]! }`. Field resolvers have no guards, so `videos` calls `FilmAccess` itself and returns `[]` to people without access, so the game page keeps working for them. `Video` and `Run` are not entities: `_entities` can only reach film through `Game.videos`.

- [ ] **Step 1: Write tests:** `a hundred changes in a second send at most two updates, the last one included`; `the NOTIFY body holds only the run id`; `another team's coach cannot subscribe`; `Game.videos through _entities is empty for a non-member and an error when signed out`; `twenty games cost one query`.
- [ ] **Step 2: Implement; run; expected PASS.**
- [ ] **Step 3: Commit** `feat(soccer-stats): send live film updates`

### Task 11: Run one step on its own (Python)

`runner.py` runs whole games. The worker needs the same behaviour one step at a time, from the same code.

**Files:** Create `video_worker/execute.py`, `tests/test_execute.py`; modify `runner.py`.

**Interfaces:**

```python
@dataclass(frozen=True)
class Finished:   # exactly one of the first three is set
    record: cache.Record | None
    question: Question | None
    error: str | None
    reused: bool = False

def records_of(storage, step) -> dict[str, cache.Record]
    # finished results of the steps it needs; StepError if one is missing

class StepJob:
    def __init__(self, step, settings, storage, records, folder, *, workers, force, on_progress): ...
    def check(self) -> Finished | None   # an earlier result still fits, or None: it must work
    def work(self) -> None               # in the step's thread; never touches storage
    def publish(self) -> Finished        # in the calling thread, after work() has ended
    def cancel(self) -> None             # publish() afterwards raises Cancelled
```

- [ ] **Step 1: Write tests:** `check reuses a matching result`; `work alone changes nothing in storage`; `a cancelled job publishes nothing`; `a question keeps its pictures`; `an error quotes no settings`; `force ignores an earlier result`.
- [ ] **Step 2: Move the code** out of `_Run` into `StepJob`, and make `_Run` use it.
- [ ] **Step 3: Run** `pnpm nx run-many -t lint test -p soccer-stats-video-worker`. Expected: PASS with `test_runner.py`, `test_cli.py` and `test_whole_pipeline.py` **unedited**.
- [ ] **Step 4: Commit** `refactor(soccer-stats): run a single film step on its own`

### Task 12: The worker

**Files:** Create `video_worker/{api.py,serve.py}`, `tests/{test_api.py,test_serve.py,fake_api.py}`; modify `cli.py` (command `film work`), `answers.py`, `pyproject.toml` (`httpx`), `project.json` (target `serve`).

**Interfaces:**

- `VideoApi(url, token, transport=None)` with one method per worker mutation. It raises `LeaseLost`, `Unreachable` (network errors and 5xx) or `ApiError`.
- `serve(api, steps, data: Path, stop: threading.Event, clock=time) -> None`
- `answers.changes(settings, question, answer) -> dict[str, Any]`, the sections to change: `name_groups` through `answer_groups`, `halves` through `answer_halves`, `field_marks` into `field`. Raises `AnswerError`.
- `film work`: address from `VIDEO_API_URL` (default `http://localhost:3334/api/graphql`), token from `VIDEO_WORKER_TOKEN`. Ctrl-C and SIGTERM release its steps and exit 0.

**Behaviour:**

- At most one CPU and one GPU step at a time, as in `runner.run`. It holds `LocalStorage.workspace()` for a game while it runs any of its steps.
- Claims whenever a resource is free; asks again every 2 s when there is nothing to do.
- Sends a heartbeat every 10 s for each step, with the latest progress. It sends progress only if the step reported some.
- **After an outage it sends every heartbeat before it claims again,** because a claim hands back expired leases, its own included.
- **Publishes files before reporting.** If the API is away, it keeps working and repeats the report every 5 s. If the lease was lost meanwhile, the step is offered again and `check` finds the finished result, so nothing is computed twice.
- `cancel` or `LeaseLost` while a step runs: cancel the job, publish nothing.
- A claim with an answer: apply it and call `saveRunSettings`, then run the step. On `AnswerError`, ask the same question again with the error's text as its message.
- A claim whose step is unknown or has another version: `failStep` with "The pipeline changed since this run began. Start the run again."

- [ ] **Step 1: Write tests** with `fake_api.py`, which keeps the queue's rules in memory, and a clock that needs no real waiting: `runs a whole game of fake steps`; `overlaps a cpu and a gpu step`; `a step outlasts a two-minute outage and reports afterwards`; `heartbeats go before claims after an outage`; `a result finished during an outage is reused, not made again`; `a lost lease publishes nothing`; `cancel stops the step`; `a bad answer asks again`; `Ctrl-C releases`; `the token is in no log line or error`.
- [ ] **Step 2: Implement; run; expected PASS.**
- [ ] **Step 3: Commit** `feat(soccer-stats): add the film worker`

### Task 13: Supergraph, generated types and local start

**Files:**

- Create: `apps/soccer-stats/gateway/src/compose.ts`, `supergraph.graphql`, `public.graphql`, targets `compose` and `serve`
- Modify: `libs/soccer-stats/graphql-codegen/{codegen.ts,project.json}`, `apps/soccer-stats/ui/{vite.config.ts,project.json}`, `apps/soccer-stats/ui/src/app/services/{apollo-client.ts,environment.ts}`

**Interfaces:**

- `compose(subgraphs: { name, url, sdl }[]): { supergraph: string; publicSchema: string }` with `composeServices`; throws with every composition error.
- Code generation reads `apps/soccer-stats/gateway/public.graphql`, so it no longer needs a running API.
- `VITE_FILM=true` is the one switch. In `vite.config.ts` it sends `/api/graphql` to 3335 and `/api/film` to 3334; everything else under `/api` still goes to 3333. In `apollo-client.ts` it adds a fresh token to each subscription's `extensions`. Without it, both files behave as today.
- `pnpm nx serve-film soccer-stats-ui` starts the database, both APIs, the gateway and the UI. The worker is started separately with `pnpm nx serve soccer-stats-video-worker`.

- [ ] **Step 1: Write tests:** `the committed supergraph is current`; `two subgraphs that disagree fail with both names`; `no worker mutation is in public.graphql`; `every operation in the UI is valid against public.graphql`; `without VITE_FILM a subscription carries no extensions`.
- [ ] **Step 2: Implement; run** `pnpm nx run-many -t lint test build -p soccer-stats-gateway soccer-stats-ui soccer-stats-graphql-codegen`; expected PASS.
- [ ] **Step 3: Check by hand** that `pnpm nx serve soccer-stats-ui` works as before, and that with `serve-film` a game page loads and receives a stats live update through the gateway.
- [ ] **Step 4: Commit** `feat(soccer-stats): join the stats and video APIs behind a gateway`

### Task 14: Prove it end to end

**Files:** Create `apps/soccer-stats/gateway/tests/whole-system.spec.ts`, `apps/soccer-stats/video-api/scripts/try-film.ts` (target `try-film`); modify `apps/soccer-stats/CLAUDE.md`, both READMEs, and the spec's status.

**`try-film`** uploads a video file for a game, starts a run and prints each step's changes until it ends. The coach's token comes from the `FILM_TOKEN` environment variable. It is what this milestone can show: the screen is milestone 3.

- [ ] **Step 1: Write `whole-system.spec.ts`:** both built APIs, the gateway and a fake worker (made-up steps, no Python, no GPU) on Testcontainers Postgres. `test` depends on both APIs' `build`.

| Test                                                      | Must hold                                                                                     |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `upload to finished run`                                  | upload, start, question, answer, `DONE`, all seen through `runUpdated` on the gateway         |
| `one connection receives a run update and a stats update` | both arrive                                                                                   |
| `Game.videos joins both APIs`                             | one query returns the game's name and its video                                               |
| `another team's coach sees no film`                       | refused by query, `_entities`, subscription, media link without signature, and upload address |
| `the worker dies mid-step`                                | a second worker finishes the run                                                              |

- [ ] **Step 2: Run** `pnpm nx test soccer-stats-gateway`; expected PASS in under five minutes.
- [ ] **Step 3: Run one real game on the laptop** with `try-film` and the real worker, using a game already processed in milestone 1 and its answers. Compare it with that result by `film score`: no measure may be worse. Stop the worker once with Ctrl-C and once with `kill -9` during a step; the run must still finish. Record step times. Put only ids and numbers in the notes.
- [ ] **Step 4: Write the docs:** how to start everything, the environment values, and what to do when a step fails.
- [ ] **Step 5: Run every affected check:** `pnpm nx affected -t lint test build docker-build`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(soccer-stats): process film from upload to result`, then open PR B as a draft.

## Coverage of the spec

| Spec section                          | Task                                        |
| ------------------------------------- | ------------------------------------------- |
| Gateway choice, live updates, sign-in | 1, 13, 14                                   |
| Federation, `_entities` checks        | 3, 10, 13                                   |
| Shared API library                    | 2                                           |
| Per-game settings, settings schema    | 6, 9                                        |
| Queue and worker protocol             | 8, 9, 11, 12                                |
| Storage and uploads                   | 7                                           |
| Video API entities                    | 4 (`Venue`, `TrackedPlayer`, `Clip`: later) |
| Access and privacy                    | 5, 7, 10, 14                                |
| Testing: queue, federation, access    | 8, 12, 14                                   |
