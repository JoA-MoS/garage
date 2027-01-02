# Soccer Stats Video: Upload, Pipeline and Tracking — Design

**Date:** 2026-12-23
**Status:** Approved 2026-12-23, with Hive Gateway. Milestone 2 built; the film screen is milestone 3
**Domain:** `soccer-stats` (new video feature), absorbing `apps/game-film` and the private spike
**Builds on:** `2026-12-14-game-film-auto-highlight-design.md`. Its clip-telestration goals stand, but
its "stands alone, no soccer-stats integration" and "no cloud, no pitch map" limits are superseded here.

Items marked _(call)_ are the author's decisions, not the coach's. Challenge any of them.

## Why

The coach has a working local pipeline that turns one-camera youth game video into tracked players, a
ball path and a top-down view. It lives in one-off scripts, some of them written for a single game. The
coach wants it to be a feature of soccer-stats that they can **demonstrate**: upload a game, watch it
move through a visual pipeline, then explore the tracking.

It runs on the coach's laptop for now. Later, uploads should queue for a GPU machine in the cloud and
other people should be able to use it. Cloud GPUs are probably too expensive today, so this design must
make that step easy without building it.

## Goals

1. **One pipeline for every game.** No game, team, colour, venue or path appears in code. Everything that
   differs between games is a setting.
2. **Upload to result in the app.** Pick a game, upload its video, answer a few questions, explore the result.
3. **A live visual pipeline.** Show each step, what is running, how far along it is, what failed, what is
   waiting for the coach, and a picture of what each finished step produced.
4. **A movable worker.** Video processing runs in a separate Python worker that could run on another
   machine by changing its configuration, not its code.
5. **Two GraphQL subgraphs behind one gateway:** `stats` (existing) and `video` (new).
6. **Python in the Nx graph**, so `nx affected` knows which Python projects a change touches.

## Non-goals (for now)

- Cloud GPUs, cloud video storage, billing, or autoscaling. Only the seams for them.
- Opening the feature to other coaches, or deploying it to production.
- Training new detectors, or finding moments automatically, except goals (milestone 6).
- Creating stats events (goals, subs) from video. The video-to-game link makes it possible later.
- Animated telestration. Milestone 5 keeps the clip model compatible with it.

## Anti-goals (failure even if it "works")

- Supporting a new game needs a code change or a new script.
- Any child's name, face, roster or footage reaches the public repo.
- The live game tracker that coaches use at the sideline gets slower or less reliable.
- The pipeline screen shows invented progress. A step that can't measure its progress says "running".

## Constraints and known facts

- **The garage repo is public.** Rosters, footage, crops, coach labels and tracking output are never
  committed. The spike's git history is not imported: three of its files contain words that match roster
  names. Test fixtures are synthetic.
- **Hardware:** one RTX 5080 Laptop GPU (16 GB), 16 CPU threads, 23 GB RAM in WSL.
- **Video:** up to about 18 GB per game (4K HEVC, 73 min). A game may arrive as several files.
- **Existing stack:** Nx 22.3.3, pnpm, React 18 + Vite + Tailwind + Apollo Client 4, NestJS 11 + Apollo,
  TypeORM, Postgres 16, Clerk sign-in, live updates over `graphql-ws` backed by Postgres LISTEN/NOTIFY.
- **Production** runs on small AWS tasks with no GPU, and the live tracker is in use there.
- **Apollo's own gateway does not forward subscriptions** (per the NestJS docs). Hive Gateway (MIT)
  documents passing them to subgraphs over WebSocket.
- **CI has no `uv` today**, and `nx affected` runs lint and test. Merging Python as-is would break CI.
- **Reads in the stats API are loosely guarded.** The `game` query needs sign-in, but its resolver has no
  team-role check. Video of children needs a stricter rule, so the video API makes its own check.
- **Licence:** Ultralytics YOLO is AGPL-3.0. The licence for garage had to be
  settled before milestone 1 merges, because that is when the YOLO-dependent code lands. Settled on
  2026-12-25: AGPL-3.0 for the whole repository.

## Approaches considered

