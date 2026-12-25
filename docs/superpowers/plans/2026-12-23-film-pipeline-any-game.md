# One Film Pipeline for Any Game (Milestone 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command turns any game's video plus a settings file into tracked players, shirt numbers, a ball path and viewer data, with no game-specific code.

**Architecture:** Three Python projects in one `uv` workspace. `film-core` holds pure logic (DataFrames in, DataFrames out). `film-vision` reads video and uses the GPU. `video-worker` declares the steps, runs them as a graph, caches results and provides the CLI. Milestone 2 puts a queue in front of the same steps.

**Tech Stack:** Python 3.12, uv workspaces, pydantic 2, numpy, pandas, pyarrow, scipy, scikit-learn, OpenCV, FFmpeg, PyTorch 2.11 (cu128), TensorRT 10.x, Ultralytics 8.4, PARSeq, pytest, ruff, Nx 22.3.3 with `@nxlv/python` 23.6.0.

**Spec:** `docs/superpowers/specs/2026-12-23-soccer-stats-video-design.md`

## Global Constraints

- The repo is public. Never commit rosters, footage, crops, labels, marks, parquet, npz or real frames. Fixtures are synthetic.
- Copy code from the spike. Never import its git history.
- No game, team, venue, colour rule or machine path in code. Sides are `us`, `them`, `us_gk`, `them_gk`, `official`, `uncertain`, `none`, `staff`, `ball`.
- `film-core` must not import `cv2`, `torch` or `ultralytics`. Use `scipy.ndimage` where the spike used OpenCV on arrays.
- `requires-python = ">=3.12,<3.14"`. `tensorrt-cu12>=10.8,<11` stays pinned.
- CI has no GPU. `film-vision` and `video-worker` must import, lint and test without the `gpu` group.
- Data lives under `$GAME_FILM_DATA` (default `~/game-film-data`).
- The analysis copy is always 1920x1080 at a constant 30 fps, so frame windows may assume 30 fps. Nothing may assume it of the source file.
- Quality on both known games: no worse than baseline by more than 10% (relative). Speed: camera, colours and numbers no more than 20% slower than baseline.
- At most 8 decode workers. Never run two GPU steps at once.
- Conventional commits, scope `soccer-stats`. Commit locally; do not push.
- Changing `nx.json` and `package.json` marks every project as affected, so merging this branch also redeploys the stats app. Merge when no game is on.
- **Merge gate:** nothing that depends on Ultralytics (AGPL-3.0) merges to `main` until the repo licence is settled (settled on 2026-12-25: AGPL-3.0).

## Review Focus

1. **Clicked field marks that are few or contradictory** → a clear message naming the worst mark, never a silently wrong field. (Task 5)
2. **A roster that is empty, or has two players with the same number** → the run finishes; numbers are read without a list, and a duplicate number is shown but never tied to a person. (Task 11)
3. **Source video with an odd frame rate, 4K HEVC, or several files** → the timeline matches real elapsed time to within one frame at the end. (Task 6)
4. **Stopping a run midway and starting it again** → finished steps are reused and no partial file is ever read as complete. (Task 4)
5. **A colour group the coach leaves unnamed** → its people become `uncertain`; they are never assigned to a team. (Task 10)

## How porting works

`$SPIKE` is the private spike folder (`game-film-review/spike-pitch`). **Port** means: move the algorithm unchanged, turn `argv`, environment variables and module constants into parameters, return a DataFrame instead of writing one, and drop print statements. Improvements wait until parity holds.

Every ported function gets a synthetic unit test (runs in CI) and, where listed, a **parity test**: same input as the spike, compared with the spike's saved output. Parity tests are marked `local`, read `$GAME_FILM_DATA/_parity/`, and skip when it is missing.

## File Structure

```
pyproject.toml, uv.lock                      workspace root, torch index
tools/film-checks/check_generic.py           no game-specific strings
tools/film-checks/check_private.py           no private files or names staged
libs/soccer-stats/film-core/src/film_core/
  settings.py       GameSettings model, JSON Schema
  schema.py         column names and dtypes shared by all steps
  field.py          Field: sizes, line sets, membership tests
  field_fit.py      marks -> camera position and field orientation
  camera.py         Camera: load, blend, project, smooth
  colour_groups.py  propose, split and classify colour groups
  track_split.py    cut tracks where the shirt changes
  teams.py          sides, keepers, officials, coaches
  halves.py         halftime and defended ends
  bench.py  dedupe.py  field_track.py  identity.py  stitch.py
  numbers.py        digit scores -> reads; which numbers to show
  ball_path.py  carrier.py  viewer_data.py  scoring.py
libs/soccer-stats/film-vision/src/film_vision/
  media.py  ingest.py  decode.py             ffprobe/ffmpeg, joining, parallel frame reading
  detect.py  tracking.py  people.py  ball.py detection
  panorama.py  overlay.py  lines.py  camera_track.py
  colours.py  number_reader.py  pictures.py
apps/soccer-stats/video-worker/src/video_worker/
  steps.py  runner.py  cache.py  storage.py  questions.py  cli.py
```

Tests mirror these under each project's `tests/`.

---

