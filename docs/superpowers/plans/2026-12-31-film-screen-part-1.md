# Film Screens, Part 1: Film From Start to Finish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coach uploads a game's film in the app, watches the pipeline live, answers its questions, and reaches a finished run without a terminal beyond the two start commands.

**Architecture:** A page of its own at `/games/:gameId/film`, in `ui/src/app/film/`, loaded only when opened and only with `VITE_FILM=true`. It has its own Apollo cache on the app's existing connection. The video API gains a few fields and one mutation; the worker says which of its outputs are pictures.

**Tech Stack:** React 18, React Router, Apollo Client 4, Tailwind, Vitest, `tus-js-client` (MIT), NestJS 11, TypeORM, Python 3.12, Playwright.

**Spec:** [2026-12-31-film-screen-design.md](../specs/2026-12-31-film-screen-design.md), part 1 of its "Order of work"

## Where this plan differs from the spec

Each is the author's call. Challenge any of them.

1. **Film has its own Apollo cache** instead of being filtered out of the saved one. What is never in the saved cache can't leak into it, and it is gone when the page closes.
2. **Asking again keeps the splits of the kits.** Only the names are taken out, so the coach sees the same groups with their earlier names.
3. **The browser test does not run in CI.** It needs a browser there, and CI has no steps for single projects. It runs on the laptop before each pull request. Component tests run in CI.
4. **"Reconnecting" is judged by silence.** The API sends a run at least every 30 s, so 75 s without one means that the connection is lost. The shared connection code stays as it is.
5. **Box sizes can be typed in already in this part**, for formats other than 9v9, because the field's question needs them.

## Global Constraints

- The garage repo is **public**. No roster, footage, name, team, venue, place or game date in code, tests, fixtures, logs or commit messages. Run `python3 tools/film-checks/check_private.py --staged` before every commit.
- Film stays off unless `VITE_FILM=true`, and a production build with it is refused. The production build holds no film code.
- `game.page.tsx` gets the Film link and nothing else. Operations that use film live under a folder named `film`.
- Only owners, managers and coaches of the video's team see film. The video API decides; the page only hides what would be refused.
- No step's `outputs` or `version` changes: that would throw away over an hour of finished work per game.
- The page names no pipeline step, except for the three kinds of questions (`field_marks`, `name_groups`, `halves`) and the steps that ask them (`field`, `groups`, `halves`).
- Progress and states come from the API only. Nothing is shown as saved, uploaded or answered before the server has said so.
- Every state has a sign and a word, never colour alone. Everything can be reached by keyboard.
- Signed links and file names are never logged. File names are not stored on the device either: they can hold names.
- Every task, Python included, runs through Nx (`pnpm nx …`). After a schema change: `pnpm nx schema:export soccer-stats-video-api`, `pnpm nx compose soccer-stats-gateway`, `pnpm nx codegen soccer-stats-graphql-codegen`, and commit the results.
- Tests never use the developer's database or `~/game-film-data`. Never touch the `soccer-stats-db` container.
- Conventional commits. Check `git status` after each: the hook's `lint --fix` can change unrelated files.

## Review Focus

1. **A live update arrives every second, each with newly signed links.** Pictures must not flicker, and the film beside the halves question must not start again. (Tasks 1, 5, 6)
2. **A live update arrives while the coach is half-way through marking the field.** No point is lost or moved. (Task 7)
3. **The coach picks the wrong file to continue an upload.** It is refused by size and time of change, before a byte is sent. (Task 4)
4. **The laptop sleeps for hours during an upload.** It goes on by itself, or says that the 24 hours are over and offers to start again. (Task 4)
5. **The same question is open on the phone and the laptop.** The second answer shows that it was already answered, not an error. (Task 6)

## File Structure