| Approach                                                                                                                   | Trade-off                                                                                 | Decision                             |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------ |
| **A. Job queue + separate Python worker.** The video API stores jobs. A worker asks for work, runs steps and reports back. | More to build now. The same worker runs on the laptop today and a cloud GPU later.        | **Chosen by the coach (2026-12-23)** |
| **B. API starts Python directly**                                                                                          | Fastest to demo. Ties the API to the GPU machine, so it would be redone for the cloud.    | Rejected                             |
| **C. Off-the-shelf workflow engine** (e.g. Temporal)                                                                       | Strong retries. One more service to run, and the app still needs its own pipeline screen. | Rejected                             |

Also decided by the coach: React for the UI, NestJS for the API, GraphQL as the API language, two
subgraphs with federation on top, Python kept for video, and everything in garage.

## Architecture

```
 React UI (soccer-stats) ── GraphQL + live updates ──► Gateway (Hive)
      │                                                 ├──► stats subgraph  (existing NestJS API)
      │                                                 └──► video subgraph  (new NestJS API)
      │                                                          ▲       │
      └── upload / play video, tracking windows (HTTP) ──────────┘       │ jobs, progress, questions
                                                                         ▼
                                                       Python worker (laptop now, cloud GPU later)
                                                                         │
                                                       File storage (local folder now, S3 later)
```

- **GraphQL carries facts; HTTP carries bytes.** Uploads, video playback and tracking data go straight to
  the video API over HTTP. They never pass through the gateway.
- **The worker always calls out; nothing calls the worker.** So it can sit behind a home router or on a
  rented machine without opening a port.

### Projects

| Project                     | Path                             | What it is                                                                                  |
| --------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------- |
| `soccer-stats-gateway`      | `apps/soccer-stats/gateway`      | Hive Gateway config and the composed supergraph                                             |
| `soccer-stats-video-api`    | `apps/soccer-stats/video-api`    | NestJS video subgraph, uploads, media                                                       |
| `soccer-stats-video-worker` | `apps/soccer-stats/video-worker` | Python: claims work, runs steps, plus a CLI                                                 |
| `soccer-stats-film-core`    | `libs/soccer-stats/film-core`    | Python: settings, field geometry, tracking, joining, scoring. **No GPU packages**           |
| `soccer-stats-film-vision`  | `libs/soccer-stats/film-vision`  | Python: detection, number reading, camera, decoding                                         |
| `soccer-stats-video-ui`     | `libs/soccer-stats/video-ui`     | React feature library: upload, pipeline, questions, viewer                                  |
| `soccer-stats-api-common`   | `libs/soccer-stats/api-common`   | Clerk verification and Postgres pub/sub, moved out of the stats API so both APIs share them |

`apps/game-film` is absorbed into the Python projects and removed at the end of milestone 1.

### Nx and Python

Adopt **`@nxlv/python`** (MIT, supports Nx 22) with one `uv` workspace at the repo root and
`inferDependencies: true`, so Python imports become edges in the Nx graph. We don't write our own plugin.
If it can't handle this workspace, the fallback is a small local plugin that reads each `pyproject.toml`
for workspace dependencies. A trial on a clone of this repo (2026-12-23) worked, so the fallback isn't needed.

CI installs `uv` and tests `film-core` fully. GPU tests carry a marker and run on the laptop only.
`film-vision` and the worker keep the heavy packages (torch, TensorRT) in a `gpu` dependency group that
CI does not install, so their non-GPU tests must import without them.

### Federation

- `stats` switches to `ApolloFederationDriver` (Federation 2) and marks `Game`, `Team` and `TeamMember`
  with `@key(fields: "id")`. Its existing queries, mutations and subscriptions don't change.
- `video` adds `Game.videos`, and links a tracked player to a `TeamMember`.
- **Player names stay in `stats`.** The video database stores shirt numbers and team member ids only. The
  gateway joins names in when an authorised viewer asks.