### Task 1: Python workspace, Nx and safety checks

**Files:**

- Create: root `pyproject.toml`, `uv.lock`; `pyproject.toml`, `project.json`, `src/<pkg>/__init__.py`, `tests/test_import.py` for each of the three projects; `tools/film-checks/check_generic.py`, `check_private.py`, `test_checks.py`
- Modify: `nx.json`, `package.json`, `.gitignore`, `.husky/pre-commit`, `.github/workflows/main.yml`

**Interfaces:**

- Produces: Nx projects `soccer-stats-film-core`, `soccer-stats-film-vision`, `soccer-stats-video-worker`, each with `lint` and `test`; import names `film_core`, `film_vision`, `video_worker`; pytest markers `gpu`, `ffmpeg`, `local`; dependency group `gpu` in `film-vision`.

- [ ] **Step 1: Write failing tests for the checks** in `tools/film-checks/test_checks.py`

```python
def test_generic_flags_team_name(tmp_path):
    (tmp_path / "a.py").write_text('opponent = "Yaks"\n')
    assert check_generic.scan([tmp_path]) == [(tmp_path / "a.py", 1, "yaks")]

def test_generic_ignores_words_that_contain_a_term(tmp_path):
    (tmp_path / "a.py").write_text("stub = study = 1\n")
    assert check_generic.scan([tmp_path]) == []

def test_private_blocks_data_files():
    assert check_private.blocked_paths(["a/x.parquet", "b/clip.MP4", "roster_2026.csv", "ok.py"]) == [
        "a/x.parquet", "b/clip.MP4", "roster_2026.csv"]

def test_private_reports_location_not_the_name():
    msg = check_private.name_hits({"notes.md": "Zebediah scored"}, names={"zebediah"})
    assert msg == ["notes.md:1: contains a roster name"]
```

- [ ] **Step 2: Run** `uv run --with pytest pytest tools/film-checks -q`. Expected: FAIL, modules missing.
- [ ] **Step 3: Implement**
  - `check_generic.scan(roots: list[Path]) -> list[tuple[Path, int, str]]`: whole-word, case-insensitive match over `*.py` and `*.sh`, excluding `tests/`. Terms: names of teams and venues, `/mnt/c`, `falcon-raw`, `/home/`.
  - `check_private.blocked_paths(paths) -> list[str]`: extensions `.mp4 .mov .parquet .npz .engine .pt .onnx`, or a filename starting `roster`, ignoring case.
  - `check_private.name_hits(files: dict[str, str], names: set[str]) -> list[str]`. Names come from the `name` column of every `$GAME_FILM_DATA/_private/roster*.csv`, split into words of 3+ letters. No roster folder means only the path check runs.
- [ ] **Step 4: Run** the same command. Expected: 4 passed.
- [ ] **Step 5: Create the workspace.** Root `pyproject.toml` has `[tool.uv] package = false`, `[tool.uv.workspace] members` listing the three paths, and the `pytorch-cu128` index copied from `apps/game-film/pipeline/pyproject.toml`. The worker depends on both libraries and vision depends on core, through `{ workspace = true }` sources. Put `torch, torchvision, ultralytics, trackers, supervision, tensorrt-cu12, onnx, onnxslim, timm, pytorch-lightning, nltk` in `film-vision`'s `gpu` group.
- [ ] **Step 6: Wire Nx.** The design's plugin trial is done (2026-12-23, on a clone of this repo): edges are inferred, `nx affected` follows them, and the graph also builds on machines without `uv`. Add `@nxlv/python@23.6.0`, and to `nx.json` plugins `{"plugin": "@nxlv/python", "options": {"packageManager": "uv", "inferDependencies": true}}`. Targets use `nx:run-commands`: `uv run ruff check .` and `uv run pytest -m "not gpu and not local"`, with `cwd` at the project. `film-vision` and the worker add `check_generic.py` to `lint`; core does too. Tags: `domain:sports`, `lang:python`.
- [ ] **Step 7: Verify the graph.** Run `NX_DAEMON=false pnpm nx graph --file=/tmp/g.json`. Expected: edges worker → vision, worker → core, vision → core. Repeat with `uv` off `PATH`, because the deploy workflow runs Nx without it.
- [ ] **Step 8: CI and hook.** Before the `nx affected` lines add `astral-sh/setup-uv` (pinned to a commit SHA) and `apt-get install -y ffmpeg libgl1`. Append `check_private.py --staged` to `.husky/pre-commit` after lint-staged. Ignore `.venv/`, `__pycache__/`, `.pytest_cache/`, `.ruff_cache/` at the root.
- [ ] **Step 9: Verify.** `pnpm nx run-many -t lint test -p "soccer-stats-film-*" soccer-stats-video-worker` passes in a fresh venv without the `gpu` group.
- [ ] **Step 10: Commit** `build(soccer-stats): add the python film workspace to nx`

---

### Task 2: Scoring and baselines

Done before any porting, so later changes have something to be compared with.

**Files:** Create `film_core/scoring.py`, `film-core/tests/test_scoring.py`. Outside the repo: `$GAME_FILM_DATA/_baselines/<game>.json`, `$GAME_FILM_DATA/_truth/<game>.parquet`, `$GAME_FILM_DATA/_parity/`.