```
apps/soccer-stats/video-worker/src/video_worker/
  steps.py  pipeline.py  questions.py      which outputs are pictures; halves as numbers; plain messages
apps/soccer-stats/video-api/src/
  media/signed-links.ts                    links that stay the same for an hour
  runs/                                    pictures, measurements, askAgain, Question.previous
  videos/                                  Video.createdAt, Video.film
  database/migrations/                     runs.replaced
apps/soccer-stats/ui/src/app/film/
  film-link.tsx                            the link on the game page; loaded apart
  film-route.tsx                           route, own Apollo client, signed-in user
  film-page.tsx                            a game's videos, and which one is open
  film-operations.ts                       all queries, mutations, the subscription, fragments
  film-errors.ts                           the API's codes in plain words
  upload/upload-store.ts                   uploads that outlive the page; what is kept on the device
  upload/upload-panel.tsx                  choosing, ordering, progress
  run/use-run.ts                           a run, live; whether the connection is lost
  run/graph-layout.ts                      columns and lines from `needs`
  run/run-graph.tsx  run/step-panel.tsx    the picture of the pipeline; one step
  questions/question-form.tsx              picks the form by kind
  questions/{halves,kits,field}-form.tsx
  questions/field-view.ts                  zoom and drag, as pure functions
  questions/change-answer.tsx
apps/soccer-stats/ui/tests/
  production-build.spec.ts                 no film in the live app
  film-page/{index.html,main.tsx}          the page without the sign-in service, for the browser test
apps/soccer-stats/gateway/tests/film-page.browser.ts
```

---

### Task 1: What the page needs to read

**Files:**

- Modify: `video-worker/src/video_worker/{steps,pipeline,questions}.py`, `video-api/src/entities/worker.entity.ts`, `video-api/src/runs/{input-validation,run.types,runs.resolver}.ts`, `video-api/src/videos/{video.types,videos.resolver}.ts`, `video-api/src/media/signed-links.ts`, the committed schemas and generated types
- Test: `video-worker/tests/{test_steps,test_pipeline,test_team_steps}.py`, `video-api/tests/{runs,videos,signed-links,queue}.spec.ts`

**Interfaces:**

- Produces (Python): `Step.pictures: tuple[str, ...] = ()`, file names out of `outputs`; in the manifest as `"pictures"`.
- Produces (GraphQL): `RunStep.pictures: [String!]!`, `RunStep.measurements: JSON`, `Video.createdAt: DateTime!`, `Video.film: String`.
- Produces: measurements of the halves step: `halftime_s` (left out if there is none), `us_defends_left` (1 or 0).

- [ ] **Step 1: Write the failing worker tests:**
  - `test_manifest_lists_pictures`: `panorama` has `["panorama.jpg"]`, `field` `["check.jpg"]`, `groups` `["groups.jpg"]`, every other step `[]`.
  - `test_pictures_are_outputs`: for every step, `set(step.pictures) <= set(step.outputs)`.
  - `test_outputs_and_versions_are_unchanged`: a literal table of each step's `(outputs, version)` as they are now.
  - `test_halves_are_measured`: half-time at 1900 s, defending left first, gives `measurements["halftime_s"] == 1900` and `["us_defends_left"] == 1`; one half only leaves out `halftime_s`.
  - `test_messages_name_no_command`: no message of `questions.py` or `pipeline.py` contains `film answer` or a backtick.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-video-worker`. Expected: FAIL.
- [ ] **Step 3: Implement.** The halves message becomes "Say when half-time was and which end we defended first". Its example, `film answer SETTINGS halves 34:30 left`, moves to the help text of `film answer` and the worker's README.
- [ ] **Step 4: Write the failing API tests:**
  - `a finished step links to its pictures`: with the manifest's `pictures: ['sheet.jpg', 'gone.jpg']` and outputs `[{ name: 'sheet.jpg', size: 3 }]`, `pictures` has one link, for `<step>/sheet.jpg`. A `RUNNING` or `FAILED` step gives `[]`.
  - `a manifest without pictures still counts`: a run stored before this change gives `[]`; `registerWorker` accepts both. A picture that isn't a plain file name is refused with `BAD_USER_INPUT`, by the rule of `isPicture`.
  - `a link stays the same for an hour`: two calls of `mediaLink` within one clock hour are equal; each works for at least 4 and at most 5 hours.
  - `Video.film is null until the film is prepared`, then a link to `prepare/video.mp4`.
  - `another team's coach gets none of these`, by query, by `_entities` and by subscription.