- Entity lookups (`_entities`) go through the same sign-in and access checks as normal queries.
- The supergraph is composed from committed subgraph schemas in an Nx target. CI fails on a composition error.
- **Production is untouched.** _(call)_ The deployed UI keeps calling the stats API directly, and the video
  feature is off unless a build setting turns it on. Locally the UI points at the gateway through the
  existing `VITE_API_URL`. Deploying the gateway is a later decision.
- Code generation reads the composed supergraph's public schema instead of the running stats API.

Local ports _(call)_: stats 3333 (as now), video 3334, gateway 3335.

### Gateway choice

Two open-source gateways fit. Both take the same Federation 2 subgraphs, so changing later affects only the
`gateway` project, not the subgraphs or the UI.

|                                 | Hive Gateway (MIT)                          | WunderGraph Cosmo Router (Apache-2.0)              |
| ------------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Runs as                         | Node, configured and extended in TypeScript | A Go program, configured in YAML                   |
| Live updates                    | WebSocket to subgraphs, documented          | WebSocket to subgraphs, documented                 |
| Passing sign-in on live updates | Values from the request context             | Built-in settings that forward the browser's token |
| Without a hosted service        | Yes, from a local supergraph file           | Yes, `wgc router compose` and a local file         |
| Extra platform                  | Hive Console                                | Schema registry, checks, analytics, tracing        |

**Hive first** (chosen by the coach), because it stays in the repo's language. Milestone 2 starts with a short test of live
updates plus sign-in. If Hive fails it, switch to Cosmo.

**Hive stays** (2026-12-26): it passed that test (`apps/soccer-stats/gateway/tests`), with one part of its
configuration replaced. Its own WebSocket transport to the subgraphs hides a lost or refused connection for over 30
seconds, so the gateway supplies a small one through Hive's `transports` option.

## Per-game settings

The spike has separate camera scripts for two games, shell scripts holding paths and field sizes, team
names in output, and colour rules such as "yellow shirt, black socks". These become one validated settings
document per game, defined once as a Pydantic model in `film-core`. Its JSON Schema is exported for the
video API to validate against.

| Setting                             | Where it comes from                                                                                        | Coach's part          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------- |
| Our team, opponent, date, format    | The soccer-stats game                                                                                      | none                  |
| Our shirt numbers                   | Team roster. When a run starts, the video API copies numbers and team member ids from `stats`, never names | none                  |
| Opponent shirt numbers              | Numbers read clearly on several separate tracks                                                            | optional edit         |
| Field length, width, boxes          | **Venue** (saved and reused), measured on a satellite photo                                                | once per venue        |
| Line colour, and which lines to use | Sampled where the coach clicks the lines                                                                   | part of field marking |
| Camera position and height          | Fitted from the field marks                                                                                | mark once per game    |
| Who wears what                      | Shirt and sock colour groups found automatically                                                           | name each group       |
| Halftime and which end we defend    | Detected from where the teams stand                                                                        | confirm               |
| Kick-off offset to the game clock   | Halftime plus the game's recorded times, when present                                                      | optional edit         |
| Tuning values (gates, thresholds)   | Defaults in code, the same for every game                                                                  | none                  |

**Rules:**

- A run copies its settings when it starts. Editing settings affects the next run, never a finished one.
- Tuning defaults apply to every game. If a game needs a different value, either the default is wrong or a
  new measured setting is missing. Per-game tuning overrides are allowed from the CLI for experiments only.
- Code says `us`, `them`, `us_gk`, `them_gk` and `official`. Display names come from settings.

### Colour groups replace colour rules

This is the largest rework. Today named masks (yellow, lavender, green) decide who is who. Instead:

1. Sample shirt **and** sock colours for each track, in a lighting-tolerant colour space.
2. Group the tracks by colour. Socks count, so a linesman in a similar shirt can form his own group.
3. Show each group as a swatch with example photos. The coach names each: our players, our keeper, their
   players, their keeper, referee, or ignore. Splitting a group is allowed when it mixes two kinds of people.
4. Classify every track against the named groups. A group may apply to only part of the game, for example
   when a keeper changes shirt.
5. Tracks that match nothing well stay `uncertain`. They are never forced onto a team.

### Camera tracking