**Interfaces:**

- Produces: `score(viewer: dict) -> dict[str, float]` with keys `jump_pct, follow_s, ball_pct, ball_jump_pct, num_us_pct, num_them_pct`; `role_accuracy(pos: DataFrame, truth: DataFrame) -> dict[str, float]` with keys `role_pct, num_pct, n`; `compare(new, base, tol=0.10) -> list[str]` (empty means pass).
- Viewer frame format (from the spike): `{"p": [[X, Y, code, num, track_id, vx, vy, frag_id], ...], "b": [X, Y] | None}`, codes `us 0, them 1, us_gk 2, them_gk 3, official 4, unknown 5`.

- [ ] **Step 1: Write the failing tests**

```python
def frames(xs, num=0):  # one "us" player on Y=0, 30 fps, ball always at the centre
    return {"fps": 30, "frames": [{"p": [[x, 0, 0, num, 7, 0, 0, 7]], "b": [0, 0]} for x in xs]}

def test_jump_pct_counts_steps_over_9_mps():
    assert score(frames([0, 0.1, 0.2, 5.2]))["jump_pct"] == pytest.approx(100 / 3)

def test_follow_is_time_weighted():
    v = frames([0] * 90)
    for f in v["frames"][60:]: f["p"][0][4] = 8           # 2 s then 1 s
    assert score(v)["follow_s"] == pytest.approx((4 + 1) / 3)

def test_number_share():
    assert score(frames([0] * 10, num=25))["num_us_pct"] == 100

def test_compare_direction_matters():
    base = dict(jump_pct=0.10, follow_s=100)
    assert compare(dict(jump_pct=0.05, follow_s=140), base) == []          # better both ways
    assert compare(dict(jump_pct=0.20, follow_s=80), base) == [
        "jump_pct 0.2 vs 0.1", "follow_s 80 vs 100"]

def test_role_accuracy_matches_by_overlap():
    pos = DataFrame(dict(frame=[1], x1=[0], y1=[0], x2=[10], y2=[20], role=["us"], num=[25]))
    assert role_accuracy(pos, pos.assign(x1=1))["role_pct"] == 100
```

- [ ] **Step 2: Run** `pnpm nx test soccer-stats-film-core`. Expected: FAIL.
- [ ] **Step 3: Implement.** Player steps over 9 m/s and ball steps over 28 m/s count as jumps. `follow_s` is Σd²/Σd over per-id visible durations. Lower is better for the two jump measures, higher for the rest. For small percentages allow an absolute slack of 0.05 points. `role_accuracy` matches boxes in the same frame at IoU ≥ 0.5; `num_pct` counts only truth rows with a visible number where the output shows one.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Save spike baselines.** Export with the spike, using an empty labels file, game A 60–660 s and game B 1200–1800 s; score both to `_baselines/<game>.json`, and add step times from the spike logs. Note in the file that game B's team model was trained on coach answers.
- [ ] **Step 6: Build truth sheets.** Per game, sample 150 boxes over the whole game: 50 taller than 100 px, 50 of 50–100 px, 50 near the touchlines. Fixed seed 11. Record role and any readable number by eye. The coach spot-checks both sheets.
- [ ] **Step 7: Save parity inputs and outputs** for game A: every intermediate from `pos_full` to the viewer file.
- [ ] **Step 8: Commit** `feat(soccer-stats): add film scoring`. Check that `git status` shows no data files.

---

### Task 3: Game settings

**Files:** Create `film_core/settings.py`, `film_core/schema.py`, `film-core/tests/test_settings.py`.

**Interfaces — produces** (pydantic models, `extra="forbid"`):

```python
class TeamSettings:  display_name: str; numbers: list[int] = []          # empty = unknown
class LineColour:    hue: tuple[int, int]; sat: tuple[int, int]; val: tuple[int, int]   # OpenCV HSV ranges
class FieldSettings:
    length_m: float; width_m: float
    boxes: BoxSizes                      # penalty_w/d, goal_area_w/d, circle_r, goal_w; defaults = 9v9 RCL sizes
    snap_lines: list[Literal["touchlines", "goal_lines", "halfway", "football_yards"]]
    line_colour: LineColour
    marks: dict[str, Mark]               # keys as in the spike: c_nl, c_nr, c_fl, c_fr, h_n, h_f, spot, gl_n, gl_f, gr_n, gr_f
class ColourGroup:   id: int; means: Literal["us","them","us_gk","them_gk","official","ignore"] | None
                     active: list[tuple[float, float]] = []               # seconds; empty = whole game
class HalfSettings:  halftime_s: float | None; us_defends_first: Literal["left", "right"] | None
class GameSettings:
    schema_version: Literal[1] = 1
    game_id: str                          # [a-z0-9-]+
    sources: list[str]                    # file names inside the game folder
    players_on_field: int = 9
    us: TeamSettings; them: TeamSettings
    field: FieldSettings | None; groups: list[ColourGroup] = []; halves: HalfSettings = HalfSettings()
    clips: list[Clip] = []                # id, label, start_s, length_s
    tuning: dict[str, float] = {}         # CLI experiments only
def json_schema() -> dict
def section_hash(s: GameSettings, sections: list[str]) -> str
```