- [ ] **Step 5: Run** `pnpm nx test soccer-stats-video-api`. Expected: FAIL.
- [ ] **Step 6: Implement.** Round the expiry of `mediaLink` up to the next full hour after 4 hours. Upload links do not change.
- [ ] **Step 7: Export, compose and generate, then run** `pnpm nx run-many -t lint test -p soccer-stats-video-worker soccer-stats-video-api soccer-stats-gateway soccer-stats-ui`. Expected: PASS.
- [ ] **Step 8: Commit** `feat(soccer-stats): give the film page pictures, dates and the joined film`

### Task 2: Ask a question again

**Files:**

- Create: `video-api/src/database/migrations/<timestamp>-AskAgain.ts`
- Modify: `video-api/src/entities/run.entity.ts`, `video-api/src/runs/{runs.service,runs.resolver,run.types}.ts`, `video-api/src/videos/film-loaders.ts`
- Test: `video-api/tests/{runs,database}.spec.ts`

**Interfaces:**

- Produces: `askAgain(runId: ID!, stepId: ID!): Run!`, a new run from that step, whose answer was taken out of the settings.
- Produces: `Question.previous: JSON`, the answer as it was before: the section `field`, or `{ groups, groups_proposal }`; null if nothing was taken out.
- Produces: `Run.replaced: { stepId: 'field' | 'groups'; value: Record<string, unknown> } | null` (column `jsonb`), where `value` is what `previous` gives.

What is taken out: for `field`, `marks` becomes `{}` and `marks_panorama` `null`, while the sizes and lines stay; for `groups`, `groups` becomes `[]`, while `group_splits` and `groups_proposal` stay.

- [ ] **Step 1: Write the failing tests:**
  - `askAgain takes out the answer and keeps the rest`: the two cases above; every other section is equal before and after, and the new run has `force: [stepId]`. The worker then asks again, because names or marks are missing.
  - `the question offers the earlier answer`: its `previous` equals the old `field` section, or the old `groups` with their `groups_proposal`.
  - `the earlier answer survives a cancelled run`: ask again, cancel, ask again: `previous` still holds the first answer, from the latest earlier run of the video with `replaced` for this step.
  - `askAgain is refused`: another step gives `BAD_USER_INPUT`; an unfinished run `RUN_IN_PROGRESS`; another team's coach `FORBIDDEN`. The settings are unchanged each time.
  - `a stats API that is down changes nothing`: the error comes back and the settings keep the answer.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-video-api`. Expected: FAIL.
- [ ] **Step 3: Implement** in the transaction of `begin`, through `SettingsService.change`, in the lock order that `queue.service.ts` explains.
- [ ] **Step 4: Export, compose and generate; run the tests again.** Expected: PASS, also `database.spec.ts`, which compares migrations with entities.
- [ ] **Step 5: Commit** `feat(soccer-stats): let a coach change an earlier film answer`

### Task 3: The Film page and its way in

**Files:**

- Create: `ui/src/app/film/{film-link,film-route,film-page}.tsx`, `film-operations.ts`, `film-errors.ts`, `ui/tests/production-build.spec.ts`
- Modify: `ui/src/app/router/router.tsx`, `ui/src/app/pages/game.page.tsx` (the tab bar only), `ui/vite.config.ts` if Step 5 needs it
- Test: `ui/src/app/film/{film-link,film-page,film-errors}.spec.tsx`

**Interfaces:**

- Consumes: Task 1's fields.
- Produces: `FilmPage({ gameId, userId }: { gameId: string; userId: string })`, which needs an Apollo client and a router around it, and no sign-in service.
- Produces: `createFilmClient(): ApolloClient`, with `apolloClient.link` and a new `InMemoryCache`, made when the route opens.
- Produces: `filmMessage(error: unknown): string`, and the fragments `FilmVideo`, `FilmRun`, `FilmStep`, `FilmQuestion`.

| Code                  | `filmMessage`                                                                 |
| --------------------- | ----------------------------------------------------------------------------- |
| `NOT_ENOUGH_SPACE`    | the API's message, which says how much is needed                              |
| `VIDEO_IN_USE`        | This film is being processed. Cancel that first.                              |
| `RUN_IN_PROGRESS`     | This film is already being processed.                                         |
| `SETTINGS_CHANGED`    | Something was changed meanwhile, perhaps in another window. Look again first. |
| `QUESTION_CLOSED`     | This question was already answered.                                           |
| `FORBIDDEN`           | Only the team's owners, managers and coaches can see its film.                |
| `SERVICE_UNAVAILABLE` | The film service can't be reached. Try again in a moment.                     |
| anything else         | Something went wrong. Try again.                                              |

- [ ] **Step 1: Write the failing tests:**
  - `the link shows for staff only`: a role of `OWNER`, `MANAGER` or `COACH`, active, in one of the game's teams shows **Film**; a guest coach, an inactive member, or staff of a team not in the game see nothing. An error shows nothing.
  - `lists the videos of the game, the latest first`, by date and state; one video is open by itself, and the open one is in the address (`?video=<id>`).
  - `a game without film offers an upload`.
  - `film that can't be told is no empty list`: `videos: null` with an error shows `filmMessage` and **Try again**.
  - `deleting asks once more`: the first click sends nothing; the text says "The film and all results go for good."; `VIDEO_IN_USE` keeps the video in the list.
  - `filmMessage` by the table.