One tracker replaces the two per-game scripts. It takes the line colour, the lines to snap to, and the
field size from settings, and starts from the panorama views. It keeps the existing eight-part parallel run.

## The pipeline

### Steps

The worker owns the list of steps. It publishes a **manifest** (id, label, description, inputs, outputs,
resource, settings used, version) that the API stores with each run. The UI draws whatever the manifest
says, so adding a step needs no UI or API change.

| Step                                                 | Resource    | Can ask the coach                                                          |
| ---------------------------------------------------- | ----------- | -------------------------------------------------------------------------- |
| Prepare video (check, join files, make a 1080p copy) | GPU encoder |                                                                            |
| Panorama                                             | CPU         |                                                                            |
| Field setup                                          | –           | mark the field; choose or measure the venue                                |
| Camera tracking                                      | CPU         |                                                                            |
| Find people                                          | GPU         |                                                                            |
| Find ball                                            | GPU         |                                                                            |
| Shirt colours                                        | CPU         |                                                                            |
| Teams                                                | CPU         | name the colour groups                                                     |
| Halves and ends                                      | CPU         | confirm halftime and which end we defend (needs camera tracking and teams) |
| Read shirt numbers                                   | GPU         |                                                                            |
| Player tracks (split, bench, re-track, join)         | CPU         |                                                                            |
| Ball path                                            | CPU         |                                                                            |
| Viewer data                                          | GPU encoder |                                                                            |

Steps form a graph, not a line: camera tracking (CPU) can run beside finding the ball (GPU).

### Running and caching

- A step's cache key is a hash of its input files' hashes, the settings it uses, and its version. If the
  key matches an earlier result, the step is skipped and shown as "reused".
- So renaming a colour group reruns teams and later steps, not detection or the camera.
- Number reading stores raw digit scores for every crop. Changing a number list then re-scores in seconds
  instead of re-reading the video.
- Outputs are written to a temporary name and renamed when complete, so a crash never leaves a half-file.

### Queue and worker protocol

The queue is tables in Postgres _(call: no extra service to run)_. The worker uses GraphQL mutations on the
video API with its own token, not a user sign-in:

| Call                                  | Purpose                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| `registerWorker(manifest, resources)` | Announce steps and free resources (for example 1 GPU, 8 CPU)                                |
| `claimStep`                           | Take the next ready step that fits. Uses `FOR UPDATE SKIP LOCKED`                           |
| `reportProgress`                      | Heartbeat every 10 s, with done/total and a short message when known                        |
| `askQuestion`                         | Publish a question and its pictures; the step becomes `NEEDS_INPUT` and frees its resources |
| `completeStep` / `failStep`           | Record outputs, timings and measurements, or the error                                      |

- A claim is a 60 s lease. If heartbeats stop, the step goes back to the queue, three tries at most.
- A late report from an expired lease is rejected, so two workers can't both finish one step.
- Cancelling: the next heartbeat's reply tells the worker to stop.
- Runs are processed first come, first served, one at a time per worker _(call)_. Steps within a run may overlap.
- **Step states:** `WAITING`, `READY`, `RUNNING`, `NEEDS_INPUT`, `DONE`, `REUSED`, `FAILED`, `CANCELLED`.
- The worker's CLI runs the same steps from a settings file, with no API, for development and scoring.

### Storage

Uploads are refused up front when free disk space is under twice the file size, with a message saying so.

Existing spike results are not imported _(call)_. Games A and B are uploaded and processed like any other game.

A small storage interface with `put`, `get`, `open range` and `exists`, with one local-folder version
(`GAME_FILM_DATA`, default `~/game-film-data`). Keys never contain names. Later, an S3 version plus a local
cache on the worker gives remote processing without touching the steps.

## Video API

**Own database** `soccer_video` on the same Postgres server _(call: separate migrations, and no
cross-service joins)_.