- [ ] **Step 1: Write failing tests:** a minimal file with no field, groups or halves loads; an unknown key is rejected; `game_id="../x"` is rejected; a 90 x 20 m field is rejected with a message naming `width_m` (allowed: length 40–120, width 25–80, length > width); `section_hash(s, ["groups"])` changes when a group is renamed, and `section_hash(s, ["field"])` does not; hashes match across two Python processes.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `section_hash` is SHA-256 over canonical JSON of the named sections. `schema.py` defines the column constants, including `det`: an int64 id for every detected box, unique per game. All later joins use `det`, so results survive tracks being re-cut.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Write settings files** for games A and B under `$GAME_FILM_DATA`, from the spike's marks, satellite sizes, rosters and halves. Game B uses `football_yards` and `touchlines` in white; game A uses `touchlines` and `goal_lines` in yellow. `groups` stays empty until Task 9.
- [ ] **Step 6: Commit** `feat(soccer-stats): add game settings model`

---

### Task 4: Step runner, cache and CLI

**Files:** Create `video_worker/{steps,runner,cache,storage,cli}.py` and matching tests.

**Interfaces — produces:**

```python
class Storage(Protocol):
    def path(self, key: str) -> Path              # local readable path
    def put(self, key: str, src: Path) -> None    # atomic
    def exists(self, key: str) -> bool
class LocalStorage(Storage)                       # root = $GAME_FILM_DATA/<game_id>/artifacts

@dataclass(frozen=True)
class Step:
    id: str; label: str; description: str
    needs: tuple[str, ...]                        # step ids
    outputs: tuple[str, ...]                      # file names
    settings: tuple[str, ...]                     # GameSettings sections used
    resource: Literal["cpu", "gpu"]
    version: int
    run: Callable[[StepContext], None]

class StepContext:
    settings: GameSettings; workers: int
    def input(self, name: str) -> Path;  def output(self, name: str) -> Path
    def progress(self, done: float, total: float | None, note: str = "") -> None
    def measure(self, **values: float) -> None

class NeedsInput(Exception): question: Question   # Question: kind, step, pictures, proposed, settings_path
def run(steps, settings, storage, on_event, until=None, force=()) -> RunResult   # .states: dict[str, State]
def manifest(steps) -> dict                       # JSON-ready; milestone 2 sends this to the API
```

States: `WAITING, READY, RUNNING, NEEDS_INPUT, DONE, REUSED, FAILED, CANCELLED`.

- [ ] **Step 1: Write failing tests** using tiny fake steps that write text files:

```python
def test_second_run_reuses_everything(): ...      # states all REUSED, run functions not called
def test_changing_one_section_reruns_only_users_and_what_follows(): ...
def test_version_bump_reruns_step(): ...
def test_crash_leaves_no_output():                # step writes half a file then raises
    assert result.states["a"] == FAILED and not storage.exists("a/out.txt")
def test_killed_run_resumes(): ...                # leftover temp file from a dead run is ignored and removed
def test_question_pauses_branch_but_not_siblings():
    assert result.states == {"ask": NEEDS_INPUT, "after_ask": WAITING, "other": DONE}
def test_cpu_and_gpu_overlap_but_two_gpu_steps_do_not(): ...
def test_cycle_or_unknown_need_is_an_error(): ...
```

- [ ] **Step 2: Run** `pnpm nx test soccer-stats-video-worker`. Expected: FAIL.
- [ ] **Step 3: Implement.** Cache key = SHA-256 of step id, version, `section_hash(settings, step.settings)` and the content hashes of its inputs. Store the hashes in `<step>/done.json`, written last; a step without a valid `done.json` never counts as finished. Hash the source video by size, modified time, and its first and last 16 MB. One thread per running step: one GPU slot and one CPU slot (steps manage their own workers).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: CLI** `film` (typer): `film run SETTINGS [--until STEP] [--force STEP] [--set key=value]`, `film status SETTINGS`, `film manifest`, `film schema` (prints the settings JSON Schema), `film score SETTINGS [--baseline FILE] [--truth FILE]`. `run` prints one line per state change and exits 0 when done, 2 when input is needed, 1 on failure. Test the exit codes with `CliRunner`.
- [ ] **Step 6: Commit** `feat(soccer-stats): add the film step runner and cli`

---

### Task 5: Field, camera geometry and field fit

**Files:** Create `film_core/{field,camera,field_fit}.py` and tests. Port from `$SPIKE/radar/{field,cam,smooth_cam,project}.py` and `$SPIKE/game_b/fit_field.py`.

**Interfaces — produces:**