- [ ] **Step 2: Write `production-build.spec.ts`:** build with Vite's `build()` in mode `production`, `write: false`, without `VITE_FILM`. No chunk contains `askAgain`, `film/uploads` or `Upload-Offset`, in any case. To show that the search works, a development build with `VITE_FILM=true` contains each, in a chunk that is not the entry.
- [ ] **Step 3: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL.
- [ ] **Step 4: Implement.** `FilmLink` and the route are `lazy`, behind `isFilmEnabled`. Without film the address shows what an unknown address shows now. `askAgain` is among the operations already, and `tus-js-client` is installed and imported by an empty `upload-store.ts`, so that Step 2 can hold.
- [ ] **Step 5: Run again.** Expected: PASS. If film code is left in the production build, give `import.meta.env.VITE_FILM` a literal value with `define` in `vite.config.ts`, so that the dead branch is dropped.
- [ ] **Step 6: Check that `game.page.tsx` gained under 15 lines, then commit** `feat(soccer-stats): add the Film page`

### Task 4: Upload

**Files:**

- Create: `ui/src/app/film/upload/{upload-store.ts,upload-panel.tsx}`
- Test: the same names with `.spec.ts(x)`; `ui/tests/upload.spec.ts` against a real `@tus/server` on a free port

**Interfaces:**

- Produces:

```ts
type UploadState =
  | { kind: 'sending' | 'waiting'; sent: number; total: number }
  | { kind: 'arrived' }
  | { kind: 'failed'; reason: 'expired' | 'refused' | 'broken' };

interface KeptUpload {
  videoId: string;
  gameId: string;
  expiresAt: number;
  files: { size: number; lastModified: number; link: string }[];
}

uploads.start(userId: string, upload: KeptUpload, files: File[]): void;
uploads.resume(userId: string, videoId: string, files: File[]): 'resumed' | 'other-files';
uploads.kept(userId: string, gameId: string): KeptUpload[];
uploads.forget(userId: string, videoId: string): void;
uploads.subscribe(videoId: string, listener: () => void): () => void; // for useSyncExternalStore
uploads.get(videoId: string): UploadState | null;
```

