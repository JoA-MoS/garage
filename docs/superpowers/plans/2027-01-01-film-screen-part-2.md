# Film Screens, Part 2: Saved Fields, Pictures and Time Left — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coach measures a field once, on a satellite photo inside the app, and then picks it by name; each pipeline step shows a picture of what it made, and a running step says how long it still needs.

**Architecture:** The worker draws pictures of a finished result, beside its outputs and never among them, so no cached result is lost. The video API stores saved fields per team and works out the expected time from earlier runs. The page measures with Leaflet over Esri's imagery; all the arithmetic is in plain functions without a map.

**Tech Stack:** As in part 1, plus Leaflet (BSD-2), OpenCV and pandas, which the worker has.

**Spec:** [2026-12-31-film-screen-design.md](../specs/2026-12-31-film-screen-design.md), part 2 of its "Order of work"

## Where this plan differs from the spec

Each is the author's call. Challenge any of them.

1. **A saved field holds no coordinates.** Nothing needs them after measuring, and they tell where children play. The name says which field it is.
2. **No `Video.duration`.** Only the time left would use it, and the API already has the film's length: the `frames` that `prepare` measured, at 30 a second.
3. **The worker reports a step after its pictures are drawn**, so the next step starts a few seconds later. In return a picture never appears late or for the wrong result. Drawing gets at most 30 s, then the step is reported without.
4. **A game that is already finished gets its pictures on its next run.** Each step is then reused, which takes seconds. The page gets a button for it.
5. **Time left is for one step, not for the whole run.** The run also waits for the coach, which nobody can predict.

## Global Constraints