```python
@dataclass(frozen=True)
class Field:  half_length: float; half_width: float; boxes: BoxSizes
    @classmethod
    def of(cls, s: FieldSettings) -> Field
    def contains(self, X, Y, margin=0.0) -> ndarray
    def line_points(self, kinds: list[str]) -> ndarray      # (n, 2) metres
class Camera: t, R, f, flag, C
    @classmethod
    def load(cls, path) -> Camera
    def save(self, path) -> None
    def to_field(self, t, uv) -> ndarray;  def to_image(self, t, XY) -> ndarray    # 1920x1080 px
    def smoothed(self, median=7, sigma=2.0) -> Camera
def place(boxes: DataFrame, cam: Camera) -> DataFrame        # adds X, Y, lost; feet for people, centre for ball
@dataclass
class FieldFit: camera_m: ndarray; R_world_to_pano: ndarray; error_deg: dict[str, float]
def fit_field(field: FieldSettings, pano: PanoMeta) -> FieldFit    # raises FieldFitError
```

- [ ] **Step 1: Write failing tests:** `to_field(to_image(p)) == p` to 1e-6; `football_yards` gives lines every 5 yd without the 50 and `halfway` gives X = 0; `smoothed` removes a one-sample 0.5° spike and leaves a steady pan within 0.02°; `fit_field` recovers a made-up camera at `(0, -30, 4)` within 0.05 m from 9 exact marks. **Review focus 1:** 3 marks raises `FieldFitError("Mark at least 4 field points; 3 were given")`; one mark moved 15° raises an error naming that mark's key.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement by porting.** Always use the measured length and width; the goal-width scale path is dropped. Error rule: median over 0.5°, or any mark over 3°. The `ground_scale` correction is dropped because the camera is now tracked on the measured field.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Parity (local).** `place` on game A's boxes with the spike's camera matches `pos_full` X, Y within 0.01 m (apply the old `ground_scale` in the test).
- [ ] **Step 6: Commit** `feat(soccer-stats): port field and camera geometry`

---

### Task 6: Prepare video and find people

**Files:** Move with `git mv` from `apps/game-film/pipeline/src/game_film/`: `media, ingest, detect, tracking, pitch` → `film_vision/`; `carrier` → `film_core/`, with their tests. Create `film_vision/{decode,people}.py`; steps `prepare`, `people`.

**Interfaces — produces:**

- `prepare(sources: list[Path], out: Path) -> VideoInfo`: joined, 1920x1080, constant 30 fps H.264, short GOP.
- `sample_frames(video, frames: Iterable[int], handle: Callable[[int, ndarray], T], workers=8) -> list[T]`: parallel chunked decode in frame order, the pattern in `$SPIKE/radar/kit_colors_scan.py`.
- `find_people(video, detector, on_progress) -> DataFrame`: `det, frame, t, track_id, x1, y1, x2, y2, conf, interpolated`. No team or cluster column.

- [ ] **Step 1: Write failing tests** (`ffmpeg` marker, generated video): `sample_frames` returns the right frames for a clip with frame numbers burned in, across chunk edges, with 1 and 4 workers. **Review focus 3:** a 29.97 fps source, a 59.94 fps source and a 25 + 30 fps pair each give an output whose duration equals the sources' total within 1/30 s, with a flash at 3.0 s landing on frame 90 ± 1. `find_people` with the existing `FakeDetector` gives unique `det` and stable track ids.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Keep ingest's rule that real gaps between files stay as gaps on the timeline. `sample_frames` raises if a chunk returns fewer frames than expected, except at the end of the video.
- [ ] **Step 4: Run** all three projects' tests. Expected: PASS.
- [ ] **Step 5: GPU check (local).** Game A people count per frame is within 1% of the spike's tracks file over 600–900 s.
- [ ] **Step 6: Commit** `feat(soccer-stats): move video and people detection into film-vision`

---

### Task 7: Panorama, overlays and field question

**Files:** Create `film_vision/{panorama,overlay,pictures}.py`, `video_worker/questions.py`; steps `panorama`, `field`. Port `$SPIKE/game_b/pano.py`.

**Interfaces — produces:**

- `find_overlay(frames: list[ndarray]) -> ndarray`: 960x540 `uint8`, 0 where graphics are burned in.
- `build_panorama(video, mask, n=80) -> tuple[ndarray, PanoMeta]`.
- `PanoMeta`: `yaw0, pitch0, step, frames[{t, f, R}]`, the JSON the spike uses.
- `sample_line_colour(pano, fit, kinds) -> LineColour`.
- Step `field` writes `fit.json` and a check picture, and raises `NeedsInput(kind="field_marks")` when marks are missing.

- [ ] **Step 1: Write failing tests:** `find_overlay` on 40 synthetic panning frames with a fixed box returns a mask covering the box plus at most a 12 px margin, and an all-255 mask when there is no box; a panorama of a synthetic textured scene seen from 12 known rotations recovers relative angles within 0.1°; missing marks give `NeedsInput` with the panorama as its picture.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Overlay: across panorama frames, pixels whose per-pixel spread is low while the camera moves; close with 9 px, drop regions under 400 px, dilate 6 px. It replaces the two hand-written scoreboard masks. Line colour: 5th–95th percentile HSV of thin bright or saturated pixels within 4 px of the fitted lines, widened by hue ±4, saturation and value −30.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Check both games (local).** The masks cover every region the spike masked by hand. The sampled colour is yellow for game A (hue within 18–38) and white for game B (saturation below 60).
- [ ] **Step 6: Commit** `feat(soccer-stats): build panorama and find overlays automatically`

