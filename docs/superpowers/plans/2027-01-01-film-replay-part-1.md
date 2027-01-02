# Replay, Part 1: Watch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coach opens Replay for a processed game, watches the whole film beside a map that shows the same moment, turns on overlays one at a time, and tries "What if" by moving players on the map.

**Architecture:** The worker's last step writes the tracking of the whole game in windows of 30 seconds. The video API gives signed links to them. In the browser, plain functions turn one moment into shapes in field metres, and two small painters draw the same shapes on the film and on the map. What if is a changed copy of one moment, put through the same functions.

**Tech Stack:** Python (pandas, numpy) in the worker; NestJS and GraphQL; React 18, Tailwind, Apollo Client 4, canvas. No new packages.

**Spec:** [2027-01-01-film-replay-design.md](../specs/2027-01-01-film-replay-design.md), part 1 of its "Order of work". Clips, saved What ifs, circles and reels are part 2.

## Where this plan differs from the spec

Each is the author's call. Challenge any of them.

1. **No Save what if yet.** It needs clips, which are part 2. Until then, leaving What if after a move asks first and says that the moves will be lost.
2. **Clips named in the settings are written as `clip-<id>.json`**, not `<id>.json`. A clip with the id `replay` would otherwise overwrite the whole-game file.
3. **Shirt numbers on the film stand at the player's feet.** The tracking gives a place on the ground, not where the head is.
4. **Results are gone for a moment while new ones are put in place.** The worker removes a step's old files before it stores the new ones. The page waits and asks again, where the spec says that it keeps showing the last result.
5. **Big video keeps the map while What if is on.** Without the map there is nothing to move.

## Global Constraints