- Everything under "Global Constraints" in [part 1's plan](2026-12-31-film-screen-part-1.md) still holds. Above all: the repo is public; no step's `outputs` or `version` changes; film stays out of the live app.
- Coordinates are never sent to our APIs, logged, stored, or put in an address of the app. Tests use made-up places, such as `12.3456, 65.4321`.
- Map tiles are never stored or passed on. "Powered by Esri" and the imagery's credit line stay visible on the map.
- No test sends a request to Esri. The key is `VITE_ESRI_KEY` in the git-ignored `ui/.env.local`; never print that file.
- Everything works without the key, by typing the size.
- Pictures show children: only under the video's folder, only by signed link, gone when the film is deleted.
- Sizes are kept in metres, unrounded, and shown in metres and yards (1 yd = 0.9144 m) with one decimal.
- Buttons, dropdowns and boxes are at least 44 px high.

## Review Focus

1. **The coach clicks a point on the wrong line, or both points in nearly the same spot.** They can move or take back any point, and two points under 5 m apart give no size. (Task 5)
2. **The size of a saved field is changed after games used it.** Those games keep the size they had. (Tasks 3, 4)
3. **A picture can't be drawn:** the disk is full, or a step found nothing. The step is still done, with a warning. (Task 1)
4. **Esri refuses the key or can't be reached.** The page says so and offers typing, instead of showing a grey map. (Task 5)
5. **Two coaches save a field under the same name.** The second is told the name is taken, and keeps what they measured. (Tasks 3, 4)

## File Structure

```
libs/soccer-stats/film-vision/src/film_vision/
  result_pictures.py            drawing: frames in a row, boxes, a field map, a sheet of shirts
apps/soccer-stats/video-worker/src/video_worker/
  pictures.py                   which pictures each step gets; making, keeping and reusing them
  serve.py  api.py              draw before reporting; report the names
apps/soccer-stats/video-api/src/
  entities/venue.entity.ts      a saved field
  venues/                       module, resolver, service, types
  runs/expected-time.ts         seconds a step should take, from earlier runs
  database/migrations/          step_runs.pictures, venues
apps/soccer-stats/ui/src/app/film/
  fields/field-choice.tsx       pick, change, delete or add a field
  fields/measure.ts             coordinates to metres; size and warnings. No map, no React
  fields/measure-field.tsx      the steps of measuring, beside the map
  fields/satellite-map.tsx      Leaflet, and nothing else
  run/time-left.ts              the words for it
```

---

### Task 1: The worker draws what each step made

**Files:**

- Create: `film_vision/result_pictures.py`, `video_worker/pictures.py`
- Modify: `video_worker/serve.py`, `video_worker/api.py`
- Modify: `video-api/src/worker/worker.types.ts`, `video-api/src/runs/{queue.service,runs.resolver}.ts`, `video-api/src/entities/step-run.entity.ts`, `video-api/src/storage/film-files.ts` (it gives out `<step>/pictures/<file>` too); a migration
- Test: `test_result_pictures.py`, `test_pictures.py`, `test_serve.py`; `queue.spec.ts`, `runs.spec.ts`, `media.spec.ts`

**Interfaces:**

- Produces in `result_pictures.py`, all BGR arrays:
  - `frames_at(video: Path, frames: list[int], width: int = 960) -> list[np.ndarray]`
  - `draw_boxes(frame: np.ndarray, boxes: pd.DataFrame, colours: dict[str, tuple[int, int, int]], scale: float) -> np.ndarray`, coloured by the column `side`
  - `draw_map(field: Field, paths: list[tuple[np.ndarray, tuple[int, int, int], str]], width: int = 960) -> np.ndarray`; each path is (n, 2) field metres with a colour and a label; NaN breaks the line
  - `draw_shirts(shirts: list[tuple[str, np.ndarray]], columns: int = 8) -> np.ndarray`
- Produces in `pictures.py`: `draw(step: Step, record: Record, storage: Storage, settings: GameSettings, folder: Path) -> tuple[list[str], str | None]`, the names such as `pictures/1.jpg` and a warning or None. It never raises an `Exception`.
- Produces in GraphQL: `StepResult.pictures: [String!]! = []`, kept as `step_runs.pictures text[] DEFAULT '{}'`. `RunStep.pictures` gives the declared ones first, then these.

What each step shows. Times are fixed by the film and the result, so the same result gives the same pictures.

| Step                          | Pictures                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| `prepare`                     | 6 frames, at (i + ½) / 6 of the film                                                              |
| `people`                      | 3 of those frames (i = 1, 3, 5) with every box                                                    |
| `ball`                        | the 3 frames with the surest candidates, at least 60 s apart, with the candidates                 |
| `teams`                       | the 3 `people` frames, coloured by `role`                                                         |
| `halves`                      | the same, by the role after this step                                                             |
| `camera`                      | the 3 `people` frames with the field's touchlines, goal lines and halfway line                    |
| `read_numbers`                | up to 24 shirts whose number `clear_numbers` accepts, one per track, with the number              |
| `score_numbers`               | up to 24 shirts with an accepted `num`, one per side and number, the surest, with side and number |
| `tracks`                      | a map of the whole minute with the most boxes not `lost`, one line per `track_id`, by side        |
| `ball_path`                   | a map of the ball in the whole minute with the most rows whose `src` is `det`                     |
| `panorama`, `field`, `groups` | none drawn: they have their own                                                                   |
| `colours`, `viewer`           | none: the groups show the colours, and the spec gives the viewer none                             |

- [ ] **Step 1: Write the failing drawing tests** on made-up frames and tables: a box is drawn where the table says, at the scaled size; (0, 0) of the map is its middle, +X is right and +Y is up; a gap of NaN draws no line across it; an empty table gives a picture without marks; labels never leave the picture.
- [ ] **Step 2: Write the failing tests of `draw`:**
  - Each step of `STEPS` is either in its table or in a list of steps without pictures. A new step in neither fails the test.
  - The pictures are under `<step>/pictures/`, with `made.json` holding the result's `key` and `PICTURES_VERSION`. With both unchanged, nothing is drawn again. If a picture is missing, all are made anew.
  - `done.json` and every output are byte for byte as before.
  - When drawing raises, or takes over `DRAW_S = 30`, the names are empty and the warning is "No picture could be made of this result." The details go to the log by type only.
  - A frame past the film's end, a film under a minute, and a table without rows all give a result, not an error.
- [ ] **Step 3: Write the failing worker tests:** a finished step and a reused one are both drawn before the report; heartbeats go on meanwhile; a run cancelled during drawing gives the step back; the warning is in the report and not in `done.json`; the next step on the other resource starts meanwhile.
- [ ] **Step 4: Write the failing API tests:** names other than `pictures/<number>.jpg` are refused with `BAD_USER_INPUT`; a worker that sends none still works; the links open the files with a signature and not without; they are given for `DONE` and `REUSED` only, and never for another team's coach.
- [ ] **Step 5: Run** `pnpm nx run-many -t test -p soccer-stats-film-vision,soccer-stats-video-worker,soccer-stats-video-api`. Expected: FAIL in the new tests only.
- [ ] **Step 6: Implement.** Drawing runs in a thread of the step's own, started once `publish` has stored the result; the worker's calling thread goes on with heartbeats. Drawing reads finished files only, so a thread that overruns is left behind, and what it still writes goes to its private folder and is thrown away. Export the schema, compose, run codegen.
- [ ] **Step 7: Run again.** Expected: PASS. Then time `draw` for every step on a finished game on the laptop, into a folder outside `~/game-film-data`, and look at each picture. Expected: under 10 s a step.
- [ ] **Step 8: Commit** `feat(soccer-stats): show a picture of what each film step made`

### Task 2: How long a step still needs

**Files:**

- Create: `video-api/src/runs/expected-time.ts`, `ui/src/app/film/run/time-left.ts`
- Modify: `video-api/src/runs/{run.types,runs.resolver}.ts`, `video-api/src/videos/film-loaders.ts`; `ui/src/app/film/{film-operations.ts,run/step-panel.tsx,run/run-view.tsx}`
- Test: `runs.spec.ts`, `time-left.spec.ts`, `run-view.spec.tsx`

**Interfaces:**

- Produces in GraphQL: `RunStep.expectedSeconds: Float`, null when there is nothing to judge by.
- Produces: `timeLeft(step: Pick<FilmStep, 'state' | 'progress' | 'expectedSeconds'>): string | null`.

- [ ] **Step 1: Write the failing API tests:**
  - It is the median, over the last 3 times this step was `DONE` with the same step version, of seconds per minute of film, times this film's minutes. Film minutes are `measurements.frames` of that run's `prepare` / 30 / 60.
  - `REUSED`, `FAILED` and `CANCELLED` steps never count. Nor does a step whose run has no `frames`.
  - It is null for a step with no such run, and until this run's `prepare` has ended.
  - A list of runs asks the database once, not once for each step.
- [ ] **Step 2: Write the failing text tests:**
  - Running with progress: what is left of `expectedSeconds` by the share done, as "about 5 min left"; under 60 s "less than a minute left"; whole minutes, rounded up.
  - Running without a known total: "usually about 5 min".
  - Any other state, or null: no text. Never "0 min left".
- [ ] **Step 3: Run** `pnpm nx run-many -t test -p soccer-stats-video-api,soccer-stats-ui`. Expected: FAIL. **Implement, and run again.** Expected: PASS.
- [ ] **Step 4: Show it** beside the state in the step's panel, and in its box of the pipeline.
- [ ] **Step 5: Commit** `feat(soccer-stats): say how long a film step still needs`

### Task 3: Keep a team's fields

**Files:**

- Create: `video-api/src/entities/venue.entity.ts`, `video-api/src/venues/{venues.module,venues.resolver,venues.service,venue.types,venue-error}.ts`; a migration
- Test: `video-api/tests/venues.spec.ts`

**Interfaces:**

- Consumes: `FilmAccess.assertTeam(context, teamId)`; the `FieldSettings` definition in `settings.schema.json`.
- Produces in GraphQL:

```graphql
type Venue {
  id: ID!
  teamId: ID!
  name: String!
  lengthM: Float!
  widthM: Float!
  boxes: JSON
  snapLines: [String!]!
}
input VenueInput {
  name: String!
  lengthM: Float!
  widthM: Float!
  boxes: JSON
  snapLines: [String!]!
}
type Query {
  venues(teamId: ID!): [Venue!]!
}
type Mutation {
  saveVenue(teamId: ID!, venue: VenueInput!, id: ID): Venue! # with id: changes that one
  deleteVenue(id: ID!): Boolean!
}
```

- Errors: `VENUE_NAME_TAKEN`; `BAD_USER_INPUT`, which never quotes the name.

- [ ] **Step 1: Write the failing tests:**
  - Staff of the team can list, save, change and delete. Another team's coach, a guest coach and a player get `FORBIDDEN`, for an `id` of another team too, whatever `teamId` they send.
  - Names are trimmed, 1–80 characters, and unique per team regardless of case, also when two are saved at once. Another team can use the same name.
  - Sizes obey the settings: length 40–120 m, width 25–80 m, length over width, all six boxes or none, known lines only.
  - The list is sorted by name.
  - Changing or deleting a venue leaves the settings of every video as they were.
  - No log line holds a name.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-video-api`. Expected: FAIL. **Implement, and run again.** Expected: PASS. Uniqueness is an index on `("teamId", lower("name"))`, whose violation becomes `VENUE_NAME_TAKEN`. Export the schema, compose, run codegen.
- [ ] **Step 3: Commit** `feat(soccer-stats): keep the fields of a team`

### Task 4: Pick a field by name

**Files:**

- Create: `ui/src/app/film/fields/field-choice.tsx`
- Modify: `ui/src/app/film/questions/{field-form,field-sizes}.tsx`, `film-operations.ts`, `film-errors.ts`
- Test: `field-choice.spec.tsx`, `field-form.spec.tsx`

**Interfaces:**

- Consumes: `venues`, `saveVenue`, `deleteVenue`; `beginSizes`, `readSizes`, `SizeInputs`.
- Produces: `FieldChoice({ teamId, players, value, onChange })`, where `value` is `{ sizes: SizesSoFar; lines: string[] }`. `FieldAnswer` stays as it is, so the worker notices no difference.

- [ ] **Step 1: Write the failing tests:**
  - "Which field was this game on?" lists the saved fields, each with its size in metres and yards and **Use this field**. Then **Measure a new field**, only with a key, and **Type the size instead**.
  - Using one fills in its size, boxes and lines, and shows its name with **Choose another field**. Marked points stay as they are.
  - If the settings already have a size, as when the question comes back, that size shows first, under its name when a saved field has the same numbers.
  - After typing or measuring, **Save this field for next time** asks for a name. It is optional: marking goes on without it.
  - `VENUE_NAME_TAKEN` says "You already have a field with that name." and keeps everything entered.
  - Each saved field can be renamed and deleted. Deleting asks once more and says that earlier games keep their size.
  - If the list can't be loaded, typing still works.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL. **Implement, and run again.** Expected: PASS.
- [ ] **Step 3: Commit** `feat(soccer-stats): pick a saved field by name`

### Task 5: Measure a field on the satellite photo

**Files:**

- Create: `ui/src/app/film/fields/{measure.ts,measure-field.tsx,satellite-map.tsx}`
- Modify: `ui/src/app/services/environment.ts` (`esriKey`), `ui/tests/production-build.spec.ts`, `package.json`
- Test: `measure.spec.ts`, `measure-field.spec.tsx`

**Interfaces:**

- Produces in `measure.ts`:

```ts
interface Place {
  lat: number;
  lng: number;
}
type LineName = 'goal_a' | 'goal_b' | 'near' | 'far';
type Clicks = Partial<Record<LineName, Place[]>> & { spot?: Place }; // two places a line
function readPlace(text: string): Place | null;
function measure(clicks: Clicks): { length_m: number | null; width_m: number | null; problems: string[] };
function unusualSize(length_m: number, width_m: number, players: number): string | null;
```

- Produces: `SatelliteMap({ esriKey, centre, points, onClick, onMove, onProblem })`. Only this file imports Leaflet, and it is loaded when measuring begins.

The arithmetic, which the tests pin:

- Places become metres east and north of the mean place, by the WGS84 ellipsoid's radii of curvature at that latitude. A sphere would be wrong by up to 0.5%.
- The distance between opposite lines is the mean of the four distances from each clicked point to the other line, extended. Length is between the goal lines, width between the touchlines.
- With the centre spot in place of the far touchline, width is twice its distance to the near one.

- [ ] **Step 1: Write the failing arithmetic tests:**
  - A made-up 73.0 × 48.2 m field, its corners placed by Vincenty's formula in the test, comes back within 0.1% at latitudes 0, ±35, ±47.5 and 60, turned by 0, 30, 90 and 135°. So does it with the centre spot.
  - Opposite lines over 3° from parallel give "The two goal lines are not parallel. Check their points." (or touchlines). Lines over 3° from square give "The corners are not square. Check the points." Each gives the size all the same.
  - Two points under 5 m apart on a line give no size and "Click two points far apart on each line."
  - `readPlace` takes `12.3456, 65.4321`, spaces or a comma between, and refuses latitudes over 85, longitudes over 180 and words.
  - `unusualSize` speaks outside 50–60 × 27–41 m for 7 players a side, 64–73.2 × 41–50.3 m for 9 and 91–120 × 46–80 m for 11, each with 3 m to spare. For any other number it says nothing.
- [ ] **Step 2: Write the failing screen tests**, with a fake map:
  - Coordinates and **Go** move the map; text it can't read says "Paste coordinates such as 12.3456, 65.4321."
  - It asks for one line at a time: one goal line, the other goal line, the near touchline, the far touchline. Each shows ✓ with a word when it has two points. Any line can be chosen again, points can be dragged, and **Undo** takes back the last change.
  - **It's hidden: use the centre spot** asks for one point instead, and can be taken back.
  - The size shows as soon as it can, in metres and yards, with any warning. Warnings never stop **Use this size**; a size the settings would refuse does, and says why.
  - When tiles fail, whether refused or unreachable, it says "The satellite photo can't be loaded. You can type the size instead." with a button for that.
  - By keyboard: the arrows move the map, Enter places a point at its middle.
- [ ] **Step 3: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL. **Implement, and run again.** Expected: PASS. The tiles are `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=…`; the credit line is the service's own `copyrightText`, after "Powered by Esri".
- [ ] **Step 4: Extend the build test:** `leaflet` and `ibasemaps-api` are not in the live build, and not in the first chunk of a build with film. Put an import of Leaflet into `film-page.tsx` to see it fail, and take it out.
- [ ] **Step 5: Commit** `feat(soccer-stats): measure a field on a satellite photo`

### Task 6: The whole way, and a real field

**Files:**

- Modify: `gateway/tests/film-page.browser.ts`, `gateway/tests/support/fake-worker.ts`, `ui/tests/film-page/*`, `ui/src/app/film/run/run-view.tsx`, `apps/soccer-stats/CLAUDE.md`, `ui/CLAUDE.md`, the spec's status line

- [ ] **Step 1: Write the failing test, then the button:** a finished run whose steps have no drawn pictures offers **Make the missing pictures**, which starts a run. No other finished run has it.
- [ ] **Step 2: Extend the browser test.** Every request to another host is caught; tiles get a drawn picture, and any other fails the test. The coach goes to made-up coordinates, clicks a field of known size, gets it within 1%, saves it, and marks the points. A second game picks it by name. The fake worker reports a picture and progress; both show, with a time left in the second run. Every control is at least 44 px high.
- [ ] **Step 3: Run** `pnpm nx test-page soccer-stats-gateway`. Expected: PASS, three times in a row.
- [ ] **Step 4: Write the docs:** the key, how to limit it to imagery and to this app's local address, and that everything works without it.
- [ ] **Step 5: Run** `pnpm nx affected -t lint test build --base=origin/main` **and** `pnpm nx run soccer-stats-film-checks:check-commits`. Expected: PASS.
- [ ] **Step 6: Commit** `test(soccer-stats): measure and reuse a field in the browser`
- [ ] **Step 7: With the coach.** They make the free Esri account, read its current terms, create the key and put it in `.env.local` themselves. Then they measure a real field whose size is known, and press **Make the missing pictures** on their finished game. Expected: within 1 m of the known size. Note what was unclear, with numbers only.
- [ ] **Step 8: Ask the coach** before pushing and opening the pull request, and again before merging: a merge redeploys the live app.

## After this part

Milestone 4, the player, gets its own design and plan. Left for later, as it is not in the spec: letting a changed split of the kits go ahead of the camera step, which the first real game waited for.

## Coverage of the spec (part 2)

| Spec                                                         | Task |
| ------------------------------------------------------------ | ---- |
| Pictures after a step, apart from its outputs; only warnings | 1    |
| Time left, never from a reused step                          | 2    |
| `Venue`, staff only, unique names, copied into a game        | 3, 4 |
| Pick, add, save, type instead                                | 4    |
| Two points a line, centre spot, warnings, within 0.1%        | 5    |
| Esri's credit, key, no tiles kept, no game data sent         | 5    |
| Live app holds no Leaflet                                    | 5    |
| Browser test without Esri; docs; real field                  | 6    |