---

### Task 8: One camera tracker

**Files:** Create `film_vision/{lines,camera_track}.py`; step `camera`. Port `$SPIKE/radar/track_full.py` and `$SPIKE/game_a/{track_a,track_par}.py`. `$SPIKE/game_b/track_b.py` becomes settings only.

**Interfaces:**

- Consumes: `Field.line_points`, `FieldFit`, `PanoMeta`, `LineColour`, the overlay mask.
- Produces: `line_distance(img, colour: LineColour, mask) -> ndarray`; `track_camera(video, setup: CameraSetup, fps=10, parts=8, on_progress=None) -> Camera`.

- [ ] **Step 1: Write failing tests:** `line_distance` is 0 on a synthetic yellow line, over 5 beside it, and ignores a compact yellow blob the size of a player; the same code finds a white line given a white `LineColour`; tracking a rendered 6 s pan over a textured field with lines stays within 0.15° of the truth with 1 and with 3 parts; a part whose first 2 s are black starts late instead of failing.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Remove module globals (`MASK`, `LINE_PTS`, `white_dt`) by passing a `CameraSetup`. White paint (saturation limit below 60) keeps the spike's top-hat contrast test; coloured paint keeps its long-thin-shape filter. Each part is its own process with 1 math thread; share the panorama keyframes through one file. `camera` saves the smoothed result.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Check both games (local).** View angle differs from the spike's camera by a median under 0.05°, with under 2% of frames over 1°. Game A takes no more than 19 min. Save 12 frames per game with field lines drawn and look at them.
- [ ] **Step 6: Commit** `feat(soccer-stats): track the camera with one configurable tracker`

---

### Task 9: Colour groups

The riskiest task. Do it carefully and measure early.

**Files:** Create `film_vision/colours.py`, `film_core/colour_groups.py`; steps `colours`, `groups`.

**Interfaces — produces:**

- `sample_colours(video, people, every=10, workers=8) -> DataFrame`: per `det`: `frame, track_id`, shirt `L, a, b`, socks `sL, sa, sb`, `sock_ok`, and shares `h0..h7, dark, light, grey` of shirt pixels, grass removed.
- `propose_groups(samples, people) -> GroupProposal` with `.groups: list[ProposedGroup(id, centre, spread, share, example_dets)]`, `.members: Series` (track → group id, -1 for none), `.feature_scale`.
- `split_group(proposal, group_id) -> GroupProposal`.
- `classify(samples, proposal, groups: list[ColourGroup]) -> DataFrame`: per sample `means, margin`.

- [ ] **Step 1: Write failing tests** with synthetic samples:

```python
def test_finds_five_kits():                     # amber, navy, green, lavender, pink; 3-60 tracks each
    assert adjusted_rand(proposal.members, truth) > 0.98
def test_rare_keeper_shirt_is_not_swallowed(): ...    # 3 long tracks of 300 stay their own group
def test_socks_separate_similar_shirts(): ...         # same shirt, amber socks v black socks: split_group gives >95%
def test_missing_socks_do_not_move_a_track(): ...
def test_group_only_applies_in_its_active_time(): ...
def test_unnamed_group_gives_no_side(): ...           # means is None -> margin 0
def test_slow_light_change_does_not_split_a_team(): ...   # L drifts by 25 over the game
def test_ids_are_stable_between_runs(): ...
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Track feature = median of `[L/25, a/8, b/12, sa/8, sb/12]` plus `2·sqrt(share)` for the 11 colour shares. Missing socks take the track's nearest-shirt average. Subtract the slow change in L (3-minute rolling median over all people) first.
  - Group with HDBSCAN on tracks of 30+ boxes and median height of 60+ px (`min_cluster_size=3`), then merge groups whose centres are closer than their combined spread. Order ids by total time. Keep at most 10; the rest is -1.
  - `split_group` is 2-means inside one group with sock terms weighted double.
  - `classify` takes the nearest 15 named samples within 3 minutes, falling back to the whole game; margin is top share minus second.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Step `groups`** writes the proposal and a picture sheet (12 crops per group), then raises `NeedsInput(kind="name_groups")` until every group over 1% of people-time has a `means`. `film answer SETTINGS groups 0=us 1=them 2=official ...` writes the answers; `film answer SETTINGS groups --split 3` splits one.
- [ ] **Step 6: Decision point (local).** Name the groups for both games. Classify truth-sheet boxes by colour alone. **Continue if role accuracy is within 3 points of the spike's on both games.** If not, inspect the misses and adjust only the features or grouping settings, for both games together. If it still misses after two rounds, stop and take the numbers and pictures to the coach.
- [ ] **Step 7: Commit** `feat(soccer-stats): find kit colour groups instead of hard-coded colours`

---

### Task 10: Teams, halves and track cuts

**Files:** Create `film_core/{track_split,teams,halves}.py`; steps `teams`, `halves`. Port `$SPIKE/radar/{kit_split,kit_teams}.py` and `$SPIKE/game_b/half.py`.

**Interfaces — produces:**

- `split_tracks(people, sample_sides) -> DataFrame`: new `track_id`, original kept in `track0`.
- `assign_sides(people, sample_sides) -> DataFrame`: adds `role` from colour alone.
- `find_halves(placed) -> HalvesGuess(halftime_s, us_defends_first, agreement)`.
- `refine_roles(placed, field, halves) -> DataFrame`: applies the position rules.
- Step `teams` (needs `people, colours, groups`) runs `split_tracks` then `assign_sides`. Step `halves` (needs `teams, camera, field`) runs `place`, `find_halves` and `refine_roles`; its `roles.parquet` is what `score_numbers` and `tracks` read.

- [ ] **Step 1: Write failing tests:** a track that changes from us to them halfway is cut within 10 frames of the change; a single odd sample does not cut; halftime from synthetic teams swapping ends at 2300 s is found within 30 s; a keeper shirt in the wrong half does not become a keeper; someone moving along the touchline without entering for 6 s becomes `official`; someone standing still outside the goal areas for 15 s becomes `none`. **Review focus 5:** an unnamed group gives `uncertain`, and position rules never turn `uncertain` into a team.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement by porting.** Replace colour masks with `classify` results. A track takes a side when its share is ≥ 0.65 and otherwise stays `uncertain`. Drop the `T_HALF` and `linesman` rules. Settings win over `find_halves`; when agreement is below 0.8 and settings are empty, step `halves` raises `NeedsInput(kind="halves")` with the guess. Handle one-half recordings by returning `halftime_s=None`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Check (local).** Truth-sheet role accuracy is at or above baseline for both games. Print official and keeper minutes beside the spike's.
- [ ] **Step 6: Commit** `feat(soccer-stats): label teams, keepers and officials from groups and position`

---

### Task 11: Shirt numbers

**Files:** Create `film_vision/number_reader.py`, `film_core/numbers.py`; steps `read_numbers`, `score_numbers`. Port `$SPIKE/radar/{shirt_ocr_fast,show_nums}.py`.

**Interfaces — produces:**

- `read_digits(video, people, max_per_track=60, min_height=70, workers=8) -> DataFrame`: `det, track_id, crop` (0 or 1) and `p0..p32` (3 positions x digits 0–9 + end, float16). **Not dependent on teams**, so renaming a colour group never repeats the GPU work.
- `score_numbers(digits, roles, numbers: dict[str, list[int]]) -> DataFrame`: `det, side, text, conf, num`.
- `opponent_numbers(reads) -> list[int]`: read clearly on 3 or more tracks.
- `shown_numbers(stitched, reads) -> DataFrame`: `frag_id, num`.

- [ ] **Step 1: Write failing tests** on made-up digit scores: a clear 25 reads 25; a lone 3 with list `[31, 33, 45]` splits its weight between 31 and 33 and returns none; a lone 5 with `[25, 31]` returns 25; numbers off a known list are dropped; a lone 1 is always dropped; both crops must agree or one must exceed 0.9; one number is never shown on two overlapping stretches; a gap under 8 s between two matching reads is filled and a longer one is not. **Review focus 2:** an empty list keeps clear reads and does no list filling; a roster with 25 twice still shows 25, and `person_for(25, roster)` returns `None`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement by porting.** Keep PARSeq pinned to `baudm/parseq:1902db043c029a7e03a3818c616c06600af574be`, hash-checked weights, `max_length=3`, fp16 and batches of 512. Choose crops by box height and overlap only. If `them.numbers` is empty, use `opponent_numbers`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Check (local).** On crops shared with the spike's reads, at least 99.5% of clear numbers agree. Game A's `read_numbers` takes no more than 4.5 min (a third more crops than the spike's 172 s) and `score_numbers` under 15 s.
- [ ] **Step 6: Commit** `feat(soccer-stats): read shirt numbers once and score them against any list`

---

### Task 12: Player tracks

**Files:** Create `film_core/{bench,dedupe,field_track,identity,stitch}.py`; step `tracks`. Port the same-named `$SPIKE/radar/` files, plus the cutting half of `split_points.py` into `track_split.py`.

**Interfaces — produces:**

- `drop_bench(placed, field) -> DataFrame`; `drop_doubles(placed) -> DataFrame`.
- `retrack(placed, camera_m, memory_s=5.0) -> DataFrame`, strict sides.
- `carry_numbers(tracks, reads) -> DataFrame`.
- `cut_on_reads(tracks, reads) -> DataFrame`.
- `join_players(tracks, ids, per_side: int) -> DataFrame`: `track_id` = player, `frag_id` = stretch.
- `build_tracks(placed, reads, field, camera_m, per_side) -> DataFrame`: the order used in `$SPIKE/game_a/tracks_a.sh`.

- [ ] **Step 1: Write failing tests:** two players crossing with one missed second keep their ids; an `us` track never continues as `them`; a 2 m depth error at the far side does not break a track but a 2 m sideways hop does; 9 players a side joined from 40 pieces give 9 people; reads changing 37 → 27 inside a stretch cut it; a bench person is removed while a player taking a throw-in stays; two boxes on one person become one; `per_side=11` allows 11.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement by porting.** The split sideways/depth reach becomes the only mode; `camera_m` comes from `FieldFit`. Replace OpenCV blur and dilate in the bench map with `scipy.ndimage`. Leave out coach links, labels and appearance inputs; they return in milestone 5.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Parity (local).** From the spike's own `t1.parquet` and reads, `build_tracks` gives the same number of stretches within 1% and the same player for at least 99% of boxes.
- [ ] **Step 6: Commit** `feat(soccer-stats): port field tracking and player joining`

---

### Task 13: Ball

**Files:** Create `film_vision/ball.py`, `film_core/ball_path.py`; steps `ball`, `ball_path`. Port `$SPIKE/radar/{ball_cands,ball_trt,ball_path}.py`.

**Interfaces — produces:** `find_ball(video, detector, every=2) -> DataFrame` (`frame, t, x1..y2, conf`, up to 8 per frame); `choose_path(cands, players, cam, field) -> DataFrame` (`frame, t, X, Y, src` in `det, interp, carried`).

- [ ] **Step 1: Write failing tests:** a moving ball is chosen over a brighter motionless cone; a 0.5 s gap is filled and a 5 s gap with nobody near is not; a 40 m/s out-and-back spike is removed; no candidates gives an empty path, not an error.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement by porting.** Reuse `detect.py`'s engine building and naming with the 928 x 1920 crop, instead of a second engine builder. If TensorRT is missing, fall back to PyTorch with a warning.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Parity (local).** From the spike's candidates and tracks, the path matches within 0.5 m on at least 99% of frames. Run `find_ball` on all of game A and record the time; this has only been estimated so far (31 min).
- [ ] **Step 6: Commit** `feat(soccer-stats): port ball detection and path`

---

### Task 14: Viewer data, full pipeline and removing the old app

**Files:** Create `film_core/viewer_data.py`, step `viewer`, `apps/soccer-stats/video-worker/README.md`. Delete `apps/game-film/`. Port `$SPIKE/radar/export_player.py`.

**Interfaces — produces:** `viewer_window(tracks, ball, shown, cam, settings, start_s, length_s) -> dict` in the format of Task 2, so the spike's `player.html` opens it unchanged; step `viewer` writes one file per clip plus the scoring window; `PIPELINE: tuple[Step, ...]`.

- [ ] **Step 1: Write failing tests:** display names come from settings; positions are smoothed more away from the camera than sideways; stretches under 6 frames are dropped; at most `players_on_field` per side per frame; `manifest(PIPELINE)` lists `prepare, panorama, field, camera, people, ball, colours, groups, teams, halves, read_numbers, score_numbers, tracks, ball_path, viewer` with no cycle; changing a group's meaning reruns `groups` onward and reuses `camera, people, ball, colours, read_numbers`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: End-to-end test in CI** with fake detector and reader on a 10 s generated video: `film run` finishes, a second run reuses every step, and `film score` prints all measures.
- [ ] **Step 6: Remove `apps/game-film`.** Dropped on purpose, replaced by colour groups and scoring: `teams, kit_train, split, qc, preview, store`. Move the still-true detector notes and timings from its README into the worker README, with the setup steps and every `film` command.
- [ ] **Step 7: Verify.** `pnpm nx run-many -t lint test -p "soccer-stats-film-*" soccer-stats-video-worker` passes, and `git grep -n "apps/game-film"` finds only dated design docs.
- [ ] **Step 8: Commit** `feat(soccer-stats): run the whole film pipeline from one command`

---

### Task 15: Prove it on games A and B

**Files:** Modify `apps/soccer-stats/video-worker/README.md` (results table, no names).

- [ ] **Step 1: Run both games from scratch**, one after the other, with an empty artifacts folder: `film run $GAME_FILM_DATA/<game>/settings.json`.
- [ ] **Step 2: Score:** `film score ... --baseline ... --truth ...`. Expected: `compare` returns nothing for either game, and role and number accuracy are not below baseline.
- [ ] **Step 3: Fix misses in the shared code only.** Any change must be re-scored on both games. Do not use `tuning` to pass.
- [ ] **Step 4: Watch it.** Open both games in the spike viewer: the 10-minute window, plus every goal clip for game A, played through rather than spot-checked. List what still looks wrong.
- [ ] **Step 5: Record** scores, step times and known problems in the README.
- [ ] **Step 6: Commit** `docs(soccer-stats): record film pipeline results on two games`

---

### Task 16: Prove it on a new game

Game C. **Needs the coach** for steps 2 and 3, about 10 minutes.

- [ ] **Step 1: Create settings** with only the game id, source file, team names and our numbers. The coach confirms which roster applies.
- [ ] **Step 2: Measure the field.** The coach gives the field location; use the spike's satellite page for length and width.
- [ ] **Step 3: Run and answer** what the pipeline asks: field marks (the spike's marking page writes the same keys), colour groups, halves if asked. Count the minutes the coach spends.
- [ ] **Step 4: Change no code and no tuning.** If a step fails, record why first, then fix it generally and rerun Task 15's scores.
- [ ] **Step 5: Report** the scores, a 150-box truth sheet, step times, coach minutes, and what looks wrong. No pass mark is set for this game.
- [ ] **Step 6: Commit** `docs(soccer-stats): record film pipeline results on a new game`