| Entity          | Holds                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------- |
| `Video`         | stats game id, team id, owner, files, duration, size, upload state                       |
| `Venue`         | name, field sizes, satellite marks, line colours                                         |
| `GameSettings`  | the settings document and its schema version                                             |
| `Run`           | video, settings copy, manifest copy, state, start and end                                |
| `StepRun`       | step id, state, progress, lease, tries, cache key, outputs, timings, measurements, error |
| `Question`      | step run, kind, pictures, proposed answer, answer, who answered                          |
| `TrackedPlayer` | run, side, shirt number, team member id (nullable), visible time, confidence             |
| `Clip`          | run, label, start, length                                                                |

**GraphQL:** queries for a game's videos and one run; mutations to create an upload, start, cancel or
re-run from a step, answer a question, and manage clips and venues; one subscription, `runUpdated(runId)`,
sent at most once a second per run. NOTIFY messages carry only the run id, because Postgres caps them at
8,000 bytes. Subscribers re-read the run.

**HTTP:** resumable uploads using the tus protocol (`@tus/server`), video playback with byte ranges, and
tracking data in 30-second windows. Browsers can't add a sign-in header to a `<video>` tag, so media links
carry a short-lived signature issued through GraphQL.

### Access and privacy

- A tracked player links to a team member only when that shirt number is unique on the roster.
- Every video query, subscription, media link and upload requires an owner, manager or coach role on the
  video's team. The video API asks the stats API with the caller's own token, and caches the answer for a minute. If `stats` has no
  query for the caller's own role on a team, milestone 2 adds one.
- Subscriptions authenticate through connection parameters. The gateway must pass them on.
- Logs contain ids, never names. Film queries are excluded from the UI's on-device offline cache.
- Deleting a video deletes its files, runs, crops and tracked players.
- A pre-commit check blocks media files, parquet files and rosters. When a local roster exists, it also
  blocks staged text containing its names, without printing them.

## User experience

A **Film** tab on the game page, loaded only when opened so the sideline tracker stays small. It is hidden
when the feature is off or the viewer lacks access. Uploading and field marking are designed for a laptop;
the pipeline and viewer also work on a phone.

**Pipeline**

```
 vs Yaks · Jan 2                                    Running · 21 min so far
 ┌────────┐   ┌──────────┐   ┌────────┐   ┌──────────────┐
 │ Video ✓│──►│Panorama ✓│──►│Field ✓ │──►│Camera ▓▓▓░ 71%│──┐
 └────────┘   └──────────┘   └────────┘   └──────────────┘  │   ┌────────┐
      │       ┌──────────┐   ┌──────────────────────────┐   ├──►│Tracks …│──► Viewer
      └──────►│People  ✓ │──►│ Teams  ⚠ needs you       │───┘   └────────┘
              └──────────┘   └──────────────────────────┘
 ──────────────────────────────────────────────────────────────────────────
 Teams · We found 5 shirt colours. Who is who?
 [amber ▣▣▣ Our players ▾] [navy ▣▣▣ Their players ▾] [green ▣▣ Referee ▾] …
```

- Selecting a step opens what it does, its progress or duration, its error, and a preview picture: the
  panorama, a frame with boxes, the colour groups, a sheet of read numbers, or a slice of the field map.
- A failed step shows a plain message, the technical detail behind a toggle, and **Try again**.
- Time remaining appears only once earlier runs of that step on this worker give a basis for it.
- With no worker online, the page says "Waiting for a processing machine", not "running".
- On a phone the steps stack in a list.

**Viewer**

Video beside a top-down map, scrubbed together, with rings, numbers and the ball. Goal and moment clips are
buttons. Numbers show only where they were read, or briefly between two matching reads, as in the spike.
Game events recorded in soccer-stats appear as markers when the clock offset is known.

## Milestones

Each ends with something that can be shown. Each gets its own implementation plan.

1. **One pipeline for any game.** Python moves into garage, the Nx setup, settings, colour groups, the single
   camera tracker, step caching, the CLI. No UI. This has the most technical risk, so it goes first.
2. **Queue and worker.** Video API, database, uploads, worker loop, federation and gateway.
3. **Pipeline screen.** Upload, live pipeline, questions (teams, halftime, field, venue).
4. **Viewer.** Tracking viewer, clips, event markers. **The full demo works here.**
   Designed anew as Replay in `2027-01-01-film-replay-design.md`; its part 1, Watch, is built.