`KeptUpload` is stored in `localStorage` under `film-uploads:<userId>`, and removed when the upload has arrived, expired or was deleted. `expiresAt` is the `expires` of the link. One file goes after the other.

- [ ] **Step 1: Write the failing store tests** on the real tus server:
  - `sends two files in order, and then has arrived`, byte for byte.
  - `goes on after a lost connection`: the server drops the connection at 40%, the state is `waiting`, then it continues from what the server has, and no byte is sent twice beyond the last piece.
  - `goes on after the page was closed`: a new store with the same `localStorage` and the same files sends only the rest.
  - `refuses other files`: another size, another `lastModified`, or another number of files gives `'other-files'`, and the server gets no request.
  - `an expired link says so`: a 403, or `expiresAt` in the past, gives `failed` / `expired` and forgets the upload.
  - `keeps trying through hours without a network`: with fake timers, tries go on every 30 s at most until `expiresAt`.
  - `keeps no file name`: `localStorage` holds neither `file.name` nor its parts.
  - `another user sees nothing of it`.
- [ ] **Step 2: Write the failing panel tests:**
  - Files can be added, moved up and down, and removed. Another ending than mp4, mov or mkv is refused with "Choose mp4, mov or mkv files."
  - The button says the sum: "Upload 16.0 GB" for 16 × 10⁹ bytes.
  - Staff of both teams must choose whose film it is before the button works; staff of one are not asked.
  - `NOT_ENOUGH_SPACE` shows its message, and nothing is sent.
  - When all has arrived, `startRun` is sent once, also with two open pages: `RUN_IN_PROGRESS` counts as done.
  - A `READY` video without a run shows **Start processing**; an `UPLOADING` one without a running upload says "Choose the same files again to continue", or, if the device does not know it, that it was begun elsewhere and can be deleted.
  - Closing the window while sending warns (`beforeunload`); leaving the page within the app does not stop it.
- [ ] **Step 3: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL.
- [ ] **Step 4: Implement** with `tus-js-client`, one `Upload` per file with both `endpoint` and `uploadUrl` set to its link, so that it asks first how much has arrived. Switch off its own storage (`storeFingerprintForResuming: false`).
- [ ] **Step 5: Run again.** Expected: PASS. **Commit** `feat(soccer-stats): upload film from the game page`
- [ ] **Step 6: Measure.** In Chrome on Windows, upload a made-up 2 GB file (`fallocate`) to the app in WSL, and note MB/s in the task report. Under 50 MB/s, a 16 GB game takes over 5 minutes: say so to the coach with the cause, before polishing anything.

### Task 5: The live pipeline

**Files:**

- Create: `ui/src/app/film/run/{use-run.ts,graph-layout.ts,run-graph.tsx,step-panel.tsx}`
- Test: the same names with `.spec.ts(x)`

**Interfaces:**

- Produces: `useRun(runId: string): { run: FilmRun | null; isSilent: boolean; error?: unknown }`.
- Produces: `layOut(steps: { stepId: string; needs: string[] }[]): { columns: string[][]; lines: [from: string, to: string][] }`.
- Produces: `StepPanel({ run, step, children })`, where Tasks 6–8 put a question or a change.
- Produces: `useSteady(key: string, value: string): string`, the first value seen for a key, for links that change while in use.

- [ ] **Step 1: Write the failing layout tests:**
  - A step's column is one more than the highest column of those it needs; within a column the worker's order stays.
  - A line that only repeats a longer way is left out: with `b` needing `a`, and `c` needing `a` and `b`, the lines are `a→b` and `b→c`.
  - An unknown need is ignored. No steps give no columns.
- [ ] **Step 2: Write the failing hook tests:**
  - The run is queried, then followed with `subscribeToMore`; an update changes the page without another query.
  - `isSilent` is true after 75 s without an update while the run is unfinished, false again with the next one, and never true for a finished run. The last state stays visible under "Reconnecting".
  - `useSteady` gives the first link for a key for as long as the key stays, and the new one when the key changes. A step's picture keeps its `src` over ten updates with new links.