- Everything under "Global Constraints" in [the film screens' plan](2026-12-31-film-screen-part-1.md) still holds, with two exceptions: the last step gets a new id and new outputs, and the page may name the step `replay`. **No other step's `id`, `outputs`, `settings` or `version` changes.**
- **Names:** "player" and `player` are always a person. The video with its controls is `VideoPlayer`, never shortened. The screen is Replay. `viewer` is the signed-in person, and nothing else.
- Replay's code lives in `ui/src/app/film/replay/` and is loaded when opened.
- At first the map and shirt numbers are on, and every other overlay is off.
- A missing number shows nothing: no dash, question mark or guess.
- Places are metres from the centre spot, +X right and +Y away from the camera. Pictures are 1920×1080 at 30 frames a second. `H` turns metres into those pixels.
- Everything works by touch, mouse and keyboard. Controls are at least 44 px high.
- Before each push: `python3 tools/film-checks/check_private.py --commits origin/main..HEAD`, `uv run ruff format --check .` and `uv run ruff check .`. New files are mode 100644: CI refuses others.

## Review Focus

1. **The coach jumps to another part of the game while windows are still loading.** An answer that comes late for the old place must not draw there, and the new place must not wait for it. (Task 4)
2. **The signed links end during a long review.** Film and tracking get new links, and the film goes on from where it was, paused if it was paused. (Tasks 4, 6)
3. **The camera lost its place, or the ball isn't known.** Overlays go away. None is left from an earlier moment. (Tasks 1, 5, 7)
4. **A player is moved outside the field, or onto another player.** The place is held within 3 m of the lines, and both can still be picked up. (Task 8)
5. **The phone is turned, or Big video is switched, while What if is on.** Film, markers and map stay aligned, and the moves are kept. (Tasks 7, 8)

## File Structure

```
libs/soccer-stats/film-core/src/film_core/
  replay_data.py                was viewer_data.py; frames one after another, for a clip or a whole game
apps/soccer-stats/video-worker/src/video_worker/
  pipeline.py                   the step `replay`, was `viewer`
apps/soccer-stats/video-api/src/
  storage/film-files.ts         lists the files of a result
  media/media.controller.ts     serves compressed JSON
  videos/                       Video.replay
apps/soccer-stats/ui/src/app/film/replay/
  replay-route.tsx              the route
  replay-page.tsx               which film, access, links; loading and errors
  replay-screen.tsx             layout, which overlays are on, Big video, What if on or off
  video-player.tsx              VideoPlayer: the film and its controls. Nothing of soccer
  tracking.ts                   windows in, moments out. No React
  use-tracking.ts               the same for React
  moment.ts                     types: GameInfo, Moment, Person
  analysis/                     ball-owner, lanes, shot, space, offside, shapes. No React, no drawing
  paint.ts                      shapes on a canvas, for any way from metres to pixels
  film-overlay.tsx              the canvas over the film
  field-map.tsx                 the map, and the handles of What if
  what-if.ts                    the copied moment and its moves. No React
  overlay-choice.ts             what is on, kept in the browser
```

---

### Task 1: The tracking of a whole game, window by window

**Files:**

- Rename: `film_core/viewer_data.py` → `film_core/replay_data.py`; `tests/test_viewer_data.py` → `tests/test_replay_data.py`. In `scoring.py`, the parameter `viewer` → `view`
- Test: `tests/test_replay_data.py`

**Interfaces:**

- Keeps: `players_shown`, `kit_colours`, and `clip_data` (was `viewer_window`, same parameters and same result).
- Produces:
  - `frames_of(shown, ball, cam, settings, first: int, count: int) -> Iterator[dict]`: the frames in today's format, one after another, with the 60 s warm-up before `first`. It works through at most `CHUNK = 900` frames at a time, with one `OffCamera` for all of them. `clip_data` uses it.
  - `game_info(settings, *, colours, halves, count: int, made: str, warnings) -> dict` with `made`, `fps`, `n`, `window_s: 30`, `windows`, `field`, `teams`, `colors_rgb`, `attack`, `warnings`. `windows` is `ceil(n / 900)`.
- A frame's `H` is null where the camera's nearest sample has the flag `LOST`, in `frames_of` and so in clips too.

- [ ] **Step 1: Rename** with `git mv`, change the imports, and run `pnpm nx test soccer-stats-film-core`. Expected: PASS, with nothing else changed.
- [ ] **Step 2: Write the failing tests:**

```python
def test_a_game_in_windows_is_the_same_as_in_one_go():
    # 65 s with somebody who leaves the picture at 29 s and is a ring at 31 s
    whole = list(frames_of(players, ball, CAM, SETTINGS, 0, 1950))
    assert len(whole) == 1950
    assert whole[930]["g"]                      # the ring crosses from one chunk to the next
    assert whole[600:660] == clip_data(...)["frames"]  # start_s=20, length_s=2

def test_the_way_to_the_picture_is_null_where_the_camera_is_lost():
    # samples each second, flag LOST at 2 and 3 s
    assert [f["H"] is None for f in made[::30]] == [False, False, True, True, False]

def test_what_holds_for_the_whole_game():
    info = game_info(SETTINGS, colours=..., halves=HALVES, count=1801, made="abc", warnings=[])
    assert (info["n"], info["windows"], info["window_s"], info["made"]) == (1801, 3, 30, "abc")
    assert info["teams"] == {"us": "Zebras", "them": "Yaks"}
```

Also: a stretch of the game without any player gives frames with empty `p`; `frames_of` with `count=0` gives none.

- [ ] **Step 3: Run** `pnpm nx test soccer-stats-film-core`. Expected: FAIL in the new tests, as `frames_of` is not there.
- [ ] **Step 4: Implement.** Take rows, balls, views and homographies per chunk, not for the whole game at once: a game has about 2 million rows of players.
- [ ] **Step 5: Run** again. Expected: PASS. `test_scoring.py` passes without changes to what it expects.
- [ ] **Step 6: Commit** `refactor(soccer-stats): write a game's tracking frame after frame`

### Task 2: The step "Prepare Replay"

**Files:**

- Modify: `video_worker/pipeline.py`, `cli.py`, `pictures.py`, `README.md` ("What the pages read")
- Rename: `tests/test_viewer_step.py` → `tests/test_replay_step.py`
- Test: that file, `test_pipeline.py`, `test_cli.py`, `test_pictures.py`, `test_whole_pipeline.py`

**Interfaces:**

- Consumes: `frames_of`, `game_info`, `clip_data`.
- Produces: `Step(id="replay", label="Prepare Replay", description="Writes what Replay shows beside the film, for the whole game.", outputs=("replay.json", "window-*.json.gz", "people.parquet", "clip-*.json"), version=1, …)`. Everything else is as `viewer` had it. Constant `REPLAY`, was `VIEWER`.
- `window-<4 digits>.json.gz` holds `{"made", "index", "frames"}`, with frame `index * 900` of the film first. `made` is a new `uuid4().hex` at each making, the same in `replay.json` and all windows.
- JSON without spaces and with `allow_nan=False`, compressed at gzip level 6.

- [ ] **Step 1: Write the failing tests:**
  - The 10-second film gives `replay.json`, `window-0000.json.gz` and `people.parquet`, without clips in the settings and **without the warning that there are none**.
  - 65 seconds of film give windows of 900, 900 and 150 frames. Put one after another, they equal `frames_of` of the whole film.
  - Every window has the `made` of `replay.json`. Another making has another one.
  - Clips are in `clip-<id>.json` with what they held before, and `score` reads them. A clip with the id `replay` harms nothing.
  - Progress is reported for each window, and a cancel between two windows stops the step.
  - **No earlier step is made again:** `test_pipeline.py` keeps its table of outputs and versions, changed only in the row of the last step. A second test runs the pipeline with the old last step, then with the new one, and expects every other step `REUSED`.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-video-worker`. Expected: FAIL in these tests.
- [ ] **Step 3: Implement**, and change `viewer` to `replay` in the CLI's texts and in `WITHOUT` of `pictures.py`.
- [ ] **Step 4: Run** it again, then `grep -rn viewer apps/soccer-stats/video-worker/{src,tests,README.md} libs/soccer-stats/film-core`. Expected: PASS, and no line found.
- [ ] **Step 5: Commit** `feat(soccer-stats): prepare the whole game for Replay`

### Task 3: Links to the tracking

**Files:**

- Modify: `video-api/src/storage/film-files.ts`, `media/media.controller.ts`, `videos/{videos.resolver,video.types}.ts`, `schema.graphql`; then the gateway's supergraph and the generated types
- Test: `tests/film-files.spec.ts`, `media.spec.ts`, `videos.spec.ts`

**Interfaces:**

- Produces: `FilmFiles.list(videoId: string, step: string): Promise<string[]>`, the names of a result's files in order, without the worker's notes, folders and links; empty if there are none.
- Produces in GraphQL:

```graphql
type Video {
  """
  What Replay shows beside the film. Null until a run has prepared it.
  """
  replay: VideoReplay
}
type VideoReplay {
  """
  A link to what holds for the whole game. Like all links here, it works for at least four hours.
  """
  info: String!
  """
  Links to the tracking, 30 seconds each, in order
  """
  windows: [String!]!
}
```

- Files ending in `.json.gz` are sent with `Content-Type: application/json` and `Content-Encoding: gzip`.

- [ ] **Step 1: Write the failing tests:**
  - `replay` is null without files, and null with windows but no `replay.json`.
  - With both, the links open; `fetch(link).json()` gives the window unpacked. `people.parquet` and `clip-x.json` are not among the links.
  - Ten windows and more stay in order. A coach of another team gets no video and so no links.
  - `list` refuses an id that isn't one, and a step named `../x`.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-video-api`. Expected: FAIL in these tests.
- [ ] **Step 3: Implement** it. Then run `pnpm nx schema:export soccer-stats-video-api`, `pnpm nx compose soccer-stats-gateway` and `pnpm nx codegen soccer-stats-graphql-codegen`.
- [ ] **Step 4: Run** `pnpm nx run-many -t test -p soccer-stats-video-api,soccer-stats-gateway`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(soccer-stats): give out links to a game's tracking`

### Task 4: Moments in the browser

**Files:**

- Create: `ui/src/app/film/replay/{moment,tracking,use-tracking}.ts`
- Test: `tracking.spec.ts`, `use-tracking.spec.tsx`

**Interfaces:**

```ts
type Side = 'us' | 'them';
type Place = { x: number; y: number };
interface Person extends Place {
  trackId: number;
  role: 'us' | 'them' | 'official' | 'unknown';
  isKeeper: boolean;
  number: number | null; // null where the file has 0
  speed: Place; // metres a second
}
interface LastSeen extends Place {
  trackId: number; role: Side; isKeeper: boolean; secondsAgo: number;
}
interface Moment {
  frame: number; time: number;
  people: Person[]; lastSeen: LastSeen[];
  ball: Place | null;
  toFilm: number[] | null; // 9 numbers; null where the camera's place isn't known
}
interface GameInfo {
  made: string; fps: number; frames: number; windowFrames: number; windows: number;
  field: { halfLength: number; halfWidth: number; circleRadius: number; penaltyWidth: number;
    penaltyDepth: number; goalWidth: number; goalAreaWidth: number; goalAreaDepth: number };
  teams: Record<Side, string>;
  colours: Record<'us' | 'them' | 'usKeeper' | 'themKeeper' | 'official' | 'unknown', string>;
  attack: Record<Side, [time: number, end: 1 | -1][]>;
}
type Found = Moment | 'loading' | 'failed' | 'past the end';

createTracking(links: { info: string; windows: string[] }, options: {
  onChange: () => void;   // something arrived or failed
  onStale: () => void;    // ask for new links
}): Tracking
interface Tracking {
  info: GameInfo | null;
  at(frame: number): Found;        // never loads
  want(frame: number): void;       // loads this window, then the next, then the one before
  retry(): void;
  stop(): void;
}
useTracking(links, onStale): { tracking: Tracking | null; version: number }
```

- [ ] **Step 1: Write the failing tests** with a made-up `fetch`:
  - Codes 0–5 become roles and keepers as in `replay_data.CODES`. Number 0 becomes null.
  - `want(0)` asks for windows 0 and 1. `want(2000)` then asks for 2, 3 and 1, in that order, and stops the requests that are no longer wanted.
  - After a jump, the late answer for the old window changes nothing that `at` gives for the new place.
  - At most 5 windows are kept: those nearest to the last wanted frame.
  - A lost connection is tried again after 1, 3 and 10 s. Then `at` gives `'failed'`, until `retry()` or a `want` for another window.
  - 403 and 404 call `onStale` once, and not again for 10 s. So does a window with another `made`, and its frames are never given.
  - New links with the same path keep the windows that are loaded, if `made` is the same.
  - After `stop()` nothing is asked for and nothing is called.
- [ ] **Step 2: Run** `pnpm nx test soccer-stats-ui --skip-nx-cache`. Expected: FAIL in the new files only.
- [ ] **Step 3: Implement** them. No link is ever logged.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(soccer-stats): load a game's tracking while it is watched`

### Task 5: The rules of the overlays

**Files:**

- Create: `replay/analysis/{ball-owner,lanes,shot,space,offside,shapes,geometry}.ts`, each with its `.spec.ts`; `replay/testing/a-moment.ts` with `aMoment`, `aPerson` and `aGame` (a field of 70 × 50 m)

**Interfaces:**

- Consumes: the types of Task 4.
- Produces:

```ts
ballOwner(moment: Moment, before: number | null): Person | null; // before: trackId
passingLanes(moment, owner): { to: Person; isOpen: boolean; area: Place[] }[];
shootingWindow(moment, owner, game): { parts: { isOpen: boolean; area: Place[] }[]; openShare: number } | null;
spaceOf(moment, game): { columns: number; rows: number; us: Float32Array } | null; // 0 to 1, a cell a square metre
offsideLine(moment, game, earlier: (framesBack: number) => Moment | null):
  { x: number; by: 'defender' | 'ball' | 'halfway'; isSure: boolean } | null;
attackedEnd(game, side: Side, time: number): 1 | -1 | null;
toFilm(moment, place: Place): Place | null; // pixels of 1920×1080; null behind the camera

type Overlay = 'numbers' | 'lanes' | 'shot' | 'space' | 'offside';
type Shape =
  | { kind: 'area'; points: Place[]; tone: 'open' | 'blocked' }
  | { kind: 'line'; points: Place[]; isSure: boolean }
  | { kind: 'number'; at: Place; text: string; role: Person['role']; isKeeper: boolean }
  | { kind: 'owner'; at: Place }
  | { kind: 'space'; space: NonNullable<ReturnType<typeof spaceOf>> };
shapesOf(moment, game, on: ReadonlySet<Overlay>, memory: { owner: number | null; earlier }): Shape[];
```

The values, which the prototype settled on real games:

| Rule          | Values                                                                                                                                                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ball owner    | Nearest of both teams, at most 2.5 m. The owner before stays if under 1 m further than the nearest, and within 2.5 m                                                                                                                                                   |
| Passing lane  | To teammates 3–40 m away who are at most 3 m outside the lines. With `s` along the lane and `d` beside it, an opponent blocks if `0.5 < s < length + 1` and `d < 1.2 + 0.12 s`. The area is 0.4 m to each side at the owner and `0.6 + 0.05 × length` at the other end |
| Shooting      | From the ball. At most 25 m from the middle of the goal attacked, and at least 1 m before its line. 32 parts of the goal. Opponents block within 0.5 m, keepers within 1.2 m, last-seen keepers too. No keeper known: one stands 1 m before the middle of the goal     |
| Space         | Distance to the nearest of each team, from where players are in 0.7 s. Last-seen ones get `5 × min(1.5, 0.03 × secondsAgo)` metres more. Share of us: `1 / (1 + exp(-(them - us) / 2.25))`. None if a team has nobody                                                  |
| Offside       | The team on the ball now, or last in the 90 frames before; else the side whose end the middle player is at. Defenders up to 1.5 m outside the lines, with those seen in the last 15 frames and the last-seen ones. Under 3 defenders: no line                          |
| Offside, sure | Not sure if the second-last defender isn't seen, or a quarter or more of the ground behind the line is out of the picture, or the keeper isn't known while the camera shows the goal. Always sure at the halfway line, or when the ball is the furthest forward        |

- [ ] **Step 1: Write the failing tests**, for each rule on both sides of each value, attacking right and left, and for the keeper's and the no-keeper's case. Also:
  - No ball: no lanes, no shooting window and no owner. Numbers and space stay.
  - `toFilm` null for a place behind the camera: a shape with such a corner is left out on the film, and not drawn across it.
  - `attackedEnd` uses the entry whose time plus 60 s is nearest, and gives null for an empty list: no shooting window and no offside line then.
  - `shapesOf` with nothing on gives only the owner. A person without a number gives no number shape.
  - Nothing ever says "offside" about a person: no such shape exists.
- [ ] **Step 2: Run** the UI's tests. Expected: FAIL in the new files only.
- [ ] **Step 3: Implement** them as plain functions.
- [ ] **Step 4: Run** again. Expected: PASS. `spaceOf` for 22 people takes under 5 ms on the laptop; if not, use cells of 2 m.
- [ ] **Step 5: Commit** `feat(soccer-stats): work out lanes, shooting window, space and offside line`

### Task 6: VideoPlayer

**Files:**

- Create: `replay/video-player.tsx`
- Test: `video-player.spec.tsx`

**Interfaces:**

```ts
interface VideoPlayerHandle { play(): void; pause(): void; seek(seconds: number): void }
VideoPlayer(props: {
  ref: Ref<VideoPlayerHandle>;            // through forwardRef: this is React 18
  src: string;
  fps: number;
  onFrame: (frame: number) => void;       // the one on the screen, also after a jump while paused
  onPlayingChange: (isPlaying: boolean) => void;
  onBroken: () => void;                   // ask for a new link
  mayPlay?: () => boolean;                // false: play is refused, as for unsaved moves
  children?: ReactNode;                   // drawn over the picture
  isLarge?: boolean;
}): JSX.Element
```

- [ ] **Step 1: Write the failing tests**, with the methods of `<video>` made up, as jsdom has none:
  - Play and pause by button and by space. Space on a focused button or slider does that control's own work, and not both.
  - Arrow keys go one frame when paused and 5 s when playing. Buttons for both are always there. Speeds ¼, ½, 1, 2. Nothing goes before 0 or past the end.
  - The slider says its time as "31 minutes 5 seconds", and moving it jumps.
  - `onFrame` comes from `requestVideoFrameCallback`'s `mediaTime`, rounded to a frame; without that function, from `currentTime` at each animation frame.
  - **A new `src` for the same film is not taken while the old one works**, as links change each hour. After an error, `onBroken` is called once; the next `src` is taken, at the same time, playing only if it was.
  - Controls hide nothing of the picture on a phone: they are below it.
- [ ] **Step 2: Run** the UI's tests. Expected: FAIL in the new file only.
- [ ] **Step 3: Implement** it. It imports nothing from `analysis/` or `moment.ts`.
- [ ] **Step 4: Run** again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(soccer-stats): VideoPlayer for film`

### Task 7: The Replay screen

**Files:**

- Create: `replay/{paint,overlay-choice}.ts`, `replay/{film-overlay,field-map,replay-screen,replay-page,replay-route}.tsx`
- Modify: `app/router/router.tsx` (`film/replay`, lazy, beside `film`), `film/film-operations.ts`, `film/film-page.tsx`, `film/run/run-view.tsx`, `film/testing/fake-film.tsx`
- Test: `paint.spec.ts`, `overlay-choice.spec.ts`, `replay-screen.spec.tsx`, `replay-page.spec.tsx`, `film-page.spec.tsx`, `run-view.spec.tsx`

**Interfaces:**

- Consumes: everything above.
- Produces:
  - `paint(context: CanvasRenderingContext2D, shapes: Shape[], view: { toScreen: (place: Place) => Place | null; scale: number; colours: GameInfo['colours'] }): void`
  - `FieldMap({ moment, shapes, game, whatIf?: WhatIfControls })`, and `FilmOverlay({ moment, shapes, game, moved?: Person[] })`. Both draw nothing for a null moment.
  - `readChoice(): Set<Overlay>` and `keepChoice(on: ReadonlySet<Overlay>): void`, under the key `film.replay.overlays`
  - Address: `/games/:gameId/film/replay?video=<id>`. Without `video`, the latest film that has `replay`.
- `FilmVideo` gets `replay { info }`. A query `ReplayPage($gameId)` also asks for `windows`, `film` and the memberships.

- [ ] **Step 1: Write the failing tests of the screen:**
  - First visit: map and numbers on, the rest off. Turning lanes on draws them on film and map. The next visit has the same choice. Broken or blocked storage gives the first choice, without an error.
  - Each overlay button has `aria-pressed`. A blocked lane has a dashed edge and an open one a whole edge.
  - Last-seen players are hollow rings on the map, and not on the film.
  - `'loading'`: the film plays, the overlay is empty, the map says "Loading". `'failed'`: "The tracking can't be loaded" with **Try again**. `toFilm` null: "No tracking here", and nothing on the film. Ball null with lanes or the shooting window on: "Ball not found here".
  - **Big video** hides map and overlay buttons, and asks for full screen if the browser has it. Escape brings everything back. Without full screen (an iPhone) it still hides them.
  - On a narrow screen the map is below the film.
- [ ] **Step 2: Write the failing tests of the page and the way to it:**
  - Who isn't on the team's staff sees what the Film page says to them. No film with `replay`: "This film isn't ready for Replay yet", with a link to the Film page.
  - `onStale` and `onBroken` ask for the page's query again; the place in the film stays.
  - The Film page shows **Open Replay** for a video with `replay`, also while another run is going.
  - A finished run without a finished step `replay` shows **Prepare Replay** (`StartProcessing`), and not "Make the missing pictures" as well.
  - When a run that is being watched finishes, `RunView` calls its new `onDone`, and **Open Replay** appears without a reload.
- [ ] **Step 3: Run** the UI's tests. Expected: FAIL in these tests.
- [ ] **Step 4: Implement** them. Shapes are worked out once a frame, and drawn on both canvases from the same list. Both canvases follow the size of their box and the sharpness of the screen. The owner that `ballOwner` remembers is forgotten after a jump.
- [ ] **Step 5: Run** again, and the test that the live app holds no film. Expected: PASS.
- [ ] **Step 6: Commit** `feat(soccer-stats): watch a game in Replay, with a map and overlays`

### Task 8: What if

**Files:**

- Create: `replay/what-if.ts`
- Modify: `replay/{field-map,film-overlay,replay-screen}.tsx`
- Test: `what-if.spec.ts`, `replay-screen.spec.tsx`

**Interfaces:**

```ts
type Piece = { kind: 'person' | 'lastSeen'; trackId: number } | { kind: 'ball' };
interface WhatIf { start: Moment; now: Moment; moved: ReadonlySet<number>; hasMoves: boolean }
beginWhatIf(moment: Moment): WhatIf;
movePiece(whatIf: WhatIf, piece: Piece, to: Place, game: GameInfo): WhatIf;
putBack(whatIf: WhatIf): WhatIf;
```

- [ ] **Step 1: Write the failing tests of the functions:**
  - The start never changes. A moved person has no speed. A moved last-seen player counts as seen now.
  - Moving the ball's owner takes the ball along by the same distance. Moving the ball moves nobody.
  - Places are held within 3 m of the lines. Without a ball, it starts in the middle of the field.
  - After a move, `shapesOf` of `now` gives another result: a defender moved into a lane blocks it.
- [ ] **Step 2: Write the failing tests of the screen:**
  - **What if** pauses, and turns lanes on if they were off. That isn't kept as the coach's choice. Touching a person on the map while paused also starts it; while playing it does nothing.
  - Each piece is a button on the map, such as "Our player 7", "Opponent, number not known" or "Ball". It can be dragged. Arrow keys move it 0.5 m, and with Shift 2 m. Of two on the same spot, the one picked up last is on top.
  - Dragging on a phone doesn't scroll the page. A drag that the system breaks off leaves the piece where it was last.
  - Moved players have a dashed marker on the film at the new place. "What if" is written on film and map.
  - After a move, one short sentence is read out: how many passes are open, and to which numbers.
  - **Put back** undoes all moves. Play, a jump, or **What if** again leaves it. With moves, the page first asks "Leave What if? Your moves will be lost." with **Leave** and **Stay**.
  - Turning the phone, and Big video and back, keep the moves. While What if is on, **Big video** keeps the map.
- [ ] **Step 3: Run** the UI's tests. Expected: FAIL in these tests.
- [ ] **Step 4: Implement** it. The offside line in What if uses only the moment itself, and no earlier ones.
- [ ] **Step 5: Run** again. Expected: PASS.
- [ ] **Step 6: Commit** `feat(soccer-stats): try What if on the map`

### Task 9: In a browser

**Files:**

- Modify: `gateway/tests/film-page.browser.ts`, `gateway/tests/support/film-worker.ts` (a step `replay` that writes `replay.json` and two windows with made-up players), `ui/tests/film-page/main.tsx` (the Replay page too)

- [ ] **Step 1: Write the failing test** `opens Replay, shows lanes and tries What if`, after the one that processes a film:
  - **Open Replay** is there after the run, and opens the screen.
  - The film plays. At a pause, the frame that the map shows is the frame of the film, within one.
  - With lanes on, a pixel in the middle of a known lane changes on the film's canvas.
  - In What if, dragging a defender into that lane with the mouse changes its colour.
  - At 375 px wide, nothing is wider than the screen and no control is under 44 px high.
  - No error in the page.
- [ ] **Step 2: Run** `pnpm nx test-page soccer-stats-gateway`. Expected: FAIL at **Open Replay**, until `film-worker.ts` has the step; then fix what the browser shows.
- [ ] **Step 3: Run** all checks: `pnpm nx affected -t lint,test,build --base=origin/main`, then `test-page`. Not at the same time: both are heavy. Expected: PASS.
- [ ] **Step 4: Commit** `test(soccer-stats): watch a game in a real browser`

### Task 10: On a real game

Nothing from it enters the repository, a commit message or a pull request: no name, picture, date or place.

- [ ] **Step 1:** Restart the local app and the video processing program, and use **Prepare Replay** on the coach's game. Expected: every step but the last is "Reused". **If a long step starts anew, cancel the run** and find out why before going on.
- [ ] **Step 2:** Write down how long the last step takes, its memory, the size of the windows, and the share of the film where the camera is lost. Expected: under 5 minutes, and about 25 MB. If the camera is lost for over 10% of playing time, look at such moments by eye: the flag may be too strict for hiding overlays.
- [ ] **Step 3:** Look at ten moments, among them both ends of the field and the camera turning fast. Numbers and lanes stay at the players' feet while it plays, and after a jump.
- [ ] **Step 4:** The same at a phone's size, and that playing stays smooth with every overlay on.
- [ ] **Step 5:** Have the coach try it on the laptop and the phone, and fix what they find.
- [ ] **Step 6:** Set the spec's status to "Part 1 is built", and point from the December 23 design's milestone 4 to it. Commit `docs(soccer-stats): Replay part 1 is built`.