5. **Coach corrections and clip export.** Port the tagging, confirm-grid and appearance-training tools, and
   export clips. Telestration follows the 2026-12-14 design.
6. **Goal detection.** See below. Needs its own design before it is built.

Until milestone 4 lands, the spike's local pages keep working as the fallback demo.

### Requested features (added 2026-12-24 at the coach's request)

- **Offside line (milestone 4).** A line on the map and the film, level with the second-last defender or the
  ball, dashed when the camera can't see enough to be sure. A prototype exists outside this repository. Later:
  freeze it at the moment a pass is played.
- **Download the video with the minimap burned in (milestone 5).** One video file, for a clip or the whole game,
  that plays anywhere without the viewer.

### Goal detection (milestone 6, added 2026-12-23 at the coach's request)

Goals are judged from the tracked ball **and what happens next**. The on-screen scoreboard and goals recorded
in the app are extra evidence only. Detection must work when both are missing.

1. **Candidate:** the ball crosses the goal line between the posts, or heads there and disappears.
2. **What happens next:** a restart from the centre spot with both teams in their own halves means a goal. A free
   kick to the defending team near the goal means offside or a foul. A goal kick, corner or open play means no goal.
3. **Extra evidence, when present:** a scoreboard change or an app-recorded goal raises confidence.
4. **Unclear or conflicting evidence** is shown to the coach to decide, never settled silently.

Known limits: the ball has a position only about 73% of the time (game A), and one camera can't measure its
height, so a shot just over the bar can look like a goal. The restart is therefore the strongest signal.
The ball step keeps every raw candidate, including behind the goal line, so this can be built without
processing the video again.

## Testing and acceptance

**Baselines come first.** Before any rework, milestone 1 records the spike's results for games A and B
with one scoring command, stored outside the repo.

- **Same quality:** on both games, the new pipeline is no worse than the baseline by more than 10% (relative)
  on player jumps over 9 m/s, time-weighted track length, ball presence, ball jumps, and share of time with a
  number shown. Team and number correctness is scored on hand-checked samples and must not be lower.
- **No game-specific code:** a check searches the Python projects for paths of one machine and, where a private
  list of them exists, for the known team and venue names. Both games run from the same command with
  different settings files.
- **A new game:** game C, which has never been tuned for, runs end to end through settings and
  questions alone. Its results are reported as measured, with no preset pass mark.
- **Speed:** Game A's step times are recorded each run. The known fast steps (camera about 16 min, colours
  about 2 min, numbers about 3 min) must not get more than 20% slower.
- **Queue:** tests cover claims by two workers at once, lease expiry, late reports, cancel, and worker restart
  mid-step.
- **Federation:** a test subscribes through the gateway and receives a run update and an existing stats live
  update. The stats API's current tests pass unchanged.
- **Access:** tests show that a signed-in non-member can't read a video through queries, `_entities`,
  subscriptions, media links or uploads.
- **UI:** component tests per step state, plus one end-to-end test with a fake worker that needs no GPU.

## Risks

| Risk                                                                               | Response                                                                                                 |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Colour groups separate officials and keepers less well than the hand-written rules | Compare against the baseline early in milestone 1. The coach can split a group                           |
| The line tracker relies on this venue's paint in ways we haven't noticed           | The run of game C is meant to expose this. Budget time for it                                            |
| Live updates or sign-in don't pass cleanly through the gateway                     | Spike this first in milestone 2. Fallback: Cosmo Router, or the UI subscribing to the video API directly |
| Changing the stats API to federation affects production                            | Ship that change alone, with existing tests, before anything depends on it                               |
| Lens distortion still puts near-side players 1–2 m off                             | Known and unchanged by this work                                                                         |

## Left to the builder

- How to break each milestone into tasks

- Graph drawing: hand-built SVG or a library
- Tracking window file format, and preview image sizes
- Colour space and grouping method, within the scoring above
- How the settings JSON Schema reaches TypeScript
- Exact visual styling, following the existing soccer-stats UI