- [ ] **Step 3: Write the failing component tests**, one for each row:

| Given                         | Shown                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| each of the eight states      | its own sign, and a word: Waiting, Ready, Running, Needs you, Done, Reused, Failed, Cancelled |
| progress 71 of 100            | "71%" and a bar                                                                               |
| progress without a total      | the note and "Running", no percentage                                                         |
| a failed step                 | its message; **Try again** calls `rerunFrom` with that step                                   |
| warnings                      | each one, in the panel and as a sign on the step                                              |
| a finished step with pictures | the pictures, each opening in full size                                                       |
| `waitingForWorker`            | "Waiting for the processing computer" and `pnpm nx serve soccer-stats-video-worker`           |
| a queued run without steps    | "Waiting to begin"                                                                            |
| a step in `NEEDS_INPUT`       | opens by itself if the coach has opened none; the tab's title begins with "Film needs you"    |
| an unfinished run             | "Running · 21 min so far" and **Cancel**, which asks once more                                |
| a screen under 768 px         | a list in the worker's order, not the drawing                                                 |

- [ ] **Step 4: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL.
- [ ] **Step 5: Implement** the drawing with SVG lines behind HTML buttons, so that steps are ordinary buttons with a name for screen readers. Steps are keyed by `stepId`.
- [ ] **Step 6: Run again.** Expected: PASS. **Commit** `feat(soccer-stats): show the film pipeline live`

### Task 6: Halves and kits

**Files:**

- Create: `ui/src/app/film/questions/{question-form,halves-form,kits-form}.tsx`
- Modify: `ui/src/app/film/run/step-panel.tsx`
- Test: the same names with `.spec.tsx`

**Interfaces:**

- Produces: `QuestionForm({ question, video, onAnswer }: { question: FilmQuestion; video: FilmVideo; onAnswer: (answer: object) => Promise<void> })`. It picks the form by `question.kind`.
- Answers, as `video_worker/answers.py` reads them: `{ halftime_s: number | null, one_half: boolean, us_defends_first: 'left' | 'right' }`, and `{ names?: Record<string, string | null>, split?: number, unsplit?: number }`.

- [ ] **Step 1: Write the failing tests for every form:**
  - After sending, the form is closed to input and says "Sent. The worker goes on with it as soon as it is free." It never says more until the step has changed.
  - `QUESTION_CLOSED` shows that it was already answered, and loads the run again. Any other error keeps what was entered.
  - A new question of the same step (another `id`) shows its message and starts from its own proposal. A live update with the same `id` changes nothing in the form.
  - An unknown kind says "This page can't answer this question yet." with the worker's message.
- [ ] **Step 2: Write the failing halves tests:**
  - The film (`video.film`) starts at `proposed.halftime_s`; **Use this moment** takes the player's time, shown as `34:30`; a time can be typed as `34:30`.
  - The player keeps its first link: a new `film` link in an update does not change its `src`. If that link fails to load, it takes the latest one and returns to the same time.
  - **Only one half was filmed** empties the time and sends `{ halftime_s: null, one_half: true, … }`.
  - Nothing can be sent without an end. The choices are "Left, as seen in the picture" and "Right, as seen in the picture".
  - Without a film the form still works by typing.
- [ ] **Step 3: Write the failing kits tests:**
  - The sheet, and one row for each of `details.groups` with its share as a percentage. The choices, in words: Our players, Our keeper, Their players, Their keeper, Referee, Ignore, Mixed, for `us`, `us_gk`, `them`, `them_gk`, `official`, `ignore` and null.
  - Names in `proposed` are chosen already; else those in `previous.groups`, if `previous.groups_proposal` is `details.proposal`.
  - **Send** waits until each of `details.missing` has a choice, and says which are missing. Groups not missing may stay open and are left out of `names`.
  - **These are two kinds of people** sends `{ split: id }` with the names chosen so far for other groups; it is off for a group with one track. **Undo** sends `{ unsplit }` for the last of `details.splits` only.
- [ ] **Step 4: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL. **Implement, and run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(soccer-stats): answer the questions about halves and kits`

### Task 7: Mark the field

**Files:**

- Create: `ui/src/app/film/questions/{field-form.tsx,field-view.ts}`
- Test: the same names with `.spec.ts(x)`

**Interfaces:**

- Consumes: `details: { panorama: string; marks: string[]; meanings: Record<string, string>; help: string; missing: string[] }`, and `video.settings.document.field`.
- Produces: `{ length_m, width_m, snap_lines, marks: Record<string, { x: number; y: number }>, boxes? }`, with marks in pixels of the panorama.
- Produces: `interface View { scale: number; x: number; y: number }`, `toPicture(view, point)`, `toScreen(view, point)`, `zoomAt(view, point, factor, limits)`, `drag(view, by, limits)`.

- [ ] **Step 1: Write the failing view tests:** `toPicture(toScreen(p))` is `p` within 0.01 px at any zoom; zooming keeps the point under the pointer in place; neither goes past the picture's edges or beyond 8 times its own size.
- [ ] **Step 2: Write the failing form tests:**
  - It names one point at a time, in the order of `details.marks`, in the words of `meanings`, with a small drawing that shows which. **Can't see it** goes to the next; a skipped or marked point can be chosen again from the list.
  - Arrow keys move the chosen point by one pixel, with Shift by ten. **Undo** takes back the last change.
  - Under six points the button says "2 more points needed".
  - It starts from `settings.field.marks` if `marks_panorama` is `details.panorama`; else from `previous` by the same rule; else from no points. Sizes start from the settings in every case.
  - Sizes are typed in metres or yards (1 yd = 0.9144 m) and sent in metres. Length 40–120 m, width 25–80 m, and length over width, each with its own message.
  - Lines start as `['touchlines', 'goal_lines', 'halfway']`; `football_yards` is offered as "American football yard lines".
  - With `players_on_field` other than 9 it says "These box sizes are for 9v9. Check them." and opens the six sizes, which begin with the worker's defaults. If the coach changes any, `boxes` is sent with all six, because the worker replaces them as a whole; else it is left out.
  - A live update, a new link to the same picture, or a change of the window's size moves no point.
  - When the question comes back because the field did not fit, its message, its picture and the points as they were are shown.
  - Under 768 px: "Marking the field needs a bigger screen. Open this page on a laptop."
- [ ] **Step 3: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL. **Implement, and run again.** Expected: PASS. The magnifier is a second view of the same picture at 4 times its size.
- [ ] **Step 4: Commit** `feat(soccer-stats): mark the field on the panorama`
- [ ] **Step 5: Let the coach try it** on the panorama of a real game, which is already on the laptop. Give the steps in plain words, and ask what was hard. Fix what they name before Task 8.

### Task 8: Change an answer

**Files:**

- Create: `ui/src/app/film/questions/change-answer.tsx`
- Modify: `ui/src/app/film/run/step-panel.tsx`
- Test: `change-answer.spec.tsx`

**Interfaces:**

- Consumes: `askAgain` and `Question.previous` (Task 2), the forms (Tasks 6, 7), `RunStep.measurements` (Task 1).
- Produces: `stepsAfter(steps, stepId): string[]`, every step that needs it, also through others, in the worker's order.

- [ ] **Step 1: Write the failing tests:**
  - A `DONE` or `REUSED` step of field, kits or halves, in the latest run, when no run is unfinished, shows what was used and **Change**. Older runs show it without the button.
  - Halves show "34:30, left end first" from the settings, else from the measurements with "found by the pipeline", else "found by the pipeline" alone.
  - **Change** first says which steps run again, by their labels, from `stepsAfter`.
  - Field and kits call `askAgain`, and the page follows the new run.
  - Halves open the form filled in, then `saveSettings` with the document just read, only its `halves` changed, and its `version`; then `rerunFrom` with `halves`. After `SETTINGS_CHANGED`, nothing is rerun and the message of Task 3 shows.
  - If the settings were saved but the run could not start, it says so, and **Try again** starts only the run.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-ui`. Expected: FAIL. **Implement, and run again.** Expected: PASS.
- [ ] **Step 3: Commit** `feat(soccer-stats): change earlier film answers on the page`

### Task 9: The whole way, and one real game

**Files:**

- Create: `ui/tests/film-page/{index.html,main.tsx}`, `gateway/tests/film-page.browser.ts`
- Modify: `gateway/project.json` (target `test-page`), `gateway/tests/support/fake-worker.ts`, `apps/soccer-stats/CLAUDE.md`, `ui/CLAUDE.md`, the spec's status line

**Interfaces:**

- Consumes: `startWholeSystem`, `seedGame` and `startFakeWorker` from `gateway/tests/support`; `proxyFor(true, { stats, video, gateway })` from `ui/proxy.ts`; `FilmPage`.

- [ ] **Step 1: Write the browser test.** Jest starts the whole system, a Vite server of `ui/tests/film-page` with that proxy, and Playwright's Chromium. `main.tsx` mounts `FilmPage` with `setTokenGetter`, and a token from the fake sign-in. The fake worker lists `field`, `groups` and `halves` and asks each question with a drawn picture. The test:
  1. uploads two small files and sees the run begin by itself;
  2. marks six points, and the worker gets them within 2 pixels of where it clicked;
  3. names two kits, splits one and names the new ones;
  4. uses a moment of the film as half-time, while the fake worker reports progress every second: the player never starts again;
  5. sees every step Done, reloads, and sees the same;
  6. changes the halves, and only the steps after it run again.
- [ ] **Step 2: Run** `pnpm nx test-page soccer-stats-gateway`. Expected: PASS, three times in a row. It is not part of `test`, so CI does not need a browser.
- [ ] **Step 3: Show that it can fail:** break the scale in `toPicture`, and take away `useSteady` from the player; steps 2 and 4 of the test fail. Put both back.
- [ ] **Step 4: Write the docs:** how to start the app and the worker, the page, `test-page`. `try-film` stays, for developers.
- [ ] **Step 5: Run** `pnpm nx affected -t lint test build --base=origin/main` **and** `pnpm nx run soccer-stats-film-checks:check-commits`. Expected: PASS.
- [ ] **Step 6: Commit** `test(soccer-stats): take a film through the page from upload to result`
- [ ] **Step 7: One real game, by the coach, in the app.** Start the app and the worker, give the steps in plain words, and compare the result with milestone 1 by `film score`, with the same marks where possible. Note step times and what was unclear, with ids and numbers only.
- [ ] **Step 8: Ask the coach** before pushing and opening the pull request, and again before merging: a merge redeploys the live app.

## After this part

Part 2 gets its own plan: saved fields, measuring on the satellite photo, the other steps' pictures, and time left. The coach needs the free Esri account for it, not before.

## Coverage of the spec (part 1)

| Spec                                                     | Task   |
| -------------------------------------------------------- | ------ |
| Film tab, staff only, loaded when opened                 | 3      |
| Upload, order, continuing, warnings, disk space, delete  | 3, 4   |
| Starts by itself, **Start processing**                   | 4      |
| Pipeline drawing, states, list on a phone, tab title     | 5      |
| Failed step, cancel, no worker, lost connection          | 5      |
| Pictures the steps already make                          | 1, 5   |
| Halves, kits, field, typed sizes, phone limits           | 6, 7   |
| Changing answers                                         | 2, 8   |
| Film not in the offline cache                            | 3      |
| Live app holds no film code                              | 3      |
| Browser test with a fake worker; real game               | 9      |
| Venues, map, other pictures, time left, `Video.duration` | part 2 |
